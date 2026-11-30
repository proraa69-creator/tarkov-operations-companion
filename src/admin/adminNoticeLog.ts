import { useSyncExternalStore } from 'react'
import type { AdminNoticeKind } from './useAdminNotifications'

/**
 * «Уведомления» (owner, 01.12.2026: «добавь в админ приложении уведомления что бы сохранялись, кнопка уведомления под чатом
 * там все уведомления которые приходят, если есть новые показывает количество красным кружком с цифрой»): every
 * notification the app shows is kept on this device, newest first; the ones since «Уведомления» was last opened are new.
 */
export interface SavedNotice {
  id: string
  at: number
  kind: AdminNoticeKind
  title: string
  body: string
  /** A report's notification opens that report. */
  reportId?: number
  /** A chat's notification opens that player's chat. */
  accountId?: string
}

export interface NoticeLog { items: SavedNotice[]; seenAt: number }

const LOG_KEY = 'raidos-admin-notice-log-v1'
const CHANGED = 'raidos-admin-notice-log'
/** The oldest go first past this many. */
export const NOTICE_LOG_LIMIT = 300
const KINDS = new Set<AdminNoticeKind>(['payment', 'attempt', 'chat', 'report', 'account', 'info'])
const EMPTY: NoticeLog = { items: [], seenAt: 0 }

function parse(raw: string | null): NoticeLog {
  try {
    const value = JSON.parse(raw ?? 'null') as Partial<NoticeLog> | null
    if (!value || !Array.isArray(value.items)) return EMPTY
    const items = value.items.filter((item): item is SavedNotice => !!item && typeof item.id === 'string' && Number.isFinite(item.at)
      && KINDS.has(item.kind) && typeof item.title === 'string' && typeof item.body === 'string')
    return { items, seenAt: Number.isFinite(value.seenAt) ? Number(value.seenAt) : 0 }
  } catch { return EMPTY }
}

// One parsed copy per stored text: useSyncExternalStore needs the same object while nothing changed.
let cached: { raw: string | null; log: NoticeLog } | null = null
export function readNoticeLog(): NoticeLog {
  let raw: string | null = null
  try { raw = localStorage.getItem(LOG_KEY) } catch { /* private mode */ }
  if (!cached || cached.raw !== raw) cached = { raw, log: parse(raw) }
  return cached.log
}

function write(log: NoticeLog) {
  try { localStorage.setItem(LOG_KEY, JSON.stringify(log)) } catch { /* private mode or full */ }
  window.dispatchEvent(new Event(CHANGED))
}

export function addNotice(notice: Omit<SavedNotice, 'id' | 'at'> & { at?: number }) {
  const log = readNoticeLog()
  const at = notice.at ?? Date.now()
  const item: SavedNotice = { ...notice, at, id: `${at.toString(36)}-${Math.random().toString(36).slice(2, 8)}` }
  write({ ...log, items: [item, ...log.items].slice(0, NOTICE_LOG_LIMIT) })
}

/** «Уведомления» opened: nothing is new any more. */
export function markNoticesSeen(at = Date.now()) {
  const log = readNoticeLog()
  if (!log.items.some((item) => item.at > log.seenAt)) return
  write({ ...log, seenAt: Math.max(at, log.items[0]?.at ?? 0) })
}

export function clearNotices() {
  write({ items: [], seenAt: Date.now() })
}

export const unseenCount = (log: NoticeLog) => log.items.filter((item) => item.at > log.seenAt).length

function subscribe(listener: () => void) {
  const onStorage = (event: StorageEvent) => { if (event.key === null || event.key === LOG_KEY) listener() }
  window.addEventListener(CHANGED, listener)
  window.addEventListener('storage', onStorage)
  return () => { window.removeEventListener(CHANGED, listener); window.removeEventListener('storage', onStorage) }
}

export function useNoticeLog(): NoticeLog {
  return useSyncExternalStore(subscribe, readNoticeLog, () => EMPTY)
}
