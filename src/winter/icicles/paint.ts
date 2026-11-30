import type { IcicleLook } from '../winter'
import { rowAt, type IcicleShape } from './shape'
import { seeded } from './geometry'

/**
 * Painting an icicle pixel by pixel, as light goes through and off a long rippled cone of ice: a clear body with a milky
 * core of frozen air, the bubbles in it, the edges turning to mirrors (Fresnel: ice reflects more and more towards a
 * grazing look), every ripple's upper side catching the bright sky and the lamp, and the light of the scheme glinting
 * along the far edge. Painted once per icicle into its own small canvas; the frames only move that picture.
 */
type RGB = readonly [number, number, number]

export interface IceLook {
  /** The colour light takes inside the ice. */
  tint: RGB
  /** What the up-facing surfaces mirror, and the down-facing ones. */
  sky: RGB
  ground: RGB
  /** The scheme's light glinting on the edges, and how much of it. */
  glow: RGB
  glowAmount: number
  /** How much of what is behind the ice it hides at its thickest. */
  opacity: number
  /** The milky core of frozen air. */
  cloud: number
  /** Rime: white feathers of frost over the ice. */
  rime: number
  /** Air bubbles per 10 px of length. */
  bubbles: number
  /** Snow lying on the eave (and a little on the icicles' roots). */
  snow: boolean
  /** Length and thickness against the plain ones. */
  scale: number
  stoutness: number
}

export const ICE_LOOKS: Record<IcicleLook, IceLook> = {
  clear: { tint: [170, 205, 228], sky: [236, 246, 255], ground: [26, 38, 52], glow: [120, 255, 190], glowAmount: 0.55, opacity: 0.17, cloud: 0.34, rime: 0.04, bubbles: 0.6, snow: false, scale: 1, stoutness: 0.12 },
  rime: { tint: [214, 228, 240], sky: [250, 252, 255], ground: [84, 100, 118], glow: [200, 228, 255], glowAmount: 0.35, opacity: 0.3, cloud: 0.5, rime: 0.62, bubbles: 0.2, snow: false, scale: 0.85, stoutness: 0.1 },
  snowy: { tint: [184, 214, 236], sky: [255, 249, 236], ground: [32, 40, 36], glow: [255, 204, 120], glowAmount: 0.5, opacity: 0.18, cloud: 0.38, rime: 0.1, bubbles: 0.5, snow: true, scale: 1, stoutness: 0.12 },
  glacial: { tint: [104, 214, 236], sky: [222, 250, 255], ground: [6, 44, 56], glow: [110, 236, 255], glowAmount: 0.75, opacity: 0.22, cloud: 0.24, rime: 0.02, bubbles: 0.9, snow: false, scale: 1.25, stoutness: 0.16 },
}

/** A painted picture and where it lies: `left`/`top` in CSS px from the icicle's base middle, the size in CSS px. */
export interface Sprite {
  canvas: HTMLCanvasElement
  dpr: number
  left: number
  top: number
  width: number
  height: number
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
const fract = (v: number) => v - Math.floor(v)
const hash2 = (x: number, y: number, s: number) => fract(Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453)
function noise1(x: number, seed: number) {
  const i = Math.floor(x)
  const f = x - i
  const u = f * f * (3 - 2 * f)
  return hash2(i, seed, 1) * (1 - u) + hash2(i + 1, seed, 1) * u
}

function norm3(x: number, y: number, z: number): [number, number, number] {
  const l = Math.hypot(x, y, z) || 1
  return [x / l, y / l, z / l]
}
// The lamp: high on the left, in front; the half-way vector for the highlight.
const LIGHT = norm3(-0.5, -0.74, 0.46)
const HALF = norm3(LIGHT[0], LIGHT[1], LIGHT[2] + 1)

export function makeCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, width)
  canvas.height = Math.max(1, height)
  return canvas
}

export function paintIcicle(shape: IcicleShape, look: IceLook, dpr: number, glow: RGB = look.glow): Sprite {
  const padX = 2.5
  const padTop = 1
  const padBottom = 2
  let reach = 0
  for (const row of shape.rows) reach = Math.max(reach, Math.abs(row.cx) + row.r)
  const cssW = 2 * reach + 2 * padX
  const cssH = shape.length + padTop + padBottom
  const W = Math.ceil(cssW * dpr)
  const H = Math.ceil(cssH * dpr)
  const canvas = makeCanvas(W, H)
  const ctx = canvas.getContext('2d')!
  const image = ctx.createImageData(W, H)
  const data = image.data
  const random = seeded(shape.seed * 7 + 3)
  const bubbles: Array<{ y: number; u: number; size: number }> = []
  const bubbleCount = Math.round((shape.length / 10) * look.bubbles * (0.6 + random() * 0.8))
  for (let n = 0; n < bubbleCount; n += 1) {
    const y = shape.length * (0.06 + random() * 0.8)
    bubbles.push({ y, u: (random() - 0.5) * 0.45, size: 0.12 + random() * 0.22 })
  }
  const F0 = 0.025
  for (let j = 0; j < H; j += 1) {
    const yC = (j + 0.5) / dpr - padTop
    if (yC < -padTop || yC > shape.length + 0.6) continue
    const row = rowAt(shape, Math.min(shape.length, Math.max(0, yC)))
    if (!row) continue
    const t = clamp01(yC / shape.length)
    // the slope of the surface down the length: an up-facing ripple side has a negative y in its normal
    const slope = Math.max(-3, Math.min(3, row.dr))
    // the cloudy core and the bubbles thin out towards the tip
    const coreHere = look.cloud * (0.45 + 0.55 * noise1(yC * 0.21, shape.seed)) * (1 - 0.55 * t)
    const rimeHere = look.rime * (1 - 0.55 * t)
    for (let i = 0; i < W; i += 1) {
      const xC = (i + 0.5) / dpr - padX - reach
      const d = xC - row.cx
      const r = Math.max(0.0001, row.r)
      let coverage = clamp01((r - Math.abs(d)) * dpr + 0.5)
      if (yC < 0) coverage *= clamp01((yC + padTop) * dpr * 0.6)
      if (coverage <= 0) continue
      const u = Math.max(-1, Math.min(1, d / r))
      const nzBase = Math.sqrt(Math.max(0, 1 - u * u))
      const [nx, ny, nz] = norm3(u, -slope * 0.85, nzBase + 0.0001)
      const fresnel = F0 + (1 - F0) * Math.pow(1 - nz, 5)
      const reflectY = 2 * nz * ny
      const reflectX = 2 * nz * nx
      // the mirrored world: the bright sky above, the dark ground below; the scheme's light from the sides
      const up = clamp01(0.5 - reflectY * 0.9)
      const envR = look.ground[0] + (look.sky[0] - look.ground[0]) * up
      const envG = look.ground[1] + (look.sky[1] - look.ground[1]) * up
      const envB = look.ground[2] + (look.sky[2] - look.ground[2]) * up
      const side = Math.pow(Math.abs(reflectX), 2.2) * look.glowAmount
      const hDot = Math.max(0, nx * HALF[0] + ny * HALF[1] + nz * HALF[2])
      const spec = Math.pow(hDot, 140) * 1.6 + Math.pow(hDot, 26) * 0.2
      const rim = Math.pow(Math.max(0, nx), 7) * 0.42 * look.glowAmount
      // vertical grain of the ice: it grew in long thin layers
      const grain = 0.82 + 0.36 * noise1(u * 5.5 + shape.seed * 3.1, 9)
      const body = look.opacity * (0.45 + 0.55 * nz) * grain
      // the milky core: frozen air in fine streaks down the middle
      let core = coreHere * Math.exp(-(u * u) / 0.035) * (0.55 + 0.45 * noise1(yC * 0.9 + u * 3, shape.seed + 2))
      for (const bubble of bubbles) {
        const dy = (yC - bubble.y) / 1.7
        const dx = (u - bubble.u) * r
        const dist = Math.sqrt(dx * dx + dy * dy)
        if (dist < bubble.size + 0.25) {
          const edge = 1 - Math.abs(dist - bubble.size) / 0.25
          core += Math.max(0, edge) * 0.28 + (dist < bubble.size ? 0.1 : 0)
        }
      }
      let rime = 0
      if (rimeHere > 0) {
        const speck = hash2(i, Math.floor(j / 3), shape.seed) * 0.5 + noise1(u * 9 + yC * 0.35, shape.seed + 4) * 0.5
        rime = rimeHere * (0.3 + 0.7 * Math.pow(Math.abs(u), 0.7)) * (0.45 + 0.75 * speck)
      }
      // where it grows out of the eave: frosty
      if (yC < 1.4) rime = Math.max(rime, 0.5 * (1 - yC / 1.4))
      const reflect = Math.min(1, fresnel * 1.5) * 0.92
      let a = 0
      let cr = 0
      let cg = 0
      let cb = 0
      const add = (red: number, green: number, blue: number, alpha: number) => {
        if (alpha <= 0) return
        cr += red * alpha; cg += green * alpha; cb += blue * alpha; a += alpha
      }
      add(look.tint[0], look.tint[1], look.tint[2], body)
      const bent = Math.abs(u)
      const darkBand = 0.3 * Math.exp(-(((bent - 0.74) / 0.13) ** 2)) * (1 - look.rime)
      add(look.ground[0] * 0.7, look.ground[1] * 0.7, look.ground[2] * 0.7, darkBand)
      add(envR + glow[0] * side * 0.6, envG + glow[1] * side * 0.6, envB + glow[2] * side * 0.6, reflect + side * 0.25)
      add(236, 244, 252, Math.min(0.85, core * 0.8))
      add(246, 250, 255, Math.min(0.9, rime))
      add(glow[0], glow[1], glow[2], rim)
      add(255, 255, 255, Math.min(1, spec))
      if (a <= 0) continue
      const k = (j * W + i) * 4
      data[k] = Math.min(255, cr / a)
      data[k + 1] = Math.min(255, cg / a)
      data[k + 2] = Math.min(255, cb / a)
      data[k + 3] = Math.round(Math.min(1, a) * coverage * 255)
    }
  }
  ctx.putImageData(image, 0, 0)
  return { canvas, dpr, left: -reach - padX, top: -padTop, width: W / dpr, height: H / dpr }
}

/**
 * The ice along the eave a cluster hangs from: a thin uneven ridge of clear ice with frost on it, and for the snowy look a
 * soft roll of snow on top (lit from above, blue in its shade, a few glints).
 */
export function paintEave(width: number, look: IceLook, seed: number, dpr: number): Sprite {
  const snowH = look.snow ? 9 : 0
  const iceH = 4
  const cssH = snowH + iceH + 3
  const W = Math.ceil(width * dpr)
  const H = Math.ceil(cssH * dpr)
  const canvas = makeCanvas(W, H)
  const ctx = canvas.getContext('2d')!
  const image = ctx.createImageData(W, H)
  const data = image.data
  const top = snowH // the eave line in the picture (CSS px)
  for (let i = 0; i < W; i += 1) {
    const x = (i + 0.5) / dpr
    // fade the ridge in and out at the cluster's ends
    const ends = clamp01(Math.min(x, width - x) / 10)
    const iceDepth = (1.6 + 2.2 * noise1(x / 7, seed) + 0.8 * noise1(x / 2.3, seed + 3)) * ends
    const snowDepth = look.snow ? (3 + 5.5 * noise1(x / 11, seed + 7) + 1.6 * noise1(x / 3.7, seed + 9)) * Math.pow(ends, 0.7) : 0
    for (let j = 0; j < H; j += 1) {
      const y = (j + 0.5) / dpr
      let a = 0
      let r = 0
      let g = 0
      let b = 0
      if (y >= top && y < top + iceDepth) {
        const v = (y - top) / Math.max(0.5, iceDepth)
        const cover = clamp01((top + iceDepth - y) * dpr + 0.3)
        const frost = 0.35 + 0.4 * hash2(i, j, seed)
        a = (look.opacity + 0.35 + frost * 0.25) * cover
        const shade = 1 - v * 0.35
        r = (look.tint[0] * 0.5 + 255 * 0.5 * frost) * shade
        g = (look.tint[1] * 0.5 + 255 * 0.5 * frost) * shade
        b = (look.tint[2] * 0.5 + 255 * 0.5 * frost) * shade
        if (v > 0.6) { r += look.glow[0] * 0.12; g += look.glow[1] * 0.12; b += look.glow[2] * 0.12 }
      } else if (look.snow && y < top + 0.8 && y >= top - snowDepth) {
        // the roll of snow: rounded on top, lit from above, blue-grey in its own shade near the eave
        const v = (y - (top - snowDepth)) / Math.max(0.5, snowDepth)
        const cover = clamp01((y - (top - snowDepth)) * dpr + 0.2)
        const light = 1 - 0.28 * v * v
        const sparkle = hash2(i, j, seed + 11) > 0.985 ? 0.25 : 0
        a = 0.97 * cover
        r = Math.min(255, (236 + 19 * sparkle) * light)
        g = Math.min(255, (242 + 13 * sparkle) * light)
        b = Math.min(255, 252 * (light + 0.04))
      }
      if (a <= 0) continue
      const k = (j * W + i) * 4
      data[k] = Math.min(255, r)
      data[k + 1] = Math.min(255, g)
      data[k + 2] = Math.min(255, b)
      data[k + 3] = Math.round(Math.min(1, a) * 255)
    }
  }
  ctx.putImageData(image, 0, 0)
  return { canvas, dpr, left: 0, top: -top, width: W / dpr, height: H / dpr }
}
