import type { DatabaseSync } from 'node:sqlite'
import { isNewYearGift, NEW_YEAR_GIFTS, newYearGiftWindow, type NewYearGift } from '../../../src/shared/newYearGifts.js'
import { AccountError } from './accountStore.js'
import { transaction } from './database.js'
import { LIFETIME_UNTIL } from './invites.js'
import { giftName, ownerSeconds, plusDays, type WinterBonusGuard, type WinterRefusalReason } from './winterBonusGuard.js'

/**
 * «Новогодние подарки» (owner, 26.11.2026 and 30.11.2026; src/shared/newYearGifts.ts, routes/newYearGifts.ts): the LEDX and the
 * bitcoin on the tree (a day each) and the dry ration under it (two days), each once per account and once per device, so one PC
 * does not collect it for many accounts (owner, 27.11.2026: «если они получили раз, все, больше на этот аккаунт не выдается»;
 * 30.11.2026: «один раз нажали на биткоин, он пропал уже навсегда… Нужно, чтобы это фиксировалось на сервере»). The days are
 * granted like the owner's «Выдать дни» (AdminStore.grantWithin): after the running paid and free periods, in the grant
 * history (actor `new-year`) and the audit log, with the popup «Вам зачислено N дней» (grantNotice.ts newYearGiftNoticeTexts).
 *
 *   new_year_gifts — who took which gift, when, the days and the device; kept when the account is deleted, as the trial claims.
 *
 * A claim refused because the gift was taken (by this account, or on this device by another one) is written down by the
 * WinterBonusGuard: past two the owner gets «Попытка обмана: подарки ёлки» and the account no more days of the tree or of the
 * icicles (a frozen account's claims are refused as taken).
 *
 * The owner's claim is a test that counts once, like anybody's (owner, 30.11.2026): recorded with 0 days (and the device, when
 * the session has one), the popup with the gift's days comes that once, nothing is granted; at any date. An account with
 * lifetime access (a streamer, the «Легенда» rank) takes the gift with 0 days and no popup.
 */
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS new_year_gifts (
    account_id TEXT NOT NULL,
    gift TEXT NOT NULL,
    claimed_at INTEGER NOT NULL,
    days INTEGER NOT NULL,
    device_id TEXT,
    PRIMARY KEY (account_id, gift));
  CREATE UNIQUE INDEX IF NOT EXISTS new_year_gifts_device ON new_year_gifts(gift, device_id) WHERE device_id IS NOT NULL;
`

type Row = Record<string, unknown>

/** The grant history's actor and reasons. */
export const NEW_YEAR_ACTOR = 'new-year'
export const NEW_YEAR_GIFT_REASONS: Readonly<Record<NewYearGift, string>> = {
  ledx: 'Новый год: LEDX на ёлке',
  bitcoin: 'Новый год: биткоин на ёлке',
  ration: 'Новый год: сухпаёк под ёлкой',
}

export type NewYearGiftAnswer =
  | { status: 'granted'; gift: NewYearGift; days: number; paidUntil?: string; test?: true; lifetime?: true }
  /** Taken by this account (or the account is frozen), or (`device`) by another account on this device: for good. */
  | { status: 'already'; gift: NewYearGift; device?: true }
  | { status: 'not-yet'; gift: NewYearGift; from: string }
  | { status: 'over'; gift: NewYearGift; until: string }
  /** No active device of this session: the route answers 403 device_inactive. */
  | { status: 'no-device'; gift: NewYearGift }

export interface NewYearGiftOptions {
  now: () => number
  /** The owner's claims are tests (AccountStore.isOwner). */
  isOwner: (accountId: string) => boolean
  /** The grant inside the claim's transaction (AdminStore.grantWithin): returns the new paid-until. */
  grant: (accountId: string, days: number, reason: string) => number
  /** The refused claims, the owner's report and the freeze (services/winterBonusGuard.ts). */
  guard: WinterBonusGuard
  /** After a claim with days, the owner's test too: the popup (app.ts). Its failure never undoes the claim. */
  granted?: (accountId: string, gift: NewYearGift, days: number) => void
}

export class NewYearGiftStore {
  constructor(private readonly db: DatabaseSync, private readonly options: NewYearGiftOptions) {
    db.exec(SCHEMA)
  }

  /** The gifts this account took, in the order it took them. */
  taken(accountId: string) {
    return (this.db.prepare('SELECT gift, days, claimed_at FROM new_year_gifts WHERE account_id = ? ORDER BY claimed_at, rowid').all(accountId) as Row[])
      .filter((row) => isNewYearGift(row.gift))
      .map((row) => ({ gift: row.gift as NewYearGift, days: Number(row.days), claimedAt: new Date(Number(row.claimed_at)).toISOString() }))
  }

  /**
   * Takes `gift` for the account. Two clicks at once grant once: the checks, the grant and a refusal's record are one
   * transaction, and the table's keys hold one row per account and per device. `device`: the active device of this session,
   * needed for the days.
   */
  claim(accountId: string, gift: NewYearGift, device?: string): NewYearGiftAnswer {
    const { days, from, until } = NEW_YEAR_GIFTS[gift]
    const owner = this.options.isOwner(accountId)
    const now = this.options.now()
    const guard = this.options.guard
    let report: number | undefined
    const answer = transaction(this.db, (): NewYearGiftAnswer => {
      const account = this.db.prepare('SELECT a.kind, a.deleted_at, a.blocked_at, s.paid_until FROM accounts a LEFT JOIN subscriptions s ON s.account_id = a.id WHERE a.id = ?').get(accountId) as Row | undefined
      if (!account || account.deleted_at != null || account.blocked_at != null) throw new AccountError(403, 'Подарок этому аккаунту недоступен')
      const refuse = (reason: WinterRefusalReason, other?: string): NewYearGiftAnswer => {
        report = guard.refuse({ accountId, scope: 'tree', gift, reason, device, other, taken: () => this.takenLines(accountId) })
        return reason === 'device' ? { status: 'already', gift, device: true } : { status: 'already', gift }
      }
      if (this.db.prepare('SELECT 1 FROM new_year_gifts WHERE account_id = ? AND gift = ?').get(accountId, gift)) return refuse('account')
      if (!owner) {
        const window = newYearGiftWindow(gift, now)
        if (window === 'not-yet') return { status: 'not-yet', gift, from }
        if (window === 'over') return { status: 'over', gift, until }
      }
      if (guard.frozen(accountId)) return refuse('frozen')
      const insert = this.db.prepare('INSERT INTO new_year_gifts (account_id, gift, claimed_at, days, device_id) VALUES (?, ?, ?, ?, ?)')
      // Lifetime access has nothing to add to: the gift is taken without days.
      if (!owner && (account.kind === 'streamer' || Number(account.paid_until ?? 0) >= LIFETIME_UNTIL)) {
        insert.run(accountId, gift, now, 0, null)
        return { status: 'granted', gift, days: 0, lifetime: true }
      }
      if (!owner && account.kind !== 'user') throw new AccountError(403, 'Подарок этому аккаунту недоступен')
      if (!owner && !device) return { status: 'no-device', gift }
      const holder = device ? this.db.prepare('SELECT account_id FROM new_year_gifts WHERE gift = ? AND device_id = ?').get(gift, device) as Row | undefined : undefined
      if (holder) return refuse('device', String(holder.account_id))
      if (owner) {
        insert.run(accountId, gift, now, 0, device ?? null)
        return { status: 'granted', gift, days, test: true }
      }
      insert.run(accountId, gift, now, days, device ?? null)
      const paidUntil = this.options.grant(accountId, days, NEW_YEAR_GIFT_REASONS[gift])
      return { status: 'granted', gift, days, paidUntil: new Date(paidUntil).toISOString() }
    })
    guard.announce(report)
    if (answer.status === 'granted' && answer.days > 0) this.tell(accountId, gift, answer.days)
    return answer
  }

  /** «LEDX: +1 день, 2026-12-01 19:00:05» — the owner's report. */
  private takenLines(accountId: string) {
    return this.taken(accountId).map((entry) => `${giftName(entry.gift)}: ${plusDays(entry.days)}, ${ownerSeconds(Date.parse(entry.claimedAt))}`)
  }

  private tell(accountId: string, gift: NewYearGift, days: number) {
    try { this.options.granted?.(accountId, gift, days) } catch (error) { console.error('New Year gift notice failed', error instanceof Error ? error.message : 'unknown error') }
  }
}
