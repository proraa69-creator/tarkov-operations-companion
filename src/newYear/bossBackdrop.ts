import { useSyncExternalStore } from 'react'
import { setRaidSmokeEnabled, useRaidSmokeEnabled } from '../app/raidSmokeSetting'
import { isMobileLayout, useMobileLayout } from '../platform'
import { isNewYearSeason, useNewYearSeason } from './newYear'

/**
 * Behind the bosses on the Overview raid card (owner, 27.11.2026: «Кнопка елка и дым. Убери и сделай просто в настройках кнопку
 * елки. Она появляется и все, и исчезает. А дым уже в настройках у нас будет настраиваться отдельно»): in the New Year season on
 * the PC, Settings → «Ёлка» and «Дым за боссами», never both. Switching one on switches the other off; switching one off brings
 * nothing back («Если выключаешь дым за боссами, елка не появляется, просто дым исчезает… Если включен дым за боссами и
 * нажимаешь «Включить елку», дым исчезает, появляется елка»). The tree stands there unless the player chose otherwise; one tree
 * only, Tarkov's. Out of the season, and on the phone (no tree there), «Дым за боссами» is the setting it always was.
 */
export type BossBackdrop = 'tree' | 'smoke' | 'none'

const KEY = 'raidos-new-year-scene-v1'

function read(): BossBackdrop {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { backdrop?: unknown } | null
    if (saved && (saved.backdrop === 'tree' || saved.backdrop === 'smoke' || saved.backdrop === 'none')) return saved.backdrop
  } catch { /* a damaged value: the tree */ }
  return 'tree'
}

let backdrop: BossBackdrop = read()
const listeners = new Set<() => void>()

export function bossBackdrop() { return backdrop }

function setBossBackdrop(next: BossBackdrop) {
  backdrop = next
  try { localStorage.setItem(KEY, JSON.stringify({ backdrop })) } catch { /* kept for this run */ }
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** The tree can stand behind the bosses: the New Year season, on the PC. */
const treeOffered = () => isNewYearSeason() && !isMobileLayout()

export function useTreeOffered() {
  const season = useNewYearSeason()
  const mobile = useMobileLayout()
  return season && !mobile
}

/** Settings «Ёлка», and the tree between the bosses. */
export function useBossTree() {
  const offered = useTreeOffered()
  const chosen = useSyncExternalStore(subscribe, bossBackdrop, bossBackdrop)
  return offered && chosen === 'tree'
}

/** Settings «Дым за боссами», and the smoke itself: in the season on the PC the choice above, else its own setting. */
export function useBossSmoke() {
  const offered = useTreeOffered()
  const chosen = useSyncExternalStore(subscribe, bossBackdrop, bossBackdrop)
  const smoke = useRaidSmokeEnabled()
  return offered ? chosen === 'smoke' : smoke
}

/** «Ёлка» switched: on, the smoke goes; off, nothing comes in its place. */
export function setBossTree(on: boolean) {
  setBossBackdrop(on ? 'tree' : 'none')
}

/**
 * «Дым за боссами» switched. Its own setting keeps the choice for after the season; in the season on the PC the tree goes when
 * the smoke comes, and nothing comes when the smoke goes.
 */
export function setBossSmoke(on: boolean) {
  setRaidSmokeEnabled(on)
  if (treeOffered()) setBossBackdrop(on ? 'smoke' : 'none')
}

/** Tests: read the choice again from storage. */
export function reloadBossBackdrop() {
  backdrop = read()
  for (const listener of listeners) listener()
}
