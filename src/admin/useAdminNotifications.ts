import { useEffect } from 'react'
import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { adminApi, type AdminPayment, type PaymentStatus } from './adminApi'
import { addNotice } from './adminNoticeLog'

const SNAPSHOT_KEY = 'raidos-owner-mobile-notifications-v1'
/** Every 20 s while the app is open (owner, 20.10.2026: «каждые 10–30 секунд»); iOS stops timers in the background. */
const POLL_MS = 20_000

/** Sent when a notification of a report is tapped in a browser (AdminMobilePage opens «Отчёты» on it). */
export const OPEN_REPORT_EVENT = 'raidos-admin-open-report'

interface Snapshot { users: number; openReports: number; latestReport: number; unreadChats: number; payments: Record<string, PaymentStatus> }

function readSnapshot(): Snapshot | null {
  try {
    const value = JSON.parse(localStorage.getItem(SNAPSHOT_KEY) ?? 'null') as Partial<Snapshot> | null
    if (!value || !Number.isFinite(value.users) || !Number.isFinite(value.openReports) || !value.payments || typeof value.payments !== 'object') return null
    return { users: Number(value.users), openReports: Number(value.openReports), latestReport: Number.isFinite(value.latestReport) ? Number(value.latestReport) : Number.POSITIVE_INFINITY, unreadChats: Number.isFinite(value.unreadChats) ? Number(value.unreadChats) : 0, payments: value.payments as Record<string, PaymentStatus> }
  } catch { return null }
}

function saveSnapshot(snapshot: Snapshot) {
  try { localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(snapshot)) } catch { /* private mode */ }
}

/** What a notification is about: the Windows app gives each its own sound (admin-app/win/banner.html). */
export type AdminNoticeKind = 'payment' | 'attempt' | 'chat' | 'report' | 'account' | 'info'

/** The Windows app's shell (admin-app/win/preload.cjs): its own macOS-style banners instead of Windows toasts. */
export interface AdminDesktopBridge {
  notify(notice: { title: string; body: string; kind: AdminNoticeKind; reportId?: number }): void
  onOpenReport(listener: (reportId: number) => void): () => void
}

declare global {
  interface Window { raidosAdminDesktop?: AdminDesktopBridge }
}

/**
 * `reportId`: tapping it opens that report in «Отчёты»; `accountId`: that player's chat. Each is kept in «Уведомления»
 * (src/admin/adminNoticeLog.ts) before it is shown.
 */
async function notify(title: string, body: string, kind: AdminNoticeKind, reportId?: number, accountId?: string) {
  addNotice({ title: title.replace(/^Raid OS · /, ''), body, kind, ...(reportId ? { reportId } : {}), ...(accountId ? { accountId } : {}) })
  const desktop = typeof window !== 'undefined' ? window.raidosAdminDesktop : undefined
  if (desktop) {
    desktop.notify({ title, body, kind, ...(reportId ? { reportId } : {}) })
    return
  }
  if (Capacitor.isNativePlatform()) {
    let permission = await LocalNotifications.checkPermissions()
    if (permission.display === 'prompt') permission = await LocalNotifications.requestPermissions()
    if (permission.display !== 'granted') return
    await LocalNotifications.schedule({ notifications: [{ id: Math.floor(Date.now() % 2_000_000_000), title, body, smallIcon: 'ic_stat_icon_config_sample', ...(reportId ? { extra: { reportId } } : {}) }] })
    return
  }
  if (!('Notification' in window)) return
  let permission = Notification.permission
  if (permission === 'default') permission = await Notification.requestPermission()
  if (permission !== 'granted') return
  const shown = new Notification(title, { body, tag: `raidos-admin-${title}` })
  if (reportId) shown.onclick = () => { window.focus(); window.dispatchEvent(new CustomEvent(OPEN_REPORT_EVENT, { detail: reportId })) }
}

/** The amount first (owner, 30.11.2026: «прошла оплата, у меня там добавилось 300 рублей… появляется уведомление»). */
const PLAN_NAMES: Record<string, string> = { '1m': '1 месяц', '3m': '3 месяца', '6m': '6 месяцев', '12m': '12 месяцев' }

function paymentNotice(payment: AdminPayment, previous?: PaymentStatus) {
  if (payment.status === 'succeeded' && previous !== 'succeeded') return { kind: 'payment' as const, title: 'Raid OS · Новая оплата', body: `+${payment.amount} ₽ · ${PLAN_NAMES[payment.plan] ?? payment.plan} · ${payment.email}` }
  if (previous === undefined && payment.status === 'pending') return { kind: 'attempt' as const, title: 'Raid OS · Попытка оплаты', body: `${payment.email} · ${payment.plan}` }
  return null
}

/** Foreground polling. Native notifications arrive while the app is running or returns to the foreground. */
export function useAdminNotifications(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    let active = true
    let busy = false

    const check = async () => {
      if (!active || busy) return
      busy = true
      try {
        const [overview, paymentList, reports, chats] = await Promise.all([adminApi.overview(), adminApi.payments('all', { status: 'all' }, 40), adminApi.bugReports('open', 1), adminApi.supportThreads(1)])
        if (!active) return
        const previous = readSnapshot()
        const newest = reports.reports[0]
        const next: Snapshot = { users: overview.users.total, openReports: reports.counts.open, latestReport: newest?.id ?? 0, unreadChats: chats.unread, payments: Object.fromEntries(paymentList.payments.map((payment) => [payment.id, payment.status])) }
        saveSnapshot(next)
        if (!previous) return
        const newUsers = Math.max(0, next.users - previous.users)
        if (newUsers) await notify('Raid OS · Новый аккаунт', newUsers === 1 ? 'Зарегистрировался новый пользователь' : `Новых пользователей: ${newUsers}`, 'account')
        // A new number, not a higher count: the count falls and rises with the owner's own buttons. A snapshot from before
        // the number knows nothing about it, so nothing is announced on its account.
        if (newest && next.latestReport > previous.latestReport) await notify(`Raid OS · ${newest.kind === 'idea' ? 'Новое предложение' : 'Новый отчёт'} №${newest.id}`, newest.topic, 'report', newest.id)
        const newChats = Math.max(0, next.unreadChats - previous.unreadChats)
        // The chat that has just been written to: its notification in «Уведомления» opens it.
        const written = chats.threads?.[0]?.unread ? chats.threads[0] : undefined
        if (newChats) await notify('Raid OS · Новое сообщение', newChats === 1 ? 'Пользователь написал в чат' : `Новых непрочитанных чатов: ${newChats}`, 'chat', undefined, newChats === 1 ? written?.accountId : undefined)
        for (const payment of [...paymentList.payments].reverse()) {
          const notice = paymentNotice(payment, previous.payments[payment.id])
          if (notice) await notify(notice.title, notice.body, notice.kind)
        }
      } catch { /* offline or a revoked owner session: try again after resume/poll */ }
      finally { busy = false }
    }

    // A click on a report's banner in the Windows app opens that report, as a notification's click does elsewhere.
    const stopOpening = window.raidosAdminDesktop?.onOpenReport((reportId) => window.dispatchEvent(new CustomEvent(OPEN_REPORT_EVENT, { detail: reportId })))

    void check()
    const timer = window.setInterval(() => void check(), POLL_MS)
    const visible = () => { if (document.visibilityState === 'visible') void check() }
    document.addEventListener('visibilitychange', visible)
    return () => { active = false; stopOpening?.(); window.clearInterval(timer); document.removeEventListener('visibilitychange', visible) }
  }, [enabled])
}
