import type { EftCasesPage, EftCaseStatus, EftDisputeChoice } from '../reports/EftCasesTable'
import { watchReportEvents } from '../reports/reportEvents'
import type { ReportPage, ReportRow } from '../reports/ReportsTable'
import type { ReportTableView, ReportWorkAction, ReportWorkStatus } from '../shared/reportWork'
import type { ReportFixAdjust } from '../shared/reportFix'
import { isServerUnavailable, webServiceRequest } from '../sync/webAccount'
import type { SupportImageUpload, SupportMessage, SupportSendExtra } from '../support/supportChatClient'
import { ownerDayAgo } from '../shared/ownerTime'
import type { AdSource } from '../shared/adSources'
import { keepAnswer, keptAnswer } from './adminKeep'
import type { AdminPeriodStats } from '../shared/adminPeriod'

export type PlanId = '1m' | '3m' | '6m' | '12m'
export type PaymentStatus = 'pending' | 'succeeded' | 'canceled' | 'refunded'
/** NULL on the server is ЮKassa; 'archive' is a payment service that is no longer connected (Lava.top, Boosty; 'lava': older servers). */
export type PaymentProvider = 'yookassa' | 'bezebee' | 'archive' | 'lava'
export type AdminUserFilter = 'all' | 'active' | 'trial' | 'inactive' | 'streamers' | 'blocked'
export type AdminUserRegion = 'all' | 'russia' | 'cis' | 'world' | 'none'
export type AdminRegionCounts = Record<AdminUserRegion, number>

/**
 * `repeat` (servers of 15.11.2026 on): of `payments`, those of an account that had paid before («повторные оплаты»).
 * `net`/`streamerEarnings`/`fees` (servers of 25.11.2026 on): «чистыми» = грязными − доля стримеров − комиссии платёжных
 * систем (src/shared/revenue.ts).
 */
export interface AdminRevenue { yookassa: number; lava: number; total: number; payments: number; repeat?: number; net?: number; streamerEarnings?: number; fees?: number }
export interface AdminOverview {
  generatedAt: string
  users: { total: number; today: number; days7: number; days30: number; blocked: number }
  /** Servers of 15.11.2026 on: `activeRepeat` — of `active`, paid twice or more; `trialsDead` / `trialsAlive` — of `trials`. */
  subscriptions: { active: number; activeRepeat?: number; trials: number; trialsDead?: number; trialsAlive?: number; autopay: number; streamers: number }
  /** «Оплатили повторно»: people with two or more paid payments, all the time (servers of 12.11.2026 on). */
  repeatPayers?: number
  revenue: { today: AdminRevenue; month: AdminRevenue; all: AdminRevenue; lavaOriginal: Array<{ currency: string; amount: number }> }
  payouts: { paid: number; pending: number; pendingRequests: number; earned: number }
  /** Paid payments of each plan this month and all the time (servers of 20.10.2026 on). */
  plans?: { month: Record<PlanId, { count: number; revenue: number }>; all: Record<PlanId, { count: number; revenue: number }> }
  /** «Отряды»: created since `since`, disbanded, active now, players in them (servers of 20.10.2026 on). */
  squads?: { created: number; disbanded: number; active: number; players: number; created30: number; since: string | null }
}

export interface AdminOnlineDay { date: string; users: number; minimum: number; maximum: number; average: number; samples: number }
export interface AdminOnlineStats { generatedAt: string; windowMinutes: number; current: number; today: AdminOnlineDay | null; history: AdminOnlineDay[] }
/** «Телефоны» (server/src/routes/ownerAdmin.ts GET /me/admin/phones, servers of 23.11.2026 on). */
export interface AdminPhoneCount { accounts: number; devices: number }
export interface AdminPhones {
  users: number
  phones: AdminPhoneCount
  android: AdminPhoneCount & { online: number }
  ios: AdminPhoneCount & { online: number }
  online: { phone: number; pc: number; all: number; windowMinutes: number }
  at: string
}

/** «Регистрации и оплаты» of «Сводка» (server/src/services/adminStore.ts): the owner's days (Bangkok), months, years. */
export type StatsPeriod = 'day' | 'month' | 'year'
export type PlanCounts = Record<PlanId, { count: number; revenue: number }>
export interface AdminSeriesRow { period: string; registrations: number; payments: number; revenue: number; plans: PlanCounts }
export interface AdminCalendarDay { date: string; registrations: number; payments: number; revenue: number; plans: PlanCounts }
export interface AdminCalendar { month: string; today: string; days: AdminCalendarDay[] }
export interface AdminInviter { id: string; email?: string; nickname?: string; deleted?: true }
/** The window of a calendar day: who registered, the payments, the owner's grants, «Пригласи друга» rewards. */
export interface AdminDay {
  date: string
  totals: { registrations: number; payments: number; revenue: number; streamerEarnings: number; plans: PlanCounts }
  registrations: Array<{ id: string; email: string; kind: 'user' | 'streamer'; createdAt: string; referredBy?: string; invitedByFriend?: true; invitedBy?: AdminInviter }>
  payments: AdminPayment[]
  grants: Array<{ email: string; days: number; reason: string; actor: string; at: string }>
  invites: Array<{ inviter: string; inviterNickname?: string; friend?: string; friendNickname?: string; friendDeleted?: true; kind: string; days: number | 'lifetime'; status: string; createdAt: string; decidedAt?: string; comment?: string }>
}
/** GET /me/admin/stats, the part «Новые за …» reads: accounts created on the owner's days `from`..`to`. */
export type AdminRangeStats = Pick<AdminPeriodStats, 'range' | 'users'> & Partial<Omit<AdminPeriodStats, 'range' | 'users'>>

/** «Стримеры» (server/src/routes/accounts.ts, ownerAdmin.ts, payouts.ts), as on the site. Money in roubles. */
export interface StreamerStats { visits: number; registrations: number; activeSubscriptions: number; revenue?: { amount: number; currency: string }; earnings: { amount: number; currency: string } }
/** A streamer's payout state for the owner (owner, 25.11.2026): balance, requests waiting and the requisites (full). */
export interface OwnerStreamerPayout {
  earned: number; paidOut: number; pending: number; available: number; maturing: number; pendingRequests: number
  details: { phone: string; bank: string; recipient: string } | null
}
export interface OwnerStreamers { streamers: Array<{ email: string; code: string; createdAt?: string; stats: StreamerStats; payout?: OwnerStreamerPayout }>; invites: Array<{ code: string; expiresAt: string }> }
export interface StreamerSeriesRow { period: string; visits: number; registrations: number; payments: number; months: Record<PlanId, number>; revenue?: number; earnings: number }
export interface OwnerStreamerStats { code: string; period: StatsPeriod; rows: StreamerSeriesRow[]; campaigns: Array<{ campaign: string; visits: number; visits30d: number; lastVisitDay: string }> }
export interface AdminStreamerSettings { defaultPercent: number; streamers: Array<{ code: string; email: string; percent: number; custom: boolean; linkEnabled: boolean; linkDisabledAt?: string }> }
export interface CreatedStreamerInvite { token: string; code: string; expiresAt: string }
/** «Реклама» (GET /me/admin/ads, server/src/services/adminStore.ts adSources): money in roubles, campaign '' = without a name. */
export interface AdminAdNumbers { visits: number; registrations: number; payments: number; revenue: number }
export interface AdminAdSource { source: AdSource; label: string; totals: AdminAdNumbers & { payers: number }; rows: Array<AdminAdNumbers & { period: string }>; campaigns: Array<AdminAdNumbers & { campaign: string }> }
export interface AdminAds { period: StatsPeriod; sources: AdminAdSource[] }
export type PayoutStatus = 'pending' | 'paid' | 'rejected'
export interface OwnerPayout {
  id: string; amount: number; status: PayoutStatus; auto: boolean; createdAt: string; decidedAt?: string; comment?: string; destination: string
  code: string; email: string; phone: string; bank: string; recipient: string
}
export interface OwnerPayouts { payouts: OwnerPayout[] }

/**
 * «Пригласи друга» (server/src/services/invites.ts adminReferrals, the session «Привлечение друзей»): every account that
 * brought friends, with the totals. An older server answers 404: the app does not show the button then.
 */
export type ReferralSort = 'invited' | 'paid' | 'days' | 'recent'
export type InviteRewardStatus = 'pending' | 'review' | 'granted' | 'canceled'
export interface AdminReferrer {
  id: string; email?: string; nickname?: string; code?: string; streamer?: true; deleted?: true; blocked?: true
  /** Registered with the code (deleted accounts too): `paid` + `unpaid` = `invited`. */
  invited: number; paid: number; unpaid: number; friendsDeleted: number; lastInvitedAt?: string; confirmed: number
  rank?: { id: string; title: string }
  /** Days granted, on hold (granted when the hold is over), waiting for the owner's decision. */
  days: { granted: number; pending: number; review: number }
  lifetime?: true; rewards: Partial<Record<InviteRewardStatus, number>>; waitingEft: number; nextReleaseAt?: string
}
export interface AdminReferralSummary {
  withCode: number; referrers: number; invited: number; paid: number; unpaid: number; friendsDeleted: number
  top?: { id: string; invited: number; email?: string; nickname?: string }
  days: { granted: number; pending: number; review: number }; rewards: Partial<Record<InviteRewardStatus, number>>
  waitingEft: number; lifetime: number; holdDays: number; discountPercent: number
  ranks: Array<{ id: string; title: string; friends: number; bonusDays: number | 'lifetime' }>
}
export interface AdminReferrals { summary: AdminReferralSummary; referrers: AdminReferrer[]; total: number }
export interface AdminReferralReward {
  id: number; kind: string; days: number | 'lifetime'; status: InviteRewardStatus; createdAt: string; releaseAt?: string; decidedAt?: string
  waitingEft?: true; flags?: string[]; comment?: string; friend?: string
}
export interface AdminReferralFriend {
  id: string; email?: string; nickname?: string; deleted?: true; blocked?: true; invitedAt: string
  paid: boolean; payments: number; amount: number; refunded?: true; eftBound: boolean
  first?: { amount: number; plan: string; provider: string; status: string; discountPercent?: number; paidAt?: string }
  reward?: AdminReferralReward
}
export interface AdminReferrerDetail { referrer: AdminReferrer; friends: AdminReferralFriend[]; rewards: AdminReferralReward[] }

export interface AdminPayment {
  id: string
  /** The payer's account (owner, 26.11.2026: a payment opens the payer's profile). */
  accountId?: string
  email: string
  plan: PlanId
  provider: PaymentProvider
  status: PaymentStatus
  amount: number
  original?: { amount: number; currency: string }
  createdAt: string
  paidAt?: string
  renewal?: true
  referralCode?: string
  streamerEarning?: number
  /** The payer's game nickname (servers of 17.10.2026 on). */
  nickname?: string
  /** Paid with the friend's discount: its percent and the inviter's e-mail. */
  friendDiscount?: { percent: number; inviter?: string; inviterDeleted?: true }
  /** Who invited the payer with a friend link (deleted: that account is gone, no e-mail). */
  invitedBy?: { id: string; email?: string; nickname?: string; deleted?: true }
  /** The owner changed the amount by hand: the amount before the first change and when. */
  amountEdited?: { before: number; at: string }
  /** A paid one «чистыми»: its sum minus the streamer's share minus the payment system's fee (src/shared/revenue.ts). */
  netAmount?: number
  /** How it was paid (sbp, bank_card, …, bezebee; 'unknown', 'archive'), as the server stores it. */
  method?: string
}

export interface AdminPayments {
  payments: AdminPayment[]
  total: number
  /** `net`: «Чистыми» — paid minus the streamers' share (`streamerEarnings`) minus the payment systems' `fees`. */
  totals: { succeeded: number; revenue: number; yookassa: number; lava: number; streamerEarnings: number; net?: number; fees?: number; plans?: Record<PlanId, { count: number; revenue: number }> }
}

export interface AdminUser {
  id: string
  email: string
  kind: 'user' | 'streamer'
  owner?: true
  createdAt: string
  referredBy?: string
  referralCode?: string
  /** termHidden: «Срок скрыт» (owner, 27.11.2026), the player does not see the end. */
  subscription: { status: 'active' | 'trial' | 'inactive'; paidUntil?: string; trialEndsAt?: string; lifetime?: true; trialRaidDays?: number; termHidden?: true }
  autopay: { provider: string; status: string; plan: string } | null
  lastSeenAt?: string
  blockedAt?: string
  country?: string
  nickname?: string
  payments: { count: number; total: number }
}

export interface AdminUserDetail {
  user: AdminUser
  payments: AdminPayment[]
  grants: Array<{ days: number; reason: string; actor: string; at: string; paidUntil: string }>
}

/** The app behind a device that signed in to an account (server/src/services/adminStore.ts deviceKindOf). */
export type AdminDeviceKind = 'pc' | 'android' | 'ios' | 'browser' | 'other'
/**
 * «Посмотреть профиль» (GET /v1/accounts/me/admin/users/:id/profile, server/src/services/adminStore.ts AccountProfile):
 * one account, everything the server stores about it. Money in roubles. A part the server has nothing for is absent or empty.
 */
export interface AdminAccountProfile {
  generatedAt: string
  account: {
    id: string
    email?: string
    deleted?: true
    deletedAt?: string
    deletionAt?: string
    emailVerifiedAt?: string
    kind: 'user' | 'streamer'
    owner?: true
    createdAt: string
    country?: string
    countryOther?: string
    payRegion?: string
    nickname?: string
    eftAccount?: { masked: string; boundAt: string }
    phone?: string
    blockedAt?: string
    bezebeeAllowed?: true
  }
  subscription: AdminUser['subscription'] & { trialPendingDays?: number; source?: 'money' | 'grant' | 'friend' | 'lifetime' | 'trial' }
  autopay: AdminUser['autopay']
  origin: { streamerCode?: string; streamerLink?: string; invitedBy?: { id: string; email?: string; nickname?: string; deleted?: true; discount?: 'used' | 'unused' | 'lost' }; ad?: { source: string; label: string; campaign?: string } }
  payments: {
    count: number
    total: number
    refunded: { count: number; total: number }
    first?: { at: string; plan: PlanId; amount: number; refunded?: true }
    last?: { at: string; plan: PlanId; amount: number }
    months: Array<{ month: string; count: number; revenue: number; plans: Partial<Record<PlanId, number>> }>
    plans: Record<PlanId, { count: number; revenue: number }>
    list: AdminPayment[]
    more: boolean
  }
  grants: AdminUserDetail['grants']
  activity: {
    lastSeenAt?: string
    pcSeenAt?: string
    phoneSeenAt?: string
    browserSeenAt?: string
    firstAppAt?: string
    phone: { used: boolean; android: boolean; ios: boolean }
    devices: Array<{ kind: AdminDeviceKind; name: string; firstAt: string; lastAt: string; active: boolean; revokedAt?: string }>
    online?: { pc: boolean; phone: boolean; platform?: 'android' | 'ios'; windowMinutes: number }
  }
  referrals: {
    inviteCode?: string
    invited: number
    deleted: number
    paid: number
    revenue: number
    friends: Array<{ id: string; email?: string; nickname?: string; deleted?: true; blocked?: true; invitedAt: string; payments: number; amount: number; firstPaidAt?: string; firstPlan?: PlanId }>
    more: boolean
    rewards: { granted: number; pending: number; review: number; canceled: number; days: { granted: number; pending: number; review: number }; lifetime?: true }
    streamer?: { code: string; registrations: number; payers: number; payments: number; revenue: number; earnings: number }
  }
}

/** The profile's address: also the owner app's (its gateway lets `admin/users/…` through, electron/serviceGateway.ts). */
export const adminProfilePath = (id: string) => `/v1/accounts/me/admin/users/${encodeURIComponent(id)}/profile`

export type BugReportStatus = 'open' | 'closed'
export interface BugReportSummary {
  id: number; kind?: 'bug' | 'idea'; accountId?: string; email?: string; topic: string; appVersion: string; platform: string; status: BugReportStatus
  /** Where it stands in «Отчёты»; absent from a server before them. */
  work?: { status: ReportWorkStatus }
  createdAt: string; closedAt?: string; files: number; rewardDays?: number
  /** When the owner last answered it from its card («Отвечено»). */
  answeredAt?: string
}
export interface BugReportFile { idx: number; mime: string; size: number }
/** A line of «Отчёты» (src/reports/ReportsTable.tsx); the window of a report reads the whole report by its number. */
export type BugReportRow = ReportRow
export interface BugReportDetail extends Omit<BugReportSummary, 'files'> { description: string; files: BugReportFile[] }
export interface BugReportList {
  reports: BugReportSummary[]; total: number; counts: Record<BugReportStatus, number>
  /** Reports that wait for the owner (absent from a server before «Отчёты»). */
  awaiting?: number
}

/** A chat message as the apps read it (support/supportChatClient.ts): screenshots, a report, a sticker, a reply, reactions. */
export type AdminSupportMessage = SupportMessage
export interface AdminSupportThread {
  accountId: string; email: string; nickname?: string; lastMessage: AdminSupportMessage; lastAt: string; unread: number
}
export interface AdminSupportThreads { threads: AdminSupportThread[]; total: number; unread: number }
/** «Найти по почте» of «Чаты» (server/src/routes/supportChat.ts `support/search`): accounts whose e-mail has the words. */
export interface AdminSupportSearchUser { id: string; email: string; nickname?: string; hasThread: boolean }
export interface AdminSupportDetail { account: { id: string; email: string; nickname?: string }; messages: AdminSupportMessage[] }

/**
 * «Стикеры» (server/src/routes/stickers.ts; owner, 07.11.2026: «И там я буду делать паки стикеров. Которые по нажатию кнопки
 * добавить будут добавляться в приложение на ПК и телефон»): every pack, published («Добавить») or not.
 */
export interface AdminSticker { id: string; width: number; height: number; size: number }
export interface AdminStickerPack { id: string; name: string; published: boolean; createdAt: string; updatedAt: string; stickers: AdminSticker[] }
export interface AdminStickerPacks { packs: AdminStickerPack[] }

export type AdminPaymentPeriod = 'today' | 'yesterday' | '7d' | '30d' | 'month' | 'all' | 'custom'

function query(values: Record<string, string | number | undefined>) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(values)) if (value !== undefined && value !== '') params.set(key, String(value))
  const suffix = params.toString()
  return suffix ? `?${suffix}` : ''
}

/**
 * The owner's days (Bangkok, src/shared/ownerTime.ts) of a payments period, as the site sends them; `custom`: the dates
 * the owner chose (either may be empty).
 */
export function paymentDates(period: AdminPaymentPeriod, now = new Date(), custom: { from?: string; to?: string } = {}): { from?: string; to?: string } {
  const at = now.getTime()
  const today = ownerDayAgo(0, at)
  if (period === 'all') return {}
  if (period === 'custom') return { ...(custom.from ? { from: custom.from } : {}), ...(custom.to ? { to: custom.to } : {}) }
  if (period === 'today') return { from: today, to: today }
  if (period === 'yesterday') return { from: ownerDayAgo(1, at), to: ownerDayAgo(1, at) }
  if (period === 'month') return { from: `${today.slice(0, 7)}-01`, to: today }
  return { from: ownerDayAgo(period === '7d' ? 6 : 29, at), to: today }
}

/** «Платежи» filters beyond the period, as on the site: the status, the plan, the payer's e-mail; the dates of «Даты». */
export interface AdminPaymentQuery { status: PaymentStatus | 'all'; plan?: PlanId; q?: string; custom?: { from?: string; to?: string } }

/** The addresses of the answers the screens open with: also the keys they are kept under (adminKeep.ts). */
export const adminPaths = {
  overview: () => '/v1/accounts/me/admin/overview',
  /** «Статистика онлайна»: two requests, kept together. */
  online: () => 'online',
  phones: () => '/v1/accounts/me/admin/phones',
  users: (search: string, filter: AdminUserFilter, region: AdminUserRegion = 'all', limit = 100, offset = 0) => `/v1/accounts/me/admin/users${query({ q: search.trim(), filter, region, limit, offset })}`,
  payments: (period: AdminPaymentPeriod, filter: AdminPaymentQuery, limit = 100, offset = 0, now = new Date()) => `/v1/accounts/me/admin/payments${query({ ...paymentDates(period, now, filter.custom), status: filter.status === 'all' ? undefined : filter.status, plan: filter.plan, q: filter.q?.trim(), limit, offset })}`,
  bugReports: (status: BugReportStatus, limit = 100, offset = 0) => `/v1/accounts/me/admin/bug-reports${query({ status, limit, offset })}`,
  reportTable: (view: ReportTableView) => `/v1/accounts/me/admin/bug-reports/table?view=${view}&limit=100`,
  supportThreads: (limit = 100, offset = 0) => `/v1/accounts/me/admin/support/threads${query({ limit, offset })}`,
  calendar: (month: string) => `/v1/accounts/me/admin/calendar?month=${month}`,
  series: (period: StatsPeriod) => `/v1/accounts/me/admin/series?period=${period}`,
  ads: (period: StatsPeriod) => `/v1/accounts/me/admin/ads?period=${period}`,
  rangeStats: (from: string, to: string) => `/v1/accounts/me/admin/stats?from=${from}&to=${to}`,
  referrals: (search: string, sort: ReferralSort) => `/v1/accounts/me/admin/referrals${query({ q: search.trim(), sort })}`,
  ownerPayouts: () => '/v1/accounts/me/admin/owner-payouts',
}

/** «Учёт выплат»: what each payment service owes the owner after its fee and the payouts he entered (roubles). */
export type OwnerPayoutSource = 'yookassa' | 'bezebee' | 'boosty' | 'other'
export interface OwnerPayoutMonth { month: string; gross: number; fees: number; net: number; payments: number }
export interface OwnerPayoutRow { source: OwnerPayoutSource; label: string; gross: number; fees: number; net: number; received: number; owed: number; payments: number; months?: OwnerPayoutMonth[] }
export interface OwnerPayoutSummary {
  generatedAt: string
  sources: OwnerPayoutRow[]
  total: Omit<OwnerPayoutRow, 'source' | 'label' | 'months'>
  entries: Array<{ id: number; date: string; amount: number; source: OwnerPayoutSource; note?: string; createdAt: string }>
}

/**
 * How the owner app asks the server (owner, 03.11.2026: «иногда пишет, что связи нет… долго загружает»). From Bangkok
 * a request to raidos.app costs ~0.3 s, a new connection ~1.2 s, and now and then one stalls. So the same GET asked at
 * once (the page, the bottom bar, the notifications) goes out once and its answer serves FRESH_MS more (every change and
 * «Обновить» forget it); a GET that got no answer is asked once more on a new connection after RETRY_MS; the answers the
 * screens open with are kept on the phone (adminKeep.ts) and shown at once next time.
 */
const FRESH_MS = 10_000
const RETRY_MS = 700
const inFlight = new Map<string, Promise<unknown>>()
const fresh = new Map<string, { at: number; value: unknown }>()

async function ask<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown) {
  const result = await webServiceRequest(method, path, body)
  if (result === null) throw new Error('Войдите в аккаунт владельца')
  return result as T
}

function request<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown, options: { keep?: boolean } = {}): Promise<T> {
  if (method !== 'GET') {
    fresh.clear()
    return ask<T>(method, path, body)
  }
  const recent = fresh.get(path)
  if (recent && Date.now() - recent.at < FRESH_MS) return Promise.resolve(recent.value as T)
  const pending = inFlight.get(path)
  if (pending) return pending as Promise<T>
  const run = (async () => {
    let value: T
    try {
      value = await ask<T>('GET', path)
    } catch (error) {
      if (!isServerUnavailable(error)) throw error
      await new Promise((resolve) => setTimeout(resolve, RETRY_MS))
      value = await ask<T>('GET', path)
    }
    fresh.set(path, { at: Date.now(), value })
    if (options.keep) keepAnswer(path, value)
    return value
  })().finally(() => inFlight.delete(path))
  inFlight.set(path, run)
  return run
}

/** The answer kept from the last time for an address of `adminPaths` (shown at once while the fresh one loads). */
export const adminKept = <T,>(key: string) => keptAnswer<T>(key)

const keep = { keep: true }
export const adminApi = {
  /** Any owner call, for the screens that keep their own addresses («Обновление», «BZB»). */
  ownerRequest: (method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown) => request<unknown>(method, path, body),
  /** Answers asked again from the server, not from the last FRESH_MS («Обновить»). */
  forget: () => { fresh.clear() },
  /** «Отчёты»: the one table, filling by itself while it is open (watchReports). */
  reportTable: (view: ReportTableView) => request<ReportPage<BugReportRow>>('GET', adminPaths.reportTable(view), undefined, keep),
  reportWork: (id: number, action: ReportWorkAction, plan?: string) => request<{ report: BugReportDetail }>(
    'POST', `/v1/accounts/me/admin/bug-reports/${id}/work`, { action, ...(plan === undefined ? {} : { plan }) },
  ),
  reportPlan: (id: number, plan: string) => request<{ report: BugReportDetail }>('POST', `/v1/accounts/me/admin/bug-reports/${id}/plan`, { plan }),
  /** Waits on the server for the next change of the table, until `signal` aborts; `changed` asks the table again. */
  watchReports: (onChange: () => void, signal: AbortSignal, onEftCases?: (count: number) => void) => watchReportEvents((path) => ask('GET', path), (event, changed) => {
    onEftCases?.(event.eftCases)
    if (!changed) return
    fresh.delete(adminPaths.reportTable('active'))
    fresh.delete(adminPaths.reportTable('working'))
    fresh.delete(adminPaths.reportTable('closed'))
    onChange()
  }, signal),
  /** «Отчёты» → «Аккаунты Таркова» (server/src/routes/eftCases.ts). */
  eftCases: (view: EftCaseStatus) => request<EftCasesPage>('GET', `/v1/accounts/me/admin/eft-cases?view=${view}&limit=100`),
  eftStatus: (id: number, status: EftCaseStatus) => request<unknown>('POST', `/v1/accounts/me/admin/eft-cases/${id}/status`, { status }),
  /** «Спор за аккаунт Таркова»: «Взять» / «Вернуть», and the owner's decision. */
  eftDisputes: {
    setStatus: (id: number, status: 'active' | 'working') => request<unknown>('POST', `/v1/accounts/me/admin/eft-disputes/${id}/status`, { status }),
    decide: (id: number, decision: EftDisputeChoice) => request<unknown>('POST', `/v1/accounts/me/admin/eft-disputes/${id}/decision`, { decision }),
  },
  overview: () => request<AdminOverview>('GET', adminPaths.overview(), undefined, keep),
  phones: () => request<AdminPhones>('GET', adminPaths.phones(), undefined, keep),
  online: async (days = 30) => {
    const [history, live] = await Promise.all([
      request<AdminOnlineStats>('GET', `/v1/accounts/me/admin/online-stats?days=${days}`),
      request<{ online: number }>('GET', '/v1/accounts/me/admin/online'),
    ])
    const value = { ...history, current: live.online }
    if (days === 30) keepAnswer(adminPaths.online(), value)
    return value
  },
  users: (search: string, filter: AdminUserFilter, region: AdminUserRegion = 'all', limit = 100, offset = 0) => request<{ users: AdminUser[]; total: number; regions: AdminRegionCounts }>(
    'GET', adminPaths.users(search, filter, region, limit, offset), undefined, keep,
  ),
  user: (id: string) => request<AdminUserDetail>('GET', `/v1/accounts/me/admin/users/${encodeURIComponent(id)}`),
  /** «Посмотреть профиль» from «Чаты» (owner, 24.11.2026). */
  profile: (id: string) => request<AdminAccountProfile>('GET', adminProfilePath(id)),
  /** The profile's own commands (grant, revoke, email, password-link, eft-account/unbind): the path is built there. */
  command: (path: string, body?: unknown) => request<unknown>('POST', path, body),
  grant:(id: string, days: number, reason: string) => request<AdminUserDetail>(
    'POST', `/v1/accounts/me/admin/users/${encodeURIComponent(id)}/grant`, { days, reason },
  ),
  /** «Изменить сумму»: roubles (kopecks allowed) and an optional comment for the owner's log; the streamer's share follows. */
  setPaymentAmount: (id: string, amount: number, comment?: string) => request<AdminPayment>(
    'POST', `/v1/accounts/me/admin/payments/${encodeURIComponent(id)}/amount`, { amount, ...(comment ? { comment } : {}) },
  ),
  payments: (period: AdminPaymentPeriod, filter: AdminPaymentQuery, limit = 100, offset = 0) => request<AdminPayments>(
    'GET', adminPaths.payments(period, filter, limit, offset), undefined, keep,
  ),
  /** «Отметить возврат»: the money went back past ЮKassa; the paid days, the streamer's share and the friend's reward go. */
  markRefunded: (id: string) => request<{ ok: true }>('POST', `/v1/accounts/me/admin/payments/${encodeURIComponent(id)}/refunded`, {}),
  calendar: (month: string) => request<AdminCalendar>('GET', adminPaths.calendar(month), undefined, keep),
  ownerPayouts: () => request<OwnerPayoutSummary>('GET', adminPaths.ownerPayouts(), undefined, keep),
  addOwnerPayout: (entry: { date: string; amount: number; source: OwnerPayoutSource; note?: string }) => request<OwnerPayoutSummary>('POST', adminPaths.ownerPayouts(), entry),
  removeOwnerPayout: (id: number) => request<OwnerPayoutSummary>('POST', `${adminPaths.ownerPayouts()}/${id}/remove`, {}),
  day: (date: string) => request<AdminDay>('GET', `/v1/accounts/me/admin/day?date=${date}`),
  series: (period: StatsPeriod) => request<{ period: StatsPeriod; rows: AdminSeriesRow[] }>('GET', adminPaths.series(period), undefined, keep),
  /** «Новые за …»: the owner's days `from`..`to`. */
  rangeStats: (from: string, to: string) => request<AdminRangeStats>('GET', adminPaths.rangeStats(from, to), undefined, keep),
  streamers: () => request<OwnerStreamers>('GET', '/v1/accounts/me/admin/streamers'),
  ads: (period: StatsPeriod) => request<AdminAds>('GET', adminPaths.ads(period), undefined, keep),
  streamerStats: (code: string, period: StatsPeriod) => request<OwnerStreamerStats>('GET', `/v1/accounts/me/admin/streamer-stats?code=${encodeURIComponent(code)}&period=${period}`),
  createStreamerInvite: (code: string) => request<CreatedStreamerInvite>('POST', '/v1/accounts/me/admin/streamer-invites', { code }),
  streamerSettings: () => request<AdminStreamerSettings>('GET', '/v1/accounts/me/admin/streamer-settings'),
  /** null: back to the common percent. */
  setStreamerPercent: (code: string, percent: number | null) => request<AdminStreamerSettings>('PUT', `/v1/accounts/me/admin/streamers/${encodeURIComponent(code)}/percent`, { percent }),
  setStreamerLink: (code: string, enabled: boolean) => request<AdminStreamerSettings>('PUT', `/v1/accounts/me/admin/streamers/${encodeURIComponent(code)}/link`, { enabled }),
  revokeStreamer: (code: string) => request<AdminStreamerSettings>('POST', `/v1/accounts/me/admin/streamers/${encodeURIComponent(code)}/revoke`),
  payouts: () => request<OwnerPayouts>('GET', '/v1/accounts/me/admin/payouts'),
  /** «Стримеры» → красный счётчик: сколько заявок на вывод ждут владельца сейчас. */
  payoutAttention: () => request<{ count: number }>('GET', '/v1/accounts/me/admin/payouts/attention'),
  decidePayout: (id: string, status: 'paid' | 'rejected', comment?: string) => request<OwnerPayout>('POST', '/v1/accounts/me/admin/payouts/decide', { id, status, ...(comment ? { comment } : {}) }),
  referrals: (search: string, sort: ReferralSort) => request<AdminReferrals>('GET', adminPaths.referrals(search, sort), undefined, keep),
  referrer: (id: string) => request<AdminReferrerDetail>('GET', `/v1/accounts/me/admin/referrals/${encodeURIComponent(id)}`),
  /** A reward held for the owner: confirmed (its days to the inviter) or not (owner, 24.11.2026, as «Платежи» → «Награды за друзей» on the site). */
  decideInviteReward: (id: number, decision: 'approve' | 'cancel', comment?: string) => request<unknown>('POST', `/v1/accounts/me/admin/invite-rewards/${id}/decide`, { decision, ...(comment ? { comment } : {}) }),
  bugReports: (status: BugReportStatus, limit = 100, offset = 0) => request<BugReportList>(
    'GET', adminPaths.bugReports(status, limit, offset), undefined, limit === 100 && offset === 0 ? keep : {},
  ),
  bugReport: (id: number) => request<{ report: BugReportDetail }>('GET', `/v1/accounts/me/admin/bug-reports/${id}`),
  bugReportImage: async (id: number, idx: number) => {
    const file = await request<{ mime: string; data: string }>('GET', `/v1/accounts/me/admin/bug-reports/${id}/files/${idx}/data`)
    return `data:${file.mime};base64,${file.data}`
  },
  rewardReport: (id: number, days: number) => request<{ report: BugReportDetail }>('POST', `/v1/accounts/me/admin/bug-reports/${id}/reward`, { days }),
  /** «Принять точку» (server/src/routes/bugReports.ts). */
  acceptPoint: (id: number) => request<{ report: BugReportDetail; days: number }>('POST', `/v1/accounts/me/admin/bug-reports/${id}/point`, {}),
  /** «Добавить» / «Скорректировать» (server/src/routes/bugReports.ts, src/shared/reportFix.ts). */
  fixReport: (id: number, adjust?: ReportFixAdjust) => request<{ report: BugReportDetail; days: number }>('POST', `/v1/accounts/me/admin/bug-reports/${id}/fix`, adjust ?? {}),
  supportThreads: (limit = 100, offset = 0) => request<AdminSupportThreads>(
    'GET', adminPaths.supportThreads(limit, offset), undefined, limit === 100 && offset === 0 ? keep : {},
  ),
  supportThread: (accountId: string) => request<AdminSupportDetail>('GET', `/v1/accounts/me/admin/support/threads/${encodeURIComponent(accountId)}`),
  /**
   * `reportId`: the answer is about that report of this player (shown in the chat as «Ответ на заявку №N»); `extra`: the
   * message it answers, or a sticker alone (owner, 07.11.2026).
   */
  supportReply: (accountId: string, text: string, images: SupportImageUpload[] = [], reportId?: number, extra: SupportSendExtra = {}) => request<{ message: AdminSupportMessage }>(
    'POST', `/v1/accounts/me/admin/support/threads/${encodeURIComponent(accountId)}/messages`,
    { text, images, ...(reportId ? { reportId } : {}), ...(extra.replyTo ? { replyTo: extra.replyTo } : {}), ...(extra.sticker ? { sticker: extra.sticker } : {}) },
  ),
  /** The owner's reaction on a message of the conversation: set (`on`) or taken back. */
  /** «Редактировать» (owner, 15.11.2026): new words for the owner's own message; the player sees only them. */
  supportEdit: (accountId: string, id: number, text: string) => request<{ message: AdminSupportMessage }>(
    'POST', `/v1/accounts/me/admin/support/threads/${encodeURIComponent(accountId)}/messages/${id}/edit`, { text },
  ),
  supportReact: (accountId: string, id: number, emoji: string, on: boolean) => request<{ message: AdminSupportMessage }>(
    'POST', `/v1/accounts/me/admin/support/threads/${encodeURIComponent(accountId)}/messages/${id}/reactions`, { emoji, on },
  ),
  supportImage: async (attachmentId: string) => {
    const file = await request<{ mime: string; data: string }>('GET', `/v1/accounts/me/admin/support/attachments/${encodeURIComponent(attachmentId)}`)
    return `data:${file.mime};base64,${file.data}`
  },
  /** «Стикеры»: the packs; every change answers them all as they are now. */
  stickerPacks: () => request<AdminStickerPacks>('GET', '/v1/accounts/me/admin/stickers'),
  createStickerPack: (name: string) => request<AdminStickerPacks & { pack: AdminStickerPack }>('POST', '/v1/accounts/me/admin/stickers/packs', { name }),
  /** «Переименовать», «Добавить» (`published` true: the apps show the pack) / «Убрать». */
  updateStickerPack: (id: string, change: { name?: string; published?: boolean }) => request<AdminStickerPacks>('PUT', `/v1/accounts/me/admin/stickers/packs/${encodeURIComponent(id)}`, change),
  deleteStickerPack: (id: string) => request<AdminStickerPacks>('DELETE', `/v1/accounts/me/admin/stickers/packs/${encodeURIComponent(id)}`),
  orderStickerPacks: (ids: string[]) => request<AdminStickerPacks>('POST', '/v1/accounts/me/admin/stickers/packs/order', { ids }),
  /** A sticker: a transparent PNG as base64 (src/admin/stickers/stickerRender.ts). */
  addSticker: (packId: string, data: string) => request<AdminStickerPacks & { sticker: AdminSticker }>('POST', `/v1/accounts/me/admin/stickers/packs/${encodeURIComponent(packId)}/stickers`, { data }),
  orderStickers: (packId: string, ids: string[]) => request<AdminStickerPacks>('POST', `/v1/accounts/me/admin/stickers/packs/${encodeURIComponent(packId)}/order`, { ids }),
  deleteSticker: (id: string) => request<AdminStickerPacks>('DELETE', `/v1/accounts/me/admin/stickers/${encodeURIComponent(id)}`),
  supportRead: (accountId: string) => request<void>('POST', `/v1/accounts/me/admin/support/threads/${encodeURIComponent(accountId)}/read`),
  /** «Найти по почте» (owner, 26.11.2026: «в чате нету функции найти пользователя по логину, ну по почте»): 2 letters at least. */
  supportSearch: (query: string) => request<{ users: AdminSupportSearchUser[] }>('GET', `/v1/accounts/me/admin/support/search?q=${encodeURIComponent(query.trim())}`),
  /** «Удалить сообщение» (owner, 26.11.2026): any one message of the conversation, gone for both sides. */
  supportDeleteMessage: (accountId: string, id: number) => request<void>('POST', `/v1/accounts/me/admin/support/threads/${encodeURIComponent(accountId)}/messages/${id}/delete`, {}),
  supportDelete: (accountId: string) => request<void>('DELETE', `/v1/accounts/me/admin/support/threads/${encodeURIComponent(accountId)}`),
}

/** Paid plans on this server use 30-day months (server/src/services/paymentStore.ts). */
export function monthsToDays(months: number) {
  return months * 30
}
