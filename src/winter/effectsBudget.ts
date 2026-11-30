/**
 * How much the winter effects may draw (owner, 26.11.2026: «нам очень сильно нужна оптимизация вот этих зимних схем, потому что
 * с ними начинает чуть-чуть тупить приложение. Максимально попытайся оптимизировать»). One place for:
 * - a pause while the page scrolls: the scroll gets the frames, the snow and the lights go on from where they were;
 * - a pause of what is drawn behind the page while a map covers it (the lights and the far snow would not be seen);
 * - a quality level that steps down when the page's frames come late (a slow PC, a heavy page) and back up when they come on
 *   time again: fewer flakes, the lights at a lower resolution and fewer frames a second.
 */

/** 0: everything; 1: lighter; 2: the lightest. */
export type EffectsLevel = 0 | 1 | 2

const SCROLL_PAUSE_MS = 160
/** Frames slower than this on average (ms between two animation frames) step the effects down… */
const SLOW_FRAME_MS = 24
/** …and faster than this step them back up. */
const FAST_FRAME_MS = 18.5
const STEP_DOWN_AFTER_MS = 2500
const STEP_UP_AFTER_MS = 12_000

let lastScroll = -Infinity
let covered = false
let coveredAt = -Infinity
let level: EffectsLevel = 0
let average = 1000 / 60
let slowSince = 0
let fastSince = 0
let listening = false

function listen() {
  if (listening || typeof window === 'undefined') return
  listening = true
  const onScroll = () => { lastScroll = performance.now() }
  window.addEventListener('scroll', onScroll, { capture: true, passive: true })
  window.addEventListener('wheel', onScroll, { passive: true })
}

/** The page is being scrolled (or was a moment ago). */
export function scrolling(now = performance.now()) {
  listen()
  return now - lastScroll < SCROLL_PAUSE_MS
}

/** A map fills most of the window: what is drawn behind the page is hidden. Looked at once a second at most. */
export function backCovered(now = performance.now()) {
  if (now - coveredAt < 1000) return covered
  coveredAt = now
  const map = document.querySelector<HTMLElement>('.leaflet-container')
  if (!map) { covered = false; return covered }
  const box = map.getBoundingClientRect()
  covered = box.width * box.height > window.innerWidth * window.innerHeight * 0.45
  return covered
}

/** The glass style: every frame of what lies behind the panes makes them blur it again, so the back draws less often. */
export function glassStyle() {
  return document.documentElement.getAttribute('data-style') === 'glass'
}

/**
 * Each effect's animation frame tells the time since the one before it (ms): the page's own pace. A long gap is a pause (the
 * window was put aside), not a slow frame.
 */
export function noteFrame(gap: number, now = performance.now()) {
  if (!(gap > 0) || gap > 250) return
  average += (gap - average) * 0.08
  if (average > SLOW_FRAME_MS) {
    fastSince = 0
    if (!slowSince) slowSince = now
    else if (now - slowSince > STEP_DOWN_AFTER_MS && level < 2) { level = (level + 1) as EffectsLevel; slowSince = now }
  } else if (average < FAST_FRAME_MS) {
    slowSince = 0
    if (!fastSince) fastSince = now
    else if (now - fastSince > STEP_UP_AFTER_MS && level > 0) { level = (level - 1) as EffectsLevel; fastSince = now }
  } else {
    slowSince = 0
    fastSince = 0
  }
}

export function effectsLevel(): EffectsLevel {
  return level
}

/** For the tests. */
export function resetEffectsBudget() {
  lastScroll = -Infinity
  covered = false
  coveredAt = -Infinity
  level = 0
  average = 1000 / 60
  slowSince = 0
  fastSince = 0
}
