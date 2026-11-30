import { decodeFirFile, type FirRaw } from './firCodec'
import firUrl from './fir.bin?url'

/**
 * The fir the owner chose (26.11.2026: «Добавь эту елку вместо нашей»): «CHRISTMAS TREE» by POZITIVIK6 (Sketchfab, CC BY 4.0),
 * baked, recoloured dark green and packed by scripts/newYearTree.mjs into fir.bin — the needles and the wood, each quantised
 * and gzipped (firCodec.ts: nothing to compile, the packaged app's page allows no WebAssembly), plus the crown's outer radius
 * by height and side, so what hangs on it hangs on its needles. Loaded once (1.1 MB) the first time a tree is shown.
 */
export interface FirPart { positions: Float32Array; normals: Int8Array; colors: Uint8Array; indices: Uint32Array }
export interface Fir {
  needles: FirPart
  wood: FirPart
  /** The model's height (its own units, the trunk's foot at 0). */
  height: number
  /** The model's widest half-width. */
  halfWidth: number
  /** The crown's outer radius (model units) at a height along the crown (0 its foot, 1 its top) and a side (atan2(z, x)). */
  radius: (h: number, angle: number) => number
  /** The model's height of a point along the crown (0–1). */
  heightAt: (h: number) => number
}

let loading: Promise<Fir> | null = null

export function loadFir(): Promise<Fir> {
  if (!loading) {
    loading = (async () => {
      const response = await fetch(firUrl)
      if (!response.ok) throw new Error(`fir.bin: ${response.status}`)
      return firFromFile(new Uint8Array(await response.arrayBuffer()))
    })()
    loading.catch(() => { loading = null })
  }
  return loading
}

/** fir.bin read into what the scene takes: positions in model units, normals and colours four to a vertex (GPU-aligned). */
export async function firFromFile(bytes: Uint8Array): Promise<Fir> {
  const { meta, parts } = await decodeFirFile(bytes)
  const centre = meta.min.map((value, k) => (value + meta.max[k]) / 2)
  const half = meta.min.map((value, k) => (meta.max[k] - value) / 2)
  const part = (raw: FirRaw): FirPart => {
    const vertices = raw.positions.length / 3
    const positions = new Float32Array(vertices * 3)
    const normals = new Int8Array(vertices * 4)
    const colors = new Uint8Array(vertices * 4)
    for (let i = 0; i < vertices; i += 1) {
      for (let k = 0; k < 3; k += 1) {
        positions[i * 3 + k] = (raw.positions[i * 3 + k] / 32767) * half[k] + centre[k]
        normals[i * 4 + k] = raw.normals[i * 3 + k]
        colors[i * 4 + k] = raw.colors[i * 3 + k]
      }
      colors[i * 4 + 3] = 255
    }
    return { positions, normals, colors, indices: raw.indices }
  }
  const { heights, angles, bottom, top, radii } = meta.grid
  const cell = (h: number, a: number) => radii[Math.min(heights - 1, Math.max(0, h)) * angles + (((a % angles) + angles) % angles)]
  return {
    needles: part(parts.needles),
    wood: part(parts.wood),
    height: meta.max[1],
    halfWidth: Math.max(-meta.min[0], meta.max[0], -meta.min[2], meta.max[2]),
    heightAt: (h: number) => bottom + h * (top - bottom),
    radius: (h: number, angle: number) => {
      // between the grid's rows and sides
      const y = Math.min(heights - 1, Math.max(0, h * heights - 0.5))
      const x = ((angle + Math.PI) / (Math.PI * 2)) * angles - 0.5
      const y0 = Math.floor(y), x0 = Math.floor(x)
      const fy = y - y0, fx = x - x0
      const row = (r: number) => cell(r, x0) * (1 - fx) + cell(r, x0 + 1) * fx
      return row(y0) * (1 - fy) + row(y0 + 1) * fy
    },
  }
}
