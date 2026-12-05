/**
 * The owner's «Админ-панель» on the website (services/adminStore.ts), mounted at `/v1/accounts` BEFORE the accounts and
 * payouts routers. Every route needs the session of an account listed in TARKOV_OWNER_EMAILS: 401 without a session,
 * 404 for everybody else (the routes do not reveal that they exist). Responses are `Cache-Control: no-store`.
 *
 *   GET  /me/admin/overview                          -> users, subscriptions, revenue (today / month / all), payouts
 *   GET  /me/admin/series?period=day|month|year      -> { period, rows: [{ period, registrations, payments, revenue,
 *                                                         plans: { 1m: { count, revenue }, … } }] }
 *   GET  /me/admin/ads?period=day|month|year         -> «Реклама»: { period, sources: [{ source, label, totals, rows, campaigns }] }
 *   GET  /me/admin/calendar?month=YYYY-MM            -> { month, today, days: [{ date, registrations, payments, revenue, plans }] }
 *   GET  /me/admin/day?date=YYYY-MM-DD               -> { date, totals, registrations, payments, grants, invites } (the calendar day window)
 *   GET  /me/admin/stats?from=YYYY-MM-DD&to=YYYY-MM-DD -> one aggregate for the owner app (AdminStore.stats; Bangkok
 *                                                       days, default the last 30): users, regions, countries,
 *                                                       subscriptions, payers, revenue, referrals, trial conversion
 *   GET  /me/admin/payments?from&to&dateField=created|paid&status&plan&provider&method&region&q&limit&offset
 *                                                    -> { payments, total, totals }
 *   GET  /me/admin/payments.csv?…same filters        -> text/csv (UTF-8 BOM, «;»)
 *   POST /me/admin/payments/:id/amount       { amount ₽ 0–1 000 000 (kopecks allowed), comment? ≤200 }
 *                                                    -> AdminPayment (streamer share recounted; audit payment.amount;
 *                                                       404 unknown payment, 409 archived payment)
 *   GET  /me/admin/owner-payouts                   -> «Учёт выплат» (services/ownerPayouts.ts): { sources: [{ source, label, gross,
 *                                                       fees, net, received, owed, payments }], total, entries }
 *   POST /me/admin/owner-payouts           { date YYYY-MM-DD, amount ₽ > 0, source: yookassa|bezebee|boosty|other, note? ≤200 }
 *                                                    -> the same summary (audit owner-payout.add)
 *   POST /me/admin/owner-payouts/:id/remove          -> the same summary (audit owner-payout.remove; 404 unknown)
 *   GET  /me/admin/users?q&filter&region&country&payRegion&payer&expiresBefore&registeredFrom&registeredTo&seenSince
 *                       &autopay&sort=created|paidUntil|lastSeen|payments&order=asc|desc&limit&offset
 *                                                    -> { users, total, regions: { all, cis, europe, other, none } }
 *                                                       (region: the country named at registration — СНГ / Европа /
 *                                                       Другие / Не указана; the counts ignore the chosen region)
 *   GET  /me/admin/users.csv?…same filters           -> text/csv (UTF-8 BOM, «;», at most 50 000 rows; audit users.export)
 *   POST /me/admin/users/bulk-grant  { ids: id[] ≤500 | filter: <users filters>, days 1–3650, reason, dryRun? }
 *                                                    -> { affected, sample, skipped, dryRun } (one audit entry
 *                                                       subscription.bulk-grant; 400 { code: 'too_many', affected })
 *   GET  /me/admin/users/:id                         -> { user, payments, grants }
 *   GET  /me/admin/users/:id/profile                 -> AccountProfile «Посмотреть профиль» (services/adminStore.ts):
 *                                                       account, subscription, origin, payments (first, by months and
 *                                                       plans, the list), grants, activity (apps, devices, online now),
 *                                                       referrals (friends brought and what they paid); 404 unknown id
 *   POST /me/admin/users/:id/grant           { days 1–3650, reason }   -> { user, payments, grants }
 *   POST /me/admin/users/:id/revoke          { days 1–3650, reason }   -> { user, payments, grants } (takes paid days off; 409 when none)
 *   POST /me/admin/users/:id/cancel-autopay                            -> { user, payments, grants } (an archived one is closed here only)
 *   POST /me/admin/bezebee/payments          { email, plan: '1m'|'3m'|'6m'|'12m', friend?: true, amount?: ₽ received, reference? }
 *                                            -> 201 { payment, user } «Подтвердить оплату BZB» (services/bezebee.ts): the months
 *                                            are added; the referral price spends the friend discount; 404/409/400 { error,
 *                                            code: unknown_email|no_country|region_mismatch|friend_without_referral|
 *                                            friend_plan|amount_required }
 *   POST /me/admin/bezebee/events/:id/dismiss -> { event } «Убрать»: a waiting BZB notification that is no payment leaves
 *                                            «Ждут привязки» (status ignored); 404/409 { error, code: not_found|not_waiting }
 *   PUT  /me/admin/bezebee/credentials       { apiToken?, webhookSecret?, mailUser?, mailPassword? } (blank keeps, null
 *                                            removes) -> status; a new mailbox / password is read at once
 *   POST /me/admin/bezebee/mail/check        -> { mail: { configured, user?, checkedAt?, error?, read } } «Проверить почту
 *                                            сейчас» (services/bezebeeMail.ts: BZB's sale letters, else every minute)
 *   POST /me/admin/users/:id/block           { reason? }               -> { user, … } (sessions revoked, login 403)
 *   POST /me/admin/users/:id/unblock                                   -> { user, … }
 *   POST /me/admin/users/:id/revoke-sessions                           -> { revoked, user, … }
 *   POST /me/admin/users/:id/eft-account/unbind                        -> { user, … } (the bound Escape from Tarkov account is freed)
 *   POST /me/admin/users/:id/bezebee         { allowed }               -> { user, … } BZB's CIS pages for an account from Russia
 *                                                                         (409 for any other country)
 *   POST /me/admin/users/:id/delete                                    -> { deleted: true } (as «Удалить аккаунт»; 409 owner / active autopay)
 *   POST /me/admin/users/:id/password-link                             -> { url, expiresAt } «Новый пароль»: a link for 48 hours
 *                                                                         where the player sets a new password himself
 *                                                                         (503 without e-mail codes on the server)
 *   POST /me/admin/users/:id/email           { email }                 -> { user, … } «Изменить e-mail» (a typo at registration):
 *                                                                         unconfirmed until a code reaches it; 400 bad
 *                                                                         address, 409 taken / an owner e-mail
 *   GET  /me/admin/streamer-settings                 -> { defaultPercent, streamers: [{ code, email, percent, custom, linkEnabled }] }
 *   PUT  /me/admin/streamers/:code/percent   { percent: 0–100 | null } -> streamer settings
 *   PUT  /me/admin/streamers/:code/link      { enabled: boolean }      -> streamer settings
 *   POST /me/admin/streamers/:code/revoke                              -> streamer settings (the account becomes a user)
 *   GET  /me/admin/sales-settings                    -> prices, plans, providers (no keys; editing stays in the desktop app)
 *   GET  /me/admin/audit?limit&offset                -> { entries, total }
 *   GET  /me/admin/online                            -> { online, pc, phone, android, ios, windowMinutes, at } («Онлайн сейчас»:
 *                                                       accounts in the PC or phone app within the window, services/presence.ts)
 *   GET  /me/admin/phones                            -> { users, phones, android, ios, online, at } («Телефоны»: phones
 *                                                       signed in by system, their accounts, who is in each app now)
 *
 *   GET  /me/admin/update-history                    -> { versions: [{ version, date, changes }] } («История обновлений»,
 *                                                       newest first: src/data/updateHistory.json, in no client bundle)
 *
 * Docs for the owner app: docs/codex/owner-admin-api.md.
 *
 * The owner's existing actions (streamer invites, payout decisions, payout limits; routes/accounts.ts, payouts.ts) are
 * written to the same audit log after they succeed. Rate limits are per owner account.
 */
import express from 'express'
import { BezebeeConfirmError, type BezebeePayments } from '../services/bezebee.js'
import type { BezebeeWebhooks } from '../services/bezebeeWebhook.js'
import type { BezebeeMailbox } from '../services/bezebeeMail.js'
import type { NextFunction, Request, Response } from 'express'
import { z } from 'zod'
import { AccountError, bearer, FixedWindowRateLimiter, type AccountStore } from '../services/accountStore.js'
import { BULK_GRANT_MAX, BulkGrantLimitError, userQueryDetails, type AdminStore, type PaymentFilter, type UserQuery } from '../services/adminStore.js'
import { PaymentError } from '../services/paymentStore.js'
import { OwnerPayoutLedger, PAYOUT_SOURCES } from '../services/ownerPayouts.js'
import type { PresenceTracker } from '../services/presence.js'
import UPDATE_HISTORY from '../../../src/data/updateHistory.json'

const DAY = /^\d{4}-\d{2}-\d{2}$/
/** YYYY-MM-DD that is a real date. */
const daySchema = z.string().regex(DAY).refine((day) => {
  const time = Date.parse(`${day}T00:00:00Z`)
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === day
}, 'date')
const pageSchema = z.object({
  limit: z.coerce.number().int().min(1).max(500).default(100),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
})
const paymentFilterSchema = z.object({
  from: z.string().regex(DAY).optional(),
  to: z.string().regex(DAY).optional(),
  status: z.enum(['pending', 'succeeded', 'canceled', 'refunded']).optional(),
  plan: z.enum(['1m', '3m', '6m', '12m']).optional(),
  q: z.string().trim().max(254).optional(),
  provider: z.enum(['yookassa', 'bezebee', 'archive']).optional(),
  method: z.string().trim().regex(/^[a-z][a-z0-9_]{0,31}$/).optional(),
  region: z.enum(['RU', 'CIS', 'WORLD', 'none']).optional(),
  dateField: z.enum(['created', 'paid']).default('created'),
})
/** The filters of «Пользователи» (the list, its CSV and the bulk grant's `filter`). */
const userFilterShape = {
  q: z.string().trim().max(254).default(''),
  filter: z.enum(['all', 'active', 'trial', 'inactive', 'streamers', 'blocked']).default('all'),
  region: z.enum(['all', 'russia', 'cis', 'world', 'europe', 'other', 'none']).default('all'),
  country: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/).optional(),
  payRegion: z.enum(['RU', 'CIS', 'WORLD', 'none']).optional(),
  payer: z.enum(['yes', 'no']).optional(),
  expiresBefore: daySchema.optional(),
  registeredFrom: daySchema.optional(),
  registeredTo: daySchema.optional(),
  seenSince: daySchema.optional(),
  autopay: z.enum(['yes', 'no']).optional(),
  sort: z.enum(['created', 'paidUntil', 'lastSeen', 'payments']).default('created'),
  order: z.enum(['asc', 'desc']).default('desc'),
}
const userQuerySchema = z.object(userFilterShape)
/** The bulk grant's filter: unknown keys are refused (a misspelt filter must never widen the grant to everybody). */
const bulkFilterSchema = z.object(userFilterShape).strict()
const bulkGrantSchema = z.object({
  ids: z.array(z.string().regex(/^[a-f0-9]{24}$/)).min(1).max(10_000).optional(),
  filter: bulkFilterSchema.optional(),
  days: z.number().int().min(1).max(3650),
  reason: z.string().trim().min(3).max(200),
  dryRun: z.boolean().default(false),
}).strict().refine((input) => (input.ids === undefined) !== (input.filter === undefined), { message: 'ids or filter' })
const statsSchema = z.object({ from: daySchema.optional(), to: daySchema.optional() })
const periodSchema = z.object({ period: z.enum(['day', 'month', 'year']).default('day') })
const onlineSchema = z.object({ days: z.coerce.number().int().min(1).max(90).default(30) })
const idSchema = z.string().regex(/^[a-f0-9]{24}$/)
const codeSchema = z.string().trim().regex(/^[A-Za-z0-9_-]{3,24}$/).transform((code) => code.toUpperCase())
const grantSchema = z.object({ days: z.number().int().min(1).max(3650), reason: z.string().trim().min(3).max(200) })
const blockSchema = z.object({ reason: z.string().trim().max(200).optional() })
const percentSchema = z.object({ percent: z.number().min(0).max(100).nullable() })
const linkSchema = z.object({ enabled: z.boolean() })
const bezebeeCredentialsSchema = z.object({
  apiToken: z.string().trim().max(512).nullable().optional(),
  webhookSecret: z.string().trim().max(512).nullable().optional(),
  // The project mailbox with BZB's sale letters and its app password (services/bezebeeMail.ts).
  mailUser: z.union([z.literal(''), z.string().trim().email().max(254)]).nullable().optional(),
  mailPassword: z.string().trim().max(128).nullable().optional(),
})
const bezebeeEventsSchema = z.object({ status: z.enum(['confirmed', 'unmatched', 'ignored', 'unverified', 'duplicate']).optional() })
const bezebeePaymentSchema = z.object({
  email: z.string().trim().min(3).max(254),
  plan: z.enum(['1m', '3m', '6m', '12m']),
  friend: z.boolean().optional(),
  amount: z.number().finite().min(0).max(1_000_000).optional(),
  reference: z.string().trim().max(120).optional().transform((value) => value || undefined),
  noDays: z.boolean().optional(),
}).strict()

/** Existing owner routes whose successful calls go to the audit log too. Only validated, non-secret fields are kept. */
const AUDITED: Array<{ method: string; path: string; action: 'streamer.invite' | 'payout.decide'; describe: (body: Record<string, unknown>) => { target?: string; details?: Record<string, unknown> } }> = [
  { method: 'POST', path: '/me/admin/streamer-invites', action: 'streamer.invite', describe: (body) => ({ target: String(body.code ?? '').trim().toUpperCase().slice(0, 24) }) },
  { method: 'POST', path: '/me/admin/payouts/decide', action: 'payout.decide', describe: (body) => ({ target: String(body.id ?? '').slice(0, 24), details: { status: String(body.status ?? '').slice(0, 10), ...(typeof body.comment === 'string' && body.comment ? { comment: body.comment.slice(0, 200) } : {}) } }) },
]

/** «Новый пароль»: a reset code made for a link (EmailAuthService.passwordLink). */
export type PasswordLinkMaker = (accountId: string) => { email: string; challengeId: string; code: string; expiresAt: number }

export function createOwnerAdminRouter(accounts: AccountStore, admin: AdminStore, presence?: PresenceTracker, bezebee?: BezebeePayments, bezebeeWebhooks?: BezebeeWebhooks, bezebeeMailbox?: BezebeeMailbox, passwordLink?: PasswordLinkMaker) {
  const router = express.Router()
  const readLimiter = new FixedWindowRateLimiter(240, 60 * 1000)
  const writeLimiter = new FixedWindowRateLimiter(30, 60 * 1000)
  const exportLimiter = new FixedWindowRateLimiter(10, 60 * 1000)

  /** The owner's e-mail for the session, or undefined (the request then falls through to 401/404). */
  const ownerOf = (req: Request) => {
    const id = accounts.authenticate(bearer(req.get('authorization')))
    if (!id) return { id: undefined, email: undefined }
    return { id, email: accounts.isOwner(id) ? accounts.emailOf(id) : undefined }
  }

  // Audit of the owner's older actions: logged once they have succeeded (status < 300). The path as the routes match it
  // (any letter case, a trailing slash): another spelling must not run the action unlogged.
  router.use((req: Request, res: Response, next: NextFunction) => {
    const path = req.path.toLowerCase().replace(/\/+$/, '')
    const audited = AUDITED.find((entry) => entry.method === req.method && entry.path === path)
    if (!audited) { next(); return }
    const body = req.body && typeof req.body === 'object' ? req.body as Record<string, unknown> : {}
    const { email } = ownerOf(req)
    if (email) res.on('finish', () => { if (res.statusCode < 300) { try { const { target, details } = audited.describe(body); admin.audit(email, audited.action, target, details) } catch { /* the action itself already succeeded */ } } })
    next()
  })

  type Handler = (req: Request, res: Response, actor: string) => unknown
  const owner = (kind: 'read' | 'write' | 'export', run: Handler) => async (req: Request, res: Response) => {
    res.set('Cache-Control', 'no-store')
    try {
      const { id, email } = ownerOf(req)
      if (!id) { res.status(401).json({ error: 'Требуется вход в аккаунт' }); return }
      if (!email) { res.status(404).json({ error: 'Не найдено' }); return }
      const limiter = kind === 'read' ? readLimiter : kind === 'write' ? writeLimiter : exportLimiter
      const retry = limiter.hit(`${kind}:${id}`)
      if (retry) { res.set('Retry-After', String(retry)).status(429).json({ error: 'Слишком много запросов. Подождите минуту.' }); return }
      await run(req, res, email)
    } catch (error) {
      if (error instanceof AccountError || error instanceof PaymentError) { res.status(error.status).json({ error: error.message }); return }
      if (error instanceof z.ZodError) { res.status(400).json({ error: 'Некорректные данные запроса' }); return }
      throw error
    }
  }

  const paymentFilter = (req: Request): PaymentFilter => {
    const filter = paymentFilterSchema.parse(req.query)
    if (filter.from && filter.to && filter.from > filter.to) throw new AccountError(400, 'Начало периода позже конца')
    return { ...filter, q: filter.q || undefined, dateField: filter.dateField === 'paid' ? 'paid' : undefined }
  }
  const toUserQuery = (input: z.infer<typeof userQuerySchema>): UserQuery => {
    if (input.registeredFrom && input.registeredTo && input.registeredFrom > input.registeredTo) throw new AccountError(400, 'Начало периода позже конца')
    return Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined)) as UserQuery
  }

  router.get('/me/admin/stats', owner('read', (req, res) => {
    const { from, to } = statsSchema.parse(req.query)
    res.json(admin.stats(from, to))
  }))

  router.get('/me/admin/overview', owner('read', (_req, res) => { res.json(admin.overview()) }))
  router.get('/me/admin/update-history', owner('read', (_req, res) => { res.json({ versions: UPDATE_HISTORY }) }))
  router.get('/me/admin/online-stats', owner('read', (req, res) => {
    const { days } = onlineSchema.parse(req.query)
    res.json(admin.onlineStats(days))
  }))
  router.get('/me/admin/series', owner('read', (req, res) => {
    const { period } = periodSchema.parse(req.query)
    res.json({ period, rows: admin.series(period) })
  }))
  router.get('/me/admin/ads', owner('read', (req, res) => {
    const { period } = periodSchema.parse(req.query)
    res.json(admin.adSources(period))
  }))

  router.post('/me/admin/payments/:id/refunded', owner('write', (req, res, actor) => {
    res.json(admin.markRefunded(actor, z.string().regex(/^[a-f0-9]{24}$/).parse(req.params.id)))
  }))
  router.post('/me/admin/payments/:id/amount', owner('write', (req, res, actor) => {
    const id = z.string().regex(/^[a-f0-9]{24}$/).parse(req.params.id)
    const { amount, comment } = z.object({
      amount: z.number().finite().min(0).max(1_000_000).refine((value) => Math.abs(Math.round(value * 100) - value * 100) < 1e-6, 'At most two decimals'),
      comment: z.string().max(200).optional(),
    }).strict().parse(req.body)
    res.json(admin.setPaymentAmount(actor, id, amount, comment))
  }))
  router.get('/me/admin/calendar', owner('read', (req, res) => {
    const { month } = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) }).parse(req.query)
    res.json(admin.calendar(month))
  }))
  router.get('/me/admin/day', owner('read', (req, res) => {
    const { date } = z.object({ date: z.string().regex(DAY) }).parse(req.query)
    if (Number.isNaN(Date.parse(`${date}T00:00:00Z`))) throw new AccountError(400, 'Некорректная дата')
    res.json(admin.day(date))
  }))

  router.get('/me/admin/payments', owner('read', (req, res) => {
    const { limit, offset } = pageSchema.parse(req.query)
    res.json(admin.paymentList(paymentFilter(req), limit, offset))
  }))
  router.get('/me/admin/payments.csv', owner('export', (req, res, actor) => {
    const filter = paymentFilter(req)
    const { csv, rows } = admin.paymentsCsv(filter)
    admin.audit(actor, 'payments.export', undefined, { rows, ...Object.fromEntries(Object.entries(filter).filter(([, value]) => value !== undefined)) })
    res.set('Content-Type', 'text/csv; charset=utf-8')
    res.set('Content-Disposition', `attachment; filename="raidos-payments-${new Date().toISOString().slice(0, 10)}.csv"`)
    res.send(csv)
  }))

  // «Учёт выплат» (owner, 05.12.2026): the payouts that reached the owner's card against what the payment services owe him.
  const payoutLedger = new OwnerPayoutLedger(accounts.database)
  const payoutSchema = z.object({
    date: z.string().regex(DAY),
    amount: z.number().positive().max(100_000_000),
    source: z.enum(PAYOUT_SOURCES),
    note: z.string().max(200).optional(),
  })
  router.get('/me/admin/owner-payouts', owner('read', (_req, res) => { res.json(payoutLedger.summary()) }))
  router.post('/me/admin/owner-payouts', owner('write', (req, res, actor) => {
    const input = payoutSchema.parse(req.body)
    if (Number.isNaN(Date.parse(`${input.date}T00:00:00Z`))) throw new AccountError(400, 'Некорректная дата')
    payoutLedger.add(actor, input)
    admin.audit(actor, 'owner-payout.add', undefined, { date: input.date, amount: input.amount, source: input.source })
    res.status(201).json(payoutLedger.summary())
  }))
  router.post('/me/admin/owner-payouts/:id/remove', owner('write', (req, res, actor) => {
    const id = z.coerce.number().int().positive().parse(req.params.id)
    if (!payoutLedger.remove(id)) throw new AccountError(404, 'Запись не найдена')
    admin.audit(actor, 'owner-payout.remove', undefined, { id })
    res.json(payoutLedger.summary())
  }))

  router.get('/me/admin/users', owner('read', (req, res) => {
    const query = toUserQuery(userQuerySchema.parse(req.query))
    const { limit, offset } = pageSchema.parse(req.query)
    res.json(admin.userList(query, limit, offset))
  }))
  router.get('/me/admin/users.csv', owner('export', (req, res, actor) => {
    const query = toUserQuery(userQuerySchema.parse(req.query))
    const { csv, rows } = admin.usersCsv(query)
    admin.audit(actor, 'users.export', undefined, { rows, ...userQueryDetails(query) })
    res.set('Content-Type', 'text/csv; charset=utf-8')
    res.set('Content-Disposition', `attachment; filename="raidos-users-${new Date().toISOString().slice(0, 10)}.csv"`)
    res.send(csv)
  }))
  router.post('/me/admin/users/bulk-grant', owner('write', (req, res, actor) => {
    const input = bulkGrantSchema.parse(req.body)
    try {
      res.json(admin.bulkGrant(actor, {
        ...(input.ids ? { ids: input.ids } : { query: toUserQuery(input.filter!) }),
        days: input.days, reason: input.reason, dryRun: input.dryRun,
      }))
    } catch (error) {
      if (error instanceof BulkGrantLimitError) { res.status(400).json({ error: error.message, code: 'too_many', affected: error.affected, max: BULK_GRANT_MAX }); return }
      throw error
    }
  }))
  router.get('/me/admin/users/:id', owner('read', (req, res) => { res.json(admin.user(idSchema.parse(req.params.id))) }))
  // «Посмотреть профиль» from the chat (owner, 24.11.2026): the whole account in one answer, with «в приложении сейчас».
  router.get('/me/admin/users/:id/profile', owner('read', (req, res) => {
    const id = idSchema.parse(req.params.id)
    res.json(admin.profile(id, presence?.of(id)))
  }))
  router.post('/me/admin/users/:id/grant', owner('write', (req, res, actor) => {
    const { days, reason } = grantSchema.parse(req.body)
    res.json(admin.grant(actor, idSchema.parse(req.params.id), days, reason))
  }))
  router.post('/me/admin/users/:id/revoke', owner('write', (req, res, actor) => {
    const { days, reason } = grantSchema.parse(req.body)
    res.json(admin.revoke(actor, idSchema.parse(req.params.id), days, reason))
  }))
  router.post('/me/admin/bezebee/payments', owner('write', (req, res, actor) => {
    if (!bezebee) throw new AccountError(503, 'Оплата через BZB не подключена')
    const input = bezebeePaymentSchema.parse(req.body)
    try {
      const done = bezebee.confirm(actor, input)
      admin.audit(actor, 'payment.bezebee-confirm', accounts.emailOf(done.accountId), { paymentId: done.payment.id, plan: input.plan, region: done.region, ...(input.friend ? { friend: true } : {}), amount: done.payment.amount, ...(input.reference ? { reference: input.reference } : {}), ...(input.noDays ? { noDays: true } : {}) })
      res.status(201).json({ payment: done.payment, user: admin.user(done.accountId).user })
    } catch (error) {
      if (error instanceof BezebeeConfirmError) { res.status(error.status).json({ error: error.message, code: error.code }); return }
      throw error
    }
  }))
  // BZB notifications (services/bezebeeWebhook.ts): the key and the signing secret the owner pastes, the notifications
  // received, and «Привязать к аккаунту» for one that could not be matched (Telegram only, another e-mail…).
  const needWebhooks = () => { if (!bezebeeWebhooks) throw new AccountError(503, 'Оплата через BZB не подключена'); return bezebeeWebhooks }
  const webhookUrl = (req: Request) => `${req.protocol}://${req.get('host') ?? 'raidos.app'}/v1/payments/bezebee/webhook`
  const mailStatus = () => (bezebeeMailbox ? { mail: bezebeeMailbox.status() } : {})
  const changed = (value: string | null | undefined) => (value === null ? 'removed' : value ? 'set' : 'kept')
  router.get('/me/admin/bezebee/status', owner('read', (req, res) => {
    res.json({ ...needWebhooks().status(), ...mailStatus(), webhookUrl: webhookUrl(req) })
  }))
  router.put('/me/admin/bezebee/credentials', owner('write', async (req, res, actor) => {
    const input = bezebeeCredentialsSchema.parse(req.body)
    const { mailUser, ...keys } = input
    const status = needWebhooks().saveCredentials({ ...keys, ...(mailUser !== undefined ? { mailUser: mailUser === '' ? null : mailUser } : {}) })
    admin.audit(actor, 'bezebee.credentials', 'BZB', { apiToken: changed(input.apiToken), webhookSecret: changed(input.webhookSecret), mailUser: changed(mailUser), mailPassword: changed(input.mailPassword) })
    // A new mailbox or password: the reading starts over (the first look back) and is checked at once.
    if (bezebeeMailbox && (mailUser !== undefined || input.mailPassword !== undefined)) {
      bezebeeMailbox.reset()
      await bezebeeMailbox.check()
    }
    res.json({ ...status, ...mailStatus(), webhookUrl: webhookUrl(req) })
  }))
  // «Проверить почту сейчас»: the mailbox read at once (else every minute).
  router.post('/me/admin/bezebee/mail/check', owner('write', async (_req, res) => {
    if (!bezebeeMailbox) throw new AccountError(503, 'Оплата через BZB не подключена')
    res.json({ mail: await bezebeeMailbox.check() })
  }))
  router.get('/me/admin/bezebee/events', owner('read', (req, res) => {
    const { status } = bezebeeEventsSchema.parse(req.query)
    const { limit, offset } = pageSchema.parse(req.query)
    res.json(needWebhooks().list({ ...(status ? { status } : {}), limit, offset }))
  }))
  router.get('/me/admin/bezebee/events/:id/payload', owner('read', (req, res) => {
    const payload = needWebhooks().payload(Number(req.params.id))
    if (payload === undefined) { res.status(404).json({ error: 'Уведомление не найдено' }); return }
    res.json({ payload })
  }))
  router.post('/me/admin/bezebee/events/:id/attach', owner('write', (req, res, actor) => {
    const { email } = z.object({ email: z.string().trim().email().max(254) }).parse(req.body)
    try {
      const done = needWebhooks().attach(Number(req.params.id), email, actor)
      admin.audit(actor, 'payment.bezebee-attach', email, { event: Number(req.params.id), paymentId: done.paymentId })
      res.json({ event: done.event, user: admin.user(done.accountId).user })
    } catch (error) {
      if (error instanceof BezebeeConfirmError) { res.status(error.status).json({ error: error.message, code: error.code }); return }
      throw error
    }
  }))
  router.post('/me/admin/bezebee/events/:id/dismiss', owner('write', (req, res, actor) => {
    try {
      const event = needWebhooks().dismiss(Number(req.params.id))
      admin.audit(actor, 'bezebee.dismiss', 'BZB', { event: event.id })
      res.json({ event })
    } catch (error) {
      if (error instanceof BezebeeConfirmError) { res.status(error.status).json({ error: error.message, code: error.code }); return }
      throw error
    }
  }))
  router.post('/me/admin/users/:id/cancel-autopay', owner('write', async (req, res, actor) => { res.json(await admin.cancelAutopay(actor, idSchema.parse(req.params.id))) }))
  router.post('/me/admin/users/:id/block', owner('write', (req, res, actor) => {
    const { reason } = blockSchema.parse(req.body ?? {})
    res.json(admin.setBlocked(actor, idSchema.parse(req.params.id), true, reason || undefined))
  }))
  router.post('/me/admin/users/:id/unblock', owner('write', (req, res, actor) => { res.json(admin.setBlocked(actor, idSchema.parse(req.params.id), false)) }))
  router.post('/me/admin/users/:id/revoke-sessions', owner('write', (req, res, actor) => { res.json(admin.revokeSessions(actor, idSchema.parse(req.params.id))) }))
  router.post('/me/admin/users/:id/eft-account/unbind', owner('write', (req, res, actor) => { res.json(admin.unbindEftAccount(actor, idSchema.parse(req.params.id))) }))
  router.post('/me/admin/users/:id/bezebee', owner('write', (req, res, actor) => {
    const { allowed } = z.object({ allowed: z.boolean() }).parse(req.body)
    res.json(admin.setBezebeeAllowed(actor, idSchema.parse(req.params.id), allowed))
  }))
  // «Срок скрыт» (owner, 27.11.2026): the player's views say «Подписка активна» without the end; a streamer gets a term.
  router.post('/me/admin/users/:id/term-hidden', owner('write', (req, res, actor) => {
    const { hidden } = z.object({ hidden: z.boolean() }).parse(req.body)
    res.json(admin.setTermHidden(actor, idSchema.parse(req.params.id), hidden))
  }))
  router.post('/me/admin/users/:id/delete', owner('write', (req, res, actor) => { res.json(admin.deleteUser(actor, idSchema.parse(req.params.id))) }))
  // «Новый пароль» (owner, 26.11.2026): the link is copied for the owner to send; the player sets the password himself.
  router.post('/me/admin/users/:id/password-link', owner('write', (req, res, actor) => {
    const id = idSchema.parse(req.params.id)
    if (!passwordLink) throw new AccountError(503, 'На сервере не настроена почта для кодов: ссылку сделать нельзя')
    // Never for the owner's own account (security review, 27.11.2026): his password changes only by his own hand.
    if (accounts.isOwner(id)) throw new AccountError(403, 'Для аккаунта владельца ссылку не делаем: свой пароль владелец меняет сам')
    const link = passwordLink(id)
    admin.audit(actor, 'account.password-link', link.email, { until: new Date(link.expiresAt).toISOString() })
    const site = (process.env.TARKOV_PUBLIC_URL || 'https://raidos.app').replace(/\/$/, '')
    res.json({ url: `${site}/reset#link=${link.challengeId}.${link.code}`, expiresAt: new Date(link.expiresAt).toISOString() })
  }))
  router.post('/me/admin/users/:id/email', owner('write', (req, res, actor) => {
    const { email } = z.object({ email: z.string().trim().max(254) }).parse(req.body)
    res.json(admin.changeEmail(actor, idSchema.parse(req.params.id), email))
  }))

  router.get('/me/admin/streamer-settings', owner('read', (_req, res) => { res.json(admin.streamerSettings()) }))
  router.put('/me/admin/streamers/:code/percent', owner('write', (req, res, actor) => {
    const { percent } = percentSchema.parse(req.body)
    res.json(admin.setStreamerPercent(actor, codeSchema.parse(req.params.code), percent))
  }))
  router.put('/me/admin/streamers/:code/link', owner('write', (req, res, actor) => {
    const { enabled } = linkSchema.parse(req.body)
    res.json(admin.setStreamerLink(actor, codeSchema.parse(req.params.code), enabled))
  }))
  router.post('/me/admin/streamers/:code/revoke', owner('write', (req, res, actor) => { res.json(admin.revokeStreamer(actor, codeSchema.parse(req.params.code))) }))

  // «Онлайн сейчас» (owner, 14.10.2026): the owner app reads it every ~45 s under «Ваши предложения», the website's
  // admin panel at its top. In memory, nothing personal: just the counts.
  router.get('/me/admin/online', owner('read', (_req, res) => {
    if (!presence) throw new AccountError(404, 'Не найдено')
    res.json(presence.count())
  }))
  // «Телефоны» (owner, 23.11.2026): the users, the phones signed in on Android and iPhone, and who is in each app now.
  router.get('/me/admin/phones', owner('read', (_req, res) => {
    const now = presence?.count()
    const stats = admin.phoneStats()
    res.json({
      ...stats,
      android: { ...stats.android, online: now?.android ?? 0 },
      ios: { ...stats.ios, online: now?.ios ?? 0 },
      online: { phone: now?.phone ?? 0, pc: now?.pc ?? 0, all: now?.online ?? 0, windowMinutes: now?.windowMinutes ?? 0 },
      at: now?.at ?? new Date().toISOString(),
    })
  }))

  router.get('/me/admin/sales-settings', owner('read', (_req, res) => { res.json(admin.salesSettings()) }))
  router.get('/me/admin/audit', owner('read', (req, res) => {
    const { limit, offset } = pageSchema.parse(req.query)
    res.json(admin.auditLog(limit, offset))
  }))

  return router
}
