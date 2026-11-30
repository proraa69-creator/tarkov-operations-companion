import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  users: 10,
  reports: [] as Array<{ id: number; kind: string; topic: string }>,
  unread: 0,
  threads: [] as Array<{ accountId: string; unread: number }>,
  payments: [] as Array<{ id: string; status: string; amount: number; plan: string; email: string }>,
}))

vi.mock('./adminApi', () => ({
  adminApi: {
    overview: async () => ({ users: { total: state.users } }),
    payments: async () => ({ payments: state.payments }),
    bugReports: async () => ({ reports: state.reports, counts: { open: state.reports.length } }),
    supportThreads: async () => ({ unread: state.unread, threads: state.threads }),
  },
}))

const { OPEN_REPORT_EVENT, useAdminNotifications } = await import('./useAdminNotifications')

// Owner, 01.12.2026: «уведомления справа сверху, в стиле макбука и звуки как на маке». In the Windows app the page hands
// every notification to its shell (admin-app/win/preload.cjs), with what it is about, so the banner gets its sound.
describe('the Windows admin app\'s notifications', () => {
  const notify = vi.fn()
  let openReport: ((reportId: number) => void) | null = null

  beforeEach(() => {
    vi.useFakeTimers()
    localStorage.clear()
    Object.assign(state, { users: 10, reports: [], unread: 0, threads: [], payments: [] })
    window.raidosAdminDesktop = { notify, onOpenReport: (listener) => { openReport = listener; return () => { openReport = null } } }
  })
  afterEach(() => {
    vi.useRealTimers()
    delete window.raidosAdminDesktop
    notify.mockReset()
  })

  it('goes to the shell, each with its kind: a payment, a report, a chat, an account', async () => {
    renderHook(() => useAdminNotifications(true))
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(notify).not.toHaveBeenCalled()

    state.users = 11
    state.reports = [{ id: 42, kind: 'bug', topic: 'Карта не открывается' }]
    state.unread = 1
    state.payments = [{ id: 'p1', status: 'succeeded', amount: 300, plan: '1m', email: 'player@example.com' }]
    await act(async () => { await vi.advanceTimersByTimeAsync(20_000) })

    expect(notify.mock.calls.map(([notice]) => notice)).toEqual([
      { title: 'Raid OS · Новый аккаунт', body: 'Зарегистрировался новый пользователь', kind: 'account' },
      { title: 'Raid OS · Новый отчёт №42', body: 'Карта не открывается', kind: 'report', reportId: 42 },
      { title: 'Raid OS · Новое сообщение', body: 'Пользователь написал в чат', kind: 'chat' },
      { title: 'Raid OS · Новая оплата', body: '+300 ₽ · 1 месяц · player@example.com', kind: 'payment' },
    ])
  })

  // Owner, 01.12.2026: «уведомления что бы сохранялись»: each is kept in «Уведомления» with what opens it.
  it('keeps every notification, newest first, the report and the chat it opens', async () => {
    const { readNoticeLog, unseenCount } = await import('./adminNoticeLog')
    renderHook(() => useAdminNotifications(true))
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(readNoticeLog().items).toEqual([])

    state.reports = [{ id: 42, kind: 'bug', topic: 'Карта не открывается' }]
    state.unread = 1
    state.threads = [{ accountId: 'c'.repeat(24), unread: 1 }]
    await act(async () => { await vi.advanceTimersByTimeAsync(20_000) })

    const log = readNoticeLog()
    expect(log.items.map(({ title, kind, reportId, accountId }) => ({ title, kind, reportId, accountId }))).toEqual([
      { title: 'Новое сообщение', kind: 'chat', reportId: undefined, accountId: 'c'.repeat(24) },
      { title: 'Новый отчёт №42', kind: 'report', reportId: 42, accountId: undefined },
    ])
    expect(unseenCount(log)).toBe(2)
  })

  it('a click on a report\'s banner opens that report', async () => {
    const { unmount } = renderHook(() => useAdminNotifications(true))
    const opened = vi.fn()
    const listener = (event: Event) => opened((event as CustomEvent<number>).detail)
    window.addEventListener(OPEN_REPORT_EVENT, listener)
    openReport?.(42)
    expect(opened).toHaveBeenCalledWith(42)
    unmount()
    expect(openReport).toBeNull()
    window.removeEventListener(OPEN_REPORT_EVENT, listener)
  })
})
