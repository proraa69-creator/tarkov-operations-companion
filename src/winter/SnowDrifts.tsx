import { useEffect, useRef } from 'react'
import { isAppActive } from '../app/appActivity'
import { NEW_YEAR_PREVIEW } from '../newYear/newYear'
import grainUrl from '../assets/textures/winter/snow.webp'
import { snowAmount, type SnowKind } from './winter'
import { DRIFTS_FULL_EVENT, DRIFTS_MAX, driftFill, fillDrifts, settleSnow } from './driftState'
import { connectThaw, listenLandings, publishCatchers, type Catcher, type Landing } from './snowLink'
import { pageChanged } from './pageLayer'
import { cornersOf } from './blockCorners'

/**
 * Snow lying on the tops of the blocks (owner, 26.11.2026: «если в какой-либо из тем идет снег, то со временем начинает
 * заметать все верхушки блоков… при любой раскладке… Где-то больше, где-то меньше, рандомно, не одинаково»).
 *
 * - The near flakes land: one that falls onto a block's top (the out-of-focus far ones pass behind) is gone from the air and
 *   heaps up where it fell («те, которые летят по переднему плану, они попадают… где-то больше снега, где-то меньше,
 *   сугробами»); the snow in the air at large settles everywhere too, slowly, each block in its own uneven drifts.
 * - On the flat of the top only, its foot on the block's top line, thinning out towards the rounded corners, none on a bend
 *   («края торчат, как будто там палка… если там изгиб, он не падает… линия снега ниже, чем линия блока»).
 * - Snow settles to its slope and slides; what reaches an end falls off in loose clumps that crumble as they fall
 *   («при большем накоплении он скатывается вниз… кусочками… пачкой падает, разрыхленный такой»).
 * - Snow, not a white piece: the grain of packed flakes (scripts/textures/snow_grain.py), lumps of flakes along its rim, the
 *   light on top and its cool shade lower down («текстуру снега более реалистичную, такую хлопьями, чтобы она не просто как
 *   белый кусок была»).
 * - The thaw's drops (icicles/engine.ts) melt it where they fall: a hollow, grey with wet, that new snow covers again («если
 *   под сосулькой есть снег, то вода капает, и снег тает»).
 * - On the topmost blocks only, those with no block above them, in a middling layer that never grows high; none on the other
 *   blocks, none in the gaps between them (owner, 27.11.2026: «чтобы у нас снег не насыпался высоко… снег был только на верхних
 *   слоях… самые верхние блоки… снег будет только на них. И таким… чуть-чуть средненьким слоем… должны быть границы по высоте.
 *   На остальных блоках не надо»).
 * - The cursor shoves the snow the way it moves, heaping it ahead and off the drift's end, none of it lost («проведя мышкой по
 *   кнопке… снег раскидывается в сторону взмаха мышкой»; «снег должен не исчезать… сталкивать. Влево, вправо»); the snow
 *   falling covers it again, slowly.
 * - Any layout: a block moved, resized or new has its drift where it is now.
 *
 * Light on the computer: one layer over the page in its coordinates (it scrolls with the page for free), a small canvas per
 * block redrawn only when its snow changes; the landing itself is worked out by the snow's own thread (snowWorker.ts).
 */
const BLOCKS = '.content .panel, .content .stat-card'
const STEP_MS = 4000
/** Seconds of the heaviest snow to the full snow from the air at large, before what the near flakes heap up. */
const FILL_SECONDS = 1200
/** px of the block's top per height sample. */
const BIN = 3
/** px of the drift's shadow on the block under its foot. */
const SHADOW = 4
/**
 * px the snow comes down over the block's top edge where it lies: the edge's light line does not show under it (owner,
 * 27.11.2026: «на блоках у нас линия, где у нас лежит снег. Этой линии не должно быть видно. Это белая линия»).
 */
const OVER_EDGE = 3
/** px over a drift's deepest, for the lumps of flakes on its rim. */
const ROOM = 4
/**
 * The snow from the air at large in patches (patchOf): the block's own unevenness (0.45–1.35) above this cut holds it — the cut
 * coming down by this much as the snow fills up, so a full top is still not one strip.
 */
const PATCH_CUT = 1.12
const PATCH_SPREAD = 0.45
/** px at each end of a drift that hold no snow: it thins out to nothing before the block's corner. */
const END_BARE = 2
/** px of snow under which a sample counts as bare: nothing is drawn there, not even the light of the rim. */
const BARE = 0.35
/** px of snow from which the rim's light shows. */
const LIT = 0.9
/** px of height between neighbouring samples beyond which the snow slides. */
const MAX_SLOPE = 1.6
/** px² of snow one near flake leaves (a stylised flake: a little heap). */
const FLAKE_SNOW = 30
/** px² slid off one end before it falls as a clump. */
const CLUMP = 16
/** px of snow one of the thaw's drops melts where it falls (its middle), over how many samples it spreads. */
const MELT = 1.3
const MELT_SPREAD = 2.2
/** px a second the heaviest snow covers a melted hollow again by. */
const HEAL = 0.06
/** The snow's grain: one texel this many CSS px, the picture this many texels across. */
const GRAIN_SCALE = 0.75
const GRAIN_TILE = 256
/**
 * The cursor through the snow (owner, 26.11.2026: «проведя мышкой по кнопке, там, где снег, снег раскидывается в сторону взмаха
 * мышкой… сошкрябал, и все, и кнопку видно… Проводишь мимо, снег толкнулся вверх… в сторону движения курсора»; 27.11.2026: «снег
 * должен не исчезать… сталкивать»): px around it the snow is pushed, px of its surface a move just over it brushes along.
 */
const SCRAPE_RADIUS = 11
const SCRAPE_BRUSH = 0.8

interface Drift {
  id: number
  el: HTMLDivElement
  canvas: HTMLCanvasElement
  ctx: CanvasRenderingContext2D | null
  /** Most it holds (px), how fast the snow at large settles on it, over how many px it thins out towards each end. */
  depth: number
  rate: number
  taper: number
  /** Its flat stretch (px) and samples. */
  width: number
  shape: Float32Array
  landed: Float32Array
  /** Melted by the thaw's drops (px), and how wet it is there now (0–1); pushed away by the cursor (px). */
  melted: Float32Array
  wet: Float32Array
  cleared: Float32Array
  /** The small lumps of its surface (px), the clumps of flakes along its rim: [0–1 along, radius, px down into it]. */
  lumps: Float32Array
  rim: Array<[number, number, number]>
  /** Snow slid off the left and right ends since their last clump (px²). */
  spill: [number, number]
  dirty: boolean
  sparkles: Array<[number, number]>
  /** In the window: where its flat stretch starts, its block's top line and edges. */
  winLeft: number
  winTop: number
  blockLeft: number
  blockRight: number
  radiusLeft: number
  /** How much snow from the air at large has settled on it (0–DRIFTS_MAX): a block new on top starts with none. */
  own: number
}

const between = (from: number, to: number) => from + Math.random() * (to - from)

/** A block's own unevenness along its top, 0.45–1.35: a few long waves and some heaps. */
function unevenness(count: number) {
  const shape = new Float32Array(count)
  const waves = [0, 1, 2].map(() => ({ f: between(0.8, 3.2), p: between(0, Math.PI * 2), a: between(0.25, 0.6) }))
  const heaps = Array.from({ length: Math.round(between(2, 5)) }, () => ({ at: Math.random(), w: between(0.05, 0.16), a: between(0.25, 0.7) }))
  for (let i = 0; i < count; i += 1) {
    const t = (i + 0.5) / count
    let v = 0
    for (const wave of waves) v += wave.a * Math.sin(t * Math.PI * 2 * wave.f + wave.p)
    for (const heap of heaps) v += heap.a * Math.exp(-((t - heap.at) ** 2) / (2 * heap.w * heap.w))
    shape[i] = v
  }
  let min = Infinity
  let max = -Infinity
  for (const v of shape) { min = Math.min(min, v); max = Math.max(max, v) }
  for (let i = 0; i < count; i += 1) shape[i] = 0.45 + 0.9 * (max > min ? (shape[i]! - min) / (max - min) : 0.5)
  return shape
}

/** Small lumps along a surface (px, 0 to `size`): the flakes lying on each other, smoothed over a few samples. */
function lumpsOf(count: number, size: number) {
  const raw = Array.from({ length: count + 4 }, () => Math.random())
  const out = new Float32Array(count)
  for (let i = 0; i < count; i += 1) out[i] = size * (raw[i]! * 0.2 + raw[i + 1]! * 0.3 + raw[i + 2]! * 0.3 + raw[i + 3]! * 0.2)
  return out
}

/** The samples at a new length, the snow kept where it was. */
function resample(values: Float32Array, count: number) {
  const out = new Float32Array(count)
  if (!values.length) return out
  for (let i = 0; i < count; i += 1) {
    const at = ((i + 0.5) / count) * values.length - 0.5
    const a = Math.max(0, Math.min(values.length - 1, Math.floor(at)))
    const b = Math.min(values.length - 1, a + 1)
    const f = Math.max(0, Math.min(1, at - a))
    out[i] = values[a]! * (1 - f) + values[b]! * f
  }
  return out
}

/** A clump of flakes: soft, a little flattened and turned, lit from the upper left, its underside barely cooler. */
function lump(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, turn = 0, flat = 0.8) {
  const light = ctx.createRadialGradient(x - r * 0.3, y - r * 0.4, r * 0.15, x, y, r * 1.05)
  light.addColorStop(0, '#ffffff')
  light.addColorStop(0.7, 'rgba(246, 249, 253, 0.97)')
  light.addColorStop(1, 'rgba(222, 232, 245, 0.75)')
  ctx.fillStyle = light
  ctx.beginPath()
  ctx.ellipse(x, y, r, r * flat, turn, 0, Math.PI * 2)
  ctx.fill()
}

const reducedMotion = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * The snow lying on each block, kept while the page lives (owner, 26.11.2026: «При переключении темы с одной
 * на другую снег сохраняется… нападало много снега в теме лед, я переключился на тему олива, и потом перехожу обратно, снег
 * остается такой, как и был»): a scheme where it does not lie (or the snow switched off) and back finds it as it was. By the
 * block itself: a block gone from the page takes its snow with it.
 */
const keptDrifts = new WeakMap<Element, Drift>()
/** Blocks whose snow fell off (no longer on top, while the blocks were arranged): theirs gathers again from nothing. */
const shaken = new WeakSet<Element>()

export function SnowDrifts({ kind }: { kind: SnowKind }) {
  const layer = useRef<HTMLDivElement>(null)
  const kindRef = useRef(kind)
  useEffect(() => { kindRef.current = kind }, [kind])

  useEffect(() => {
    const host = layer.current
    if (!host) return
    const drifts = new Map<Element, Drift>()
    const byId = new Map<number, Drift>()
    let nextId = 1
    let origin = host.getBoundingClientRect()

    // the snow's grain; the drifts are drawn plain until it has come
    let grainReady = false
    const grain = typeof Image === 'undefined' ? null : new Image()
    const patterns = new WeakMap<CanvasRenderingContext2D, CanvasPattern>()
    if (grain) {
      grain.decoding = 'async'
      grain.onload = () => {
        grainReady = true
        for (const drift of drifts.values()) drift.dirty = true
        drawSoon()
      }
      grain.src = grainUrl
    }
    /** The grain laid from the page's corner (`x`, `y`: where the canvas's corner is in the layer), so neighbours match. */
    const grainAt = (ctx: CanvasRenderingContext2D, x: number, y: number): CanvasPattern | null => {
      if (!grain || !grainReady || typeof DOMMatrix === 'undefined') return null
      let pattern = patterns.get(ctx)
      if (!pattern) {
        pattern = ctx.createPattern(grain, 'repeat') ?? undefined
        if (!pattern) return null
        patterns.set(ctx, pattern)
      }
      const tile = GRAIN_TILE * GRAIN_SCALE
      pattern.setTransform(new DOMMatrix([GRAIN_SCALE, 0, 0, GRAIN_SCALE, -(((x % tile) + tile) % tile), -(((y % tile) + tile) % tile)]))
      return pattern
    }

    /** The snow from the air at large on a drift now (px at its fullest place). */
    const base = (drift: Drift) => Math.min(1, drift.own * drift.rate) * drift.depth * 0.62
    /**
     * Where on the top the snow from the air at large lies, 0–1.35: in patches on the top's own heaps, never as a strip along all
     * of it (owner, 30.11.2026: «где есть снег локально, там он и лежит. Если его нету с края, значит полоски это не должно быть.
     * Только там, где он упал, он есть… он должен падать частично»). A little snow lies on the highest heaps only; more of it
     * covers more of the top, and even the most leaves gaps.
     */
    const patchOf = (drift: Drift, i: number) => {
      const cut = PATCH_CUT - PATCH_SPREAD * Math.min(1, drift.own * drift.rate)
      return 1.35 * (Math.max(0, drift.shape[i]! - cut) / (1.35 - cut))
    }
    /**
     * How much a sample may hold: its depth, thinning out over the taper at both ends down to none at the very end, so a drift never
     * stops in a step where the block's corner begins (owner, 30.11.2026: «прям видно край. То, что там резко кончается»).
     */
    const capOf = (drift: Drift, i: number) => {
      const x = (i + 0.5) * BIN
      return drift.depth * Math.max(0, Math.min(1, (Math.min(x, drift.width - x) - END_BARE) / drift.taper))
    }
    const lyingOf = (drift: Drift, i: number, b: number) => Math.min(capOf(drift, i), b * patchOf(drift, i) + drift.landed[i]!)
    const heightOf = (drift: Drift, i: number, b: number) => Math.max(0, lyingOf(drift, i, b) - drift.melted[i]! - drift.cleared[i]!)

    const canvasIn = (className: string) => {
      const el = document.createElement('div')
      el.className = className
      const canvas = document.createElement('canvas')
      el.appendChild(canvas)
      host.appendChild(el)
      return { el, canvas, ctx: canvas.getContext?.('2d') ?? null }
    }

    const driftOf = (block: Element) => {
      let drift = drifts.get(block)
      if (drift) return drift
      // the snow it had before, in a picture of its own again
      const before = keptDrifts.get(block)
      if (before) {
        Object.assign(before, { id: nextId++, ...canvasIn('winter-drift'), dirty: true })
        before.el.style.left = ''
        drifts.set(block, before)
        byId.set(before.id, before)
        return before
      }
      drift = {
        id: nextId++, ...canvasIn('winter-drift'),
        // a middling layer, never high (owner, 27.11.2026: «чуть-чуть средненьким слоем… должны быть границы по высоте»)
        depth: Math.round(between(12, 20)), rate: between(0.62, 1.37), taper: between(22, 38),
        width: 0, shape: new Float32Array(0), landed: new Float32Array(0), melted: new Float32Array(0), wet: new Float32Array(0), cleared: new Float32Array(0),
        lumps: new Float32Array(0), rim: [], spill: [0, 0], dirty: true, sparkles: [],
        winLeft: 0, winTop: 0, blockLeft: 0, blockRight: 0, radiusLeft: 0,
        // the snow of this run so far; none on a block whose snow was shaken off, or that came on top while the blocks were
        // arranged (it gathers from nothing)
        own: shaken.has(block) || !!document.querySelector('.overview-editing') ? 0 : driftFill(),
      }
      drifts.set(block, drift)
      byId.set(drift.id, drift)
      keptDrifts.set(block, drift)
      return drift
    }

    /** Snow slides down its slope; what is too much at a sample goes towards the nearer end; off an end it gathers for a clump. */
    const settle = (drift: Drift) => {
      const n = drift.landed.length
      if (n < 2) return
      const b = base(drift)
      const total = (i: number) => b * patchOf(drift, i) + drift.landed[i]!
      // the slope as it shows: what lies there, less what melted or was pushed away
      const level = (i: number) => Math.min(capOf(drift, i), total(i)) - drift.cleared[i]! - drift.melted[i]!
      for (let pass = 0; pass < 4; pass += 1) {
        for (let i = 0; i < n - 1; i += 1) {
          const diff = level(i) - level(i + 1)
          if (Math.abs(diff) <= MAX_SLOPE) continue
          const from = diff > 0 ? i : i + 1
          const to = diff > 0 ? i + 1 : i
          const move = Math.min(drift.landed[from]!, (Math.abs(diff) - MAX_SLOPE) / 2)
          drift.landed[from]! -= move
          drift.landed[to]! += move
        }
        for (let i = 0; i < n; i += 1) {
          const excess = total(i) - capOf(drift, i)
          if (excess <= 0.01) continue
          const move = Math.min(drift.landed[i]!, excess)
          if (move <= 0) continue
          drift.landed[i]! -= move
          // towards the nearer end; off the end it is gone, gathered for a clump
          const left = i < n / 2
          const next = left ? i - 1 : i + 1
          if (next < 0 || next >= n) drift.spill[left ? 0 : 1] += move * BIN
          else drift.landed[next]! += move
        }
      }
      for (const side of [0, 1] as const) if (drift.spill[side] >= CLUMP) { shed(drift, side, drift.spill[side]); drift.spill[side] = 0 }
    }

    /** A clump slides off one end of a drift and crumbles on the way down, over the edge and past the block's side. */
    const shed = (drift: Drift, side: 0 | 1, snow: number) => {
      const left = parseFloat(drift.el.style.left)
      const top = parseFloat(drift.el.style.top) + ROOM + drift.depth
      if (!Number.isFinite(left) || !Number.isFinite(top)) return
      const dir = side === 0 ? -1 : 1
      const x = side === 0 ? left + 3 : left + drift.width - 3
      const count = Math.round(Math.min(16, Math.max(6, snow / 3)))
      for (let i = 0; i < count; i += 1) {
        const crumb = document.createElement('i')
        crumb.className = 'winter-drift-crumb'
        crumb.style.left = `${x + between(-4, 4)}px`
        crumb.style.top = `${top - between(2, Math.min(9, drift.depth * 0.6))}px`
        crumb.style.setProperty('--s', `${between(2, 5.5).toFixed(1)}px`)
        crumb.style.setProperty('--dx', `${(dir * between(8, 30)).toFixed(0)}px`)
        crumb.style.setProperty('--dy', `${between(70, 180).toFixed(0)}px`)
        crumb.style.setProperty('--rot', `${between(-200, 200).toFixed(0)}deg`)
        crumb.style.setProperty('--dur', `${between(0.9, 1.7).toFixed(2)}s`)
        crumb.style.animationDelay = `${(i * between(0.01, 0.05)).toFixed(2)}s`
        crumb.addEventListener('animationend', () => crumb.remove(), { once: true })
        host.appendChild(crumb)
      }
    }

    /**
     * Snow thrown off a drift (the layer's px): clumps along it that fly on with `vx`/`vy` px/s, the speed the block had, and fall
     * away crumbling. `amount`: px² of snow.
     */
    const crumble = (drift: Drift, amount: number, vx: number, vy: number) => {
      // a few dozen at most in the air: past that the snow just goes (each crumb is an element of the page)
      if (reducedMotion() || amount < 3 || host.querySelectorAll('.winter-drift-crumb').length > 60) return
      const left = parseFloat(drift.el.style.left)
      const foot = parseFloat(drift.el.style.top) + ROOM + drift.depth
      if (!Number.isFinite(left) || !Number.isFinite(foot)) return
      const count = Math.round(Math.min(28, Math.max(4, amount / 14)))
      const flight = 0.9
      for (let k = 0; k < count; k += 1) {
        const crumb = document.createElement('i')
        crumb.className = 'winter-drift-crumb'
        const at = Math.random()
        crumb.style.left = `${(left + at * drift.width).toFixed(1)}px`
        crumb.style.top = `${(foot - between(1, Math.max(2, drift.depth * 0.5))).toFixed(1)}px`
        crumb.style.setProperty('--s', `${between(2, 5).toFixed(1)}px`)
        crumb.style.setProperty('--dx', `${(Math.max(-220, Math.min(220, vx * flight * 0.5)) + between(-14, 14)).toFixed(0)}px`)
        crumb.style.setProperty('--dy', `${(between(80, 200) + Math.max(-60, Math.min(120, vy * flight * 0.3))).toFixed(0)}px`)
        crumb.style.setProperty('--rot', `${between(-220, 220).toFixed(0)}deg`)
        crumb.style.setProperty('--dur', `${between(0.8, 1.5).toFixed(2)}s`)
        crumb.style.animationDelay = `${(Math.random() * 0.06).toFixed(2)}s`
        crumb.addEventListener('animationend', () => crumb.remove(), { once: true })
        host.appendChild(crumb)
      }
    }

    /** A share (0–1) of the snow lying on a drift taken off it, the heaped snow first; px² taken. */
    const takeShare = (drift: Drift, share: number) => {
      const b = base(drift)
      let taken = 0
      for (let i = 0; i < drift.landed.length; i += 1) {
        const take = heightOf(drift, i, b) * share
        if (take <= 0) continue
        const heaped = Math.min(drift.landed[i]!, take)
        drift.landed[i]! -= heaped
        drift.cleared[i]! += take - heaped
        taken += take * BIN
      }
      return taken
    }

    /** The canvas at its size for the screen; false when there is nothing to draw on. */
    const ready = (canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D | null, width: number, height: number) => {
      if (!ctx) return 0
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const w = Math.max(1, Math.ceil(width * dpr))
      const h = Math.max(1, Math.ceil(height * dpr))
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, w, h)
      return dpr
    }

    /** The drift's picture: a heap of snow's grain along its samples, its rim lumpy with flakes, wet where it melted, its shadow on the block. */
    const draw = (drift: Drift) => {
      drift.dirty = false
      const n = drift.landed.length
      const b = base(drift)
      let snow = 0
      const heights = new Float32Array(n)
      for (let i = 0; i < n; i += 1) { heights[i] = heightOf(drift, i, b); snow += heights[i]! * BIN }
      drift.el.dataset.snow = String(Math.round(snow))
      const ctx = drift.ctx
      const dpr = ready(drift.canvas, ctx, drift.width, ROOM + drift.depth + OVER_EDGE + SHADOW)
      if (!ctx || !dpr || snow < 4) return
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const foot = ROOM + drift.depth
      // the surface, the flakes' small lumps on it where it is deep enough to show them
      const xs = (i: number) => (i + 0.5) * BIN
      const ys = Array.from(heights, (value, i) => foot - value - (value > 1.5 ? drift.lumps[i]! * Math.min(1, value / 6) : 0))
      // over the block's edge as deep as it lies there (none where none lies), its shadow on the block under that
      const overEdge = (i: number) => OVER_EDGE * Math.min(1, heights[i]! / 2)
      const shade = ctx.createLinearGradient(0, foot + OVER_EDGE * 0.5, 0, foot + OVER_EDGE + SHADOW)
      shade.addColorStop(0, 'rgba(0, 0, 0, 0.26)')
      shade.addColorStop(1, 'rgba(0, 0, 0, 0)')
      ctx.fillStyle = shade
      for (let i = 0; i < n; i += 1) if (heights[i]! > 0.6) ctx.fillRect(i * BIN, foot + overEdge(i), BIN, SHADOW)
      // the snow where it lies only: each run of samples with snow is a heap of its own, from the block's top up and down to it
      // again at its ends, so a patch never ends cut off; where none lies nothing is drawn, not even the light of a rim (owner,
      // 30.11.2026: «таких полосок быть не должно… Не должно образовываться вот этой линии с вот этими полосками на краях… прям
      // видно край. То, что там резко кончается»)
      const runs: Array<[number, number]> = []
      for (let i = 0; i < n; i += 1) {
        if (heights[i]! <= BARE) continue
        const start = i
        while (i + 1 < n && heights[i + 1]! > BARE) i += 1
        runs.push([Math.max(0, start - 1), Math.min(n - 1, i + 1)])
      }
      if (!runs.length) return
      // its surface, smoothed through the samples
      const trace = (path: Path2D, from: number, to: number) => {
        for (let i = from; i < to; i += 1) path.quadraticCurveTo(xs(i), ys[i]!, (xs(i) + xs(i + 1)) / 2, (ys[i]! + ys[i + 1]!) / 2)
        path.lineTo(xs(to), ys[to]!)
      }
      const heap = new Path2D()
      const surface = new Path2D()
      for (const [from, to] of runs) {
        heap.moveTo(xs(from), foot)
        heap.lineTo(xs(from), ys[from]!)
        trace(heap, from, to)
        heap.lineTo(xs(to), foot)
        // its underside down over the edge, back along the block's top
        for (let i = to; i >= from; i -= 1) heap.lineTo(xs(i), foot + overEdge(i))
        heap.closePath()
        // the rim's light where the snow is deep enough to have one
        let lit = from
        while (lit <= to) {
          if (heights[lit]! <= LIT) { lit += 1; continue }
          const start = lit
          while (lit + 1 <= to && heights[lit + 1]! > LIT) lit += 1
          if (lit > start) {
            surface.moveTo(xs(start), ys[start]!)
            trace(surface, start, lit)
          }
          lit += 1
        }
      }
      const pattern = grainAt(ctx, parseFloat(drift.el.style.left) || 0, parseFloat(drift.el.style.top) || 0)
      if (pattern) ctx.fillStyle = pattern
      else {
        const body = ctx.createLinearGradient(0, ROOM, 0, foot)
        body.addColorStop(0, '#ffffff')
        body.addColorStop(0.55, '#f3f7fc')
        body.addColorStop(1, '#cfdcec')
        ctx.fillStyle = body
      }
      ctx.fill(heap)
      // light from above, the snow's own cool shade lower down
      const light = ctx.createLinearGradient(0, ROOM, 0, foot)
      light.addColorStop(0, 'rgba(255, 255, 255, 0.3)')
      light.addColorStop(0.45, 'rgba(255, 255, 255, 0)')
      light.addColorStop(1, 'rgba(104, 136, 182, 0.34)')
      ctx.fillStyle = light
      ctx.fill(heap)
      // wet where the thaw's drops fell: the snow soaked grey under its surface, fading deeper down, a film of water on top
      if (drift.wet.some((value) => value > 0.03)) {
        ctx.save()
        ctx.clip(heap)
        for (let i = 0; i < n; i += 1) {
          const wet = drift.wet[i]!
          if (wet <= 0.03) continue
          const soaked = ctx.createLinearGradient(0, ys[i]!, 0, ys[i]! + 9)
          soaked.addColorStop(0, `rgba(84, 106, 132, ${Math.min(0.6, wet * 0.62).toFixed(3)})`)
          soaked.addColorStop(1, 'rgba(84, 106, 132, 0)')
          ctx.fillStyle = soaked
          ctx.fillRect(i * BIN - 0.5, ys[i]! - 1, BIN + 1, 11)
        }
        ctx.restore()
        ctx.strokeStyle = 'rgba(220, 236, 255, 0.85)'
        ctx.lineWidth = 0.7
        for (let i = 1; i < n - 1; i += 1) {
          if (drift.wet[i]! <= 0.3 || heights[i]! < 1) continue
          ctx.beginPath()
          ctx.moveTo(xs(i - 1) + 1, ys[i - 1]! + 0.6)
          ctx.lineTo(xs(i + 1) - 1, ys[i + 1]! + 0.6)
          ctx.stroke()
        }
      }
      // the rim: clumps of flakes along the surface, overlapping into a loose edge
      for (const [at, r, down] of drift.rim) {
        const i = Math.min(n - 1, Math.floor(at * n))
        if (heights[i]! < 2.2 || drift.wet[i]! > 0.35) continue
        lump(ctx, at * drift.width, ys[i]! + down + r * 0.35, Math.min(r, heights[i]! * 0.45), (at * 97) % Math.PI, 0.55 + ((at * 131) % 0.4))
      }
      // the light on its rim
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)'
      ctx.lineWidth = 0.8
      ctx.stroke(surface)
      // sparkles in the snow where it is deep enough
      ctx.fillStyle = 'rgba(255, 255, 255, 0.95)'
      for (const [at, down] of drift.sparkles) {
        const i = Math.min(n - 1, Math.floor(at * n))
        if (heights[i]! < 3 || drift.wet[i]! > 0.2) continue
        ctx.fillRect(xs(i), ys[i]! + 1 + down * (heights[i]! - 2), 1, 1)
      }
    }

    let drawTimer = 0
    const drawSoon = () => {
      if (drawTimer) return
      drawTimer = window.setTimeout(() => {
        drawTimer = 0
        for (const drift of drifts.values()) if (drift.dirty) draw(drift)
      }, 120)
    }

    /** Where the blocks are now; the drifts on the topmost ones; their tops the near flakes land on, for the falling snow. */
    let lastPrint = ''
    let placedBlocks = new WeakSet<Element>()
    const place = () => {
      origin = host.getBoundingClientRect()
      const seen = new Set<Element>()
      const catchers: Catcher[] = []
      // the blocks themselves, not the ones inside them; a hidden one has none
      const blocks = Array.from(document.querySelectorAll(BLOCKS)).filter((block) => !block.parentElement?.closest('.panel, .stat-card'))
        .map((block) => ({ block, box: block.getBoundingClientRect(), lifted: !!block.closest('.overview-block.is-lifted') })).filter(({ box }) => box.width >= 80 && box.height >= 24)
      // nothing moved since the last look (the page changed inside a block: a clock, a list): the drifts stay as they are
      const print = `${Math.round(origin.left)},${Math.round(origin.top)}|${blocks.map(({ box }) => `${Math.round(box.left)},${Math.round(box.top)},${Math.round(box.width)},${Math.round(box.height)}`).join(';')}`
      if (print === lastPrint && blocks.every(({ block }) => placedBlocks.has(block))) { drawSoon(); return }
      lastPrint = print
      placedBlocks = new WeakSet(blocks.map(({ block }) => block))
      for (const { block, box, lifted } of blocks) {
        // the topmost only: no other block above any part of its top. A block carried in «Настроить блоки» is in the air: it
        // covers none, and keeps its own snow on while carried
        if (!lifted && blocks.some((other) => other.block !== block && !other.lifted && other.box.bottom <= box.top + 6 && Math.min(other.box.right, box.right) - Math.max(other.box.left, box.left) > 24)) continue
        seen.add(block)
        const drift = driftOf(block)
        // the flat of the top only: the rounded corners keep no snow
        const { left: leftRadius, right: rightRadius } = cornersOf(block)
        const width = Math.max(0, Math.round(box.width - leftRadius - rightRadius))
        if (width !== drift.width) {
          const count = Math.max(2, Math.round(width / BIN))
          drift.shape = drift.shape.length ? resample(drift.shape, count) : unevenness(count)
          drift.landed = resample(drift.landed, count)
          drift.melted = resample(drift.melted, count)
          drift.cleared = resample(drift.cleared, count)
          drift.wet = resample(drift.wet, count)
          drift.lumps = lumpsOf(count, 1.6)
          drift.width = count * BIN
          drift.rim = Array.from({ length: Math.round(drift.width / 2.4) }, () => [Math.random(), between(0.8, 1.9), between(-0.2, 1.1)] as [number, number, number])
          drift.sparkles = Array.from({ length: Math.round(count / 6) }, () => [Math.random(), Math.random()] as [number, number])
          drift.dirty = true
        }
        const style = drift.el.style
        const left = `${Math.round(box.left - origin.left + leftRadius)}px`
        // its foot on the block's top line
        const top = `${Math.round(box.top - origin.top - drift.depth - ROOM)}px`
        if (style.left !== left) { style.left = left; drift.dirty = true }
        if (style.top !== top) { style.top = top; drift.dirty = true }
        style.width = `${drift.width}px`
        style.height = `${ROOM + drift.depth + OVER_EDGE + SHADOW}px`
        drift.winLeft = box.left + leftRadius
        drift.winTop = box.top
        drift.blockLeft = box.left
        drift.blockRight = box.right
        drift.radiusLeft = leftRadius
        catchers.push({ id: drift.id, left: drift.winLeft, right: drift.winLeft + drift.width, top: box.top - 1 })
      }
      for (const [block, drift] of drifts) {
        if (seen.has(block)) continue
        // still on the page, no longer on top (the blocks arranged): what lay on it falls off, and it gathers again from nothing
        if (block.isConnected && drift.landed.length) {
          crumble(drift, takeShare(drift, 1), 0, 0)
          shaken.add(block)
          keptDrifts.delete(block)
        }
        drift.el.remove()
        drifts.delete(block)
        byId.delete(drift.id)
      }

      publishCatchers(catchers)
      drawSoon()
    }

    // the near flakes that landed: a little heap where each fell, settling
    const offLandings = listenLandings((landings: Landing[]) => {
      const touched = new Set<Drift>()
      for (const [id, at, size] of landings) {
        const drift = byId.get(id)
        if (!drift || !drift.landed.length) continue
        const n = drift.landed.length
        const centre = at * n
        const sigma = Math.max(1.2, (4 + size * 1.4) / BIN)
        const amplitude = (FLAKE_SNOW * (0.6 + size / 6)) / BIN / (sigma * Math.sqrt(2 * Math.PI))
        const from = Math.max(0, Math.floor(centre - sigma * 3))
        const to = Math.min(n - 1, Math.ceil(centre + sigma * 3))
        for (let i = from; i <= to; i += 1) drift.landed[i]! += amplitude * Math.exp(-((i + 0.5 - centre) ** 2) / (2 * sigma * sigma))
        touched.add(drift)
      }
      for (const drift of touched) { settle(drift); drift.dirty = true }
      drawSoon()
    })

    // the thaw's drops: where the snow lies under one, how deep (the drop stops on it), and the snow melting there
    const driftAt = (x: number, top: number) => {
      for (const drift of drifts.values()) if (Math.abs(drift.winTop - top) <= 3 && x >= drift.winLeft && x < drift.winLeft + drift.width) return drift
      return null
    }
    const sampleAt = (drift: Drift, x: number) => Math.max(0, Math.min(drift.landed.length - 1, Math.floor((x - drift.winLeft) / BIN)))
    const offThaw = connectThaw(
      (x, top) => {
        const drift = driftAt(x, top)
        return drift && drift.landed.length ? heightOf(drift, sampleAt(drift, x), base(drift)) : 0
      },
      (x, top) => {
        const drift = driftAt(x, top)
        if (!drift || !drift.landed.length) return
        const n = drift.landed.length
        const centre = (x - drift.winLeft) / BIN
        const b = base(drift)
        for (let i = Math.max(0, Math.floor(centre - MELT_SPREAD * 3)); i <= Math.min(n - 1, Math.ceil(centre + MELT_SPREAD * 3)); i += 1) {
          const near = Math.exp(-((i + 0.5 - centre) ** 2) / (2 * MELT_SPREAD * MELT_SPREAD))
          drift.melted[i] = Math.min(lyingOf(drift, i, b), drift.melted[i]! + MELT * near)
          drift.wet[i] = Math.min(1, drift.wet[i]! + 0.45 * near)
        }
        drift.dirty = true
        drawSoon()
      },
      // ice struck the snow: pressed in where it fell, a puff of it up (owner: «снег должен проминаться немного… от кусочков льда»)
      (x, top, size) => {
        const drift = driftAt(x, top) ?? driftAt(x, top - 3) ?? driftAt(x, top - 6)
        if (!drift || !drift.landed.length) return
        const n = drift.landed.length
        const centre = (x - drift.winLeft) / BIN
        const spread = (2 + 3 * size) / BIN
        const b = base(drift)
        let pressed = 0
        for (let i = Math.max(0, Math.floor(centre - spread * 3)); i <= Math.min(n - 1, Math.ceil(centre + spread * 3)); i += 1) {
          const near = Math.exp(-((i + 0.5 - centre) ** 2) / (2 * spread * spread))
          const take = Math.min(heightOf(drift, i, b), (2 + 6 * size) * near)
          if (take <= 0) continue
          drift.cleared[i]! += take
          pressed += take
        }
        if (pressed < 0.5) return
        spray(x, drift.winTop - heightOf(drift, sampleAt(drift, x), b) - 2, 0, -260, pressed)
        drift.dirty = true
        drawNow(drift)
      },
    )

    // the cursor through the snow: what it passes through is pushed away the way it moves — some up and off in a spray, some to
    // lie a little further on — down to the cursor's own height, so a button the snow covered shows again
    const drawing = new Set<Drift>()
    let drawFrame = 0
    const drawNow = (drift: Drift) => {
      drawing.add(drift)
      if (drawFrame) return
      drawFrame = requestAnimationFrame(() => {
        drawFrame = 0
        for (const one of drawing) draw(one)
        drawing.clear()
      })
    }
    let sprayedAt = 0
    const spray = (x: number, y: number, vx: number, vy: number, amount: number) => {
      const now = performance.now()
      if (reducedMotion() || now - sprayedAt < 35) return
      sprayedAt = now
      const corner = host.getBoundingClientRect()
      const count = Math.round(Math.min(7, 2 + amount / 4))
      for (let k = 0; k < count; k += 1) {
        const bit = document.createElement('i')
        bit.className = 'winter-snow-spray'
        bit.style.left = `${(x - corner.left + between(-4, 4)).toFixed(1)}px`
        bit.style.top = `${(y - corner.top + between(-3, 2)).toFixed(1)}px`
        bit.style.setProperty('--s', `${between(1.5, 3.6).toFixed(1)}px`)
        bit.style.setProperty('--dx', `${(Math.max(-80, Math.min(80, vx * 0.09)) + between(-10, 10)).toFixed(0)}px`)
        bit.style.setProperty('--up', `${(between(8, 22) + Math.min(20, Math.max(0, -vy * 0.03))).toFixed(0)}px`)
        bit.style.setProperty('--dy', `${between(25, 75).toFixed(0)}px`)
        bit.style.setProperty('--dur', `${between(0.45, 0.85).toFixed(2)}s`)
        bit.addEventListener('animationend', () => bit.remove(), { once: true })
        host.appendChild(bit)
      }
    }
    /**
     * The cursor through a drift pushes its snow, none of it lost (owner, 27.11.2026: «снег должен не исчезать, а его можно…
     * двигать, то есть сталкивать. Влево, вправо там»): what stands above the cursor in its path is shoved ahead of it the way it
     * moves, heaping up there and settling down its slope; pushed off the drift's end, it falls off the block. Going down into
     * it, the cursor parts it to both sides. A few flakes fly up.
     */
    const scrape = (drift: Drift, x: number, y: number, vx: number, vy: number, speed: number) => {
      const n = drift.landed.length
      if (!n) return
      const b = base(drift)
      const centre = (x - drift.winLeft) / BIN
      const reach = SCRAPE_RADIUS / BIN
      const strength = Math.min(1, 0.35 + speed / 900)
      // the cursor's own height over the block's top: the snow above it is in its way, a brush of the surface just over it
      const level = Math.max(0, drift.winTop - y - 2)
      let taken = 0
      for (let i = Math.max(0, Math.floor(centre - reach)); i <= Math.min(n - 1, Math.ceil(centre + reach)); i += 1) {
        const near = Math.exp(-((i + 0.5 - centre) ** 2) / (2 * (reach / 1.6) ** 2))
        const height = heightOf(drift, i, b)
        const inside = height - level
        // through the snow: all of it above the cursor in its path (less at the path's edges); just over it: a brush of its surface
        const take = inside > 0 ? inside * Math.min(1, near * 1.5) * strength : inside > -6 ? Math.min(height, SCRAPE_BRUSH * strength * near) : 0
        if (take <= 0.05) continue
        // the snow heaped here first, then the snow that fell from the air
        const heaped = Math.min(drift.landed[i]!, take)
        drift.landed[i]! -= heaped
        drift.cleared[i]! += take - heaped
        taken += take
      }
      if (taken <= 0.2) return
      // laid just ahead of the cursor, spread a little: first filling what was pushed away there, then heaped up to what a sample
      // holds, the rest shoved on further the same way; past the drift's end it goes over the edge
      const lay = (at: number, amount: number, dir: -1 | 1) => {
        const sigma = 1.4
        const weights: Array<[number, number]> = []
        let sum = 0
        for (let i = Math.floor(at - sigma * 3); i <= Math.ceil(at + sigma * 3); i += 1) {
          const w = Math.exp(-((i + 0.5 - at) ** 2) / (2 * sigma * sigma))
          weights.push([i, w])
          sum += w
        }
        for (const [first, w] of weights) {
          let left = (amount * w) / sum
          for (let i = first; left > 0.001; i += dir) {
            if (i < 0 || i >= n) { drift.spill[i < 0 ? 0 : 1] += left * BIN; break }
            const filled = Math.min(left, drift.cleared[i]!)
            drift.cleared[i]! -= filled
            left -= filled
            const heaped = Math.min(left, Math.max(0, capOf(drift, i) - (b * drift.shape[i]! + drift.landed[i]!)))
            drift.landed[i]! += heaped
            left -= heaped
          }
        }
      }
      const along = Math.abs(vx) >= Math.abs(vy) * 0.35
      if (along) lay(centre + Math.sign(vx) * (reach + 2), taken, vx < 0 ? -1 : 1)
      else { lay(centre - reach - 2, taken / 2, -1); lay(centre + reach + 2, taken / 2, 1) }
      settle(drift)
      spray(x, y, vx, vy, taken * 0.35)
      drift.dirty = true
      drawNow(drift)
    }
    let pointer: { x: number; y: number; at: number } | null = null
    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return
      const x = event.clientX
      const y = event.clientY
      const at = performance.now()
      const before = pointer
      pointer = { x, y, at }
      if (!before || at - before.at > 200) return
      const dt = Math.max(4, at - before.at) / 1000
      const vx = (x - before.x) / dt
      const vy = (y - before.y) / dt
      const speed = Math.hypot(vx, vy)
      if (speed < 30) return
      for (const drift of drifts.values()) {
        if (x < drift.winLeft - SCRAPE_RADIUS || x > drift.winLeft + drift.width + SCRAPE_RADIUS) continue
        if (y > drift.winTop + 1 || y < drift.winTop - drift.depth - ROOM - 6) continue
        scrape(drift, x, y, vx, vy, speed)
      }
    }
    window.addEventListener('pointermove', onPointerMove, { passive: true })

    let last = performance.now()
    const step = () => {
      const now = performance.now()
      const dt = Math.min(30, (now - last) / 1000)
      last = now
      // the snow at large settles only while it snows and the window is in use (the snow itself sleeps otherwise)
      const falling = isAppActive() ? snowAmount(kindRef.current) : 0
      if (falling > 0) {
        settleSnow(falling, dt, FILL_SECONDS)
        for (const drift of drifts.values()) {
          drift.own = Math.min(DRIFTS_MAX, drift.own + (falling * dt) / FILL_SECONDS)
          settle(drift)
          // new snow covers the hollows the drops melted and what the cursor pushed away
          for (let i = 0; i < drift.melted.length; i += 1) {
            if (drift.melted[i]! > 0) drift.melted[i] = Math.max(0, drift.melted[i]! - falling * dt * HEAL)
            if (drift.cleared[i]! > 0) drift.cleared[i] = Math.max(0, drift.cleared[i]! - falling * dt * HEAL)
          }
          drift.dirty = true
        }
      }
      // the wet dries
      for (const drift of drifts.values()) {
        let dried = false
        for (let i = 0; i < drift.wet.length; i += 1) if (drift.wet[i]! > 0) { drift.wet[i] = drift.wet[i]! < 0.02 ? 0 : drift.wet[i]! * 0.88; dried = true }
        if (dried) drift.dirty = true
      }
      place()
    }
    place()
    const timer = window.setInterval(step, STEP_MS)
    // the page changed (blocks moved, added, replaced; another page; the window resized): the drifts where the blocks are now
    let pending = 0
    const soon = () => { if (!pending) pending = window.setTimeout(() => { pending = 0; place() }, 500) }
    /*
     * «Настроить блоки» (owner, 27.11.2026: «я беру блок, начинаю переносить, а снег стоит на месте. И с задержкой 3-4 секунды он
     * только переносится с блоком… он должен рассыпаться, сваливаться… у него должна быть физика. Во время настройки блоков у
     * него должна быть физика, а так она отключена»): a frame at a time while the blocks are arranged, each drift goes where its
     * block is now; a block jerked harder than the snow holds on throws some of it off, the harder the more, flying on the way the
     * block was going and falling away; which blocks are on top is looked at again four times a second.
     */
    /** px/s² of a jerk (smoothed over a tenth of a second) the snow holds on through: a carried block's own glide is less. */
    const GRIP = 5200
    let follow = 0
    let placedAt = 0
    const motion = new Map<Drift, { x: number; y: number; vx: number; vy: number; jerk: number; at: number }>()
    const arranging = () => !!document.querySelector('.overview-editing')
    const followLoop = (now: number) => {
      follow = 0
      if (!arranging()) { motion.clear(); place(); return }
      if (now - placedAt > 250) { placedAt = now; place() }
      origin = host.getBoundingClientRect()
      for (const [block, drift] of drifts) {
        const box = block.getBoundingClientRect()
        const x = box.left + drift.radiusLeft
        const y = box.top
        const left = `${Math.round(x - origin.left)}px`
        const top = `${Math.round(y - origin.top - drift.depth - ROOM)}px`
        if (drift.el.style.left !== left) drift.el.style.left = left
        if (drift.el.style.top !== top) drift.el.style.top = top
        drift.winLeft = x
        drift.winTop = y
        drift.blockLeft = box.left
        drift.blockRight = box.right
        const was = motion.get(drift)
        if (!was) { motion.set(drift, { x, y, vx: 0, vy: 0, jerk: 0, at: now }); continue }
        const dt = Math.max(0.008, (now - was.at) / 1000)
        // smoothed over time: the pointer's own unevenness and a glide's first frame are no jerk
        const keep = (tau: number) => Math.exp(-dt / tau)
        const vx = was.vx + ((x - was.x) / dt - was.vx) * (1 - keep(0.06))
        const vy = was.vy + ((y - was.y) / dt - was.vy) * (1 - keep(0.06))
        const ax = (vx - was.vx) / dt
        const ay = (vy - was.vy) / dt
        // sideways either way, down faster than it falls; pushed up, it only presses down harder
        const jerk = was.jerk + (Math.hypot(ax, Math.max(0, ay)) - was.jerk) * (1 - keep(0.1))
        if (jerk > GRIP) {
          const thrown = takeShare(drift, Math.min(0.3, ((jerk - GRIP) / GRIP) * 0.06))
          if (thrown > 0.5) { crumble(drift, thrown, was.vx, was.vy); drift.dirty = true; drawNow(drift) }
        }
        motion.set(drift, { x, y, vx, vy, jerk, at: now })
      }
      follow = requestAnimationFrame(followLoop)
    }
    const startFollow = () => { if (!follow && arranging()) follow = requestAnimationFrame(followLoop) }
    const observer = new MutationObserver((records) => { if (pageChanged(records)) { soon(); startFollow() } })
    observer.observe(document.querySelector('.content') ?? document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] })
    window.addEventListener('resize', soon)
    // a scroll moves the tops under the falling snow: the falling snow hears of it once a frame at most
    let scrollFrame = 0
    const onScroll = () => {
      if (scrollFrame) return
      scrollFrame = requestAnimationFrame(() => {
        scrollFrame = 0
        origin = host.getBoundingClientRect()
        const catchers: Catcher[] = []
        for (const [block, drift] of drifts) {
          const box = block.getBoundingClientRect()
          drift.winLeft = box.left + drift.radiusLeft
          drift.winTop = box.top
          drift.blockLeft = box.left
          drift.blockRight = box.right
          catchers.push({ id: drift.id, left: drift.winLeft, right: drift.winLeft + drift.width, top: box.top - 1 })
        }
        publishCatchers(catchers)
      })
    }
    window.addEventListener('scroll', onScroll, { capture: true, passive: true })
    const full = () => {
      // the test build's «Сугробы сразу»: the snow of a long fall at once, heaps where flakes would have landed
      fillDrifts()
      for (const drift of drifts.values()) {
        drift.own = DRIFTS_MAX
        const n = drift.landed.length
        for (let k = 0; k < n / 3; k += 1) {
          const centre = Math.random() * n
          for (let i = Math.max(0, Math.floor(centre - 6)); i < Math.min(n, Math.ceil(centre + 6)); i += 1) drift.landed[i]! += 1.4 * Math.exp(-((i - centre) ** 2) / 8)
        }
        settle(drift)
        drift.dirty = true
      }
      place()
    }
    if (NEW_YEAR_PREVIEW) window.addEventListener(DRIFTS_FULL_EVENT, full)
    return () => {
      offLandings()
      offThaw()
      publishCatchers([])
      window.clearInterval(timer)
      window.clearTimeout(pending)
      window.clearTimeout(drawTimer)
      cancelAnimationFrame(scrollFrame)
      observer.disconnect()
      window.removeEventListener('resize', soon)
      window.removeEventListener('scroll', onScroll, { capture: true })
      window.removeEventListener(DRIFTS_FULL_EVENT, full)
      window.removeEventListener('pointermove', onPointerMove)
      cancelAnimationFrame(drawFrame)
      cancelAnimationFrame(follow)
      if (grain) grain.onload = null
      for (const drift of drifts.values()) drift.el.remove()
      for (const crumb of host.querySelectorAll('.winter-drift-crumb, .winter-snow-spray')) crumb.remove()
      drifts.clear()
      byId.clear()
    }
  }, [])

  return <div ref={layer} className="winter-drifts" aria-hidden="true" />
}
