import type { DatabaseSync } from 'node:sqlite'
import { ICICLE_BONUS_DAYS, ICICLE_BONUS_KEY } from '../../../src/shared/icicleBonus.js'
import { AccountError } from './accountStore.js'
import { transaction } from './database.js'
import { LIFETIME_UNTIL } from './invites.js'
import { ownerSeconds, plusDays, type WinterBonusGuard, type WinterRefusalReason } from './winterBonusGuard.js'

/**
 * The winter schemes' Easter egg (owner, 26.11.2026: «Если сбить все сосульки… хорошая работа, вот вам бонус, один день. Это
 * работает только один раз… Один раз на один аккаунт, все»; 30.11.2026: «все большие сбили, человек получил 1 день. Все, больше
 * он за них никогда ничего не получает»): routes/icicleBonus.ts. One day once per account, whatever winter, granted like the
 * owner's «Выдать дни» (AdminStore.grantWithin: the grant history with ICICLE_BONUS_REASON, the audit line) without the generic
 * popup — the caller sends «Хорошая работа!».
 *
 *   account_bonus_once — an account's once-only bonuses (`icicles`): when, the days given (0: the owner's test, lifetime access),
 *                        the device of the claim.
 *
 * Every ask after the first is refused and written down by the WinterBonusGuard: past two the owner gets «Попытка обмана:
 * сосульки» and the account no more days of the icicles or of the tree. The owner's ask counts once like anybody's: the popup
 * that once, no days. An account with lifetime access takes it with 0 days and no popup.
 */
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS account_bonus_once (
    account_id TEXT NOT NULL,
    bonus TEXT NOT NULL,
    at INTEGER NOT NULL,
    PRIMARY KEY (account_id, bonus));
`
/** Columns added after the table first shipped (the test builds of 26–27.11.2026). */
const ADDED_COLUMNS: Array<[string, string]> = [['days', 'INTEGER'], ['device_id', 'TEXT']]

type Row = Record<string, unknown>

export const ICICLE_BONUS_ACTOR = 'Raid OS'
export const ICICLE_BONUS_REASON = 'Пасхалка: сбиты все сосульки'

export type IcicleBonusAnswer =
  | { granted: true; days: number; test?: true }
  | { granted: false; days: 0 }
  /** No active device of this session: the route answers 403 device_inactive. */
  | { granted: false; days: 0; noDevice: true }

export interface IcicleBonusOptions {
  now: () => number
  isOwner: (accountId: string) => boolean
  /** The grant inside the claim's transaction (AdminStore.grantWithin): returns the new paid-until. */
  grant: (accountId: string, days: number, reason: string) => number
  guard: WinterBonusGuard
  /** After the day (the owner's test too): the popup. Its failure never undoes the claim. */
  granted?: (accountId: string) => void
}

export class IcicleBonusStore {
  constructor(private readonly db: DatabaseSync, private readonly options: IcicleBonusOptions) {
    db.exec(SCHEMA)
    const columns = new Set((db.prepare('PRAGMA table_info(account_bonus_once)').all() as Row[]).map((row) => String(row.name)))
    for (const [name, type] of ADDED_COLUMNS) if (!columns.has(name)) db.exec(`ALTER TABLE account_bonus_once ADD COLUMN ${name} ${type}`)
  }

  /** When the account took the bonus, the days and the device; undefined: never. */
  taken(accountId: string) {
    const row = this.db.prepare('SELECT at, days, device_id FROM account_bonus_once WHERE account_id = ? AND bonus = ?').get(accountId, ICICLE_BONUS_KEY) as Row | undefined
    return row ? { at: Number(row.at), ...(row.days == null ? {} : { days: Number(row.days) }), ...(row.device_id == null ? {} : { device: String(row.device_id) }) } : undefined
  }

  /**
   * The app says every icicle was knocked off. Two asks at once grant once: the checks, the grant and a refusal's record are one
   * transaction, and the table's key holds one row per account. `device`: the active device of this session, needed for the day.
   */
  claim(accountId: string, device?: string): IcicleBonusAnswer {
    const owner = this.options.isOwner(accountId)
    const now = this.options.now()
    const guard = this.options.guard
    let report: number | undefined
    const answer = transaction(this.db, (): IcicleBonusAnswer => {
      const account = this.db.prepare('SELECT a.kind, a.deleted_at, a.blocked_at, s.paid_until FROM accounts a LEFT JOIN subscriptions s ON s.account_id = a.id WHERE a.id = ?').get(accountId) as Row | undefined
      if (!account || account.deleted_at != null || account.blocked_at != null) throw new AccountError(403, 'Бонус этому аккаунту недоступен')
      const refuse = (reason: WinterRefusalReason): IcicleBonusAnswer => {
        report = guard.refuse({ accountId, scope: 'icicles', gift: ICICLE_BONUS_KEY, reason, device, taken: () => this.takenLines(accountId) })
        return { granted: false, days: 0 }
      }
      if (this.taken(accountId)) return refuse('account')
      if (guard.frozen(accountId)) return refuse('frozen')
      const insert = this.db.prepare('INSERT INTO account_bonus_once (account_id, bonus, at, days, device_id) VALUES (?, ?, ?, ?, ?)')
      if (owner) {
        insert.run(accountId, ICICLE_BONUS_KEY, now, 0, device ?? null)
        return { granted: true, days: ICICLE_BONUS_DAYS, test: true }
      }
      // Lifetime access has nothing to add to: taken without the day.
      if (account.kind === 'streamer' || Number(account.paid_until ?? 0) >= LIFETIME_UNTIL) {
        insert.run(accountId, ICICLE_BONUS_KEY, now, 0, device ?? null)
        return { granted: false, days: 0 }
      }
      if (account.kind !== 'user') throw new AccountError(403, 'Бонус этому аккаунту недоступен')
      if (!device) return { granted: false, days: 0, noDevice: true }
      insert.run(accountId, ICICLE_BONUS_KEY, now, ICICLE_BONUS_DAYS, device)
      this.options.grant(accountId, ICICLE_BONUS_DAYS, ICICLE_BONUS_REASON)
      return { granted: true, days: ICICLE_BONUS_DAYS }
    })
    guard.announce(report)
    if (answer.granted) {
      try { this.options.granted?.(accountId) } catch (error) { console.error('Icicle bonus notice failed', error instanceof Error ? error.message : 'unknown error') }
    }
    return answer
  }

  /** «сосульки: +1 день, 2026-12-01 19:00:05» — the owner's report. */
  private takenLines(accountId: string) {
    const taken = this.taken(accountId)
    return taken ? [`сосульки: ${taken.days === undefined ? 'день выдан' : plusDays(taken.days)}, ${ownerSeconds(taken.at)}`] : []
  }
}
