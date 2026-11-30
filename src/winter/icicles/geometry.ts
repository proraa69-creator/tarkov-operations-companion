/** Plane geometry for the icicles: polygons, their mass, splitting them along a line. y grows downwards, as on screen. */
export interface Vec { x: number; y: number }

/** A small fast seeded random generator (mulberry32): the same seed, the same icicles. */
export function seeded(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export type Random = () => number
export const between = (random: Random, low: number, high: number) => low + (high - low) * random()

/** Signed area (positive for clockwise on screen, y down). */
export function signedArea(poly: readonly Vec[]) {
  let sum = 0
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i]!
    const b = poly[(i + 1) % poly.length]!
    sum += a.x * b.y - b.x * a.y
  }
  return sum / 2
}

export function centroid(poly: readonly Vec[]): Vec {
  let cx = 0
  let cy = 0
  let area = 0
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i]!
    const b = poly[(i + 1) % poly.length]!
    const cross = a.x * b.y - b.x * a.y
    area += cross
    cx += (a.x + b.x) * cross
    cy += (a.y + b.y) * cross
  }
  if (Math.abs(area) < 1e-9) {
    const n = Math.max(1, poly.length)
    return { x: poly.reduce((s, p) => s + p.x, 0) / n, y: poly.reduce((s, p) => s + p.y, 0) / n }
  }
  return { x: cx / (3 * area), y: cy / (3 * area) }
}

/** The moment of inertia of a uniform polygon of unit density about its own centroid (the polygon given around it). */
export function inertiaAboutOrigin(poly: readonly Vec[]) {
  let numerator = 0
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i]!
    const b = poly[(i + 1) % poly.length]!
    const cross = Math.abs(a.x * b.y - b.x * a.y)
    numerator += cross * (a.x * a.x + a.x * b.x + b.x * b.x + a.y * a.y + a.y * b.y + b.y * b.y)
  }
  return numerator / 12
}

/** Convex hull, clockwise on screen (monotone chain). */
export function convexHull(points: readonly Vec[]): Vec[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y)
  if (sorted.length < 3) return sorted
  const cross = (o: Vec, a: Vec, b: Vec) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
  const lower: Vec[] = []
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0) lower.pop()
    lower.push(p)
  }
  const upper: Vec[] = []
  for (let i = sorted.length - 1; i >= 0; i -= 1) {
    const p = sorted[i]!
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0) upper.pop()
    upper.push(p)
  }
  upper.pop()
  lower.pop()
  return lower.concat(upper)
}

/** A polygon's edge made by a fracture keeps this flag: fresh broken ice catches the light along it. */
export interface Piece { poly: Vec[]; fresh: boolean[] }

/**
 * Splits a convex polygon by the line through `point` along `dir`: the two convex halves, each edge flagged when it lies
 * on the cut. Null when the line misses the polygon.
 */
export function splitConvex(piece: Piece, point: Vec, dir: Vec): [Piece, Piece] | null {
  const { poly, fresh } = piece
  const side = (p: Vec) => (p.x - point.x) * dir.y - (p.y - point.y) * dir.x
  const left: Piece = { poly: [], fresh: [] }
  const right: Piece = { poly: [], fresh: [] }
  let crossings = 0
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i]!
    const b = poly[(i + 1) % poly.length]!
    const sa = side(a)
    const sb = side(b)
    const edgeFresh = fresh[i] ?? false
    if (sa <= 0) { left.poly.push(a); left.fresh.push(sb > 0 ? edgeFresh : edgeFresh) }
    if (sa > 0) { right.poly.push(a); right.fresh.push(edgeFresh) }
    if ((sa <= 0 && sb > 0) || (sa > 0 && sb <= 0)) {
      const t = sa / (sa - sb)
      const hit = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
      crossings += 1
      if (sa <= 0) {
        // leaving the left side: the left half's next edge runs along the cut
        left.poly.push(hit); left.fresh.push(true)
        right.poly.push(hit); right.fresh.push(edgeFresh)
      } else {
        right.poly.push(hit); right.fresh.push(true)
        left.poly.push(hit); left.fresh.push(edgeFresh)
      }
    }
  }
  if (crossings < 2 || left.poly.length < 3 || right.poly.length < 3) return null
  return [left, right]
}

export function pointInPolygon(p: Vec, poly: readonly Vec[]) {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const a = poly[i]!
    const b = poly[j]!
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}

export const rotate = (v: Vec, angle: number): Vec => {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c }
}
