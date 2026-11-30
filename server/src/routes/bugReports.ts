/**
 * «Сообщить об ошибке» and «Ваши предложения» (services/bugReportStore.ts): one endpoint, `kind` tells them apart.
 *
 *   POST /v1/bug-reports  { kind?: 'bug' | 'idea', category?, quest?, topic, description, appVersion?, platform?, screenshots?: [{ data: base64 }] }
 *        -> 201 { id, createdAt }. `kind` is 'bug' when not given (apps before 13.10.2026). `category`: what the bug is
 *        about (src/shared/reportCategories.ts); `quest` (category «Квест»): { questId, issue, mode?, mapId?, markerId?,
 *        objectiveId?, stageIndex?, point?: { x, z, floor? }, pointNote?, questNote? } — a quest correction the player
 *        proposes (owner, 13.10.2026); with it the description may be empty.
 *        `suggest` (kind 'idea' only, «Добавить точку», owner 10.11.2026): { icon, name, mapId, floor?, itemId?, questId?,
 *        mode?, shot } — a map point the player proposes (src/shared/pointSuggestion.ts). `shot` is the name of the game
 *        screenshot sent with it: the point's place is read from that name here, never taken from the app; 400 without a
 *        screenshot or without coordinates in the name. With it the description may be empty too.
 *        Signed-in accounts only (Bearer). Up to 5 screenshots, PNG / JPEG / WEBP by magic bytes, ≤ 5 MB each,
 *        ≤ 25 MB together. 5 reports per hour per account and per IP (an IPv6 /64 counts as one address). At most
 *        MAX_CONCURRENT_UPLOADS bodies are read at a time (503 + Retry-After past that). Screenshots past the global
 *        storage quota: 507 (text-only reports still go through); see services/bugReportStore.ts for retention.
 *
 * Owner only (TARKOV_OWNER_EMAILS with a confirmed e-mail): 401 without a session, 404 for everybody else.
 *   GET  /v1/accounts/me/admin/bug-reports?status=open|closed&kind=bug|idea&limit&offset
 *        -> { reports, total, counts: { open, closed } (of that kind), kinds: { bug, idea } (open ones) }; a report
 *        carries its author's `accountId` and `email` until the account is deleted: «Открыть чат» on the report in the
 *        owner app writes to that account (routes/supportChat.ts)
 *   GET  /v1/accounts/me/admin/bug-reports/table?view=active|working|closed&limit&offset -> { rows, total, counts: { active, closed,
 *        awaiting }, agentSeenAt? }: «Отчёты», the owner's one table of reports and ideas (src/shared/reportWork.ts), with
 *        the texts, what Claude drew from them, the plan and the status; the newest number first
 *   POST /v1/accounts/me/admin/bug-reports/:id/work  { action: take | implemented | reject | already | explain | reopen | approve, plan? } -> { report } the
 *        owner's buttons (audit: bug.work); the player hears only of `take` and `implemented`; `explain` (a bug only, 409 on an idea)
 *        closes it as «Разъяснено» without a word, the owner answers in the support chat. «approve» is the only thing that ever gives a report to Claude, with the plan
 *        sent or the one stored; 400 without a plan, 409 when the report no longer stands where it did. The release that
 *        lists a report presses «Готово» itself (`workReport`, services/releaseReports.ts)
 *   POST /v1/accounts/me/admin/bug-reports/:id/plan  { plan }             -> { report } the owner corrects the plan
 *   GET  /v1/accounts/me/admin/bug-reports/:id                            -> { report } (description, file metadata)
 *   GET  /v1/accounts/me/admin/bug-reports/:id/files/:idx                 -> the image bytes (inline, no-store, nosniff)
 *   GET  /v1/accounts/me/admin/bug-reports/:id/files/:idx/data            -> { mime, data: base64 } (the owner app's gateway
 *        forwards JSON only)
 *   GET  /v1/accounts/me/admin/requests/events?since=<version>            -> { version, open, unreadChats, stamp, latest } long
 *        polling (~25 s): «Отчёты» moves the moment a report arrives or the owner acts, or a player writes to «Чат с
 *        поддержкой» (`unreadChats`: conversations with unseen messages, routes/supportChat.ts). `open`: reports that wait
 *        for the owner; `stamp`: moves when Claude's script wrote something, seen at the next answer; `latest`: the newest number
 *   POST /v1/accounts/me/admin/bug-reports/:id/status  { status }         -> { report } (audit: bug.status)
 *   POST /v1/accounts/me/admin/bug-reports/:id/reward  { days 1–365 }     -> { report } subscription days for the reporter
 *        («Нашёл баг или ошибку? +1 день», owner 11.10.2026): granted like «Выдать подписку» with the reason
 *        «Отчёт об ошибке №N» («Предложение №N» for an idea) and added to the report's reward_days (audit: bug.reward);
 *        409 when the account is gone.
 *   POST /v1/accounts/me/admin/bug-reports/:id/point                      -> { report, days } «Принять точку»: the
 *        proposed point goes on the map (a quest point override, routes/questPoints.ts), the report closes as «Готово»,
 *        the player hears of it and gets POINT_SUGGESTION_REWARD_DAYS (reason «Точка на карте №N», audit: bug.point).
 *        409 when the report carries no point, the point was accepted already, the report is closed, or the same point
 *        already stands on the map («При условии, что этой точки нет на карте»).
 *   POST /v1/accounts/me/admin/bug-reports/:id/mail                       -> { report } sends the report's PDF to the
 *        owner's mailbox again (audit: bug.mail); 503 when e-mail is not configured.
 *
 * Every new report goes to the owner's mailbox as a PDF (services/bugReportMail.ts, TARKOV_BUG_REPORT_EMAIL), in the
 * background: the player's answer never waits for it, and a failure is kept on the report for the admin panel.
 *
 * Mounted in app.ts BEFORE the global `express.json({ limit: '1mb' })`: the upload has its own JSON parser with a
 * limit that fits 25 MB of screenshots in base64; the other routes parse at most a few kilobytes.
 */
import express from 'express'
import type { Request, Response } from 'express'
import { z } from 'zod'
import { bearer, FixedWindowRateLimiter, type AccountStore } from '../services/accountStore.js'
import { BUG_REPORT_LIMITS, BugReportError, STORAGE_FULL_MESSAGE, type BugReportStore, type BugReportView, type ReportKind } from '../services/bugReportStore.js'
import { ipRateKey } from '../services/securityGuard.js'
import type { MapUpdates } from './mapUpdates.js'
import { QUEST_ISSUES, REPORT_CATEGORIES, REPORT_MODES } from '../../../src/shared/reportCategories.js'
import { REPORT_TEXT_LIMITS, REPORT_WORK_ACTION_IDS, REPORT_WORK_CLOSED, type ReportWorkAction } from '../../../src/shared/reportWork.js'
import { POINT_SUGGESTION_ICONS, POINT_SUGGESTION_NAME_MAX, POINT_SUGGESTION_REWARD_DAYS, POINT_SUGGESTION_SHOT_MAX, pointSuggestionNeeds, samePlacedPoint, type PointSuggestion } from '../../../src/shared/pointSuggestion.js'
import { QUEST_POINT_ITEM_ID } from '../../../src/shared/questPointConstructor.js'
import { parseScreenshotPosition } from '../../../src/overlay/screenshotPosition.js'
import type { QuestPointStore } from '../services/questPointStore.js'

/** Base64 of 25 MB is ~33.4 MB; the topic, description and JSON around it fit in the rest. */
export const BUG_REPORT_BODY_LIMIT = '36mb'
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/
const DATA_URL_PREFIX = /^data:image\/(?:png|jpeg|webp);base64,/

const kindSchema = z.enum(['bug', 'idea'])
const ident = z.string().trim().regex(/^[A-Za-z0-9_.:-]{1,200}$/)
/** Game metres; the largest maps are well within ±2000. */
const metres = z.number().finite().min(-5000).max(5000)
const questSchema = z.object({
  questId: ident,
  issue: z.enum(QUEST_ISSUES),
  mode: z.enum(REPORT_MODES).optional(),
  mapId: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9_-]{0,39}$/).optional(),
  markerId: ident.optional(),
  objectiveId: ident.optional(),
  stageIndex: z.number().int().min(0).max(200).optional(),
  point: z.object({ x: metres, z: metres, floor: z.string().trim().min(1).max(40).optional() }).optional(),
  pointNote: z.string().trim().max(300).optional().transform((value) => value || undefined),
  questNote: z.string().trim().max(1000).optional().transform((value) => value || undefined),
}).refine((quest) => !quest.point || quest.mapId, { message: 'A proposed point needs its map' })
/** «Добавить точку»: what the player chose. Where the point stands is read from `shot`, the screenshot's name. */
const suggestSchema = z.object({
  icon: z.enum(POINT_SUGGESTION_ICONS),
  name: z.string().trim().min(1).max(POINT_SUGGESTION_NAME_MAX),
  mapId: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9_-]{0,39}$/),
  floor: z.string().trim().min(1).max(40).optional(),
  itemId: z.string().regex(QUEST_POINT_ITEM_ID).optional(),
  questId: ident.optional(),
  mode: z.enum(REPORT_MODES).optional(),
  shot: z.string().trim().min(1).max(POINT_SUGGESTION_SHOT_MAX),
})
const uploadSchema = z.object({
  kind: kindSchema.default('bug'),
  category: z.enum(REPORT_CATEGORIES).optional(),
  quest: questSchema.optional(),
  suggest: suggestSchema.optional(),
  topic: z.string().trim().min(1).max(BUG_REPORT_LIMITS.topic),
  // A quest correction may be the whole report (a proposed point and notes): its description may stay empty.
  description: z.string().trim().max(BUG_REPORT_LIMITS.description).default(''),
  appVersion: z.string().trim().max(80).default(''),
  platform: z.string().trim().max(160).default(''),
  screenshots: z.array(z.object({ data: z.string().max(Math.ceil(BUG_REPORT_LIMITS.fileBytes / 3) * 4 + 64) })).max(20).default([]),
}).refine((report) => report.description.length > 0 || report.quest || report.suggest, { message: 'Describe the problem' })
const eventsSchema = z.object({ since: z.string().regex(/^\d{1,16}$/).optional() })
const pageSchema = z.object({
  status: z.enum(['open', 'closed']).optional(),
  kind: kindSchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
})
const idSchema = z.coerce.number().int().min(1).max(Number.MAX_SAFE_INTEGER)
const idxSchema = z.coerce.number().int().min(0).max(BUG_REPORT_LIMITS.files - 1)
const statusSchema = z.object({ status: z.enum(['open', 'closed']) })
const rewardSchema = z.object({ days: z.number().int().min(1).max(365) })
const tableSchema = z.object({
  view: z.enum(['active', 'working', 'closed']).default('active'),
  limit: z.coerce.number().int().min(1).max(200).default(100),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
})
// Generous before trimming; the store counts the text itself.
const planText = z.string().max(REPORT_TEXT_LIMITS.plan * 2)
const workSchema = z.object({ action: z.enum(REPORT_WORK_ACTION_IDS), plan: planText.optional() })
const planSchema = z.object({ plan: planText })

export type BugReportAudit = (actor: string, action: 'bug.status' | 'bug.reward' | 'bug.mail' | 'bug.work' | 'bug.point', target: string, details: Record<string, unknown>) => void
/** Sends a report's PDF to the owner (services/bugReportMail.ts). */
export interface BugReportMail {
  readonly enabled: boolean
  /** In the background, one after another (a new report). */
  queue(id: number): void
  /** Now; resolves with the report as it is afterwards (mailed or the error). */
  send(id: number): Promise<unknown>
}
/** Grants subscription days to an account (AdminStore.grant). */
export type GrantDays = (actor: string, accountId: string, days: number, reason: string) => void
export interface BugReportLimits { perAccount: number; perIp: number; windowMs: number }
export const BUG_REPORT_RATE_LIMITS: BugReportLimits = { perAccount: 5, perIp: 5, windowMs: 60 * 60 * 1000 }
/** Upload bodies read at the same time (each may be ~36 MB of JSON in memory while it is parsed). */
export const MAX_CONCURRENT_UPLOADS = 2
/** A report without screenshots is a few kilobytes; a bigger body while the screenshot storage is full is refused unread. */
const TEXT_ONLY_BODY_BYTES = 64 * 1024

function safeFull(store: BugReportStore) {
  try { return store.screenshotsFull() } catch { return false }
}

export const POINT_SHOT_REQUIRED = 'К точке нужен скриншот из игры: по его координатам она встанет на карту'
export const POINT_SHOT_UNREADABLE = 'В имени скриншота нет координат. Нужен скриншот из игры, файл не переименовывать'
const round2 = (value: number) => Math.round(value * 100) / 100

/** The proposed point with its place, read from the name of the screenshot the game wrote. */
function placedSuggestion(input: z.infer<typeof suggestSchema>, screenshots: number): Omit<PointSuggestion, 'pointId'> {
  if (!screenshots) throw new BugReportError(400, POINT_SHOT_REQUIRED)
  const at = parseScreenshotPosition(input.shot)
  if (!at || [at.x, at.y, at.z].some((value) => Math.abs(value) > 5000)) throw new BugReportError(400, POINT_SHOT_UNREADABLE)
  const needs = pointSuggestionNeeds(input.icon)
  if (needs === 'quest' && !input.questId) throw new BugReportError(400, 'Выберите квест, к которому относится точка')
  if (needs === 'item' && !input.itemId) throw new BugReportError(400, 'Выберите ключ из списка')
  return {
    icon: input.icon, name: input.name, mapId: input.mapId, shot: input.shot, x: round2(at.x), y: round2(at.y), z: round2(at.z),
    ...(input.floor ? { floor: input.floor } : {}), ...(input.itemId ? { itemId: input.itemId } : {}),
    ...(needs === 'quest' && input.questId ? { questId: input.questId } : {}), ...(input.mode ? { mode: input.mode } : {}),
  }
}

function decodeScreenshot(raw: string) {
  const data = raw.replace(DATA_URL_PREFIX, '').replace(/\s+/g, '')
  if (!BASE64.test(data) || data.length % 4 === 1) throw new BugReportError(400, 'Повреждённый файл скриншота')
  return Buffer.from(data, 'base64')
}

/** Who hears of a change of the table. `signals`: the owner app's «Заявки» long polling (a MapUpdates whose answers carry `open`), told on every new or closed report. */
export interface ReportWorkEffects {
  audit?: BugReportAudit
  signals?: MapUpdates
  taken?: (accountId: string, id: number, kind: ReportKind, topic: string) => void
  /** `live`: it is with the players already (a release that lists it, a point put on the map); else it comes with the next update. */
  done?: (accountId: string, id: number, kind: ReportKind, topic: string, live?: boolean) => void
}

/** The audit line and the waiting apps, after any change of the table. A failure here never undoes the change. */
function noteWork(effects: ReportWorkEffects, actor: string, action: string, report: BugReportView) {
  try { effects.audit?.(actor, 'bug.work', String(report.id), { action, status: report.work.status }) } catch { /* the change is already saved */ }
  try { effects.signals?.changed() } catch { /* the table catches up on its next wait */ }
}

/**
 * A button on a report, whoever presses it: the owner in «Отчёты» (the route below) or the release that implements it
 * (services/releaseReports.ts). One path, so a report closed by a release is exactly what «Готово» makes of it.
 */
export function workReport(store: BugReportStore, effects: ReportWorkEffects, actor: string, id: number, action: ReportWorkAction, plan?: string, released = false) {
  const report = store.ownerWork(id, action, plan)
  if (!report) return undefined
  // Only «Взял в работу» and «Готово» reach the player (owner, 25.11.2026: «Игрокам только должны приходить уведомления, что взято
  // в работу и готово. Все другие уведомления им не нужны»): «Разъяснить», «Отклонить», «Уже реализовано» and «Вернуть в активные»
  // say nothing. A failed popup never undoes the change. A report the server wrote by itself («Попытка обмана»,
  // BugReportStore.createServerReport) tells the account it names nothing at all.
  const author = report.source === 'server' ? undefined : report.accountId
  if (author && action === 'take') {
    try { effects.taken?.(author, report.id, report.kind, report.topic) } catch { /* the change is already saved */ }
  }
  if (author && action === 'implemented') {
    try { effects.done?.(author, report.id, report.kind, report.topic, released) } catch { /* the change is already saved */ }
  }
  noteWork(effects, actor, action, report)
  return report
}

/** The map's added points and the signal that moves the players' maps (routes/questPoints.ts); read at request time. */
export type ReportPoints = () => { store: QuestPointStore; changed: () => void } | undefined

export function createBugReportsRouter(accounts: AccountStore, store: BugReportStore, options: ReportWorkEffects & { limits?: Partial<BugReportLimits>; maxConcurrentUploads?: number; mail?: BugReportMail; grant?: GrantDays; points?: ReportPoints } = {}) {
  const router = express.Router()
  const maxUploads = options.maxConcurrentUploads ?? MAX_CONCURRENT_UPLOADS
  let uploads = 0
  const limits = { ...BUG_REPORT_RATE_LIMITS, ...options.limits }
  const accountLimiter = new FixedWindowRateLimiter(limits.perAccount, limits.windowMs)
  const ipLimiter = new FixedWindowRateLimiter(limits.perIp, limits.windowMs)
  const readLimiter = new FixedWindowRateLimiter(600, 60 * 1000)
  const writeLimiter = new FixedWindowRateLimiter(60, 60 * 1000)

  // Uploads may be large, so the session and a cheap attempt limit are checked BEFORE the body is read: nobody without an
  // account (and no account sending in a loop) can make the server buffer and parse tens of megabytes.
  const attemptLimiter = new FixedWindowRateLimiter(limits.perAccount * 4, limits.windowMs)
  const beforeBody: express.RequestHandler = (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    const accountId = accounts.authenticate(bearer(req.get('authorization')))
    if (!accountId) { req.resume(); res.status(401).set('Connection', 'close').json({ error: 'Войдите в аккаунт, чтобы отправить отчёт об ошибке' }); return }
    // A global cap on bodies being read: a few accounts cannot make the server hold many large uploads at once.
    if (uploads >= maxUploads) { req.resume(); res.set('Retry-After', '10').set('Connection', 'close').status(503).json({ error: 'Сервер сейчас принимает другие отчёты. Повторите через несколько секунд.' }); return }
    const retry = attemptLimiter.hit(`account:${accountId}`) || attemptLimiter.hit(`ip:${ipRateKey(req.ip)}`)
    if (retry) { req.resume(); res.set('Retry-After', String(retry)).set('Connection', 'close').status(429).json({ error: 'Слишком много отчётов. Попробуйте через час.' }); return }
    if (Number(req.get('content-length') ?? 0) > TEXT_ONLY_BODY_BYTES && safeFull(store)) { req.resume(); res.set('Connection', 'close').status(507).json({ error: STORAGE_FULL_MESSAGE }); return }
    uploads += 1
    let released = false
    const release = () => { if (!released) { released = true; uploads -= 1 } }
    res.once('finish', release)
    res.once('close', release)
    res.locals.accountId = accountId
    next()
  }

  router.post('/v1/bug-reports', beforeBody, express.json({ limit: BUG_REPORT_BODY_LIMIT }), (req, res) => {
    const accountId = String(res.locals.accountId)
    const body = uploadSchema.safeParse(req.body)
    if (!body.success) { res.status(400).json({ error: 'Укажите тему (до 120 символов) и описание (до 5000 символов)' }); return }
    try {
      if (body.data.screenshots.length > BUG_REPORT_LIMITS.files) throw new BugReportError(400, `Не больше ${BUG_REPORT_LIMITS.files} скриншотов`)
      if (body.data.suggest && body.data.kind !== 'idea') throw new BugReportError(400, 'Точку добавляют через «Ваши предложения»')
      const suggest = body.data.suggest ? placedSuggestion(body.data.suggest, body.data.screenshots.length) : undefined
      const files = body.data.screenshots.map((shot) => decodeScreenshot(shot.data))
      const retry = accountLimiter.hit(accountId) || ipLimiter.hit(ipRateKey(req.ip))
      if (retry) { res.set('Retry-After', String(retry)).status(429).json({ error: 'Слишком много отчётов. Попробуйте через час.' }); return }
      const created = store.create(accountId, accounts.emailOf(accountId), {
        kind: body.data.kind, category: body.data.kind === 'bug' ? body.data.category : undefined, quest: body.data.kind === 'bug' ? body.data.quest : undefined,
        topic: body.data.topic, description: body.data.description, appVersion: body.data.appVersion, platform: body.data.platform, files, suggest,
      })
      res.status(201).json(created)
      try { options.signals?.changed() } catch { /* the badge catches up on its next wait */ }
      try { options.mail?.queue(created.id) } catch { /* the report is saved; the owner can send the PDF from the panel */ }
    } catch (error) {
      if (error instanceof BugReportError) { res.status(error.status).json({ error: error.message }); return }
      throw error
    }
  })

  /** The owner's e-mail, or an answer was already sent. */
  const owner = (kind: 'read' | 'write', req: Request, res: Response) => {
    res.set('Cache-Control', 'no-store')
    const id = accounts.authenticate(bearer(req.get('authorization')))
    if (!id) { res.status(401).json({ error: 'Требуется вход в аккаунт' }); return undefined }
    if (!accounts.isOwner(id)) { res.status(404).json({ error: 'Не найдено' }); return undefined }
    const retry = (kind === 'read' ? readLimiter : writeLimiter).hit(id)
    if (retry) { res.set('Retry-After', String(retry)).status(429).json({ error: 'Слишком много запросов. Подождите минуту.' }); return undefined }
    return accounts.emailOf(id) ?? id
  }
  const notFound = (res: Response) => { res.status(404).json({ error: 'Отчёт не найден' }) }

  router.get('/v1/accounts/me/admin/bug-reports', (req, res) => {
    if (!owner('read', req, res)) return
    const query = pageSchema.safeParse(req.query)
    if (!query.success) { res.status(400).json({ error: 'Некорректные данные запроса' }); return }
    res.json(store.list(query.data.status, query.data.limit, query.data.offset, query.data.kind))
  })

  /** The Escape from Tarkov nickname of a report's author, once per account of the page. */
  const withNicknames = <Row extends { accountId?: string }>(rows: Row[]) => {
    const known = new Map<string, string | undefined>()
    return rows.map((row) => {
      const id = row.accountId
      if (!id) return row
      if (!known.has(id)) {
        try { known.set(id, accounts.view(id).nickname) } catch { known.set(id, undefined) }
      }
      const nickname = known.get(id)
      return nickname ? { ...row, nickname } : row
    })
  }

  // Before /:id. Who wrote it stands in the row (owner, 05.11.2026: «не пишется ни почта, кто написал, ни ник»).
  router.get('/v1/accounts/me/admin/bug-reports/table', (req, res) => {
    if (!owner('read', req, res)) return
    const query = tableSchema.safeParse(req.query)
    if (!query.success) { res.status(400).json({ error: 'Некорректные данные запроса' }); return }
    const page = store.table(query.data.view, query.data.limit, query.data.offset)
    res.json({ ...page, rows: withNicknames(page.rows) })
  })

  /** A change of the table by the owner: the answer. */
  const worked = (req: Request, res: Response, change: (id: number) => ReturnType<BugReportStore['get']>) => {
    const id = idSchema.safeParse(req.params.id)
    try {
      const report = id.success ? change(id.data) : undefined
      if (!report) { notFound(res); return }
      res.json({ report })
    } catch (error) {
      if (error instanceof BugReportError) { res.status(error.status).json({ error: error.message }); return }
      throw error
    }
  }

  router.post('/v1/accounts/me/admin/bug-reports/:id/work', express.json({ limit: '16kb' }), (req, res) => {
    const actor = owner('write', req, res)
    if (!actor) return
    const body = workSchema.safeParse(req.body)
    if (!body.success) { res.status(400).json({ error: 'Некорректное действие' }); return }
    worked(req, res, (id) => workReport(store, options, actor, id, body.data.action, body.data.plan))
  })

  router.post('/v1/accounts/me/admin/bug-reports/:id/plan', express.json({ limit: '16kb' }), (req, res) => {
    const actor = owner('write', req, res)
    if (!actor) return
    const body = planSchema.safeParse(req.body)
    if (!body.success) { res.status(400).json({ error: 'Некорректный план' }); return }
    worked(req, res, (id) => {
      const report = store.savePlan(id, body.data.plan)
      if (report) noteWork(options, actor, 'plan', report)
      return report
    })
  })

  router.get('/v1/accounts/me/admin/bug-reports/:id', (req, res) => {
    if (!owner('read', req, res)) return
    const id = idSchema.safeParse(req.params.id)
    const report = id.success ? store.get(id.data) : undefined
    if (!report) { notFound(res); return }
    res.json({ report })
  })

  router.get('/v1/accounts/me/admin/bug-reports/:id/files/:idx', (req, res) => {
    if (!owner('read', req, res)) return
    const id = idSchema.safeParse(req.params.id)
    const idx = idxSchema.safeParse(req.params.idx)
    const file = id.success && idx.success ? store.file(id.data, idx.data) : undefined
    if (!file) { res.status(404).json({ error: 'Файл не найден' }); return }
    const extension = file.mime.slice('image/'.length).replace('jpeg', 'jpg')
    res.set({
      'Content-Type': file.mime,
      'Content-Length': String(file.data.length),
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': `inline; filename="bug-${id.data}-${idx.data! + 1}.${extension}"`,
      'Content-Security-Policy': "default-src 'none'; sandbox",
    })
    res.end(file.data)
  })

  router.get('/v1/accounts/me/admin/bug-reports/:id/files/:idx/data', (req, res) => {
    if (!owner('read', req, res)) return
    const id = idSchema.safeParse(req.params.id)
    const idx = idxSchema.safeParse(req.params.idx)
    const file = id.success && idx.success ? store.file(id.data, idx.data) : undefined
    if (!file) { res.status(404).json({ error: 'Файл не найден' }); return }
    res.json({ mime: file.mime, data: file.data.toString('base64') })
  })

  // «Отчёты» (owner app, bottom left; the site's and the phone's tables): waits for the next change of the table.
  router.get('/v1/accounts/me/admin/requests/events', (req, res) => {
    res.set('Cache-Control', 'no-store')
    const id = accounts.authenticate(bearer(req.get('authorization')))
    if (!id) { res.status(401).json({ error: 'Требуется вход в аккаунт' }); return }
    if (!accounts.isOwner(id)) { res.status(404).json({ error: 'Не найдено' }); return }
    const query = eventsSchema.safeParse(req.query)
    if (!query.success) { res.status(400).json({ error: 'Некорректный запрос' }); return }
    if (!options.signals) { res.json({ version: 0, open: store.awaitingCount(), stamp: store.workStamp(), latest: store.latestId() }); return }
    options.signals.wait(res, `owner:${id}`, query.data.since === undefined ? undefined : Number(query.data.since))
  })

  router.post('/v1/accounts/me/admin/bug-reports/:id/status', express.json({ limit: '4kb' }), (req, res) => {
    const actor = owner('write', req, res)
    if (!actor) return
    const body = statusSchema.safeParse(req.body)
    if (!body.success) { res.status(400).json({ error: 'Некорректный статус' }); return }
    const id = idSchema.safeParse(req.params.id)
    const report = id.success ? store.setStatus(id.data, body.data.status) : undefined
    if (!report) { notFound(res); return }
    try { options.audit?.(actor, 'bug.status', String(report.id), { status: report.status }) } catch { /* the status is already saved */ }
    try { options.signals?.changed() } catch { /* the badge catches up on its next wait */ }
    res.json({ report })
  })

  router.post('/v1/accounts/me/admin/bug-reports/:id/reward', express.json({ limit: '4kb' }), (req, res) => {
    const actor = owner('write', req, res)
    if (!actor) return
    const body = rewardSchema.safeParse(req.body)
    if (!body.success) { res.status(400).json({ error: 'Число дней: от 1 до 365' }); return }
    const id = idSchema.safeParse(req.params.id)
    const report = id.success ? store.get(id.data) : undefined
    if (!report) { notFound(res); return }
    if (!options.grant) { res.status(503).json({ error: 'Выдача подписки на этом сервере недоступна' }); return }
    if (report.source === 'server') { res.status(409).json({ error: 'Этот отчёт создал сервер: дни за него не выдаются' }); return }
    if (!report.accountId) { res.status(409).json({ error: 'Аккаунт отправителя удалён: дни выдать некому' }); return }
    try {
      options.grant(actor, report.accountId, body.data.days, `${report.kind === 'idea' ? 'Предложение' : 'Отчёт об ошибке'} №${report.id}`)
    } catch (error) {
      // AccountError (404 «Пользователь не найден», …) answers as it is; anything else is a server fault
      const status = (error as { status?: unknown }).status
      if (typeof status !== 'number') throw error
      res.status(status).json({ error: error instanceof Error ? error.message : 'Не удалось выдать дни' })
      return
    }
    const updated = store.addReward(report.id, body.data.days)
    try { options.audit?.(actor, 'bug.reward', String(report.id), { days: body.data.days, email: report.email ?? null }) } catch { /* the days are already granted */ }
    res.json({ report: updated })
  })

  // «Принять точку»: the proposed point goes on the map, the report closes, the player gets the day. One press, once.
  router.post('/v1/accounts/me/admin/bug-reports/:id/point', express.json({ limit: '4kb' }), (req, res) => {
    const actor = owner('write', req, res)
    if (!actor) return
    const id = idSchema.safeParse(req.params.id)
    const report = id.success ? store.get(id.data) : undefined
    if (!report) { notFound(res); return }
    const suggest = report.suggest
    if (!suggest) { res.status(409).json({ error: 'В отчёте нет точки' }); return }
    if (suggest.pointId) { res.status(409).json({ error: 'Точка уже принята' }); return }
    if (REPORT_WORK_CLOSED.includes(report.work.status)) { res.status(409).json({ error: 'Отчёт закрыт: верните его в работу' }); return }
    const points = options.points?.()
    if (!points) { res.status(503).json({ error: 'Точки карты на этом сервере недоступны' }); return }
    // «При условии, что этой точки нет на карте»: the points added here; the player's app compared the map's own before sending.
    if (samePlacedPoint(suggest, points.store.list().filter((point) => point.kind === 'add'))) { res.status(409).json({ error: 'Такая точка уже есть на карте' }); return }
    const saved = points.store.save({
      kind: 'add', mapId: suggest.mapId, x: suggest.x, z: suggest.z, icon: suggest.icon, title: suggest.name,
      ...(suggest.floor ? { floor: suggest.floor } : {}), ...(suggest.itemId ? { itemIds: [suggest.itemId] } : {}), ...(suggest.questId ? { questId: suggest.questId } : {}),
    }, actor)
    if (typeof saved === 'string') { res.status(409).json({ error: saved === 'full' ? 'Слишком много правок точек. Удалите лишние.' : 'Точку не удалось поставить' }); return }
    let accepted: BugReportView | undefined
    try {
      accepted = store.acceptPoint(report.id, saved.id)
    } catch (error) {
      points.store.remove(saved.id)
      if (error instanceof BugReportError) { res.status(error.status).json({ error: error.message }); return }
      throw error
    }
    if (!accepted) { points.store.remove(saved.id); notFound(res); return }
    try { points.changed() } catch { /* the maps catch up on their next load */ }
    // The day for the point. A failed grant never takes the point back: «Выдать» on the report still works.
    let days = 0
    if (accepted.accountId && options.grant) {
      try {
        options.grant(actor, accepted.accountId, POINT_SUGGESTION_REWARD_DAYS, `Точка на карте №${accepted.id}`)
        accepted = store.addReward(accepted.id, POINT_SUGGESTION_REWARD_DAYS) ?? accepted
        days = POINT_SUGGESTION_REWARD_DAYS
      } catch { /* the account is gone or grants are off */ }
    }
    if (accepted.accountId) {
      try { options.done?.(accepted.accountId, accepted.id, accepted.kind, accepted.topic, true) } catch { /* the point is already on the map */ }
    }
    try { options.audit?.(actor, 'bug.point', String(accepted.id), { pointId: saved.id, mapId: suggest.mapId, icon: suggest.icon, days, email: accepted.email ?? null }) } catch { /* the point is already on the map */ }
    try { options.signals?.changed() } catch { /* the table catches up on its next wait */ }
    res.json({ report: accepted, days })
  })

  router.post('/v1/accounts/me/admin/bug-reports/:id/mail', async (req, res) => {
    const actor = owner('write', req, res)
    if (!actor) return
    const id = idSchema.safeParse(req.params.id)
    const report = id.success ? store.get(id.data) : undefined
    if (!report) { notFound(res); return }
    if (!options.mail?.enabled) { res.status(503).json({ error: 'Отправка писем на сервере не настроена (TARKOV_EMAIL_PROVIDER, TARKOV_EMAIL_API_KEY)' }); return }
    await options.mail.send(report.id)
    try { options.audit?.(actor, 'bug.mail', String(report.id), {}) } catch { /* the mail went out already */ }
    res.json({ report: store.get(report.id) })
  })

  return router
}
