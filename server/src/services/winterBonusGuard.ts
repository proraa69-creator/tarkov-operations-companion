import type { DatabaseSync } from 'node:sqlite'
import { OWNER_OFFSET_MS } from '../../../src/shared/ownerTime.js'

/**
 * «Попытка обмана» (owner, 30.11.2026: «если игроки начнут как-то обманывать… пытаться поменять параметры в приложении, чтобы он
 * день выдавался… больше 2, именно с елки больше 2 уведомлений… присылаешь мне уведомление в админ панель, в отчеты… что попытка
 * обмана… и дни не начисляешь. А то же самое и с сосульками»). The winter Easter eggs give their days once: the gifts of the New
 * Year tree (services/newYearGifts.ts) and the icicles (services/icicleBonus.ts). Every claim the server refuses because the
 * account had it already — or another account took the gift on this device, or the account is frozen — is written down here,
 * in the claim's own transaction. The third refused claim of the tree, or of the icicles, makes ONE report in the owner's
 * «Отчёты» (BugReportStore.createServerReport: the player hears nothing of it) and freezes the account: from then on it gets no
 * days of the tree nor of the icicles, whatever the app sends.
 *
 *   winter_bonus_refusals — each refused claim: the account, the tree or the icicles, the gift, why, the device (the active one
 *                           of the session, when it had one), the account that took it on that device, when. The first
 *                           REFUSALS_KEPT of an account and a scope: a script hammering the route stops filling it there.
 *   winter_bonus_fraud    — the account's report, one per scope (its key): when, after how many refusals, the report's number.
 *                           Any row freezes the account.
 *
 * Kept when the account is deleted, like the gifts themselves (its e-mail leaves the report's text: AccountStore.deleteAccount).
 */
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS winter_bonus_refusals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id TEXT NOT NULL,
    scope TEXT NOT NULL,
    gift TEXT NOT NULL,
    reason TEXT NOT NULL,
    device_id TEXT,
    other_account_id TEXT,
    at INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS winter_bonus_refusals_account ON winter_bonus_refusals(account_id, scope, id);
  CREATE TABLE IF NOT EXISTS winter_bonus_fraud (
    account_id TEXT NOT NULL,
    scope TEXT NOT NULL,
    at INTEGER NOT NULL,
    refusals INTEGER NOT NULL,
    report_id INTEGER,
    PRIMARY KEY (account_id, scope));
`

type Row = Record<string, unknown>

/** The tree's gifts or the icicles: each counts its own refusals and makes its own report. */
export type WinterBonusScope = 'tree' | 'icicles'
/** The account had it, another account took it on this device, the account is frozen. */
export type WinterRefusalReason = 'account' | 'device' | 'frozen'

/** More refused claims than this, and it is a «Попытка обмана» (owner: «больше 2»). */
export const FRAUD_AFTER_REFUSALS = 2
/** Refused claims kept per account and scope. */
export const REFUSALS_KEPT = 100

export const FRAUD_TOPICS: Readonly<Record<WinterBonusScope, string>> = {
  tree: 'Попытка обмана: подарки ёлки',
  icicles: 'Попытка обмана: сосульки',
}

const GIFT_NAMES: Readonly<Record<string, string>> = { ledx: 'LEDX', bitcoin: 'биткоин', ration: 'сухпаёк', icicles: 'сосульки' }
const SCOPE_NAMES: Readonly<Record<WinterBonusScope, string>> = { tree: 'подарки ёлки', icicles: 'бонус за сосульки' }
const REASON_TEXTS: Readonly<Record<WinterRefusalReason, string>> = {
  account: 'уже получен этим аккаунтом',
  device: 'на этом устройстве его получил другой аккаунт',
  frozen: 'аккаунт уже отмечен за попытку обмана',
}
const LISTED_ATTEMPTS = 20

/** «2026-12-01 19:00:05» in the owner's time (Bangkok, src/shared/ownerTime.ts). */
export const ownerSeconds = (at: number) => new Date(at + OWNER_OFFSET_MS).toISOString().slice(0, 19).replace('T', ' ')
export const giftName = (gift: string) => GIFT_NAMES[gift] ?? gift
/** «+1 день», «+2 дня», «+5 дней»; 0: «без дней». */
export function plusDays(days: number) {
  if (!days) return 'без дней'
  const ones = days % 10, tens = days % 100
  if (ones === 1 && tens !== 11) return `+${days} день`
  if (ones >= 2 && ones <= 4 && (tens < 12 || tens > 14)) return `+${days} дня`
  return `+${days} дней`
}

export interface WinterRefusal {
  accountId: string
  scope: WinterBonusScope
  gift: string
  reason: WinterRefusalReason
  /** The active device of the claim's session, when it had one. */
  device?: string
  /** `device`: the account that took the gift on that device. */
  other?: string
  /** What the account took of this scope, a line each (the report's «Получено раньше»); read only when the report is made. */
  taken?: () => string[]
}

export interface WinterBonusGuardOptions {
  now: () => number
  emailOf: (accountId: string) => string | undefined
  /** Writes the owner's report inside the claim's transaction (BugReportStore.createServerReport); returns its number. */
  report?: (accountId: string, topic: string, description: string) => number
  /** After the claim's transaction: the owner's apps and mailbox hear of the new report. Its failure changes nothing. */
  reported?: (reportId: number) => void
}

export class WinterBonusGuard {
  constructor(private readonly db: DatabaseSync, private readonly options: WinterBonusGuardOptions) {
    db.exec(SCHEMA)
  }

  /** The account was reported for either scope: no more winter days. */
  frozen(accountId: string) {
    return this.db.prepare('SELECT 1 FROM winter_bonus_fraud WHERE account_id = ? LIMIT 1').get(accountId) !== undefined
  }

  /**
   * Inside the claim's transaction: writes the refused claim down and, when it is the account's third of this scope and no
   * report of it was made, freezes the account and makes the report. Returns the new report's number, for `announce` after
   * the commit; undefined otherwise.
   */
  refuse(refusal: WinterRefusal): number | undefined {
    const at = this.options.now()
    const kept = Number((this.db.prepare('SELECT COUNT(*) AS n FROM winter_bonus_refusals WHERE account_id = ? AND scope = ?').get(refusal.accountId, refusal.scope) as Row).n)
    if (kept >= REFUSALS_KEPT) return undefined
    this.db.prepare('INSERT INTO winter_bonus_refusals (account_id, scope, gift, reason, device_id, other_account_id, at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(refusal.accountId, refusal.scope, refusal.gift, refusal.reason, refusal.device ?? null, refusal.other ?? null, at)
    const count = kept + 1
    if (count <= FRAUD_AFTER_REFUSALS) return undefined
    const flagged = this.db.prepare('INSERT OR IGNORE INTO winter_bonus_fraud (account_id, scope, at, refusals) VALUES (?, ?, ?, ?)').run(refusal.accountId, refusal.scope, at, count)
    if (!Number(flagged.changes) || !this.options.report) return undefined
    const reportId = this.options.report(refusal.accountId, FRAUD_TOPICS[refusal.scope], this.describe(refusal, count))
    this.db.prepare('UPDATE winter_bonus_fraud SET report_id = ? WHERE account_id = ? AND scope = ?').run(reportId, refusal.accountId, refusal.scope)
    return reportId
  }

  /** After the claim's transaction committed: tells of the report `refuse` made. */
  announce(reportId: number | undefined) {
    if (reportId === undefined) return
    try { this.options.reported?.(reportId) } catch (error) { console.error('Fraud report notice failed', error instanceof Error ? error.message : 'unknown error') }
  }

  /** The account's refused claims of a scope, the oldest first (tests, the report). */
  refusals(accountId: string, scope: WinterBonusScope) {
    return (this.db.prepare('SELECT gift, reason, device_id, other_account_id, at FROM winter_bonus_refusals WHERE account_id = ? AND scope = ? ORDER BY id').all(accountId, scope) as Row[])
      .map((row) => ({
        gift: String(row.gift),
        reason: String(row.reason) as WinterRefusalReason,
        ...(row.device_id == null ? {} : { device: String(row.device_id) }),
        ...(row.other_account_id == null ? {} : { other: String(row.other_account_id) }),
        at: Number(row.at),
      }))
  }

  /** The report's text: the account, how many refusals, what it took before, the devices, each attempt in Bangkok time. */
  private describe(refusal: WinterRefusal, count: number) {
    const email = this.options.emailOf(refusal.accountId) ?? refusal.accountId
    const attempts = this.refusals(refusal.accountId, refusal.scope)
    const devices = [...new Set(attempts.map((attempt) => attempt.device).filter((device): device is string => device !== undefined))]
    const taken = refusal.taken?.() ?? []
    const line = (attempt: (typeof attempts)[number]) => {
      const other = attempt.other ? this.options.emailOf(attempt.other) : undefined
      const why = `${REASON_TEXTS[attempt.reason]}${other ? ` (${other})` : ''}`
      return `${ownerSeconds(attempt.at)} — ${giftName(attempt.gift)} — ${why} — ${attempt.device ? `устройство ${attempt.device}` : 'без устройства'}`
    }
    return [
      'Отчёт создал сервер: аккаунт больше 2 раз просил то, что уже получено. Игроку ничего не отправлено.',
      `Аккаунт: ${email}`,
      `Отказов: ${count} — ${SCOPE_NAMES[refusal.scope]}.`,
      'С этого отчёта аккаунт не получает дни ни за подарки ёлки, ни за сосульки.',
      `Получено раньше: ${taken.length ? taken.join('; ') : 'ничего'}`,
      `Устройства: ${devices.length ? devices.join(', ') : 'не указаны'}`,
      'Попытки (время Бангкока):',
      ...attempts.slice(0, LISTED_ATTEMPTS).map(line),
    ].join('\n')
  }
}
