import { between, centroid, inertiaAboutOrigin, rotate, signedArea, splitConvex, type Piece, type Random, type Vec } from './geometry'
import type { Sprite } from './paint'

/**
 * The physics of a broken-off icicle and its pieces (owner, 26.11.2026: «Падать она должна с физикой… При нажатии на нее
 * действует инерция, она может удариться там об что-нибудь, от какой-нибудь блок и разбиться на кусочки мелкие»): rigid
 * bodies under gravity with their mass and moment of inertia from their own shape, a knock that pushes and spins them,
 * impacts on the blocks' edges with restitution and friction, and brittle fracture — a hard hit splits the ice into convex
 * pieces, the smallest where it struck, each thrown off with the energy of the blow, plus a puff of ice dust. Pieces that
 * come to rest melt away. All in CSS px and seconds; the window's blocks are the obstacles.
 *
 * The blocks' corners are round, as drawn (owner, 27.11.2026: «вода так и остается в воздухе, и она на скругленных краях
 * блока… куски льда в воздухе»): ice on a corner slides off its curve and falls past it, never resting on the square box's
 * missing corner; water stays on the flat of a top only.
 */
export interface Rect {
  left: number
  top: number
  right: number
  bottom: number
  /** Its corners' radius (px): no block in the box's corners beyond it. */
  radius?: number
  /** The block it is (the engine's; what lies on it moves with it). */
  el?: unknown
}

/** The y of the block's top at `x` (its rounded corners curving down to its sides); null beside it. */
export function surfaceTop(rect: Rect, x: number): number | null {
  if (x <= rect.left || x >= rect.right) return null
  const r = cornerRadius(rect)
  const off = x < rect.left + r ? rect.left + r - x : x > rect.right - r ? x - (rect.right - r) : 0
  return off > 0 ? rect.top + r - Math.sqrt(Math.max(0, r * r - off * off)) : rect.top
}

/** The flat of the block's top, between its rounded corners: where water may lie. */
export function flatOf(rect: Rect) {
  const r = cornerRadius(rect)
  return { left: rect.left + r, right: rect.right - r }
}

const cornerRadius = (rect: Rect) => Math.max(0, Math.min(rect.radius ?? 0, (rect.right - rect.left) / 2, (rect.bottom - rect.top) / 2))

export interface Body {
  /** The painted icicle this is (a piece of). */
  sprite: Sprite
  /** The part of the icicle that broke off (in the icicle's own coordinates): drawing is clipped to it. */
  clip: Vec[]
  /** The jagged line it broke along: fresh ice, drawn with a light edge. */
  breakLine: Vec[]
  /** This body: a convex piece in the icicle's coordinates, its fractured edges flagged. */
  piece: Piece
  /** Its centroid in the icicle's coordinates, and its outline around that centroid. */
  com: Vec
  local: Vec[]
  x: number
  y: number
  angle: number
  vx: number
  vy: number
  spin: number
  mass: number
  inertia: number
  radius: number
  /** Still a whole icicle: a hard hit shatters it. */
  whole: boolean
  restitution: number
  friction: number
  age: number
  still: number
  /** 1 → 0 while it melts. */
  alpha: number
  /** Seconds it lies still before melting starts. */
  restBeforeMelt: number
  /** The water it melts into where it lies (null: none can lie there, over a rounded corner). */
  puddle?: Puddle | null
  /** It touched something softly in the last step: settling down. */
  lying?: boolean
  /** How many of its corners touched a block in the last step: two and more, it lies on a side. */
  contacts?: number
  /**
   * It stood on one point right under its centre in the last step (a splinter upright on its tip): the side it tips over to,
   * -1 or 1; 0 otherwise.
   */
  upright?: number
  /** The block whose top it touched last: lying there, it moves with that block (a scroll, the page shifting). */
  on?: Rect
}

export interface Dust { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; glint: boolean; water: boolean }

export interface Drop { x: number; y: number; vy: number; r: number }

export interface World {
  bodies: Body[]
  dust: Dust[]
  drops: Drop[]
  rects: Rect[]
  wallLeft: number
  wallRight: number
  bottom: number
  /** The water of melted ice, drying away. */
  puddles: Puddle[]
  gravity: number
}

/** How hard ice must hit (normal speed, px/s) to shatter: a whole icicle almost always does; a piece breaks again on a hard hit only. */
const SHATTER_WHOLE = 170
const SHATTER_PIECE = 720
/**
 * A whole icicle breaks on whatever it touches first, however softly (owner, 27.11.2026: «сосулька длинная, и нажимаешь на нее
 * падает, то она не должна просто встать и стоять… Если она тонким этим кончиком упирается, она должна сломаться… Падать»):
 * a long one over a block just below it dropped too little for a hard hit and stood on its tip. Its touch counts as a hit of
 * at least this speed, enough to split it into a few pieces that fall.
 */
const WHOLE_TOUCH = SHATTER_WHOLE * 1.5
/** How fast a splinter left upright on its point starts to tip over (rad/s²): it falls on its side, never stands there. */
const TIP_OVER = 16
const DENSITY = 1

export function makeBody(sprite: Sprite, clip: Vec[], breakLine: Vec[], piece: Piece, at: { x: number; y: number; angle: number }, whole: boolean): Body | null {
  const area = Math.abs(signedArea(piece.poly))
  if (area < 0.6) return null
  const com = centroid(piece.poly)
  const local = piece.poly.map((p) => ({ x: p.x - com.x, y: p.y - com.y }))
  const radius = Math.max(...local.map((p) => Math.hypot(p.x, p.y)))
  const mass = area * DENSITY
  const inertia = Math.max(0.05, inertiaAboutOrigin(local) * DENSITY)
  const turned = rotate(com, at.angle)
  return {
    sprite, clip, breakLine, piece, com, local,
    x: at.x + turned.x, y: at.y + turned.y, angle: at.angle,
    vx: 0, vy: 0, spin: 0, mass, inertia, radius, whole,
    restitution: whole ? 0.12 : 0.18 + Math.min(0.3, 6 / (area + 10)),
    friction: 0.45, age: 0, still: 0, alpha: 1, restBeforeMelt: 0,
  }
}

/** The body's corners on screen. */
export function worldPoints(body: Body): Vec[] {
  const c = Math.cos(body.angle)
  const s = Math.sin(body.angle)
  return body.local.map((p) => ({ x: body.x + p.x * c - p.y * s, y: body.y + p.x * s + p.y * c }))
}

export interface Impact { body: Body; speed: number; x: number; y: number; nx: number; ny: number }

/**
 * The water a piece of ice melts into where it lies, drying away after it is gone (owner, 26.11.2026: «Потом она тает и
 * превращается в воду, потом испаряется»): 0–1 of its water, seconds left to dry once its ice is gone.
 */
export interface Puddle {
  x: number
  y: number
  width: number
  water: number
  dry: number
  drying: boolean
  /** The block it lies on (none: the window's lower edge): it moves with it. */
  on?: Rect
}

function contact(body: Body, px: number, py: number, nx: number, ny: number, depth: number, impacts: Impact[], correct = true, upright = false) {
  const rx = px - body.x
  const ry = py - body.y
  // the velocity of the touching point
  const vx = body.vx - body.spin * ry
  const vy = body.vy + body.spin * rx
  const vn = vx * nx + vy * ny
  // push out of the obstacle (once per obstacle, by its deepest point)
  if (correct) {
    const push = Math.max(0, depth - 0.05) * 0.85
    body.x += nx * push
    body.y += ny * push
  }
  if (vn >= 0) return
  const rn = rx * ny - ry * nx
  const k = 1 / body.mass + (rn * rn) / body.inertia
  // a slow touch does not bounce: resting contact, or the ice would tremble on the block for ever
  const restitution = -vn > 30 ? body.restitution : 0
  const j = (-(1 + restitution) * vn) / k
  body.vx += (j * nx) / body.mass
  body.vy += (j * ny) / body.mass
  body.spin += (rn * j) / body.inertia
  // friction along the surface
  const tx = -ny
  const ty = nx
  const vt = vx * tx + vy * ty
  const rt = rx * ty - ry * tx
  const kt = 1 / body.mass + (rt * rt) / body.inertia
  let jt = -vt / kt
  const limit = body.friction * j
  jt = Math.max(-limit, Math.min(limit, jt))
  body.vx += (jt * tx) / body.mass
  body.vy += (jt * ty) / body.mass
  body.spin += (rt * jt) / body.inertia
  // lying on its side a splinter does not keep spinning on one corner: rolling resistance of a slow touch; one standing upright
  // on its point is let tip over
  if (-vn < 80 && !upright) { body.spin *= 0.86; body.lying = true }
  if (body.whole) impacts.push({ body, speed: Math.max(-vn, WHOLE_TOUCH), x: px, y: py, nx, ny })
  else if (-vn > 40) impacts.push({ body, speed: -vn, x: px, y: py, nx, ny })
}

/**
 * The side a body stands upright to on the one point `p` it rests on, -1 or 1, or 0: the point is under its centre (within half
 * the centre's height above it) and the centre a few px above it — a splinter on its tip, not one lying on its side.
 */
function uprightOn(body: Body, p: Vec): number {
  const height = p.y - body.y
  const off = body.x - p.x
  if (height < 2.5 || Math.abs(off) > height * 0.5) return 0
  return Math.abs(off) > 0.05 ? Math.sign(off) : body.angle >= 0 ? 1 : -1
}

/**
 * Where a point inside a block's box meets the block: the way out of it and how deep it is in; null in a corner's rounded-off
 * part, where there is no block (the ice falls on past it). Falling ice meets the top while the point is shallow.
 */
function faceAt(rect: Rect, p: Vec, falling: boolean): { nx: number; ny: number; depth: number } | null {
  const r = cornerRadius(rect)
  if (r > 0) {
    const cx = p.x < rect.left + r ? rect.left + r : p.x > rect.right - r ? rect.right - r : NaN
    const cy = p.y < rect.top + r ? rect.top + r : p.y > rect.bottom - r ? rect.bottom - r : NaN
    if (!Number.isNaN(cx) && !Number.isNaN(cy)) {
      const dx = p.x - cx
      const dy = p.y - cy
      const d = Math.hypot(dx, dy)
      if (d >= r) return null
      return d < 1e-6 ? { nx: 0, ny: -1, depth: r } : { nx: dx / d, ny: dy / d, depth: r - d }
    }
  }
  const top = p.y - rect.top
  const left = p.x - rect.left
  const right = rect.right - p.x
  const bottom = rect.bottom - p.y
  if (top <= Math.min(left, right, bottom) || (falling && top < 18)) return { nx: 0, ny: -1, depth: top }
  if (left <= Math.min(right, bottom)) return { nx: -1, ny: 0, depth: left }
  if (right <= bottom) return { nx: 1, ny: 0, depth: right }
  return { nx: 0, ny: 1, depth: bottom }
}

/**
 * Points along the block's rounded corners (its square corners when they are not round) that ice at `near` (within `reach` px)
 * could touch: what pokes into ice lying across one. Corners far from the ice give none.
 */
function cornerPoints(rect: Rect, near: Vec, reach: number): Vec[] {
  const r = cornerRadius(rect)
  const corners = [
    { cx: rect.left + r, cy: rect.top + r, from: Math.PI },
    { cx: rect.right - r, cy: rect.top + r, from: Math.PI * 1.5 },
    { cx: rect.right - r, cy: rect.bottom - r, from: 0 },
    { cx: rect.left + r, cy: rect.bottom - r, from: Math.PI * 0.5 },
  ]
  const points: Vec[] = []
  for (const corner of corners) {
    if (Math.abs(near.x - corner.cx) > reach + r + 1 || Math.abs(near.y - corner.cy) > reach + r + 1) continue
    if (r < 0.5) { points.push({ x: corner.cx, y: corner.cy }); continue }
    for (let k = 0; k <= 4; k += 1) {
      const a = corner.from + (Math.PI / 2) * (k / 4)
      points.push({ x: corner.cx + r * Math.cos(a), y: corner.cy + r * Math.sin(a) })
    }
  }
  return points
}

/** How deep `p` is inside the convex outline `points` around `centre`, and the way out across its nearest edge; null outside. */
function insideBy(points: readonly Vec[], centre: Vec, p: Vec): { nx: number; ny: number; depth: number } | null {
  let best: { nx: number; ny: number; depth: number } | null = null
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i]!
    const b = points[(i + 1) % points.length]!
    const ex = b.x - a.x
    const ey = b.y - a.y
    const length = Math.hypot(ex, ey)
    if (length < 1e-6) continue
    // the edge's outward normal: away from the centre
    let nx = ey / length
    let ny = -ex / length
    if ((a.x + b.x) / 2 * nx + (a.y + b.y) / 2 * ny - (centre.x * nx + centre.y * ny) < 0) { nx = -nx; ny = -ny }
    const out = (p.x - a.x) * nx + (p.y - a.y) * ny
    if (out >= 0) return null
    if (!best || -out < best.depth) best = { nx, ny, depth: -out }
  }
  return best
}

function collide(body: Body, world: World, rects: readonly Rect[], impacts: Impact[]) {
  const points = worldPoints(body)
  for (const rect of rects) {
    if (body.x + body.radius < rect.left || body.x - body.radius > rect.right || body.y + body.radius < rect.top || body.y - body.radius > rect.bottom) continue
    // every corner in the block touches it: a splinter lying on its side rests on two, not rocking between them
    const touching: Array<{ x: number; y: number; nx: number; ny: number; depth: number }> = []
    for (const p of points) {
      if (p.x <= rect.left || p.x >= rect.right || p.y <= rect.top || p.y >= rect.bottom) continue
      const face = faceAt(rect, p, body.vy > 0)
      if (face) touching.push({ x: p.x, y: p.y, ...face })
    }
    // and the block's round corner poking into ice lying across it: the ice is pushed off it along its own edge, so it rolls
    // off the curve instead of sinking through it
    for (const p of cornerPoints(rect, body, body.radius)) {
      const into = insideBy(points, body, p)
      if (into) touching.push({ x: p.x, y: p.y, nx: -into.nx, ny: -into.ny, depth: into.depth })
    }
    touching.sort((a, b) => b.depth - a.depth)
    body.contacts = Math.max(body.contacts ?? 0, touching.length)
    if (touching.some((point) => point.ny < -0.5)) body.on = rect
    // resting on one point from below, right under its centre: upright on its tip
    const only = touching.length === 1 && touching[0]!.ny < -0.5 ? touching[0]! : null
    const upright = only ? uprightOn(body, only) : 0
    if (upright) body.upright = upright
    touching.forEach((point, index) => contact(body, point.x, point.y, point.nx, point.ny, point.depth, index === 0 ? impacts : [], index === 0, upright !== 0))
  }
  // the menu on the left and the window's right edge are walls; the window's lower edge a floor: ice falling past the blocks
  // strikes it and shatters there (owner, 26.11.2026: «когда сосулька падает за экран… будто она упирается в границу экрана…
  // и она должна ударяться об эту линию… и разбиваться»)
  for (const p of points) {
    if (p.x < world.wallLeft) contact(body, p.x, p.y, 1, 0, world.wallLeft - p.x, impacts)
    else if (p.x > world.wallRight) contact(body, p.x, p.y, -1, 0, p.x - world.wallRight, impacts)
    if (p.y > world.bottom) contact(body, p.x, p.y, 0, -1, p.y - world.bottom, impacts)
  }
}

/** Whether a body lies on something (for melting): a point of it just on the flat of a block's top, or on the window's lower edge. */
function resting(body: Body, world: World) {
  if (Math.hypot(body.vx, body.vy) > 24 || Math.abs(body.spin) > 1.5) return false
  const points = worldPoints(body)
  return points.some((p) => Math.abs(p.y - world.bottom) < 1.6) || world.rects.some((rect) => {
    const flat = flatOf(rect)
    return points.some((p) => p.x > flat.left - 1 && p.x < flat.right + 1 && Math.abs(p.y - rect.top) < 1.6)
  })
}

/** One step of `dt` seconds for one body against `rects` (call with small steps: 1/240 s); its hits go to `impacts`. */
export function stepBody(body: Body, world: World, rects: readonly Rect[], dt: number, impacts: Impact[]) {
  body.age += dt
  body.vy += world.gravity * dt
  // a little air: it does not fall like a stone in a vacuum, and a spinning splinter slows
  body.vx *= Math.exp(-dt * (0.35 + 6 / (body.mass + 20)))
  body.vy *= Math.exp(-dt * 0.12)
  body.spin *= Math.exp(-dt * 0.6)
  body.x += body.vx * dt
  body.y += body.vy * dt
  body.angle += body.spin * dt
  body.lying = false
  body.contacts = 0
  body.on = undefined
  body.upright = 0
  collide(body, world, rects, impacts)
  // upright on its point it does not stay so: it tips over to the side its centre leans to
  if (body.upright) body.spin += body.upright * TIP_OVER * dt
  // ice lying on a block settles: what is left of its sliding and turning dies out (one pass of contacts leaves a little);
  // lying flat on a side (two corners down) it stops turning at all, on one corner it may still tip over
  if (body.lying) {
    body.spin *= 0.8
    body.vx *= 0.94
    if ((body.contacts ?? 0) >= 2 && Math.abs(body.spin) < 8 && Math.hypot(body.vx, body.vy) < 40) { body.spin = 0; body.vx *= 0.85 }
  }
}

/** One step of every body against all the blocks. */
export function stepBodies(world: World, dt: number): Impact[] {
  const impacts: Impact[] = []
  for (const body of world.bodies) stepBody(body, world, world.rects, dt, impacts)
  return impacts
}

/**
 * The water a body lying still melts into: under it on the flat of the block it lies on, cut at the flat's ends (drawn at most
 * 1.3 times its half-width), or on the window's lower edge; null where no water can lie, over a rounded corner or beside a block.
 */
function puddleUnder(body: Body, world: World, random: Random): Puddle | null {
  const lowest = worldPoints(body).reduce((low, p) => (p.y > low.y ? p : low))
  const half = Math.max(3, body.radius * 1.5)
  const make = (x: number, y: number, width: number, on?: Rect): Puddle => {
    const puddle: Puddle = { x, y, width, water: 0, dry: between(random, 3, 6), drying: false, ...(on ? { on } : {}) }
    world.puddles.push(puddle)
    return puddle
  }
  if (Math.abs(lowest.y - world.bottom) < 2.5) return make(body.x, world.bottom, half)
  const rect = body.on ?? world.rects.find((one) => lowest.x > one.left && lowest.x < one.right && Math.abs(lowest.y - one.top) < 2.5)
  if (!rect) return null
  const flat = flatOf(rect)
  const from = Math.max(flat.left, body.x - half * 1.3)
  const to = Math.min(flat.right, body.x + half * 1.3)
  if (to - from < 3) return null
  return make((from + to) / 2, rect.top, (to - from) / 2 / 1.3, rect)
}

/** After the substeps of a frame: melting into water where the ice lies, the water drying, the bodies gone below the window. */
export function settleBodies(world: World, dt: number, random: Random) {
  for (const body of world.bodies) {
    if (resting(body, world)) {
      if (!body.restBeforeMelt) body.restBeforeMelt = between(random, 1.1, 2.6)
      body.still += dt
    } else body.still = Math.max(0, body.still - dt * 2)
    if ((body.restBeforeMelt && body.still > body.restBeforeMelt) || body.age > 11) {
      body.alpha -= dt / 1.6
      // lying, it melts into a little water under it: on the flat of the block's top only, none over its rounded corner or
      // beside it (the water runs off there); on the window's lower edge as it comes
      if (body.still > 0 && body.puddle === undefined) body.puddle = puddleUnder(body, world, random)
      if (body.puddle) body.puddle.water = Math.min(1, body.puddle.water + dt / 1.6)
    }
  }
  const kept = world.bodies.filter((body) => body.alpha > 0 && body.y - body.radius < world.bottom + 40)
  for (const body of world.bodies) if (body.puddle && !kept.includes(body)) body.puddle.drying = true
  world.bodies = kept
  // the water dries away (it evaporates: thinner and smaller)
  for (const puddle of world.puddles) if (puddle.drying) { puddle.dry -= dt; puddle.water = Math.min(puddle.water, puddle.dry / 2.5) }
  world.puddles = world.puddles.filter((puddle) => !puddle.drying || puddle.dry > 0)
}

export function stepDust(world: World, dt: number) {
  for (const dust of world.dust) {
    dust.life += dt
    dust.vy += world.gravity * (dust.water ? 1 : 0.55) * dt
    dust.vx *= Math.exp(-dt * (dust.water ? 0.4 : 2.4))
    dust.vy *= Math.exp(-dt * (dust.water ? 0.1 : 1.1))
    dust.x += dust.vx * dt
    dust.y += dust.vy * dt
    for (const rect of world.rects) {
      const top = surfaceTop(rect, dust.x)
      if (top !== null && dust.y > top && dust.y < top + 10 && dust.vy > 0) {
        dust.y = top
        dust.vy *= -0.25
        dust.vx *= 0.6
      }
    }
    // and on the window's lower edge
    if (dust.y > world.bottom && dust.vy > 0) {
      dust.y = world.bottom
      dust.vy *= -0.25
      dust.vx *= 0.6
    }
  }
  world.dust = world.dust.filter((dust) => dust.life < dust.max && dust.y < world.bottom + 20)
}

/**
 * Shatters a body hit at (x, y) on a surface with the normal (nx, ny) at `speed`: convex pieces, more and smaller near the
 * hit, thrown back off the surface and apart, plus ice dust. Returns null if the hit is too soft to break it.
 */
export function shatter(body: Body, impact: Impact, random: Random): { bodies: Body[]; dust: Dust[] } | null {
  const threshold = body.whole ? SHATTER_WHOLE : SHATTER_PIECE * (1 + 20 / (body.mass + 4))
  if (impact.speed < threshold) return null
  const area = body.mass / DENSITY
  // where it hit, in the icicle's own coordinates
  const back = rotate({ x: impact.x - body.x, y: impact.y - body.y }, -body.angle)
  const hit = { x: back.x + body.com.x, y: back.y + body.com.y }
  const energy = Math.min(1, impact.speed / 1400)
  const sizeFactor = Math.min(2.2, Math.sqrt(area) / 9)
  const target = Math.round(Math.max(2, Math.min(body.whole ? 26 : 5, (body.whole ? 4 : 1) + sizeFactor * (3 + 12 * energy))))
  const pieces: Piece[] = [body.piece]
  const minArea = 0.9
  let attempts = 0
  while (pieces.length < target && attempts < target * 8) {
    attempts += 1
    // a piece to split: big ones and the ones near the hit
    const weights = pieces.map((piece) => {
      const a = Math.abs(signedArea(piece.poly))
      if (a < minArea * 3) return 0
      const c = centroid(piece.poly)
      return a * (1 + 4 * Math.exp(-Math.hypot(c.x - hit.x, c.y - hit.y) / 9))
    })
    const total = weights.reduce((sum, w) => sum + w, 0)
    if (total <= 0) break
    let roll = random() * total
    let index = 0
    while (index < weights.length - 1 && roll > weights[index]!) { roll -= weights[index]!; index += 1 }
    const piece = pieces[index]!
    const c = centroid(piece.poly)
    const size = Math.sqrt(Math.abs(signedArea(piece.poly)))
    const point = { x: c.x + (random() - 0.5) * size * 0.5, y: c.y + (random() - 0.5) * size * 0.6 }
    // icicles break mostly across their length, splinters split along it
    const across = random() < 0.62
    const angle = across ? (random() - 0.5) * 0.9 : Math.PI / 2 + (random() - 0.5) * 0.5
    const split = splitConvex(piece, point, { x: Math.cos(angle), y: Math.sin(angle) })
    if (!split) continue
    if (Math.abs(signedArea(split[0].poly)) < minArea || Math.abs(signedArea(split[1].poly)) < minArea) continue
    pieces.splice(index, 1, split[0], split[1])
  }
  const bodies: Body[] = []
  for (const piece of pieces) {
    const made = makeBody(body.sprite, body.clip, body.breakLine, piece, { x: body.x - rotate(body.com, body.angle).x, y: body.y - rotate(body.com, body.angle).y, angle: body.angle }, false)
    if (!made) continue
    // the velocity this part had, then bounced off the surface
    const rx = made.x - body.x
    const ry = made.y - body.y
    let vx = body.vx - body.spin * ry
    let vy = body.vy + body.spin * rx
    const vn = vx * impact.nx + vy * impact.ny
    const bounce = between(random, 0.08, 0.38)
    if (vn < 0) { vx -= (1 + bounce) * vn * impact.nx; vy -= (1 + bounce) * vn * impact.ny }
    // and thrown apart from the hit, up off the surface
    let dx = made.x - impact.x
    let dy = made.y - impact.y
    const dist = Math.hypot(dx, dy) || 1
    dx /= dist; dy /= dist
    const near = Math.exp(-dist / 14)
    const burst = impact.speed * between(random, 0.1, 0.36) * (0.35 + 0.65 * near)
    const ux = dx * 0.65 + impact.nx * 0.75 + (random() - 0.5) * 0.5
    const uy = dy * 0.65 + impact.ny * 0.75
    const ul = Math.hypot(ux, uy) || 1
    made.vx = vx * 0.55 + (ux / ul) * burst
    made.vy = vy * 0.35 + (uy / ul) * burst
    made.spin = body.spin * 0.5 + (random() - 0.5) * (8 + 220 / (made.mass + 6)) * (0.4 + energy)
    made.age = 0
    bodies.push(made)
  }
  const dust: Dust[] = []
  const count = Math.round(Math.min(70, 8 + impact.speed / 30 + area / 6))
  for (let n = 0; n < count; n += 1) {
    const spread = (random() - 0.5) * Math.PI * 0.95
    const baseAngle = Math.atan2(impact.ny, impact.nx)
    const a = baseAngle + spread
    const speed = between(random, 40, 120 + impact.speed * 0.55)
    dust.push({
      x: impact.x + (random() - 0.5) * 4, y: impact.y - random() * 2,
      vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
      life: 0, max: between(random, 0.35, 1.05), size: between(random, 0.45, 1.5), glint: random() < 0.28, water: false,
    })
  }
  return { bodies, dust }
}
