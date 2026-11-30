import type { FleaRates } from '../import/fleaScreen'

/**
 * The exchanges the game has (report 266; owner, 30.11.2026: «можно менять только те валюты, которые можно поменять…
 * Только такие вариации, которые можно обменять в самой игре»): Peacekeeper sells dollars and Skier euros for roubles;
 * no trader buys money (every trader's `buyProhibited` lists roubles, dollars and euros), and none sells a dollar for euros.
 */
export type BoughtCurrency = '$' | '€'
export const BOUGHT_CURRENCIES: BoughtCurrency[] = ['$', '€']
export const CURRENCY_SELLER: Record<BoughtCurrency, { ru: string; en: string }> = { '$': { ru: 'Миротворец', en: 'Peacekeeper' }, '€': { ru: 'Лыжник', en: 'Skier' } }

/**
 * What `roubles` buy of the currency at the trader's rate: whole units only, as the game sells them, the roubles they cost
 * and what is left. Undefined while the rate is not known.
 */
export function buyCurrency(roubles: number, currency: BoughtCurrency, rates: FleaRates): { units: number; spent: number; left: number } | undefined {
  const rate = rates[currency]
  if (!rate || !Number.isFinite(roubles) || roubles < 0) return undefined
  const units = Math.floor(roubles / rate)
  const spent = Math.round(units * rate)
  return { units, spent, left: Math.round(roubles) - spent }
}
