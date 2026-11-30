import { ICICLES_CLEARED_EVENT, WINTER_THAW_EVENT, type IcicleLook } from '../winter'
import { dentSnow, meltSnow, snowDepth } from '../snowLink'
import { between, convexHull, seeded, type Piece, type Random, type Vec } from './geometry'
import { makeIcicle, hitsIcicle, rowAt, STEP, type IcicleShape } from './shape'
import { ICE_LOOKS, paintEave, paintIcicle, type IceLook, type Sprite } from './paint'
import { flatOf, makeBody, settleBodies, shatter, stepBody, stepDust, surfaceTop, type Body, type Impact, type Puddle, type Rect, type World } from './physics'
import { playCrack, playShatter, playTinkle } from './sound'
import { cornersOf } from '../blockCorners'

/**
 * The icicles of a winter scheme (src/winter/winter.ts): clusters hanging from the top bar's lower edge — not everywhere,
 * a few combs of them with gaps between, longer in a comb's middle — and a few on the garland's wire in the New Year
 * build. A click on a big one snaps it off: it falls turning with the push it got, strikes a block's edge and shatters,
 * and its pieces bounce, slide and melt (physics.ts). A stub stays, and the icicle grows back in a minute or two.
 * A thawing day («Смена дня и ночи» by day) lets one or two big ones go by themselves in a run of the app: a drop at the
 * tip, then it slips off with hardly a push. Never in the cold evening or at night.
 *
 * Two canvases: the hanging icicles, painted once and again only when one changes; and the moving ice, drawn only while
 * something moves. Nothing is drawn while the window is not in use (app/appActivity.ts).
 */
type RGB = readonly [number, number, number]

/**
 * px (times the look's scale): a big icicle, the ones the bonus asks for. The eave's ordinary ones are at most 44 (4 + 16 + 24 in
 * buildEave), the big ones 46–92, and every long comb has one of 48–80.
 */
const BIG_ICICLE = 45
/** How many icicles drip again and again in a thaw (the others now and then). */
const DRIPPERS = 4

interface Slot {
  id: number
  seed: number
  /** Where it hangs, in window CSS px. */
  x: number
  y: number
  full: number
  length: number
  stoutness: number
  shape: IcicleShape
  sprite: Sprite
  state: 'whole' | 'cracking' | 'stub' | 'growing'
  /** The stub's polygon (above the break), drawn in place of the whole icicle. */
  stub: Vec[] | null
  stubLength: number
  /** When the state ends (ms, performance clock). */
  until: number
  clickable: boolean
  onWire: boolean
  /** Which growing back is running: a newer one (it was knocked off while growing) stops the older. */
  growth?: number
}

/**
 * A growing icicle as it is drawn (paintStill): the whole one squeezed down to its length now. Knocked off while it grows, this is
 * the piece that falls.
 */
function squeezed(slot: Slot): { shape: IcicleShape; sprite: Sprite } {
  const k = slot.length / slot.full
  if (slot.state !== 'growing' && !(slot.state === 'cracking' && k < 0.995)) return { shape: slot.shape, sprite: slot.sprite }
  if (k > 0.995) return { shape: slot.shape, sprite: slot.sprite }
  const s = slot.shape
  const count = Math.max(2, Math.floor((s.length * k) / STEP) + 1)
  const rows = Array.from({ length: count }, (_, j) => {
    const row = s.rows[Math.min(s.rows.length - 1, Math.round(j / k))]!
    return { cx: row.cx, r: row.r, dr: row.dr / k }
  })
  return {
    shape: { ...s, length: s.length * k, rows, outline: s.outline.map((p) => ({ x: p.x, y: p.y * k })), hull: s.hull.map((p) => ({ x: p.x, y: p.y * k })) },
    sprite: { ...slot.sprite, top: slot.sprite.top * k, height: slot.sprite.height * k },
  }
}

interface Cluster { x: number; width: number; sprite: Sprite }

interface Forming { slot: Slot; grown: number; time: number; total: number }

const SUBSTEP = 1 / 240
const GRAVITY = 2600
const CRACK_MS = 90

/*
 * The icicles the day melts off in one run of the app, whatever scheme or page (owner, 26.11.2026: «Днем рандомно… за время
 * сессии может упасть одна-две сосульки сами, типа растаять, подтаять и упасть… А ночью такого не будет происходить»).
 */
const THAW_MAX = Math.random() < 0.5 ? 1 : 2
let thawFalls = 0
/** When the next one may go (ms, the wall clock); 0 until the first thawing day of the run starts the wait. */
let thawNextAt = 0
const minutes = (from: number, to: number) => (from + Math.random() * (to - from)) * 60_000

/**
 * The painted icicles, kept between layouts (owner, 26.11.2026: «нужна оптимизация»): each picture is worked out pixel by
 * pixel, so a resize, a page with another top bar or the same light again takes the ones already painted.
 */
const SPRITE_CACHE_SIZE = 600
const sprites = new Map<string, { shape: IcicleShape; sprite: Sprite }>()
function cachedIcicle(seed: number, length: number, stoutness: number, look: IceLook, lookId: string, dpr: number, glow: RGB) {
  const key = `${seed}|${length.toFixed(2)}|${stoutness.toFixed(4)}|${lookId}|${dpr}|${glow.join(',')}`
  let hit = sprites.get(key)
  if (!hit) {
    const shape = makeIcicle(seed, length, { stoutness })
    hit = { shape, sprite: paintIcicle(shape, look, dpr, glow) }
    sprites.set(key, hit)
    if (sprites.size > SPRITE_CACHE_SIZE) sprites.delete(sprites.keys().next().value!)
  }
  return hit
}
const BLOCKS = '.content .panel, .content .stat-card'

export interface IcicleOptions {
  look: IcicleLook
  drips: boolean
  glow?: RGB
  /** A thawing day: now and then an icicle melts off by itself. */
  thaw?: boolean
}

export class IcicleEngine {
  private readonly still: HTMLCanvasElement
  private readonly moving: HTMLCanvasElement
  private look: IceLook
  private lookId: IcicleLook
  private drips: boolean
  private thaw: boolean
  private glow: RGB
  private dpr = 1
  private slots: Slot[] = []
  private clusters: Cluster[] = []
  private wires: Vec[][] = []
  private random: Random = seeded(1)
  private world: World = { bodies: [], dust: [], drops: [], rects: [], wallLeft: 0, wallRight: 0, bottom: 0, gravity: GRAVITY, puddles: [] }
  /** The water of melted ice that has wetted the snow under it already. */
  private wetted = new WeakSet<Puddle>()
  private ignore = new WeakMap<Body, Set<Element>>()
  private rectEls: Element[] = []
  private frame = 0
  private last = 0
  private hovered: Slot | null = null
  private cracking: Array<{ slot: Slot; start: number; push: number; at: Vec }> = []
  private forming: Forming[] = []
  private timers: number[] = []
  private eaveY = 68
  private left = 238
  private canvasTop = 0
  private active = true
  private disposed = false
  private scrollY = 0
  private nextId = 1

  constructor(still: HTMLCanvasElement, moving: HTMLCanvasElement, options: IcicleOptions) {
    this.still = still
    this.moving = moving
    this.lookId = options.look
    this.look = ICE_LOOKS[options.look]
    this.drips = options.drips
    this.thaw = options.thaw ?? false
    this.glow = options.glow ?? this.look.glow
    this.scrollY = window.scrollY
    this.layout()
    window.addEventListener('resize', this.onResize)
    window.addEventListener('pointermove', this.onPointerMove, { passive: true })
    window.addEventListener('scroll', this.onScroll, { passive: true, capture: true })
    window.addEventListener('raidos-garland-wire', this.onWire)
    window.addEventListener(WINTER_THAW_EVENT, this.onThawNow)
    still.addEventListener('pointerdown', this.onPointerDown)
    const known = (window as Window & { __raidosGarlandWire?: { wires?: Vec[][] } }).__raidosGarlandWire
    if (known?.wires) this.setWires(known.wires)
    this.scheduleDrip()
    this.timers.push(window.setInterval(this.checkThaw, 20_000))
  }

  /** Another look (the scheme changed) or another light on the ice (the hour changed). */
  update(options: IcicleOptions) {
    const glow = options.glow ?? ICE_LOOKS[options.look].glow
    const changed = options.look !== this.lookId || glow.join() !== this.glow.join()
    const dripsBegin = options.drips && !this.drips
    this.drips = options.drips
    this.thaw = options.thaw ?? false
    // the thaw's hour came (or the scheme drips): the drips start now, not at the next start of the app
    if (dripsBegin) this.scheduleDrip()
    if (!changed) return
    this.lookId = options.look
    this.look = ICE_LOOKS[options.look]
    this.glow = glow
    this.layout()
  }

  setActive(active: boolean) {
    if (active === this.active) return
    this.active = active
    if (active) { this.ensureLoop(); this.scheduleDrip() } else this.stopLoop()
  }

  dispose() {
    this.disposed = true
    this.stopLoop()
    window.clearTimeout(this.dripTimer)
    for (const timer of this.timers) { window.clearTimeout(timer); window.clearInterval(timer) }
    window.removeEventListener('resize', this.onResize)
    window.removeEventListener('pointermove', this.onPointerMove)
    window.removeEventListener('scroll', this.onScroll, { capture: true })
    window.removeEventListener('raidos-garland-wire', this.onWire)
    window.removeEventListener(WINTER_THAW_EVENT, this.onThawNow)
    this.still.removeEventListener('pointerdown', this.onPointerDown)
  }

  /** The icicles that can be knocked off, where they hang (window CSS px): the dev console and the tests. */
  breakable() {
    return this.slots.filter((slot) => slot.clickable && slot.state === 'whole').map((slot) => ({ x: slot.x + slot.shape.rows[Math.round(slot.shape.rows.length / 2)]!.cx, y: slot.y + slot.full * 0.5, length: slot.full }))
  }

  /* ---------- where the icicles hang ---------- */

  private layout() {
    const bar = document.querySelector('.topbar')?.getBoundingClientRect()
    const side = document.querySelector('.sidebar')?.getBoundingClientRect()
    this.eaveY = bar ? bar.bottom : 68
    this.left = side && side.width > 0 ? side.right : 0
    this.dpr = Math.min(2, window.devicePixelRatio || 1)
    const width = Math.max(0, window.innerWidth - this.left)
    this.canvasTop = this.eaveY - 14
    const height = 236
    for (const canvas of [this.still]) {
      canvas.style.left = `${this.left}px`
      canvas.style.top = `${this.canvasTop}px`
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      canvas.width = Math.ceil(width * this.dpr)
      canvas.height = Math.ceil(height * this.dpr)
    }
    this.moving.width = Math.ceil(window.innerWidth * this.dpr)
    this.moving.height = Math.ceil(window.innerHeight * this.dpr)
    this.world.wallLeft = this.left
    this.world.wallRight = window.innerWidth
    this.world.bottom = window.innerHeight
    this.buildEave(width)
    this.buildWireIcicles()
    this.paintStill()
  }

  private buildEave(width: number) {
    // the same icicles every start of the day, wherever the window is (a seed of the date)
    const day = Math.floor(Date.now() / 86_400_000)
    const random = seeded(day * 977 + width)
    this.random = seeded(Date.now() & 0xffff)
    const look = this.look
    this.slots = this.slots.filter((slot) => slot.onWire)
    this.clusters = []
    let x = between(random, 20, 110)
    while (x < width - 30) {
      const span = Math.min(width - 20 - x, between(random, 36, 170))
      if (span < 24) break
      const startIndex = this.slots.length
      let cx = x + between(random, 3, 7)
      while (cx < x + span - 3) {
        const along = (cx - x) / span
        const middle = 1 - Math.abs(along - 0.5) * 2
        let length = 4 + 16 * Math.pow(random(), 1.7) + middle * between(random, 3, 24)
        if (random() < 0.16 * middle + 0.02) length = between(random, 46, 92)
        // the right part of the window has the pages' buttons under the bar: short icicles there
        if (x + this.left > window.innerWidth * 0.74) length = Math.min(length, 26)
        length *= look.scale
        this.slots.push(this.makeSlot(this.left + cx, this.eaveY, length, look.stoutness * between(random, 0.8, 1.25), Math.floor(random() * 1e9), false))
        cx += between(random, 3.5, 10) + length * 0.05
      }
      // at least one big icicle in a long comb
      const comb = this.slots.slice(startIndex)
      if (span > 110 && !comb.some((slot) => slot.full > 44) && comb.length) {
        const slot = comb[Math.floor(comb.length / 2)]!
        Object.assign(slot, this.makeSlot(slot.x, slot.y, between(random, 48, 80) * look.scale, slot.stoutness, slot.seed, false), { id: slot.id })
      }
      this.clusters.push({ x: this.left + x, width: span, sprite: paintEave(span, look, Math.floor(random() * 1e6), this.dpr) })
      x += span + between(random, 70, 300)
    }
  }

  private makeSlot(x: number, y: number, length: number, stoutness: number, seed: number, onWire: boolean): Slot {
    const { shape, sprite } = cachedIcicle(seed, length, stoutness, this.look, this.lookId, this.dpr, this.glow)
    return {
      id: this.nextId++, seed, x, y, full: length, length, stoutness, shape, sprite,
      state: 'whole', stub: null, stubLength: 0, until: 0, clickable: length >= 20, onWire,
    }
  }

  private onWire = (event: Event) => {
    const detail = (event as CustomEvent<{ wires?: Vec[][] }>).detail
    this.setWires(detail?.wires ?? [])
  }

  private setWires(wires: Vec[][]) {
    this.wires = wires.filter((wire) => Array.isArray(wire) && wire.length > 1)
    this.buildWireIcicles()
    this.paintStill()
  }

  /**
   * The wire along the top bar's lower edge would hang its icicles into the eave's own combs: there it has none (the garland's
   * wire is the bar's edge since 26.11.2026, a few pixels above the eave).
   */
  private overEave(point: Vec) {
    return Math.abs(point.y - this.eaveY) < 16 && this.clusters.some((cluster) => point.x > cluster.x - 14 && point.x < cluster.x + cluster.width + 14)
  }

  /** «В один из гирлянды сверху висит… каких-нибудь сосулек добавить несколько штук. Не везде»: a few on the top wire. */
  private buildWireIcicles() {
    this.slots = this.slots.filter((slot) => !slot.onWire)
    const wire = this.wires[0]
    if (!wire) return
    const free = wire.map((point, index) => ({ point, index })).filter(({ point }) => point.x >= this.left + 4 && !this.overEave(point))
    if (!free.length) return
    const random = seeded(4049 + wire.length)
    const spots = 2 + Math.floor(random() * 2)
    for (let n = 0; n < spots; n += 1) {
      const centre = free[Math.floor((0.12 + 0.76 * ((n + random() * 0.8) / spots)) * (free.length - 1))]!.index
      const count = 2 + Math.floor(random() * 4)
      for (let k = 0; k < count; k += 1) {
        const point = wire[Math.min(wire.length - 1, Math.max(0, centre + k * 2 - count))]
        if (!point || point.x < this.left + 4 || this.overEave(point)) continue
        const length = (5 + 22 * Math.pow(random(), 1.4)) * this.look.scale
        this.slots.push(this.makeSlot(point.x + (random() - 0.5) * 2, point.y + 1, length, this.look.stoutness * 0.9, Math.floor(random() * 1e9), true))
      }
    }
  }

  /* ---------- the hanging icicles' picture ---------- */

  private paintStill() {
    const ctx = this.still.getContext('2d')
    if (!ctx) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, this.still.width, this.still.height)
    ctx.setTransform(this.dpr, 0, 0, this.dpr, -this.left * this.dpr, -this.canvasTop * this.dpr)
    // a soft shadow under the ice: clear ice casts a light one
    ctx.shadowColor = 'rgba(0, 0, 0, 0.42)'
    ctx.shadowBlur = 5 * this.dpr
    ctx.shadowOffsetX = 1.2 * this.dpr
    ctx.shadowOffsetY = 3 * this.dpr
    for (const slot of this.slots) {
      if (slot.state === 'cracking') continue
      const s = slot.sprite
      if (slot.state === 'stub' && slot.stub) {
        ctx.save()
        ctx.translate(slot.x, slot.y)
        pathOf(ctx, slot.stub)
        ctx.clip()
        ctx.drawImage(s.canvas, s.left, s.top, s.width, s.height)
        ctx.restore()
      } else if (slot.state === 'growing') {
        // growing back: the whole icicle drawn shorter from its base, no new picture for each step
        const k = Math.max(0.05, slot.length / slot.full)
        ctx.drawImage(s.canvas, slot.x + s.left, slot.y + s.top * k, s.width, s.height * k)
      } else ctx.drawImage(s.canvas, slot.x + s.left, slot.y + s.top, s.width, s.height)
    }
    ctx.shadowColor = 'transparent'
    for (const cluster of this.clusters) {
      const s = cluster.sprite
      ctx.drawImage(s.canvas, cluster.x + s.left, this.eaveY + s.top, s.width, s.height)
    }
  }

  /* ---------- the pointer ---------- */

  /**
   * The icicle a click there knocks off: a whole one, or one growing back, at the size it has now (owner, 27.11.2026: «некоторые
   * сосульки, они уже большие, но их нельзя почему-то разбить… есть те, которые растут, и пока они растут, их тоже можно
   * разбить» — the big ones that would not break were growing back still, slowly at the end).
   */
  private slotAt(x: number, y: number) {
    for (let i = this.slots.length - 1; i >= 0; i -= 1) {
      const slot = this.slots[i]!
      if (!slot.clickable) continue
      const slack = slot.full > 40 ? 3 : 2.5
      if (slot.state === 'whole' && hitsIcicle(slot.shape, x - slot.x, y - slot.y, slack)) return slot
      if (slot.state === 'growing' && slot.length >= 6 && hitsIcicle(slot.shape, x - slot.x, (y - slot.y) * (slot.full / slot.length), slack)) return slot
    }
    return null
  }

  private onPointerMove = (event: PointerEvent) => {
    if (event.pointerType === 'touch') return
    const y = event.clientY
    const over = y >= this.eaveY - 2 && y <= this.canvasTop + 236 ? this.slotAt(event.clientX, y) : null
    if (over === this.hovered) return
    this.hovered = over
    this.still.style.pointerEvents = over ? 'auto' : 'none'
    this.still.style.cursor = over ? 'pointer' : ''
  }

  private onPointerDown = (event: PointerEvent) => {
    const slot = this.slotAt(event.clientX, event.clientY)
    if (!slot) return
    event.preventDefault()
    event.stopPropagation()
    this.crack(slot, { x: event.clientX - slot.x, y: event.clientY - slot.y })
    // the Easter egg (owner, 26.11.2026: «Если сбить все сосульки, которые… можно сбить», then «при разбитии всех больших
    // сосулек выдавался один бонусный день»): none of the big ones left whole, the small and middle ones never asked for
    if (this.bigOnesCleared()) window.dispatchEvent(new Event(ICICLES_CLEARED_EVENT))
  }

  /** Every big icicle of the eave knocked off (or slipping off now): a stub or falling, none whole (a small window may have one). */
  bigOnesCleared() {
    const big = this.slots.filter((one) => one.clickable && !one.onWire && one.full >= BIG_ICICLE * this.look.scale)
    return big.length > 0 && big.every((one) => one.state !== 'whole')
  }

  /* ---------- breaking off ---------- */

  private crack(slot: Slot, at: Vec, melted = false) {
    slot.state = 'cracking'
    this.hovered = null
    this.still.style.pointerEvents = 'none'
    this.still.style.cursor = ''
    // pushed from the side it was clicked on; a melted one slips off with hardly a push
    const { shape } = squeezed(slot)
    const row = rowAt(shape, Math.max(0, Math.min(shape.length, at.y)))
    const side = row && at.x < row.cx ? 1 : -1
    this.cracking.push({ slot, start: performance.now(), push: melted ? side * 0.12 : side, at })
    playCrack(Math.min(1, slot.full / 70), melted)
    this.paintStill()
    this.ensureLoop()
  }

  /* ---------- the thaw: an icicle melts off by itself ---------- */

  private checkThaw = () => {
    if (!this.thaw || !this.active || this.disposed || thawFalls >= THAW_MAX) return
    const now = Date.now()
    // the first thawing day of the run starts the wait: some minutes, never at once
    if (!thawNextAt) { thawNextAt = now + minutes(4, 25); return }
    if (now < thawNextAt) return
    if (this.melt()) { thawFalls += 1; thawNextAt = now + minutes(15, 45) }
  }

  /** The test build's «Сосулька тает»: one goes now, whatever the hour and the count. */
  private onThawNow = () => { this.melt() }

  /** One of the biggest icicles lets go: a drop gathers at its tip, then it slips off. False when none can. */
  private melt() {
    const candidates = this.slots.filter((slot) => slot.clickable && !slot.onWire && slot.state === 'whole' && slot.full >= 30 && !this.forming.some((drop) => drop.slot === slot))
    if (!candidates.length) return false
    candidates.sort((a, b) => b.full - a.full)
    const slot = candidates[Math.floor(Math.random() * Math.min(3, candidates.length))]!
    this.forming.push({ slot, grown: 0, time: 0, total: 1.5 })
    this.ensureLoop()
    this.timers.push(window.setTimeout(() => {
      if (this.disposed || slot.state !== 'whole' || !this.slots.includes(slot)) return
      this.crack(slot, { x: slot.shape.rows[0]?.cx ?? 0, y: Math.min(6, slot.full * 0.1) }, true)
    }, 2300))
    return true
  }

  private release(slot: Slot, push: number, at: Vec) {
    const random = this.random
    // a growing one breaks at the size it has now
    const { shape, sprite } = squeezed(slot)
    // it snaps a little below the eave, along a jagged line; the stub stays
    const breakY = Math.min(shape.length * 0.4, Math.max(1.6, shape.length * between(random, 0.05, 0.14)))
    const row = rowAt(shape, breakY)!
    const jag: Vec[] = []
    const steps = 5
    for (let i = 0; i <= steps; i += 1) {
      const x = row.cx - row.r * 1.6 + (row.r * 3.2 * i) / steps
      jag.push({ x, y: breakY + (i === 0 || i === steps ? 0 : (random() - 0.5) * Math.min(3, row.r * 0.9)) })
    }
    const below = shape.outline.filter((p) => p.y > breakY + 0.4)
    const clip: Vec[] = [...jag, ...below.filter((p) => p.x > row.cx).sort((a, b) => a.y - b.y), ...below.filter((p) => p.x <= row.cx).sort((a, b) => b.y - a.y)]
    const hull = convexHull([...jag.map((p) => ({ x: Math.max(row.cx - row.r, Math.min(row.cx + row.r, p.x)), y: p.y })), ...below])
    const piece: Piece = { poly: hull, fresh: hull.map(() => false) }
    const body = makeBody(sprite, clip, jag, piece, { x: slot.x, y: slot.y, angle: 0 }, true)
    slot.stub = [{ x: -shape.radius * 3, y: -6 }, { x: shape.radius * 3, y: -6 }, ...[...jag].reverse()]
    slot.stubLength = breakY
    slot.state = 'stub'
    slot.until = performance.now() + between(random, 35_000, 70_000)
    this.timers.push(window.setTimeout(() => this.regrow(slot), slot.until - performance.now()))
    this.paintStill()
    if (!body) return
    // the knock: a push from the side, and the spin it gives about the centre of mass
    const knock = between(random, 55, 130) * push
    const lever = at.y - body.com.y
    body.vx = knock
    body.vy = between(random, 10, 60)
    body.spin = Math.max(-11, Math.min(11, (-lever * knock * body.mass) / body.inertia * 0.55 + (random() - 0.5) * 1.2))
    this.refreshRects()
    // it hangs in front of a block it overlaps already: that block is not in its way
    const overlapping = new Set<Element>()
    this.rectEls.forEach((el, index) => {
      const rect = this.world.rects[index]!
      if (slot.x > rect.left && slot.x < rect.right && slot.y + slot.full > rect.top && slot.y < rect.bottom) overlapping.add(el)
    })
    this.ignore.set(body, overlapping)
    this.world.bodies.push(body)
  }

  private regrow(slot: Slot) {
    if (this.disposed || !this.slots.includes(slot)) return
    if (!this.active) { this.timers.push(window.setTimeout(() => this.regrow(slot), 5000)); return }
    slot.state = 'growing'
    slot.stub = null
    const growth = (slot.growth ?? 0) + 1
    slot.growth = growth
    const total = between(this.random, 30_000, 60_000)
    const start = performance.now()
    const grow = () => {
      // knocked off again while it grew: this growth is over
      if (this.disposed || !this.slots.includes(slot) || slot.growth !== growth || slot.state !== 'growing') return
      const t = Math.min(1, (performance.now() - start) / total)
      const length = slot.stubLength + (slot.full - slot.stubLength) * (1 - Math.pow(1 - t, 2))
      if (Math.abs(length - slot.length) > 1.2 || t >= 1) {
        slot.length = length
        this.paintStill()
      }
      if (t >= 1) { slot.state = 'whole'; slot.length = slot.full; this.paintStill(); return }
      this.timers.push(window.setTimeout(grow, 1500))
    }
    grow()
  }

  /* ---------- the blocks the ice falls on ---------- */

  /**
   * Where the blocks are now, their corners rounded as drawn. What lies on a block that moved (the page shifted: a list opened,
   * a block grew) moves with it; what lay on one that went falls (owner, 27.11.2026: «куски льда в воздухе… вода… висит в
   * воздухе»).
   */
  private refreshRects() {
    const els = Array.from(document.querySelectorAll(BLOCKS)).filter((el) => !el.parentElement?.closest('.panel, .stat-card'))
    const rects: Rect[] = []
    const kept: Element[] = []
    const before = new Map<unknown, Rect>()
    for (const rect of this.world.rects) if (rect.el) before.set(rect.el, rect)
    const moved = new Map<Rect, Rect>()
    for (const el of els) {
      const box = el.getBoundingClientRect()
      if (box.width < 60 || box.height < 24 || box.bottom < 0 || box.top > window.innerHeight) continue
      const radius = cornersOf(el).left
      const rect: Rect = { left: box.left, top: box.top, right: box.right, bottom: box.bottom, radius, el }
      rects.push(rect)
      kept.push(el)
      const old = before.get(el)
      if (old) moved.set(old, rect)
    }
    const carry = (on: Rect | undefined) => {
      if (!on) return { to: undefined, dx: 0, dy: 0 }
      const to = moved.get(on)
      return to ? { to, dx: to.left - on.left, dy: to.top - on.top } : { to: undefined, dx: 0, dy: 0 }
    }
    for (const body of this.world.bodies) {
      if (!body.on) continue
      const { to, dx, dy } = carry(body.on)
      body.x += dx
      body.y += dy
      body.on = to
    }
    for (const puddle of this.world.puddles) {
      if (!puddle.on) continue
      const { to, dx, dy } = carry(puddle.on)
      puddle.x += dx
      puddle.y += dy
      puddle.on = to
      // its block gone: the water goes with it
      if (!to) { puddle.drying = true; puddle.dry = Math.min(puddle.dry, 0.4) }
    }
    this.world.rects = rects
    this.rectEls = kept
    this.scrollY = window.scrollY
    this.rectsAt = performance.now()
  }
  private rectsAt = 0

  private onScroll = () => {
    const dy = window.scrollY - this.scrollY
    if (!dy) return
    this.scrollY = window.scrollY
    // the blocks moved, and with them what lies on them; what lies on the window's lower edge stays there
    for (const rect of this.world.rects) { rect.top -= dy; rect.bottom -= dy }
    for (const body of this.world.bodies) if (body.on) body.y -= dy
    for (const puddle of this.world.puddles) if (puddle.on) puddle.y -= dy
  }

  private onResize = () => {
    window.clearTimeout(this.resizeTimer)
    this.resizeTimer = window.setTimeout(() => { if (!this.disposed) this.layout() }, 150)
  }
  private resizeTimer = 0

  /* ---------- drips (a thaw by day) ---------- */

  /**
   * The thaw (owner, 26.11.2026: «днем… с 12 дня… капает, сосулька капает вода периодически, покапывает. Эта вода должна
   * растворять снег»): a few icicles drip again and again, each a drop every several seconds, so their drops fall on the same
   * places and melt the snow lying there (SnowDrifts.tsx); now and then another one drips. One timer: a scheme or an hour that
   * starts the drips later starts it, the window coming back into use never doubles it.
   */
  private scheduleDrip() {
    window.clearTimeout(this.dripTimer)
    this.dripTimer = 0
    if (!this.drips || this.disposed || !this.active) return
    this.dripTimer = window.setTimeout(() => {
      this.dripTimer = 0
      if (!this.active || this.disposed || !this.drips) return
      const slot = this.nextDripper()
      if (slot) {
        this.forming.push({ slot, grown: 0, time: 0, total: between(this.random, 1.3, 2.4) })
        this.ensureLoop()
      }
      this.scheduleDrip()
    }, between(this.random, 900, 2300))
  }
  private dripTimer = 0
  private drippers: Slot[] = []

  /** One of the run's few dripping icicles that has no drop forming (the big ones first), or now and then any other. */
  private nextDripper() {
    const free = (slot: Slot) => slot.state === 'whole' && this.slots.includes(slot) && !this.forming.some((drop) => drop.slot === slot)
    this.drippers = this.drippers.filter((slot) => slot.state === 'whole' && this.slots.includes(slot))
    if (this.drippers.length < DRIPPERS) {
      const candidates = this.slots.filter((slot) => slot.full > 24 && !slot.onWire && free(slot) && !this.drippers.includes(slot)).sort((a, b) => b.full - a.full).slice(0, 12)
      while (this.drippers.length < DRIPPERS && candidates.length) this.drippers.push(candidates.splice(Math.floor(this.random() * candidates.length), 1)[0]!)
    }
    const pool = this.random() < 0.15 ? this.slots.filter((slot) => slot.full > 16 && free(slot)) : this.drippers.filter(free)
    return pool[Math.floor(this.random() * pool.length)]
  }

  /* ---------- the frames ---------- */

  private ensureLoop() {
    if (this.frame || !this.active || this.disposed) return
    this.last = 0
    this.frame = requestAnimationFrame(this.tick)
  }

  private stopLoop() {
    if (this.frame) cancelAnimationFrame(this.frame)
    this.frame = 0
  }

  private busy() {
    return this.world.bodies.length > 0 || this.world.dust.length > 0 || this.world.drops.length > 0 || this.world.puddles.length > 0 || this.cracking.length > 0 || this.forming.length > 0
  }

  private tick = (now: number) => {
    this.frame = 0
    // the dev server can slow the ice down to watch it (window.__raidosIceSlow = 0.1)
    const slow = import.meta.env.DEV ? (window as Window & { __raidosIceSlow?: number }).__raidosIceSlow ?? 1 : 1
    const dt = (this.last ? Math.min(0.05, (now - this.last) / 1000) : 1 / 60) * slow
    this.last = now
    // the cracking ones let go
    for (const crack of [...this.cracking]) {
      if (now - crack.start >= CRACK_MS / slow) {
        this.cracking.splice(this.cracking.indexOf(crack), 1)
        this.release(crack.slot, crack.push, crack.at)
      }
    }
    // the blocks looked at again now and then while ice or water lies on them: a block that moved takes it along
    if ((this.world.bodies.length || this.world.puddles.length) && now - this.rectsAt > 700) this.refreshRects()
    if (this.world.bodies.length || this.world.dust.length || this.world.drops.length) this.simulate(dt)
    this.stepDrips(dt)
    this.draw(now)
    if (this.busy() && this.active) this.frame = requestAnimationFrame(this.tick)
    else this.clearMoving()
  }

  private simulate(dt: number) {
    const steps = Math.max(1, Math.ceil(dt / SUBSTEP))
    const h = dt / steps
    const world = this.world
    for (let s = 0; s < steps; s += 1) {
      const impacts: Impact[] = []
      for (const body of world.bodies) {
        // each body passes in front of the blocks it hung over
        const skip = this.ignore.get(body)
        const rects = skip && skip.size ? world.rects.filter((_, index) => !skip.has(this.rectEls[index]!)) : world.rects
        stepBody(body, world, rects, h, impacts)
      }
      for (const impact of impacts) {
        if (!world.bodies.includes(impact.body)) continue
        // ice falling on snow presses it in a little (owner, 26.11.2026: «если сосулька падает на снег, то значит снег должен
        // проминаться немного… от кусочков льда»)
        if (impact.ny < -0.5 && impact.y < world.bottom - 2) dentSnow(impact.x, impact.y, Math.min(1, impact.speed / 700) * Math.min(1.6, Math.sqrt(impact.body.mass) / 6 + 0.3))
        const broken = shatter(impact.body, impact, this.random)
        if (broken) {
          world.bodies.splice(world.bodies.indexOf(impact.body), 1)
          const skip = this.ignore.get(impact.body) ?? new Set<Element>()
          for (const piece of broken.bodies) this.ignore.set(piece, skip)
          world.bodies.push(...broken.bodies)
          world.dust.push(...broken.dust)
          playShatter(Math.min(1, impact.speed / 1300) * Math.min(1, Math.sqrt(impact.body.mass) / 9 + 0.3))
        } else if (!impact.body.whole && impact.speed > 90) playTinkle(Math.min(1, impact.speed / 900) * Math.min(1, impact.body.mass / 40 + 0.2))
      }
    }
    settleBodies(world, dt, this.random)
    // the water of a melting piece wets the snow under it
    for (const puddle of world.puddles) if (!this.wetted.has(puddle)) { this.wetted.add(puddle); meltSnow(puddle.x, puddle.y) }
    stepDust(world, dt)
    this.stepFallingDrops(dt)
  }

  private stepDrips(dt: number) {
    for (const drop of [...this.forming]) {
      drop.time += dt
      drop.grown = Math.min(1, drop.time / drop.total)
      if (drop.slot.state !== 'whole') { this.forming.splice(this.forming.indexOf(drop), 1); continue }
      if (drop.grown >= 1) {
        this.forming.splice(this.forming.indexOf(drop), 1)
        const tip = this.tipOf(drop.slot)
        // where the blocks are now (the page may have moved since the last look)
        if (!this.world.rects.length || performance.now() - this.rectsAt > 1500) this.refreshRects()
        this.world.drops.push({ x: tip.x, y: tip.y + 2.2, vy: 20, r: 1.9 })
      }
    }
  }

  private stepFallingDrops(dt: number) {
    const world = this.world
    for (const drop of [...world.drops]) {
      drop.vy += world.gravity * dt
      const was = drop.y
      drop.y += drop.vy * dt
      // the first block under it, its rounded corners curving down; the drop stops on the snow lying there, not inside it
      // (snowLink.ts, SnowDrifts.tsx)
      let hit: Rect | undefined
      let surface = 0
      for (const rect of world.rects) {
        const face = surfaceTop(rect, drop.x)
        if (face === null) continue
        const top = face - snowDepth(drop.x, rect.top)
        if (drop.y > top && drop.y < top + 14 && was <= top + 1) { hit = rect; surface = top; break }
      }
      // past every block, it splashes on the window's lower edge
      if (!hit && drop.y > world.bottom) surface = world.bottom
      if (hit || drop.y > world.bottom) {
        world.drops.splice(world.drops.indexOf(drop), 1)
        // the snow there melts a little (owner: «если под сосулькой есть снег, то вода капает, и снег тает»); on a rounded
        // corner the water runs off down the block's side
        if (hit) {
          const flat = flatOf(hit)
          if (drop.x >= flat.left && drop.x <= flat.right) meltSnow(drop.x, hit.top)
        }
        // the splash: a few droplets thrown up and out
        for (let n = 0; n < 5; n += 1) {
          const a = -Math.PI / 2 + (this.random() - 0.5) * 2.2
          const v = between(this.random, 50, 150)
          world.dust.push({ x: drop.x, y: surface - 0.5, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: between(this.random, 0.25, 0.5), size: between(this.random, 0.5, 1), glint: false, water: true })
        }
      }
    }
  }

  private tipOf(slot: Slot) {
    const row = slot.shape.rows[slot.shape.rows.length - 1]!
    return { x: slot.x + row.cx, y: slot.y + slot.shape.length }
  }

  private clearMoving() {
    const ctx = this.moving.getContext('2d')
    if (!ctx) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, this.moving.width, this.moving.height)
  }

  private draw(now: number) {
    const ctx = this.moving.getContext('2d')
    if (!ctx) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, this.moving.width, this.moving.height)
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    // cracking: a shiver and white cracks across the root
    for (const crack of this.cracking) {
      const slot = crack.slot
      const t = (now - crack.start) / CRACK_MS
      const s = squeezed(slot).sprite
      ctx.save()
      ctx.translate(slot.x, slot.y)
      ctx.rotate(Math.sin(t * Math.PI * 3) * 0.012 * crack.push)
      ctx.drawImage(s.canvas, s.left, s.top, s.width, s.height)
      const row = rowAt(slot.shape, Math.min(slot.shape.length, 4))
      if (row) {
        ctx.strokeStyle = 'rgba(245, 252, 255, 0.85)'
        ctx.lineWidth = 0.6
        ctx.beginPath()
        ctx.moveTo(row.cx - row.r, 3)
        ctx.lineTo(row.cx - row.r * 0.2, 4.6)
        ctx.lineTo(row.cx + row.r * 0.3, 3.4)
        ctx.lineTo(row.cx + row.r, 4.2)
        ctx.stroke()
      }
      ctx.restore()
    }
    this.drawPuddles(ctx)
    for (const body of this.world.bodies) this.drawBody(ctx, body)
    this.drawDust(ctx)
    this.drawDrops(ctx)
  }

  /** The water of melted ice: a thin film where it lies, a light along its top, thinner and smaller as it dries away. */
  private drawPuddles(ctx: CanvasRenderingContext2D) {
    for (const puddle of this.world.puddles) {
      const water = puddle.water
      if (water <= 0.02) continue
      const width = puddle.width * (0.7 + 0.6 * water)
      const height = 0.8 + 1.4 * water
      ctx.fillStyle = `rgba(150, 192, 228, ${(0.32 * water).toFixed(3)})`
      ctx.beginPath()
      ctx.ellipse(puddle.x, puddle.y - height * 0.4, width, height, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = `rgba(232, 246, 255, ${(0.55 * water).toFixed(3)})`
      ctx.lineWidth = 0.6
      ctx.beginPath()
      ctx.ellipse(puddle.x - width * 0.15, puddle.y - height * 0.75, width * 0.55, height * 0.35, 0, Math.PI * 1.1, Math.PI * 1.9)
      ctx.stroke()
    }
  }

  private drawBody(ctx: CanvasRenderingContext2D, body: Body) {
    const s = body.sprite
    ctx.save()
    ctx.globalAlpha = Math.max(0, Math.min(1, body.alpha))
    ctx.translate(body.x, body.y)
    ctx.rotate(body.angle)
    ctx.translate(-body.com.x, -body.com.y)
    pathOf(ctx, body.clip)
    ctx.clip()
    pathOf(ctx, body.piece.poly)
    ctx.clip()
    ctx.drawImage(s.canvas, s.left, s.top, s.width, s.height)
    // fresh fractures catch the light
    ctx.strokeStyle = 'rgba(238, 250, 255, 0.6)'
    ctx.lineWidth = 0.65
    ctx.beginPath()
    const poly = body.piece.poly
    for (let i = 0; i < poly.length; i += 1) {
      if (!body.piece.fresh[i]) continue
      const a = poly[i]!
      const b = poly[(i + 1) % poly.length]!
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b.x, b.y)
    }
    for (let i = 0; i < body.breakLine.length - 1; i += 1) {
      ctx.moveTo(body.breakLine[i]!.x, body.breakLine[i]!.y)
      ctx.lineTo(body.breakLine[i + 1]!.x, body.breakLine[i + 1]!.y)
    }
    ctx.stroke()
    ctx.restore()
  }

  /** The ice dust and the splashes: one colour each, their fading as the alpha (no colour string worked out per bit). */
  private drawDust(ctx: CanvasRenderingContext2D) {
    const dust = this.world.dust
    if (!dust.length) return
    ctx.save()
    ctx.fillStyle = 'rgb(200, 230, 255)'
    for (const bit of dust) {
      const fade = 1 - bit.life / bit.max
      if (fade <= 0 || !bit.water) continue
      ctx.globalAlpha = 0.7 * fade
      ctx.beginPath()
      ctx.arc(bit.x, bit.y, bit.size, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = 'rgb(240, 248, 255)'
    for (const bit of dust) {
      const fade = 1 - bit.life / bit.max
      if (fade <= 0 || bit.water) continue
      ctx.globalAlpha = 0.85 * fade
      ctx.fillRect(bit.x - bit.size / 2, bit.y - bit.size / 2, bit.size, bit.size)
    }
    // a crystal flashing as it turns
    ctx.strokeStyle = 'rgb(255, 255, 255)'
    ctx.lineWidth = 0.5
    for (const bit of dust) {
      if (bit.water || !bit.glint) continue
      const fade = 1 - bit.life / bit.max
      const flash = Math.max(0, Math.sin(bit.life * 38 + bit.x)) * fade
      if (flash <= 0.05) continue
      ctx.globalAlpha = 0.8 * flash
      const l = 1.5 + bit.size * 1.6
      ctx.beginPath()
      ctx.moveTo(bit.x - l, bit.y); ctx.lineTo(bit.x + l, bit.y)
      ctx.moveTo(bit.x, bit.y - l); ctx.lineTo(bit.x, bit.y + l)
      ctx.stroke()
    }
    ctx.restore()
  }

  private drawDrops(ctx: CanvasRenderingContext2D) {
    const drawDrop = (x: number, y: number, r: number, stretch: number) => {
      ctx.save()
      ctx.translate(x, y)
      ctx.scale(1, stretch)
      const g = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r)
      g.addColorStop(0, 'rgba(255, 255, 255, 0.95)')
      g.addColorStop(0.25, 'rgba(210, 236, 255, 0.35)')
      g.addColorStop(0.8, 'rgba(120, 170, 210, 0.45)')
      g.addColorStop(1, 'rgba(40, 70, 100, 0.7)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(0, 0, r, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
    for (const forming of this.forming) {
      const tip = this.tipOf(forming.slot)
      // a drop gathering at the tip: round, then heavier and pulled down
      const g = forming.grown
      const r = 0.5 + 1.5 * Math.sqrt(g)
      drawDrop(tip.x, tip.y + r * 0.7, r, 1 + g * 0.35)
    }
    for (const drop of this.world.drops) drawDrop(drop.x, drop.y, drop.r, 1 + Math.min(1.2, drop.vy / 900))
  }
}

function pathOf(ctx: CanvasRenderingContext2D, poly: readonly Vec[]) {
  ctx.beginPath()
  poly.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)))
  ctx.closePath()
}
