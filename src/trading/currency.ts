import type { FleaRates } from '../import/fleaScreen'

export type Currency = '₽' | '$' | '€'
export const CURRENCIES: Currency[] = ['₽', '$', '€']

/** Roubles one unit of the currency costs at the game's traders (a rouble is one); none when the rate is not known. */
const inRoubles = (currency: Currency, rates: FleaRates) => currency === '₽' ? 1 : rates[currency]

/**
 * `amount` of one currency in another at the game's rates (Peacekeeper's dollar, Skier's euro): through roubles, any to
 * any (report 266; owner, 30.11.2026: «Выбираешь валюту, которая у тебя, и валюту, которая тебе нужна… Любую валюту на
 * любую»). Undefined while a rate is not known.
 */
export function convertCurrency(amount: number, from: Currency, to: Currency, rates: FleaRates): number | undefined {
  const [a, b] = [inRoubles(from, rates), inRoubles(to, rates)]
  if (!a || !b || !Number.isFinite(amount)) return undefined
  return (amount * a) / b
}

/** Roubles whole, dollars and euros to the cent. */
export const roundCurrency = (currency: Currency, value: number) => currency === '₽' ? Math.round(value) : Math.round(value * 100) / 100
