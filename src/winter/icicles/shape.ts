import { between, convexHull, seeded, type Vec } from './geometry'

/**
 * One icicle's shape, in CSS px around the middle of its base (0, 0), y down to the tip. A real icicle is a long cone,
 * slightly bent, thick where it hangs and fine at the tip, with ripples down its length (a thin film of water freezes
 * in waves about a centimetre apart): the radius swells and narrows every few pixels, and every swelling catches the light.
 */
export interface IcicleShape {
  seed: number
  length: number
  /** The widest half-width (at the base, before the fillet into the eave). */
  radius: number
  /** Every `STEP` px from the base: the middle line's offset, the half-width and how fast it changes downwards. */
  rows: Array<{ cx: number; r: number; dr: number }>
  /** The silhouette: down the left side, up the right one. */
  outline: Vec[]
  /** Its convex hull (the body in the physics). */
  hull: Vec[]
}

export const STEP = 0.5

const fract = (v: number) => v - Math.floor(v)
function noise1(x: number, seed: number) {
  const i = Math.floor(x)
  const f = x - i
  const h = (n: number) => fract(Math.sin((n + seed * 17.13) * 127.1) * 43758.5453)
  const u = f * f * (3 - 2 * f)
  return h(i) * (1 - u) + h(i + 1) * u
}

export interface ShapeOptions {
  /** Thickness against the length (0.08 fine – 0.2 stout). */
  stoutness?: number
  /** How strong the ripples are (0–1). */
  ripples?: number
}

export function makeIcicle(seed: number, length: number, options: ShapeOptions = {}): IcicleShape {
  const random = seeded(seed)
  const stout = options.stoutness ?? between(random, 0.09, 0.15)
  // the base radius: long icicles are relatively thinner; never under 1.3 px, so the smallest still reads as ice
  const radius = Math.max(1.3, length * stout * (length > 60 ? 0.85 : 1) * 0.5 + between(random, 0, 0.8))
  const taper = between(random, 0.78, 1.35)
  const bend = between(random, -0.035, 0.035) * length
  const sway = between(random, -0.012, 0.012) * length
  const rippleWave = between(random, 4.2, 7.5)
  const rippleAmp = (options.ripples ?? 1) * between(random, 0.05, 0.11)
  const ripplePhase = between(random, 0, Math.PI * 2)
  const tipRadius = Math.min(radius * 0.5, between(random, 0.45, 0.85))
  const count = Math.max(4, Math.ceil(length / STEP))
  const rows: IcicleShape['rows'] = []
  for (let i = 0; i <= count; i += 1) {
    const y = Math.min(length, i * STEP)
    const t = y / length
    let r = radius * Math.pow(1 - t, taper)
    // the wavy film of water frozen down its length, fading towards the fine tip
    r *= 1 + rippleAmp * Math.sin((y / rippleWave) * Math.PI * 2 + ripplePhase + 1.3 * noise1(y / 9, seed)) * (1 - t * 0.6)
    // a slower lumpiness
    r *= 0.92 + 0.16 * noise1(t * 3.2, seed + 5)
    // the fillet where it grows out of the eave
    if (t < 0.06) r += radius * 0.28 * Math.pow(1 - t / 0.06, 2)
    // a rounded tip, never a needle
    const fromTip = length - y
    if (fromTip < tipRadius) r = Math.max(r, Math.sqrt(Math.max(0, tipRadius * tipRadius - (tipRadius - fromTip) ** 2)))
    else r = Math.max(r, tipRadius * 0.9)
    const cx = bend * t * t + sway * Math.sin(t * Math.PI * 1.7 + seed)
    rows.push({ cx, r, dr: 0 })
  }
  for (let i = 0; i < rows.length; i += 1) {
    const before = rows[Math.max(0, i - 1)]!
    const after = rows[Math.min(rows.length - 1, i + 1)]!
    rows[i]!.dr = (after.r - before.r) / (STEP * (Math.min(rows.length - 1, i + 1) - Math.max(0, i - 1) || 1))
  }
  const left: Vec[] = []
  const right: Vec[] = []
  for (let i = 0; i < rows.length; i += 2) {
    const row = rows[i]!
    const y = Math.min(length, i * STEP)
    left.push({ x: row.cx - row.r, y })
    right.push({ x: row.cx + row.r, y })
  }
  const last = rows[rows.length - 1]!
  left.push({ x: last.cx, y: length + 0.2 })
  const outline = [...left, ...right.reverse()]
  return { seed, length, radius, rows, outline, hull: convexHull(outline) }
}

/** The half-width and the middle at a depth y (0 at the base) — 0 outside the icicle. */
export function rowAt(shape: IcicleShape, y: number) {
  if (y < 0 || y > shape.length) return null
  const index = Math.min(shape.rows.length - 1, Math.max(0, Math.round(y / STEP)))
  return shape.rows[index]!
}

/** Whether a point (around the base's middle) is on the icicle, with `slack` px around thin ones to make them easy to hit. */
export function hitsIcicle(shape: IcicleShape, x: number, y: number, slack = 3) {
  const row = rowAt(shape, y)
  if (!row) return false
  return Math.abs(x - row.cx) <= row.r + slack
}
