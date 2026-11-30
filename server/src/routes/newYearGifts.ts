/**
 * «Новогодние подарки» (owner, 26.11.2026, 27.11.2026 and 30.11.2026; services/newYearGifts.ts, src/shared/newYearGifts.ts): the
 * LEDX and the bitcoin on the app's New Year tree (a day each), the dry ration under it (two days). Mounted before /v1/me, whose
 * router answers every other path under it. Open to an account without a subscription too: the days are what it gets.
 *
 *   GET  /v1/me/new-year-gifts        (session) -> { gifts: [{ gift, days, claimedAt }] } this account took
 *   POST /v1/me/new-year-gifts/:gift  (session + X-Raid-Device of this session); :gift is ledx, bitcoin or ration
 *        -> { status: 'granted', gift, days, paidUntil }                 the days, the popup «Вам зачислено N дней»
 *         | { status: 'granted', gift, days, test: true }                 the owner: taken once with 0 days, the popup that once
 *         | { status: 'granted', gift, days: 0, lifetime: true }          lifetime access: taken, no days, no popup
 *         | { status: 'already', gift, device?: true }                    this account (or, `device`, another one on this device)
 *                                                                         took it, or the account is frozen: counted, and past two
 *                                                                         the owner gets «Попытка обмана» (services/winterBonusGuard.ts)
 *         | { status: 'not-yet', gift, from } | { status: 'over', gift, until }
 *        404 unknown gift, 403 device_inactive (no active device of this session), 403 (deleted or blocked), 401, 429
 */
import express from 'express'
import type { Request, Response } from 'express'
import { AccountError, bearer, FixedWindowRateLimiter, tokenDigest, type AccountStore } from '../services/accountStore.js'
import type { EntitlementService } from '../services/entitlement.js'
import type { NewYearGiftStore } from '../services/newYearGifts.js'
import { isNewYearGift, NEW_YEAR_GIFTS_PATH } from '../../../src/shared/newYearGifts.js'
import { DEVICE_HEADER } from './data.js'

/** Per account and minute. */
export const NEW_YEAR_GIFT_LIMITS = { claims: 20, reads: 60 }

export function createNewYearGiftsRouter(accounts: AccountStore, entitlements: EntitlementService, store: NewYearGiftStore, options: { limits?: Partial<typeof NEW_YEAR_GIFT_LIMITS>; now?: () => number } = {}) {
  const router = express.Router()
  const limits = { ...NEW_YEAR_GIFT_LIMITS, ...options.limits }
  const claims = new FixedWindowRateLimiter(limits.claims, 60 * 1000, options.now)
  const reads = new FixedWindowRateLimiter(limits.reads, 60 * 1000, options.now)

  const session = (limiter: FixedWindowRateLimiter, req: Request, res: Response) => {
    res.set('Cache-Control', 'no-store')
    const token = bearer(req.get('authorization'))
    const accountId = accounts.authenticate(token)
    if (!accountId || !token) { res.status(401).json({ error: 'Требуется вход в аккаунт', code: 'auth_required' }); return undefined }
    const retry = limiter.hit(accountId)
    if (retry) { res.set('Retry-After', String(retry)).status(429).json({ error: 'Слишком много запросов. Попробуйте позже.' }); return undefined }
    return { accountId, token }
  }

  router.get(NEW_YEAR_GIFTS_PATH, (req, res) => {
    const signedIn = session(reads, req, res)
    if (!signedIn) return
    res.json({ gifts: store.taken(signedIn.accountId) })
  })

  router.post(`${NEW_YEAR_GIFTS_PATH}/:gift`, (req, res) => {
    const signedIn = session(claims, req, res)
    if (!signedIn) return
    const gift = String(req.params.gift)
    if (!isNewYearGift(gift)) { res.status(404).json({ error: 'Такого подарка нет' }); return }
    // The device this very session registered (POST /v1/entitlement), checked as the data routes check it.
    const device = req.get(DEVICE_HEADER)
    const active = entitlements.isActiveDevice(signedIn.accountId, device, tokenDigest(signedIn.token)) ? device : undefined
    try {
      const answer = store.claim(signedIn.accountId, gift, active)
      if (answer.status === 'no-device') { res.status(403).json({ error: 'Устройство не активировано. Войдите в аккаунт в приложении заново.', code: 'device_inactive' }); return }
      res.json(answer)
    } catch (error) {
      if (error instanceof AccountError) { res.status(error.status).json({ error: error.message }); return }
      throw error
    }
  })

  return router
}
