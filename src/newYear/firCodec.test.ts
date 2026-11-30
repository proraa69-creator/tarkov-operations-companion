// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { decodeFirFile, firFile, packFirBody, readFirFile, unpackFirBody, type FirMeta, type FirRaw } from './firCodec'
import { firFromFile } from './firModel'

async function gzip(bytes: Uint8Array) {
  const source = new ReadableStream<BufferSource>({ start(controller) { controller.enqueue(bytes as Uint8Array<ArrayBuffer>); controller.close() } })
  return new Uint8Array(await new Response(source.pipeThrough(new CompressionStream('gzip'))).arrayBuffer())
}

function randomPart(vertices: number, triangles: number, seed: number): FirRaw {
  let state = seed
  const next = () => { state = (state * 1103515245 + 12345) >>> 0; return state / 4294967296 }
  const positions = Int16Array.from({ length: vertices * 3 }, () => Math.round((next() * 2 - 1) * 32767))
  const normals = Int8Array.from({ length: vertices * 3 }, () => Math.round((next() * 2 - 1) * 127))
  const colors = Uint8Array.from({ length: vertices * 3 }, () => Math.floor(next() * 256))
  const indices = Uint32Array.from({ length: triangles * 3 }, () => Math.floor(next() * vertices))
  return { positions, normals, colors, indices }
}

const meta = (parts: FirRaw[]): FirMeta => ({
  min: [-1, 0, -1], max: [1, 2, 1],
  grid: { heights: 1, angles: 1, bottom: 0, top: 2, radii: [1] },
  parts: { needles: { vertices: parts[0].positions.length / 3, indices: parts[0].indices.length }, wood: { vertices: parts[1].positions.length / 3, indices: parts[1].indices.length } },
})

describe('fir.bin (FIR2): the tree with nothing to compile', () => {
  it('gives back exactly what was packed, the extremes and the jumps included', async () => {
    const parts = [randomPart(500, 700, 1), randomPart(37, 20, 2)]
    parts[0].positions.set([32767, -32767, 0, -32767, 32767, 0], 0)
    parts[0].indices.set([499, 0, 499], 0)
    const file = firFile(meta(parts), await gzip(packFirBody(parts)))
    const { meta: read, parts: back } = await decodeFirFile(file)
    expect(read.parts).toEqual(meta(parts).parts)
    for (const [k, name] of (['needles', 'wood'] as const).entries()) {
      expect(back[name].positions).toEqual(parts[k].positions)
      expect(back[name].normals).toEqual(parts[k].normals)
      expect(back[name].colors).toEqual(parts[k].colors)
      expect(back[name].indices).toEqual(parts[k].indices)
    }
  })

  it('refuses a damaged file instead of drawing garbage', () => {
    expect(() => readFirFile(new TextEncoder().encode('FIR1xxxxxxxx'))).toThrow(/FIR2/)
    const parts = [randomPart(4, 2, 3), randomPart(3, 1, 4)]
    const body = packFirBody(parts)
    expect(() => unpackFirBody(body.subarray(0, body.length - 1), [{ vertices: 4, indices: 6 }, { vertices: 3, indices: 3 }])).toThrow(/short/)
    expect(() => unpackFirBody(body, [{ vertices: 4, indices: 6 }, { vertices: 2, indices: 3 }])).toThrow()
  })

  it('reads the app\'s own fir.bin: the needles and the wood, every index in range, every point in its box', async () => {
    const bytes = new Uint8Array(readFileSync(join(__dirname, 'fir.bin')))
    const { meta: read } = readFirFile(bytes)
    const fir = await firFromFile(bytes)
    expect(fir.needles.indices.length).toBe(read.parts.needles.indices)
    expect(fir.wood.indices.length).toBe(read.parts.wood.indices)
    expect(fir.needles.indices.length / 3).toBeGreaterThan(50_000)
    for (const part of [fir.needles, fir.wood]) {
      const vertices = part.positions.length / 3
      let highest = 0
      for (const index of part.indices) highest = Math.max(highest, index)
      expect(highest).toBe(vertices - 1)
      const outside = part.positions.filter((value, i) => !(value >= read.min[i % 3] - 1e-3 && value <= read.max[i % 3] + 1e-3))
      expect(outside.length).toBe(0)
    }
    expect(fir.radius(0.5, 0)).toBeGreaterThan(0)
  })

  it('the tree loads no WebAssembly: the packaged app\'s page may not compile it (script-src \'self\')', () => {
    for (const name of readdirSync(__dirname).filter((file) => /\.tsx?$/.test(file) && !file.endsWith('.test.ts'))) {
      const source = readFileSync(join(__dirname, name), 'utf8')
      expect(source, name).not.toMatch(/meshopt_decoder|WebAssembly\.|\.wasm['"?]/)
    }
  })
})
