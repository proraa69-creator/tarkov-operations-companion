import type { EftCasesPage, EftCaseStatus, EftDisputeChoice } from '../reports/EftCasesTable'
import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { serviceClient } from '../account/nicknameBinding'
import { isOwnerApp } from '../app/buildEdition'
import { useServerAccount } from '../sync/serverSync'
import type { QuestIssue, ReportCategory, ReportMode } from '../shared/reportCategories'
import type { ReportTableView, ReportWorkAction, ReportWorkStatus } from '../shared/reportWork'
import type { ReportFixAdjust } from '../shared/reportFix'
import { watchReportEvents } from '../reports/reportEvents'
import type { ReportPage, ReportRow } from '../reports/ReportsTable'
import { cleanSupportMessage, cleanSupportMessages, supportMessageBody, supportReactionPath, type SupportImageUpload, type SupportMessage, type SupportSendExtra } from '../support/supportChatClient'

/**
 * «Заявки» in the owner app (owner, 13.10.2026: «в админ приложении добавь снизу слева кнопку заявки и если они
 * появляются, то там на этой кнопке будет появлятся красный маленький кружок с количеством заявок, я их проверяю и от
 * туда могу изменить базу в ручную и выдать человеку бонус в днях подписки»): the players' reports, ideas and quest
 * corrections (server/src/routes/bugReports.ts), the players' support chats (server/src/routes/supportChat.ts), the live
 * count of open reports and unread chats, and the owner's actions.
 */
export interface OwnerQuestReport {
  questId: string
  issue: QuestIssue
  mode?: ReportMode
  mapId?: string
  markerId?: string
  objectiveId?: string
  stageIndex?: number
  point?: { x: number; z: number; floor?: string }
  pointNote?: string
  questNote?: string
}

export interface OwnerReport {
  id: number
  kind: 'bug' | 'idea'
  category?: ReportCategory
  quest?: OwnerQuestReport
  /** Open quest reports that agree with this one, itself included. */
  matches?: number
  group?: string
  email?: string
  topic: string
  appVersion: string
  platform: string
  status: 'open' | 'closed'
  createdAt: string
  files: number
  rewardDays: number
  /** When the owner last answered it from its card («Отвечено»). */
  answeredAt?: string
  /** Absent from a server before «Отчёты». */
  work?: { status: ReportWorkStatus; note?: string; commit?: string }
}
/** A line of the table: the report with its text, what Claude drew from it, the plan and the status. */
export interface OwnerReportRow extends Omit<OwnerReport, 'work' | 'rewardDays'>, ReportRow {
  rewardDays: number
  quest?: OwnerQuestReport
  category?: ReportCategory
  appVersion: string
  platform: string
  work: ReportRow['work']
}

export interface OwnerReportDetail extends Omit<OwnerReport, 'files'> { description: string; files: Array<{ idx: number; mime: string; size: number }> }

export const OWNER_REPORTS_KEY = ['owner-reports'] as const
export const OWNER_CHATS_KEY = ['owner-chats'] as const
/** Pause after a failed wait (no server, an older server without the route, not the owner's session). */
const RETRY_MS = 30_000

type Request = NonNullable<ReturnType<typeof serviceClient>>

/** Open reports and conversations with unseen messages (0 from a server before the support chat). */
export interface OwnerRequestCounts { open: number; unreadChats: number; eftCases: number }

/**
 * Long polling of GET /v1/accounts/me/admin/requests/events: `onCount` gets the counts on every answer (at once, then
 * whenever a report arrives or is closed or a player writes, or every ~25 s); `changed`: the server says something moved
 * since the previous answer. Runs until `signal` aborts.
 */
export function watchOwnerRequests(request: Request, onCount: (counts: OwnerRequestCounts, changed: boolean) => void, signal: AbortSignal, retryMs = RETRY_MS) {
  return watchReportEvents((path) => request('GET', path), ({ open, unreadChats, eftCases }, changed) => onCount({ open, unreadChats, eftCases }, changed), signal, retryMs)
}

/**
 * One wait for the whole owner app: the sidebar's «Админ панель» and its «Отчёты» / «Чат» read the same counts (owner,
 * 15.11.2026: «Красная цифра непрочитанных… должна гореть на кнопке «Админ панель»»). It runs while any of them is shown;
 * whatever moved, the table and the chats on screen read it again.
 */
const shared = { counts: null as OwnerRequestCounts | null, users: 0, stop: null as AbortController | null, listeners: new Set<() => void>() }
const notify = () => { for (const listener of shared.listeners) listener() }
const subscribeCounts = (listener: () => void) => { shared.listeners.add(listener); return () => { shared.listeners.delete(listener) } }

function shareOwnerWatch(request: Request, client: QueryClient) {
  shared.users += 1
  if (shared.users === 1) {
    const stop = new AbortController()
    shared.stop = stop
    void watchOwnerRequests(request, (counts, changed) => {
      if (stop.signal.aborted) return
      shared.counts = counts
      notify()
      if (!changed) return
      void client.invalidateQueries({ queryKey: OWNER_REPORTS_KEY })
      // A player wrote (or the owner read a conversation on another device): the list and the open one follow.
      void client.invalidateQueries({ queryKey: OWNER_CHATS_KEY })
    }, stop.signal)
  }
  return () => {
    shared.users -= 1
    if (shared.users > 0) return
    shared.stop?.abort()
    shared.stop = null
    shared.counts = null
    notify()
  }
}

/** Reports that wait for the owner and conversations with unseen messages (null until known, outside the owner app or signed out). */
export function useOwnerRequestCounts(): OwnerRequestCounts | null {
  const client = useQueryClient()
  const { status } = useServerAccount()
  const enabled = isOwnerApp() && Boolean(status?.signedIn)
  const counts = useSyncExternalStore(subscribeCounts, () => shared.counts, () => null)
  useEffect(() => {
    const request = enabled ? serviceClient() : undefined
    if (!request) return
    return shareOwnerWatch(request, client)
  }, [client, enabled])
  return enabled ? counts : null
}

/** The red number on «Админ панель»: reports that wait plus conversations with unseen messages. */
export function useOwnerRequestCount() {
  const counts = useOwnerRequestCounts()
  return counts ? counts.open + counts.unreadChats : null
}

/** «Отчёты»: the latest 200 of the table, the newest number first; the sidebar's wait reads it again on every change. */
export function useOwnerReportTable(view: ReportTableView) {
  return useQuery({
    queryKey: [...OWNER_REPORTS_KEY, 'table', view],
    queryFn: async (): Promise<ReportPage<OwnerReportRow>> => {
      const request = serviceClient()
      if (!request) throw new Error('Нет связи с сервером')
      const answer = await request('GET', `/v1/accounts/me/admin/bug-reports/table?view=${view}&limit=200`) as ReportPage<OwnerReportRow> | null
      return answer ?? { rows: [], total: 0, counts: { active: 0, working: 0, closed: 0, awaiting: 0 } }
    },
    enabled: isOwnerApp(),
    staleTime: 30_000,
    retry: 1,
  })
}

/** The owner's actions on a report; every one refreshes the list. */
export function useOwnerReportActions() {
  const client = useQueryClient()
  const call = useCallback(async (method: 'GET' | 'POST', path: string, body?: unknown) => {
    const request = serviceClient()
    if (!request) throw new Error('Нет связи с сервером')
    return request(method, path, body)
  }, [])
  const refresh = useCallback(() => client.invalidateQueries({ queryKey: OWNER_REPORTS_KEY }), [client])
  return {
    detail: async (id: number) => ((await call('GET', `/v1/accounts/me/admin/bug-reports/${id}`)) as { report: OwnerReportDetail }).report,
    /** A screenshot as a data URL (the gateway forwards JSON only). */
    image: async (id: number, idx: number) => {
      const file = await call('GET', `/v1/accounts/me/admin/bug-reports/${id}/files/${idx}/data`) as { mime: string; data: string }
      return `data:${file.mime};base64,${file.data}`
    },
    /** The owner's buttons in the table. */
    work: async (ids: number[], action: ReportWorkAction) => {
      for (const id of ids) await call('POST', `/v1/accounts/me/admin/bug-reports/${id}/work`, { action })
      await refresh()
    },
    /** «Принять точку»: the proposed point on the map, the report closed, a day to its author. */
    acceptPoint: async (id: number) => {
      await call('POST', `/v1/accounts/me/admin/bug-reports/${id}/point`, {})
      await refresh()
    },
    /** «Добавить» (src/shared/reportFix.ts): the player's correction goes in, with what «Скорректировать» changed. */
    fix: async (id: number, adjust?: ReportFixAdjust) => {
      await call('POST', `/v1/accounts/me/admin/bug-reports/${id}/fix`, adjust ?? {})
      await refresh()
    },
    /** Subscription days for each report's sender («+1 день» for a confirmed report). */
    reward: async (ids: number[], days: number) => {
      for (const id of ids) await call('POST', `/v1/accounts/me/admin/bug-reports/${id}/reward`, { days })
      await refresh()
    },
  }
}

/** «Заявки» → «Чаты»: a player's conversation in the list (server/src/routes/supportChat.ts). */
export interface OwnerChatThread {
  accountId: string
  email: string
  /** The Escape from Tarkov nickname (one for every mode), when the PC app has found it. */
  nickname?: string
  lastMessage: SupportMessage
  lastAt: string
  /** The player's messages the owner has not seen. */
  unread: number
}
export interface OwnerChatThreads { threads: OwnerChatThread[]; total: number; unread: number }
export interface OwnerChatDetail { account: { id: string; email: string; nickname?: string }; messages: SupportMessage[] }

const ACCOUNT_ID = /^[a-f0-9]{24}$/
const text = (value: unknown) => (typeof value === 'string' ? value : '')
const nicknameOf = (value: unknown) => (typeof value === 'string' && /^[a-zA-Z0-9_-]{3,15}$/.test(value) ? { nickname: value } : {})
const counted = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : 0)

function cleanThread(raw: unknown): OwnerChatThread | null {
  const value = raw && typeof raw === 'object' ? raw as Record<string, unknown> : null
  const lastMessage = cleanSupportMessage(value?.lastMessage)
  if (!value || typeof value.accountId !== 'string' || !ACCOUNT_ID.test(value.accountId) || !lastMessage) return null
  return { accountId: value.accountId, email: text(value.email), ...nicknameOf(value.nickname), lastMessage, lastAt: text(value.lastAt) || lastMessage.createdAt, unread: counted(value.unread) }
}

async function ownerCall(method: 'GET' | 'POST', path: string, body?: unknown) {
  const request = serviceClient()
  if (!request) throw new Error('Нет связи с сервером')
  return request(method, path, body)
}

/** The conversations, the latest message first; `unread`: conversations with unseen messages (the «Чаты» count). */
export function useOwnerChats(enabled = true) {
  return useQuery({
    queryKey: [...OWNER_CHATS_KEY, 'threads'],
    queryFn: async (): Promise<OwnerChatThreads> => {
      const answer = await ownerCall('GET', '/v1/accounts/me/admin/support/threads?limit=100') as { threads?: unknown; total?: unknown; unread?: unknown } | null
      const threads = (Array.isArray(answer?.threads) ? answer.threads : []).map(cleanThread).filter((thread): thread is OwnerChatThread => thread !== null)
      return { threads, total: counted(answer?.total), unread: counted(answer?.unread) }
    },
    enabled: isOwnerApp() && enabled,
    staleTime: 30_000,
    retry: 1,
  })
}

/** One conversation (its newest 200 messages); read again every minute while it is open, and on every change. */
export function useOwnerChat(accountId: string | null) {
  return useQuery({
    queryKey: [...OWNER_CHATS_KEY, 'thread', accountId ?? ''],
    queryFn: async (): Promise<OwnerChatDetail> => {
      const answer = await ownerCall('GET', `/v1/accounts/me/admin/support/threads/${accountId}`) as { account?: Record<string, unknown>; messages?: unknown } | null
      return { account: { id: accountId!, email: text(answer?.account?.email), ...nicknameOf(answer?.account?.nickname) }, messages: cleanSupportMessages(answer?.messages) }
    },
    enabled: isOwnerApp() && Boolean(accountId && ACCOUNT_ID.test(accountId)),
    refetchInterval: 60_000,
    retry: 1,
  })
}

/**
 * The owner's answer (with screenshots, owner 15.10.2026; `reportId`: from a report's card, owner 04.11.2026; `extra`: the
 * message it answers or a sticker, owner 07.11.2026) and «прочитано»; both refresh the conversations. A reaction shows in
 * the open conversation at once.
 */
export function useOwnerChatActions() {
  const client = useQueryClient()
  const refresh = useCallback(() => client.invalidateQueries({ queryKey: OWNER_CHATS_KEY }), [client])
  return {
    reply: useCallback(async (accountId: string, message: string, uploads: SupportImageUpload[] = [], reportId?: number, extra: SupportSendExtra = {}) => {
      const answer = await ownerCall('POST', `/v1/accounts/me/admin/support/threads/${accountId}/messages`, supportMessageBody(message, uploads, reportId, extra)) as { message?: unknown } | null
      const sent = cleanSupportMessage(answer?.message)
      // In the open conversation at once (owner, 15.11.2026: «отправка долго думает»); the lists follow in the background.
      if (sent) client.setQueryData<OwnerChatDetail>([...OWNER_CHATS_KEY, 'thread', accountId], (current) => (current && !current.messages.some((known) => known.id === sent.id)
        ? { ...current, messages: [...current.messages, sent] }
        : current))
      void refresh()
      // The card shows «Отвечено» from the server's word.
      if (reportId) await client.invalidateQueries({ queryKey: OWNER_REPORTS_KEY })
      return sent
    }, [client, refresh]),
    markRead: useCallback(async (accountId: string) => {
      await ownerCall('POST', `/v1/accounts/me/admin/support/threads/${accountId}/read`)
      await refresh()
    }, [refresh]),
    /** «Редактировать» (owner, 15.11.2026): the owner's own message with new words, in the open conversation at once. */
    edit: useCallback(async (accountId: string, id: number, text: string) => {
      const answer = await ownerCall('POST', `/v1/accounts/me/admin/support/threads/${accountId}/messages/${id}/edit`, { text }) as { message?: unknown } | null
      const message = cleanSupportMessage(answer?.message)
      if (!message) throw new Error('Сервер вернул неожиданный ответ')
      client.setQueryData<OwnerChatDetail>([...OWNER_CHATS_KEY, 'thread', accountId], (current) => (current
        ? { ...current, messages: current.messages.map((known) => (known.id === message.id ? message : known)) }
        : current))
      void refresh()
      return message
    }, [client, refresh]),
    /** «Удалить сообщение» (owner, 26.11.2026): gone for both sides, out of the open conversation at once. */
    remove: useCallback(async (accountId: string, id: number) => {
      await ownerCall('POST', `/v1/accounts/me/admin/support/threads/${accountId}/messages/${id}/delete`, {})
      client.setQueryData<OwnerChatDetail>([...OWNER_CHATS_KEY, 'thread', accountId], (current) => (current
        ? { ...current, messages: current.messages.filter((known) => known.id !== id) }
        : current))
      void refresh()
    }, [client, refresh]),
    react: useCallback(async (accountId: string, id: number, emoji: string, on: boolean) => {
      const answer = await ownerCall('POST', supportReactionPath(id, accountId), { emoji, on }) as { message?: unknown } | null
      const message = cleanSupportMessage(answer?.message)
      if (!message) throw new Error('Сервер вернул неожиданный ответ')
      client.setQueryData<OwnerChatDetail>([...OWNER_CHATS_KEY, 'thread', accountId], (current) => (current
        ? { ...current, messages: current.messages.map((known) => (known.id === message.id ? message : known)) }
        : current))
      return message
    }, [client]),
  }
}

/** «Аккаунты Таркова» (server/src/routes/eftCases.ts) through the owner app's gateway. */
export const ownerEftCases = {
  list: async (view: EftCaseStatus): Promise<EftCasesPage> => {
    const request = serviceClient()
    if (!request) throw new Error('Нет связи с сервером')
    return await request('GET', `/v1/accounts/me/admin/eft-cases?view=${view}&limit=100`) as EftCasesPage
  },
  setStatus: async (id: number, status: EftCaseStatus) => {
    const request = serviceClient()
    if (!request) throw new Error('Нет связи с сервером')
    return request('POST', `/v1/accounts/me/admin/eft-cases/${id}/status`, { status })
  },
  /** «Спор за аккаунт Таркова»: «Взять» / «Вернуть», and the owner's decision. */
  disputes: {
    setStatus: async (id: number, status: 'active' | 'working') => {
      const request = serviceClient()
      if (!request) throw new Error('Нет связи с сервером')
      return request('POST', `/v1/accounts/me/admin/eft-disputes/${id}/status`, { status })
    },
    decide: async (id: number, decision: EftDisputeChoice) => {
      const request = serviceClient()
      if (!request) throw new Error('Нет связи с сервером')
      return request('POST', `/v1/accounts/me/admin/eft-disputes/${id}/decision`, { decision })
    },
  },
}
