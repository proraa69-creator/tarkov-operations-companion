/**
 * The Easter egg of the winter schemes (owner, 26.11.2026: «Если сбить все сосульки, которые… можно сбить, вылезает уведомление…
 * хорошая работа, вот вам бонус, один день. Это работает только один раз… Один раз на один аккаунт, все»).
 *
 *   POST /v1/accounts/me/icicle-bonus  (session + X-Raid-Device of this session)
 *        -> { granted: true, days: 1 }                the day, the popup «Хорошая работа!»
 *         | { granted: true, days: 1, test: true }    the owner: counted once, the popup, no days
 *         | { granted: false, days: 0 }               had it already (every such ask is counted: past two, «Попытка обмана»
 *                                                     to the owner and no more winter days), lifetime access, or frozen
 *        403 device_inactive (no active device of this session), 403 (deleted or blocked), 401, 429, 503
 *
 * The desktop app says every icicle that can be knocked off was (src/winter/IcicleBonus.tsx). The account gets one day once:
 * the server keeps that once (services/icicleBonus.ts), so a patched app gets no more than anybody; a few asks a minute at most.
 */
import express from 'express'
import { AccountError, bearer, FixedWindowRateLimiter, tokenDigest, type AccountStore } from '../services/accountStore.js'
import type { EntitlementService } from '../services/entitlement.js'
import type { IcicleBonusStore } from '../services/icicleBonus.js'
import { ICICLE_BONUS_PATH } from '../../../src/shared/icicleBonus.js'
import { DEVICE_HEADER } from './data.js'

export function createIcicleBonusRouter(accounts: AccountStore, entitlements: EntitlementService, store: IcicleBonusStore | undefined) {
  const router = express.Router()
  const limiter = new FixedWindowRateLimiter(3, 60_000, accounts.clock)
  router.post(ICICLE_BONUS_PATH, (req, res) => {
    res.set('Cache-Control', 'no-store')
    const token = bearer(req.get('authorization'))
    const accountId = accounts.authenticate(token)
    if (!accountId || !token) { res.status(401).json({ error: 'Войдите в аккаунт' }); return }
    const retry = limiter.hit(accountId)
    if (retry) { res.set('Retry-After', String(retry)).status(429).json({ error: 'Слишком часто. Попробуйте через минуту.' }); return }
    if (!store) { res.status(503).json({ error: 'Бонус на этом сервере недоступен' }); return }
    // The device this very session registered (POST /v1/entitlement), checked as the data routes and the tree's gifts check it.
    const device = req.get(DEVICE_HEADER)
    const active = entitlements.isActiveDevice(accountId, device, tokenDigest(token)) ? device : undefined
    try {
      const answer = store.claim(accountId, active)
      if ('noDevice' in answer) { res.status(403).json({ error: 'Устройство не активировано. Войдите в аккаунт в приложении заново.', code: 'device_inactive' }); return }
      res.json(answer)
    } catch (error) {
      if (error instanceof AccountError) { res.status(error.status).json({ error: error.message }); return }
      console.error('Icicle bonus failed', error instanceof Error ? error.message : 'unknown error')
      res.status(503).json({ error: 'Бонус сейчас недоступен' })
    }
  })
  return router
}
