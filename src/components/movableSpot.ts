import { useCallback, useLayoutEffect, useRef, useSyncExternalStore, type PointerEvent as ReactPointerEvent } from 'react'

/**
 * Report 258 (owner, 30.11.2026): «зажатием мыши перенести информацию о предмете… при нажатии последующем информация о
 * предмете она появляется в том месте, куда я перенес. И при закрытии приложения… местоположение должно сохраняться»; the same
 * for «Выходы», kept in sight. A place a window was carried to, kept on this device until it is carried again.
 */
export interface Spot { x: number; y: number }

const valid = (value: unknown): value is Spot =>
  Boolean(value) && typeof (value as Spot).x === 'number' && typeof (value as Spot).y === 'number' &&
  Number.isFinite((value as Spot).x) && Number.isFinite((value as Spot).y)

/** A place kept under `key` in this device's storage; `use()` follows it in every window part that shows it. */
export function storedSpot(key: string) {
  const event = `${key}-changed`
  let cachedRaw: string | null | undefined
  let cached: Spot | null = null
  const read = (): Spot | null => {
    let raw: string | null = null
    try { raw = localStorage.getItem(key) } catch { /* storage unavailable */ }
    if (raw === cachedRaw) return cached
    cachedRaw = raw
    try { const parsed: unknown = raw ? JSON.parse(raw) : null; cached = valid(parsed) ? { x: parsed.x, y: parsed.y } : null } catch { cached = null }
    return cached
  }
  const set = (spot: Spot | null) => {
    try { if (spot) localStorage.setItem(key, JSON.stringify({ x: Math.round(spot.x), y: Math.round(spot.y) })); else localStorage.removeItem(key) } catch { /* storage unavailable */ }
    window.dispatchEvent(new Event(event))
  }
  const subscribe = (listener: () => void) => {
    const onStorage = (change: StorageEvent) => { if (change.key === null || change.key === key) listener() }
    window.addEventListener(event, listener)
    window.addEventListener('storage', onStorage)
    return () => { window.removeEventListener(event, listener); window.removeEventListener('storage', onStorage) }
  }
  return { read, set, use: () => useSyncExternalStore(subscribe, read, () => null) }
}

/** `spot` moved so a `width`×`height` box stays whole inside `area` (a box bigger than the area keeps its top left in). */
export function clampSpot(spot: Spot, width: number, height: number, area: { width: number; height: number }): Spot {
  const x = Math.min(Math.max(0, spot.x), Math.max(0, area.width - width))
  const y = Math.min(Math.max(0, spot.y), Math.max(0, area.height - height))
  return { x, y }
}

/** Moves smaller than this are a click, not a carry. */
export const DRAG_THRESHOLD = 5

/** The PC only: on the phone a press on the card scrolls the page, as before. */
const draggable = () => document.documentElement.getAttribute('data-layout') !== 'mobile'

/**
 * Press and carry with the left mouse button. `origin()` is the box's place when the press began (in the same space as the
 * spots), `onMove` follows the pointer, `onDrop` gets the last place. A carry swallows the click that ends it, so a button
 * used as the handle («Выходы») does not also open or close. Presses on `[data-no-drag]` (a close button) stay clicks.
 */
export function useCarry({ origin, onMove, onDrop }: { origin: () => Spot | null; onMove: (spot: Spot) => void; onDrop: (spot: Spot) => void }) {
  const latest = useRef({ origin, onMove, onDrop })
  useLayoutEffect(() => { latest.current = { origin, onMove, onDrop } })
  return useCallback((event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0 || event.pointerType === 'touch' || !draggable()) return
    const target = event.target as HTMLElement | null
    if (target?.closest?.('[data-no-drag]')) return
    // a press on a list's scroll bar scrolls it
    if (target && target.scrollHeight > target.clientHeight && event.nativeEvent.offsetX >= target.clientWidth) return
    const start = latest.current.origin()
    if (!start) return
    const fromX = event.clientX
    const fromY = event.clientY
    let carrying = false
    let last = start
    const move = (moved: PointerEvent) => {
      const dx = moved.clientX - fromX
      const dy = moved.clientY - fromY
      if (!carrying && Math.hypot(dx, dy) < DRAG_THRESHOLD) return
      if (!carrying) { carrying = true; document.documentElement.classList.add('is-carrying-window') }
      moved.preventDefault()
      last = { x: start.x + dx, y: start.y + dy }
      latest.current.onMove(last)
    }
    const stop = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
      if (!carrying) return
      document.documentElement.classList.remove('is-carrying-window')
      latest.current.onDrop(last)
      const swallow = (click: MouseEvent) => { click.stopPropagation(); click.preventDefault() }
      window.addEventListener('click', swallow, { capture: true, once: true })
      window.setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
  }, [])
}
