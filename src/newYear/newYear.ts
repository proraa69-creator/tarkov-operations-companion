import { useSyncExternalStore } from 'react'
import { wrapMode, type GarlandState } from './lights'

// the lights as numbers live in lights.ts (the drawing threads take them without React); here for the rest of the app
export { BULB_COLORS, bulbLevel, bulbSeed, GARLAND_MODES, type GarlandState } from './lights'

/**
 * «Новогодняя версия» (owner, 26.11.2026): a garland over «Следующий рейд начинается здесь» with a remote hanging on its
 * wire, the menu's chosen button in a garland, lights under glass on the hovered buttons, a fir tree between the bosses.
 * Out with the 1 December update (owner, 27.11.2026: «1 декабря мы добавляем просто елку, гирлянду, всю вот эту тему»): on from
 * 1 December to 14 January by the player's own calendar (isNewYearSeason). The owner's test build (VITE_NEW_YEAR=1) has it at
 * once, and shows the windows the server will send while the server it talks to has no gifts yet.
 */
export const NEW_YEAR_PREVIEW = import.meta.env.VITE_NEW_YEAR === '1'

/** 1 December to 14 January by the player's calendar (the server closes the gifts on 15 January); always in the test build. */
export function isNewYearSeason(now = Date.now(), preview = NEW_YEAR_PREVIEW) {
  if (preview) return true
  const day = new Date(now)
  return day.getMonth() === 11 || (day.getMonth() === 0 && day.getDate() < 15)
}

/** Told once a minute while somebody listens: what comes at midnight (the season) comes without a restart. */
const clockListeners = new Set<() => void>()
let clockTimer: ReturnType<typeof setInterval> | undefined
function subscribeClock(listener: () => void) {
  clockListeners.add(listener)
  clockTimer ??= setInterval(() => { for (const one of clockListeners) one() }, 60_000)
  return () => {
    clockListeners.delete(listener)
    if (!clockListeners.size && clockTimer) { clearInterval(clockTimer); clockTimer = undefined }
  }
}
const seasonNow = () => isNewYearSeason()

/** The New Year season now, again at midnight. */
export function useNewYearSeason() {
  return useSyncExternalStore(subscribeClock, seasonNow, seasonNow)
}

const GARLAND_KEY = 'raidos-new-year-garland-v1'

function readGarland(): GarlandState {
  try {
    const saved = JSON.parse(localStorage.getItem(GARLAND_KEY) ?? 'null') as Partial<GarlandState> | null
    if (saved && typeof saved.on === 'boolean' && Number.isInteger(saved.mode)) return { on: saved.on, mode: wrapMode(saved.mode!) }
  } catch { /* a damaged value: the garland starts on, in the first mode */ }
  return { on: true, mode: 0 }
}

let garland: GarlandState = readGarland()
const garlandListeners = new Set<() => void>()

export function garlandState() { return garland }

export function setGarland(next: Partial<GarlandState>) {
  garland = { ...garland, ...next, mode: wrapMode(next.mode ?? garland.mode) }
  try { localStorage.setItem(GARLAND_KEY, JSON.stringify(garland)) } catch { /* kept for this run */ }
  for (const listener of garlandListeners) listener()
}

/** The remote's upper button. */
export const toggleGarland = () => setGarland({ on: !garland.on })
/** The remote's lower button: the next mode, and the garland on if it was off. */
export const nextGarlandMode = () => setGarland({ on: true, mode: garland.mode + 1 })

function subscribeGarland(listener: () => void) {
  garlandListeners.add(listener)
  return () => { garlandListeners.delete(listener) }
}
/** Told when the remote switches the garland or its mode (GarlandOverlay draws once and goes on only while lit). */
export const onGarlandChange = subscribeGarland

export function useGarland() {
  return useSyncExternalStore(subscribeGarland, garlandState, garlandState)
}

/**
 * Whether the garland is in the window at all («Гирлянда» in the scheme menu, owner 01.12.2026: «если выключить то она
 * исчезает»), apart from its lights (the remote's buttons). On until the player turns it off; kept on this PC.
 */
const GARLAND_SHOWN_KEY = 'raidos-new-year-garland-shown-v1'
function readGarlandShown() {
  try { return localStorage.getItem(GARLAND_SHOWN_KEY) !== '0' } catch { return true }
}
let garlandShown = readGarlandShown()
const shownListeners = new Set<() => void>()
const garlandShownNow = () => garlandShown
function subscribeGarlandShown(listener: () => void) {
  shownListeners.add(listener)
  return () => { shownListeners.delete(listener) }
}
export function setGarlandShown(shown: boolean) {
  garlandShown = shown
  try { localStorage.setItem(GARLAND_SHOWN_KEY, shown ? '1' : '0') } catch { /* kept for this run */ }
  for (const listener of shownListeners) listener()
}
export const toggleGarlandShown = () => setGarlandShown(!garlandShown)
export function useGarlandShown() {
  return useSyncExternalStore(subscribeGarlandShown, garlandShownNow, garlandShownNow)
}

/**
 * The header garland's wire in window coordinates, every few pixels along it (the winter layer hangs icicles on it); [] while
 * there is none (another page, the phone). Listeners hear when it moves (scroll, resize, another page).
 */
let wirePoints: ReadonlyArray<{ x: number; y: number }> = []
const wireListeners = new Set<() => void>()
export function garlandWirePoints() { return wirePoints }
export function onGarlandWireChange(listener: () => void) {
  wireListeners.add(listener)
  return () => { wireListeners.delete(listener) }
}
/** GarlandOverlay, when the wire moved. */
export function setGarlandWirePoints(points: ReadonlyArray<{ x: number; y: number }>) {
  wirePoints = points
  for (const listener of wireListeners) listener()
}
