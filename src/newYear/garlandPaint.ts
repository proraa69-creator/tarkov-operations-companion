import { BULB_COLORS, bulbLevel, bulbSeed, type GarlandState } from './lights'

/**
 * The garlands of the window drawn (owner, 26.11.2026, his sketch and photos of old Soviet glass garlands; then: «провод
 * смотрится как веревка… 2-3 провода перепутанных… не плотно скручены… в разнобой… где-то узел… гирлянда не должна
 * провисать… по серой линии, чуть выше серой… не должна дергаться… прикреплена к верхнему блоку… на всех вкладках… эффект
 * стекла… чуть-чуть прозрачными, когда они выключены… светиться должны только сами лампочки, а вокруг свет не надо»):
 * the wires, the glass bulbs, the menu's garland round the chosen button, the lights under a hovered button's glass. Nothing
 * here touches the page: it is drawn in the garland's own thread (garlandWorker.ts), on the page only where a canvas
 * cannot be handed over (GarlandOverlay.tsx measures the page and tells it).
 */

/** A canvas to paint on: off the page in a thread, an element on the page. */
function makeCanvas(width: number, height: number): GarlandSurface {
  if (typeof OffscreenCanvas === 'function') return new OffscreenCanvas(Math.max(1, width), Math.max(1, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, width)
  canvas.height = Math.max(1, height)
  return canvas
}

export type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
export type GarlandSurface = OffscreenCanvas | HTMLCanvasElement
type Shape = 'lantern' | 'hex' | 'candle' | 'globe'
export interface Point { x: number; y: number }
interface Bulb { x: number; y: number; index: number; shape: Shape; scale: number; tilt: number }

/** The top bar's canvas: this much over its lower edge, the rest below, where the bulbs hang. */
export const ABOVE = 14
export const BELOW = 74
/** The wires run just over the bar's grey edge. */
export const LIFT = 4
/** The remote's cord. */
export const REMOTE_DROP = 30

const SHAPES: readonly Shape[] = ['lantern', 'hex', 'candle', 'lantern', 'globe', 'hex']

function rgba(hex: string, alpha: number) {
  const value = parseInt(hex.slice(1), 16)
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`
}
function shade(hex: string, factor: number) {
  const value = parseInt(hex.slice(1), 16)
  const channel = (shift: number) => Math.max(0, Math.min(255, Math.round(((value >> shift) & 255) * factor)))
  return `#${[16, 8, 0].map((shift) => channel(shift).toString(16).padStart(2, '0')).join('')}`
}

/** A line through these points resampled every `step` px, with its length so far at each point. */
export function resample(points: readonly Point[], step: number) {
  const out: Array<Point & { s: number }> = []
  let s = 0
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i], b = points[i + 1]
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    const steps = Math.max(1, Math.round(length / step))
    for (let j = 0; j < steps; j += 1) out.push({ x: a.x + (b.x - a.x) * j / steps, y: a.y + (b.y - a.y) * j / steps, s: s + length * j / steps })
    s += length
  }
  const last = points[points.length - 1]
  out.push({ ...last, s })
  return out
}

/** Rounded corners (Chaikin): a path laid by hand, not drawn with a ruler. */
function rounded(points: readonly Point[], rounds = 2) {
  let path = points.slice()
  for (let round = 0; round < rounds; round += 1) {
    const next: Point[] = [path[0]]
    for (let i = 0; i < path.length - 1; i += 1) {
      const a = path[i], b = path[i + 1]
      next.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 }, { x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 })
    }
    next.push(path[path.length - 1])
    path = next
  }
  return path
}

/** A smooth wander in about −1…1 along a wire: three waves of uneven lengths, the same for the same seed. */
function wander(s: number, seed: number) {
  return 0.55 * Math.sin(s / (34 + bulbSeed(seed) * 40) + bulbSeed(seed + 1) * 6.283)
    + 0.3 * Math.sin(s / (85 + bulbSeed(seed + 2) * 90) + bulbSeed(seed + 3) * 6.283)
    + 0.15 * Math.sin(s / (13 + bulbSeed(seed + 4) * 10) + bulbSeed(seed + 5) * 6.283)
}

// ------------------------------------------------------------------------------------------------------------------------
// The wires: two or three loose strands, tangled
// ------------------------------------------------------------------------------------------------------------------------

interface StrandPoint { x: number; y: number; s: number; z: number }
interface Tangle {
  strands: StrandPoint[][]
  /** Where two strands cross, which one is in front. */
  crossings: Array<{ x: number; y: number; front: number; back: number; i: number }>
  /** The clips: where, and the bundle's direction there. */
  clips: Array<Point & { angle: number }>
  width: number
  spread: number
  seed: number
}
interface TangleOptions {
  strands: number
  seed: number
  /** How far the strands stray from each other, px. */
  spread: number
  /** One strand's thickness, px. */
  width: number
  /** Where clips hold the bundle together (lengths along it). */
  clips: number[]
  /** Where the strands knot round each other. */
  knots: number[]
  /** A strand hanging a little lower over a stretch. */
  sags: Array<{ strand: number; from: number; to: number; depth: number }>
}

function indexAt(points: ReadonlyArray<{ s: number }>, s: number) {
  let low = 0, high = points.length - 1
  while (low < high) {
    const middle = (low + high) >> 1
    if (points[middle].s < s) low = middle + 1
    else high = middle
  }
  return low
}

function tangle(guide: readonly Point[], options: TangleOptions): Tangle {
  const line = resample(guide, 2)
  const normals = line.map((_, i) => {
    const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)]
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
    let nx = -(b.y - a.y) / length, ny = (b.x - a.x) / length
    if (ny < 0 || (ny === 0 && nx < 0)) { nx = -nx; ny = -ny }
    return { nx, ny }
  })
  const strands: StrandPoint[][] = Array.from({ length: options.strands }, () => [])
  line.forEach((point, i) => {
    const { nx, ny } = normals[i]
    let pinch = 1
    for (const clip of options.clips) pinch *= 1 - Math.exp(-(((point.s - clip) / 9) ** 2))
    for (let k = 0; k < options.strands; k += 1) {
      const base = (k - (options.strands - 1) / 2) * options.spread * 0.55
      let offset = (base + options.spread * wander(point.s, options.seed + k * 17)) * (0.12 + 0.88 * pinch)
      let z = wander(point.s, options.seed + 101 + k * 31)
      for (const knot of options.knots) {
        const weight = Math.exp(-(((point.s - knot) / 8) ** 2))
        if (weight < 0.01) continue
        // a knot: the strands wound tight round each other for a few turns
        const phase = ((point.s - knot) / 5.5) * Math.PI * 2 + (k * Math.PI * 2) / options.strands
        offset = offset * (1 - weight) + weight * options.spread * 0.75 * Math.sin(phase)
        z = z * (1 - weight) + weight * Math.cos(phase)
      }
      let droop = 0
      for (const sag of options.sags) {
        if (sag.strand === k && point.s > sag.from && point.s < sag.to) droop += sag.depth * Math.sin((Math.PI * (point.s - sag.from)) / (sag.to - sag.from)) ** 2
      }
      strands[k].push({ x: point.x + nx * offset, y: point.y + ny * offset + droop * pinch, s: point.s, z })
    }
  })
  const crossings: Tangle['crossings'] = []
  for (let a = 0; a < options.strands; a += 1) for (let b = a + 1; b < options.strands; b += 1) {
    let previous = 0
    for (let i = 0; i < line.length; i += 1) {
      const { nx, ny } = normals[i]
      const side = Math.sign((strands[a][i].x - strands[b][i].x) * nx + (strands[a][i].y - strands[b][i].y) * ny)
      if (previous && side && side !== previous) {
        const front = strands[a][i].z >= strands[b][i].z ? a : b
        crossings.push({ x: (strands[a][i].x + strands[b][i].x) / 2, y: (strands[a][i].y + strands[b][i].y) / 2, front, back: front === a ? b : a, i })
      }
      if (side) previous = side
    }
  }
  const clips = options.clips.map((s) => {
    const i = indexAt(line, s)
    const a = line[Math.max(0, i - 2)], b = line[Math.min(line.length - 1, i + 2)]
    return { x: line[i].x, y: line[i].y, angle: Math.atan2(b.y - a.y, b.x - a.x) }
  })
  return { strands, crossings, clips, width: options.width, spread: options.spread, seed: options.seed }
}

function strandPath(context: Context2D, points: readonly StrandPoint[], from: number, to: number, dx = 0, dy = 0) {
  context.beginPath()
  context.moveTo(points[from].x + dx, points[from].y + dy)
  for (let i = from + 1; i <= to; i += 1) context.lineTo(points[i].x + dx, points[i].y + dy)
}

/** One insulated strand: dark green PVC, darker at its edges, a gloss toward the light in pieces of uneven strength. */
function paintStrand(context: Context2D, points: readonly StrandPoint[], width: number, seed: number, from = 0, to = points.length - 1) {
  context.lineCap = 'round'
  context.lineJoin = 'round'
  strandPath(context, points, from, to)
  context.strokeStyle = '#071209'
  context.lineWidth = width
  context.stroke()
  strandPath(context, points, from, to)
  context.strokeStyle = '#173a20'
  context.lineWidth = width * 0.68
  context.stroke()
  // the gloss: always the same pieces (counted from the strand's start), so a part painted again over a crossing matches
  for (let i = from - (from % 3); i < to; i += 3) {
    const a = points[Math.max(from, i)], b = points[Math.min(to, i + 3)]
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
    let nx = -(b.y - a.y) / length, ny = (b.x - a.x) / length
    if (nx * -0.45 + ny * -0.9 < 0) { nx = -nx; ny = -ny }
    const off = width * 0.2
    const strength = 0.22 + 0.34 * (0.5 + 0.5 * wander(a.s, seed))
    context.strokeStyle = `rgba(196, 238, 202, ${strength.toFixed(3)})`
    context.lineWidth = Math.max(0.45, width * 0.2)
    context.beginPath()
    context.moveTo(a.x + nx * off, a.y + ny * off)
    context.lineTo(b.x + nx * off, b.y + ny * off)
    context.stroke()
  }
}

/** A small clear plastic clip holding the bundle, nailed to the panel above it. */
function paintClip(context: Context2D, clip: Point & { angle: number }, across: number) {
  context.save()
  context.translate(clip.x, clip.y)
  context.rotate(clip.angle)
  const half = across / 2
  context.fillStyle = 'rgba(0, 0, 0, 0.35)'
  context.beginPath()
  context.roundRect(-2.6, -half + 1.2, 5.6, across + 1, 2)
  context.fill()
  const body = context.createLinearGradient(-3, 0, 3, 0)
  body.addColorStop(0, 'rgba(230, 236, 232, 0.14)')
  body.addColorStop(0.45, 'rgba(250, 252, 250, 0.32)')
  body.addColorStop(1, 'rgba(200, 210, 204, 0.12)')
  context.fillStyle = body
  context.beginPath()
  context.roundRect(-3, -half, 6, across, 2.2)
  context.fill()
  context.strokeStyle = 'rgba(255, 255, 255, 0.3)'
  context.lineWidth = 0.55
  context.stroke()
  // the nail into the panel
  context.fillStyle = '#5e6461'
  context.beginPath()
  context.arc(0, -half - 0.6, 1.7, 0, Math.PI * 2)
  context.fill()
  context.fillStyle = 'rgba(255, 255, 255, 0.6)'
  context.beginPath()
  context.arc(-0.5, -half - 1.1, 0.55, 0, Math.PI * 2)
  context.fill()
  context.restore()
}

/** The bundle: its shadow, the strands back to front, every crossing set right (the one in front over the other), the clips. */
export function paintTangle(context: Context2D, wires: Tangle) {
  context.save()
  context.filter = 'blur(1.4px)'
  context.strokeStyle = 'rgba(0, 0, 0, 0.5)'
  context.lineWidth = wires.width + 0.8
  context.lineCap = 'round'
  for (const points of wires.strands) {
    strandPath(context, points, 0, points.length - 1, 0.6, 2.2)
    context.stroke()
  }
  context.restore()
  const order = wires.strands.map((points, k) => ({ k, z: points.reduce((sum, point) => sum + point.z, 0) / points.length })).sort((a, b) => a.z - b.z).map((entry) => entry.k)
  for (const k of order) paintStrand(context, wires.strands[k], wires.width, wires.seed + k * 7)
  const rank = new Map(order.map((k, n) => [k, n]))
  for (const crossing of wires.crossings) {
    if ((rank.get(crossing.front) ?? 0) > (rank.get(crossing.back) ?? 0)) continue
    const points = wires.strands[crossing.front]
    context.save()
    context.beginPath()
    context.arc(crossing.x, crossing.y, wires.width * 2.2 + 1, 0, Math.PI * 2)
    context.clip()
    paintStrand(context, points, wires.width, wires.seed + crossing.front * 7, Math.max(0, crossing.i - 9), Math.min(points.length - 1, crossing.i + 9))
    context.restore()
  }
  for (const clip of wires.clips) paintClip(context, clip, wires.spread * 1.6 + wires.width * 2 + 4)
}

/** A thin lead from a strand down to a bulb's socket. */
export function paintLead(context: Context2D, from: Point, to: Point, width: number) {
  context.lineCap = 'round'
  context.strokeStyle = '#071209'
  context.lineWidth = width
  context.beginPath()
  context.moveTo(from.x, from.y)
  context.lineTo(to.x, to.y)
  context.stroke()
  context.strokeStyle = '#1c4326'
  context.lineWidth = width * 0.55
  context.stroke()
}

// ------------------------------------------------------------------------------------------------------------------------
// The bulbs: glass, after the owner's photos
// ------------------------------------------------------------------------------------------------------------------------

interface GlassForm { path: () => void; left: number; right: number; top: number; bottom: number; lamp: Point; reach: number }

/**
 * Coloured glass round a small clear lamp: see-through and deep at the edges when off, the lamp's filament showing; filled with
 * its light when on. Over it what glass shows of the room: a long soft streak of a window on the left, a sharp spot near the
 * top, a thin light down the right edge.
 */
function paintGlass(context: Context2D, form: GlassForm, color: string, lit: boolean) {
  const { left, right, top, bottom, lamp } = form
  const width = right - left, height = bottom - top
  context.save()
  if (lit) {
    // the glass's own glow just round its edge, nothing on the wall (owner: «вокруг свет не надо»)
    context.shadowColor = rgba(color, 0.55)
    context.shadowBlur = 2.2
  }
  form.path()
  const body = context.createLinearGradient(left, 0, right, 0)
  const alpha = lit ? 0.9 : 0.44
  body.addColorStop(0, rgba(shade(color, lit ? 0.5 : 0.3), Math.min(1, alpha + 0.24)))
  body.addColorStop(0.24, rgba(shade(color, lit ? 0.88 : 0.58), alpha))
  body.addColorStop(0.52, rgba(shade(color, lit ? 1.08 : 0.72), alpha * 0.78))
  body.addColorStop(0.8, rgba(shade(color, lit ? 0.8 : 0.52), alpha))
  body.addColorStop(1, rgba(shade(color, lit ? 0.44 : 0.28), Math.min(1, alpha + 0.26)))
  context.fillStyle = body
  context.fill()
  context.restore()
  context.save()
  form.path()
  context.clip()
  if (lit) {
    const light = context.createRadialGradient(lamp.x, lamp.y, 0, lamp.x, lamp.y, form.reach)
    light.addColorStop(0, 'rgba(255, 252, 238, 1)')
    light.addColorStop(0.16, 'rgba(255, 242, 206, 0.95)')
    light.addColorStop(0.48, rgba(shade(color, 1.3), 0.7))
    light.addColorStop(1, rgba(color, 0))
    context.globalCompositeOperation = 'lighter'
    context.fillStyle = light
    context.fillRect(left - 2, top - 2, width + 4, height + 4)
    context.globalCompositeOperation = 'source-over'
  } else {
    // the little lamp inside, clear glass and its filament
    context.strokeStyle = 'rgba(255, 255, 255, 0.26)'
    context.lineWidth = 0.4
    context.beginPath()
    context.ellipse(lamp.x, lamp.y - 0.6, 1.5, 3.1, 0, 0, Math.PI * 2)
    context.stroke()
    context.strokeStyle = 'rgba(62, 50, 38, 0.8)'
    context.lineWidth = 0.32
    context.beginPath()
    context.moveTo(lamp.x - 0.9, lamp.y - 2.6)
    for (let step = 0; step <= 6; step += 1) context.lineTo(lamp.x + (step % 2 ? 0.75 : -0.75), lamp.y - 2.2 + step * 0.55)
    context.stroke()
  }
  // the glass thicker at its edges
  form.path()
  context.strokeStyle = rgba(shade(color, 0.28), lit ? 0.5 : 0.72)
  context.lineWidth = 1.5
  context.stroke()
  // the room in it
  const streak = context.createLinearGradient(left + width * 0.12, 0, left + width * 0.32, 0)
  streak.addColorStop(0, 'rgba(255, 255, 255, 0)')
  streak.addColorStop(0.5, `rgba(255, 255, 255, ${lit ? 0.42 : 0.58})`)
  streak.addColorStop(1, 'rgba(255, 255, 255, 0)')
  context.fillStyle = streak
  context.beginPath()
  context.roundRect(left + width * 0.12, top + height * 0.14, width * 0.2, height * 0.58, width * 0.1)
  context.fill()
  context.fillStyle = 'rgba(255, 255, 255, 0.92)'
  context.beginPath()
  context.ellipse(left + width * 0.3, top + height * 0.13, width * 0.06, height * 0.035, -0.4, 0, Math.PI * 2)
  context.fill()
  context.strokeStyle = `rgba(255, 255, 255, ${lit ? 0.22 : 0.3})`
  context.lineWidth = 0.5
  context.beginPath()
  context.moveTo(right - width * 0.12, top + height * 0.2)
  context.quadraticCurveTo(right - width * 0.04, top + height * 0.5, right - width * 0.14, bottom - height * 0.14)
  context.stroke()
  context.restore()
  // a hair of an outline, where glass meets air
  form.path()
  context.strokeStyle = 'rgba(0, 0, 0, 0.32)'
  context.lineWidth = 0.4
  context.stroke()
}

/** The socket every bulb sits in: dark green plastic, ribbed, a gloss. */
function socket(context: Context2D, width: number, height: number) {
  const body = context.createLinearGradient(-width / 2, 0, width / 2, 0)
  body.addColorStop(0, '#06110a')
  body.addColorStop(0.35, '#22452d')
  body.addColorStop(0.6, '#143021')
  body.addColorStop(1, '#050d07')
  context.fillStyle = body
  context.beginPath()
  context.roundRect(-width / 2, 0, width, height, width * 0.24)
  context.fill()
  context.fillStyle = 'rgba(0, 0, 0, 0.4)'
  for (const at of [0.38, 0.62]) context.fillRect(-width / 2, height * at, width, height * 0.07)
  context.fillStyle = 'rgba(200, 240, 205, 0.24)'
  context.fillRect(-width * 0.28, height * 0.08, width * 0.11, height * 0.8)
}

/** One bulb as it is, unlit or lit, hanging from (0, 0). */
function paintBulb(context: Context2D, shape: Shape, color: string, lit: boolean) {
  if (shape === 'globe') {
    socket(context, 5.4, 4.8)
    paintGlass(context, { path: () => { context.beginPath(); context.arc(0, 10.2, 6.2, 0, Math.PI * 2) }, left: -6.2, right: 6.2, top: 4, bottom: 16.4, lamp: { x: 0, y: 10.2 }, reach: 6.4 }, color, lit)
    return
  }
  if (shape === 'candle') {
    // a red marbled holder with the flame-shaped glass (the owner's second photo)
    const holder = context.createLinearGradient(-3.4, 0, 3.4, 0)
    holder.addColorStop(0, '#5e0c09')
    holder.addColorStop(0.4, '#c8352a')
    holder.addColorStop(0.7, '#ad241b')
    holder.addColorStop(1, '#4e0a07')
    context.fillStyle = holder
    context.beginPath()
    context.roundRect(-3.4, 0, 6.8, 10, 1.2)
    context.fill()
    context.strokeStyle = 'rgba(255, 196, 186, 0.3)'
    context.lineWidth = 0.6
    context.beginPath()
    context.moveTo(-2, 1.5)
    context.bezierCurveTo(1, 3, -1.5, 6, 1.6, 8.6)
    context.stroke()
    const flame = () => {
      context.beginPath()
      context.moveTo(-3.2, 10)
      context.bezierCurveTo(-5.2, 14, -2.6, 20, 0, 24)
      context.bezierCurveTo(2.6, 20, 5.2, 14, 3.2, 10)
      context.closePath()
    }
    paintGlass(context, { path: flame, left: -4.6, right: 4.6, top: 10, bottom: 24, lamp: { x: 0, y: 15.5 }, reach: 6 }, color, lit)
    return
  }
  socket(context, 7, 6.2)
  if (shape === 'hex') {
    // a faceted lantern under a hexagonal cap (the owner's first photo)
    const cap = context.createLinearGradient(-6.4, 0, 6.4, 0)
    cap.addColorStop(0, shade(color, 0.3))
    cap.addColorStop(0.5, rgba(color, lit ? 0.85 : 0.55))
    cap.addColorStop(1, shade(color, 0.26))
    context.fillStyle = cap
    context.beginPath()
    context.moveTo(-5.6, 6)
    context.lineTo(5.6, 6)
    context.lineTo(6.4, 8.6)
    context.lineTo(-6.4, 8.6)
    context.closePath()
    context.fill()
    const outline = () => {
      context.beginPath()
      context.moveTo(-6.2, 8.6)
      context.lineTo(6.2, 8.6)
      context.lineTo(7.6, 22.5)
      context.lineTo(-7.6, 22.5)
      context.closePath()
    }
    paintGlass(context, { path: outline, left: -7.6, right: 7.6, top: 8.6, bottom: 22.5, lamp: { x: 0, y: 15.5 }, reach: 8 }, color, lit)
    // the facets' edges catch the light
    context.strokeStyle = lit ? 'rgba(255, 246, 226, 0.4)' : 'rgba(255, 255, 255, 0.22)'
    context.lineWidth = 0.55
    for (const [bottom, top] of [[-4.2, -2.6], [4.2, 2.6]]) {
      context.beginPath()
      context.moveTo(top, 8.8)
      context.lineTo(bottom, 22.3)
      context.stroke()
    }
    return
  }
  // a ribbed glass lantern, wide at the bottom (the old garlands' «фонарики»)
  const top = 6.2, bottom = 23
  const outline = () => {
    context.beginPath()
    context.moveTo(-3.4, top)
    context.bezierCurveTo(-4.4, top + 6, -7.8, bottom - 7, -7.6, bottom - 1.6)
    context.quadraticCurveTo(0, bottom + 2.4, 7.6, bottom - 1.6)
    context.bezierCurveTo(7.8, bottom - 7, 4.4, top + 6, 3.4, top)
    context.closePath()
  }
  paintGlass(context, { path: outline, left: -7.8, right: 7.8, top, bottom: bottom + 1, lamp: { x: 0, y: top + 9 }, reach: 9 }, color, lit)
  for (const [rib, alpha] of [[-4.4, 0.2], [-1.5, 0.3], [1.5, 0.28], [4.4, 0.18]] as const) {
    context.strokeStyle = lit ? `rgba(255, 248, 228, ${alpha + 0.1})` : `rgba(255, 255, 255, ${alpha * 0.7})`
    context.lineWidth = 0.6
    context.beginPath()
    context.moveTo(rib * 0.45, top + 1)
    context.quadraticCurveTo(rib * 0.95, top + 9, rib * 1.55, bottom - 2)
    context.stroke()
    context.strokeStyle = 'rgba(0, 0, 0, 0.14)'
    context.beginPath()
    context.moveTo(rib * 0.45 + 0.8, top + 1)
    context.quadraticCurveTo(rib * 0.95 + 0.8, top + 9, rib * 1.55 + 0.8, bottom - 2)
    context.stroke()
  }
  context.strokeStyle = lit ? 'rgba(255, 240, 210, 0.45)' : 'rgba(255, 255, 255, 0.22)'
  context.lineWidth = 0.7
  context.beginPath()
  context.ellipse(0, bottom - 1.2, 7.4, 1.5, 0, 0, Math.PI)
  context.stroke()
}

const BULB_BOX = { width: 22, height: 30 }
const SPRITE_ZOOM = 4
const sprites = new Map<string, GarlandSurface>()
/** A bulb drawn once at four times its size, lit or not. */
export function bulbSprite(shape: Shape, color: string, lit: boolean) {
  const key = `${shape}|${color}|${lit ? 1 : 0}`
  let sprite = sprites.get(key)
  if (!sprite) {
    sprite = makeCanvas(BULB_BOX.width * SPRITE_ZOOM, BULB_BOX.height * SPRITE_ZOOM)
    const context = sprite.getContext('2d') as Context2D | null
    if (context) {
      context.scale(SPRITE_ZOOM, SPRITE_ZOOM)
      context.translate(BULB_BOX.width / 2, 1)
      paintBulb(context, shape, color, lit)
    }
    sprites.set(key, sprite)
  }
  return sprite
}

export function drawBulb(context: Context2D, bulb: Bulb, color: string, level: number) {
  context.save()
  context.translate(bulb.x, bulb.y)
  context.rotate(bulb.tilt)
  context.scale(bulb.scale / SPRITE_ZOOM, bulb.scale / SPRITE_ZOOM)
  const x = -(BULB_BOX.width * SPRITE_ZOOM) / 2, y = -SPRITE_ZOOM
  context.drawImage(bulbSprite(bulb.shape, color, false), x, y)
  if (level > 0.01) {
    context.globalAlpha = Math.min(1, level)
    context.drawImage(bulbSprite(bulb.shape, color, true), x, y)
  }
  context.restore()
}

/** Bunches of one to three bulbs hanging from the strands, every so often along the bundle. */
function bunches(wires: Tangle, total: number, skip: (s: number) => boolean, first: number, seed: number, sizes: readonly [number, number, number], spacing: readonly [number, number]) {
  const bulbs: Bulb[] = []
  const leads: Array<[Point, Point]> = []
  let index = first
  let bunch = seed
  for (let s = 24 + bulbSeed(seed) * 22; s < total - 10; s += spacing[0] + bulbSeed(bunch + 300) * (spacing[1] - spacing[0])) {
    bunch += 1
    if (skip(s)) continue
    const roll = bulbSeed(bunch + 500)
    const count = roll < 0.42 ? 1 : roll < 0.8 ? 2 : 3
    for (let n = 0; n < count; n += 1) {
      const strand = wires.strands[Math.floor(bulbSeed(index + 77) * wires.strands.length)]
      const at = strand[Math.min(strand.length - 1, indexAt(strand, s) + n * 2)]
      const fan = count === 1 ? (bulbSeed(bunch + 40) - 0.5) * 0.3 : (n - (count - 1) / 2) * 0.5 + (bulbSeed(index + 80) - 0.5) * 0.15
      const drop = 2 + bulbSeed(index + 130) * 8
      const end = { x: at.x + Math.sin(-fan) * drop, y: at.y + Math.cos(fan) * drop }
      leads.push([at, end])
      const size = bulbSeed(index + 170)
      bulbs.push({ ...end, index, shape: SHAPES[Math.floor(bulbSeed(index + 210) * SHAPES.length)], scale: sizes[size < 0.33 ? 0 : size < 0.75 ? 1 : 2], tilt: fan })
      index += 1
    }
  }
  return { bulbs, leads, next: index }
}

// ------------------------------------------------------------------------------------------------------------------------
// Where it all hangs
// ------------------------------------------------------------------------------------------------------------------------

interface HeaderLayout { key: string; width: number; wires: Tangle; bulbs: Bulb[]; leads: Array<[Point, Point]>; line: Point[] }

/** In the top bar's canvas: the bundle along the bar's lower edge from end to end, the clips, the bulbs (none by the remote). */
export function measureHeader(width: number, remoteX: number): HeaderLayout {
  const y = ABOVE - LIFT
  const guide = [{ x: -6, y }, { x: width + 6, y }]
  const total = width + 12
  const clips: number[] = []
  for (let s = 40 + bulbSeed(3) * 70; s < total - 24; s += 150 + bulbSeed(Math.floor(s) + 11) * 120) clips.push(s)
  const knots: number[] = []
  for (let s = 140 + bulbSeed(7) * 140; s < total - 40; s += 260 + bulbSeed(Math.floor(s) + 5) * 320) {
    if (clips.every((clip) => Math.abs(clip - s) > 30)) knots.push(s)
  }
  // between some clips one strand hangs a little lower (owner: «один провод где-то чуть-чуть провисает»), now and then two
  const sags = clips.slice(0, -1).flatMap((clip, n) => {
    const span = { from: clip + 12, to: clips[n + 1] - 12 }
    const first = Math.floor(bulbSeed(n + 60) * 3)
    return [
      ...(bulbSeed(n + 40) < 0.62 ? [{ strand: first, ...span, depth: 3 + bulbSeed(n + 80) * 5 }] : []),
      ...(bulbSeed(n + 44) < 0.2 ? [{ strand: (first + 1) % 3, from: span.from + 20, to: span.to - 10, depth: 2 + bulbSeed(n + 84) * 3 }] : []),
    ]
  })
  const wires = tangle(guide, { strands: 3, seed: 11, spread: 3.3, width: 2.1, clips, knots, sags })
  const remoteS = remoteX + 6
  // a bunch every 36–82 px (owner, 26.11.2026: «сделай гирлянду сверху более частой… мало лампочек. Добавь еще чуть-чуть»;
  // before, every 52–112 px: about two fifths more bulbs now)
  const hung = bunches(wires, total, (s) => Math.abs(s - remoteS) < 26 || clips.some((clip) => Math.abs(clip - s) < 11), 0, 0, [1, 1.2, 1.42], [36, 82])
  return { key: `${width}|${Math.round(remoteX)}`, width, wires, bulbs: hung.bulbs, leads: hung.leads, line: resample(guide, 8) }
}

/** The menu and its chosen button, in the menu's own coordinates (its scrolled content), read on the page. */
export interface MenuRects { width: number; height: number; left: number; top: number; right: number; bottom: number; leadY: number | null; scrollTop: number }
export const menuKey = (rects: MenuRects) => [rects.width, rects.height, rects.left, rects.top, rects.right, rects.bottom, rects.leadY ?? -1, rects.scrollTop].map(Math.round).join(',')

interface MenuLayout { key: string; width: number; height: number; wires: Tangle[]; bulbs: Bulb[]; leads: Array<[Point, Point]>; area: { x: number; y: number; w: number; h: number } }

/**
 * In the menu's own coordinates (its canvas scrolls with it): the lead from the top bar's garland down to the chosen button,
 * and the garland laid round the button from side to side (owner: «влево-вправо, так крепилась не просто по кругу ровно, а
 * именно хаотично немного»), clipped at both ends, its end hanging.
 */
export function menuLayout(rects: MenuRects): MenuLayout {
  const { width, height, left, top, right, bottom, leadY } = rects
  const key = menuKey(rects)
  const jitter = (n: number, amount: number) => (bulbSeed(n + 900) - 0.5) * amount
  const middle = (top + bottom) / 2
  // each run laid by hand: here it rides up, there it dips, never a ruler's line
  const along = (from: number, to: number, y: number, steps: number, seed: number) =>
    Array.from({ length: steps + 1 }, (_, n) => ({ x: from + ((to - from) * n) / steps + jitter(seed + n * 3, 9), y: y + jitter(seed + n * 3 + 1, 11) + (n > 0 && n < steps ? Math.sin((n / steps) * Math.PI) * jitter(seed + 7, 8) : 0) }))
  const loop = rounded([
    { x: right - 10, y: top - 3 },
    ...along(right - 22, left + 14, top - 2, 6, 10),
    { x: left - 6 + jitter(40, 3), y: top + 6 }, { x: left - 9 + jitter(41, 3), y: middle + 3 }, { x: left - 3, y: bottom - 1 },
    ...along(left + 14, right - 16, bottom + 2, 6, 60),
    { x: right + 6 + jitter(80, 3), y: bottom - 3 }, { x: right + 8 + jitter(81, 3), y: middle - 4 }, { x: right - 4, y: top - 4 },
    { x: right - 30, y: top + 3 }, { x: right - 42, y: top - 1 },
    // the end, hanging loose
    { x: right - 47, y: top + 4 }, { x: right - 49, y: top + 13 },
  ], 2)
  const loopLine = resample(loop, 2)
  const total = loopLine[loopLine.length - 1].s
  const sAt = (x: number, y: number) => loopLine.reduce((best, point) => (Math.hypot(point.x - x, point.y - y) < Math.hypot(best.x - x, best.y - y) ? point : best), loopLine[0]).s
  const loopWires = tangle(loop, { strands: 2, seed: 41, spread: 1.7, width: 1.6, clips: [sAt(left - 8, middle), sAt(right + 7, middle)], knots: [total * 0.33], sags: [] })
  const wires = [loopWires]
  if (leadY !== null) {
    const start = { x: width + 2, y: leadY }
    const end = { x: right - 8, y: top - 3 }
    const lead: Point[] = []
    for (let step = 0; step <= 24; step += 1) {
      const u = step / 24, v = 1 - u
      const c1 = { x: start.x - 10, y: start.y + (end.y - start.y) * 0.35 }
      const c2 = { x: end.x + 14, y: end.y - 24 }
      lead.push({ x: v * v * v * start.x + 3 * v * v * u * c1.x + 3 * v * u * u * c2.x + u * u * u * end.x, y: v * v * v * start.y + 3 * v * v * u * c1.y + 3 * v * u * u * c2.y + u * u * u * end.y })
    }
    wires.push(tangle(lead, { strands: 2, seed: 47, spread: 1.4, width: 1.5, clips: [], knots: [], sags: [] }))
  }
  const hung = bunches(loopWires, total - 8, () => false, 100, 140, [0.52, 0.58, 0.64], [24, 44])
  // pointing out of the button, more or less
  const cx = (left + right) / 2
  for (const bulb of hung.bulbs) {
    const out = Math.atan2(bulb.y - middle, (bulb.x - cx) * 0.3)
    bulb.tilt = out - Math.PI / 2 + (bulbSeed(bulb.index + 33) - 0.5) * 0.6
  }
  // the part of the canvas the garland covers: only that is redrawn
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  const take = (x: number, y: number) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y) }
  for (const each of wires) for (const strand of each.strands) for (const point of strand) take(point.x, point.y)
  for (const bulb of hung.bulbs) take(bulb.x, bulb.y)
  const x = Math.max(0, Math.floor(x0 - 26)), y = Math.max(0, Math.floor(y0 - 26))
  const area = { x, y, w: Math.max(1, Math.min(width, Math.ceil(x1 + 26)) - x), h: Math.max(1, Math.min(height, Math.ceil(y1 + 26)) - y) }
  return { key, width, height, wires, bulbs: hung.bulbs, leads: hung.leads, area }
}

/**
 * Lights behind glass on a hovered menu button (owner: «как будто лампочки, гирлянды за стеклом… свет… раза в 4-5 больше. И они
 * должны в разных местах мигать, не как по гирлянде… по одной линии, а в разных местах»): points scattered over the whole pane,
 * each a hard bright centre and a wide soft light, each blinking at its own pace and moment.
 */
export function drawGlassLights(context: Context2D, width: number, height: number, seed: number, now: number, fade: number) {
  context.clearRect(0, 0, width, height)
  const count = Math.max(6, Math.round(width / 24))
  context.globalCompositeOperation = 'lighter'
  for (let n = 0; n < count; n += 1) {
    const x = (0.05 + 0.9 * bulbSeed(seed + n * 3)) * width
    const y = (0.15 + 0.7 * bulbSeed(seed + n * 7 + 1)) * height
    const color = BULB_COLORS[(n * 5 + seed) % BULB_COLORS.length]
    const pace = 0.8 + bulbSeed(seed + n * 11) * 1.5
    const pulse = Math.pow(Math.max(0, Math.sin((now / 1000) * pace + bulbSeed(seed + n * 13) * 6.283)), 2.2)
    const level = fade * (0.1 + 0.9 * pulse)
    const reach = 46 + bulbSeed(seed + n * 17) * 16
    const halo = context.createRadialGradient(x, y, 0, x, y, reach)
    halo.addColorStop(0, rgba(color, 0.5 * level))
    halo.addColorStop(0.3, rgba(color, 0.2 * level))
    halo.addColorStop(1, rgba(color, 0))
    context.fillStyle = halo
    context.beginPath()
    context.arc(x, y, reach, 0, Math.PI * 2)
    context.fill()
    context.fillStyle = `rgba(255, 250, 235, ${(0.95 * level).toFixed(3)})`
    context.beginPath()
    context.arc(x, y, 1.5, 0, Math.PI * 2)
    context.fill()
  }
  context.globalCompositeOperation = 'source-over'
}

// ------------------------------------------------------------------------------------------------------------------------
// A frame of every garland of the window
// ------------------------------------------------------------------------------------------------------------------------

interface Drawn<L> { surface: GarlandSurface; context: Context2D | null; layout: L | null; cache: { key: string; image: GarlandSurface } | null }
interface Glass { surface: GarlandSurface; context: Context2D | null; width: number; height: number; seed: number; since: number; leaving: number; done: boolean }

/** A canvas this size (backing pixels); a resize clears it and its state. */
function fit(surface: GarlandSurface, width: number, height: number) {
  if (surface.width !== width || surface.height !== height) {
    surface.width = width
    surface.height = height
    return true
  }
  return false
}

/** The wires and the unlit bulbs, drawn once per layout. */
function cacheOf(width: number, height: number, dpr: number, paint: (context: Context2D) => void) {
  const image = makeCanvas(Math.round(width * dpr), Math.round(height * dpr))
  const context = image.getContext('2d') as Context2D | null
  if (context) {
    context.setTransform(dpr, 0, 0, dpr, 0, 0)
    paint(context)
  }
  return image
}

/**
 * What the garlands' thread keeps: the top bar's canvas and its width, the menu's canvas and its chosen button, the hovered
 * buttons' canvases, the remote's state. A frame lays the lit bulbs over the cached wires at their level.
 */
export class GarlandPainter {
  private header: (Drawn<HeaderLayout> & { width: number; remoteX: number }) | null = null
  private menu: (Drawn<MenuLayout> & { rects: MenuRects | null; cleared: boolean }) | null = null
  private readonly glass = new Map<number, Glass>()
  private dpr = 1
  private state: GarlandState = { on: true, mode: 0 }

  setDpr(dpr: number) { this.dpr = dpr }
  setState(state: GarlandState) { this.state = state }

  setHeaderSurface(surface: GarlandSurface) {
    if (this.header?.surface !== surface) this.header = { surface, context: surface.getContext('2d') as Context2D | null, layout: null, cache: null, width: 0, remoteX: 0 }
  }

  /** The top bar's width (CSS px) and where along it the remote hangs. */
  setHeader(width: number, remoteX: number) {
    if (!this.header) return
    this.header.width = width
    this.header.remoteX = remoteX
  }

  setMenuSurface(surface: GarlandSurface) {
    if (this.menu?.surface !== surface) this.menu = { surface, context: surface.getContext('2d') as Context2D | null, layout: null, cache: null, rects: null, cleared: true }
  }

  setMenu(rects: MenuRects | null) {
    if (!this.menu) return
    this.menu.rects = rects
    if (!rects || this.menu.layout?.key !== menuKey(rects)) { this.menu.layout = null; this.menu.cache = null }
  }

  addGlass(id: number, surface: GarlandSurface, width: number, height: number, seed: number, now: number) {
    this.glass.set(id, { surface, context: surface.getContext('2d') as Context2D | null, width, height, seed, since: now, leaving: 0, done: false })
  }
  /** The pointer came back before the lights were out: they come up again from where they were. */
  enterGlass(id: number, now: number) {
    const lights = this.glass.get(id)
    if (lights) { lights.leaving = 0; lights.done = false; lights.since = now - 220 }
  }
  leaveGlass(id: number, now: number) {
    const lights = this.glass.get(id)
    if (lights && !lights.leaving) lights.leaving = now
  }
  dropGlass(id: number) { this.glass.delete(id) }

  /** Frames are needed: the bulbs are lit, or a hovered button's lights blink or fade. */
  moving() {
    if (this.state.on) return true
    for (const lights of this.glass.values()) if (!lights.done && lights.context) return true
    return false
  }

  draw(now: number) {
    const dpr = this.dpr
    const { on, mode } = this.state
    const levelOf = (bulb: Bulb) => (on ? bulbLevel(mode, bulb.index, now) : 0)
    const colorOf = (bulb: Bulb) => BULB_COLORS[bulb.index % BULB_COLORS.length]
    const sway = (bulb: Bulb, amount: number) => (on ? { ...bulb, tilt: bulb.tilt + Math.sin(now / 1500 + bulbSeed(bulb.index) * 12) * amount } : bulb)

    // the top bar's garland
    const header = this.header
    if (header?.context && header.width > 0) {
      const { context } = header
      if (!header.layout || header.layout.key !== `${header.width}|${Math.round(header.remoteX)}`) header.layout = measureHeader(header.width, header.remoteX)
      const layout = header.layout
      const height = ABOVE + BELOW
      fit(header.surface, Math.round(header.width * dpr), Math.round(height * dpr))
      const key = `${layout.key}|${dpr}`
      if (header.cache?.key !== key) {
        header.cache = {
          key,
          image: cacheOf(header.width, height, dpr, (cached) => {
            paintTangle(cached, layout.wires)
            for (const [from, to] of layout.leads) paintLead(cached, from, to, 1.2)
          }),
        }
      }
      context.setTransform(1, 0, 0, 1, 0, 0)
      context.clearRect(0, 0, header.surface.width, header.surface.height)
      context.drawImage(header.cache.image, 0, 0)
      context.setTransform(dpr, 0, 0, dpr, 0, 0)
      for (const bulb of layout.bulbs) drawBulb(context, sway(bulb, 0.035), colorOf(bulb), levelOf(bulb))
    }

    // the menu's garland, on its canvas inside the menu, redrawn round it only
    const menu = this.menu
    if (menu?.context) {
      const { context } = menu
      if (!menu.rects) {
        if (!menu.cleared) { context.setTransform(1, 0, 0, 1, 0, 0); context.clearRect(0, 0, menu.surface.width, menu.surface.height); menu.cleared = true }
      } else {
        if (!menu.layout) menu.layout = menuLayout(menu.rects)
        const layout = menu.layout
        const resized = fit(menu.surface, Math.round(layout.width * dpr), Math.round(layout.height * dpr))
        const key = `${layout.key}|${dpr}`
        context.setTransform(1, 0, 0, 1, 0, 0)
        if (menu.cache?.key !== key || resized) {
          menu.cache = {
            key,
            image: cacheOf(layout.width, layout.height, dpr, (cached) => {
              for (const wires of layout.wires) paintTangle(cached, wires)
              for (const [from, to] of layout.leads) paintLead(cached, from, to, 1)
            }),
          }
          // the garland moved: nothing of the old one stays
          context.clearRect(0, 0, menu.surface.width, menu.surface.height)
        }
        menu.cleared = false
        const area = { x: Math.floor(layout.area.x * dpr), y: Math.floor(layout.area.y * dpr), w: Math.ceil(layout.area.w * dpr), h: Math.ceil(layout.area.h * dpr) }
        context.clearRect(area.x, area.y, area.w, area.h)
        context.drawImage(menu.cache.image, area.x, area.y, area.w, area.h, area.x, area.y, area.w, area.h)
        context.setTransform(dpr, 0, 0, dpr, 0, 0)
        for (const bulb of layout.bulbs) drawBulb(context, bulb, colorOf(bulb), levelOf(bulb))
      }
    }

    // the hovered menu buttons' lights under glass
    for (const lights of this.glass.values()) {
      if (lights.done || !lights.context) continue
      const fade = lights.leaving ? Math.max(0, 1 - (now - lights.leaving) / 260) : Math.min(1, (now - lights.since) / 220)
      fit(lights.surface, Math.round(lights.width * dpr), Math.round(lights.height * dpr))
      lights.context.setTransform(dpr, 0, 0, dpr, 0, 0)
      drawGlassLights(lights.context, lights.width, lights.height, lights.seed, now, fade)
      if (lights.leaving && fade <= 0) lights.done = true
    }
  }
}
