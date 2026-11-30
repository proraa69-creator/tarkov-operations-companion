import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { EASE_OUT, canAnimate } from '../shared/motion'
import { loadOverviewLayout, saveOverviewLayout } from './overviewLayout'
import {
  addableBlocks, addFree, completeFree, freeFromZones, GRID, groupOf, isCard, isPinned, loadFreeLayout, moveFree, packFree,
  packedHeight, pinFree, pinnedTop, removeFree, sameFree, saveFreeLayout, SINGLE_BELOW, unitsOf, unpinFree, WIDE, type FreeLayout,
  type FreePlace,
} from './overviewFreeLayout'
import { baseOverviewLayout, withoutHiddenBlocks } from './overviewDefaults'
import { useOverviewDefaults } from './overviewDefaultsStore'
import { nextStageWidth } from '../arsenal/stageLayout'
import { GLIDE_RATE, SETTLE_RATE, SIZE_RATE, glideFrames, sizeFrames, spring, springAt, springResting, springsDuration, type Spring } from './overviewMotion'

/** Between blocks, as the Overview always had. */
const GAP = 14
/**
 * The motion (owner, 27.11.2026: «Сделай максимально плавно… все блоки должны плавать плавно. Меняться размеры должны плавно, ничего
 * не должно дергаться»): a block that moves or changes its size goes there on a spring without overshoot (overviewMotion.ts; owner,
 * 20.11.2026: «убери тряску вообще и сделай более плавный перенос»), taken on from where it is and at its speed when its place changes
 * again on the way. The moves are keyframes the compositor plays, so they stay smooth whatever the page is doing. A block added comes
 * in as a page's blocks do (src/app/richMotion.ts) and one taken off sinks away as a pressed button does; the lift (a little bigger,
 * a shadow) is the stylesheet's (styles/overviewEdit.css).
 */
const ENTER = { duration: 560, easing: EASE_OUT }
const LEAVE = { duration: 200, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards' as const }
/** How fast the carried block catches the pointer up once the press became a drag (1/s): the threshold's few pixels, without a jump. */
const CATCH_RATE = 34
/** Sizes set within one frame before the next measure waits for the next frame (React's update depth is 50). */
const MEASURES_PER_FRAME = 6
/** A press turns into a drag only after this many pixels: a click on the block stays a click, a hand's tremor does not lift it. */
const DRAG_THRESHOLD = 8
/** The carried block's place is worked out at most this often (ms), not on every move of the pointer: the others do not twitch. */
const RETARGET_EVERY = 140
/** A carried block trades places with a neighbour only past its middle by this share of its height (at most HYSTERESIS_MAX px). */
const HYSTERESIS = 0.2
const HYSTERESIS_MAX = 48
/** Near the window's top or bottom edge the page scrolls by itself while a block is carried. */
const EDGE = 72
const EDGE_SPEED = 16
/** The pointer's speed at the drop is taken over this last stretch (ms): the block lands going on as it was carried. */
const SPEED_WINDOW = 80
const NONE: readonly string[] = []

/** What a block's style says: its place in the grid (px) and its size (`minHeight` 0: its own height). */
interface Shown { left: number; top: number; width: number; minHeight: number }

/** A block's drawn size (its height: what it is at least, its row's or its own) and how fast it changes. */
interface Drawn { width: number; minHeight: number; vWidth: number; vMinHeight: number }

/** A block on its way to its place: its offset from there as two springs started at `start` (the document's timeline, ms). */
interface Glide { x: Spring; y: Spring; rate: number; start: number; end: number; animation: Animation | null }

/**
 * A block changing its width or its height (a row of cards, the other column): springs around the new values. `own` is its height at
 * the new width, measured before it started: what the width drawn in between gives is not its height.
 */
interface Resize { width: Spring | null; minHeight: Spring | null; to: { width: number; minHeight: number }; start: number; end: number; own: number; animation: Animation | null }

/** One size of the carried block, drawn by the frames of the drag; `stretched`: a row's height it is held at, not its own. */
interface Size { spring: Spring; to: number; start: number; stretched?: boolean }

/** The layout while a block is carried: worked out and drawn without React, handed to it at the drop. `floor`: the Overview's height. */
interface Live { layout: FreeLayout; places: FreePlace[]; heights: Record<string, number>; unit: number; single: boolean; floor: number }

interface Drag {
  id: string
  pointerId: number
  /** What the pointer was captured on. */
  handle: HTMLElement
  /** Takes the window's listeners off. */
  unlisten: () => void
  startX: number
  startY: number
  clientX: number
  clientY: number
  /** The pointer inside the block when it was pressed (px), and across it as a share of its width (kept when the width changes). */
  grabX: number
  grabY: number
  shareX: number
  started: boolean
  /** The layout before the drag: Esc puts it back. */
  origin: FreeLayout
  frame: number
  /** The grid's corner on the screen at the press and the page's scroll then: the corner follows the scroll. */
  gridLeft: number
  gridTop: number
  scrollX: number
  scrollY: number
  /** The page's scroll now, kept from its scroll events (read once there, not in every frame). */
  pageX: number
  pageY: number
  /** The top bar's height: the page scrolls up by itself under it. */
  edge: number
  /** Where the block's style keeps it while it is carried (px in the grid), whatever its place in the layout. */
  left: number
  top: number
  width: Size
  /** Its height (min-height): its row's or its own, going to its new place's. */
  height: Size
  /** The page may move things (not the system's «reduce motion»). */
  motion: boolean
  /** The jump of the threshold, taken up in the first frames. */
  catchX: Spring
  catchY: Spring
  catchStart: number
  /** What the frames drew last (px), so that only what changed is written. */
  drawn: { x: number; y: number; width: number; minHeight: number; originX: number }
  retargetAt: number
  /** The pointer moved or the page scrolled since the place was last worked out. */
  dirty: boolean
  /** The pointer's last positions (time, x, y): its speed at the drop. */
  trail: Array<[number, number, number]>
}

const topInset = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--topbar')) || 68

/** The document timeline's time (ms): the frame the animations are drawn at. */
const timelineNow = () => {
  const time = typeof document !== 'undefined' ? Number(document.timeline?.currentTime) : Number.NaN
  return Number.isFinite(time) ? time : performance.now()
}

const px = (value: number) => `${Math.round(value * 100) / 100}px`

/** A block's style at its place (left, top, width; a card as tall as its row's tallest). */
function shownOf(place: FreePlace, own: number, unit: number): Shown {
  return { left: place.x * unit, top: place.y, width: Math.max(0, place.w * unit - GAP), minHeight: place.h > own + 0.5 ? place.h : 0 }
}

/** A size of the carried block now: where it is drawn and how fast it changes. */
const sizeNow = (size: Size, now: number) => {
  const { x, v } = springAt(size.spring, SIZE_RATE, (now - size.start) / 1000)
  return { value: size.to + x, velocity: v }
}

/**
 * «Настроить блоки» on the PC Overview, laid out freely (overviewFreeLayout.ts; owner, 20.11.2026: «все блоки можно перемешать и
 * передвигать как нужно… остальные блоки сдвинутся вниз, которые мешают»). The phone has its own (usePhoneOverview.ts).
 * - Carry a block anywhere: it takes the column under its middle (left or right) and goes above the blocks there whose middle its top
 *   passes; those it would cover slide down. A block has no size of its own: it takes the room where it stands. A card carried onto a row of
 *   cards joins it at the place under the pointer; elsewhere it is a row of its own.
 * - The lock pins a block where it stands (owner, 27.11.2026): it is not picked up, the others go round it.
 * - Arrows: up and down past the next block of its columns; left and right a card along its row, a block to the other column.
 * - Esc puts the carried block back, or leaves the editing mode.
 *
 * While a block is carried nothing goes through React (owner, 27.11.2026: «Перенос… сильно лагает»; every new place drew the whole
 * Overview again): the block follows the pointer in every frame, its place is worked out at most every RETARGET_EVERY ms and the others
 * are moved right in the page; React gets the layout once, a frame after the drop.
 */
export function useOverviewEditor() {
  // «Админ панель» → «Блоки»: the owner's order and hidden blocks for everybody (overviewDefaults.ts), followed live until the
  // player arranges the blocks themselves; hidden blocks stay hidden either way.
  const defaults = useOverviewDefaults()
  const baseZones = useMemo(() => baseOverviewLayout(defaults), [defaults])
  const hidden = defaults?.hidden ?? NONE
  const base = useMemo(() => {
    const zones = freeFromZones(baseZones)
    return completeFree(zones, hidden, zones)
  }, [baseZones, hidden])
  /** The player's own free layout; else their old zones' order (it kept winning over the owner's), else the owner's default. */
  const startOf = useCallback(() => {
    const own = loadFreeLayout(base)
    return completeFree(own ?? freeFromZones(withoutHiddenBlocks(loadOverviewLayout(undefined, baseZones), hidden)), hidden, base)
  }, [base, baseZones, hidden])
  const [layout, setLayout] = useState<FreeLayout>(startOf)
  const [editing, setEditing] = useState(false)
  /**
   * The blocks' order in the page while editing: the one they had when it began. A move never takes a block out of the page and back
   * (that would drop its pointer, cut its transitions short and lay out all its content again); the order follows at «Готово».
   */
  const [frozen, setFrozen] = useState<string[] | null>(null)
  const [heights, setHeights] = useState<Record<string, number>>({})
  const [width, setWidth] = useState(0)
  /** The least height the Overview keeps: the part of it that was in the window when a block got shorter. */
  const [floor, setFloor] = useState(0)
  const [, setTick] = useState(0)
  const elements = useRef(new Map<string, HTMLElement>())
  const container = useRef<HTMLElement | null>(null)
  const layoutRef = useRef(layout)
  /** The next layout drawn glides the blocks there (a move, a block grown or shrunk), not a new window width. */
  const pending = useRef(false)
  const drag = useRef<Drag | null>(null)
  const live = useRef<Live | null>(null)
  /** What each block's style says now (written by React, or by a drag). */
  const shown = useRef(new Map<string, Shown>())
  const glides = useRef(new Map<string, Glide>())
  const resizes = useRef(new Map<string, Resize>())
  /** The heights measured last: a resize started in the same commit counts its block at it. */
  const measured = useRef<Record<string, number>>({})
  /** Every block's last known height, kept after it is taken off: a block added back is placed by it. */
  const seen = useRef<Record<string, number>>({})
  /** The player moved, pinned or took off a block: their layout is kept from then on. */
  const touched = useRef(false)

  const single = width < SINGLE_BELOW
  const heightOf = useCallback((id: string) => heights[id] ?? 0, [heights])
  const places = useMemo(() => packFree(layout, heightOf, GAP, single), [heightOf, layout, single])
  const placesRef = useRef(places)
  const heightsRef = useRef(heights)
  const unit = (width + GAP) / GRID
  const unitRef = useRef(unit)
  const floorRef = useRef(floor)
  const singleRef = useRef(single)

  const baseRef = useRef(base)
  useEffect(() => {
    baseRef.current = base
    if (!touched.current) return
    saveFreeLayout(sameFree(layout, base) ? null : layout)
  }, [base, layout])

  // The owner changed the defaults: a player without an own layout gets the new one at once (not in the middle of an edit).
  useEffect(() => {
    if (editing) return
    const next = startOf()
    if (sameFree(next, layoutRef.current)) return
    layoutRef.current = next
    setLayout(next)
  }, [editing, startOf])

  // ---------- sizes ----------

  // The blocks' heights and the Overview's width, measured after every render; the observer brings a render when content grows or
  // shrinks by itself (a list loaded, a picture come). While a block is carried it is measured without React (measureLive).
  const observer = useRef<ResizeObserver | null>(null)
  const frame = useRef(0)
  const liveFrame = useRef(0)
  const changedBoxes = useRef(new Set<Element>())
  const measureLiveRef = useRef<() => void>(() => {})
  const observe = useCallback((element: HTMLElement, on: boolean) => {
    if (typeof ResizeObserver === 'undefined') return
    observer.current ??= new ResizeObserver((entries) => {
      if (drag.current?.started) {
        for (const entry of entries) changedBoxes.current.add(entry.target)
        if (!liveFrame.current) liveFrame.current = requestAnimationFrame(() => { liveFrame.current = 0; measureLiveRef.current() })
        return
      }
      if (!frame.current) frame.current = requestAnimationFrame(() => { frame.current = 0; setTick((value) => value + 1) })
    })
    if (on) observer.current.observe(element)
    else observer.current.unobserve(element)
  }, [])
  useEffect(() => () => { observer.current?.disconnect(); cancelAnimationFrame(frame.current); cancelAnimationFrame(liveFrame.current) }, [])
  /**
   * Sizes taken within one frame. A size that flips back and forth (a height that follows the width, the width that follows the page's
   * scrollbar) would be measured and set again and again in one go, and React stops with «Maximum update depth exceeded» (#185, the
   * owner's 0.6.0.331): past a few in a frame, the next measure waits for the next frame, so the Overview settles instead of failing.
   */
  const burst = useRef(0)
  const later = useCallback(() => {
    if (!frame.current) frame.current = requestAnimationFrame(() => { frame.current = 0; setTick((value) => value + 1) })
  }, [])

  /**
   * The blocks' own heights: without the row's stretch (minHeight) and without a height given by its corner; a block changing its
   * size counts at the height it goes to. Every style is taken off first and put back after, so the page is laid out once, not once a
   * block.
   */
  const ownHeights = useCallback((entries: ReadonlyArray<readonly [string, HTMLElement]>) => {
    const kept = entries.map(([, element]) => {
      const was = [element.style.minHeight, element.style.height] as const
      if (was[0] || was[1]) { element.style.minHeight = ''; element.style.height = '' }
      return was
    })
    const out: Record<string, number> = {}
    for (const [id, element] of entries) out[id] = resizes.current.get(id)?.own ?? element.offsetHeight
    entries.forEach(([, element], at) => {
      const was = kept[at]!
      if (was[0] || was[1]) { element.style.minHeight = was[0]; element.style.height = was[1] }
    })
    return out
  }, [])

  // After every render on purpose: a block's height follows its content; state is set only when a size really changed.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    // carried: the drag measures what changes as it goes, and React gets the heights at the drop
    if (drag.current?.started) return
    if (burst.current >= MEASURES_PER_FRAME) { later(); return }
    const next = ownHeights([...elements.current])
    measured.current = next
    let changed = Object.keys(heights).length !== elements.current.size
    for (const id of elements.current.keys()) if (Math.abs((heights[id] ?? -1) - next[id]!) > 0.5) changed = true
    Object.assign(seen.current, next)
    if (changed) {
      // The Overview never gets shorter than the part of it in the window (owner, 25.11.2026: «Блок оружейника … дергается
      // потому что край экрана»): folded at the bottom of the page, a block made the page shorter than the place shown and
      // the browser pulled the whole page down at once. Taken now, while the page still has its old length; the room stays
      // under the blocks and goes as the page is scrolled up past it (the scroll effect below).
      const element = container.current
      if (element) setFloor(Math.max(0, Math.min(element.offsetHeight, window.innerHeight - element.getBoundingClientRect().top)))
      // a block that grew or shrank: the ones it moves glide (not on the first measure, when nothing stood anywhere yet)
      const known = Object.keys(heights).length > 0 && [...elements.current.keys()].every((id) => id in heights)
      if (known) pending.current = true
      if (burst.current++ === 0) requestAnimationFrame(() => { burst.current = 0 })
      setHeights(next)
    }
    // A page scrollbar coming and going changes the width by its own: a narrower width is taken at once, a wider one only from
    // 24 px, or the Overview is laid out again and again (blocks jumping, then React's «Maximum update depth exceeded», #185 in
    // 0.6.0.331; owner's video 20.11.2026; report 208: a block over another). As the weapon build's stage (stageLayout.ts).
    const now = container.current?.clientWidth ?? 0
    const steady = nextStageWidth(width, now)
    if (Math.abs(steady - width) > 0.5) {
      if (burst.current++ === 0) requestAnimationFrame(() => { burst.current = 0 })
      setWidth(steady)
    }
  })

  /** OverviewBlock registers its element from a layout effect (and removes it when it goes). */
  const register = useCallback((id: string, element: HTMLElement | null) => {
    const known = elements.current.get(id)
    if (known && known !== element) observe(known, false)
    if (element) { elements.current.set(id, element); observe(element, true) } else elements.current.delete(id)
  }, [observe])

  const setContainer = useCallback((element: HTMLElement | null) => {
    if (container.current) observe(container.current, false)
    container.current = element
    if (element) observe(element, true)
  }, [observe])

  // ---------- the motion of the blocks ----------

  /** Where a block is drawn now against its style's place, and how fast it goes there. */
  const glideAt = useCallback((id: string, now: number) => {
    const record = glides.current.get(id)
    if (!record || now >= record.end) return { x: 0, y: 0, vx: 0, vy: 0 }
    const t = (now - record.start) / 1000
    const x = springAt(record.x, record.rate, t)
    const y = springAt(record.y, record.rate, t)
    return { x: x.x, y: y.x, vx: x.v, vy: y.v }
  }, [])

  /** A block's drawn size now (`own`: its own heights, to tell its height when nothing stretches it). */
  const sizeAt = useCallback((id: string, now: number, own: Record<string, number>): Drawn => {
    const style = shown.current.get(id)
    const record = resizes.current.get(id)
    if (!record || now >= record.end) return { width: style?.width ?? 0, minHeight: style?.minHeight || (own[id] ?? 0), vWidth: 0, vMinHeight: 0 }
    const t = (now - record.start) / 1000
    const width = record.width ? springAt(record.width, SIZE_RATE, t) : { x: 0, v: 0 }
    const minHeight = record.minHeight ? springAt(record.minHeight, SIZE_RATE, t) : { x: 0, v: 0 }
    return { width: record.to.width + width.x, minHeight: record.to.minHeight + minHeight.x, vWidth: width.v, vMinHeight: minHeight.v }
  }, [])

  /** Glides a block from `dx`, `dy` off its place (going at `vx`, `vy`) to it; a new glide takes over from the one under way. */
  const glide = useCallback((id: string, element: HTMLElement, dx: number, dy: number, vx: number, vy: number, rate: number, now: number) => {
    const previous = glides.current.get(id)
    const x = spring(dx, vx, rate)
    const y = spring(dy, vy, rate)
    const seconds = springsDuration([x, y], rate)
    if (!seconds || !canAnimate()) {
      previous?.animation?.cancel()
      glides.current.delete(id)
      return
    }
    const animation = element.animate(glideFrames(x, y, rate, seconds), { duration: seconds * 1000, easing: 'linear', id: 'overview-glide' })
    // started at this frame's time: the first frame drawn is where the old glide was going to be
    animation.startTime = now
    previous?.animation?.cancel()
    const record: Glide = { x, y, rate, start: now, end: now + seconds * 1000, animation }
    glides.current.set(id, record)
    animation.onfinish = () => { if (glides.current.get(id) === record) glides.current.delete(id) }
  }, [])

  /** Resizes a block from its drawn size `from` to its style's `to` (written already); `own`: its height at the new width. */
  const resize = useCallback((id: string, element: HTMLElement, from: Drawn, to: Shown, own: number, now: number) => {
    const previous = resizes.current.get(id)
    const target = { width: to.width, minHeight: to.minHeight || own }
    const width = spring(from.width - target.width, from.vWidth, SIZE_RATE)
    const minHeight = spring(from.minHeight - target.minHeight, from.vMinHeight, SIZE_RATE)
    const widthMoves = !springResting(width)
    const heightMoves = !springResting(minHeight)
    if ((!widthMoves && !heightMoves) || !canAnimate()) {
      previous?.animation?.cancel()
      resizes.current.delete(id)
      return
    }
    const seconds = springsDuration([width, minHeight], SIZE_RATE)
    const widthFrames = widthMoves ? sizeFrames('width', width, target.width, SIZE_RATE, seconds) : null
    const heightFrames = heightMoves ? sizeFrames('minHeight', minHeight, target.minHeight, SIZE_RATE, seconds) : null
    const keyframes = (widthFrames ?? heightFrames!).map((each, at) => ({ ...each, ...(widthFrames && heightFrames ? heightFrames[at] : {}) }))
    const animation = element.animate(keyframes, { duration: seconds * 1000, easing: 'linear', id: 'overview-size' })
    animation.startTime = now
    previous?.animation?.cancel()
    const record: Resize = { width: widthMoves ? width : null, minHeight: heightMoves ? minHeight : null, to: target, start: now, end: now + seconds * 1000, own, animation }
    resizes.current.set(id, record)
    animation.onfinish = () => {
      if (resizes.current.get(id) !== record) return
      resizes.current.delete(id)
      // its own height is read again now that nothing draws over it
      if (!drag.current?.started) later()
    }
  }, [later])

  // ---------- React draws the layout: the blocks glide from where they are drawn ----------

  useLayoutEffect(() => {
    layoutRef.current = layout
    placesRef.current = places
    heightsRef.current = heights
    unitRef.current = unit
    floorRef.current = floor
    singleRef.current = single
    // a render while a block is carried (something else on the page changed): the drag keeps the blocks
    if (drag.current?.started) return
    const move = pending.current && canAnimate()
    pending.current = false
    const now = timelineNow()
    const first = shown.current.size === 0
    for (const place of places) {
      const element = elements.current.get(place.id)
      if (!element) continue
      const own = heights[place.id] ?? 0
      const style = shownOf(place, own, unit)
      const was = shown.current.get(place.id)
      if (!was || !move) {
        // a block added: it comes in where it stands
        // (on `transform`: the blocks' glides are `translate`, and one does not cut the other short)
        if (!was && move && !first) element.animate([{ opacity: 0, transform: 'translateY(16px) scale(.985)' }, { opacity: 1, transform: 'none' }], ENTER)
        shown.current.set(place.id, style)
        continue
      }
      // from where it is drawn now, at the speed it goes: a move under way goes on without a jump
      const drawn = glideAt(place.id, now)
      const size = sizeAt(place.id, now, measured.current)
      shown.current.set(place.id, style)
      const dx = was.left + drawn.x - style.left
      const dy = was.top + drawn.y - style.top
      if (Math.abs(dx) >= 0.5 || Math.abs(dy) >= 0.5) glide(place.id, element, dx, dy, drawn.vx, drawn.vy, GLIDE_RATE, now)
      // a new width (a row of cards, the other column) or a row's new height: there too, smoothly
      if (Math.abs(was.width - style.width) > 0.5 || Math.abs(was.minHeight - style.minHeight) > 0.5) resize(place.id, element, size, style, measured.current[place.id] ?? own, now)
    }
    for (const id of [...shown.current.keys()]) {
      if (elements.current.has(id)) continue
      shown.current.delete(id)
      glides.current.get(id)?.animation?.cancel()
      glides.current.delete(id)
      resizes.current.get(id)?.animation?.cancel()
      resizes.current.delete(id)
    }
  }, [floor, glide, glideAt, heights, layout, places, resize, single, sizeAt, unit])

  // ---------- carrying a block ----------

  /** The grid's corner on the screen now: as at the press, moved by the page's scroll since. */
  const corner = (d: Drag) => ({ left: d.gridLeft - (d.pageX - d.scrollX), top: d.gridTop - (d.pageY - d.scrollY) })

  /**
   * The layout `next` drawn right in the page while a block is carried. A block whose width changes is measured at its new width
   * first, so the others go to their places once; then each block glides there from where it is drawn. The carried block keeps its
   * style's place: its width and height go to its new place's in the frames of the drag.
   */
  const relayout = useCallback((next: FreeLayout) => {
    const d = drag.current
    const state = live.current
    if (!d || !state) return
    const now = timelineNow()
    const before = state.heights
    const heightsNow = { ...before }
    // widths first (they do not follow the heights): the blocks whose width changes, measured at the new one
    const widened: Array<readonly [string, HTMLElement]> = []
    /** The sizes drawn now of the blocks measured: their resize goes on from there. */
    const drawnSizes = new Map<string, Drawn>()
    let carriedStyleWidth: string | null = null
    for (const span of packFree(next, () => 0, GAP, state.single)) {
      const element = elements.current.get(span.id)
      const width = Math.max(0, span.w * state.unit - GAP)
      const was = span.id === d.id ? d.width.to : shown.current.get(span.id)?.width
      if (!element || was === undefined || Math.abs(width - was) <= 0.5) continue
      if (span.id === d.id) carriedStyleWidth = element.style.width
      else {
        // a resize under way would draw over the new width while it is measured: it goes on from its size now, below
        drawnSizes.set(span.id, sizeAt(span.id, now, before))
        resizes.current.get(span.id)?.animation?.cancel()
        resizes.current.delete(span.id)
      }
      element.style.width = px(width)
      widened.push([span.id, element])
    }
    if (widened.length) Object.assign(heightsNow, ownHeights(widened))
    // the carried block's width is the frames' to draw
    if (carriedStyleWidth !== null) elements.current.get(d.id)!.style.width = carriedStyleWidth
    const placed = packFree(next, (id) => heightsNow[id] ?? 0, GAP, state.single)
    for (const place of placed) {
      const element = elements.current.get(place.id)
      if (!element) continue
      const own = heightsNow[place.id] ?? 0
      const style = shownOf(place, own, state.unit)
      if (place.id === d.id) {
        // the carried block: its size goes there in the frames, from the size drawn now and at its speed
        const width = sizeNow(d.width, now)
        if (Math.abs(style.width - d.width.to) > 0.5) d.width = { spring: spring(width.value - style.width, width.velocity, SIZE_RATE), to: style.width, start: now }
        const target = style.minHeight || own
        const height = sizeNow(d.height, now)
        if (Math.abs(target - d.height.to) > 0.5 || Boolean(style.minHeight) !== Boolean(d.height.stretched)) {
          d.height = { spring: spring(height.value - target, height.velocity, SIZE_RATE), to: target, start: now, stretched: style.minHeight > 0 }
        }
        continue
      }
      const was = shown.current.get(place.id)
      if (!was) continue
      const size = drawnSizes.get(place.id) ?? sizeAt(place.id, now, before)
      const drawn = glideAt(place.id, now)
      shown.current.set(place.id, style)
      element.style.left = px(style.left)
      element.style.top = px(style.top)
      element.style.width = px(style.width)
      element.style.minHeight = style.minHeight ? px(style.minHeight) : ''
      const dx = was.left + drawn.x - style.left
      const dy = was.top + drawn.y - style.top
      if (Math.abs(dx) >= 0.5 || Math.abs(dy) >= 0.5) glide(place.id, element, dx, dy, drawn.vx, drawn.vy, GLIDE_RATE, now)
      // a new width or height: from the size drawn now (a resize under way to the same size goes on as it is)
      const goal = resizes.current.get(place.id)?.to ?? { width: was.width, minHeight: was.minHeight || (before[place.id] ?? own) }
      if (drawnSizes.has(place.id) || Math.abs(goal.width - style.width) > 0.5 || Math.abs(goal.minHeight - (style.minHeight || own)) > 0.5) {
        resize(place.id, element, size, style, own, now)
      }
    }
    // the page only grows while the block is carried: a shorter one would pull the page up under the pointer (the browser takes the
    // scroll back to the new end at once), the whole Overview jumping with the block
    const box = container.current
    state.floor = Math.max(packedHeight(placed), state.floor)
    if (box) box.style.height = px(state.floor)
    state.layout = next
    state.places = placed
    state.heights = heightsNow
  }, [glide, glideAt, ownHeights, resize, sizeAt])

  /** Heights that changed while a block is carried (a list loaded): the others make room at once. */
  const measureLive = useCallback(() => {
    const d = drag.current
    const state = live.current
    const boxes = changedBoxes.current
    changedBoxes.current = new Set()
    if (!d?.started || !state) return
    const entries = [...elements.current].filter(([id, element]) => boxes.has(element) && id !== d.id && !resizes.current.has(id))
    if (!entries.length) return
    const next = ownHeights(entries)
    if (!entries.some(([id]) => Math.abs((state.heights[id] ?? -1) - next[id]!) > 0.5)) return
    Object.assign(seen.current, next)
    state.heights = { ...state.heights, ...next }
    relayout(state.layout)
  }, [ownHeights, relayout])
  useEffect(() => { measureLiveRef.current = measureLive }, [measureLive])

  /** Where `index` (counted without the block) falls between whole units: never inside a row of cards. */
  const boundary = (order: string[], index: number, group: FreeLayout['group']) => {
    const ends = [0]
    let at = 0
    for (const each of unitsOf({ order, group })) { at += each.ids.length; ends.push(at) }
    return ends.reduce((best, end) => (Math.abs(end - index) < Math.abs(best - index) || (Math.abs(end - index) === Math.abs(best - index) && end > best) ? end : best), 0)
  }

  /**
   * Where the carried block goes. A card over a row of cards joins it at the place under the pointer (a pinned row takes none).
   * Otherwise: its column (the left or the right one, by its middle), and among the blocks of those columns, above each one whose middle
   * its top passes going up, below each one whose middle its bottom passes going down (a tall block is not carried half its height past
   * a short one before they trade places). Other columns keep their places.
   */
  const retarget = useCallback((d: Drag) => {
    const state = live.current
    if (!state) return
    const now = state.layout
    const own = state.places.find((place) => place.id === d.id)
    if (!own) return
    const grid = corner(d)
    const step = state.unit
    const grabX = d.shareX * sizeNow(d.width, timelineNow()).value
    const left = step ? (d.clientX - grabX - grid.left) / step : 0
    const top = d.clientY - d.grabY - grid.top
    const card = isCard(d.id)
    const others = now.order.filter((id) => id !== d.id)
    const without: FreeLayout = { ...now, order: others }
    const middleX = left + (card ? 3 : own.w / 2)
    const middleY = top + own.h / 2
    if (card) {
      const rest = packFree(without, (id) => state.heights[id] ?? 0, GAP, state.single)
      for (const row of unitsOf(without).filter((each) => each.row && pinnedTop(now, each) === undefined)) {
        const cards = rest.filter((place) => row.ids.includes(place.id))
        if (!cards.length || cards[0]!.h <= 0) continue
        const from = Math.min(...cards.map((place) => place.x))
        const to = Math.max(...cards.map((place) => place.x + place.w))
        const { y, h } = cards[0]!
        if (middleY < y || middleY > y + h || middleX < from - 1.5 || middleX > to + 1.5) continue
        const before = cards.filter((place) => place.x + place.w / 2 < middleX).length
        const index = before === 0 ? others.indexOf(row.ids[0]!) : others.indexOf(row.ids[before - 1]!) + 1
        const next = moveFree(now, d.id, index, now.x[d.id] ?? 0, groupOf(now, row.ids[0]!))
        if (next !== now) relayout(next)
        return
      }
    }
    const x = state.single || !step ? now.x[d.id] ?? 0 : middleX >= WIDE ? WIDE : 0
    const w = state.single ? GRID : card ? 6 : x >= WIDE ? GRID - WIDE : WIDE
    const current = now.order.indexOf(d.id)
    // the others where they stand now, the carried block among them: measured without it, a tall block put above a short row would
    // pass that row's middle at once and go back under it, over and over
    const near = unitsOf(without).flatMap((each) => {
      const parts = state.places.filter((place) => each.ids.includes(place.id))
      if (!parts.length || parts[0]!.h <= 0) return []
      const from = Math.min(...parts.map((place) => place.x))
      const to = Math.max(...parts.map((place) => place.x + place.w))
      return state.single || (from < x + w && x < to) ? [{ ids: each.ids, y: parts[0]!.y, h: parts[0]!.h }] : []
    })
    // past the middle with a margin both ways: a block held near a neighbour's middle does not swap with it back and forth
    const above = near.filter((each) => {
      const middle = each.y + each.h / 2
      const margin = Math.min(HYSTERESIS_MAX, each.h * HYSTERESIS)
      return now.order.indexOf(each.ids[0]!) < current ? top >= middle - margin : top + own.h > middle + margin
    })
    const last = above[above.length - 1]
    const wanted = last ? others.indexOf(last.ids[last.ids.length - 1]!) + 1 : near.length ? others.indexOf(near[0]!.ids[0]!) : current
    const next = moveFree(now, d.id, boundary(others, wanted, now.group), x)
    if (next !== now) relayout(next)
  }, [relayout])

  /**
   * The carried block drawn where the pointer is now, in the frame and on each move of the pointer (whichever comes first: never a
   * frame behind it). Only what changed is written: its `translate`, and the width and height while they go to a new place's.
   */
  const draw = useCallback((d: Drag) => {
    const element = elements.current.get(d.id)
    if (!element || !d.started) return
    // without motion (the system's «reduce motion»): the new size at once, the block right under the pointer
    const now = d.motion ? timelineNow() : Number.POSITIVE_INFINITY
    const width = d.motion ? sizeNow(d.width, now).value : d.width.to
    if (!(Math.abs(width - d.drawn.width) <= 0.05)) { element.style.width = px(width); d.drawn.width = width }
    // its height held while it changes; at rest its own (no min-height) unless a row stretches it
    const height = d.motion ? sizeNow(d.height, now) : { value: d.height.to, velocity: 0 }
    const resting = Math.abs(height.value - d.height.to) < 0.5 && Math.abs(height.velocity) < 12
    const minHeight = resting && !d.height.stretched ? 0 : height.value
    if (!(Math.abs(minHeight - d.drawn.minHeight) <= 0.05)) { element.style.minHeight = minHeight ? px(minHeight) : ''; d.drawn.minHeight = minHeight }
    // the pointer at the same spot of it: across as a share of its width, down as it was pressed
    const grabX = d.shareX * width
    const grid = corner(d)
    const t = (now - d.catchStart) / 1000
    const x = d.clientX - grabX - (grid.left + d.left) + (d.motion ? springAt(d.catchX, CATCH_RATE, t).x : 0)
    const y = d.clientY - d.grabY - (grid.top + d.top) + (d.motion ? springAt(d.catchY, CATCH_RATE, t).x : 0)
    // `translate`, not `transform`: the lift's scale (the stylesheet's) is drawn inside it, so it does not stretch the way the block
    // has come (2 % of it, tens of pixels away from the pointer after a long carry)
    if (Math.abs(x - d.drawn.x) > 0.01 || Math.abs(y - d.drawn.y) > 0.01) {
      element.style.translate = `${px(x)} ${px(y)}`
      d.drawn.x = x
      d.drawn.y = y
    }
    if (!(Math.abs(grabX - d.drawn.originX) <= 0.5)) { element.style.transformOrigin = `${px(grabX)} ${px(d.grabY)}`; d.drawn.originX = grabX }
  }, [])

  /** The frames of a drag: the page scrolls near the window's edges, the block is drawn, its place is worked out. */
  const run = useCallback((d: Drag) => {
    const step = () => {
      if (drag.current !== d) return
      // the page scrolls by itself near the window's top or bottom edge (under the top bar: its height read once, at the press)
      const edge = d.edge
      let speed = 0
      if (d.clientY < edge + EDGE) speed = -EDGE_SPEED * Math.min(1, (edge + EDGE - d.clientY) / EDGE)
      else if (d.clientY > window.innerHeight - EDGE) speed = EDGE_SPEED * Math.min(1, (d.clientY - window.innerHeight + EDGE) / EDGE)
      // down only to the Overview's end: past it the page is longer only by the carried block hanging out, and once that comes back
      // (a narrower column, a drop) the browser takes the scroll back up at once, the whole page jumping
      if (speed > 0) speed = Math.min(speed, Math.max(0, corner(d).top + (live.current?.floor ?? 0) - window.innerHeight))
      if (speed) {
        const before = d.pageY
        window.scrollBy(0, speed)
        d.pageY = window.scrollY
        if (d.pageY !== before) d.dirty = true
      }
      draw(d)
      const now = timelineNow()
      if (d.dirty && now - d.retargetAt >= RETARGET_EVERY) {
        d.dirty = false
        d.retargetAt = now
        retarget(d)
      }
      d.frame = requestAnimationFrame(step)
    }
    d.frame = requestAnimationFrame(step)
  }, [draw, retarget])

  /** The press became a drag: the block is lifted where it is drawn, and the layout goes live. */
  const lift = useCallback((d: Drag) => {
    const element = elements.current.get(d.id)
    const style = shown.current.get(d.id)
    if (!element || !style) return
    const now = timelineNow()
    const drawn = glideAt(d.id, now)
    const size = sizeAt(d.id, now, heightsRef.current)
    glides.current.get(d.id)?.animation?.cancel()
    glides.current.delete(d.id)
    resizes.current.get(d.id)?.animation?.cancel()
    resizes.current.delete(d.id)
    // a block that has just come in (its entrance moves it too): there at once
    for (const animation of element.getAnimations?.() ?? []) {
      if (!Number.isFinite(Number(animation.effect?.getComputedTiming().endTime))) continue
      try { animation.finish() } catch { /* one that cannot finish keeps running */ }
    }
    d.started = true
    d.left = style.left
    d.top = style.top
    d.width = { spring: spring(size.width - style.width, size.vWidth, SIZE_RATE), to: style.width, start: now }
    const height = style.minHeight || (heightsRef.current[d.id] ?? 0)
    d.height = { spring: spring(size.minHeight - height, size.vMinHeight, SIZE_RATE), to: height, start: now, stretched: style.minHeight > 0 }
    d.drawn = { x: drawn.x, y: drawn.y, width: Number.NaN, minHeight: Number.NaN, originX: Number.NaN }
    // where it is drawn now against where the pointer puts it: that gap closes in the first frames
    const grid = corner(d)
    d.catchX = spring(drawn.x - (d.clientX - d.shareX * size.width - (grid.left + d.left)), 0, CATCH_RATE)
    d.catchY = spring(drawn.y - (d.clientY - d.grabY - (grid.top + d.top)), 0, CATCH_RATE)
    d.catchStart = now
    element.classList.add('is-lifted')
    element.style.zIndex = '30'
    element.style.translate = `${px(drawn.x)} ${px(drawn.y)}`
    live.current = {
      layout: layoutRef.current, places: placesRef.current, heights: { ...heightsRef.current }, unit: unitRef.current, single: singleRef.current,
      floor: Math.max(floorRef.current, container.current?.offsetHeight ?? 0),
    }
    d.retargetAt = now
    d.dirty = true
    run(d)
  }, [glideAt, run, sizeAt])

  /** The layout of the last drop, not given to React yet. */
  const handOver = useRef<(() => void) | null>(null)
  const handOverNow = useCallback(() => {
    const give = handOver.current
    handOver.current = null
    give?.()
  }, [])

  /** Let go: the block lands in its place, going on as it was carried; `restore` (Esc) first puts the layout back as it was. */
  const finish = useCallback((restore: boolean) => {
    const d = drag.current
    if (!d) return
    d.unlisten()
    cancelAnimationFrame(d.frame)
    const element = elements.current.get(d.id)
    const state = live.current
    if (!d.started || !element || !state) {
      drag.current = null
      live.current = null
      return
    }
    // a place still waiting its turn (RETARGET_EVERY): worked out now, so the block lands where it was let go
    if (!restore && d.dirty) retarget(d)
    if (restore && !sameFree(d.origin, state.layout)) relayout(d.origin)
    const now = timelineNow()
    // the pointer's speed over the last moments: the block goes on at it into its place
    const end = d.trail[d.trail.length - 1]
    const recent = d.trail.filter(([time]) => end && time >= end[0] - SPEED_WINDOW)
    const first = recent[0]
    const seconds = first && end ? (end[0] - first[0]) / 1000 : 0
    const vx = seconds > 0.008 && !restore ? (end![1] - first![1]) / seconds : 0
    const vy = seconds > 0.008 && !restore ? (end![2] - first![2]) / seconds : 0
    const width = sizeNow(d.width, now)
    const own = state.heights[d.id] ?? 0
    const height = sizeNow(d.height, now)
    drag.current = null
    live.current = null
    element.classList.remove('is-lifted')
    element.style.translate = ''
    const place = state.places.find((each) => each.id === d.id)
    if (place) {
      const style = shownOf(place, own, state.unit)
      shown.current.set(d.id, style)
      element.style.left = px(style.left)
      element.style.top = px(style.top)
      element.style.width = px(style.width)
      element.style.minHeight = style.minHeight ? px(style.minHeight) : ''
      glide(d.id, element, d.left + d.drawn.x - style.left, d.top + d.drawn.y - style.top, vx, vy, SETTLE_RATE, now)
      resize(d.id, element, { width: width.value, minHeight: height.value, vWidth: width.velocity, vMinHeight: height.velocity }, style, own, now)
    }
    // above the others until it has landed and its scale has come back (the stylesheet's .38 s)
    const landing = glides.current.get(d.id)?.animation
    const done = () => { if (!element.classList.contains('is-lifted')) { element.style.zIndex = ''; element.style.transformOrigin = '' } }
    const wait = Math.max(400, landing ? Number(landing.effect?.getComputedTiming().endTime ?? 0) : 0)
    window.setTimeout(done, wait)
    // the page keeps the part of the Overview that is in the window, as when a block gets shorter
    const box = container.current
    const kept = box ? Math.max(0, Math.min(box.offsetHeight, window.innerHeight - box.getBoundingClientRect().top)) : 0
    if (box) box.style.height = px(Math.max(packedHeight(state.places), kept))
    // React gets the layout once (the page is drawn as it says already), after the frame that starts the landing: drawing the whole
    // Overview again takes a while on a busy computer, and the landing must not wait for it. A press before that hands it over first.
    const moved = !sameFree(state.layout, layoutRef.current)
    const grown = Object.keys(state.heights).some((id) => Math.abs((state.heights[id] ?? 0) - (heightsRef.current[id] ?? 0)) > 0.5)
    if (moved) {
      touched.current = true
      // kept at once: the page may be left before React has it
      saveFreeLayout(sameFree(state.layout, baseRef.current) ? null : state.layout)
    }
    layoutRef.current = state.layout
    placesRef.current = state.places
    heightsRef.current = state.heights
    floorRef.current = kept
    handOver.current = () => {
      if (moved) setLayout(state.layout)
      if (grown) setHeights(state.heights)
      setFloor(kept)
    }
    requestAnimationFrame(() => window.setTimeout(handOverNow, 0))
  }, [glide, handOverNow, relayout, resize, retarget])

  const apply = useCallback((next: FreeLayout) => {
    // the last drop first, so that this layout comes after it
    handOverNow()
    if (next === layoutRef.current) return
    pending.current = true
    touched.current = true
    layoutRef.current = next
    setLayout(next)
  }, [handOverNow])

  /** Up and down past the next block of its columns; left and right a card along its row, a block to the other column. */
  const nudge = useCallback((id: string, key: string) => {
    const now = layoutRef.current
    const own = placesRef.current.find((place) => place.id === id)
    if (!own) return false
    // a pinned block stays (and the arrows do not scroll the page either)
    if (isPinned(now, id)) return key.startsWith('Arrow')
    const others = now.order.filter((other) => other !== id)
    if (key === 'ArrowLeft' || key === 'ArrowRight') {
      if (singleRef.current) return false
      const row = unitsOf(now).find((each) => each.ids.includes(id))!
      if (row.row && row.ids.length > 1) {
        const at = row.ids.indexOf(id) + (key === 'ArrowLeft' ? -1 : 1)
        if (at < 0 || at >= row.ids.length) return true
        const mates = row.ids.filter((other) => other !== id)
        const index = at === 0 ? others.indexOf(mates[0]!) : others.indexOf(mates[at - 1]!) + 1
        apply(moveFree(now, id, index, now.x[id] ?? 0, groupOf(now, id)))
        return true
      }
      const x = key === 'ArrowLeft' ? 0 : WIDE
      apply(moveFree(now, id, boundary(others, now.order.indexOf(id), now.group), x))
      return true
    }
    if (key !== 'ArrowUp' && key !== 'ArrowDown') return false
    // the blocks of its columns from the top (laid in order where they stand as high)
    const rank = (place: FreePlace) => [place.y, now.order.indexOf(place.id)] as const
    const earlier = (a: FreePlace, b: FreePlace) => rank(a)[0] < rank(b)[0] - 0.5 || (Math.abs(rank(a)[0] - rank(b)[0]) <= 0.5 && rank(a)[1] < rank(b)[1])
    const mates = new Set(unitsOf(now).find((each) => each.ids.includes(id))!.ids)
    const near = placesRef.current.filter((place) => !mates.has(place.id) && (singleRef.current || (place.x < own.x + own.w && own.x < place.x + place.w)))
    const passed = key === 'ArrowUp'
      ? near.filter((place) => earlier(place, own)).sort((a, b) => (earlier(a, b) ? 1 : -1))[0]
      : near.filter((place) => earlier(own, place)).sort((a, b) => (earlier(a, b) ? -1 : 1))[0]
    if (!passed) return true
    const target = unitsOf({ order: others, group: now.group }).find((each) => each.ids.includes(passed.id))!
    const index = key === 'ArrowUp' ? others.indexOf(target.ids[0]!) : others.indexOf(target.ids[target.ids.length - 1]!) + 1
    apply(moveFree(now, id, index, now.x[id] ?? 0))
    return true
  }, [apply])

  const handlers = useCallback((id: string) => ({
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.button !== 0 || drag.current) return
      // the last drop goes to React first: drawn while this block is carried, it would put the others back where that one left them
      handOverNow()
      const element = elements.current.get(id)
      const style = shown.current.get(id)
      const box = container.current
      // a pinned block is not picked up (owner, 27.11.2026: «этот блок не двигается»)
      if (!element || !style || !box || isPinned(layoutRef.current, id)) return
      // where it is drawn now (mid-glide too) against the pointer: the spot of it that was pressed
      const now = timelineNow()
      const drawn = glideAt(id, now)
      const size = sizeAt(id, now, heightsRef.current)
      const grid = box.getBoundingClientRect()
      const grabX = event.clientX - (grid.left + style.left + drawn.x)
      const grabY = event.clientY - (grid.top + style.top + drawn.y)
      const handle = event.currentTarget
      try { handle.setPointerCapture(event.pointerId) } catch { /* a pointer the page does not know: the window's listeners still follow it */ }
      event.preventDefault()
      const pointerId = event.pointerId
      // On the window, not on the block (owner, 07.11.2026: «он зависает»). A move only notes where the pointer is and draws the block
      // there; where it goes in the layout is the frames' to work out.
      const onMove = (moved: globalThis.PointerEvent) => {
        const d = drag.current
        if (moved.pointerId !== pointerId || d?.handle !== handle) return
        d.clientX = moved.clientX
        d.clientY = moved.clientY
        d.dirty = true
        d.trail.push([moved.timeStamp, moved.clientX, moved.clientY])
        if (d.trail.length > 12) d.trail.shift()
        if (!d.started && Math.hypot(moved.clientX - d.startX, moved.clientY - d.startY) >= DRAG_THRESHOLD) lift(d)
        draw(d)
      }
      const onEnd = (ended: globalThis.PointerEvent) => { if (ended.pointerId === pointerId && drag.current?.handle === handle) finish(false) }
      // the page scrolled (the wheel, or by itself near an edge): the grid moved under the pointer
      const onScroll = () => {
        const d = drag.current
        if (d?.handle !== handle) return
        d.pageX = window.scrollX
        d.pageY = window.scrollY
        d.dirty = true
        draw(d)
      }
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onEnd)
      window.addEventListener('pointercancel', onEnd)
      window.addEventListener('scroll', onScroll, { passive: true })
      const still: Spring = { from: 0, velocity: 0 }
      drag.current = {
        handle,
        unlisten: () => {
          window.removeEventListener('pointermove', onMove)
          window.removeEventListener('pointerup', onEnd)
          window.removeEventListener('pointercancel', onEnd)
          window.removeEventListener('scroll', onScroll)
        },
        id, pointerId,
        startX: event.clientX, startY: event.clientY, clientX: event.clientX, clientY: event.clientY,
        grabX, grabY, shareX: size.width > 0 ? grabX / size.width : 0.5,
        started: false, origin: layoutRef.current, frame: 0,
        gridLeft: grid.left, gridTop: grid.top, scrollX: window.scrollX, scrollY: window.scrollY, pageX: window.scrollX, pageY: window.scrollY, edge: topInset(),
        left: style.left, top: style.top,
        width: { spring: still, to: style.width, start: now }, height: { spring: still, to: style.minHeight, start: now, stretched: style.minHeight > 0 },
        catchX: still, catchY: still, catchStart: now,
        drawn: { x: 0, y: 0, width: style.width, minHeight: style.minHeight, originX: grabX },
        retargetAt: now, dirty: false, trail: [[event.timeStamp, event.clientX, event.clientY]], motion: canAnimate(),
      }
    },
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      if (drag.current) return
      if (nudge(id, event.key)) event.preventDefault()
    },
  }), [draw, finish, glideAt, handOverNow, lift, nudge, sizeAt])

  const endEditing = useCallback(() => {
    setEditing(false)
    setFrozen(null)
  }, [])

  // Esc: a carried block goes back; otherwise the editing mode ends.
  useEffect(() => {
    if (!editing) return
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (drag.current) finish(true)
      else endEditing()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editing, endEditing, finish])

  // Leaving the editing mode (or the page) drops whatever is being carried.
  useEffect(() => () => finish(false), [editing, finish])

  // The cross: the block sinks away, then the ones of its row to its right move left into its place and those under it come up.
  const remove = useCallback((id: string) => {
    const gone = () => {
      const full = width ? packFree(layoutRef.current, (each) => heightsRef.current[each] ?? 0, GAP, false) : []
      apply(removeFree(layoutRef.current, id, full))
    }
    const element = elements.current.get(id)
    if (!element || !canAnimate()) { gone(); return }
    const leave = element.animate([{ opacity: 1, scale: '1' }, { opacity: 0, scale: '.94' }], LEAVE)
    leave.onfinish = gone
    leave.oncancel = gone
  }, [apply, width])

  // The lock (owner, 27.11.2026): the block stays where it stands while the others move; pressed again, it is free.
  const togglePin = useCallback((id: string) => {
    const now = layoutRef.current
    apply(isPinned(now, id) ? unpinFree(now, id) : pinFree(now, id, placesRef.current))
  }, [apply])

  // «Добавить блок»: a card back into a row of cards with room, a block where it stands highest without moving the others.
  const add = useCallback((id: string) => {
    apply(addFree(layoutRef.current, id, (each) => heightsRef.current[each] || seen.current[each] || 0, GAP, base))
  }, [apply, base])

  // «Сбросить»: back to the starting layout (the owner's default for everybody, or the built-in one), removed blocks back too and the
  // pins off; the old zones' order goes with it.
  const reset = useCallback(() => {
    saveOverviewLayout(baseZones, undefined, baseZones)
    apply(base)
  }, [apply, base, baseZones])

  /**
   * A block's place on the grid (left, top, width; a card as tall as its row's tallest). No jiggle in «Настроить блоки» any more (owner,
   * 20.11.2026: «Тряску нужно убрать… не надо, чтобы она тряслась»): the blocks stand still until one is carried.
   */
  const styleOf = useCallback((id: string): CSSProperties | undefined => {
    const place = places.find((each) => each.id === id)
    if (!place) return undefined
    const own = shownOf(place, heights[id] ?? 0, unit)
    const style: CSSProperties = { left: own.left, top: own.top, width: own.width }
    if (own.minHeight) style.minHeight = own.minHeight
    return style
  }, [heights, places, unit])

  // The room kept under the blocks (floor, set where a block's height changed) goes as the page is scrolled up past it.
  const packed = packedHeight(places)
  useEffect(() => {
    if (floor <= packed) return
    let frame = 0
    const onScroll = () => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        const element = container.current
        const inWindow = element ? window.innerHeight - element.getBoundingClientRect().top : 0
        if (inWindow < floor - 0.5) setFloor(inWindow > packed ? inWindow : 0)
      })
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(frame) }
  }, [floor, packed])

  /** The blocks in the page's order: kept while editing (a block added joins at the end), the layout's order otherwise. */
  const order = useMemo(() => (frozen
    ? [...frozen.filter((id) => layout.order.includes(id)), ...layout.order.filter((id) => !frozen.includes(id))]
    : layout.order), [frozen, layout.order])

  const toggleEditing = useCallback(() => {
    if (editing) { endEditing(); return }
    setFrozen(layoutRef.current.order)
    setEditing(true)
  }, [editing, endEditing])

  const pinnedOf = useCallback((id: string) => isPinned(layout, id), [layout])

  return useMemo(() => ({
    layout,
    order,
    places,
    height: Math.max(packed, floor),
    single,
    editing,
    isDefault: sameFree(layout, base),
    addable: addableBlocks(layout, hidden),
    add,
    toggleEditing,
    reset,
    remove,
    isPinned: pinnedOf,
    togglePin,
    register,
    container: setContainer,
    styleOf,
    handlers,
  }), [add, base, editing, floor, handlers, hidden, layout, order, packed, pinnedOf, places, register, remove, reset, setContainer, single, styleOf, toggleEditing, togglePin])
}

export type OverviewEditor = ReturnType<typeof useOverviewEditor>
