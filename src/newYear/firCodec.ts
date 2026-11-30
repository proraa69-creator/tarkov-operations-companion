/**
 * fir.bin, format FIR2: the tree's geometry with nothing to compile. The packaged app's page may not compile WebAssembly
 * (script-src 'self', src/app/contentSecurityPolicy.ts), so the meshopt decoder of FIR1 failed there and the exe showed no
 * tree while the dev page did (owner, 26.11.2026: «В тестовой версии елка у меня не появилась»). Here the quantised arrays
 * are delta-coded and split into byte planes, which gzip packs nearly as well, and the browser's own DecompressionStream
 * inflates them. Shared by the app (firModel.ts) and the pipeline that writes the file (scripts/newYearTree.mjs).
 *
 * File: 'FIR2' | uint32 JSON length | JSON (FirMeta, padded with spaces to 4) | gzip of the parts' coded arrays in order.
 * A part, coded: positions (int16 ×3), normals (int8 ×3), colours (uint8 ×3), each the change from the vertex before, in
 * byte planes; then its indices, each the zigzagged change from the one before, in byte planes.
 */
export const FIR_MAGIC = 'FIR2'
export const FIR_PARTS = ['needles', 'wood'] as const
export type FirPartName = (typeof FIR_PARTS)[number]

export interface FirMeta {
  source?: string
  /** The quantisation box: int16 ±32767 spans min–max. */
  min: number[]
  max: number[]
  /** The crown's outer radius by height and side (firModel.ts radius()). */
  grid: { heights: number; angles: number; bottom: number; top: number; radii: number[] }
  parts: Record<FirPartName, { vertices: number; indices: number }>
}

/** A part as quantised: three numbers per vertex in each array. */
export interface FirRaw { positions: Int16Array; normals: Int8Array; colors: Uint8Array; indices: Uint32Array }

/** Each value minus the one `stride` before it (the same component of the vertex before), wrapping. */
function delta<T extends Int16Array | Int8Array | Uint8Array>(values: T, stride: number): T {
  const out = values.slice() as T
  for (let i = values.length - 1; i >= stride; i -= 1) out[i] = values[i] - values[i - stride]
  return out
}
function undelta<T extends Int16Array | Int8Array | Uint8Array>(values: T, stride: number): T {
  for (let i = stride; i < values.length; i += 1) values[i] = values[i] + values[i - stride]
  return values
}

/** Bytes of records `size` long, regrouped plane by plane: every record's first byte, then every second… */
function toPlanes(bytes: Uint8Array, size: number) {
  const count = bytes.length / size
  const out = new Uint8Array(bytes.length)
  for (let i = 0; i < count; i += 1) for (let k = 0; k < size; k += 1) out[k * count + i] = bytes[i * size + k]
  return out
}
function fromPlanes(planes: Uint8Array, size: number) {
  const count = planes.length / size
  const out = new Uint8Array(planes.length)
  for (let i = 0; i < count; i += 1) for (let k = 0; k < size; k += 1) out[i * size + k] = planes[k * count + i]
  return out
}

const bytesOf = (view: ArrayBufferView) => new Uint8Array(view.buffer, view.byteOffset, view.byteLength)

/** The parts' arrays, coded, one after another (gzip them for the file). */
export function packFirBody(parts: FirRaw[]): Uint8Array {
  const chunks: Uint8Array[] = []
  for (const part of parts) {
    chunks.push(toPlanes(bytesOf(delta(part.positions, 3)), 6))
    chunks.push(toPlanes(bytesOf(delta(part.normals, 3)), 3))
    chunks.push(toPlanes(bytesOf(delta(part.colors, 3)), 3))
    const steps = new Uint32Array(part.indices.length)
    let before = 0
    for (let i = 0; i < part.indices.length; i += 1) {
      const step = part.indices[i] - before
      steps[i] = step >= 0 ? step * 2 : -step * 2 - 1
      before = part.indices[i]
    }
    chunks.push(toPlanes(bytesOf(steps), 4))
  }
  const out = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0))
  let at = 0
  for (const chunk of chunks) { out.set(chunk, at); at += chunk.length }
  return out
}

/** packFirBody undone, for parts of these sizes. */
export function unpackFirBody(body: Uint8Array, sizes: Array<{ vertices: number; indices: number }>): FirRaw[] {
  let at = 0
  const take = (length: number) => {
    if (at + length > body.length) throw new Error('fir: the body is short')
    const out = body.subarray(at, at + length)
    at += length
    return out
  }
  return sizes.map(({ vertices, indices: count }) => {
    const positions = undelta(new Int16Array(fromPlanes(take(vertices * 6), 6).buffer), 3)
    const normals = undelta(new Int8Array(fromPlanes(take(vertices * 3), 3).buffer), 3)
    const colors = undelta(fromPlanes(take(vertices * 3), 3), 3)
    const steps = new Uint32Array(fromPlanes(take(count * 4), 4).buffer)
    const indices = new Uint32Array(count)
    let before = 0
    for (let i = 0; i < count; i += 1) {
      const step = steps[i] % 2 ? -(steps[i] + 1) / 2 : steps[i] / 2
      before += step
      if (before < 0 || before >= vertices) throw new Error('fir: an index out of range')
      indices[i] = before
    }
    return { positions, normals, colors, indices }
  })
}

/** The whole file from its description and the gzipped body. */
export function firFile(meta: FirMeta, gzipped: Uint8Array): Uint8Array {
  const text = JSON.stringify(meta)
  const json = new TextEncoder().encode(text + ' '.repeat((4 - (new TextEncoder().encode(text).length % 4)) % 4))
  const out = new Uint8Array(8 + json.length + gzipped.length)
  out.set(new TextEncoder().encode(FIR_MAGIC), 0)
  new DataView(out.buffer).setUint32(4, json.length, true)
  out.set(json, 8)
  out.set(gzipped, 8 + json.length)
  return out
}

/** The file's description and its body, still gzipped. */
export function readFirFile(bytes: Uint8Array): { meta: FirMeta; gzipped: Uint8Array } {
  if (bytes.length < 8 || new TextDecoder().decode(bytes.subarray(0, 4)) !== FIR_MAGIC) throw new Error('fir: not a FIR2 file')
  const length = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(4, true)
  const meta = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + length))) as FirMeta
  return { meta, gzipped: bytes.subarray(8 + length) }
}

/** gzip inflated by the browser itself (no WebAssembly, no library). */
export async function gunzip(gzipped: Uint8Array): Promise<Uint8Array> {
  const source = new ReadableStream<BufferSource>({ start(controller) { controller.enqueue(gzipped as Uint8Array<ArrayBuffer>); controller.close() } })
  return new Uint8Array(await new Response(source.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
}

/** The file read: its description and each part's quantised arrays. */
export async function decodeFirFile(bytes: Uint8Array): Promise<{ meta: FirMeta; parts: Record<FirPartName, FirRaw> }> {
  const { meta, gzipped } = readFirFile(bytes)
  const sizes = FIR_PARTS.map((name) => meta.parts[name])
  const raw = unpackFirBody(await gunzip(gzipped), sizes)
  return { meta, parts: { needles: raw[0], wood: raw[1] } }
}
