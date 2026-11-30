/**
 * Website accounts: store + framework-free request handlers.
 *
 * Persistence: accounts, sessions, streamer referral codes and referral visit counters live in SQLite
 * (the same database file as the rest of the server, see services/database.ts), so they survive restarts.
 * Without a database handle the store uses a private in-memory SQLite database (tests).
 *
 * E-mail verification, sign-in and password reset by e-mail code live in services/emailAuth.ts (on once the owner
 * configures an e-mail provider); password reset also works through a verified phone number (services/phoneAuth.ts)
 * when an SMS provider is configured. Subscription state is
 * NEVER taken from the client: paid periods and streamer revenue come from verified ЮKassa payments
 * (services/paymentStore.ts, attached through `SubscriptionSource`).
 * Streamer status is granted only by an operator through `promoteToStreamer()` (CLI `npm run promote`, never HTTP).
 *
 * The handlers below take a small plain request object and return `{ status, body }`, so they can be unit-tested
 * without Express. `server/src/routes/accounts.ts` adapts them to an Express router.
 * Passwords are never logged or returned; only salted scrypt hashes are kept. Session tokens are stored as SHA-256.
 */
import { EftLedger, maskEmail, type EftDisputeChoice, type EftStanding } from './eftLedger.js'
import { PAYOUT_MATURITY_DAYS } from '../../../src/shared/revenue'
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { AD_ATTRIBUTION_MS, normalizeAdMark, type AdMark } from '../../../src/shared/adSources'
import { cleanManualCountry, countryByName, MANUAL_COUNTRY_CODE, normalizeCountry } from '../../../src/shared/countries'
import { ownerDay } from '../../../src/shared/ownerTime'
import { openDatabase, transaction } from './database.js'
import { originOf, type SignInListener } from './ownerSignIn.js'
import { ipRateKey, isLoopbackIp, normalizeIp } from './securityGuard.js'

export type AccountKind = 'user' | 'streamer'
export type AccountMode = 'pvp' | 'pve' | 'seasonal'
export const ACCOUNT_MODES: readonly AccountMode[] = ['pvp', 'pve', 'seasonal']

/** Referral users get a 3-day trial (docs/product-roadmap-and-business-model.md, "Subscription model"). */
export const REFERRAL_TRIAL_MS = 3 * 24 * 60 * 60 * 1000
/**
 * Every new account gets two free days (owner, 02.11.2026: «теперь при регистрации дается 2 пробных дня»; one day since
 * 12.10.2026), counted from the first sign-in in an app, not from registration (owner, 12.10.2026: «сутки должны
 * начинаться после первого входа в приложение»): see claimTrialDevice.
 */
export const WELCOME_TRIAL_MS = 2 * 24 * 60 * 60 * 1000
/**
 * The free days count from the first raid (owner, 08.11.2026: «зашли в приложение на пробном периоде, пошли в первый рейд…
 * После этого начинается отсчёт 2 дней»; «все последующие, кто будут регистрироваться, у них должна быть такая же система»).
 * From the first sign-in in an app (claimTrialDevice) the app stays open and the days wait for the PC app to see a raid
 * start in the game's logs (firstRaid) — this long at most: then they run by themselves.
 */
export const TRIAL_RAID_WAIT_MS = 7 * 24 * 60 * 60 * 1000
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000
/** Open sessions per account; a new sign-in beyond this ends the oldest one (shared accounts stay tedious). */
export const MAX_SESSIONS_PER_ACCOUNT = 10
/**
 * The owner's sessions (owner, 30.10.2026: «админ приложение для айфона… постоянно тупит аккаунт… сделай что бы не нужно
 * было входить в аккаунт»): OWNER_SESSION_TTL_MS from the last use instead of a fixed week, renewed at most every
 * SESSION_RENEW_STEP_MS, and OWNER_MAX_SESSIONS open at once — his PC apps, phones, the site and the admin app never
 * push each other out.
 */
export const OWNER_SESSION_TTL_MS = 90 * 24 * 60 * 60 * 1000
export const OWNER_MAX_SESSIONS = 50
const SESSION_RENEW_STEP_MS = 60 * 60 * 1000
/** Failed password sign-ins per e-mail per hour, whatever the IP (credential stuffing from many addresses). */
export const LOGIN_FAILURES_PER_EMAIL = 10
const VISIT_DEDUPE_MS = 24 * 60 * 60 * 1000
/**
 * An account made without any code from the address that opened a streamer's link in this time before counts for that
 * streamer as a registration «после перехода по ссылке» (owner, 03.11.2026: «люди нажимали по его ссылке, листали сайт,
 * а потом регистрировались сами… сделай реальное количество регистраций»): mostly viewers who download the app from the
 * link and register in it, where nothing knows the code. Statistics only — no discount, no streamer's share, no free days.
 */
export const LINK_ATTRIBUTION_MS = 7 * 24 * 60 * 60 * 1000

const SCRYPT_KEYLEN = 64
const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }

interface Account {
  id: string
  email: string
  salt: Buffer
  passwordHash: Buffer
  kind: AccountKind
  createdAt: number
  /** Streamer's own referral code (only for kind === 'streamer'). */
  referralCode?: string
  /** Streamer code this account was attributed to (set once, server-side validated). */
  referredBy?: string
  referredAt?: number
  nicknames: Partial<Record<AccountMode, string>>
  /** The country named at registration (ISO 3166-1 alpha-2); none for accounts from before 13.10.2026 until they set it. */
  country?: string
  /** A country typed by hand («Моей страны нет в списке», country = MANUAL_COUNTRY_CODE): the player's own text. */
  countryOther?: string
  /** End of the free period once it has started. None for older accounts and while it waits for the first app sign-in. */
  trialEndsAt?: number
  /** The free period not started yet (a day, three with a streamer's code): it starts at the first sign-in in an app. */
  trialPendingMs?: number
  /** The free period was refused: this e-mail (canonical form) or device already had one (trial_claims). */
  trialDenied: boolean
  /** The free time that starts with the first raid (firstRaid), while it waits for it; trialEndsAt is its latest end. */
  trialRaidMs?: number
  /** Until when it waits for that raid (TRIAL_RAID_WAIT_MS from the first sign-in); after this it runs by itself. */
  trialRaidWaitUntil?: number
  /** «Срок скрыт» (term_hidden_at): no end date in the player's views; a streamer's free access ends with his paid days. */
  termHidden: boolean
}

export interface ReferralStats {
  visits: number
  /** Every registration the link brought: with the code, and without it after a visit (`linkRegistrations`). */
  registrations: number
  /** Of them, accounts made without a code from an address that opened the link shortly before (LINK_ATTRIBUTION_MS). */
  linkRegistrations: number
  activeSubscriptions: number
  /** How many referred accounts have paid at least once (owner, 25.11.2026: «сколько оплатили»). */
  payers?: number
  /** Paid by referred users, roubles (owner, 25.11.2026: «на какую сумму» — now shown in the streamer's own cabinet too). */
  revenue?: { amount: number; currency: 'RUB' }
  earnings: { amount: number; currency: 'RUB' }
}

/** Paid periods and referral revenue (PaymentStore); amounts in kopecks. */
export interface SubscriptionSource {
  paidUntil(accountId: string): number | undefined
  referralStats(code: string): { activeSubscriptions: number; revenue: number; earnings: number; payers: number }
  /** Paid subscriptions of referred users grouped by period key (see `periodKeySql`). */
  referralSeries(code: string, keySql: (column: string) => string): Array<{ key: string; payments: number; months: Record<string, number>; revenue: number; earnings: number }>
  /** The streamer's share for new payments, 0–100 (PaymentStore.percentFor). */
  percentFor?(code: string): number
}

export type StatsPeriod = 'day' | 'month' | 'year'
/** Statistics days follow Moscow time (UTC+3, no daylight saving). */
const STATS_OFFSET_MS = 3 * 60 * 60 * 1000
const PERIOD_LENGTH: Record<StatsPeriod, number> = { day: 10, month: 7, year: 4 }
/**
 * SQL that turns a millisecond timestamp column into the period key: 2026-10-01 / 2026-10 / 2026. `offsetMs`: the
 * owner's admin panel counts its days in its own time (adminStore.ts); the streamers' tables in Moscow time.
 */
export const periodKeySql = (period: StatsPeriod, offsetMs = STATS_OFFSET_MS) => (column: string) => `substr(strftime('%Y-%m-%d', (${column} + ${offsetMs}) / 1000, 'unixepoch'), 1, ${PERIOD_LENGTH[period]})`
const statsDay = (time: number) => new Date(time + STATS_OFFSET_MS).toISOString().slice(0, 10)
/** The accounts a streamer's code (`?`) has only through a link visit: still without any code of their own. */
/** «Пригласи друга»: the code of a player this account invited itself. */
export const MUTUAL_INVITE_MESSAGE = 'Этот игрок пришёл по вашему коду — пригласить друг друга нельзя'
const LINK_ONLY = 'link_visit_code = ? AND referred_by IS NULL AND invited_by IS NULL'

export interface ReferralSeriesRow {
  period: string
  visits: number
  /** With the code and, of them, `linkRegistrations` without it after a visit (as in ReferralStats). */
  registrations: number
  linkRegistrations: number
  /** Successful payments by referred users and how many of them were for 1 / 3 / 6 / 12 months. */
  payments: number
  months: { '1m': number; '3m': number; '6m': number; '12m': number }
  /** Owner only (left out of the streamer's own table). */
  revenue?: number
  earnings: number
}

export interface AccountView {
  email: string
  kind: AccountKind
  createdAt: string
  referralCode?: string
  referredBy?: string
  /** Came with a friend's code («Пригласи друга»): the first month is discounted until the first payment. */
  invitedByFriend?: true
  /** The Escape from Tarkov nickname, one for all modes. */
  nickname?: string
  /** The same nickname under every mode (for builds before the single nickname); empty without one. */
  nicknames: Partial<Record<AccountMode, string>>
  /**
   * The country named at registration (ISO 3166-1 alpha-2, src/shared/countries.ts); absent for accounts from before
   * the question (13.10.2026) until the player sets it in the cabinet.
   */
  country?: string
  /** «XX» (MANUAL_COUNTRY_CODE): the country the player typed by hand, as typed (src/shared/countries.ts). */
  countryOther?: string
  /**
   * The account has no country yet: the apps and the cabinet show «Укажите страну» until it is set (POST
   * /v1/accounts/me/initial-country). Absent once it has one, and from servers before 15.10.2026 (no window then).
   */
  needsCountry?: true
  /** `lifetime`: streamers use the service free of charge, for good. */
  subscription: {
    status: 'active' | 'trial' | 'inactive'; paidUntil?: string; trialEndsAt?: string; lifetime?: true
    /** The free period waits for the first sign-in in an app (status stays 'inactive' until then): its length, days. */
    trialPendingDays?: number
    /**
     * The free days wait for the first raid (status 'trial', the app is open; trialEndsAt is the latest they can end):
     * their length, days. Absent once the raid came or the wait is over (AccountStore.firstRaid).
     */
    trialRaidDays?: number
    /**
     * «Срок скрыт» (owner, 27.11.2026): the subscription is active and its end is not shown to the player (no paidUntil):
     * the cabinet says «Подписка активна»; once it is over, «Не активна» as for anyone.
     */
    termHidden?: true
  }
  /** «Удалить аккаунт» was requested: the account is deleted at this time unless the player cancels (scheduleDeletion). */
  deletionAt?: string
  stats?: ReferralStats
  /**
   * A streamer with a 0 % share (owner, 30.10.2026: «в его кабинете… не должно быть упоминаний о проценте и заработке,
   * просто статистика»): the cabinet shows the statistics only — no earnings, no payouts.
   */
  statsOnly?: true
  /** The service owner (e-mail listed in TARKOV_OWNER_EMAILS): sees the owner section of the website. */
  owner?: true
  /**
   * The Apple reviewer's test account (e-mail listed in TARKOV_STORE_REVIEW_EMAILS; owner, 12.11.2026: «там не должно быть
   * не единого упоминания о платной подписке», nor «Пригласи друга»): the apps and the site show no subscription, payment,
   * price, donation or invitation for it.
   */
  storeReview?: true
  /** Verified phone number, masked (+7 ••• •••-45-67); the full number is never sent back. */
  phone?: { masked: string; verifiedAt: string }
  /** When the e-mail was confirmed with a one-time code (services/emailAuth.ts); absent = not confirmed yet. */
  emailVerifiedAt?: string
  /** The Escape from Tarkov account found in this player's game logs (desktop app), masked («••••289»). */
  eftAccount?: { masked: string; boundAt: string }
}

/** «+7 ••• •••-45-67»: enough for the owner of the number to recognise it. */
export function maskPhone(phone: string) {
  const digits = phone.replace(/\D/g, '')
  const country = digits.startsWith('7') ? '7' : digits.slice(0, Math.max(1, digits.length - 10))
  return `+${country} ••• •••-${digits.slice(-4, -2)}-${digits.slice(-2)}`
}

/** Owner e-mails from `TARKOV_OWNER_EMAILS` (comma, semicolon or space separated), set by the owner's desktop app. */
export function parseOwnerEmails(raw: string | undefined) {
  return [...new Set((raw ?? '').split(/[\s,;]+/).map((email) => email.trim().toLowerCase()).filter((email) => z.string().email().max(254).safeParse(email).success))]
}

/** Campaign label of an audience link (`/r/CODE?c=youtube`): lowercase latin letters, digits, «_» or «-». */
export const CAMPAIGN = /^[a-z0-9_-]{1,32}$/
export function normalizeCampaign(raw: unknown) {
  const value = typeof raw === 'string' ? raw.trim().toLowerCase() : ''
  return CAMPAIGN.test(value) ? value : undefined
}

/** Documents a user accepts with a checkbox; the version is the date of the published text (website/src/legal). */
export type ConsentKind = 'registration' | 'payment'
export const CONSENT_VERSION = /^\d{4}-\d{2}-\d{2}(\.\d{1,3})?$/

export class AccountError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

function hashPassword(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password.normalize('NFKC'), salt, SCRYPT_KEYLEN, SCRYPT_OPTIONS, (error, key) => (error ? reject(error) : resolve(key)))
  })
}

/** A fresh salt and its scrypt hash (a pending registration keeps only these, never the password). */
export async function newPasswordHash(password: string) {
  const salt = randomBytes(16)
  return { salt, hash: await hashPassword(password, salt) }
}

/** Only the SHA-256 of a session token is stored, so a database copy does not reveal usable tokens. */
export function tokenDigest(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

/** Visitor addresses are not stored in clear text: only a digest bound to the referral code. */
function visitorDigest(code: string, visitorKey: string) {
  return createHash('sha256').update(`${code}\u0000${visitorKey}`).digest('hex')
}

/**
 * The network a streamer's link was opened from and an account made from (the IPv4 address, the /64 of an IPv6 one:
 * securityGuard ipRateKey — a phone and a PC behind one home router share it), kept only as this digest.
 * Undefined for a loopback or unreadable address: those say nothing about who is behind them.
 */
export function linkNetDigest(ip: string) {
  if (!normalizeIp(ip) || isLoopbackIp(ip)) return undefined
  return createHash('sha256').update(`link\u0000${ipRateKey(ip)}`).digest('hex')
}

/** The registration address is kept only as this digest: enough to see two accounts made from one address. */
export function signupDigest(ip: string) {
  return createHash('sha256').update(`signup\u0000${ip}`).digest('hex')
}

/** An Escape from Tarkov AccountId (digits from the game logs) is kept only as this digest. */
export function eftDigest(eftAccountId: string) {
  return createHash('sha256').update(`eft\u0000${eftAccountId}`).digest('hex')
}

/** A country that is not an assigned ISO 3166-1 code (src/shared/countries.ts). */
export const COUNTRY_INVALID_MESSAGE = 'Неизвестная страна. Выберите страну из списка.'
/** A registration without a country: only an app from before the question (13.10.2026) sends one, its form has no field. */
/** «Ввести вручную»: what the server keeps of a country typed by hand (src/shared/countries.ts cleanManualCountry). */
export const MANUAL_COUNTRY_MESSAGE = 'Название страны: до 60 символов, только буквы, пробелы и дефисы.'
/** «Укажите страну» once the account has one: changing it is «Страна» in the cabinet. */
export const COUNTRY_ALREADY_SET = 'Страна уже указана. Изменить её после регистрации нельзя — если она указана неверно, напишите в поддержку.'
/** «Войти через Google» is not offered in Russia (owner, 15.11.2026; Russian sites may not use a foreign sign-in). */
export const GOOGLE_RUSSIA_MESSAGE = 'Вход через Google недоступен для России. Войдите по e-mail и паролю.'
export const GOOGLE_OWNER_MESSAGE = 'Для этого аккаунта вход через Google недоступен. Войдите по e-mail и паролю.'
export const COUNTRY_REQUIRED_MESSAGE = 'Укажите страну. Если в форме регистрации нет поля «Страна», обновите приложение или зарегистрируйтесь на сайте raidos.app.'

/**
 * The country of a registration or of «Страна» in the cabinet as stored: the upper-case code, or null when none was
 * given (apps from before the question). Anything that is not an assigned code is refused with 400.
 */
function storedCountry(raw: string | undefined) {
  if (raw === undefined) return null
  const code = normalizeCountry(raw)
  if (!code) throw new AccountError(400, COUNTRY_INVALID_MESSAGE)
  return code
}

/** The answer when the game account already belongs to another Raid OS account. */
export const EFT_IN_USE_MESSAGE = 'Этот аккаунт Escape from Tarkov уже используется: он привязан к другому аккаунту Raid OS.'
/** The answer when this Raid OS account is bound to another game account than the one the logs show. */
export const EFT_OTHER_MESSAGE = 'К этому аккаунту Raid OS привязан другой аккаунт Escape from Tarkov.'
/** «Спор за игровой аккаунт» (routes/eftCases.ts): no such case. */
export const EFT_DISPUTE_MISSING = 'Дело не найдено'

/**
 * Why a device may not use an account (owner, 13.10.2026: one game account — one Raid OS account, both ways):
 * `in-use` — the game account in its logs belongs to another Raid OS account; `other-account` — this Raid OS account
 * is bound to another game account. `seen` / `bound`: the game accounts, masked (••••123).
 */
export interface EftBlock { kind: 'in-use' | 'other-account'; seen: string; bound?: string }

export class EftConflictError extends AccountError {
  constructor(readonly block: EftBlock) {
    super(409, block.kind === 'in-use' ? EFT_IN_USE_MESSAGE : EFT_OTHER_MESSAGE)
  }
}

/** The 403 of an entitlement or paid-data request from a device that eftBlock refuses (the app shows its own screen). */
export function eftConflictBody(block: EftBlock) {
  return { error: block.kind === 'in-use' ? EFT_IN_USE_MESSAGE : EFT_OTHER_MESSAGE, code: 'eft_conflict', conflict: block.kind, seen: block.seen, ...(block.bound ? { bound: block.bound } : {}) }
}

/**
 * The canonical form of an e-mail for anti-abuse checks (never for sign-in): lowercase, «+tag» dropped, and for
 * Gmail (gmail.com / googlemail.com) the dots of the local part dropped too — all of these reach the same mailbox.
 */
export function canonicalEmail(email: string) {
  const key = email.trim().toLowerCase()
  const at = key.lastIndexOf('@')
  if (at <= 0) return key
  let local = key.slice(0, at)
  let domain = key.slice(at + 1)
  const plus = local.indexOf('+')
  if (plus > 0) local = local.slice(0, plus)
  if (domain === 'googlemail.com') domain = 'gmail.com'
  if (domain === 'gmail.com') local = local.replace(/\./g, '')
  return `${local}@${domain}`
}

/** What `trial_claims` keeps of an e-mail: a digest of its canonical form (survives «Удалить аккаунт»). */
export function trialEmailDigest(email: string) {
  return createHash('sha256').update(`trial\u0000${canonicalEmail(email)}`).digest('hex')
}

export function normalizeReferralCode(code: string) {
  return code.trim().toUpperCase()
}

const REFERRAL_CODE = /^[A-Z0-9_-]{3,24}$/
export const NICKNAME = /^[a-zA-Z0-9_-]{3,15}$/

type Row = Record<string, unknown>

/**
 * One Escape from Tarkov nickname for every mode (owner, 10.10.2026: a character has the same nickname in PvP, PvE and
 * «Сезон»). The column still holds a per-mode JSON map, written with the same value in all three keys, so builds that
 * read `nicknames[mode]` keep working and a rollback finds valid data. Older rows may hold different values per mode:
 * the nickname is then the first of PvP → PvE → «Сезон».
 */
export function primaryNickname(nicknames: Partial<Record<AccountMode, string>>): string | undefined {
  for (const mode of ACCOUNT_MODES) if (nicknames[mode]) return nicknames[mode]
  return undefined
}

/** The per-mode map for builds that still read `nicknames[mode]`: the one nickname in every mode, or nothing. */
export function nicknamesFor(nickname: string | undefined): Partial<Record<AccountMode, string>> {
  return nickname ? Object.fromEntries(ACCOUNT_MODES.map((mode) => [mode, nickname])) : {}
}

/** The one Escape from Tarkov nickname kept in an `accounts.nicknames` value (found by the PC app in the game logs). */
export function storedNickname(raw: unknown): string | undefined {
  return primaryNickname(parseNicknames(raw))
}

function parseNicknames(raw: unknown): Partial<Record<AccountMode, string>> {
  try {
    const parsed = JSON.parse(String(raw ?? '{}')) as Record<string, unknown>
    const result: Partial<Record<AccountMode, string>> = {}
    for (const mode of ACCOUNT_MODES) if (typeof parsed[mode] === 'string' && NICKNAME.test(parsed[mode] as string)) result[mode] = parsed[mode] as string
    return result
  } catch {
    return {}
  }
}

function toAccount(row: Row | undefined): Account | undefined {
  if (!row) return undefined
  return {
    id: String(row.id),
    email: String(row.email),
    salt: Buffer.from(row.salt as Uint8Array),
    passwordHash: Buffer.from(row.password_hash as Uint8Array),
    kind: row.kind === 'streamer' ? 'streamer' : 'user',
    createdAt: Number(row.created_at),
    referralCode: row.referral_code == null ? undefined : String(row.referral_code),
    referredBy: row.referred_by == null ? undefined : String(row.referred_by),
    referredAt: row.referred_at == null ? undefined : Number(row.referred_at),
    nicknames: parseNicknames(row.nicknames),
    country: row.country == null ? undefined : String(row.country),
    countryOther: row.country_other == null ? undefined : String(row.country_other),
    trialEndsAt: row.trial_ends_at == null ? undefined : Number(row.trial_ends_at),
    trialPendingMs: row.trial_pending_ms == null ? undefined : Number(row.trial_pending_ms),
    trialDenied: row.trial_denied != null,
    trialRaidMs: row.trial_raid_ms == null ? undefined : Number(row.trial_raid_ms),
    trialRaidWaitUntil: row.trial_raid_wait_until == null ? undefined : Number(row.trial_raid_wait_until),
    termHidden: row.term_hidden_at != null,
  }
}

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    salt BLOB NOT NULL,
    password_hash BLOB NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('user','streamer')),
    created_at INTEGER NOT NULL,
    referral_code TEXT UNIQUE,
    referred_by TEXT,
    referred_at INTEGER,
    nicknames TEXT NOT NULL DEFAULT '{}');
  CREATE INDEX IF NOT EXISTS accounts_referred_by ON accounts(referred_by);
  CREATE TABLE IF NOT EXISTS sessions (
    digest TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
  CREATE TABLE IF NOT EXISTS referral_visits (
    code TEXT PRIMARY KEY,
    visits INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS referral_visit_seen (
    visitor TEXT PRIMARY KEY,
    seen_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS referral_visit_days (
    code TEXT NOT NULL,
    day TEXT NOT NULL,
    visits INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (code, day));
  CREATE TABLE IF NOT EXISTS streamer_invites (
    digest TEXT PRIMARY KEY,
    code TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    used_by TEXT REFERENCES accounts(id) ON DELETE SET NULL,
    used_at INTEGER);
  CREATE TABLE IF NOT EXISTS referral_visit_campaigns (
    code TEXT NOT NULL,
    campaign TEXT NOT NULL,
    day TEXT NOT NULL,
    visits INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (code, campaign, day));
  -- The networks that opened a streamer's link (linkNetDigest, never the address) and whose link they opened last:
  -- an account made without a code from one of them within LINK_ATTRIBUTION_MS counts for that streamer. Swept after it.
  CREATE TABLE IF NOT EXISTS referral_link_nets (
    net TEXT PRIMARY KEY,
    code TEXT NOT NULL,
    visited_at INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS referral_link_nets_at ON referral_link_nets(visited_at);
  -- «Реклама» (src/shared/adSources.ts): visits of an ad's link per platform, campaign ('' — none) and owner's day, and
  -- the networks that opened one lately (linkNetDigest): an account made from one within AD_ATTRIBUTION_MS gets its mark.
  CREATE TABLE IF NOT EXISTS ad_visit_days (
    source TEXT NOT NULL,
    campaign TEXT NOT NULL,
    day TEXT NOT NULL,
    visits INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (source, campaign, day));
  CREATE TABLE IF NOT EXISTS ad_link_nets (
    net TEXT PRIMARY KEY,
    source TEXT NOT NULL,
    campaign TEXT NOT NULL,
    visited_at INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS ad_link_nets_at ON ad_link_nets(visited_at);
  CREATE TABLE IF NOT EXISTS account_consents (
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    version TEXT NOT NULL,
    accepted_at INTEGER NOT NULL,
    PRIMARY KEY (account_id, kind, version));
  -- Who already had the streamer-code trial: by canonical e-mail digest and by app device. No foreign key and never
  -- purged by deleteAccount(), so deleting the account and registering again does not give a second trial.
  CREATE TABLE IF NOT EXISTS trial_claims (
    email_canon_hash TEXT NOT NULL,
    device_id TEXT,
    account_id TEXT NOT NULL,
    at INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS trial_claims_email ON trial_claims(email_canon_hash);
  CREATE INDEX IF NOT EXISTS trial_claims_device ON trial_claims(device_id);
  CREATE INDEX IF NOT EXISTS trial_claims_account ON trial_claims(account_id);
  -- The Escape from Tarkov account of a Raid OS account: the AccountId the desktop app reads from the game logs, kept as
  -- a digest (eftDigest) and its last digits. One game account belongs to one Raid OS account and one Raid OS account
  -- to one game account (owner, 13.10.2026; bindEftAccount, eftBlock); «Пригласи друга» counts one friend per game
  -- account (services/invites.ts). Deleted with the account; the owner can unbind it (unbindEftAccount).
  CREATE TABLE IF NOT EXISTS eft_accounts (
    account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
    eft_digest TEXT NOT NULL UNIQUE,
    eft_hint TEXT NOT NULL,
    bound_at INTEGER NOT NULL);
  -- The game account each app device of an account saw last in its logs (bindEftAccount; the device is the one the
  -- reporting session registered). eftBlock checks it on every entitlement and paid-data request. Deleted with the account.
  CREATE TABLE IF NOT EXISTS eft_reports (
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    device_id TEXT NOT NULL,
    eft_digest TEXT NOT NULL,
    eft_hint TEXT NOT NULL,
    at INTEGER NOT NULL,
    PRIMARY KEY (account_id, device_id));
  -- Game accounts that already had a free period: one free period per game account (owner, 13.10.2026). No foreign key
  -- and never purged by deleteAccount(), like trial_claims.
  CREATE TABLE IF NOT EXISTS eft_trial_claims (
    eft_digest TEXT PRIMARY KEY,
    account_id TEXT NOT NULL,
    at INTEGER NOT NULL);
`

/**
 * Columns added after the first release (owner admin panel); older databases get them on start, NULL for every
 * existing account: `blocked_at` — sign-in blocked by the owner, `last_seen_at` — last authenticated request (updated
 * at most every few minutes), `referral_disabled_at` — the owner switched the streamer's link off.
 */
const ADDED_ACCOUNT_COLUMNS: Array<[string, string]> = [
  ['blocked_at', 'INTEGER'],
  // «Удалить аккаунт»: the row stays (payments refer to it) but holds no personal data any more.
  ['deleted_at', 'INTEGER'],
  ['last_seen_at', 'INTEGER'],
  ['referral_disabled_at', 'INTEGER'],
  // Verified phone number in E.164 (services/phoneAuth.ts): set only after an SMS code was confirmed.
  ['phone', 'TEXT'],
  ['phone_verified_at', 'INTEGER'],
  // E-mail confirmed with a one-time code (services/emailAuth.ts).
  ['email_verified_at', 'INTEGER'],
  // 1 for every account that already existed when e-mail confirmation was introduced (see the constructor).
  ['email_grandfathered', 'INTEGER NOT NULL DEFAULT 0'],
  // «Пригласи друга» (services/invites.ts): the player's own code, who invited this account (account id) and when,
  // and a digest of the address the account was registered from (anti-abuse; never the address itself).
  ['invite_code', 'TEXT'],
  ['invited_by', 'TEXT'],
  ['invited_at', 'INTEGER'],
  ['signup_ip', 'TEXT'],
  // Canonical e-mail (canonicalEmail) of a working account: one person cannot hold several accounts through
  // «name+1@», «n.a.m.e@gmail.com»… NULL once the account is deleted.
  ['email_canon', 'TEXT'],
  // Set when the free period was refused (trial_claims): the referral still counts for the streamer.
  ['trial_denied', 'INTEGER'],
  // End of the free period (WELCOME_TRIAL_MS, REFERRAL_TRIAL_MS with a streamer's code) once it has started. Accounts
  // from before 12.10.2026 have it only for a streamer's code (filled in from referred_at, see the constructor).
  ['trial_ends_at', 'INTEGER'],
  // The length of a free period that has not started yet: it starts at the first sign-in in an app (claimTrialDevice).
  ['trial_pending_ms', 'INTEGER'],
  // Free days waiting for the first raid (TRIAL_RAID_WAIT_MS, firstRaid): their length, and until when they wait. Both
  // NULL once the raid came or the wait is over; trial_ends_at holds their latest end meanwhile.
  ['trial_raid_ms', 'INTEGER'],
  ['trial_raid_wait_until', 'INTEGER'],
  // The country named at registration (owner, 13.10.2026: «при регистрации нужно указать страну»): an ISO 3166-1
  // alpha-2 code from src/shared/countries.ts. NULL for the accounts from before; they can set it in the cabinet.
  ['country', 'TEXT'],
  // «Укажите страну» (owner, 15.10.2026): a country typed by hand (country = 'XX', MANUAL_COUNTRY_CODE), and when an
  // account without a country got one (NULL: it had one from registration or from before this column) — the owner's
  // notices to «Не указана» still reach the accounts that had none when they were sent (services/noticeStore.ts).
  ['country_other', 'TEXT'],
  ['country_set_at', 'INTEGER'],
  // «Удалить аккаунт» by the player (owner, 20.10.2026: «аккаунт будет удалён через 10 дней»): when the scheduled
  // deletion runs (runDueDeletions); NULL — none requested, or cancelled.
  ['deletion_at', 'INTEGER'],
  // When the owner opened BZB's CIS pages in roubles to this account from Russia (services/bezebee.ts bezebeeRegionOf,
  // services/adminStore.ts setBezebeeAllowed); NULL — Russia pays through ЮKassa only.
  ['bezebee_ru_at', 'INTEGER'],
  // Made without any code from an address that had just opened this streamer's link (LINK_ATTRIBUTION_MS): counted in
  // his registrations «после перехода по ссылке». Only while the account has no code (referred_by, invited_by).
  ['link_visit_code', 'TEXT'],
  // «Реклама» (owner, 09.11.2026): the ad the account came from — the label the site kept from the ad's link, else the
  // ad link this network opened within AD_ATTRIBUTION_MS. Statistics only.
  ['ad_source', 'TEXT'],
  ['ad_campaign', 'TEXT'],
  // «Срок скрыт» (owner, 27.11.2026, about a streamer: «Сделай ему на год. Но в личном кабинете… пусть пишется у него подписка
  // активна… не надо писать, сколько у него осталось… Когда срок выйдет, у него уже будет срок подписки вышел»): when the owner
  // hid the term. The account's own views say «активна» without the end (AccountStore.view); a streamer then has his paid days
  // instead of the lifetime access. The owner still sees the date (services/adminStore.ts).
  ['term_hidden_at', 'INTEGER'],
]
/** «Удалить аккаунт» by the player: the account is deleted this long after the request, unless the player cancels. */
export const ACCOUNT_DELETION_DELAY_MS = 10 * 24 * 60 * 60 * 1000
/** `last_seen_at` is written at most this often per account. */
const LAST_SEEN_STEP_MS = 5 * 60 * 1000
/** Immediate registration (e-mail codes off) of a taken or owner address: one answer for both. */
export const REGISTRATION_REFUSED_MESSAGE = 'Не удалось зарегистрировать этот e-mail. Если это ваш адрес — войдите или восстановите пароль.'
export const BLOCKED_MESSAGE = 'Вход в этот аккаунт заблокирован. Напишите в поддержку.'

/** Streamer invitation links live a week and work once. */
export const STREAMER_INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000

export class AccountStore {
  private readonly db: DatabaseSync
  private readonly ownsDb: boolean
  /** Dummy hash so a login for an unknown e-mail costs the same scrypt work as a real one. */
  private readonly dummySalt = randomBytes(16)
  private readonly now: () => number
  private lastSweep = 0
  private subscriptions?: SubscriptionSource
  private readonly ownerEmails: ReadonlySet<string>
  /** TARKOV_STORE_REVIEW_EMAILS: the App Store reviewer's test accounts (AccountView.storeReview). */
  private readonly storeReviewEmails: ReadonlySet<string>

  /** `ownerEmails` defaults to TARKOV_OWNER_EMAILS (the owner's desktop app passes it to the API process). */
  /**
   * The 3 free days for a streamer's code. The live server turns them off (server/src/index.ts: the streamer programme is
   * paused, owner 09.10.2026) — the code still records the referral and the account keeps its one free day like any
   * other; trials granted before keep running out.
   */
  private readonly streamerTrial: boolean

  /**
   * The free days count from the first raid (TRIAL_RAID_WAIT_MS, waitForFirstRaid): the live server turns it on
   * (server/src/index.ts); off, they start at the first sign-in in an app as before 08.11.2026 (most tests).
   */
  private readonly trialFromFirstRaid: boolean

  /** Every Raid OS account a game account was bound to, and the cases of a game account back after a deletion (services/eftLedger.ts). */
  readonly eftLedger: EftLedger
  /** Told of a new case (app.ts: the owner's «Отчёты» badge and table). */
  onEftRebind?: (caseId: number) => void
  /** «Спор за игровой аккаунт» changed by itself: a case opened (its id), or cases were taken back or closed (app.ts: the badge). */
  onEftDispute?: (caseId?: number) => void

  constructor(options: { now?: () => number; db?: DatabaseSync; ownerEmails?: readonly string[]; storeReviewEmails?: readonly string[]; streamerTrial?: boolean; trialFromFirstRaid?: boolean } = {}) {
    this.now = options.now ?? Date.now
    this.streamerTrial = options.streamerTrial ?? true
    this.trialFromFirstRaid = options.trialFromFirstRaid ?? false
    this.ownerEmails = new Set(options.ownerEmails ? parseOwnerEmails(options.ownerEmails.join(',')) : parseOwnerEmails(process.env.TARKOV_OWNER_EMAILS))
    this.storeReviewEmails = new Set(parseOwnerEmails(options.storeReviewEmails ? options.storeReviewEmails.join(',') : process.env.TARKOV_STORE_REVIEW_EMAILS))
    this.ownsDb = !options.db
    this.db = options.db ?? openDatabase(':memory:')
    this.db.exec(SCHEMA)
    const columns = new Set((this.db.prepare('PRAGMA table_info(accounts)').all() as Row[]).map((row) => String(row.name)))
    for (const [name, type] of ADDED_ACCOUNT_COLUMNS) if (!columns.has(name)) this.db.exec(`ALTER TABLE accounts ADD COLUMN ${name} ${type}`)
    // Owner grandfathering. Owner rights now need a confirmed e-mail (see isOwner()), but accounts registered before
    // e-mail codes existed could never confirm theirs. So, exactly once — on the start that adds the column — every
    // account that exists at that moment is marked `email_grandfathered = 1` and keeps the owner rights it had.
    // Accounts created afterwards are never grandfathered: they must confirm their e-mail first. Because this runs only
    // when the column is missing, a later restart cannot grandfather anybody new.
    if (!columns.has('email_grandfathered')) this.db.exec('UPDATE accounts SET email_grandfathered = 1')
    // The free period used to be computed from referred_at; once, when the column appears, it is written down for those
    // accounts, so their trials end exactly as before. Older accounts without a streamer's code get no free day.
    if (!columns.has('trial_ends_at')) this.db.prepare('UPDATE accounts SET trial_ends_at = referred_at + ? WHERE referred_at IS NOT NULL').run(REFERRAL_TRIAL_MS)
    // Once, when the pending column appears: the free period of an account that has never signed in to an app (no
    // device, services/entitlement.ts) was running out unused — it now waits for that first sign-in, at its full length.
    if (!columns.has('trial_pending_ms')) {
      const devices = this.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'account_devices'").get() !== undefined
      this.db.prepare(`UPDATE accounts SET trial_pending_ms = MIN(MAX(trial_ends_at - COALESCE(referred_at, created_at), ?), ?), trial_ends_at = NULL
        WHERE trial_ends_at IS NOT NULL AND trial_denied IS NULL AND kind = 'user' AND deleted_at IS NULL${devices ? ' AND NOT EXISTS (SELECT 1 FROM account_devices d WHERE d.account_id = accounts.id)' : ''}`)
        .run(WELCOME_TRIAL_MS, REFERRAL_TRIAL_MS)
    }
    // A verified number belongs to one account only.
    this.db.exec('CREATE UNIQUE INDEX IF NOT EXISTS accounts_phone ON accounts(phone) WHERE phone IS NOT NULL')
    this.db.exec('CREATE UNIQUE INDEX IF NOT EXISTS accounts_invite_code ON accounts(invite_code) WHERE invite_code IS NOT NULL')
    this.db.exec('CREATE INDEX IF NOT EXISTS accounts_invited_by ON accounts(invited_by)')
    this.db.exec('CREATE INDEX IF NOT EXISTS accounts_link_visit_code ON accounts(link_visit_code)')
    this.db.exec('CREATE INDEX IF NOT EXISTS accounts_ad_source ON accounts(ad_source) WHERE ad_source IS NOT NULL')
    this.db.exec('CREATE INDEX IF NOT EXISTS accounts_email_canon ON accounts(email_canon)')
    // Accounts from before the canonical e-mail / trial claims: filled in once (only rows still missing them).
    for (const row of this.db.prepare('SELECT id, email FROM accounts WHERE email_canon IS NULL AND deleted_at IS NULL').all() as Row[]) {
      this.db.prepare('UPDATE accounts SET email_canon = ? WHERE id = ?').run(canonicalEmail(String(row.email)), String(row.id))
    }
    for (const row of this.db.prepare("SELECT id, email, referred_at FROM accounts WHERE referred_at IS NOT NULL AND trial_denied IS NULL AND deleted_at IS NULL AND kind = 'user' AND NOT EXISTS (SELECT 1 FROM trial_claims c WHERE c.account_id = accounts.id)").all() as Row[]) {
      this.db.prepare('INSERT INTO trial_claims (email_canon_hash, device_id, account_id, at) VALUES (?, NULL, ?, ?)').run(trialEmailDigest(String(row.email)), String(row.id), Number(row.referred_at))
    }
    // Game accounts bound before «one free period per game account» (owner, 13.10.2026): those whose account had one.
    this.db.exec(`INSERT OR IGNORE INTO eft_trial_claims (eft_digest, account_id, at)
      SELECT e.eft_digest, e.account_id, e.bound_at FROM eft_accounts e JOIN accounts a ON a.id = e.account_id
      WHERE a.trial_ends_at IS NOT NULL AND a.trial_denied IS NULL`)
    // «Аккаунты Таркова» (services/eftLedger.ts): after the columns above, so the backfill sees deleted_at.
    this.eftLedger = new EftLedger(this.db, this.now, (accountId) => this.eftStanding(accountId))
  }

  /** The shared database handle (the owner's admin panel reads statistics from it, services/adminStore.ts). */
  get database() {
    return this.db
  }

  /** The store's clock (tests set it), shared with the admin panel's statistics. */
  get clock() {
    return this.now
  }

  /** Configured owner e-mails (lowercase). */
  get owners(): ReadonlySet<string> {
    return this.ownerEmails
  }

  /** Payments (index.ts): paid subscriptions and streamer revenue. */
  attachSubscriptions(source: SubscriptionSource) {
    this.subscriptions = source
  }

  /** What a payment needs to know about the payer. */
  billingInfo(accountId: string) {
    const account = this.mustGet(accountId)
    return { id: account.id, email: account.email, ...(account.referredBy ? { referredBy: account.referredBy } : {}) }
  }

  /**
   * Immediate registration, used while e-mail codes are switched off (no provider): the account starts with an
   * unconfirmed e-mail. With e-mail codes on, registration goes through services/emailAuth.ts instead and the account
   * is created by createVerifiedAccount() only after the code is confirmed.
   */
  async register(email: string, password: string, referralCode?: string, ip?: string, country?: string, ad?: AdMark) {
    const key = email.trim().toLowerCase()
    const code = storedCountry(country)
    // Without e-mail confirmation nobody proves the address is theirs, so a listed owner e-mail cannot be registered
    // here at all (and even if it were, isOwner() would refuse an unconfirmed account). A taken address and an owner
    // address get the same answer, so the reply does not show which e-mail is the owner's.
    // Similar addresses (name+x@, n.a.m.e@gmail.com) register (owner, 13.10.2026: «блокировать по созданию похожей почты
    // не нужно»): the app then refuses a game account another Raid OS account holds (bindEftAccount), and the free
    // period stays once per mailbox (claimTrialByEmail).
    if (this.findByEmail(key) || this.ownerEmails.has(key)) throw new AccountError(409, REGISTRATION_REFUSED_MESSAGE)
    const { salt, hash } = await newPasswordHash(password)
    return this.insertAccount(key, salt, hash, referralCode, null, ip === undefined ? undefined : signupDigest(ip), code, ip === undefined ? undefined : linkNetDigest(ip), ad)
  }

  /**
   * Registration completed with an e-mail code (services/emailAuth.ts): the address is proven, so the account starts
   * confirmed — this is also how a listed owner e-mail can be registered once e-mail codes are on. Throws 409 when the
   * address got an account meanwhile. `country`, `linkNet`, `ad`: from when the registration started.
   */
  createVerifiedAccount(email: string, salt: Buffer, passwordHash: Buffer, referralCode?: string, signupIp?: string, country?: string, linkNet?: string, ad?: AdMark) {
    const key = email.trim().toLowerCase()
    const code = storedCountry(country)
    if (this.findByEmail(key)) throw new AccountError(409, 'Этот e-mail уже зарегистрирован')
    return this.insertAccount(key, salt, passwordHash, referralCode, this.now(), signupIp, code, linkNet, ad)
  }

  /**
   * «Войти через Google» (services/googleSignIn.ts; owner, 15.11.2026: for every country but Russia). Google has proved the
   * address: an account with it gets a new session (and its e-mail counts as confirmed); a new address gets an account with
   * the e-mail confirmed and a random password — «Забыли пароль?» sets a real one. A new account needs its country first
   * (`needCountry`, the same question as registration). Refused: Russia (an account of Russia, or Russia chosen for a new
   * one — GOOGLE_RUSSIA_MESSAGE) and the owner's addresses, which sign in with their password only.
   */
  async googleSignIn(rawEmail: string, input: { country?: string; referralCode?: string; ip?: string; ad?: AdMark } = {}): Promise<{ token: string; created: boolean; referralApplied: boolean } | { needCountry: true }> {
    const key = rawEmail.trim().toLowerCase()
    if (this.ownerEmails.has(key)) throw new AccountError(403, GOOGLE_OWNER_MESSAGE)
    const existing = this.findByEmail(key)
    if (existing) {
      if (existing.country === 'RU') throw new AccountError(403, GOOGLE_RUSSIA_MESSAGE)
      const token = this.startSession(existing.id)
      this.db.prepare('UPDATE accounts SET email_verified_at = ? WHERE id = ? AND email_verified_at IS NULL').run(this.now(), existing.id)
      return { token, created: false, referralApplied: false }
    }
    const country = input.country === undefined || input.country.trim() === '' ? null : storedCountry(input.country)
    if (!country) return { needCountry: true }
    if (country === 'RU') throw new AccountError(403, GOOGLE_RUSSIA_MESSAGE)
    const { salt, hash } = await newPasswordHash(randomBytes(24).toString('base64url'))
    const ip = input.ip
    const result = this.insertAccount(key, salt, hash, input.referralCode || undefined, this.now(), ip === undefined ? undefined : signupDigest(ip), country, ip === undefined ? undefined : linkNetDigest(ip), input.ad)
    return { token: result.token, created: true, referralApplied: result.referralApplied }
  }

  /**
   * An address that cannot get a new account: it has one (a similar address — name+x@, n.a.m.e@gmail.com — can, see
   * register()). Registration answers exactly as for a free address (anti-enumeration).
   */
  emailTaken(email: string) {
    return this.findByEmail(email.trim().toLowerCase()) !== undefined
  }

  /**
   * The free period goes to the first account of a canonical e-mail only. A later account (another «+tag», a
   * re-registration after «Удалить аккаунт») gets none; a streamer's code on it still counts for the streamer.
   */
  private claimTrialByEmail(accountId: string, email: string) {
    const digest = trialEmailDigest(email)
    if (this.db.prepare('SELECT 1 FROM trial_claims WHERE email_canon_hash = ? AND account_id <> ?').get(digest, accountId)) {
      this.db.prepare('UPDATE accounts SET trial_denied = ?, trial_pending_ms = NULL WHERE id = ? AND trial_denied IS NULL').run(this.now(), accountId)
      return
    }
    if (!this.db.prepare('SELECT 1 FROM trial_claims WHERE account_id = ? AND device_id IS NULL').get(accountId)) {
      this.db.prepare('INSERT INTO trial_claims (email_canon_hash, device_id, account_id, at) VALUES (?, NULL, ?, ?)').run(digest, accountId, this.now())
    }
  }

  /**
   * Called when an app (PC, phone or browser build) registers a device (services/entitlement.ts, every POST
   * /v1/entitlement): an account with a free period loses it when that device already served another account's free
   * period; otherwise the device is noted for this one, and a free period still waiting for the first sign-in in an app
   * opens the app now (owner, 12.10.2026: «сутки должны начинаться после первого входа в приложение») and counts from the
   * first raid (owner, 08.11.2026, TRIAL_RAID_WAIT_MS; waitForFirstRaid).
   */
  claimTrialDevice(accountId: string, deviceId: string) {
    const row = this.db.prepare("SELECT email, trial_ends_at, trial_pending_ms, trial_denied FROM accounts WHERE id = ? AND kind = 'user' AND deleted_at IS NULL").get(accountId) as Row | undefined
    if (!row || (row.trial_ends_at == null && row.trial_pending_ms == null) || row.trial_denied != null) return
    if (this.db.prepare('SELECT 1 FROM trial_claims WHERE device_id = ? AND account_id <> ?').get(deviceId, accountId)) {
      this.db.prepare('UPDATE accounts SET trial_denied = ?, trial_pending_ms = NULL WHERE id = ?').run(this.now(), accountId)
      return
    }
    if (!this.db.prepare('SELECT 1 FROM trial_claims WHERE device_id = ? AND account_id = ?').get(deviceId, accountId)) {
      this.db.prepare('INSERT INTO trial_claims (email_canon_hash, device_id, account_id, at) VALUES (?, ?, ?, ?)').run(trialEmailDigest(String(row.email)), deviceId, accountId, this.now())
    }
    if (row.trial_pending_ms != null) {
      // Free days waiting behind a free period still running keep waiting: they start at a sign-in after it ends
      // (owner, 03.11.2026: the one-time two days of 02.11 «должен активироваться после входа в приложение… и их тоже»).
      if (row.trial_ends_at != null && Number(row.trial_ends_at) > this.now()) return
      // Paid before this first sign-in: the free days follow the paid period instead of running out inside it (owner,
      // 02.11.2026: «если человек оплатил подписку, то к этим дням прибавляется срок подписки, они не сгорают»).
      const paidUntil = this.subscriptions?.paidUntil(accountId) ?? 0
      if (paidUntil > this.now() || !this.trialFromFirstRaid) {
        this.db.prepare('UPDATE accounts SET trial_ends_at = MAX(COALESCE(trial_ends_at, 0), ?), trial_pending_ms = NULL WHERE id = ? AND trial_pending_ms IS NOT NULL')
          .run(Math.max(this.now(), paidUntil) + Number(row.trial_pending_ms), accountId)
        return
      }
      // Otherwise the app opens now and the days wait for the first raid (TRIAL_RAID_WAIT_MS, firstRaid).
      this.waitForFirstRaid(accountId, Number(row.trial_pending_ms))
    }
  }

  /**
   * Free days `ms` long that start with the first raid: the app is open from now, at most TRIAL_RAID_WAIT_MS before they
   * run by themselves (trial_ends_at is that latest end until firstRaid). For a free period waiting for the first sign-in
   * (claimTrialDevice) and the one-time days of 08.11.2026 (services/trialBonus.ts grantRaidTrialBonus).
   */
  waitForFirstRaid(accountId: string, ms: number) {
    const waitUntil = this.now() + TRIAL_RAID_WAIT_MS
    this.db.prepare('UPDATE accounts SET trial_ends_at = MAX(COALESCE(trial_ends_at, 0), ?), trial_raid_ms = ?, trial_raid_wait_until = ?, trial_pending_ms = NULL WHERE id = ?')
      .run(waitUntil + ms, ms, waitUntil, accountId)
  }

  /**
   * The PC app saw a raid start in the game's logs (POST /v1/accounts/me/first-raid): free days waiting for the first raid
   * (waitForFirstRaid) start now, at their full length. Once they started, or past the wait (they run by themselves then),
   * nothing changes. A forged report can only start the sender's own days early. Returns whether they started now.
   */
  firstRaid(accountId: string) {
    const account = this.mustGet(accountId)
    if (account.trialRaidMs === undefined) return false
    const now = this.now()
    const starts = !account.trialDenied && account.trialRaidWaitUntil !== undefined && now < account.trialRaidWaitUntil
    if (starts) this.db.prepare('UPDATE accounts SET trial_ends_at = ? WHERE id = ?').run(now + account.trialRaidMs, account.id)
    this.db.prepare('UPDATE accounts SET trial_raid_ms = NULL, trial_raid_wait_until = NULL WHERE id = ?').run(account.id)
    return starts
  }

  /** Same scrypt cost as hashing a real password (registration of an address that already has an account). */
  async dummyPasswordHash(password: string) {
    await hashPassword(password, this.dummySalt)
  }

  /**
   * `signupIp`: digest of the registration address (signupDigest), kept only to spot invitation abuse. `linkNet`: its
   * linkNetDigest — an account without a code counts for the streamer whose link this network opened lately. `ad`: the
   * ad label the site kept from the ad's link; without one, the ad link this network opened lately (adMarkOfNet).
   */
  private insertAccount(key: string, salt: Buffer, passwordHash: Buffer, referralCode: string | undefined, verifiedAt: number | null, signupIp?: string, country: string | null = null, linkNet?: string, ad?: AdMark) {
    const id = randomBytes(12).toString('hex')
    const createdAt = this.now()
    let referredBy: string | null = null
    let invitedBy: string | null = null
    if (referralCode) {
      const code = normalizeReferralCode(referralCode)
      // An unknown or invalid code must not block registration; it is simply not applied. A streamer's code gives the
      // longer trial; a player's code («Пригласи друга») gives the discount on the first month (services/invites.ts).
      if (this.activeOwnerOfCode(code)) referredBy = code
      else invitedBy = this.playerOfCode(code) ?? null
    }
    // No code applied: the streamer whose link this network opened lately (statistics only, LINK_ATTRIBUTION_MS).
    const linkCode = referredBy === null && invitedBy === null && linkNet ? this.linkVisitCode(linkNet) : null
    // «Реклама»: whatever code the account has (statistics only, independent of the streamers' and friends' codes).
    const adMark = (ad ? normalizeAdMark(ad.source, ad.campaign) : undefined) ?? (linkNet ? this.adMarkOfNet(linkNet) : undefined)
    // The free period starts at the first sign-in in an app (claimTrialDevice), not now.
    const trialPendingMs = referredBy && this.streamerTrial ? REFERRAL_TRIAL_MS : WELCOME_TRIAL_MS
    try {
      this.db.prepare('INSERT INTO accounts (id, email, salt, password_hash, kind, created_at, referred_by, referred_at, nicknames, email_verified_at, invited_by, invited_at, signup_ip, email_canon, trial_pending_ms, country, link_visit_code, ad_source, ad_campaign) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(id, key, salt, passwordHash, 'user', createdAt, referredBy, referredBy ? createdAt : null, '{}', verifiedAt, invitedBy, invitedBy ? createdAt : null, signupIp ?? null, canonicalEmail(key), trialPendingMs, country, linkCode, adMark?.source ?? null, adMark?.campaign ?? null)
    } catch (error) {
      // UNIQUE(email) closes the race between two parallel registrations of the same address.
      if (this.findByEmail(key)) throw new AccountError(409, 'Этот e-mail уже зарегистрирован')
      throw error
    }
    this.claimTrialByEmail(id, key)
    return { token: this.createSession(id), referralApplied: referredBy !== null || invitedBy !== null }
  }

  async login(email: string, password: string) {
    return { token: this.createSession(await this.passwordAccount(email, password)) }
  }

  /**
   * The account of a right e-mail and password, without a session yet (POST /login: the owner's account then needs the
   * code from the e-mail first, createAccountsHandlers). 401 for a wrong pair, 403 for a blocked account.
   */
  async passwordAccount(email: string, password: string) {
    const account = this.findByEmail(email)
    const hash = await hashPassword(password, account?.salt ?? this.dummySalt)
    if (!account || !timingSafeEqual(hash, account.passwordHash)) throw new AccountError(401, 'Неверный e-mail или пароль')
    // Checked only after the password, so the block is not revealed to somebody who does not know it.
    if (this.isBlocked(account.id)) throw new AccountError(403, BLOCKED_MESSAGE)
    return account.id
  }

  logout(token: string) {
    this.db.prepare('DELETE FROM sessions WHERE digest = ?').run(tokenDigest(token))
  }

  /** Returns the account id for a valid, non-expired session token. */
  authenticate(token: string | undefined) {
    if (!token) return undefined
    const digest = tokenDigest(token)
    const session = this.db.prepare('SELECT s.account_id AS account_id, s.expires_at AS expires_at, a.blocked_at AS blocked_at, a.last_seen_at AS last_seen_at, a.email AS email, a.email_verified_at AS email_verified_at, a.email_grandfathered AS email_grandfathered FROM sessions s JOIN accounts a ON a.id = s.account_id WHERE s.digest = ?').get(digest) as Row | undefined
    if (!session) return undefined
    const now = this.now()
    if (Number(session.expires_at) <= now || session.blocked_at != null) { this.db.prepare('DELETE FROM sessions WHERE digest = ?').run(digest); return undefined }
    if (session.last_seen_at == null || now - Number(session.last_seen_at) >= LAST_SEEN_STEP_MS) this.db.prepare('UPDATE accounts SET last_seen_at = ? WHERE id = ?').run(now, String(session.account_id))
    // The owner's session lives on while it is used.
    if (this.ownerRights(String(session.email), session) && Number(session.expires_at) < now + OWNER_SESSION_TTL_MS - SESSION_RENEW_STEP_MS) {
      this.db.prepare('UPDATE sessions SET expires_at = ? WHERE digest = ?').run(now + OWNER_SESSION_TTL_MS, digest)
    }
    return String(session.account_id)
  }

  view(accountId: string): AccountView {
    const account = this.mustGet(accountId)
    const trialEndsAt = account.trialDenied ? undefined : account.trialEndsAt
    const paidUntil = this.subscriptions?.paidUntil(account.id)
    const view: AccountView = {
      email: account.email,
      kind: account.kind,
      createdAt: new Date(account.createdAt).toISOString(),
      ...(primaryNickname(account.nicknames) ? { nickname: primaryNickname(account.nicknames) } : {}),
      nicknames: nicknamesFor(primaryNickname(account.nicknames)),
      ...(account.country ? { country: account.country } : {}),
      ...(account.country === MANUAL_COUNTRY_CODE && account.countryOther ? { countryOther: account.countryOther } : {}),
      ...(account.country ? {} : { needsCountry: true as const }),
      // An ended free period stays in the view while nothing was ever paid: the app then says the trial is over.
      subscription: trialEndsAt === undefined || (trialEndsAt <= this.now() && paidUntil !== undefined) ? { status: 'inactive' }
        : { status: trialEndsAt > this.now() ? 'trial' : 'inactive', trialEndsAt: new Date(trialEndsAt).toISOString() },
    }
    // Not started yet: the site says it starts with the first sign-in in the app.
    if (!account.trialDenied && account.trialPendingMs !== undefined && view.subscription.status === 'inactive') {
      view.subscription = { status: 'inactive', trialPendingDays: Math.max(1, Math.round(account.trialPendingMs / (24 * 60 * 60 * 1000))) }
    }
    // Waiting for the first raid (firstRaid): the apps say the free days start with it.
    if (view.subscription.status === 'trial' && account.trialRaidMs !== undefined && account.trialRaidWaitUntil !== undefined && this.now() < account.trialRaidWaitUntil) {
      view.subscription = { ...view.subscription, trialRaidDays: Math.max(1, Math.round(account.trialRaidMs / (24 * 60 * 60 * 1000))) }
    }
    if (paidUntil !== undefined && paidUntil > this.now()) view.subscription = account.termHidden ? { status: 'active', termHidden: true } : { status: 'active', paidUntil: new Date(paidUntil).toISOString() }
    if (account.referredBy) view.referredBy = account.referredBy
    if (this.invitedBy(account.id)) view.invitedByFriend = true
    if (account.kind === 'streamer' && account.referralCode) {
      view.referralCode = account.referralCode
      const stats = this.stats(account.referralCode)
      if (this.subscriptions?.percentFor?.(account.referralCode) === 0) {
        // A 0 % «statistics only» streamer (owner, 30.10.2026 and 25.11.2026): never the viewers' amounts or his share —
        // his cabinet stays exactly as before (no «сколько оплатили на какую сумму», no payouts, requisites or notices).
        const { revenue: _revenue, payers: _payers, ...own } = stats
        void _revenue; void _payers
        view.stats = own
        view.statsOnly = true
      } else {
        // A streamer with a share (owner, 25.11.2026): sees how many viewers paid and the total sum, besides his own share.
        view.stats = stats
      }
    }
    // Streamers use the service free of charge, for good (the desktop app reads the same view) — unless the owner gave one a
    // term instead («Срок скрыт»): then his paid days decide, as anyone's.
    if (account.kind === 'streamer' && !account.termHidden) view.subscription = { status: 'active', lifetime: true }
    const extra = this.db.prepare('SELECT phone, phone_verified_at, email_verified_at, email_grandfathered FROM accounts WHERE id = ?').get(account.id) as Row | undefined
    if (this.ownerRights(account.email, extra)) view.owner = true
    if (this.storeReviewEmails.has(account.email.trim().toLowerCase())) view.storeReview = true
    if (extra?.phone != null) view.phone = { masked: maskPhone(String(extra.phone)), verifiedAt: new Date(Number(extra.phone_verified_at)).toISOString() }
    if (extra?.email_verified_at != null) view.emailVerifiedAt = new Date(Number(extra.email_verified_at)).toISOString()
    // The reviewer's account counts as confirmed (owner, 12.11.2026: «сделай, будто у него почта подтверждена»): no
    // «Подтвердите e-mail» anywhere. Owner rights still need a real confirmation (ownerRights).
    else if (view.storeReview) view.emailVerifiedAt = view.createdAt
    const eft = this.eftAccountOf(account.id)
    if (eft) view.eftAccount = eft
    const deletionAt = this.deletionAt(account.id)
    if (deletionAt !== undefined) view.deletionAt = new Date(deletionAt).toISOString()
    return view
  }

  /** «Срок скрыт» on or off (the owner's admin, services/adminStore.ts setTermHidden). */
  setTermHidden(accountId: string, hidden: boolean) {
    this.db.prepare(`UPDATE accounts SET term_hidden_at = ${hidden ? 'COALESCE(term_hidden_at, ?)' : 'NULL'} WHERE id = ?`).run(...(hidden ? [this.now(), accountId] : [accountId]))
  }

  /** The end of the paid days, also of an account whose term is hidden from its own views («Срок скрыт»). */
  paidUntilOf(accountId: string): number | undefined {
    return this.subscriptions?.paidUntil(accountId) ?? undefined
  }

  /**
   * The game account found in this player's Escape from Tarkov logs (sent by the desktop app after every log scan).
   * One game account — one Raid OS account, both ways, decided here from the bindings whatever the PC keeps (owner,
   * 13.10.2026: «не войдешь в один аккаунт Таркова двумя аккаунтами RAID OS», nor into this account with another game
   * account). A free game account binds to an account that has none; a game account another Raid OS account holds
   * (EFT_IN_USE_MESSAGE) and, for a bound account, any other game account (EFT_OTHER_MESSAGE) are refused with 409.
   * Allowed or not, the report is kept for the device of this session (`sessionDigest`): eftBlock then refuses that
   * device the entitlement and the paid data until it reports a game account that fits — a paying account excepted when
   * the game account is another account's (owner, 27.11.2026). Such a report is the owner's case «спор за игровой
   * аккаунт» (noteEftDispute): the binding moves only by the owner's decision. Only the owner's own accounts are
   * never refused; a game account an owner account holds refuses every other Raid OS account like any other (owner,
   * 13.10.2026: a test account he made on his own PC still got in — «привязка не работает»).
   * A free period goes to one Raid OS account per game account (eft_trial_claims, kept after «Удалить аккаунт»).
   * The logs are the player's own; this keeps honest players apart, it is not proof against a forged request.
   */
  bindEftAccount(accountId: string, eftAccountId: string, sessionDigest?: string) {
    const account = this.mustGet(accountId)
    if (!/^\d{3,12}$/.test(eftAccountId)) throw new AccountError(400, 'Неверный идентификатор аккаунта Escape from Tarkov')
    const digest = eftDigest(eftAccountId)
    const hint = eftAccountId.slice(-3)
    const device = sessionDigest ? this.deviceOfSession(account.id, sessionDigest) : undefined
    if (device) {
      this.db.prepare('INSERT INTO eft_reports (account_id, device_id, eft_digest, eft_hint, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(account_id, device_id) DO UPDATE SET eft_digest = excluded.eft_digest, eft_hint = excluded.eft_hint, at = excluded.at')
        .run(account.id, device, digest, hint, this.now())
    }
    this.noteEftDispute(account.id, device, digest, hint)
    const block = this.eftRule(account.id, digest, hint)
    if (block) throw new EftConflictError(block)
    const holder = this.db.prepare('SELECT account_id FROM eft_accounts WHERE eft_digest = ?').get(digest) as Row | undefined
    const own = this.eftDigestOf(account.id)
    // The Apple reviewer's account takes no game account: it is signed in on the owner's PC with his game.
    if (!holder && own === undefined && !this.isStoreReview(account.id)) {
      this.db.prepare('INSERT INTO eft_accounts (account_id, eft_digest, eft_hint, bound_at) VALUES (?, ?, ?, ?)').run(account.id, digest, hint, this.now())
      // «Аккаунты Таркова»: a game account back on a new account after its earlier one was deleted (owner, 15.11.2026).
      const caseId = this.eftLedger.bound(account.id, digest, hint, account.email)
      if (caseId !== undefined) { try { this.onEftRebind?.(caseId) } catch { /* the case is saved; the badge catches up */ } }
      // «Спор за игровой аккаунт»: this account claimed the game account before, and it was free again.
      if (this.eftLedger.boundBy(account.id, digest) > 0) this.tellEftDispute()
    }
    if (this.eftDigestOf(account.id) === digest) this.claimTrialByEft(account.id, digest)
    return this.eftAccountOf(account.id)
  }

  /**
   * «Спор за игровой аккаунт» (owner, 27.11.2026): the report of an app device names a game account another Raid OS
   * account holds — a case for the owner (services/eftLedger.ts); a report that fits takes back the untouched cases this
   * device opened a moment ago (the app offers every game account of its logs in turn, src/account/eftAccountLink.ts).
   * Never for the owner's and the Apple reviewer's accounts, nor for a session without a device.
   */
  private noteEftDispute(accountId: string, device: string | undefined, digest: string, hint: string) {
    if (!device || this.isOwner(accountId) || this.isStoreReview(accountId)) return
    const holder = this.db.prepare('SELECT account_id FROM eft_accounts WHERE eft_digest = ?').get(digest) as Row | undefined
    const holderId = holder === undefined ? undefined : String(holder.account_id)
    const result = holderId !== undefined && holderId !== accountId
      ? this.eftLedger.disputed(digest, hint, holderId, accountId, device)
      : { withdrawn: this.eftLedger.withdraw(accountId, device, digest) }
    if (result.opened !== undefined) this.tellEftDispute(result.opened)
    else if (result.withdrawn > 0) this.tellEftDispute()
  }

  private tellEftDispute(caseId?: number) {
    try { this.onEftDispute?.(caseId) } catch { /* the case is saved; the badge catches up */ }
  }

  /**
   * The one-to-one rule for `accountId` and a game account seen in its logs (bindEftAccount), or undefined when it
   * fits. The owner's own accounts and the Apple reviewer's (TARKOV_STORE_REVIEW_EMAILS) are exempt (owner, 13.11.2026:
   * «сними блокировку по аккаунту таркова для админа и apple test аккаунта»). `access` (eftBlock): the rule for the
   * device's access, not for the binding — a game account another Raid OS account holds does not lock a paying account
   * out (owner, 27.11.2026: the owner decides that dispute); its own other game account still does.
   */
  private eftRule(accountId: string, digest: string, hint: string, access = false): EftBlock | undefined {
    if (this.isOwner(accountId) || this.isStoreReview(accountId)) return undefined
    const holder = this.db.prepare('SELECT account_id FROM eft_accounts WHERE eft_digest = ?').get(digest) as Row | undefined
    const holderId = holder ? String(holder.account_id) : undefined
    const seen = `••••${hint}`
    const own = this.db.prepare('SELECT eft_digest, eft_hint FROM eft_accounts WHERE account_id = ?').get(accountId) as Row | undefined
    const other: EftBlock | undefined = own && String(own.eft_digest) !== digest ? { kind: 'other-account', seen, bound: `••••${String(own.eft_hint)}` } : undefined
    if (holderId !== undefined && holderId !== accountId) return access && this.eftStanding(accountId).paid ? other : { kind: 'in-use', seen }
    return other
  }

  /**
   * Why this app device may not use the account now (entitlement and paid data, routes/entitlement.ts, routes/data.ts):
   * the game account it reported last breaks the one-to-one rule against the current bindings — so the owner unbinding a
   * game account (unbindEftAccount) or the player starting the game under the right one opens it again.
   */
  eftBlock(accountId: string, deviceId: string | undefined): EftBlock | undefined {
    const report = this.eftReportOf(accountId, deviceId)
    return report ? this.eftRule(accountId, report.digest, report.hint, true) : undefined
  }

  /**
   * A paying account let in although its device's game account is another Raid OS account's (eftBlock): its free days wait
   * for the owner's decision (owner, 27.11.2026: free days and «Пригласи друга» need a binding of its own). Read by
   * EntitlementService.access for the device.
   */
  eftTrialWithheld(accountId: string, deviceId: string | undefined) {
    const report = this.eftReportOf(accountId, deviceId)
    if (!report) return false
    return this.eftRule(accountId, report.digest, report.hint)?.kind === 'in-use' && this.eftRule(accountId, report.digest, report.hint, true) === undefined
  }

  /**
   * The game account this device reported last for the account; before it has one (a new account's first sign-in), the
   * one it reported last for any account — the same PC's logs — so a second account is refused from the start, not a few
   * seconds later when its own report arrives.
   */
  private eftReportOf(accountId: string, deviceId: string | undefined) {
    if (!deviceId) return undefined
    const report = (this.db.prepare('SELECT eft_digest, eft_hint FROM eft_reports WHERE account_id = ? AND device_id = ?').get(accountId, deviceId)
      ?? this.db.prepare('SELECT eft_digest, eft_hint FROM eft_reports WHERE device_id = ? ORDER BY at DESC LIMIT 1').get(deviceId)) as Row | undefined
    return report ? { digest: String(report.eft_digest), hint: String(report.eft_hint) } : undefined
  }

  /**
   * Paid, for «спор за игровой аккаунт» (owner, 27.11.2026: «активная оплаченная подписка или успешные платежи»):
   * Premium running now — paid days, the owner's or a friend's days, a streamer's access — or a succeeded payment with
   * money in it, ever. The free days are not.
   */
  eftStanding(accountId: string): EftStanding {
    const row = this.db.prepare('SELECT kind, term_hidden_at, deleted_at FROM accounts WHERE id = ?').get(accountId) as Row | undefined
    if (!row || row.deleted_at != null) return { paid: false, payments: 0 }
    const until = this.paidUntilOf(accountId)
    const paidUntil = until !== undefined && until > this.now() ? until : undefined
    const streamer = row.kind === 'streamer' && row.term_hidden_at == null
    const payments = this.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'payments'").get()
      ? Number((this.db.prepare("SELECT COUNT(*) AS n FROM payments WHERE account_id = ? AND status = 'succeeded' AND amount > 0").get(accountId) as Row).n)
      : 0
    return {
      paid: paidUntil !== undefined || streamer || payments > 0,
      ...(paidUntil !== undefined ? { paidUntil: new Date(paidUntil).toISOString() } : {}),
      payments,
      ...(streamer ? { streamer: true as const } : {}),
    }
  }

  /** The owner's «Отвязать аккаунт Escape from Tarkov» (a player's new game account): binding and device reports go. */
  unbindEftAccount(accountId: string) {
    const account = this.mustGet(accountId)
    return this.dropEftBinding(account.id, true)
  }

  /** The account's binding goes, «отвязан» in «Аккаунты Таркова»; `reports`: its devices' reports too. */
  private dropEftBinding(accountId: string, reports: boolean) {
    const removed = Number(this.db.prepare('DELETE FROM eft_accounts WHERE account_id = ?').run(accountId).changes) > 0
    if (removed) this.eftLedger.gone(accountId, 'unbound')
    if (reports) this.db.prepare('DELETE FROM eft_reports WHERE account_id = ?').run(accountId)
    return removed
  }

  /** «Взять» / «Вернуть» on «спор за игровой аккаунт» (routes/eftCases.ts); a closed case opens again only if left as it is. */
  setEftDisputeStatus(id: number, status: 'active' | 'working') {
    const row = this.eftLedger.disputeRow(id)
    if (!row) throw new AccountError(404, EFT_DISPUTE_MISSING)
    if (row.status === 'closed') {
      if (status !== 'active' || row.decision !== 'keep') throw new AccountError(409, 'Это дело уже решено')
      if (!this.eftLedger.reopenDispute(id)) throw new AccountError(409, 'По этой паре уже есть открытое дело')
    } else this.eftLedger.moveDispute(id, status)
    return this.eftLedger.getDispute(id)!
  }

  /**
   * The owner's decision on «спор за игровой аккаунт» (owner, 27.11.2026). `keep` — «Оставить привязку». `transfer` —
   * «Отдать спорящему»: the game account is bound to the disputing account (its own other one goes), and the free period
   * of the game account goes along when the account that loses it had it. `unbind` — «Снять обе»: both accounts lose their
   * binding and device reports, as unbindEftAccount, and the next reports bind the game account again. The case closes.
   */
  decideEftDispute(id: number, decision: EftDisputeChoice) {
    const row = this.eftLedger.disputeRow(id)
    if (!row) throw new AccountError(404, EFT_DISPUTE_MISSING)
    if (row.status === 'closed') throw new AccountError(409, 'Дело уже закрыто')
    transaction(this.db, () => {
      const holder = this.db.prepare('SELECT account_id FROM eft_accounts WHERE eft_digest = ?').get(row.eftDigest) as Row | undefined
      const live = holder === undefined ? undefined : String(holder.account_id)
      if (decision === 'transfer' && live !== row.disputerId) {
        const disputer = this.db.prepare('SELECT email FROM accounts WHERE id = ? AND deleted_at IS NULL').get(row.disputerId) as Row | undefined
        if (!disputer) throw new AccountError(409, 'Аккаунт спорящего удалён')
        if (live !== undefined && live !== row.holderId) throw new AccountError(409, 'Аккаунт Таркова уже у другого аккаунта. Обновите список.')
        if (live !== undefined) this.dropEftBinding(live, false)
        this.dropEftBinding(row.disputerId, false)
        const now = this.now()
        this.db.prepare('INSERT INTO eft_accounts (account_id, eft_digest, eft_hint, bound_at) VALUES (?, ?, ?, ?)').run(row.disputerId, row.eftDigest, row.eftHint, now)
        this.eftLedger.bound(row.disputerId, row.eftDigest, row.eftHint, String(disputer.email), { quiet: true })
        for (const loser of new Set([live, row.holderId])) {
          if (loser !== undefined && loser !== row.disputerId) this.db.prepare('UPDATE eft_trial_claims SET account_id = ?, at = ? WHERE eft_digest = ? AND account_id = ?').run(row.disputerId, now, row.eftDigest, loser)
        }
        this.eftLedger.retarget(row.eftDigest, row.disputerId, id)
      }
      if (decision === 'unbind') {
        if (live !== undefined) this.dropEftBinding(live, true)
        this.dropEftBinding(row.disputerId, true)
      }
      this.eftLedger.closeDispute(id, decision)
    })
    return this.eftLedger.getDispute(id)!
  }

  /** The app device this session registered (POST /v1/entitlement), if any. */
  private deviceOfSession(accountId: string, sessionDigest: string) {
    if (!this.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'account_devices'").get()) return undefined
    const row = this.db.prepare('SELECT device_id FROM account_devices WHERE account_id = ? AND session_digest = ? AND revoked_at IS NULL ORDER BY last_seen_at DESC LIMIT 1').get(accountId, sessionDigest) as Row | undefined
    return row ? String(row.device_id) : undefined
  }

  /**
   * One free period per game account (owner, 13.10.2026: a second Raid OS account «ради бесплатных суток» gets none,
   * also after the first one was deleted): an account on a free period that binds a game account whose free period
   * another account had loses its own; otherwise the game account is noted for this one.
   */
  private claimTrialByEft(accountId: string, digest: string) {
    const row = this.db.prepare("SELECT trial_ends_at, trial_pending_ms, trial_denied FROM accounts WHERE id = ? AND kind = 'user' AND deleted_at IS NULL").get(accountId) as Row | undefined
    if (!row || (row.trial_ends_at == null && row.trial_pending_ms == null) || row.trial_denied != null) return
    const claim = this.db.prepare('SELECT account_id FROM eft_trial_claims WHERE eft_digest = ?').get(digest) as Row | undefined
    if (claim && String(claim.account_id) !== accountId) {
      this.db.prepare('UPDATE accounts SET trial_denied = ?, trial_pending_ms = NULL WHERE id = ? AND trial_denied IS NULL').run(this.now(), accountId)
      return
    }
    if (!claim) this.db.prepare('INSERT INTO eft_trial_claims (eft_digest, account_id, at) VALUES (?, ?, ?)').run(digest, accountId, this.now())
  }

  /** The bound game account, masked, or undefined. */
  eftAccountOf(accountId: string) {
    const row = this.db.prepare('SELECT eft_hint, bound_at FROM eft_accounts WHERE account_id = ?').get(accountId) as Row | undefined
    return row ? { masked: `••••${String(row.eft_hint)}`, boundAt: new Date(Number(row.bound_at)).toISOString() } : undefined
  }

  /** The digest of the bound game account (services/invites.ts), or undefined. */
  eftDigestOf(accountId: string) {
    const row = this.db.prepare('SELECT eft_digest FROM eft_accounts WHERE account_id = ?').get(accountId) as Row | undefined
    return row ? String(row.eft_digest) : undefined
  }

  /**
   * Owner rights are decided only here, on the server: the e-mail is listed in TARKOV_OWNER_EMAILS AND the account has
   * proven it owns that e-mail — either it confirmed the address with a one-time code (`email_verified_at`), or it
   * existed before e-mail codes were introduced (`email_grandfathered`, set once by the migration in the constructor,
   * so the owner's existing account keeps working). A listed address registered later without confirmation gets no
   * owner rights until it is confirmed.
   */
  /** The Apple reviewer's test account (TARKOV_STORE_REVIEW_EMAILS, AccountView.storeReview). */
  isStoreReview(accountId: string) {
    const row = this.db.prepare('SELECT email FROM accounts WHERE id = ?').get(accountId) as Row | undefined
    return row !== undefined && this.storeReviewEmails.has(String(row.email).trim().toLowerCase())
  }

  isOwner(accountId: string) {
    const account = this.mustGet(accountId)
    return this.ownerRights(account.email, this.db.prepare('SELECT email_verified_at, email_grandfathered FROM accounts WHERE id = ?').get(accountId) as Row | undefined)
  }

  private ownerRights(email: string, row: Row | undefined) {
    return this.ownerEmails.has(email) && row !== undefined && (row.email_verified_at != null || Number(row.email_grandfathered) === 1)
  }

  /** The e-mail was proven with a one-time code (confirmation, sign-in or reset by e-mail code). */
  markEmailVerified(accountId: string) {
    this.db.prepare('UPDATE accounts SET email_verified_at = ? WHERE id = ? AND email_verified_at IS NULL').run(this.now(), accountId)
  }

  isEmailVerified(accountId: string) {
    const row = this.db.prepare('SELECT email, email_verified_at FROM accounts WHERE id = ?').get(accountId) as Row | undefined
    return row?.email_verified_at != null || (row !== undefined && this.storeReviewEmails.has(String(row.email).trim().toLowerCase()))
  }

  /**
   * «Изменить e-mail» by the owner (owner, 20.10.2026: a player registered as «…@gmai.com» instead of «…@gmail.com»): the
   * account keeps its password, subscription and data and signs in with the new address, which is unconfirmed until a
   * code reaches it. Never to an address another account has, never to or from an owner e-mail (owner rights follow
   * the address).
   */
  changeEmail(accountId: string, email: string) {
    const next = emailSchema.safeParse(email)
    if (!next.success) throw new AccountError(400, 'Неверный e-mail')
    const row = this.db.prepare('SELECT email, deleted_at FROM accounts WHERE id = ?').get(accountId) as Row | undefined
    if (!row || row.deleted_at != null) throw new AccountError(404, 'Пользователь не найден')
    const previous = String(row.email)
    if (this.ownerEmails.has(previous) || this.ownerEmails.has(next.data)) throw new AccountError(409, 'E-mail владельца так не меняется')
    if (next.data === previous) return { previous, email: previous, changed: false }
    if (this.db.prepare('SELECT 1 FROM accounts WHERE email = ? AND id <> ?').get(next.data, accountId)) throw new AccountError(409, 'Этот e-mail уже занят другим аккаунтом')
    this.db.prepare('UPDATE accounts SET email = ?, email_canon = ?, email_verified_at = NULL, email_grandfathered = 0 WHERE id = ?').run(next.data, canonicalEmail(next.data), accountId)
    return { previous, email: next.data, changed: true }
  }

  /** The account with this e-mail, with what the e-mail code flows need to decide (services/emailAuth.ts). */
  accountByEmail(email: string) {
    const row = this.db.prepare('SELECT id, blocked_at FROM accounts WHERE email = ?').get(email.trim().toLowerCase()) as Row | undefined
    return row ? { id: String(row.id), blocked: row.blocked_at != null } : undefined
  }

  /** Sign-in blocked by the owner (admin panel): no login, no new sessions, existing ones are refused. */
  isBlocked(accountId: string) {
    const row = this.db.prepare('SELECT blocked_at FROM accounts WHERE id = ?').get(accountId) as Row | undefined
    return row?.blocked_at != null
  }

  /** Whether an account exists for this e-mail (the owner's app checks it before listing an owner e-mail). */
  hasAccount(email: string) {
    return this.findByEmail(email) !== undefined
  }

  /**
   * «Написать пользователю» (owner, 15.10.2026: «сделай что бы прям в приложении я мог найти человека по почте и написать
   * ему»): live accounts whose e-mail contains `query` (any letter case), the ones that start with it first, at most
   * `limit`. Ids only; the owner's route adds what it shows (routes/supportChat.ts).
   */
  searchByEmail(query: string, limit = 20): string[] {
    const text = query.trim().toLowerCase()
    if (!text) return []
    const escaped = text.replace(/[\\%_]/g, (char) => `\\${char}`)
    return (this.db.prepare(`SELECT id FROM accounts WHERE deleted_at IS NULL AND LOWER(email) LIKE ? ESCAPE '\\'
      ORDER BY CASE WHEN LOWER(email) LIKE ? ESCAPE '\\' THEN 0 ELSE 1 END, email LIMIT ?`).all(`%${escaped}%`, `${escaped}%`, limit) as Row[]).map((row) => String(row.id))
  }

  /** Whether this id is a live account: a deleted one stays only as an anonymous stub (deleteAccount). */
  exists(accountId: string) {
    return this.db.prepare('SELECT 1 FROM accounts WHERE id = ? AND deleted_at IS NULL').get(accountId) !== undefined
  }

  /** Remembers that the account accepted the documents of `version` (registration or a payment). */
  recordConsent(accountId: string, kind: ConsentKind, version: string) {
    if (!CONSENT_VERSION.test(version)) throw new AccountError(400, 'Некорректная версия документов')
    this.mustGet(accountId)
    this.db.prepare('INSERT INTO account_consents (account_id, kind, version, accepted_at) VALUES (?, ?, ?, ?) ON CONFLICT(account_id, kind, version) DO NOTHING').run(accountId, kind, version, this.now())
  }

  consents(accountId: string) {
    return (this.db.prepare('SELECT kind, version, accepted_at FROM account_consents WHERE account_id = ? ORDER BY accepted_at').all(accountId) as Row[])
      .map((row) => ({ kind: String(row.kind) as ConsentKind, version: String(row.version), acceptedAt: new Date(Number(row.accepted_at)).toISOString() }))
  }

  /**
   * Attach a streamer's code or a friend's code to an ordinary user. Allowed once (either kind); a streamer cannot refer
   * anyone to himself. A friend's code is for new players only: not one's own and not after a payment.
   */
  applyReferral(accountId: string, rawCode: string) {
    const account = this.mustGet(accountId)
    if (account.kind !== 'user') throw new AccountError(403, 'Код приглашения можно указать только в аккаунте пользователя')
    if (account.referredBy || this.invitedBy(accountId)) throw new AccountError(409, 'Код приглашения уже указан')
    const code = normalizeReferralCode(rawCode)
    if (this.activeOwnerOfCode(code)) {
      const applied = this.db.prepare('UPDATE accounts SET referred_by = ?, referred_at = ? WHERE id = ? AND referred_by IS NULL AND invited_by IS NULL').run(code, this.now(), account.id)
      if (Number(applied.changes) > 0 && this.streamerTrial) {
        // A streamer's code entered later gives three free days: from now when the free period has started (never
        // shortening it), else as the length of the one still waiting for the first sign-in in an app.
        // Days still waiting for the first raid get the longer length instead (waitForFirstRaid).
        if (account.trialRaidMs !== undefined && account.trialRaidWaitUntil !== undefined && account.trialRaidWaitUntil > this.now()) {
          this.db.prepare('UPDATE accounts SET trial_raid_ms = MAX(trial_raid_ms, ?), trial_ends_at = MAX(COALESCE(trial_ends_at, 0), ?) WHERE id = ?')
            .run(REFERRAL_TRIAL_MS, account.trialRaidWaitUntil + REFERRAL_TRIAL_MS, account.id)
        } else if (account.trialEndsAt !== undefined) this.db.prepare('UPDATE accounts SET trial_ends_at = MAX(COALESCE(trial_ends_at, 0), ?) WHERE id = ?').run(this.now() + REFERRAL_TRIAL_MS, account.id)
        else this.db.prepare('UPDATE accounts SET trial_pending_ms = MAX(COALESCE(trial_pending_ms, 0), ?) WHERE id = ?').run(REFERRAL_TRIAL_MS, account.id)
        this.claimTrialByEmail(account.id, account.email)
      }
      return
    }
    const inviter = this.playerOfCode(code)
    if (!inviter) throw new AccountError(404, 'Код приглашения не найден')
    if (inviter === account.id) throw new AccountError(409, 'Свой код указать нельзя')
    // Two accounts cannot invite each other (owner, 25.11.2026: «если он уже приглашён… он не может пригласить этого же
    // человека. Это абсурд»): the code of a player who came by this account's own code is refused.
    if (this.invitedBy(inviter) === account.id) throw new AccountError(409, MUTUAL_INVITE_MESSAGE)
    if (this.hasPaid(account.id)) throw new AccountError(409, 'Код приглашения действует только для новых игроков — до первой оплаты')
    this.db.prepare('UPDATE accounts SET invited_by = ?, invited_at = ? WHERE id = ? AND referred_by IS NULL AND invited_by IS NULL').run(inviter, this.now(), account.id)
  }

  /** The account that invited this one with a player's code («Пригласи друга»), if any. */
  invitedBy(accountId: string) {
    const row = this.db.prepare('SELECT invited_by FROM accounts WHERE id = ?').get(accountId) as Row | undefined
    return row?.invited_by == null ? undefined : String(row.invited_by)
  }

  /** The player holding an invitation code, if the account is an ordinary, working one. */
  playerOfCode(code: string) {
    const row = this.db.prepare("SELECT id FROM accounts WHERE invite_code = ? AND kind = 'user' AND blocked_at IS NULL AND deleted_at IS NULL").get(code) as Row | undefined
    return row ? String(row.id) : undefined
  }

  /** «streamer» / «friend» for a working code, undefined otherwise (landing page `/r/<code>`). */
  codeKind(rawCode: string): 'streamer' | 'friend' | undefined {
    const code = normalizeReferralCode(rawCode)
    if (this.activeOwnerOfCode(code)) return 'streamer'
    return this.playerOfCode(code) ? 'friend' : undefined
  }

  private hasPaid(accountId: string) {
    if (!this.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'payments'").get()) return false
    return this.db.prepare("SELECT 1 FROM payments WHERE account_id = ? AND status = 'succeeded'").get(accountId) !== undefined
  }

  /**
   * Sets or removes the one nickname. `{ nickname }` is the current form; builds before it send per-mode keys
   * (the website: `{ pvp, pve, seasonal }` with '' for empty fields, the app: `{ [mode]: nickname }`): then the first
   * filled key of PvP → PvE → «Сезон» is the nickname, and only keys that are all empty remove it.
   */
  setNicknames(accountId: string, input: Partial<Record<AccountMode | 'nickname', string | null>>) {
    const account = this.mustGet(accountId)
    const given = 'nickname' in input ? [input.nickname] : ACCOUNT_MODES.filter((mode) => mode in input).map((mode) => input[mode])
    if (!given.length) return
    const nickname = given.find((value): value is string => typeof value === 'string' && value !== '')
    this.db.prepare('UPDATE accounts SET nicknames = ? WHERE id = ?').run(JSON.stringify(nicknamesFor(nickname)), account.id)
  }

  /**
   * «Страна» in the cabinet: only an account without a country (one from before the question at registration,
   * 13.10.2026) sets it here, once. A country once named is never changed by its player (owner, 16.10.2026: «убери способ
   * смены страны после регистрации»: the payment region follows it, docs/payments/payment-regions-and-announcements.md),
   * 409 COUNTRY_ALREADY_SET. An unassigned code is refused with 400 (COUNTRY_INVALID_MESSAGE). One UPDATE guarded by
   * `country IS NULL`.
   */
  setCountry(accountId: string, country: string) {
    const account = this.mustGet(accountId)
    const code = storedCountry(country)
    const changed = this.db.prepare('UPDATE accounts SET country = ?, country_other = NULL, country_set_at = ? WHERE id = ? AND country IS NULL').run(code, this.now(), account.id)
    if (!Number(changed.changes)) throw new AccountError(409, COUNTRY_ALREADY_SET)
  }

  /**
   * «Укажите страну» (owner, 15.10.2026): the window over the apps and the cabinet for an account without a country. Only
   * while it has none (409 COUNTRY_ALREADY_SET otherwise: a named country is never changed by its player). `country`: a listed
   * code (400 COUNTRY_INVALID_MESSAGE otherwise); `other`: «Моей страны нет в списке», the text typed by hand — cleaned
   * (cleanManualCountry, 400 MANUAL_COUNTRY_MESSAGE), stored as the listed country it names when it is one («Казахстан»,
   * «USA»), else as MANUAL_COUNTRY_CODE with the text. One UPDATE guarded by `country IS NULL`: two devices at once set it
   * once.
   */
  setInitialCountry(accountId: string, input: { country?: string; other?: string }) {
    const account = this.mustGet(accountId)
    let code: string
    let other: string | null = null
    if (input.country !== undefined) {
      code = storedCountry(input.country)!
    } else {
      const text = cleanManualCountry(input.other)
      if (!text) throw new AccountError(400, MANUAL_COUNTRY_MESSAGE)
      const known = countryByName(text)
      code = known ?? MANUAL_COUNTRY_CODE
      if (!known) other = text
    }
    const changed = this.db.prepare('UPDATE accounts SET country = ?, country_other = ?, country_set_at = ? WHERE id = ? AND country IS NULL').run(code, other, this.now(), account.id)
    if (!Number(changed.changes)) throw new AccountError(409, COUNTRY_ALREADY_SET)
    return { country: code, ...(other ? { countryOther: other } : {}) }
  }

  /**
   * Counts a landing visit for a referral link. One count per visitor key per code per 24 h. Every visit of a streamer's
   * link also notes the visitor's network for LINK_ATTRIBUTION_MS (linkVisitCode); `visitorKey` is the address.
   */
  recordReferralVisit(rawCode: string, visitorKey: string, campaign?: string) {
    const code = normalizeReferralCode(rawCode)
    if (!this.activeOwnerOfCode(code)) return this.playerOfCode(code) !== undefined
    const now = this.now()
    this.sweep(now)
    const net = linkNetDigest(visitorKey)
    if (net) this.db.prepare('INSERT INTO referral_link_nets (net, code, visited_at) VALUES (?, ?, ?) ON CONFLICT(net) DO UPDATE SET code = excluded.code, visited_at = excluded.visited_at').run(net, code, now)
    const visitor = visitorDigest(code, visitorKey)
    const seen = this.db.prepare('SELECT seen_at FROM referral_visit_seen WHERE visitor = ?').get(visitor) as Row | undefined
    if (seen && now - Number(seen.seen_at) < VISIT_DEDUPE_MS) return true
    this.db.prepare('INSERT INTO referral_visit_seen (visitor, seen_at) VALUES (?, ?) ON CONFLICT(visitor) DO UPDATE SET seen_at = excluded.seen_at').run(visitor, now)
    this.db.prepare('INSERT INTO referral_visits (code, visits) VALUES (?, 1) ON CONFLICT(code) DO UPDATE SET visits = visits + 1').run(code)
    this.db.prepare('INSERT INTO referral_visit_days (code, day, visits) VALUES (?, ?, 1) ON CONFLICT(code, day) DO UPDATE SET visits = visits + 1').run(code, statsDay(now))
    const label = normalizeCampaign(campaign)
    if (label) this.db.prepare('INSERT INTO referral_visit_campaigns (code, campaign, day, visits) VALUES (?, ?, ?, 1) ON CONFLICT(code, campaign, day) DO UPDATE SET visits = visits + 1').run(code, label, statsDay(now))
    return true
  }

  /**
   * «Реклама»: a visit of an ad's link (src/shared/adSources.ts), counted once per visitor and platform per 24 h on the
   * owner's day; every visit notes the visitor's network for AD_ATTRIBUTION_MS (adMarkOfNet). False for an unknown
   * platform. `visitorKey` is the address; only digests of it are kept.
   */
  recordAdVisit(rawSource: unknown, rawCampaign: unknown, visitorKey: string) {
    const mark = normalizeAdMark(rawSource, rawCampaign)
    if (!mark) return false
    const now = this.now()
    this.sweep(now)
    const campaign = mark.campaign ?? ''
    const net = linkNetDigest(visitorKey)
    if (net) this.db.prepare('INSERT INTO ad_link_nets (net, source, campaign, visited_at) VALUES (?, ?, ?, ?) ON CONFLICT(net) DO UPDATE SET source = excluded.source, campaign = excluded.campaign, visited_at = excluded.visited_at').run(net, mark.source, campaign, now)
    const visitor = visitorDigest(`ad:${mark.source}`, visitorKey)
    const seen = this.db.prepare('SELECT seen_at FROM referral_visit_seen WHERE visitor = ?').get(visitor) as Row | undefined
    if (seen && now - Number(seen.seen_at) < VISIT_DEDUPE_MS) return true
    this.db.prepare('INSERT INTO referral_visit_seen (visitor, seen_at) VALUES (?, ?) ON CONFLICT(visitor) DO UPDATE SET seen_at = excluded.seen_at').run(visitor, now)
    this.db.prepare('INSERT INTO ad_visit_days (source, campaign, day, visits) VALUES (?, ?, ?, 1) ON CONFLICT(source, campaign, day) DO UPDATE SET visits = visits + 1').run(mark.source, campaign, ownerDay(now))
    return true
  }

  /** The ad link `net` (linkNetDigest) opened last, within AD_ATTRIBUTION_MS. */
  private adMarkOfNet(net: string): AdMark | undefined {
    const row = this.db.prepare('SELECT source, campaign FROM ad_link_nets WHERE net = ? AND visited_at > ?').get(net, this.now() - AD_ATTRIBUTION_MS) as Row | undefined
    return row ? normalizeAdMark(row.source, row.campaign) : undefined
  }

  /**
   * Operator-only: grant streamer status and a unique referral code. There is intentionally NO HTTP endpoint for this
   * (see server/src/cli/promote-streamer.ts). A streamer keeps any existing attribution but can no longer attach a new one.
   */
  promoteToStreamer(email: string, rawCode: string) {
    const account = this.findByEmail(email)
    if (!account) throw new AccountError(404, `Account not found: ${email}`)
    const code = normalizeReferralCode(rawCode)
    if (!REFERRAL_CODE.test(code)) throw new AccountError(400, 'Referral code must be 3-24 chars: A-Z, 0-9, _ or -')
    const owner = this.holderOfCode(code)
    if (owner && owner !== account.id) throw new AccountError(409, `Referral code already taken: ${code}`)
    this.db.prepare("UPDATE accounts SET kind = 'streamer', referral_code = ? WHERE id = ?").run(code, account.id)
    return code
  }

  /**
   * Operator-only (admin API used by the owner's app): a one-time secret link that turns whoever opens it and signs in
   * into a streamer with `code`. Only the token's SHA-256 is stored; the link itself is shown to the owner once.
   */
  createStreamerInvite(rawCode: string) {
    const code = normalizeReferralCode(rawCode)
    if (!REFERRAL_CODE.test(code)) throw new AccountError(400, 'Код стримера: 3–24 символа, латиница, цифры, «_» или «-»')
    if (this.holderOfCode(code)) throw new AccountError(409, `Код ${code} уже занят`)
    const token = randomBytes(24).toString('base64url')
    const expiresAt = this.now() + STREAMER_INVITE_TTL_MS
    this.db.prepare('INSERT INTO streamer_invites (digest, code, created_at, expires_at) VALUES (?, ?, ?, ?)').run(tokenDigest(token), code, this.now(), expiresAt)
    return { token, code, expiresAt: new Date(expiresAt).toISOString() }
  }

  /** What the invitation page shows before sign-in; undefined for unknown, used or expired links. */
  streamerInvite(token: string) {
    const row = this.db.prepare('SELECT code, expires_at, used_at FROM streamer_invites WHERE digest = ?').get(tokenDigest(token)) as Row | undefined
    if (!row || row.used_at != null || Number(row.expires_at) <= this.now()) return undefined
    return { code: String(row.code), expiresAt: new Date(Number(row.expires_at)).toISOString() }
  }

  /** The signed-in account accepts the invitation and becomes a streamer with the invited code. */
  redeemStreamerInvite(accountId: string, token: string) {
    const account = this.mustGet(accountId)
    const invite = this.streamerInvite(token)
    if (!invite) throw new AccountError(404, 'Приглашение не найдено, уже использовано или истекло')
    if (account.kind === 'streamer') throw new AccountError(409, 'Этот аккаунт уже стримерский')
    // The invitation's own reservation does not count: only another account holding the code blocks it.
    const holder = this.db.prepare('SELECT id FROM accounts WHERE referral_code = ? OR invite_code = ?').get(invite.code, invite.code) as Row | undefined
    const owner = holder ? String(holder.id) : undefined
    if (owner && owner !== account.id) throw new AccountError(409, `Код ${invite.code} уже занят`)
    this.db.prepare('UPDATE streamer_invites SET used_by = ?, used_at = ? WHERE digest = ? AND used_at IS NULL').run(account.id, this.now(), tokenDigest(token))
    this.db.prepare("UPDATE accounts SET kind = 'streamer', referral_code = ? WHERE id = ?").run(invite.code, account.id)
  }

  /**
   * Owner's overview: every streamer with the numbers from their cabinet, payout balance and details, and the count of
   * requests waiting — so «Стримеры» can open one streamer's own window (owner, 25.11.2026). The owner sees it all for
   * every streamer, including a 0 % one (the 0 % limit is only about what the streamer himself sees in his cabinet).
   */
  streamers() {
    const rows = this.db.prepare("SELECT id, email, referral_code, created_at FROM accounts WHERE kind = 'streamer' ORDER BY created_at").all() as Row[]
    const invites = this.db.prepare('SELECT code, expires_at FROM streamer_invites WHERE used_at IS NULL AND expires_at > ? ORDER BY created_at DESC').all(this.now()) as Row[]
    const tableExists = (name: string) => this.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) !== undefined
    const hasPayouts = tableExists('streamer_payouts')
    const hasPayments = tableExists('payments')
    const maturedBefore = this.now() - PAYOUT_MATURITY_DAYS * 24 * 60 * 60 * 1000
    const num = (value: unknown) => Number(value ?? 0)
    // Per-streamer payout balance, requests waiting and requisites (personal data; owner only). «К выводу» follows the
    // same 14-day rule as the cabinet (src/shared/revenue.ts); auto-payout is gone (owner, 25.11.2026).
    const payoutOf = (code: string, accountId: string) => {
      if (!hasPayouts) return undefined
      const earned = hasPayments ? num((this.db.prepare("SELECT COALESCE(SUM(streamer_earning), 0) AS n FROM payments WHERE referral_code = ? AND status = 'succeeded'").get(code) as Row).n) : 0
      const matured = hasPayments ? num((this.db.prepare("SELECT COALESCE(SUM(streamer_earning), 0) AS n FROM payments WHERE referral_code = ? AND status = 'succeeded' AND COALESCE(paid_at, created_at) <= ?").get(code, maturedBefore) as Row).n) : 0
      const sums = this.db.prepare("SELECT COALESCE(SUM(CASE WHEN status = 'paid' THEN amount END), 0) AS paid, COALESCE(SUM(CASE WHEN status = 'pending' THEN amount END), 0) AS pending, COALESCE(SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END), 0) AS open FROM streamer_payouts WHERE code = ?").get(code) as Row
      const paid = num(sums.paid)
      const pending = num(sums.pending)
      const settings = this.db.prepare('SELECT phone, bank, recipient FROM streamer_payout_settings WHERE account_id = ?').get(accountId) as Row | undefined
      return {
        earned: earned / 100,
        paidOut: paid / 100,
        pending: pending / 100,
        available: Math.max(0, matured - paid - pending) / 100,
        maturing: Math.max(0, earned - matured) / 100,
        pendingRequests: Number(sums.open),
        details: settings?.phone ? { phone: String(settings.phone), bank: String(settings.bank), recipient: String(settings.recipient) } : null,
      }
    }
    return {
      streamers: rows.map((row) => {
        const code = String(row.referral_code)
        const payout = payoutOf(code, String(row.id))
        return { email: String(row.email), code, createdAt: new Date(Number(row.created_at)).toISOString(), stats: this.stats(code), ...(payout ? { payout } : {}) }
      }),
      invites: invites.map((row) => ({ code: String(row.code), expiresAt: new Date(Number(row.expires_at)).toISOString() })),
    }
  }

  /**
   * Streamer cabinet table: visits, registrations and paid subscriptions (by plan) per day (last 31 days), month (last
   * 12) or year. Newest first; periods without anything still appear for days and months so the table has no gaps.
   */
  referralSeries(accountId: string, period: StatsPeriod, month?: string): ReferralSeriesRow[] {
    const account = this.mustGet(accountId)
    if (account.kind !== 'streamer' || !account.referralCode) throw new AccountError(403, 'Статистика доступна только стримерам')
    // Per period the streamer sees his earnings, not the revenue.
    return this.seriesForCode(account.referralCode, period, month).map(({ revenue: _revenue, ...row }) => { void _revenue; return row })
  }

  /** The streamer code of an account, or undefined when it is not (or no longer) a streamer. */
  streamerCode(accountId: string) {
    const row = this.db.prepare("SELECT referral_code FROM accounts WHERE id = ? AND kind = 'streamer'").get(accountId) as Row | undefined
    return row?.referral_code == null ? undefined : String(row.referral_code)
  }

  /**
   * The streamer code only when his share is above 0 (owner, 25.11.2026): payouts, requisites and streamer notices exist
   * only for such a streamer. A 0 % «statistics only» streamer has none — the routes refuse him like an ordinary player;
   * raising his share brings the full cabinet back on its own, with no separate switch.
   */
  payoutStreamerCode(accountId: string) {
    const code = this.streamerCode(accountId)
    if (!code) return undefined
    const percent = this.subscriptions?.percentFor?.(code)
    return percent !== undefined && percent > 0 ? code : undefined
  }

  emailOf(accountId: string) {
    const row = this.db.prepare('SELECT email FROM accounts WHERE id = ?').get(accountId) as Row | undefined
    return row ? String(row.email) : undefined
  }

  /** The country named at registration or in «Страна» (two letters); undefined when none was given (routes/announcement.ts). */
  countryOf(accountId: string) {
    const row = this.db.prepare('SELECT country FROM accounts WHERE id = ?').get(accountId) as Row | undefined
    return row?.country == null ? undefined : String(row.country)
  }

  /** The owner opened BZB's CIS pages to this account from Russia (services/bezebee.ts bezebeeRegionOf). */
  bezebeeAllowed(accountId: string) {
    const row = this.db.prepare('SELECT bezebee_ru_at FROM accounts WHERE id = ?').get(accountId) as Row | undefined
    return row?.bezebee_ru_at != null
  }

  /** Owner's view of one streamer's table: exactly what that streamer sees in his cabinet. */
  streamerSeries(rawCode: string, period: StatsPeriod, month?: string) {
    const code = normalizeReferralCode(rawCode)
    if (!this.ownerOfCode(code)) throw new AccountError(404, 'Стример не найден')
    return this.seriesForCode(code, period, month)
  }

  /** Visits per campaign label of the streamer's audience links, all time, most visited first. */
  referralCampaigns(accountId: string) {
    const account = this.mustGet(accountId)
    if (account.kind !== 'streamer' || !account.referralCode) throw new AccountError(403, 'Статистика доступна только стримерам')
    return this.campaignsForCode(account.referralCode)
  }

  streamerCampaigns(rawCode: string) {
    const code = normalizeReferralCode(rawCode)
    if (!this.ownerOfCode(code)) throw new AccountError(404, 'Стример не найден')
    return this.campaignsForCode(code)
  }

  private campaignsForCode(code: string) {
    const since = statsDay(this.now() - 29 * 86_400_000)
    return (this.db.prepare('SELECT campaign, SUM(visits) AS total, SUM(CASE WHEN day >= ? THEN visits ELSE 0 END) AS recent, MAX(day) AS last FROM referral_visit_campaigns WHERE code = ? GROUP BY campaign ORDER BY total DESC, campaign').all(since, code) as Row[])
      .map((row) => ({ campaign: String(row.campaign), visits: Number(row.total), visits30d: Number(row.recent), lastVisitDay: String(row.last) }))
  }

  /** `month` (YYYY-MM) with period 'day': every day of that month up to today instead of the last 31 days (the calendar). */
  private seriesForCode(code: string, period: StatsPeriod, month?: string): ReferralSeriesRow[] {
    const length = PERIOD_LENGTH[period]
    const rows = new Map<string, ReferralSeriesRow>()
    const row = (key: string) => {
      let entry = rows.get(key)
      if (!entry) { entry = { period: key, visits: 0, registrations: 0, linkRegistrations: 0, payments: 0, months: { '1m': 0, '3m': 0, '6m': 0, '12m': 0 }, revenue: 0, earnings: 0 }; rows.set(key, entry) }
      return entry
    }
    const today = statsDay(this.now())
    const calendar = period === 'day' && month ? month : undefined
    if (calendar) {
      const days = new Date(Date.UTC(Number(calendar.slice(0, 4)), Number(calendar.slice(5, 7)), 0)).getUTCDate()
      for (let day = 1; day <= days; day++) row(`${calendar}-${String(day).padStart(2, '0')}`)
    } else if (period === 'day') for (let i = 0; i < 31; i++) row(statsDay(this.now() - i * 86_400_000))
    if (period === 'month') for (let i = 0; i < 12; i++) { const d = new Date(`${today.slice(0, 7)}-15T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - i); row(d.toISOString().slice(0, 7)) }
    if (period === 'year') row(today.slice(0, 4))
    // Days and months: only the prefilled window; years: all of them.
    const cutoff = period === 'year' ? '' : [...rows.keys()].sort()[0]!
    for (const item of this.db.prepare(`SELECT substr(day, 1, ${length}) AS k, SUM(visits) AS n FROM referral_visit_days WHERE code = ? GROUP BY k`).all(code) as Row[]) row(String(item.k)).visits = Number(item.n)
    const key = periodKeySql(period)
    for (const item of this.db.prepare(`SELECT ${key('referred_at')} AS k, COUNT(*) AS n FROM accounts WHERE referred_by = ? AND referred_at IS NOT NULL GROUP BY k`).all(code) as Row[]) row(String(item.k)).registrations = Number(item.n)
    for (const item of this.db.prepare(`SELECT ${key('created_at')} AS k, COUNT(*) AS n FROM accounts WHERE ${LINK_ONLY} GROUP BY k`).all(code) as Row[]) {
      const entry = row(String(item.k))
      entry.linkRegistrations = Number(item.n)
      entry.registrations += entry.linkRegistrations
    }
    for (const item of this.subscriptions?.referralSeries(code, key) ?? []) {
      const entry = row(item.key)
      entry.payments = item.payments
      entry.revenue = item.revenue / 100
      entry.earnings = item.earnings / 100
      for (const plan of ['1m', '3m', '6m', '12m'] as const) entry.months[plan] = item.months[plan] ?? 0
    }
    const last = calendar ? `${calendar}-31` : today.slice(0, length)
    return [...rows.values()].filter((entry) => entry.period >= cutoff && entry.period <= last && entry.period <= today.slice(0, length)).sort((a, b) => b.period.localeCompare(a.period))
  }

  /** Releases the database when the store opened its own (in-memory) one. */
  close() {
    if (this.ownsDb) this.db.close()
  }

  private stats(code: string): ReferralStats {
    const registrations = Number((this.db.prepare('SELECT COUNT(*) AS n FROM accounts WHERE referred_by = ?').get(code) as Row).n)
    const linkRegistrations = Number((this.db.prepare(`SELECT COUNT(*) AS n FROM accounts WHERE ${LINK_ONLY}`).get(code) as Row).n)
    const visits = Number((this.db.prepare('SELECT visits FROM referral_visits WHERE code = ?').get(code) as Row | undefined)?.visits ?? 0)
    // Paid conversions and money come only from verified ЮKassa payments (PaymentStore), by the code alone.
    const paid = this.subscriptions?.referralStats(code) ?? { activeSubscriptions: 0, revenue: 0, earnings: 0, payers: 0 }
    return { visits, registrations: registrations + linkRegistrations, linkRegistrations, activeSubscriptions: paid.activeSubscriptions, payers: paid.payers, revenue: { amount: paid.revenue / 100, currency: 'RUB' }, earnings: { amount: paid.earnings / 100, currency: 'RUB' } }
  }

  /**
   * Deletes the account now: a player's «Удалить аккаунт» 10 days after the request (runDueDeletions), the owner's
   * «Удалить» in the admin panel at once. Everything personal goes: e-mail, phone,
   * password, nicknames, country, sessions and devices, friends, squads, game progress and levels, settings, positions,
   * payout details, the support chat.
   * The row itself stays as an anonymous stub, because payments, autopayment records and streamer payouts refer to it and
   * are kept for accounting; the e-mail is free for a new registration at once. The owner's account cannot be deleted
   * this way, and an active autopayment must be cancelled first (cancelling needs the payment provider).
   */
  deleteAccount(accountId: string) {
    const account = this.mustGet(accountId)
    this.assertDeletable(accountId)
    const has = (table: string) => this.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table) !== undefined
    const remove: Array<[string, string]> = [
      ['sessions', 'account_id'], ['account_devices', 'account_id'], ['account_consents', 'account_id'],
      ['email_challenges', 'account_id'], ['sms_challenges', 'account_id'],
      ['friend_blocks', 'account_id'], ['friend_blocks', 'blocked_id'], ['friend_profiles', 'account_id'],
      ['friend_requests', 'from_id'], ['friend_requests', 'to_id'], ['friendships', 'account_id'], ['friendships', 'friend_id'],
      ['squads', 'owner_id'], ['squad_members', 'account_id'], ['squad_friend_invites', 'account_id'],
      ['streamer_payout_settings', 'account_id'], ['subscriptions', 'account_id'],
      ['user_collector', 'account_id'], ['user_deferred_quests', 'account_id'], ['user_deferred_resets', 'account_id'], ['user_hideout', 'account_id'], ['user_item_counts', 'account_id'], ['user_quest_mirror', 'account_id'], ['user_game_mode', 'account_id'], ['user_positions', 'account_id'], ['user_settings', 'account_id'], ['user_levels', 'account_id'], ['user_state_items', 'account_id'], ['user_state_revs', 'account_id'], ['eft_accounts', 'account_id'], ['eft_reports', 'account_id'],
      ['progress_events', 'owner'], ['objective_progress', 'owner'], ['progress_scopes', 'owner'], ['quest_events', 'owner'],
      ['support_messages', 'account_id'], ['shared_build_likes', 'account_id'], ['shared_builds', 'account_id'],
    ]
    const progressOwner = `user:${account.id}`
    this.db.exec('BEGIN')
    try {
      // «Аккаунты Таркова» keeps the game accounts of the deleted account, its e-mail only masked (services/eftLedger.ts).
      this.eftLedger.gone(account.id, 'deleted', account.email)
      // «Топ сборок»: other players' likes on this account's builds go with the builds (services/buildCatalogStore.ts).
      if (has('shared_builds') && has('shared_build_likes')) this.db.prepare('DELETE FROM shared_build_likes WHERE build_id IN (SELECT id FROM shared_builds WHERE account_id = ?)').run(account.id)
      for (const [table, column] of remove) {
        if (has(table)) this.db.prepare(`DELETE FROM ${table} WHERE ${column} = ?`).run(column === 'owner' ? progressOwner : account.id)
      }
      // Bug reports (services/bugReportStore.ts) stay for the owner to handle, without the e-mail and the account link.
      if (has('bug_reports')) this.db.prepare('UPDATE bug_reports SET account_id = NULL, email = NULL WHERE account_id = ?').run(account.id)
      // The server's own reports («Попытка обмана», services/winterBonusGuard.ts) name e-mails in their text: this one is masked there.
      if (has('bug_reports') && this.db.prepare("SELECT 1 FROM pragma_table_info('bug_reports') WHERE name = 'source'").get()) {
        this.db.prepare("UPDATE bug_reports SET description = replace(description, ?, ?) WHERE source = 'server' AND instr(description, ?) > 0").run(account.email, maskEmail(account.email), account.email)
      }
      // A former streamer's code stays reserved on the stub (payments and statistics refer to it).
      this.db.prepare(`UPDATE accounts SET email = ?, salt = ?, password_hash = ?, kind = 'user', nicknames = '{}', country = NULL, country_other = NULL, phone = NULL, phone_verified_at = NULL,
        email_canon = NULL, email_verified_at = NULL, email_grandfathered = 0, signup_ip = NULL, referral_disabled_at = COALESCE(referral_disabled_at, ?), blocked_at = COALESCE(blocked_at, ?), deleted_at = ?, deletion_at = NULL WHERE id = ?`)
        .run(`deleted-${account.id}@deleted.invalid`, randomBytes(16), randomBytes(64), this.now(), this.now(), this.now(), account.id)
      this.db.exec('COMMIT')
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  /** The owner's account and an account with an active autopayment cannot be deleted (cancelling needs the provider). */
  private assertDeletable(accountId: string) {
    if (this.isOwner(accountId)) throw new AccountError(409, 'Аккаунт владельца удалить нельзя')
    const recurring = this.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'recurring_subscriptions'").get() !== undefined
    if (recurring && this.db.prepare("SELECT 1 FROM recurring_subscriptions WHERE account_id = ? AND status = 'active'").get(accountId)) {
      throw new AccountError(409, 'Сначала отмените автопродление подписки в личном кабинете')
    }
  }

  /**
   * «Удалить аккаунт» from the cabinet or the iPhone app (owner, 20.10.2026: «аккаунт будет удалён через 10 дней.
   * Только после истечения 10 дней аккаунт будет удалён»): the deletion is scheduled ACCOUNT_DELETION_DELAY_MS ahead
   * and runs then (runDueDeletions, hourly); until then the account works as before and the player can cancel it
   * (cancelDeletion). A repeated request keeps the first date. Returns when the account will be deleted.
   */
  scheduleDeletion(accountId: string) {
    this.mustGet(accountId)
    this.assertDeletable(accountId)
    const current = this.deletionAt(accountId)
    if (current !== undefined) return current
    const at = this.now() + ACCOUNT_DELETION_DELAY_MS
    this.db.prepare('UPDATE accounts SET deletion_at = ? WHERE id = ?').run(at, accountId)
    return at
  }

  /** «Отменить удаление»: the scheduled deletion is dropped; false when none was scheduled. */
  cancelDeletion(accountId: string) {
    this.mustGet(accountId)
    return Number(this.db.prepare('UPDATE accounts SET deletion_at = NULL WHERE id = ? AND deletion_at IS NOT NULL').run(accountId).changes) > 0
  }

  /** When the player's scheduled deletion runs (ms), if one is scheduled. */
  deletionAt(accountId: string) {
    const row = this.db.prepare('SELECT deletion_at FROM accounts WHERE id = ? AND deleted_at IS NULL').get(accountId) as Row | undefined
    return row?.deletion_at == null ? undefined : Number(row.deletion_at)
  }

  /**
   * Deletes every account whose scheduled deletion is due (deleteAccount). One that cannot be deleted any more (an
   * autopayment switched on meanwhile, owner rights) keeps working: its schedule is dropped. Returns how many were deleted.
   */
  runDueDeletions() {
    const due = this.db.prepare('SELECT id FROM accounts WHERE deletion_at IS NOT NULL AND deletion_at <= ? AND deleted_at IS NULL').all(this.now()) as Row[]
    let deleted = 0
    for (const row of due) {
      const id = String(row.id)
      try {
        this.deleteAccount(id)
        deleted += 1
      } catch (error) {
        if (!(error instanceof AccountError)) throw error
        this.db.prepare('UPDATE accounts SET deletion_at = NULL WHERE id = ?').run(id)
      }
    }
    return deleted
  }

  /** Checks the account's current password (phone binding, password change); same scrypt cost either way. */
  async verifyPassword(accountId: string, password: string) {
    const account = this.mustGet(accountId)
    const hash = await hashPassword(String(password).slice(0, 128), account.salt)
    return timingSafeEqual(hash, account.passwordHash)
  }

  /**
   * A new password: every session of the account is revoked (a stolen session dies with the old password), and a
   * fresh session is returned for the device that made the change.
   */
  async setPassword(accountId: string, password: string) {
    this.mustGet(accountId)
    const salt = randomBytes(16)
    const passwordHash = await hashPassword(password, salt)
    this.db.prepare('UPDATE accounts SET salt = ?, password_hash = ? WHERE id = ?').run(salt, passwordHash, accountId)
    this.revokeSessions(accountId)
    return this.createSession(accountId)
  }

  /**
   * Signs every session of the account out; returns how many there were. Its open «Новый пароль» codes and links go too
   * (security review, 27.11.2026): a new password, «Выйти на всех устройствах» or a block leaves none of them behind.
   */
  revokeSessions(accountId: string) {
    if (this.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'email_challenges'").get()) {
      this.db.prepare("DELETE FROM email_challenges WHERE purpose = 'reset' AND account_id = ?").run(accountId)
    }
    return Number(this.db.prepare('DELETE FROM sessions WHERE account_id = ?').run(accountId).changes)
  }

  /** Signs out one session (by its stored digest): a device that was switched off (services/entitlement.ts). */
  revokeSessionDigest(digest: string) {
    this.db.prepare('DELETE FROM sessions WHERE digest = ?').run(digest)
  }

  /** The account with this verified number (E.164), with what the phone sign-in needs to decide. */
  accountByPhone(phone: string) {
    const row = this.db.prepare('SELECT id, email, blocked_at FROM accounts WHERE phone = ?').get(phone) as Row | undefined
    if (!row) return undefined
    return { id: String(row.id), blocked: row.blocked_at != null, owner: this.ownerEmails.has(String(row.email)) }
  }

  phoneOf(accountId: string) {
    const row = this.db.prepare('SELECT phone FROM accounts WHERE id = ?').get(accountId) as Row | undefined
    return row?.phone == null ? undefined : String(row.phone)
  }

  /** Stores a verified number (null removes it). A number verified by another account is refused. */
  setPhone(accountId: string, phone: string | null) {
    this.mustGet(accountId)
    const taken = phone ? this.accountByPhone(phone) : undefined
    if (taken && taken.id !== accountId) throw new AccountError(409, 'Этот номер уже привязан к другому аккаунту')
    try {
      this.db.prepare('UPDATE accounts SET phone = ?, phone_verified_at = ? WHERE id = ?').run(phone, phone ? this.now() : null, accountId)
    } catch (error) {
      if (phone && this.accountByPhone(phone)?.id !== accountId) throw new AccountError(409, 'Этот номер уже привязан к другому аккаунту')
      throw error
    }
  }

  /** A new session for an existing account, after an approved one-time QR / device code (services/loginCodes.ts). */
  startSession(accountId: string) {
    this.mustGet(accountId)
    if (this.isBlocked(accountId)) throw new AccountError(403, BLOCKED_MESSAGE)
    return this.createSession(accountId)
  }

  private createSession(accountId: string) {
    const token = randomBytes(32).toString('base64url')
    this.sweep(this.now())
    const owner = this.isOwner(accountId)
    this.db.prepare('INSERT INTO sessions (digest, account_id, expires_at) VALUES (?, ?, ?)').run(tokenDigest(token), accountId, this.now() + (owner ? OWNER_SESSION_TTL_MS : SESSION_TTL_MS))
    // At most MAX_SESSIONS_PER_ACCOUNT open sessions (the owner: OWNER_MAX_SESSIONS): the oldest ones end (rowid breaks ties).
    this.db.prepare('DELETE FROM sessions WHERE account_id = ? AND digest NOT IN (SELECT digest FROM sessions WHERE account_id = ? ORDER BY expires_at DESC, rowid DESC LIMIT ?)')
      .run(accountId, accountId, owner ? OWNER_MAX_SESSIONS : MAX_SESSIONS_PER_ACCOUNT)
    return token
  }

  /** Drops expired sessions and stale visitor digests at most once an hour. */
  private sweep(now: number) {
    if (now - this.lastSweep < 60 * 60 * 1000) return
    this.lastSweep = now
    this.db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now)
    this.db.prepare('DELETE FROM referral_visit_seen WHERE seen_at <= ?').run(now - VISIT_DEDUPE_MS)
    this.db.prepare('DELETE FROM referral_link_nets WHERE visited_at <= ?').run(now - LINK_ATTRIBUTION_MS)
    this.db.prepare('DELETE FROM ad_link_nets WHERE visited_at <= ?').run(now - AD_ATTRIBUTION_MS)
  }

  /** The working streamer's code whose link `net` (linkNetDigest) opened last, within LINK_ATTRIBUTION_MS. */
  private linkVisitCode(net: string) {
    const row = this.db.prepare('SELECT code FROM referral_link_nets WHERE net = ? AND visited_at > ?').get(net, this.now() - LINK_ATTRIBUTION_MS) as Row | undefined
    return row && this.activeOwnerOfCode(String(row.code)) ? String(row.code) : null
  }

  private ownerOfCode(code: string) {
    const row = this.db.prepare("SELECT id FROM accounts WHERE referral_code = ? AND kind = 'streamer'").get(code) as Row | undefined
    return row ? String(row.id) : undefined
  }

  /** Any account holding the code, including a former streamer: the code stays reserved after the status is taken away. */
  holderOfCode(code: string) {
    const row = this.db.prepare('SELECT id FROM accounts WHERE referral_code = ? OR invite_code = ?').get(code, code) as Row | undefined
    if (row) return String(row.id)
    // A code reserved by an open streamer invitation cannot be taken as a player's code meanwhile.
    const invite = this.db.prepare('SELECT 1 FROM streamer_invites WHERE code = ? AND used_at IS NULL AND expires_at > ?').get(code, this.now())
    return invite ? 'streamer-invite' : undefined
  }

  /** The streamer behind a code whose link the owner has not switched off (registrations, visits, «Код приглашения»). */
  private activeOwnerOfCode(code: string) {
    const row = this.db.prepare("SELECT id FROM accounts WHERE referral_code = ? AND kind = 'streamer' AND referral_disabled_at IS NULL").get(code) as Row | undefined
    return row ? String(row.id) : undefined
  }

  private findByEmail(email: string) {
    return toAccount(this.db.prepare('SELECT * FROM accounts WHERE email = ?').get(email.trim().toLowerCase()) as Row | undefined)
  }

  private mustGet(accountId: string) {
    const account = toAccount(this.db.prepare('SELECT * FROM accounts WHERE id = ?').get(accountId) as Row | undefined)
    if (!account) throw new AccountError(401, 'Сессия недействительна')
    return account
  }
}

/** Simple fixed-window per-key limiter (in memory, per process). Use a shared store (e.g. Redis) behind a load balancer. */
export class FixedWindowRateLimiter {
  private readonly hits = new Map<string, { count: number; resetAt: number }>()
  private readonly max: number
  private readonly windowMs: number
  private readonly now: () => number

  constructor(max: number, windowMs: number, now: () => number = Date.now) {
    this.max = max
    this.windowMs = windowMs
    this.now = now
  }

  /** Returns 0 when allowed, otherwise the number of seconds until the window resets. */
  hit(key: string) {
    const now = this.now()
    let entry = this.hits.get(key)
    if (!entry || entry.resetAt <= now) {
      if (this.hits.size > 10_000) for (const [k, v] of this.hits) if (v.resetAt <= now) this.hits.delete(k)
      entry = { count: 0, resetAt: now + this.windowMs }
      this.hits.set(key, entry)
    }
    entry.count += 1
    return entry.count > this.max ? Math.ceil((entry.resetAt - now) / 1000) : 0
  }

  /** Like hit() but without counting: seconds until the window resets when the key is already at its limit, else 0. */
  peek(key: string) {
    const now = this.now()
    const entry = this.hits.get(key)
    if (!entry || entry.resetAt <= now) return 0
    return entry.count >= this.max ? Math.ceil((entry.resetAt - now) / 1000) : 0
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Framework-free handlers
// ---------------------------------------------------------------------------------------------------------------

/**
 * `agent` (User-Agent) and `country` (Cloudflare's, routes/loginCodes.ts proxiedCountry): where a sign-in comes from, for
 * the owner's notice and audit log (services/ownerSignIn.ts); the routes that sign in put them here.
 */
export interface AccountsRequest { body?: unknown; ip?: string; authorization?: string; query?: unknown; agent?: string; country?: string }
export interface AccountsResponse { status: number; body: unknown; headers?: Record<string, string> }
export interface AccountsHandlerOptions {
  /**
   * Registration asks for the code from the e-mail (when `registrations` can send one). The service turns it off for now
   * (app.ts REGISTRATION_EMAIL_CODE): a new account is created at once, as before the e-mail codes.
   */
  registrationEmailCode?: boolean
  /** Max login/register attempts per IP per window. Default 10 per 15 minutes. */
  authRateLimit?: { max: number; windowMs: number }
  /** Failed password sign-ins per e-mail per hour, from any IP (default LOGIN_FAILURES_PER_EMAIL). */
  loginFailuresPerEmail?: number
  now?: () => number
  /**
   * E-mail codes (services/emailAuth.ts). While `enabled`, POST /register creates no account: it answers 202 with a
   * challenge and the account appears after POST /register/confirm with the code from the e-mail.
   */
  registrations?: PendingRegistrations
  /**
   * The owner's second factor (services/emailAuth.ts; owner, 27.11.2026). While `enabled`, the right password of the
   * owner's account answers 202 { secondFactor } with no session: the code from the e-mail signs in (POST /login/confirm,
   * routes/email.ts). Without it (no e-mail provider) the owner signs in with the password, as before.
   */
  ownerLogin?: OwnerSecondFactor
  /** A sign-in made a session (app.ts: the owner's notice and audit log). */
  onSignIn?: SignInListener
}

/** What registration needs from services/emailAuth.ts (kept as an interface to avoid an import cycle). */
export interface PendingRegistrations {
  readonly enabled: boolean
  startRegistration(email: string, password: string, referralCode?: string, ip?: string, country?: string, ad?: AdMark): Promise<{ challengeId: string; expiresAt: string; resendSeconds: number }>
}

/** What the owner's sign-in needs from services/emailAuth.ts (the same: no import cycle). */
export interface OwnerSecondFactor {
  readonly enabled: boolean
  /** Only after the owner's right password: a code to the owner's address (502 when the provider refuses it). */
  startOwnerLogin(accountId: string, ip?: string): Promise<{ challengeId: string; expiresAt: string; resendSeconds: number }>
}

/** The single answer to every registration while e-mail codes are on, whatever the address (anti-enumeration). */
export const REGISTRATION_PENDING_MESSAGE = 'Мы отправили код на e-mail. Введите его, чтобы завершить регистрацию.'
/** The owner's right password while e-mail codes are on (202 { secondFactor }): the code from the e-mail follows. */
export const OWNER_CODE_SENT_MESSAGE = 'Мы отправили код на почту. Введите его, чтобы войти.'

const emailSchema = z.string().trim().toLowerCase().max(254).email()
const passwordSchema = z.string().min(8).max(128)
const credentialsSchema = z.object({ email: emailSchema, password: passwordSchema })
// `country` is checked after the parse, with its own messages (COUNTRY_REQUIRED_MESSAGE, COUNTRY_INVALID_MESSAGE).
// adSource / adCampaign: the label the site kept from an ad's link (src/shared/adSources.ts); an unknown one is ignored.
const registerSchema = credentialsSchema.extend({ referralCode: z.string().trim().max(24).optional(), country: z.unknown().optional(), adSource: z.string().max(32).optional().catch(undefined), adCampaign: z.string().max(128).optional().catch(undefined) })
const countrySchema = z.object({ country: z.string().max(16) })
/** «Укажите страну»: a listed code or the text typed by hand, exactly one of them. */
const initialCountrySchema = z.union([z.object({ country: z.string().max(16) }).strict(), z.object({ other: z.string().max(200) }).strict()])
const referralSchema = z.object({ code: z.string().trim().regex(/^[a-zA-Z0-9_-]{3,24}$/) })
const inviteSchema = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{32}$/) })
// month: the days of one month for the calendar (owner, 30.10.2026: «статистику стримера по дням в виде календаря»).
const periodSchema = z.object({ period: z.enum(['day', 'month', 'year']).default('day'), month: z.string().regex(/^20[0-9]{2}-(0[1-9]|1[0-2])$/).optional() })
const visitSchema = z.object({ code: z.string().trim().regex(/^[a-zA-Z0-9_-]{3,24}$/), campaign: z.string().max(64).optional() })
const adVisitSchema = z.object({ source: z.string().max(32), campaign: z.string().max(128).optional().catch(undefined) })
const consentSchema = z.object({ kind: z.enum(['registration', 'payment']), version: z.string().regex(CONSENT_VERSION) })
const ownerSeriesSchema = periodSchema.extend({ code: z.string().trim().regex(/^[a-zA-Z0-9_-]{3,24}$/) })
const ownerInviteSchema = z.object({ code: z.string().trim().max(24) })
const changePasswordSchema = z.object({ currentPassword: z.string().min(1).max(128), newPassword: passwordSchema })
const deleteAccountSchema = z.object({ password: z.string().min(1).max(128) })
const nicknameValue = z.union([z.literal(''), z.null(), z.string().trim().regex(NICKNAME)])
const eftAccountSchema = z.object({ accountId: z.union([z.string(), z.number()]).transform((value) => String(value).trim()).pipe(z.string().regex(/^\d{3,12}$/)) })
const nicknamesSchema = z.object({ nickname: nicknameValue.optional(), pvp: nicknameValue.optional(), pve: nicknameValue.optional(), seasonal: nicknameValue.optional() })

const invalid = (message: string): AccountsResponse => ({ status: 400, body: { error: message } })

/** Session token from an `Authorization: Bearer <token>` header (shape-checked only). */
export function bearer(authorization: string | undefined) {
  const match = /^Bearer\s+([A-Za-z0-9_-]{20,200})$/.exec(authorization ?? '')
  return match?.[1]
}

export function createAccountsHandlers(store: AccountStore, options: AccountsHandlerOptions = {}) {
  const limit = options.authRateLimit ?? { max: 10, windowMs: 15 * 60 * 1000 }
  const authLimiter = new FixedWindowRateLimiter(limit.max, limit.windowMs, options.now)
  const visitLimiter = new FixedWindowRateLimiter(60, 60 * 60 * 1000, options.now)
  // The desktop app sends the game account once per sign-in / log scan: 30 a day is plenty, more is probing.
  const eftLimiter = new FixedWindowRateLimiter(30, 24 * 60 * 60 * 1000, options.now)
  // «Страна» in the cabinet is set once and seldom corrected: 20 changes a day per account.
  const countryLimiter = new FixedWindowRateLimiter(20, 24 * 60 * 60 * 1000, options.now)
  const loginFailures = new FixedWindowRateLimiter(options.loginFailuresPerEmail ?? LOGIN_FAILURES_PER_EMAIL, 60 * 60 * 1000, options.now)
  /** The per-e-mail failure counter keeps only a digest of the (canonical) address. */
  const loginKey = (email: string) => createHash('sha256').update(`login\u0000${canonicalEmail(email)}`).digest('hex')

  const limited = (limiter: FixedWindowRateLimiter, key: string): AccountsResponse | undefined => {
    const retryAfter = limiter.hit(key)
    return retryAfter ? { status: 429, body: { error: 'Слишком много попыток. Попробуйте позже.' }, headers: { 'Retry-After': String(retryAfter) } } : undefined
  }

  const guard = async (run: () => Promise<AccountsResponse> | AccountsResponse): Promise<AccountsResponse> => {
    try {
      return await run()
    } catch (error) {
      const retryAfter = error instanceof AccountError && 'retryAfter' in error && typeof error.retryAfter === 'number' ? error.retryAfter : 0
      if (error instanceof AccountError && retryAfter) return { status: error.status, body: { error: error.message, retryAfter }, headers: { 'Retry-After': String(retryAfter) } }
      if (error instanceof AccountError) return { status: error.status, body: { error: error.message } }
      throw error
    }
  }

  const authed = (req: AccountsRequest, run: (accountId: string) => AccountsResponse) => guard(() => {
    const accountId = store.authenticate(bearer(req.authorization))
    if (!accountId) return { status: 401, body: { error: 'Требуется вход в аккаунт' } }
    return run(accountId)
  })

  const authedAsync = (req: AccountsRequest, run: (accountId: string) => Promise<AccountsResponse>) => guard(async () => {
    const accountId = store.authenticate(bearer(req.authorization))
    if (!accountId) return { status: 401, body: { error: 'Требуется вход в аккаунт' } }
    return run(accountId)
  })

  /** Owner-only routes answer 404 to everybody else, so they do not even reveal that they exist. */
  const owner = (req: AccountsRequest, run: () => AccountsResponse) => authed(req, (accountId) => (
    store.isOwner(accountId) ? run() : { status: 404, body: { error: 'Не найдено' } }
  ))

  return {
    register: (req: AccountsRequest) => guard(async () => {
      const blocked = limited(authLimiter, `auth:${req.ip ?? 'unknown'}`)
      if (blocked) return blocked
      const parsed = registerSchema.safeParse(req.body)
      if (!parsed.success) return invalid('Укажите корректный e-mail и пароль от 8 до 128 символов')
      const { email, password, referralCode } = parsed.data
      // Every registration form asks the country since 13.10.2026 (owner: «при регистрации нужно указать страну»), and it is
      // mandatory (owner, 14.10.2026: «на сайте сделай указывать страну обязательно при регистрации»): only an app from
      // before the question sends none, and it is told to update. It must be an assigned code — both checked the same way
      // for every address, so the refusal says nothing about the e-mail.
      const givenCountry = parsed.data.country
      if (givenCountry == null || (typeof givenCountry === 'string' && givenCountry.trim() === '')) return invalid(COUNTRY_REQUIRED_MESSAGE)
      const country = normalizeCountry(givenCountry)
      if (!country) return invalid(COUNTRY_INVALID_MESSAGE)
      const ad = normalizeAdMark(parsed.data.adSource, parsed.data.adCampaign)
      const registrations = options.registrations
      if (registrations?.enabled && options.registrationEmailCode !== false) {
        // New, existing and owner addresses all get exactly this answer; whether a code or a notice was e-mailed (or
        // nothing at all) is never visible here. The account is created by POST /register/confirm.
        try {
          const challenge = await registrations.startRegistration(email, password, referralCode || undefined, req.ip ?? 'unknown', country, ad)
          return { status: 202, body: { pending: true, message: REGISTRATION_PENDING_MESSAGE, ...challenge } }
        } catch (error) {
          // The mail provider refused the code (502, EmailAuthService.startRegistration): the account is created at once,
          // as with the codes off (owner, 27.11.2026: a code that cannot be sent must not stop a sign-up). The service's own
          // budget spent (503) still stops it.
          if (!(error instanceof AccountError) || error.status !== 502) throw error
        }
      }
      const result = await store.register(email, password, referralCode || undefined, req.ip, country, ad)
      return { status: 201, body: { token: result.token, referralApplied: result.referralApplied, account: store.view(store.authenticate(result.token)!) } }
    }),

    login: (req: AccountsRequest) => guard(async () => {
      const blocked = limited(authLimiter, `auth:${req.ip ?? 'unknown'}`)
      if (blocked) return blocked
      const parsed = credentialsSchema.safeParse(req.body)
      if (!parsed.success) return { status: 401, body: { error: 'Неверный e-mail или пароль' } }
      // Failed sign-ins per e-mail, whatever the IP: checked before the password, counted only on a failure.
      const key = loginKey(parsed.data.email)
      const retry = loginFailures.peek(key)
      if (retry) return { status: 429, body: { error: 'Слишком много неудачных попыток входа. Попробуйте позже или войдите по коду из письма.' }, headers: { 'Retry-After': String(retry) } }
      let accountId: string
      try {
        accountId = await store.passwordAccount(parsed.data.email, parsed.data.password)
      } catch (error) {
        if (error instanceof AccountError && error.status === 401) loginFailures.hit(key)
        throw error
      }
      // The owner's account while the server sends e-mails (owner, 27.11.2026: «После верного пароля на почту владельца
      // приходит код, без кода входа нет»): no session for the password alone. His code goes out now; POST /login/confirm
      // with it signs the owner in. Players and the Apple reviewer's account sign in as before.
      const second = options.ownerLogin
      if (second?.enabled && store.isOwner(accountId)) {
        const challenge = await second.startOwnerLogin(accountId, req.ip)
        return { status: 202, body: { secondFactor: true, message: OWNER_CODE_SENT_MESSAGE, ...challenge } }
      }
      const token = store.startSession(accountId)
      options.onSignIn?.(accountId, 'password', originOf(req))
      return { status: 200, body: { token, account: store.view(store.authenticate(token)!) } }
    }),

    logout: (req: AccountsRequest) => guard(() => {
      const token = bearer(req.authorization)
      if (token) store.logout(token)
      return { status: 204, body: undefined }
    }),

    me: (req: AccountsRequest) => authed(req, (accountId) => ({ status: 200, body: store.view(accountId) })),

    /** «Выйти на всех устройствах»: every session of the account ends, this one included. */
    revokeAllSessions: (req: AccountsRequest) => authed(req, (accountId) => ({ status: 200, body: { revoked: store.revokeSessions(accountId) } })),

    /** «Сменить пароль»: needs the current one; every other session is signed out, this device gets a new one. */
    changePassword: (req: AccountsRequest) => authedAsync(req, async (accountId) => {
      const blocked = limited(authLimiter, `password:${accountId}`)
      if (blocked) return blocked
      const parsed = changePasswordSchema.safeParse(req.body)
      if (!parsed.success) return invalid('Новый пароль: от 8 до 128 символов')
      if (!(await store.verifyPassword(accountId, parsed.data.currentPassword))) return { status: 403, body: { error: 'Текущий пароль указан неверно' } }
      const token = await store.setPassword(accountId, parsed.data.newPassword)
      return { status: 200, body: { token, account: store.view(accountId) } }
    }),

    /** «Удалить аккаунт»: needs the current password; schedules the deletion 10 days ahead (AccountStore.scheduleDeletion). */
    deleteAccount: (req: AccountsRequest) => authedAsync(req, async (accountId) => {
      const blocked = limited(authLimiter, `password:${accountId}`)
      if (blocked) return blocked
      const parsed = deleteAccountSchema.safeParse(req.body)
      if (!parsed.success) return invalid('Введите пароль')
      if (!(await store.verifyPassword(accountId, parsed.data.password))) return { status: 403, body: { error: 'Пароль указан неверно' } }
      const deletionAt = new Date(store.scheduleDeletion(accountId)).toISOString()
      return { status: 200, body: { scheduled: true, deletionAt, account: store.view(accountId) } }
    }),

    /** «Отменить удаление»: the account stays (see AccountStore.cancelDeletion). */
    cancelDeletion: (req: AccountsRequest) => authed(req, (accountId) => {
      store.cancelDeletion(accountId)
      return { status: 200, body: { account: store.view(accountId) } }
    }),

    applyReferral: (req: AccountsRequest) => authed(req, (accountId) => {
      const parsed = referralSchema.safeParse(req.body)
      if (!parsed.success) return invalid('Код приглашения: 3–24 символа, латиница, цифры, «_» или «-»')
      store.applyReferral(accountId, parsed.data.code)
      return { status: 200, body: store.view(accountId) }
    }),

    /** The desktop app saw a raid start in the game's logs: free days waiting for it start now (AccountStore.firstRaid). */
    firstRaid: (req: AccountsRequest) => authed(req, (accountId) => {
      const started = store.firstRaid(accountId)
      return { status: 200, body: { started, account: store.view(accountId) } }
    }),

    /** The desktop app found the player's Escape from Tarkov AccountId in the game logs (see AccountStore.bindEftAccount). */
    bindEftAccount: (req: AccountsRequest) => authed(req, (accountId) => {
      const blocked = limited(eftLimiter, `eft:${accountId}`)
      if (blocked) return blocked
      const parsed = eftAccountSchema.safeParse(req.body)
      if (!parsed.success) return invalid('Неверный идентификатор аккаунта Escape from Tarkov')
      // The session tells which app device saw this game account (it registered the device, POST /v1/entitlement).
      const token = bearer(req.authorization)
      try {
        return { status: 200, body: { eftAccount: store.bindEftAccount(accountId, parsed.data.accountId, token ? tokenDigest(token) : undefined), account: store.view(accountId) } }
      } catch (error) {
        if (error instanceof EftConflictError) return { status: 409, body: { error: error.message, code: error.block.kind === 'in-use' ? 'eft-in-use' : 'eft-other-account', ...error.block } }
        throw error
      }
    }),

    setNicknames: (req: AccountsRequest) => authed(req, (accountId) => {
      const parsed = nicknamesSchema.safeParse(req.body)
      if (!parsed.success) return invalid('Никнейм: 3–15 символов, латиница, цифры, «_» или «-»')
      store.setNicknames(accountId, parsed.data)
      return { status: 200, body: store.view(accountId) }
    }),

    /** «Страна» in the cabinet, only while the account has none (see AccountStore.setCountry): the account view comes back. */
    setCountry: (req: AccountsRequest) => authed(req, (accountId) => {
      const blocked = limited(countryLimiter, `country:${accountId}`)
      if (blocked) return blocked
      const parsed = countrySchema.safeParse(req.body)
      if (!parsed.success) return invalid(COUNTRY_INVALID_MESSAGE)
      store.setCountry(accountId, parsed.data.country)
      return { status: 200, body: store.view(accountId) }
    }),

    /** «Укажите страну» (see AccountStore.setInitialCountry): the account view comes back. */
    setInitialCountry: (req: AccountsRequest) => authed(req, (accountId) => {
      const blocked = limited(countryLimiter, `country:${accountId}`)
      if (blocked) return blocked
      const parsed = initialCountrySchema.safeParse(req.body)
      if (!parsed.success) return invalid(COUNTRY_INVALID_MESSAGE)
      store.setInitialCountry(accountId, parsed.data)
      return { status: 200, body: store.view(accountId) }
    }),

    referralSeries: (req: AccountsRequest) => authed(req, (accountId) => {
      const parsed = periodSchema.safeParse(req.query ?? {})
      if (!parsed.success) return invalid('Период: day, month или year')
      return { status: 200, body: { period: parsed.data.period, rows: store.referralSeries(accountId, parsed.data.period, parsed.data.month) } }
    }),

    /** The secret streamer invitation page: is the link still valid, and for which code. */
    streamerInvite: (req: AccountsRequest) => guard(() => {
      const blocked = limited(visitLimiter, `invite:${req.ip ?? 'unknown'}`)
      if (blocked) return blocked
      const parsed = inviteSchema.safeParse(req.body)
      const invite = parsed.success ? store.streamerInvite(parsed.data.token) : undefined
      return invite ? { status: 200, body: invite } : { status: 404, body: { error: 'Приглашение не найдено, уже использовано или истекло' } }
    }),

    redeemStreamerInvite: (req: AccountsRequest) => authed(req, (accountId) => {
      const parsed = inviteSchema.safeParse(req.body)
      if (!parsed.success) return { status: 404, body: { error: 'Приглашение не найдено, уже использовано или истекло' } }
      store.redeemStreamerInvite(accountId, parsed.data.token)
      return { status: 200, body: store.view(accountId) }
    }),

    referralVisit: (req: AccountsRequest) => guard(() => {
      const blocked = limited(visitLimiter, `visit:${req.ip ?? 'unknown'}`)
      if (blocked) return blocked
      const parsed = visitSchema.safeParse(req.body)
      if (!parsed.success) return invalid('Некорректный код приглашения')
      // An unusable campaign label is ignored: the visit itself still counts.
      const known = store.recordReferralVisit(parsed.data.code, req.ip ?? 'unknown', parsed.data.campaign)
      return known ? { status: 200, body: { ok: true, code: normalizeReferralCode(parsed.data.code), kind: store.codeKind(parsed.data.code) } } : { status: 404, body: { error: 'Код приглашения не найден' } }
    }),

    /** «Реклама»: the site opened with an ad's label (?utm_source=reddit&utm_campaign=…). 404 for an unknown platform. */
    adVisit: (req: AccountsRequest) => guard(() => {
      const blocked = limited(visitLimiter, `visit:${req.ip ?? 'unknown'}`)
      if (blocked) return blocked
      const parsed = adVisitSchema.safeParse(req.body)
      const known = parsed.success && store.recordAdVisit(parsed.data.source, parsed.data.campaign, req.ip ?? 'unknown')
      return known ? { status: 200, body: { ok: true } } : { status: 404, body: { error: 'Неизвестный источник' } }
    }),

    /** Streamer cabinet: visits per campaign label of the audience links. */
    referralCampaigns: (req: AccountsRequest) => authed(req, (accountId) => ({ status: 200, body: { campaigns: store.referralCampaigns(accountId) } })),

    /** The signed-in user accepted the offer / privacy documents of `version` (checkbox on the site). */
    recordConsent: (req: AccountsRequest) => authed(req, (accountId) => {
      const parsed = consentSchema.safeParse(req.body)
      if (!parsed.success) return invalid('Некорректные данные согласия')
      store.recordConsent(accountId, parsed.data.kind, parsed.data.version)
      return { status: 200, body: { consents: store.consents(accountId) } }
    }),

    /** Owner section of the website: every streamer with the numbers from his cabinet, plus open invitations. */
    ownerStreamers: (req: AccountsRequest) => owner(req, () => ({ status: 200, body: store.streamers() })),

    ownerStreamerStats: (req: AccountsRequest) => owner(req, () => {
      const parsed = ownerSeriesSchema.safeParse(req.query ?? {})
      if (!parsed.success) return invalid('Укажите код стримера и период: day, month или year')
      return { status: 200, body: { code: normalizeReferralCode(parsed.data.code), period: parsed.data.period, rows: store.streamerSeries(parsed.data.code, parsed.data.period, parsed.data.month), campaigns: store.streamerCampaigns(parsed.data.code) } }
    }),

    /** «Сгенерировать ссылку для стримера»: a one-time secret link /streamer/<token>; the token is shown once. */
    ownerCreateStreamerInvite: (req: AccountsRequest) => owner(req, () => {
      const parsed = ownerInviteSchema.safeParse(req.body)
      if (!parsed.success) return invalid('Код стримера: 3–24 символа, латиница, цифры, «_» или «-»')
      return { status: 201, body: store.createStreamerInvite(parsed.data.code) }
    }),
  }
}

export type AccountsHandlers = ReturnType<typeof createAccountsHandlers>
