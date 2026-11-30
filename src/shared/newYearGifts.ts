/**
 * «Новогодние подарки» on the app's New Year tree (owner, 26.11.2026; the days and the dates, 27.11.2026; 30.11.2026: «самогон и
 * подарок пока убираем, оставляем только лидекс, биткоин на елке и сухпай под елкой… сухпайок под елкой 2 дня»): the LEDX and
 * one bitcoin on the tree give a day each, the dry ration under it two days — once per account and once per device (the server:
 * server/src/services/newYearGifts.ts; the app: src/account/newYearGifts.ts). A gift opens at midnight of 1 December in UTC+14,
 * the first time zone to reach it, and closes on 15 January. Claims refused because the gift was taken already are counted:
 * past two the owner gets the report «Попытка обмана» and the account no more days (server/src/services/winterBonusGuard.ts).
 */
export type NewYearGift = 'ledx' | 'bitcoin' | 'ration'

export interface NewYearGiftTerms {
  days: number
  /** Opens at this instant (ISO, UTC)… */
  from: string
  /** …and is over at this one. */
  until: string
}

/** 1 December, 00:00 at UTC+14, to 15 January. */
const TREE = { from: '2026-11-30T10:00:00.000Z', until: '2027-01-15T12:00:00.000Z' }

export const NEW_YEAR_GIFTS: Readonly<Record<NewYearGift, NewYearGiftTerms>> = {
  ledx: { days: 1, ...TREE },
  bitcoin: { days: 1, ...TREE },
  ration: { days: 2, ...TREE },
}

export const NEW_YEAR_GIFT_IDS = Object.keys(NEW_YEAR_GIFTS) as NewYearGift[]

/** GET: the gifts this account took; POST `${NEW_YEAR_GIFTS_PATH}/<gift>`: takes one (server/src/routes/newYearGifts.ts). */
export const NEW_YEAR_GIFTS_PATH = '/v1/me/new-year-gifts'
export const NEW_YEAR_GIFT_CLAIM_PATH = new RegExp(`^${NEW_YEAR_GIFTS_PATH}/(?:${NEW_YEAR_GIFT_IDS.join('|')})$`)

export function isNewYearGift(value: unknown): value is NewYearGift {
  return typeof value === 'string' && Object.hasOwn(NEW_YEAR_GIFTS, value)
}

/** Where `now` (ms) stands against the gift's window. */
export function newYearGiftWindow(gift: NewYearGift, now: number): 'not-yet' | 'open' | 'over' {
  const terms = NEW_YEAR_GIFTS[gift]
  if (now < Date.parse(terms.from)) return 'not-yet'
  return now < Date.parse(terms.until) ? 'open' : 'over'
}
