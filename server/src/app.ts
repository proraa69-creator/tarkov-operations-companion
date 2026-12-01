import cors from 'cors'
import express from 'express'
import { timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import type { AppDataset, RaidMode } from '../../src/domain/types'
import { fetchPlayerProfile } from '../../electron/playerProfileService'
import { currentQuestBase, getCatalogAnswer, peekCatalogSnapshot, resolvePlayer } from './services/catalogService.js'
import { catalogNotModified, type CatalogLocale } from './services/catalogCache.js'
import { createCatalogAnswers } from './services/catalogAnswers.js'
import type { QuestBaseReport } from './services/questBase.js'
import { createQuestBaseRouter } from './routes/questBase.js'
import type { ProgressStore } from './services/progressStore.js'
import { createGoonsRouter } from './routes/goons.js'
import { createAccountsRouter } from './routes/accounts.js'
import { createEftCasesRouter } from './routes/eftCases.js'
import { createLoginCodesRouter, proxiedCountry } from './routes/loginCodes.js'
import { createGoogleRouter } from './routes/google.js'
import { GOOGLE_CLIENT_ID, type GoogleVerifier } from './services/googleSignIn.js'
import type { RussianAddressCheck } from './services/russianNetworks.js'
import { createPhoneRouter } from './routes/phone.js'
import { PhoneAuthService } from './services/phoneAuth.js'
import { createEmailRouter } from './routes/email.js'
import { EmailAuthService } from './services/emailAuth.js'
import { countryCode, LoginCodeStore } from './services/loginCodes.js'
import { AccountError, AccountStore, bearer, FixedWindowRateLimiter } from './services/accountStore.js'
import { createMeRouter, type CatalogPeek } from './routes/me.js'
import { createLiveRouter, LIVE_PUBLISH_LIMITS } from './routes/live.js'
import { LiveRelay } from './services/liveRelay.js'
import type { SquadLive } from './services/squadLive.js'
import { ScreenRelay } from './services/screenRelay.js'
import { BezebeePayments } from './services/bezebee.js'
import { BezebeeCredentialStore, BezebeeWebhooks } from './services/bezebeeWebhook.js'
import { BezebeeMailbox } from './services/bezebeeMail.js'
import type { ImapOptions } from './services/imapReader.js'
import { createBezebeeWebhookRouter } from './routes/bezebeeWebhook.js'
import { mountSocial, type SocialLimits } from './routes/social.js'
import type { FriendsRouterOptions } from './routes/friends.js'
import { SocialSignals } from './services/socialSignals.js'
import { TrialFeatureStore } from './services/trialFeatures.js'
import { createTrialFeaturesRouter } from './routes/trialFeatures.js'
import { createPaymentsRouter } from './routes/payments.js'
import { createAdminRouter } from './routes/admin.js'
import { PaymentStore } from './services/paymentStore.js'
import { InviteProgram } from './services/invites.js'
import { createInvitesRouter } from './routes/invites.js'
import { createPayoutsRouter } from './routes/payouts.js'
import { createOwnerAdminRouter } from './routes/ownerAdmin.js'
import { createPresenceRouter } from './routes/presence.js'
import { PresenceTracker } from './services/presence.js'
import { createMapBossesRouter } from './routes/mapBosses.js'
import { createBuildCatalogRouter } from './routes/buildCatalog.js'
import { BuildCatalogStore } from './services/buildCatalogStore.js'
import { MapBossStore } from './services/mapBossStore.js'
import { createQuestPointPhotoUploadRouter, createQuestPointsRouter } from './routes/questPoints.js'
import { QuestPointPhotoStore } from './services/questPointPhotoStore.js'
import { createQuestTextsRouter } from './routes/questTexts.js'
import { catalogItemCheck, createQuestRequirementsRouter } from './routes/questRequirements.js'
import { createOwnerBuildsRouter } from './routes/ownerBuilds.js'
import { createAnnouncementRouter } from './routes/announcement.js'
import { createMapUpdatesRouter, MapUpdates } from './routes/mapUpdates.js'
import { createMapTilesRouter } from './routes/mapTiles.js'
import { createDataMirrorRouter } from './routes/dataMirror.js'
import { createItemImagesRouter } from './routes/itemImages.js'
import { createGuideImagesRouter } from './routes/guideImages.js'
import type { GuideImageMirror } from './services/guideImages.js'
import type { MapMirror } from './services/mapMirror.js'
import type { MirrorStorage } from './services/mirrorStorage.js'
import type { PriceMirror } from './services/priceMirror.js'
import type { LegacyGraphqlBuilder } from './services/legacyGraphqlBuilder.js'
import type { PriceHistoryMirror } from './services/priceHistoryMirror.js'
import type { StatusSource } from './services/background.js'
import type { TradingStats } from './services/tradingStats.js'
import type { TarkovDataMirror } from './services/tarkovDataMirror.js'
import { QuestPointStore } from './services/questPointStore.js'
import { QuestTextStore } from './services/questTextStore.js'
import { EventQuestStore } from './services/eventQuestStore.js'
import { createEventQuestsRouter } from './routes/eventQuests.js'
import { QuestRequirementStore } from './services/questRequirementStore.js'
import { OwnerBuildStore } from './services/ownerBuildStore.js'
import { AnnouncementStore } from './services/announcementStore.js'
import { OverviewDefaultsStore } from './services/overviewDefaultsStore.js'
import { PlayerNewsStore } from './services/playerNewsStore.js'
import { createPlayerNewsRouter } from './routes/playerNews.js'
import { createOverviewDefaultsRouter } from './routes/overviewDefaults.js'
import { HideoutModulesStore } from './services/hideoutModulesStore.js'
import { createHideoutModulesRouter } from './routes/hideoutModules.js'
import type { AnnouncementTranslator } from './services/announcementLanguage.js'
import { AdminStore } from './services/adminStore.js'
import { PayoutStore } from './services/payoutStore.js'
import { MemoryGoonStore, type GoonStore } from './services/goonStore.js'
import { startGoonFeeds, type GoonFeedOptions } from './services/goonFeeds.js'
import { UserDataStore } from './services/userDataStore.js'
import { openDatabase } from './services/database.js'
import { EntitlementService } from './services/entitlement.js'
import { DataGateway } from './services/dataGateway.js'
import { CONTENT_RATE_LIMITS, createDataRouter, DATA_RATE_LIMITS, requireDataAccess } from './routes/data.js'
import { PAID_CONTENT_PATH } from '../../src/shared/paidContent.js'
import { PlayerPrices } from './services/playerPrices.js'
import { createEntitlementRouter } from './routes/entitlement.js'
import { createServerGuard, type ServerGuardOptions } from './routes/serverGuard.js'
import { createSelfUpdateRouter } from './routes/selfUpdate.js'
import { createPaymentSettingsRouter } from './routes/paymentSettings.js'
import { createServerDownloadRouter } from './routes/serverDownload.js'
import { createMobileDownloadsRouter } from './routes/mobileDownloads.js'
import type { MobileDownloads } from './services/mobileDownloads.js'
import type { IphoneStore } from './services/iphoneStore.js'
import { createBugReportsRouter, type BugReportLimits, type ReportWorkEffects } from './routes/bugReports.js'
import { BugReportStore } from './services/bugReportStore.js'
import { createSupportChatRouter, createSupportChatUploadParser, type SupportChatLimits } from './routes/supportChat.js'
import { SupportChatStore } from './services/supportChatStore.js'
import { createStickersRouter } from './routes/stickers.js'
import { StickerStore } from './services/stickerStore.js'
import { createNoticesRouter, createNoticeUploadRouter } from './routes/notices.js'
import { NoticeStore } from './services/noticeStore.js'
import { grantNoticeTexts, icicleBonusNoticeTexts, newYearGiftNoticeTexts, reportDoneNoticeTexts, reportTakenNoticeTexts } from './services/grantNotice.js'
import { createIcicleBonusRouter } from './routes/icicleBonus.js'
import { ICICLE_BONUS_ACTOR, IcicleBonusStore } from './services/icicleBonus.js'
import { NEW_YEAR_ACTOR, NewYearGiftStore } from './services/newYearGifts.js'
import { createNewYearGiftsRouter } from './routes/newYearGifts.js'
import { WinterBonusGuard } from './services/winterBonusGuard.js'
import { checkPromoChannels, checkPromoCodes, PROMO_CHANNEL_CHECK_MS, PROMO_CHECK_MS, PROMO_WATCH_MS, PromoCodeStore, PromoListWatch } from './services/promoCodes.js'
import { BugReportMailer } from './services/bugReportMail.js'
import { createAgentRequestsRouter, type AgentRequestLimits } from './routes/agentRequests.js'
import type { ReleaseReportsWiring } from './services/releaseReports.js'
import { RequestsKeyStore } from './services/requestsKeyStore.js'
import type { EmailSender } from './services/email/types.js'
import { reportErrorToOwnerApp, type OwnerAppLink } from './services/ownerApp.js'
import { signInAudit, type SignInListener } from './services/ownerSignIn.js'

const modeSchema = z.enum(['pvp', 'pve', 'seasonal'])
const syncSchema = z.object({
  mode: modeSchema, accountId: z.number().int().positive(), characterId: z.string().regex(/^[a-f0-9]{24}$/i),
  events: z.array(z.object({ taskId: z.string().regex(/^[a-f0-9]{24}$/i), status: z.enum(['active', 'completed', 'failed']), timestamp: z.string().datetime().transform((date) => new Date(date).toISOString()) })).max(2000),
})


/**
 * Registration asks for the code from the e-mail only while this is on. Off for now (owner, 01.11.2026: «убери пока
 * подтверждение почты при регистрации» — codes did not reach two players): a new account is created at once, as before the
 * e-mail codes; sign-in by code and the password reset by code stay as they are. Turn back on once the mail is delivered.
 */
export const REGISTRATION_EMAIL_CODE = false

/**
 * The real server's switch (owner, 27.11.2026: the codes come back once Resend's plan has no daily cap): `TARKOV_REGISTRATION_EMAIL_CODE=1`
 * in the API's environment asks for the code at registration without a release, `0` or nothing keeps REGISTRATION_EMAIL_CODE.
 */
export function registrationEmailCodeFrom(env: Record<string, string | undefined>) {
  const value = env.TARKOV_REGISTRATION_EMAIL_CODE?.trim()
  return value === '1' ? true : value === '0' ? false : REGISTRATION_EMAIL_CODE
}

/**
 * The owner's second factor (owner, 27.11.2026): on wherever the server sends e-mails. `TARKOV_OWNER_LOGIN_CODE=0` in the
 * API's environment turns it off without a release — the way back in over SSH should the mail stop; anything else keeps it.
 */
export function ownerLoginCodeFrom(env: Record<string, string | undefined>) {
  return env.TARKOV_OWNER_LOGIN_CODE?.trim() !== '0'
}

export interface ApiOptions {
  /** Look for promo codes every two hours (the real server, not the tests). */
  promoChecks?: boolean
  /** A report closes with the release that lists it (services/releaseReports.ts): the real server starts it here, with what only the API holds. */
  releaseReports?: (wiring: ReleaseReportsWiring) => void
  /** Copy of tarkov.dev's maps served at /v1/map-tiles (services/mapMirror.ts); none in tests. */
  mapMirror?: MapMirror
  /** Persistent Tarkov datasets and prices stored on the server's RaidNVMe. */
  mirrorStorage?: MirrorStorage
  dataMirror?: TarkovDataMirror
  priceMirror?: PriceMirror
  legacyGraphql?: LegacyGraphqlBuilder
  priceHistory?: PriceHistoryMirror
  tradingStats?: TradingStats
  /** RAIDOS_BACKGROUND=external: the statuses of the work the worker does (services/background.ts), over the local jobs'. */
  backgroundStatus?: Partial<Record<StatusSource, { status(): unknown }>>
  itemImageDir?: string
  /** The phone apps for the site's «Скачать приложение» and the Android in-app update (services/mobileDownloads.ts). */
  mobileDownloads?: MobileDownloads
  /** The App Store switch for the iPhone app's «Обновить» (services/iphoneStore.ts). */
  iphoneStore?: () => Promise<IphoneStore | undefined>
  /** «Оружейник»: the guides' screenshots kept on the server (services/guideImages.ts). */
  guideImages?: GuideImageMirror
  /**
   * Photos of the quest constructor's points (services/questPointPhotoStore.ts): the directory under the server's data
   * directory; without it the photo routes answer 503.
   */
  questPointPhotoDir?: string
  /** Photo uploads per hour (tests). */
  questPointPhotoUploadsPerHour?: number
  /** Goon sightings storage; index.ts passes the SQLite store, tests default to memory. */
  goons?: GoonStore
  /** Sightings from other trackers saved beside ours (services/goonFeeds.ts): true on the players' server. */
  goonFeeds?: boolean | Omit<GoonFeedOptions, 'store' | 'onImported'>
  /** Per-user documents (Collector, position, settings); defaults to a private in-memory database. */
  userData?: UserDataStore
  /** Already-loaded catalog for summaries (Kappa / Collector totals). Defaults to the server catalog cache. */
  catalog?: CatalogPeek
  /** The notice's English for foreign players (services/announcementLanguage.ts): MyMemory by default; tests pass a fake. */
  translateAnnouncement?: AnnouncementTranslator
  /**
   * Tests: a catalog to serve at GET /v1/catalog/:mode instead of the server's quest base (services/catalogService.ts);
   * its answer is prepared again for every new object it returns.
   */
  catalogSnapshot?: (mode: RaidMode, locale: CatalogLocale) => Promise<AppDataset>
  /** The quest base the owner's report reads (routes/questBase.ts); default: the server's (services/catalogService.ts). */
  questBase?: { report: () => QuestBaseReport }
  /** «Ивент-квесты» (routes/eventQuests.ts); default: a store on the accounts' database. */
  eventQuests?: EventQuestStore
  /** After every saved event quest: the quest base builds the catalog again (index.ts; tests leave it out). */
  eventQuestsChanged?: () => void
  /** ЮKassa subscriptions; defaults to switched-off payments on a private in-memory database. */
  payments?: PaymentStore
  /** «Пригласи друга»; defaults to a program on the shared database (index.ts passes its own to run release()). */
  invites?: InviteProgram
  /** BZB's API token and webhook secret (services/bezebeeWebhook.ts); tests: in memory. */
  bezebeeCredentials?: BezebeeCredentialStore
  /** Roubles per dollar for the revenue of a WORLD BZB payment (BEZEBEE_USD_RUB; default 90). */
  bezebeeUsdRub?: number
  /** How often the project mailbox is read for BZB's sale letters (services/bezebeeMail.ts); unset (tests): on demand only. */
  bezebeeMailEveryMs?: number
  /** Tests: the mailbox reader's IMAP connection to a fake server. */
  bezebeeMailConnect?: ImapOptions['connect']
  /** The BZB seller's addresses its sale letters must be signed to (services/bezebeeMail.ts signedToSeller); the
   *  server always sets them (index.ts), the tests of BZB's wording leave them out. */
  bezebeeSellerEmails?: readonly string[]
  /** Streamer payouts; defaults to a ledger on the payments' database. */
  payouts?: PayoutStore
  /** One-time QR / device sign-in codes (in memory, 2 minutes). */
  loginCodes?: LoginCodeStore
  /** Phone numbers and SMS codes; defaults to switched off (no SMS provider). */
  phones?: PhoneAuthService
  /** E-mail one-time codes; defaults to switched off (no e-mail provider: registration works without codes). */
  emails?: EmailAuthService
  /** «Войти через Google»: the ID-token check (tests give their own; default: Google's keys). */
  googleVerifier?: GoogleVerifier
  /**
   * Russia's addresses (services/russianNetworks.ts): «Войти через Google» is refused and not offered to them, and
   * /v1/geo answers RU for them. None (tests, the owner's PC): nobody is refused by address.
   */
  russianNetworks?: RussianAddressCheck
  /** Registration asks for the e-mail code (default REGISTRATION_EMAIL_CODE). */
  registrationEmailCode?: boolean
  /**
   * The owner's code from the e-mail after the password (default on; it works only while `emails` can send): false signs
   * the owner in with the password alone (ownerLoginCodeFrom: TARKOV_OWNER_LOGIN_CODE=0).
   */
  ownerLoginCode?: boolean
  /** Requests per minute and IP for the public endpoints without sign-in (defaults: PUBLIC_RATE_LIMITS). */
  rateLimits?: Partial<typeof PUBLIC_RATE_LIMITS>
  /** Signed entitlements and devices; defaults to a key for this process only (index.ts passes the persistent one). */
  entitlements?: EntitlementService
  /** tarkov.dev gateway with the shared cache (tests pass one with a fake upstream). */
  data?: DataGateway
  /** Flea prices read on the players' screens (services/playerPrices.ts); tests pass one with their clock. */
  playerPrices?: PlayerPrices
  /** Per-minute limits of the paid data routes (defaults: DATA_RATE_LIMITS). */
  dataRateLimits?: Partial<typeof DATA_RATE_LIMITS>
  /**
   * Raid OS's own content and the account's synced data behind the game data's access check (src/shared/paidContent.ts,
   * owner 25.11.2026). Off unless set: the routes' own tests call them without a subscription. The real server
   * (index.ts) turns it on unless RAIDOS_PAID_CONTENT=0.
   */
  paidContent?: boolean
  /** Per-minute limits of that check (defaults: CONTENT_RATE_LIMITS). */
  contentRateLimits?: Partial<typeof CONTENT_RATE_LIMITS>
  /** The PC's live position and recognised item for the phone (services/liveRelay.ts); tests pass one with their clock. */
  live?: LiveRelay
  /** Publishes per account and minute on /v1/live (defaults: LIVE_PUBLISH_LIMITS). */
  livePublishLimits?: Partial<typeof LIVE_PUBLISH_LIMITS>
  /** «Страж сервера» (routes/serverGuard.ts): bans, health detail, backups. */
  guard?: ServerGuardOptions
  /** «Отряд» and friends (routes/social.ts): rate limits for tests. */
  squadLimits?: SocialLimits['squadLimits']
  /** The squad's positions and drawings (services/squadLive.ts); tests pass one with a short wait. */
  squadLive?: SquadLive
  friendLimits?: SocialLimits['friendLimits']
  /** The friend's info (routes/friends.ts): public game profiles; default the tarkov.dev lookup, tests pass a fake. */
  playerProfile?: FriendsRouterOptions['playerProfile']
  /** The owner app's main process (services/ownerApp.ts): «Обновление» tab, error reports. Default: process.parentPort. */
  ownerApp?: OwnerAppLink
  /** «Сообщить об ошибке» (routes/bugReports.ts): per-account / per-IP limits for tests. */
  bugReportLimits?: Partial<BugReportLimits>
  /** Every report to the owner's mailbox as a PDF (services/bugReportMail.ts): the e-mail provider and the address. */
  bugReportMail?: { sender?: EmailSender; to?: string }
  /** «Чат с поддержкой» (routes/supportChat.ts): per-account / per-IP limits of the players' messages for tests. */
  supportChatLimits?: Partial<SupportChatLimits>
  /** «Доступ Claude к заявкам» (routes/agentRequests.ts): per-key / per-address limits of the read-only key for tests. */
  requestsKeyLimits?: Partial<AgentRequestLimits>
  /** «Онлайн сейчас» (services/presence.ts): in memory; defaults to one on the accounts' clock. */
  presence?: PresenceTracker
}

/**
 * Per-IP limits (per minute) of the public endpoints that need no sign-in and each cost an upstream lookup or a large
 * answer: the catalog, and the player lookups (resolve + profile share one bucket). Generous for real clients.
 */
export const PUBLIC_RATE_LIMITS = { catalog: 120, players: 30, geo: 60 }

/**
 * Origins allowed by default: the app renderer dev server, the website, and the phone app's WebView
 * (Capacitor: https://localhost on Android, capacitor://localhost on iOS). Personal routes still need a Bearer token.
 */
export const DEFAULT_WEB_ORIGINS = 'http://localhost:5173,http://127.0.0.1:5173,http://localhost:5202,http://127.0.0.1:5202,https://localhost,capacitor://localhost'
/** How long a browser may keep a CORS preflight answer (Access-Control-Max-Age). */
export const CORS_PREFLIGHT_MAX_AGE_S = 7200

/** What a client sees for any 5xx: the details go to the server log only. */
export const INTERNAL_ERROR = 'Внутренняя ошибка сервера'

/**
 * Which app build started this server (the owner app passes TARKOV_APP_* to the API process, electron/localServer.ts):
 * lets the owner app see an old server still holding the port. Absent when the server runs on its own.
 */
function buildInfo() {
  const env = process.env
  if (!env.TARKOV_APP_VERSION && !env.TARKOV_APP_COMMIT && !env.TARKOV_APP_BUILD) return {}
  return { build: { version: env.TARKOV_APP_VERSION ?? '', build: Number(env.TARKOV_APP_BUILD) || 0, commit: env.TARKOV_APP_COMMIT ?? '', edition: env.TARKOV_APP_EDITION ?? '' } }
}

const LOOPBACK = /^(?:127(?:\.\d{1,3}){3}|::1|::ffff:127(?:\.\d{1,3}){3})$/

/**
 * A request made on this PC straight to the API port: loopback socket and no forwarding header. Everything through the
 * website server (electron/siteProxy.ts always sets X-Forwarded-For) or the public link counts as from outside.
 */
export function directLocalRequest(req: express.Request) {
  if (req.get('x-forwarded-for') !== undefined || req.get('forwarded') !== undefined || req.get('cf-connecting-ip') !== undefined) return false
  return LOOPBACK.test(req.socket.remoteAddress ?? '')
}

export function createApi(store: ProgressStore, token?: string, accounts = new AccountStore(), options: ApiOptions = {}) {
  const userData = options.userData ?? new UserDataStore(openDatabase(':memory:'))
  const app = express()
  app.disable('x-powered-by')
  // The API listens on 127.0.0.1 and the public link reaches it through the app's site server (electron/localServer.ts),
  // which puts the visitor's address into X-Forwarded-For. Trusting only loopback proxies keeps per-IP rate limits per
  // visitor instead of one shared bucket for everybody, while a remote client still cannot fake its address.
  app.set('trust proxy', 'loopback')
  const guard = createServerGuard(accounts, options.guard)
  app.use(guard.middleware)
  // Answers are data, never pages: no MIME sniffing and no framing, on every response (errors and 404s included).
  app.use((_req, res, next) => { res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY' }); next() })
  // Everything under /v1/accounts is personal: set before any parsing, so unknown paths and errors are never cached.
  app.use('/v1/accounts', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next() })
  // WEB_ORIGIN may list several origins separated by commas (app renderer, website). The phone apps ask from their own
  // origin, so every request with a token is preceded by a preflight: without maxAge a browser keeps it 5 s, and from
  // Bangkok each request cost two trips of ~0.3 s (owner, 03.11.2026: «долго загружает»). WebKit keeps it at most 10 min,
  // Chromium 2 h.
  app.use(cors({ origin: (process.env.WEB_ORIGIN ?? DEFAULT_WEB_ORIGINS).split(',').map((origin) => origin.trim()).filter(Boolean), maxAge: CORS_PREFLIGHT_MAX_AGE_S }))
  // «Сообщить об ошибке»: before the global JSON parser, because the upload (screenshots in base64, up to 25 MB) has its
  // own larger limit; everything else keeps the 1 MB limit below. The audit log is read lazily (created further down).
  // Every report also goes to the owner's mailbox as a PDF; the owner grants days for it in «Отчёты» (AdminStore.grant).
  const bugReports = new BugReportStore(accounts.database, { now: accounts.clock })
  const bugReportMail = new BugReportMailer(bugReports, options.bugReportMail?.sender, options.bugReportMail?.to, (message) => console.warn(message))
  // «Чат с поддержкой» (routes/supportChat.ts, mounted with the players' routes below): its unread conversations count on
  // the same «Заявки» badge.
  // The owner's sticker packs (routes/stickers.ts): a chat message may carry one of their published stickers.
  const stickers = new StickerStore(accounts.database, { now: accounts.clock })
  const supportChat = new SupportChatStore(accounts.database, { now: accounts.clock, stickers })
  // The owner app's «Заявки» badge waits here and moves the moment a report arrives or is closed, or a player writes to
  // the support chat (routes/bugReports.ts).
  // `open` counts the new «Аккаунты Таркова» cases too: the owner's red badge lights up for them (owner, 15.11.2026: «присылай мне уведомление»),
  // and the new disputes over a game account (owner, 27.11.2026).
  const reportSignals = new MapUpdates(Date.now(), undefined, () => ({ open: bugReports.awaitingCount() + accounts.eftLedger.activeCount(), eftCases: accounts.eftLedger.activeCount(), unreadChats: supportChat.unreadThreads(), stamp: bugReports.workStamp(), latest: bugReports.latestId() }))
  accounts.onEftRebind = (caseId) => {
    adminStore?.audit('server', 'eft.rebind-case', String(caseId), {})
    reportSignals.changed()
  }
  accounts.onEftDispute = () => { reportSignals.changed() }
  // Who hears of a button on a report: the owner's route and the release that presses «Готово» (services/releaseReports.ts).
  const reportWork: ReportWorkEffects = {
    signals: reportSignals,
    audit: (actor, action, target, details) => { adminStore?.audit(actor, action, target, details) },
    taken: (accountId, id, kind, topic) => { notices.personal(accountId, reportTakenNoticeTexts(id, kind, topic)) },
    done: (accountId, id, kind, topic, live) => { notices.personal(accountId, reportDoneNoticeTexts(id, kind, topic, live)) },
  }
  // «Отчёты» → «Аккаунты Таркова» (routes/eftCases.ts).
  app.use(createEftCasesRouter(accounts, { audit: (actor, action, target, details) => { adminStore?.audit(actor, action, target, details) }, changed: () => reportSignals.changed() }))
  app.use(createBugReportsRouter(accounts, bugReports, {
    ...reportWork,
    limits: options.bugReportLimits,
    mail: bugReportMail,
    grant: (actor, accountId, days, reason) => {
      if (!adminStore) throw new AccountError(503, 'Выдача подписки на этом сервере недоступна')
      adminStore.grant(actor, accountId, days, reason)
    },
    // «Принять точку» (the stores are made further down; read when the owner presses the button).
    points: () => ({ store: questPoints, changed: () => mapUpdates.changed() }),
    // «Добавить» of «Изменились требования рейда» / «Неверное описание» (01.12.2026): the quest constructor's stores, made below too.
    fixes: () => ({ requirements: questRequirements, texts: questTexts, knownItem: catalogKnownItem, changed: () => mapUpdates.changed() }),
  }))
  // «Объявления по регионам»: a photo (≤ 5 MB) is uploaded on its own, with its own body limit (routes/notices.ts).
  const notices = new NoticeStore(accounts.database, accounts.clock)
  app.use(createNoticeUploadRouter(accounts, notices))
  // «Чат с поддержкой» with screenshots (owner, 15.10.2026): the two message routes read their bodies here, with a larger
  // limit, after checking the session; the routes themselves are mounted with the players' routes below.
  app.use(createSupportChatUploadParser(accounts, supportChat))
  // Quest constructor points (routes/questPoints.ts): the photo upload (≤ 5 MB) has its own body limit too.
  const questPoints = new QuestPointStore(accounts.database)
  const questPointPhotos = options.questPointPhotoDir ? new QuestPointPhotoStore(accounts.database, options.questPointPhotoDir, () => questPoints.photoIds(), { now: accounts.clock }) : undefined
  app.use(createQuestPointPhotoUploadRouter(accounts, questPointPhotos, (actor, action, target, details) => { adminStore?.audit(actor, action, target, details) }, { perHour: options.questPointPhotoUploadsPerHour }))
  // BZB's payment notifications (services/bezebeeWebhook.ts): mounted before the JSON parser (the signature is over the
  // raw bytes); the router itself is made below, once the payments exist.
  const bezebeeWebhook: { router?: express.Router } = {}
  app.use('/v1/payments/bezebee/webhook', (req, res, next) => { if (bezebeeWebhook.router) bezebeeWebhook.router(req, res, next); else next() })
  app.use(express.json({ limit: '1mb' }))
  app.use(guard.router)
  // Every running app waits on /v1/map-updates and re-reads the corrections as soon as the owner saves one, and the
  // Goons card as soon as anybody reports them (routes/mapUpdates.ts).
  const mapUpdates = new MapUpdates()
  // «Кочевники»: reported by a signed-in account; his Tarkov nickname (one for all modes) is shown to everybody.
  const goonStore = options.goons ?? new MemoryGoonStore()
  if (options.goonFeeds) {
    startGoonFeeds({ log: (line) => console.warn(line), ...(typeof options.goonFeeds === 'object' ? options.goonFeeds : {}), store: goonStore, onImported: () => mapUpdates.changed() })
  }
  app.use('/v1/goons', createGoonsRouter(goonStore, {
    identify: (req) => {
      const id = accounts.authenticate(bearer(req.get('authorization')))
      if (!id) return null
      const nickname = accounts.view(id).nickname
      return { account: id, ...(nickname ? { nickname } : {}) }
    },
    nicknameOf: (account) => {
      try { return accounts.view(account).nickname ?? null } catch { return undefined }
    },
    onSighting: () => mapUpdates.changed(),
  }))
  // Payments share the accounts' database: the owner's admin panel joins accounts with payments and payouts.
  const payments = options.payments ?? new PaymentStore(accounts.database, undefined)
  const payouts = options.payouts ?? new PayoutStore(payments.database, payments)
  // Days the owner grants (by hand, in bulk, a report's reward) pop up in the player's apps: «Вам зачислено N дней…».
  const adminStore = payments.database === accounts.database
    ? new AdminStore(accounts, payments, { onGrant: (accountId, days, reason) => { notices.personal(accountId, grantNoticeTexts(days, reason)) } })
    : undefined
  // Past `notices` and `adminStore`: a look at the start may already close a report. Never in the way of the server's start.
  try { options.releaseReports?.({ db: accounts.database, store: bugReports, effects: reportWork, now: accounts.clock }) } catch (error) { console.error('Release reports failed', error instanceof Error ? error.message : 'unknown error') }
  const invites = options.invites ?? (adminStore ? new InviteProgram(accounts, payments) : undefined)
  app.use('/v1/payments', createPaymentsRouter(accounts, payments, invites))
  if (invites) app.use('/v1/accounts', createInvitesRouter(accounts, invites, adminStore ? (actor, action, target, details) => adminStore.audit(actor, action, target, details) : undefined))
  app.use(createPaymentSettingsRouter(accounts, payments, adminStore, options.ownerApp))
  // «Обновление» (owner only): status of the laptop's self-update and «Проверить сейчас» / «Откатить» (routes/selfUpdate.ts).
  // «Серверная версия» (owner only): a one-time 15-minute link to this laptop's exe (routes/serverDownload.ts).
  app.use(createServerDownloadRouter(accounts, { audit: (actor, action, details) => { try { adminStore?.audit(actor, action, undefined, details) } catch { /* the link works anyway */ } } }))
  app.use(createSelfUpdateRouter(accounts, { link: options.ownerApp, audit: (actor, action, details) => { try { adminStore?.audit(actor, action, undefined, details) } catch { /* the action itself already ran */ } } }))
  // «Админ-панель» (owner only); first, so it can also write the owner's older actions to the audit log.
  // Signed entitlements, the device limit and the owner's device list (docs/subscription-protection.md).
  const entitlements = options.entitlements ?? new EntitlementService(accounts)
  app.use('/v1', createEntitlementRouter(accounts, entitlements, adminStore))
  // The winter Easter eggs (the icicles below, the tree's gifts further down) give their days once; a claim refused as taken is
  // counted, and past two the owner gets «Попытка обмана» in «Отчёты» — the badge and the mailbox as for any report — and the
  // account no more winter days (services/winterBonusGuard.ts). The account named hears nothing of it.
  const winterGuard = new WinterBonusGuard(accounts.database, {
    now: accounts.clock,
    emailOf: (accountId) => accounts.emailOf(accountId),
    report: (accountId, topic, description) => bugReports.createServerReport(accountId, accounts.emailOf(accountId), { topic, description }).id,
    reported: (reportId) => {
      try { reportSignals.changed() } catch { /* the badge catches up on its next wait */ }
      try { bugReportMail.queue(reportId) } catch { /* the owner can send the PDF from the panel */ }
    },
  })
  // The winter schemes' Easter egg: every icicle knocked off — one day, once per account, with its own popup (routes/icicleBonus.ts).
  app.use(createIcicleBonusRouter(accounts, entitlements, adminStore ? new IcicleBonusStore(accounts.database, {
    now: accounts.clock,
    isOwner: (accountId) => accounts.isOwner(accountId),
    grant: (accountId, days, reason) => adminStore.grantWithin(ICICLE_BONUS_ACTOR, accountId, days, reason),
    guard: winterGuard,
    granted: (accountId) => { notices.personal(accountId, icicleBonusNoticeTexts()) },
  }) : undefined))
  // Our own content (the owner's points, texts, requirements, bosses, event quests, builds, the points' photos) and the
  // account's synced data (/v1/me progress, hideout, items, settings…): the same check as the game data — a session, a
  // subscription / free period / streamer / owner, and this session's active device (402 «Нужна подписка», 403 device_*).
  // Before every router of those paths; sign-in, payments, support, notices and the cabinet's counts stay open.
  if (options.paidContent) {
    const content = requireDataAccess(accounts, entitlements, { ...CONTENT_RATE_LIMITS, ...options.contentRateLimits })
    // Express matches its routes in any letter case (/v1/ME/progress is /v1/me/progress), so the check does too: otherwise
    // another spelling of the path reached the routes past it (tests: routes/authzBypass.test.ts).
    app.use((req, res, next) => { if (PAID_CONTENT_PATH.test(req.path.toLowerCase())) content(req, res, next); else next() })
  }
  // «Онлайн сейчас»: the apps' heartbeat feeds it (routes/presence.ts, before /v1/me), the owner reads it in the admin routes.
  const presence = options.presence ?? new PresenceTracker({ now: accounts.clock })
  // «Подтвердить оплату BZB» (services/bezebee.ts): the owner's confirmation until BZB's API reaches this server.
  const bezebeePayments = new BezebeePayments(accounts, payments, invites)
  const bezebeeWebhooks = new BezebeeWebhooks(accounts.database, bezebeePayments, options.bezebeeCredentials ?? new BezebeeCredentialStore(undefined), {
    now: () => accounts.clock(),
    ...(options.bezebeeUsdRub ? { usdRub: options.bezebeeUsdRub } : {}),
    emailOf: (id) => accounts.emailOf(id),
  })
  bezebeeWebhook.router = createBezebeeWebhookRouter(bezebeeWebhooks)
  // BZB's sale letters in the project mailbox (services/bezebeeMail.ts): the same path as the webhook.
  const bezebeeMailbox = new BezebeeMailbox(accounts.database, options.bezebeeCredentials ?? new BezebeeCredentialStore(undefined), bezebeeWebhooks, {
    now: () => accounts.clock(),
    ...(options.bezebeeMailConnect ? { connect: options.bezebeeMailConnect } : {}),
    ...(options.bezebeeSellerEmails ? { sellers: options.bezebeeSellerEmails } : {}),
  })
  if (options.bezebeeMailEveryMs) bezebeeMailbox.start(options.bezebeeMailEveryMs)
  const bezebee = adminStore ? bezebeePayments : undefined
  // «Новый пароль»: `emails` is made further down; the link is asked for only once the server answers requests.
  if (adminStore) app.use('/v1/accounts', createOwnerAdminRouter(accounts, adminStore, presence, bezebee, bezebeeWebhooks, bezebeeMailbox, (accountId) => emails.passwordLink(accountId)))
  // Bosses the owner placed on the maps by hand: read by every player, written by the owner (routes/mapBosses.ts).
  app.use(createMapUpdatesRouter(mapUpdates))
  // Our copy of tarkov.dev's maps (services/mapMirror.ts), when this server keeps one.
  app.use(createMapTilesRouter(options.mapMirror))
  const remote = options.backgroundStatus ?? {}
  // In this process whatever the background mode: the apps send to it, and it lays them over the prices it serves.
  const playerPrices = options.playerPrices ?? new PlayerPrices(accounts.clock)
  app.use(createDataMirrorRouter({ players: playerPrices, storage: options.mirrorStorage, datasets: remote.datasets ?? options.dataMirror, prices: remote.prices ?? options.priceMirror, maps: remote.maps ?? options.mapMirror, legacyGraphql: remote.legacyGraphql ?? options.legacyGraphql, priceHistory: remote.priceHistory ?? options.priceHistory, trading: remote.trading ?? options.tradingStats }))
  app.use(createItemImagesRouter(options.itemImageDir))
  app.use(createMobileDownloadsRouter(options.mobileDownloads, { iphoneStore: options.iphoneStore }))
  app.use(createGuideImagesRouter(options.guideImages))
  app.use(createMapBossesRouter(accounts, new MapBossStore(accounts.database), adminStore ? (actor, action, target, details) => adminStore.audit(actor, action, target, details) : undefined, () => mapUpdates.changed()))
  // The owner's sticker packs: every app's picker reads the published ones, the iPhone admin makes them (routes/stickers.ts).
  app.use(createStickersRouter(accounts, stickers, { now: accounts.clock, audit: adminStore ? (actor, action, target, details) => adminStore.audit(actor, action, target, details) : undefined }))
  // «Топ сборок»: weapon builds players publish from «Сборка оружия» (routes/buildCatalog.ts).
  app.use(createBuildCatalogRouter(accounts, new BuildCatalogStore(accounts.database, accounts.clock)))
  // Quest map points the owner corrected by hand (bug reports): read by every player, written by the owner (routes/questPoints.ts).
  app.use(createQuestPointsRouter(accounts, questPoints, adminStore ? (actor, action, target, details) => adminStore.audit(actor, action, target, details) : undefined, () => mapUpdates.changed(), questPointPhotos))
  // Quest texts the owner corrected in the quest constructor: read by every player, written by the owner (routes/questTexts.ts).
  const questTexts = new QuestTextStore(accounts.database)
  app.use(createQuestTextsRouter(accounts, questTexts, adminStore ? (actor, action, target, details) => adminStore.audit(actor, action, target, details) : undefined, () => mapUpdates.changed()))
  // «Ивент-квесты» the owner adds and edits: read by every player, written by the owner (routes/eventQuests.ts). The apps
  // lay them over their catalog at once; the quest base builds them into the catalog shortly after.
  app.use(createEventQuestsRouter(accounts, options.eventQuests ?? new EventQuestStore(accounts.database), adminStore ? (actor, action, target, details) => adminStore.audit(actor, action, target, details) : undefined, () => {
    mapUpdates.changed()
    try { options.eventQuestsChanged?.() } catch { /* the next scheduled build picks the change up */ }
  }))
  // Quest requirements the owner curated in the quest constructor (items / keys from the catalog): read by every player,
  // written by the owner (routes/questRequirements.ts).
  const questRequirements = new QuestRequirementStore(accounts.database)
  const catalogKnownItem = catalogItemCheck(options.catalog ?? peekCatalogSnapshot)
  app.use(createQuestRequirementsRouter(accounts, questRequirements, {
    audit: adminStore ? (actor, action, target, details) => adminStore.audit(actor, action, target, details) : undefined,
    changed: () => mapUpdates.changed(),
    knownItem: catalogKnownItem,
  }))
  // The weapon builds the owner set by hand and what his edits taught the solver (routes/ownerBuilds.ts): read by every
  // player, written by the owner.
  app.use(createOwnerBuildsRouter(accounts, new OwnerBuildStore(accounts.database), {
    audit: adminStore ? (actor, action, target, details) => adminStore.audit(actor, action, target, details) : undefined,
  }))
  // The server's quest base (services/questBase.ts): its versions, sources and changes, for the owner only.
  app.use(createQuestBaseRouter(accounts, options.questBase ?? currentQuestBase()))
  // The owner's notice over every app («ведутся технические работы»): every app waits here and shows it at once, in
  // Russian or in English by the reader's country (owner, 14.10.2026), so each answer reads it itself.
  const announcements = new AnnouncementStore(accounts.database)
  const announcementSignals = new MapUpdates()
  // «Админ панель» → «Блоки»: the Overview every player starts from, read by the apps with the notice below.
  // «Обновление»: the owner's own text of a release, read by every app as soon as it is saved (routes/playerNews.ts).
  app.use(createPlayerNewsRouter(accounts, new PlayerNewsStore(accounts.database), adminStore ? (actor, action, target, details) => adminStore.audit(actor, action, target, details) : undefined, options.translateAnnouncement, () => mapUpdates.changed()))
  const overviewDefaults = new OverviewDefaultsStore(accounts.database)
  app.use(createOverviewDefaultsRouter(accounts, overviewDefaults, adminStore ? (actor, action, target, details) => adminStore.audit(actor, action, target, details) : undefined, () => { announcementSignals.changed(); socialSignals.changedAll() }))
  // «Админ панель» → «Модули убежища»: per mode, the modules open from the start or turned off, read by the apps with the notice.
  const hideoutModules = new HideoutModulesStore(accounts.database)
  const catalogOf = options.catalog ?? peekCatalogSnapshot
  app.use(createHideoutModulesRouter(accounts, hideoutModules, {
    audit: adminStore ? (actor, action, target, details) => adminStore.audit(actor, action, target, details) : undefined,
    changed: () => { announcementSignals.changed(); socialSignals.changedAll() },
    knownModule: (id) => (['pvp', 'pve', 'seasonal'] as const).some((mode) => catalogOf(mode)?.hideout?.some((station) => station.id === id)),
  }))
  app.use(createAnnouncementRouter(accounts, announcements, announcementSignals, adminStore ? (actor, action, target, details) => adminStore.audit(actor, action, target, details) : undefined, options.translateAnnouncement, undefined, () => ({ overview: overviewDefaults.publicView(), hideoutModules: hideoutModules.publicView() })))
  // «Доступ Claude к заявкам» (owner, 14.10.2026): the owner's read-only key, and the players' reports read with it
  // without anything personal (routes/agentRequests.ts). Quest names come from the catalog the server has loaded.
  app.use(createAgentRequestsRouter(accounts, new RequestsKeyStore(accounts.database, { now: accounts.clock }), bugReports, {
    limits: options.requestsKeyLimits,
    catalog: options.catalog ?? peekCatalogSnapshot,
    audit: adminStore ? (actor, action, target, details) => adminStore.audit(actor, action, target, details) : undefined,
  }))
  const emails = options.emails ?? new EmailAuthService(accounts)
  // «Войти через Google» (routes/google.ts): every country but Russia. A Russian address (req.ip: the visitor behind the
  // loopback proxy, see `trust proxy` above) is refused before the token is checked and gets no Google client in
  // /auth-config, so the site shows no button (`googleBlocked: true`), signed in before or not (owner, 25.11.2026).
  const russia = options.russianNetworks
  const russianVisitor = (ip: string | undefined) => russia?.isRussianAddress(ip) === true
  // The owner's sign-ins (owner, 27.11.2026): each one goes into the owner's audit log and a notice to the owner's address — when, the
  // address, the country, the device and the way (services/ownerSignIn.ts). Players' sign-ins are not looked at.
  const signIns: SignInListener = (accountId, method, origin) => {
    if (!accounts.isOwner(accountId)) return
    const place = { ...origin, country: countryCode(origin.country) ?? (russianVisitor(origin.ip) ? 'RU' : undefined) }
    try { adminStore?.audit(accounts.emailOf(accountId) ?? accountId, 'owner.sign-in', undefined, signInAudit(method, place)) } catch { /* the sign-in itself succeeded */ }
    emails.notifyOwnerSignIn(accountId, method, place)
  }
  // The owner's second factor: with e-mail codes on, the owner's password is followed by a code from the e-mail
  // (services/emailAuth.ts). `ownerLoginCode: false` (TARKOV_OWNER_LOGIN_CODE=0, index.ts) signs the owner in with the password
  // alone again — the way back in should the mail stop.
  const ownerLogin = options.ownerLoginCode === false ? undefined : emails
  app.use('/v1/accounts', createAccountsRouter(accounts, { registrations: emails, registrationEmailCode: options.registrationEmailCode ?? REGISTRATION_EMAIL_CODE, ownerLogin, onSignIn: signIns }))
  app.use('/v1/accounts', createPayoutsRouter(accounts, payouts))
  app.use('/v1/accounts', createLoginCodesRouter(accounts, options.loginCodes ?? new LoginCodeStore(), { onSignIn: signIns }))
  app.use('/v1/accounts', createGoogleRouter(accounts, { ...(options.googleVerifier ? { verify: options.googleVerifier } : {}), ...(russia ? { russia } : {}) }))
  const phones = options.phones ?? new PhoneAuthService(accounts)
  app.use('/v1/accounts', createPhoneRouter(accounts, phones, {
    extraConfig: (req) => ({ ...emails.publicConfig(), ...(russianVisitor(req.ip) ? { googleBlocked: true } : { googleClientId: GOOGLE_CLIENT_ID }) }),
  }))
  app.use('/v1/accounts', createEmailRouter(accounts, emails, { onSignIn: signIns }))
  app.use('/v1/admin', createAdminRouter(accounts, undefined, phones, emails))
  // Friend requests, squad invitations and squad mates' progress reach the other apps at once (services/socialSignals.ts).
  const socialSignals = new SocialSignals()
  // «Промокоды» (services/promoCodes.ts): open to every app; a new code is told to all that wait.
  const promoCodes = new PromoCodeStore(accounts.database, accounts.clock)
  app.get('/v1/promo-codes', (_req, res) => { res.set('Cache-Control', 'no-store').json({ codes: promoCodes.list() }) })
  if (options.promoChecks) {
    // Every open app hears the moment the list moves: a check found a code, or one was added by hand (owner, 26.11.2026).
    const watch = new PromoListWatch(promoCodes, () => socialSignals.changedAll())
    const found = (codes: string[]) => { console.log(`promo codes: ${codes.length} new`); watch.check() }
    const failed = (error: unknown) => console.log(`promo codes: ${String(error).slice(0, 120)}`)
    const log = (line: string) => console.log(line)
    const checkPromos = () => void checkPromoCodes(promoCodes, { onNew: found, log }).catch(failed)
    const checkChannels = () => void checkPromoChannels(promoCodes, { onNew: found, log }).catch(failed)
    setTimeout(checkPromos, 60_000).unref()
    setInterval(checkPromos, PROMO_CHECK_MS).unref()
    setInterval(checkChannels, PROMO_CHANNEL_CHECK_MS).unref()
    setInterval(() => { if (watch.check()) console.log('promo codes: the list changed') }, PROMO_WATCH_MS).unref()
  }
  // «Поиск квестов по экрану» for one player for a while («Админ панель» → «Функции»): the player's apps hear it at once.
  const trials = new TrialFeatureStore(accounts.database, accounts.clock)
  app.use(createTrialFeaturesRouter(accounts, trials, {
    social: socialSignals,
    audit: adminStore ? (actor, action, target, details) => adminStore.audit(actor, action, target, details) : undefined,
  }))
  // «Чат с поддержкой»: before /v1/me, whose router answers every other path under it. The owner's answer reaches the
  // player's app through the social events, a player's message the owner app through the «Заявки» wait.
  app.use(createSupportChatRouter(accounts, supportChat, {
    limits: options.supportChatLimits,
    reports: bugReports,
    social: socialSignals,
    ownerSignals: reportSignals,
    now: accounts.clock,
    // a guest of the site who left an e-mail gets the answer there (the same sender as the codes and the reports)
    mail: options.bugReportMail?.sender,
    audit: adminStore ? (actor, action, target, details) => adminStore.audit(actor, action, target, details) : undefined,
  }))
  // «Объявления по регионам» and «Опросы» (owner, 15.10.2026): per account, before /v1/me as well; the targeted apps
  // hear a new one through the social events (routes/notices.ts).
  app.use(createNoticesRouter(accounts, notices, {
    social: socialSignals,
    now: accounts.clock,
    audit: adminStore ? (actor, action, target, details) => adminStore.audit(actor, action, target, details) : undefined,
    // The same translator as the banner makes the English of the popups (owner, 16.10.2026).
    translate: options.translateAnnouncement,
  }))
  app.use(createPresenceRouter(accounts, entitlements, presence))
  // «Новогодние подарки» (routes/newYearGifts.ts): the days of each gift on the app's tree and under it, granted like the owner's
  // «Выдать дни»; the popup reaches the account's apps at once; counted refusals as the icicles' (winterGuard). Before /v1/me as well.
  if (adminStore) {
    const newYearGifts = new NewYearGiftStore(accounts.database, {
      now: accounts.clock,
      isOwner: (accountId) => accounts.isOwner(accountId),
      grant: (accountId, days, reason) => adminStore.grantWithin(NEW_YEAR_ACTOR, accountId, days, reason),
      guard: winterGuard,
      granted: (accountId, gift, days) => {
        notices.personal(accountId, newYearGiftNoticeTexts(gift, days), NEW_YEAR_ACTOR)
        socialSignals.changed([accountId])
      },
    })
    app.use(createNewYearGiftsRouter(accounts, entitlements, newYearGifts, { now: accounts.clock }))
  }
  let circle: (accountId: string) => string[] = (accountId) => [accountId]
  // The PC's position and recognised item for the phone, in memory only (services/liveRelay.ts, routes/live.ts).
  const live = options.live ?? new LiveRelay(accounts.clock)
  live.gameModeOf = (accountId) => userData.getGameMode(accountId)
  app.use('/v1/me', createMeRouter(accounts, store, userData, { catalog: options.catalog ?? peekCatalogSnapshot, social: { signals: socialSignals, circle: (accountId) => circle(accountId) }, live, trials }))
  circle = mountSocial(app, accounts, store, { catalog: options.catalog ?? peekCatalogSnapshot, squadLimits: options.squadLimits, friendLimits: options.friendLimits, squadLive: options.squadLive, signals: socialSignals, playerProfile: options.playerProfile ?? fetchPlayerProfile, sharedLevels: (accountId) => userData.getLevels(accountId), questMirror: (accountId, mode) => userData.getQuestMirror(accountId, mode)?.records })
  // `database`: a cheap SELECT 1 on the accounts' database, for the owner app's status lamps (electron/serverWatchdog.ts).
  // Additive: `ok` stays true for older clients; a failing database answers 503 so monitors see it.
  // Build, version and flags only for this PC's own direct checks (electron/localServer.ts apiHealth); through the site
  // proxy / public link (X-Forwarded-For) only what the status lamps and clients read: ok, service, database.
  app.get('/health', (req, res) => {
    let database = true
    try { accounts.database.prepare('SELECT 1 AS ok').get() } catch { database = false }
    const status = database ? 200 : 503
    if (!directLocalRequest(req)) { res.status(status).json({ ok: database, service: 'tarkov-operations-api', database }); return }
    res.status(status).json({ ok: database, service: 'tarkov-operations-api', version: '0.3.0', syncRequiresToken: true, accounts: true, database, ...buildInfo() })
  })
  app.post('/v1/sync/events', (req, res) => {
    const supplied = req.get('authorization')?.replace(/^Bearer /, '') ?? ''
    if (!token || Buffer.byteLength(token) !== Buffer.byteLength(supplied) || !timingSafeEqual(Buffer.from(token), Buffer.from(supplied))) {
      res.status(401).json({ error: 'Требуется авторизация устройства' }); return
    }
    // Development owner only. Public accounts require per-user sessions before deployment.
    res.json(store.sync('local-development', syncSchema.parse(req.body)))
  })
  // Per IP (req.ip is the visitor behind the site proxy, see `trust proxy` above); counted before validation.
  const limits = { ...PUBLIC_RATE_LIMITS, ...options.rateLimits }
  const perIp = (name: keyof typeof PUBLIC_RATE_LIMITS): express.RequestHandler => {
    const limiter = new FixedWindowRateLimiter(limits[name], 60 * 1000)
    return (req, res, next) => {
      const retry = limiter.hit(`${name}:${req.ip ?? 'unknown'}`)
      if (retry) { res.set('Retry-After', String(retry)).status(429).json({ error: 'Слишком много запросов. Попробуйте позже.' }); return }
      next()
    }
  }
  const players = perIp('players')
  // Game data only for signed-in accounts with access on an active device (402 «Нужна подписка» otherwise): the
  // players' app gets everything from tarkov.dev through these routes (routes/data.ts). The website needs none of them.
  const paid = requireDataAccess(accounts, entitlements, options.dataRateLimits)
  // The same access as the game data, with limits of its own: the phone's waits must not use up the catalog's.
  app.use('/v1/live', createLiveRouter(live, requireDataAccess(accounts, entitlements, { perIp: 600, perAccount: 300 }), { now: accounts.clock, limits: options.livePublishLimits, screen: new ScreenRelay(accounts.clock) }))
  app.use('/v1/data', createDataRouter(options.data ?? new DataGateway({ mirror: options.mirrorStorage, priceHistory: options.priceHistory }), paid, options.mirrorStorage, options.priceHistory, playerPrices))
  // The website picks its language on the first visit by the visitor's country (owner, 11.10.2026): Cloudflare's
  // CF-IPCountry as two letters; without Cloudflare (raidos.app today) RU for an address on RIPE NCC's Russian list
  // (services/russianNetworks.ts); otherwise null (unknown, Tor). Nothing is stored or logged.
  app.get('/v1/geo', perIp('geo'), (req, res) => {
    res.set('Cache-Control', 'no-store')
    res.json({ country: countryCode(proxiedCountry(req)) ?? (russianVisitor(req.ip) ? 'RU' : null) })
  })
  const catalogAnswer = options.catalogSnapshot ? createCatalogAnswers({ snapshot: options.catalogSnapshot }).get : getCatalogAnswer
  app.get('/v1/catalog/:mode', perIp('catalog'), paid, async (req, res) => {
    const lang = z.enum(['ru', 'en']).default('ru').parse(req.query.lang ?? undefined)
    // Prepared once per quest base version, price generation and image set (services/catalogAnswers.ts): the bytes and
    // their ETag are kept, nothing is stringified or hashed here.
    const answer = await catalogAnswer(modeSchema.parse(req.params.mode), lang)
    // The catalog's content version: an app that sends it back (If-None-Match) while nothing changed gets an empty «304
    // Not Modified». The access check above runs first either way.
    res.set('ETag', answer.etag)
    if (catalogNotModified(req.get('if-none-match'), answer.etag)) { res.status(304).end(); return }
    res.type('application/json').send(answer.body)
  })
  app.post('/v1/players/resolve', players, paid, async (req, res) => {
    // `accountId`: the account the desktop app read from this player's own game logs (optional).
    const body = z.object({ mode: modeSchema, nickname: z.string().trim().regex(/^[a-zA-Z0-9_-]{3,15}$/), accountId: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional() }).parse(req.body)
    res.json(await resolvePlayer(body.mode, body.nickname, body.accountId))
  })
  app.get('/v1/players/:mode/:accountId', players, paid, async (req, res) => res.json(await fetchPlayerProfile(modeSchema.parse(req.params.mode), z.coerce.number().int().positive().parse(req.params.accountId))))
  app.use((error: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    void _next
    const raw = error instanceof z.ZodError ? 400 : typeof error === 'object' && error && 'status' in error ? Number(error.status) : 502
    const status = raw >= 400 && raw < 600 ? raw : 502
    if (status >= 500) {
      // Internal details (messages, paths, upstream answers) stay in the server log (api.log); request bodies are never logged.
      console.error(`API ${req.method} ${req.path} -> ${status}:`, error instanceof Error ? error.stack ?? error.message : error)
      // «Отчёты об ошибках (GitHub)»: the owner app sanitizes and deduplicates it (electron/errorReporter.ts).
      reportErrorToOwnerApp('5xx', error, { method: req.method, path: req.path, status })
      res.status(status).json({ error: INTERNAL_ERROR })
      return
    }
    res.status(status).json({ error: error instanceof z.ZodError ? 'Некорректные данные запроса' : error instanceof Error ? error.message : 'Сервис временно недоступен' })
  })
  return app
}
