/**
 * The Easter egg of the winter schemes (owner, 26.11.2026: «Если сбить все сосульки… вылезает уведомление… хорошая работа, вот
 * вам бонус, один день. Это работает только один раз… Один раз на один аккаунт, все»): the desktop app tells the server that
 * every icicle that can be knocked off was (src/winter/IcicleBonus.tsx), with this PC's device id; the server grants the day once
 * per account (server/src/routes/icicleBonus.ts, services/icicleBonus.ts) and sends the popup. Every ask after the first is
 * counted: past two the owner gets «Попытка обмана: сосульки» (server/src/services/winterBonusGuard.ts).
 */
export const ICICLE_BONUS_PATH = '/v1/accounts/me/icicle-bonus'
export const ICICLE_BONUS_DAYS = 1
/** The key of this bonus among an account's once-only ones: never again for the account, whatever winter. */
export const ICICLE_BONUS_KEY = 'icicles'
