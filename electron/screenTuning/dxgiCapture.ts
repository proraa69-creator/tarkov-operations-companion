import { createRequire } from 'node:module'

/**
 * The game's frame for «Подстройка под сцену» through DXGI desktop duplication (owner, 03.12.2026: «сделай оптимизацию,
 * чтобы не было лагов, подергиваний»). A GDI copy of the screen (BitBlt / StretchBlt) waits for the compositor every
 * time: 10–20 ms whatever its size, measured on the owner's PC. Duplication hands over the frame the compositor already
 * has, on the graphics card: only the rows the measuring needs (ROWS of the grid and the inventory's strips) are copied
 * out of it, a few hundred kilobytes, and nothing waits. No new frame since the last look: the answer is «the same».
 *
 * COM through koffi: an interface pointer's first field is its table of methods; the indices are the SDK headers' order.
 * Runs on the scene worker thread (sceneWorker.ts).
 */

const require = createRequire(import.meta.url)

type Fn = (...args: unknown[]) => unknown
interface Koffi {
  load: (name: string) => { func: (signature: string) => Fn }
  proto: (signature: string) => unknown
  call: (pointer: unknown, type: unknown, ...args: unknown[]) => unknown
  decode: (value: unknown, offset: number, type: string) => unknown
  view: (pointer: unknown, length: number) => ArrayBuffer
  address: (value: unknown) => bigint
}

const guid = (text: string) => {
  const hex = text.replace(/-/g, '')
  const buffer = Buffer.alloc(16)
  buffer.writeUInt32LE(parseInt(hex.slice(0, 8), 16), 0)
  buffer.writeUInt16LE(parseInt(hex.slice(8, 12), 16), 4)
  buffer.writeUInt16LE(parseInt(hex.slice(12, 16), 16), 6)
  Buffer.from(hex.slice(16), 'hex').copy(buffer, 8)
  return buffer
}

const IID_FACTORY1 = guid('770aae78-f26f-4dba-a829-253c83d1b387')
const IID_OUTPUT1 = guid('00cddea8-939b-4b83-a340-a685226666cc')
const IID_TEXTURE2D = guid('6f15aaf2-d208-4e89-9ab4-489535d34f9c')
const WAIT_TIMEOUT = 0x887a0027 | 0
const BGRA = 87

interface Api {
  koffi: Koffi
  createFactory: Fn
  createDevice: Fn
  /** kernel32's RtlMoveMemory: the mapped rows copied into our own buffer. */
  copyMemory: Fn
  protos: Record<string, unknown>
}

let api: Api | null | undefined

function load(): Api | null {
  if (api !== undefined) return api
  try {
    if (process.platform !== 'win32') throw new Error('not windows')
    const koffi = require('koffi') as Koffi
    const dxgi = koffi.load('dxgi.dll')
    const d3d11 = koffi.load('d3d11.dll')
    const kernel32 = koffi.load('kernel32.dll')
    const p = (signature: string) => koffi.proto(signature)
    api = {
      koffi,
      createFactory: dxgi.func('long __stdcall CreateDXGIFactory1(void* riid, _Out_ void** factory)'),
      copyMemory: kernel32.func('void __stdcall RtlMoveMemory(void* destination, void* source, size_t length)'),
      createDevice: d3d11.func('long __stdcall D3D11CreateDevice(void* adapter, int driverType, void* software, uint32 flags, void* levels, uint32 count, uint32 sdk, _Out_ void** device, void* level, _Out_ void** context)'),
      protos: {
        queryInterface: p('long __stdcall RaidosQI(void* self, void* riid, _Out_ void** out)'),
        release: p('uint32 __stdcall RaidosRelease(void* self)'),
        enumIndexed: p('long __stdcall RaidosEnum(void* self, uint32 index, _Out_ void** out)'),
        getDescBuffer: p('long __stdcall RaidosDesc(void* self, void* desc)'),
        duplicate: p('long __stdcall RaidosDuplicate(void* self, void* device, _Out_ void** out)'),
        acquire: p('long __stdcall RaidosAcquire(void* self, uint32 timeout, void* info, _Out_ void** resource)'),
        releaseFrame: p('long __stdcall RaidosReleaseFrame(void* self)'),
        createTexture: p('long __stdcall RaidosCreateTexture(void* self, void* desc, void* data, _Out_ void** out)'),
        textureDesc: p('void __stdcall RaidosTextureDesc(void* self, void* desc)'),
        copyRegion: p('void __stdcall RaidosCopyRegion(void* self, void* dst, uint32 dstSub, uint32 x, uint32 y, uint32 z, void* src, uint32 srcSub, void* box)'),
        map: p('long __stdcall RaidosMap(void* self, void* resource, uint32 sub, uint32 type, uint32 flags, void* mapped)'),
        unmap: p('void __stdcall RaidosUnmap(void* self, void* resource, uint32 sub)'),
      },
    }
  } catch {
    api = null
  }
  return api
}

/** Calls method `index` of a COM object. */
function method(found: Api, object: unknown, index: number, proto: string, ...args: unknown[]) {
  // an empty object read natively ends the whole process: a JS error instead (owner 03.12.2026, the app crashed)
  if (!object) throw new Error(`no object for ${proto}`)
  const table = found.koffi.decode(object, 0, 'void*')
  const pointer = found.koffi.decode(table, index * 8, 'void*')
  return found.koffi.call(pointer, found.protos[proto], object, ...args)
}

const release = (found: Api, object: unknown) => { if (object) try { method(found, object, 2, 'release') } catch { /* gone */ } }

export interface Rect { x: number; y: number; width: number; height: number }

/** The rows asked for, each `columns` wide (BGRA), of the part `rect` of the screen; 'same': no new frame since the last. */
export type DxgiAnswer = { data: Uint8Array; width: number; height: number } | 'same' | null

export class DxgiSampler {
  private device: unknown = null
  private context: unknown = null
  private duplication: unknown = null
  /** The monitor duplicated: its place on the desktop. */
  private output: { left: number; top: number; right: number; bottom: number } | null = null
  private staging: { texture: unknown; width: number; height: number } | null = null
  /** The first frame after opening is often empty (black): it is let go unread. */
  private fresh = false
  failed = false

  /** Opens the duplication of the monitor the rect's centre is on. */
  private open(rect: Rect): boolean {
    const found = load()
    if (!found) return false
    this.close()
    const cx = rect.x + rect.width / 2, cy = rect.y + rect.height / 2
    const factoryOut = [null] as unknown[]
    if ((found.createFactory(IID_FACTORY1, factoryOut) as number) < 0 || !factoryOut[0]) return false
    const factory = factoryOut[0]
    try {
      for (let a = 0; a < 16; a += 1) {
        const adapterOut = [null] as unknown[]
        if ((method(found, factory, 12, 'enumIndexed', a, adapterOut) as number) < 0 || !adapterOut[0]) break
        const adapter = adapterOut[0]
        try {
          for (let o = 0; o < 16; o += 1) {
            const outputOut = [null] as unknown[]
            if ((method(found, adapter, 7, 'enumIndexed', o, outputOut) as number) < 0 || !outputOut[0]) break
            const output = outputOut[0]
            try {
              // DXGI_OUTPUT_DESC: DeviceName[32] WCHAR, DesktopCoordinates RECT, AttachedToDesktop, Rotation, Monitor
              const desc = Buffer.alloc(96)
              if ((method(found, output, 7, 'getDescBuffer', desc) as number) < 0) continue
              const left = desc.readInt32LE(64), top = desc.readInt32LE(68), right = desc.readInt32LE(72), bottom = desc.readInt32LE(76)
              const rotation = desc.readUInt32LE(84)
              if (cx < left || cx >= right || cy < top || cy >= bottom) continue
              // a turned monitor: its frame is turned too, GDI does it instead
              if (rotation > 1) return false
              const output1Out = [null] as unknown[]
              if ((method(found, output, 0, 'queryInterface', IID_OUTPUT1, output1Out) as number) < 0) return false
              const output1 = output1Out[0]
              try {
                const deviceOut = [null] as unknown[], contextOut = [null] as unknown[]
                // D3D_DRIVER_TYPE_UNKNOWN with the monitor's own adapter, D3D11_SDK_VERSION 7
                if ((found.createDevice(adapter, 0, null, 0, null, 0, 7, deviceOut, null, contextOut) as number) < 0) return false
                this.device = deviceOut[0]
                this.context = contextOut[0]
                const duplicationOut = [null] as unknown[]
                if ((method(found, output1, 22, 'duplicate', this.device, duplicationOut) as number) < 0 || !duplicationOut[0]) { this.close(); return false }
                this.duplication = duplicationOut[0]
                this.output = { left, top, right, bottom }
                this.fresh = true
                return true
              } finally {
                release(found, output1)
              }
            } finally {
              release(found, output)
            }
          }
        } finally {
          release(found, adapter)
        }
      }
      return false
    } finally {
      release(found, factory)
    }
  }

  /**
   * The rows at `rows` (fractions of the rect's height, top to bottom), `columns` samples across each. Null when
   * duplication does not work here (then GDI is used).
   */
  sample(rect: Rect, rows: readonly number[], columns: number): DxgiAnswer {
    const found = load()
    if (!found || this.failed) return null
    const inside = (o: NonNullable<DxgiSampler['output']>) => rect.x + rect.width / 2 >= o.left && rect.x + rect.width / 2 < o.right && rect.y + rect.height / 2 >= o.top && rect.y + rect.height / 2 < o.bottom
    if (!this.duplication || !this.output || !inside(this.output)) {
      if (!this.open(rect)) { this.failed = true; return null }
    }
    const output = this.output!
    // the part of the rect on this monitor, in the monitor's own pixels
    const left = Math.max(0, rect.x - output.left), top = Math.max(0, rect.y - output.top)
    const right = Math.min(output.right - output.left, rect.x + rect.width - output.left), bottom = Math.min(output.bottom - output.top, rect.y + rect.height - output.top)
    const width = right - left, height = bottom - top
    if (width <= 0 || height <= 0) return null
    const info = Buffer.alloc(48)
    const resourceOut = [null] as unknown[]
    const status = method(found, this.duplication, 8, 'acquire', 0, info, resourceOut) as number
    if (status === WAIT_TIMEOUT) return 'same'
    if (status < 0 || !resourceOut[0]) { this.close(); return null }
    const resource = resourceOut[0]
    let frame: unknown = null
    let broken = false
    // only the mouse moved (no new picture), or the first frame: the previous answer stands
    if (this.fresh || info.readBigInt64LE(0) === 0n) {
      this.fresh = false
      release(found, resource)
      try { method(found, this.duplication, 14, 'releaseFrame') } catch { /* closed */ }
      return 'same'
    }
    try {
      const frameOut = [null] as unknown[]
      if ((method(found, resource, 0, 'queryInterface', IID_TEXTURE2D, frameOut) as number) < 0) return null
      frame = frameOut[0]
      // D3D11_TEXTURE2D_DESC: Width, Height, MipLevels, ArraySize, Format, SampleDesc{Count, Quality}, Usage, BindFlags, CPUAccessFlags, MiscFlags
      const desc = Buffer.alloc(44)
      method(found, frame, 10, 'textureDesc', desc)
      if (desc.readUInt32LE(16) !== BGRA) { this.failed = true; return null }
      if (!this.staging || this.staging.width !== width || this.staging.height !== rows.length) {
        if (this.staging) release(found, this.staging.texture)
        this.staging = null
        const staging = Buffer.alloc(44)
        staging.writeUInt32LE(width, 0); staging.writeUInt32LE(rows.length, 4); staging.writeUInt32LE(1, 8); staging.writeUInt32LE(1, 12)
        staging.writeUInt32LE(BGRA, 16); staging.writeUInt32LE(1, 20); staging.writeUInt32LE(0, 24)
        staging.writeUInt32LE(3, 28) // D3D11_USAGE_STAGING
        staging.writeUInt32LE(0, 32); staging.writeUInt32LE(0x20000, 36) /* CPU read */; staging.writeUInt32LE(0, 40)
        const textureOut = [null] as unknown[]
        if ((method(found, this.device, 5, 'createTexture', staging, null, textureOut) as number) < 0 || !textureOut[0]) return null
        this.staging = { texture: textureOut[0], width, height: rows.length }
      }
      // one row of the frame into each row of the small texture: copied on the graphics card
      const box = Buffer.alloc(24)
      rows.forEach((fraction, index) => {
        const y = top + Math.min(height - 1, Math.max(0, Math.floor(fraction * height)))
        box.writeUInt32LE(left, 0); box.writeUInt32LE(y, 4); box.writeUInt32LE(0, 8)
        box.writeUInt32LE(right, 12); box.writeUInt32LE(y + 1, 16); box.writeUInt32LE(1, 20)
        method(found, this.context, 46, 'copyRegion', this.staging!.texture, 0, 0, index, 0, frame, 0, box)
      })
      // D3D11_MAPPED_SUBRESOURCE: pData, RowPitch, DepthPitch
      const mapped = Buffer.alloc(16)
      if ((method(found, this.context, 14, 'map', this.staging.texture, 0, 1 /* D3D11_MAP_READ */, 0, mapped) as number) < 0) return null
      try {
        const address = mapped.readBigUInt64LE(0), pitch = mapped.readUInt32LE(8)
        // nothing mapped: never read through an empty address
        if (!address || pitch < width * 4) return null
        // copied, never viewed in place: Electron does not allow a buffer over memory it does not own (koffi.view ends
        // the process there, 04.12.2026: the copying process crashed at once and the inventory was never seen)
        const source = Buffer.alloc(pitch * rows.length)
        found.copyMemory(source, found.koffi.decode(mapped, 0, 'void*'), source.length)
        const out = new Uint8Array(columns * rows.length * 4)
        for (let row = 0; row < rows.length; row += 1) {
          for (let column = 0; column < columns; column += 1) {
            const from = row * pitch + Math.min(width - 1, Math.floor((column + 0.5) * width / columns)) * 4
            const to = (row * columns + column) * 4
            out[to] = source[from]!; out[to + 1] = source[from + 1]!; out[to + 2] = source[from + 2]!; out[to + 3] = 255
          }
        }
        return { data: out, width: columns, height: rows.length }
      } finally {
        method(found, this.context, 15, 'unmap', this.staging.texture, 0)
      }
    } catch {
      broken = true
      return null
    } finally {
      release(found, frame)
      release(found, resource)
      // the frame is given back before anything is closed, and never through a closed duplication
      if (this.duplication) { try { method(found, this.duplication, 14, 'releaseFrame') } catch { broken = true } }
      if (broken) this.close()
    }
  }

  close() {
    const found = load()
    if (!found) return
    if (this.staging) release(found, this.staging.texture)
    release(found, this.duplication)
    release(found, this.context)
    release(found, this.device)
    this.staging = null
    this.duplication = null
    this.context = null
    this.device = null
    this.output = null
  }
}
