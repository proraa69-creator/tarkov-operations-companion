import { createHash } from 'node:crypto'
import type { ScreenTables } from '../../src/screen/screenCurve.js'

/**
 * A Windows colour profile with the MHC2 tag (ICC v4.3, what Windows' HDR calibration writes): the graphics card applies its
 * three curves to the whole screen, and Windows switches between such profiles while HDR or automatic colour management is
 * on — when a gamma ramp is refused (report 223). Built from our
 * tables: each colour its own curve.
 *
 * In HDR the curves work on PQ signal values: below the monitor's SDR white the tables apply as they do on an SDR screen,
 * above it (HDR highlights) the change fades out, so the sun and the lamps keep their HDR.
 */

export const LUT_SIZE = 1024

const PQ = { m1: 2610 / 16384, m2: 2523 / 32, c1: 3424 / 4096, c2: 2413 / 128, c3: 2392 / 128 }
const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, Number.isFinite(value) ? value : 0))

export function pqToNits(pq: number) {
  const p = Math.pow(clamp(pq), 1 / PQ.m2)
  if (p <= 0) return 0
  const den = PQ.c2 - PQ.c3 * p
  if (den <= 1e-12) return 10000
  return 10000 * Math.pow(Math.max(p - PQ.c1, 0) / den, 1 / PQ.m1)
}

export function nitsToPq(nits: number) {
  const y = clamp(nits / 10000)
  if (y <= 0) return 0
  const ym = Math.pow(y, PQ.m1)
  return clamp(Math.pow((PQ.c1 + PQ.c2 * ym) / (1 + PQ.c3 * ym), PQ.m2))
}

export const srgbToLinear = (s: number) => { s = clamp(s); return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4) }
export const linearToSrgb = (l: number) => { l = clamp(l); return l <= 0.0031308 ? 12.92 * l : 1.055 * Math.pow(l, 1 / 2.4) - 0.055 }

/** A table read between its steps. */
function sample(table: Float64Array, x: number) {
  const position = clamp(x) * 255
  const low = Math.floor(position), high = Math.min(255, low + 1)
  return table[low]! + (table[high]! - table[low]!) * (position - low)
}

/** One channel's curve for the profile: LUT_SIZE values 0…1, never falling. */
export function profileLut(table: Float64Array, hdr: boolean, sdrWhiteNits: number): Float64Array {
  const lut = new Float64Array(LUT_SIZE)
  const white = clamp(sdrWhiteNits, 80, 1000)
  const whiteOut = srgbToLinear(sample(table, 1)) * white
  const blend = white * 1.5
  for (let index = 0; index < LUT_SIZE; index += 1) {
    const x = index / (LUT_SIZE - 1)
    let y: number
    if (!hdr) y = sample(table, x)
    else {
      const nits = pqToNits(x)
      if (nits <= white) y = nitsToPq(srgbToLinear(sample(table, linearToSrgb(nits / white))) * white)
      else {
        const t = clamp((nits - white) / blend)
        y = nitsToPq(Math.max(0, nits + (whiteOut - white) * (1 - t * t * (3 - 2 * t))))
      }
    }
    lut[index] = Math.max(index ? lut[index - 1]! : 0, clamp(y))
  }
  lut[0] = clamp(lut[0]!, 0, 0.25)
  lut[LUT_SIZE - 1] = 1
  return lut
}

const RGB_TO_XYZ = [[0.4124564, 0.3575761, 0.1804375], [0.2126729, 0.7151522, 0.072175], [0.0193339, 0.119192, 0.9503041]]
const XYZ_TO_RGB = [[3.2404542, -1.5371385, -0.4985314], [-0.969266, 1.8760108, 0.041556], [0.0556434, -0.2040259, 1.0572252]]
const multiply = (a: number[][], b: number[][]) => a.map((row) => [0, 1, 2].map((j) => row[0]! * b[0]![j]! + row[1]! * b[1]![j]! + row[2]! * b[2]![j]!))

/**
 * The colour matrix of the profile: saturation as NVIDIA's «Цифровая интенсивность» would give it (50 % — none), so the
 * preset's vibrance works on any card while HDR is on. Grey stays grey.
 */
export function saturationMatrix(vibrance: number | undefined): number[][] {
  const sat = 1 + (clamp(vibrance ?? 50, 0, 100) - 50) / 50
  if (Math.abs(sat - 1) <= 0.005) return [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
  const rw = 0.2126 * (1 - sat), gw = 0.7152 * (1 - sat), bw = 0.0722 * (1 - sat)
  const s = [[rw + sat, gw, bw], [rw, gw + sat, bw], [rw, gw, bw + sat]]
  return multiply(multiply(RGB_TO_XYZ, s), XYZ_TO_RGB)
}

const align4 = (n: number) => (n + 3) & ~3

class Bytes {
  readonly buffer: Buffer
  constructor(size: number) { this.buffer = Buffer.alloc(size) }
  tag(at: number, text: string) { this.buffer.write(text, at, 4, 'latin1') }
  u16(at: number, value: number) { this.buffer.writeUInt16BE(value, at) }
  u32(at: number, value: number) { this.buffer.writeUInt32BE(value >>> 0, at) }
  fixed(at: number, value: number) { this.buffer.writeInt32BE(Math.max(-0x80000000, Math.min(0x7fffffff, Math.round(value * 65536))), at) }
}

function mluc(text: string) {
  const utf16 = Buffer.from(text, 'utf16le').swap16()
  const out = new Bytes(28 + utf16.length)
  out.tag(0, 'mluc'); out.u32(8, 1); out.u32(12, 12)
  out.buffer.write('enUS', 16, 4, 'latin1')
  out.u32(20, utf16.length); out.u32(24, 28)
  utf16.copy(out.buffer, 28)
  return out.buffer
}

function xyz(x: number, y: number, z: number) {
  const out = new Bytes(20)
  out.tag(0, 'XYZ '); out.fixed(8, x); out.fixed(12, y); out.fixed(16, z)
  return out.buffer
}

function srgbPara() {
  const out = new Bytes(32)
  out.tag(0, 'para'); out.u16(8, 3)
  out.fixed(12, 2.4); out.fixed(16, 1 / 1.055); out.fixed(20, 0.055 / 1.055); out.fixed(24, 1 / 12.92); out.fixed(28, 0.04045)
  return out.buffer
}

function mhc2(luts: [Float64Array, Float64Array, Float64Array], matrix: number[][]) {
  const header = 36, matrixSize = 48, lutBlock = 8 + LUT_SIZE * 4
  const r = header + matrixSize, g = r + lutBlock, b = g + lutBlock
  const out = new Bytes(b + lutBlock)
  out.tag(0, 'MHC2'); out.u32(8, LUT_SIZE); out.fixed(12, 0.005); out.fixed(16, 1000)
  out.u32(20, header); out.u32(24, r); out.u32(28, g); out.u32(32, b)
  let at = header
  for (const row of matrix) { for (const value of [row[0]!, row[1]!, row[2]!, 0]) { out.fixed(at, value); at += 4 } }
  for (const [offset, lut] of [[r, luts[0]], [g, luts[1]], [b, luts[2]]] as const) {
    out.tag(offset, 'sf32')
    lut.forEach((value, index) => out.fixed(offset + 8 + index * 4, value))
  }
  return out.buffer
}

/** The whole profile file (.icm). */
export function buildProfile(tables: ScreenTables, options: { hdr: boolean; sdrWhiteNits: number; vibrance?: number; description: string }): Buffer {
  const luts: [Float64Array, Float64Array, Float64Array] = [
    profileLut(tables.r, options.hdr, options.sdrWhiteNits), profileLut(tables.g, options.hdr, options.sdrWhiteNits), profileLut(tables.b, options.hdr, options.sdrWhiteNits),
  ]
  const trc = srgbPara()
  const tags: Array<[string, Buffer | number]> = [
    ['desc', mluc(options.description)], ['cprt', mluc('Raid OS')], ['wtpt', xyz(0.9642029, 1, 0.8249054)],
    ['rXYZ', xyz(0.4360657, 0.2224884, 0.013916)], ['gXYZ', xyz(0.3851471, 0.7168732, 0.0970764)], ['bXYZ', xyz(0.1430664, 0.0606079, 0.7140961)],
    // the three tone curves share one payload
    ['rTRC', trc], ['gTRC', 6], ['bTRC', 6],
    ['MHC2', mhc2(luts, saturationMatrix(options.vibrance))],
  ]
  const offsets: number[] = [], sizes: number[] = []
  let cursor = align4(128 + 4 + tags.length * 12)
  tags.forEach(([, data], index) => {
    if (typeof data === 'number') { offsets[index] = offsets[data]!; sizes[index] = sizes[data]!; return }
    offsets[index] = cursor
    sizes[index] = data.length
    cursor = align4(cursor + data.length)
  })
  const out = new Bytes(cursor)
  out.u32(0, cursor)
  out.u32(8, 0x04300000)
  out.tag(12, 'mntr'); out.tag(16, 'RGB '); out.tag(20, 'XYZ ')
  out.u16(24, 2026); out.u16(26, 1); out.u16(28, 1)
  out.tag(36, 'acsp'); out.tag(40, 'MSFT')
  out.fixed(68, 0.9642029); out.fixed(72, 1); out.fixed(76, 0.8249054)
  out.u32(128, tags.length)
  tags.forEach(([signature, data], index) => {
    out.tag(132 + index * 12, signature)
    out.u32(136 + index * 12, offsets[index]!)
    out.u32(140 + index * 12, sizes[index]!)
    if (typeof data !== 'number') data.copy(out.buffer, offsets[index]!)
  })
  // ICC v4 profile id: MD5 of the file with the id itself (and flags, intent) still zero
  createHash('md5').update(out.buffer).digest().copy(out.buffer, 84)
  return out.buffer
}
