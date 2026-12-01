import type { Item } from '../domain/types'

/** Dear enough for the map's «Драгоценности» (as scripts/spt/valuable-spawns.mjs picks them). */
export const DEAR_ITEM_PRICE = 150_000

/** Gear lying loose is never a «драгоценность»: guns, armour, parts, ammo (owner, 01.12.2026: LEDX, bitcoin, rare things). */
const GEAR_TYPES = new Set(['gun', 'preset', 'armor', 'armorPlate', 'rig', 'helmet', 'backpack', 'mods', 'ammo', 'ammoBox', 'headphones', 'glasses', 'wearable'])

/**
 * What an item is worth, roubles: the best of its flea price and what a trader pays (a bitcoin cannot be sold on the flea,
 * yet it is the dearest thing on a shelf). 0 when nothing is known.
 */
export function itemWorth(item: Pick<Item, 'fleaPrice' | 'prices'> | undefined): number {
  if (!item) return 0
  const traders = (item.prices ?? []).filter((quote) => quote.kind === 'trader' || quote.kind === 'flea').map((quote) => quote.price)
  return Math.max(item.fleaPrice ?? 0, ...traders, 0)
}

/** A dear thing, not a key or a piece of gear. */
export function isDearItem(item: Pick<Item, 'fleaPrice' | 'prices' | 'types' | 'category'> | undefined): boolean {
  if (!item || item.category === 'Ключ' || (item.types ?? []).some((type) => GEAR_TYPES.has(type))) return false
  return itemWorth(item) >= DEAR_ITEM_PRICE
}
