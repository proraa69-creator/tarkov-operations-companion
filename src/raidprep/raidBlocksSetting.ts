import { useSyncExternalStore } from 'react'

/**
 * The switches of «Требования рейда»'s own settings (owner, 30.11.2026: «все эти блоки в требованиях рейда можно включить и
 * выключить прям где окно требования рейда добавь кнопку настроек квадратную маленькую»): «Взять медицину», «Взять патроны»,
 * «Взять гранаты», each on until turned off; and the medical kit chosen in its window. On this device.
 */
export type RaidBlock = 'meds' | 'ammo' | 'grenades'

const KEY = 'raidos-raid-blocks-v1'
const KIT_KEY = 'raidos-raid-med-kit-v1'
const EVENT = 'raidos-raid-blocks-changed'

function readOff(): ReadonlySet<RaidBlock> {
  try {
    const raw = localStorage.getItem(KEY)
    const list = raw ? JSON.parse(raw) as unknown : []
    return new Set(Array.isArray(list) ? list.filter((entry): entry is RaidBlock => entry === 'meds' || entry === 'ammo' || entry === 'grenades') : [])
  } catch { return new Set() }
}

let cachedRaw: string | null | undefined
let cached: ReadonlySet<RaidBlock> = new Set()
function snapshot() {
  let raw: string | null = null
  try { raw = localStorage.getItem(KEY) } catch { /* storage blocked */ }
  if (raw !== cachedRaw) { cachedRaw = raw; cached = readOff() }
  return cached
}

export function setRaidBlockShown(block: RaidBlock, shown: boolean) {
  const off = new Set(snapshot())
  if (shown) off.delete(block); else off.add(block)
  try { localStorage.setItem(KEY, JSON.stringify([...off])) } catch { /* storage unavailable */ }
  window.dispatchEvent(new Event(EVENT))
}

export function readMedKit() {
  try { return localStorage.getItem(KIT_KEY) } catch { return null }
}

export function setMedKit(id: string) {
  try { localStorage.setItem(KIT_KEY, id) } catch { /* storage unavailable */ }
  window.dispatchEvent(new Event(EVENT))
}

function subscribe(listener: () => void) {
  const onStorage = (event: StorageEvent) => { if (event.key === null || event.key === KEY || event.key === KIT_KEY) listener() }
  window.addEventListener(EVENT, listener)
  window.addEventListener('storage', onStorage)
  return () => { window.removeEventListener(EVENT, listener); window.removeEventListener('storage', onStorage) }
}

/** The blocks turned off. */
export const useRaidBlocksOff = () => useSyncExternalStore(subscribe, snapshot, () => cached)
export const useMedKitId = () => useSyncExternalStore(subscribe, readMedKit, () => null)
