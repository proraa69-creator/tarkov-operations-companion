import { useSyncExternalStore } from 'react'

/**
 * «Настройки карты» → «Документы боевого пропуска» → «Спрашивать после рейда» (owner, 27.11.2026: «по окончанию рейда вылезает окно
 * и предлагает добавить документы, сколько их. Сколько вынес за рейд, столько и добавляешь. И можно включить, чтобы эта функция
 * появлялась и чтобы она не появлялась в настройках карты»): on this device, as the other switches there.
 *
 * Off until it is turned on (owner, 28.11.2026: «сделай уведомление о добавлении документов боевого пропуска по умолчанию
 * выключено»): the window asks nobody who has not asked for it. The stored value is now 'on' / 'off', so a player who switched
 * it off before keeps it off, and one who never touched it gets the new default.
 */
const KEY = 'raidos-documents-after-raid'
const EVENT = 'raidos-documents-after-raid-changed'
/** The end of the raid the window asked about last: a reload, or the app's second window, does not ask again. */
const ASKED_KEY = 'raidos-documents-after-raid-asked'
/** A raid over longer ago than this (the app was opened later) is not asked about. */
export const ASK_WITHIN_MS = 30 * 60_000

/**
 * Owner, 30.11.2026: «у всех отключи, если обновление даже тоже обновлено, у всех отключи появление окна… после отключи, люди
 * сами смогут дать». Once on every device, whatever was chosen before: the window goes off; turned on after that, it stays on.
 */
const RESET_KEY = 'raidos-documents-after-raid-reset'
const RESET_MARK = '2026-11-30'

export function resetDocumentsAfterRaidOnce() {
  try {
    if (localStorage.getItem(RESET_KEY) === RESET_MARK) return
    localStorage.setItem(KEY, 'off')
    localStorage.setItem(RESET_KEY, RESET_MARK)
  } catch { /* storage unavailable: off anyway */ }
}
resetDocumentsAfterRaidOnce()

export function readDocumentsAfterRaid() {
  try { return localStorage.getItem(KEY) === 'on' } catch { return false }
}

export function setDocumentsAfterRaid(on: boolean) {
  try {
    if (on) localStorage.setItem(KEY, 'on')
    else localStorage.setItem(KEY, 'off')
  } catch { /* storage unavailable */ }
  window.dispatchEvent(new Event(EVENT))
}

function subscribe(listener: () => void) {
  const onStorage = (event: StorageEvent) => { if (event.key === null || event.key === KEY) listener() }
  window.addEventListener(EVENT, listener)
  window.addEventListener('storage', onStorage)
  return () => { window.removeEventListener(EVENT, listener); window.removeEventListener('storage', onStorage) }
}

export function useDocumentsAfterRaid() {
  return useSyncExternalStore(subscribe, readDocumentsAfterRaid, () => false)
}

/** Whether to ask about the raid that ended at `ended`: once per raid, and only soon after it. */
export function takeRaidToAsk(ended: number, now = Date.now()) {
  if (!Number.isFinite(ended) || now - ended > ASK_WITHIN_MS) return false
  try {
    if (Number(localStorage.getItem(ASKED_KEY) ?? 0) >= ended) return false
    localStorage.setItem(ASKED_KEY, String(ended))
  } catch { /* storage unavailable: asked this once */ }
  return true
}
