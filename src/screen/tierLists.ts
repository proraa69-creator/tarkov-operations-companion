import type { GearStats, Item, RaidMode } from '../domain/types'
import { displayPrice } from '../domain/itemPrices'
import { caliberLabel, type AmmoStats } from '../arsenal/ammoSource'
import { usesDataGateway } from '../data/tarkovApi'

/**
 * «Тир-листы» (TierListPanel.tsx): every category by price per inventory slot, ranked within the category (owner,
 * 01.11.2026: «по актуальным ценам… разделены по категориям»); body armor / armored rigs / helmets also by protection,
 * durability, coverage and mobility, headsets by hearing distance and clarity. Everything is computed
 * from the catalog of the mode the player chose (PvP, PvE and Season prices are never mixed) and the tarkov.dev item
 * stats (src/data/gearStats.ts); nothing is a hand-made ranking.
 */
export type Tier = 'S' | 'A' | 'B' | 'C' | 'D'
export const TIERS: readonly Tier[] = ['S', 'A', 'B', 'C', 'D']

export interface TierRow {
  item: Item
  tier: Tier
  /** Price lists: roubles per slot (weapons: the whole price); gear stats: points 0–100; ammo: penetration. */
  score: number
  /** Price lists: the price now (flea, else trader); gear stats: the price to buy it (flea or trader). */
  price?: number
  /** Where `price` comes from: the flea's lowest offer or, for what the flea does not sell, a trader. */
  priceKind?: 'flea' | 'trader'
  gear?: GearStats
  ammo?: AmmoStats
  food?: FoodStats
}

/** What a food or a drink gives in all (json.tarkov.dev `properties`): a minus takes it away. */
export interface FoodStats { energy: number; hydration: number }

/** Points, the lower bound of S, A, B and C, for body armor and armored rigs; helmets and headsets have their own. */
export const ARMOR_STEPS: readonly number[] = [80, 70, 60, 50]
export const HELMET_STEPS: readonly number[] = [58, 54, 48, 42]
export const HEADSET_STEPS: readonly number[] = [16, 12, 8, 4]

export function tierOf(score: number, steps: readonly number[]): Tier {
  const index = steps.findIndex((step) => score >= step)
  return TIERS[index === -1 ? 4 : index]!
}

/** The categories a price-per-slot list is made for, each ranked on its own. */
export type PriceCategory = 'barter' | 'valuables' | 'keys' | 'meds' | 'injectors' | 'food' | 'weapons' | 'mods' | 'ammo'
  | 'plates' | 'armor' | 'rig' | 'helmet' | 'headphones' | 'backpacks' | 'containers'

/** Share of a category in S, A, B and C (the rest is D): the best 10 %, the next 20 %, 30 % and 25 %. */
export const SHARE_STEPS: readonly number[] = [0.1, 0.3, 0.6, 0.85]

export function inPriceCategory(item: Item, category: PriceCategory): boolean {
  const types = item.types ?? []
  const has = (type: string) => types.includes(type)
  if (has('preset')) return false
  // Dogtags: dozens of BEAR / USEC variants for a few hundred roubles each, sold only to traders; not loot to rank.
  if (has('barter') && /dogtag/.test(item.normalizedName ?? '')) return false
  switch (category) {
    case 'injectors': return has('injectors')
    case 'meds': return has('meds') && !has('injectors')
    case 'food': return has('provisions') && !has('meds')
    case 'keys': return has('keys')
    case 'valuables': return Boolean(item.valuable) && !has('keys')
    case 'barter': return has('barter') && !item.valuable && !has('keys')
    case 'weapons': return has('gun')
    case 'mods': return has('mods') && !has('armorPlate')
    case 'ammo': return has('ammo')
    case 'plates': return has('armorPlate')
    case 'armor': return has('armor') && !has('rig') && !has('helmet')
    case 'rig': return has('rig')
    case 'helmet': return has('helmet')
    case 'headphones': return has('headphones')
    case 'backpacks': return has('backpack')
    case 'containers': return has('container')
  }
}

/**
 * The price a list shows (owner, 02.11.2026: «цены на предметы не соответствуют барахолке, возьми цены актуальные»): the
 * flea's lowest offer now, as «Барахолка» shows it (displayPrice, not what is left after the fee); an item the flea does
 * not sell, the best trader. No offer at all (the handbook base price only): no price.
 */
export function marketPrice(item: Item, mode: RaidMode): { price: number; kind: 'flea' | 'trader' } | undefined {
  const price = displayPrice(item, mode)
  return price && price.kind !== 'base' && price.price > 0 ? { price: price.price, kind: price.kind } : undefined
}

/** Roubles per slot: the market price ÷ width × height. */
export function pricePerSlot(item: Item, mode: RaidMode): { price: number; perSlot: number; kind: 'flea' | 'trader' } | undefined {
  const market = marketPrice(item, mode)
  const slots = (item.width ?? 1) * (item.height ?? 1)
  if (!market || slots <= 0) return undefined
  return { ...market, perSlot: Math.round(market.price / slots) }
}

/**
 * Weapons by their whole price, not per slot (owner, 02.11.2026: «написано цена за слот, за какой слот? … просто пиши цену
 * оружия и все а по ним уже тир лист»): a gun's own item is its bare receiver, a cell or two, so per slot meant nothing.
 */
export const BY_WHOLE_PRICE: ReadonlySet<PriceCategory> = new Set(['weapons'])

/** Collectible figurines stay in the lists even without a picture (owner, 02.11.2026: «предметы без картинок … убери кроме фигурок»). */
export function isFigurine(item: Pick<Item, 'name' | 'normalizedName'>) {
  return /figurine/i.test(item.normalizedName ?? '') || /фигурк|статуэтк|figurine/i.test(item.name)
}

/** An item's icon on our server (tarkov.dev's in development). */
const iconPicture = (id: string) => usesDataGateway() ? `https://raidos.app/v1/item-images/${id}-icon.webp` : `https://assets.tarkov.dev/${id}-icon.webp`
/** An item's inventory picture on our server (tarkov.dev's own name in development). */
const gridPicture = (id: string) => usesDataGateway() ? `https://raidos.app/v1/item-images/${id}-grid.webp` : `https://assets.tarkov.dev/${id}-grid-image.webp`

/**
 * A tile's pictures, best first. A weapon is shown whole — its default preset's inventory picture — not its bare receiver
 * (owner, 02.11.2026: «показывай всегда полностью оружие, а не его кусок»; the stash does the same, HideoutStashPage.tsx).
 * A helmet with its visor on when the game has that preset (owner: «шлема S тира должны быть на картинке с забралом»);
 * `presetIconUrl`: the address the catalog gives that preset's icon.
 */
export function tilePictures(item: Pick<Item, 'id' | 'iconUrl' | 'presetImageUrl' | 'types'>, gear?: GearStats, presetIconUrl?: string): string[] {
  // The preset's icon: the helmet with its visor, without the English name the grid picture has drawn on it. Our server keeps
  // it under the preset's id. At tarkov.dev a made-up preset id («707265736574…») can be another item's file and the picture
  // has its own name, so there only the catalog's address will do (owner, 04.11.2026: «почему в списке тир листа шлемов,
  // картинка бронежилета?»: «Алтын» showed a vest, FAST MT a gun).
  if (gear?.kind === 'helmet' && gear.presetId) return pictures([usesDataGateway() ? iconPicture(gear.presetId) : presetIconUrl, item.iconUrl])
  const preset = item.types?.includes('gun') && item.presetImageUrl ? /([a-z0-9]{16,48})-(?:grid|512|icon|base)/.exec(item.presetImageUrl)?.[1] : undefined
  return pictures(preset ? [gridPicture(preset), item.presetImageUrl, item.iconUrl] : [item.iconUrl])
}

/** Real pictures only: tarkov.dev's «unknown item» placeholder (new event items: «Кровь», «Прекурсор») counts as none. */
const pictures = (urls: Array<string | undefined>) => [...new Set(urls.filter((url): url is string => Boolean(url) && !/unknown-item/i.test(url!)))]

/** The tier of each value by how many of the category are worth more: equal values share a tier. */
export function shareTiers(values: readonly number[]): Tier[] {
  const sorted = [...values].sort((a, b) => b - a)
  return values.map((value) => {
    const above = sorted.findIndex((other) => other <= value)
    const share = sorted.length ? above / sorted.length : 0
    const index = SHARE_STEPS.findIndex((step) => share < step)
    return TIERS[index === -1 ? 4 : index]!
  })
}

/** A price list of one category in one mode: per slot, weapons by the whole price (BY_WHOLE_PRICE). */
export function slotTierRows(items: readonly Item[], mode: RaidMode, category: PriceCategory): TierRow[] {
  const whole = BY_WHOLE_PRICE.has(category)
  const priced = items.filter((item) => inPriceCategory(item, category)).flatMap((item) => {
    const value = pricePerSlot(item, mode)
    return value ? [{ item, score: whole ? value.price : value.perSlot, price: value.price, priceKind: value.kind }] : []
  })
  const tiers = shareTiers(priced.map((row) => row.score))
  return priced.map((row, index) => ({ ...row, tier: tiers[index]! })).sort((a, b) => b.score - a.score)
}

/** The list an item is ranked in when one item is asked about: the most particular category it belongs to first. */
const CATEGORY_ORDER: readonly PriceCategory[] = ['keys', 'injectors', 'meds', 'food', 'valuables', 'barter', 'weapons', 'ammo', 'plates', 'armor', 'rig', 'helmet', 'headphones', 'backpacks', 'containers', 'mods']

export function itemPriceCategory(item: Item): PriceCategory | undefined {
  return CATEGORY_ORDER.find((category) => inPriceCategory(item, category))
}

/**
 * The gear kind each list of «Тир-листы» ranks by its stats (src/data/gearStats.ts): armor, rigs, plates and helmets by
 * protection level, backpacks by their cells (LEVEL_GROUPS), headsets by their stats (they also have a price list).
 */
export const GEAR_GROUPS: Partial<Record<PriceCategory, GearGroup>> = { armor: 'armor', rig: 'rig', plates: 'plate', helmet: 'helmet', headphones: 'headphones', backpacks: 'backpack' }

/** What a list needs beyond the catalog: the items file's gear and food stats, the ammo table's rounds. */
export interface TierExtras {
  gear?: ReadonlyMap<string, GearStats>
  food?: ReadonlyMap<string, FoodStats>
  rounds?: readonly AmmoStats[]
}

/** The items «Тир-листы» show: a figurine always, anything else with a picture (TierListPanel.tsx). */
export const shownInTierLists = (item: Item) => isFigurine(item) || tilePictures(item).length > 0

/**
 * One item's tier as «Тир-листы» show it on opening, in this mode (owner, 08.11.2026: «при нажатии «Информация о предмете» в
 * появляющемся окне пиши букву тир-листа предмета… все с соответствием с тир-листом»). The list the item stands in ranks it
 * the way that list does (report 260, 30.11.2026: a plate was A in «Бронеплиты» and C in the card): gear by its stats, food
 * by the price of its energy, rounds by penetration, the rest by the price per slot. `items` with the prices the list uses
 * (livePrices.ts withLivePrices). Undefined while a list's stats have not come, and for an item no list ranks.
 */
export function itemTier(items: readonly Item[], mode: RaidMode, itemId: string, extras: TierExtras = {}): Tier | undefined {
  const item = items.find((entry) => entry.id === itemId)
  const category = item ? itemPriceCategory(item) : undefined
  if (!category) return undefined
  const rows = tierRowsOf(items.filter(shownInTierLists), mode, category, extras)
  return rows?.find((row) => row.item.id === itemId)?.tier
}

/** A list's rows as it shows them on opening (stats, energy), or undefined while what it needs has not come. */
export function tierRowsOf(items: readonly Item[], mode: RaidMode, category: PriceCategory, extras: TierExtras = {}): TierRow[] | undefined {
  if (category === 'ammo') return extras.rounds ? ammoTierRows(extras.rounds) : undefined
  if (category === 'food') return extras.food ? foodTierRows(items, mode, 'energy', extras.food) : undefined
  const group = GEAR_GROUPS[category]
  if (group) return gearTierRows(items, mode, group, extras.gear ?? new Map())
  return slotTierRows(items, mode, category)
}

/** Penetration, the lower bound of S, A, B and C: the armor class a round still pierces (ballistics.ts effectiveArmorClass). */
/**
 * «Цена за энергию», «Цена за воду» (owner, 05.11.2026: «что больше всего даёт энергии и что меньше всего стоит… в минус они не должны
 * давать»): roubles per point, the cheapest on top, S the best buy. Only what gives this and takes nothing: a tin that gives 50 energy
 * and takes 5 water is left out; what gives both stays in both lists.
 */
export function foodTierRows(items: readonly Item[], mode: RaidMode, basis: keyof FoodStats, stats: ReadonlyMap<string, FoodStats>): TierRow[] {
  const priced = items.filter((item) => inPriceCategory(item, 'food')).flatMap((item) => {
    const food = stats.get(item.id)
    const market = marketPrice(item, mode)
    if (!food || !market || food.energy < 0 || food.hydration < 0 || food[basis] <= 0) return []
    return [{ item, food, score: market.price / food[basis], price: market.price, priceKind: market.kind }]
  })
  // shareTiers ranks the higher value first: here the lower price is.
  const tiers = shareTiers(priced.map((row) => -row.score))
  return priced.map((row, index) => ({ ...row, tier: tiers[index]! })).sort((a, b) => a.score - b.score)
}

/** The energy and water of each food and drink in the mode's items file. */
export function foodStatsIndex(itemsRoot: unknown): Map<string, FoodStats> {
  const index = new Map<string, FoodStats>()
  const items = (itemsRoot as { items?: Record<string, { id?: unknown; properties?: { energy?: unknown; hydration?: unknown } }> } | null)?.items ?? {}
  for (const entry of Object.values(items)) {
    const { energy, hydration } = entry?.properties ?? {}
    if (typeof entry?.id === 'string' && typeof energy === 'number' && typeof hydration === 'number') index.set(entry.id, { energy, hydration })
  }
  return index
}

export const AMMO_STEPS: readonly number[] = [60, 50, 40, 30]

/** Grenades, flares and rockets of every kind (owner, 02.11.2026: «убери из листа гранаты всех видов»). */
const NOT_ROUNDS = /^Caliber(40x46|40mmRU|30x29|26x75)$/
const NOT_ROUND_NAME = /гранат|grenade|сигнальн|осветительн|flare|ракет|rocket/i

/**
 * Ammo by penetration, as the «Баллистика» table rates it (owner, 02.11.2026: «тир лист патронов, сделай на основе таблицы
 * патронов. в s листе должны быть лучшие патроны по пробитию … в тир листе патронов убери цену»): S pierces class 6
 * (60 and more), A class 5, B class 4, C class 3, D the rest; in a tier more penetration first, then more damage.
 */
export function ammoTierRows(rounds: readonly AmmoStats[]): TierRow[] {
  return rounds
    .filter((round) => !NOT_ROUNDS.test(round.caliber) && !NOT_ROUND_NAME.test(`${round.name} ${round.shortName}`))
    .map((round) => ({
      item: { id: round.id, name: round.name, shortName: round.shortName, category: 'Боеприпас' as const, description: '', prices: [], types: ['ammo'], ...(round.iconUrl ? { iconUrl: round.iconUrl } : {}) },
      tier: tierOf(round.penetration, AMMO_STEPS),
      score: round.penetration,
      ammo: round,
    }))
    .sort((a, b) => b.score - a.score || b.ammo.damage * (b.ammo.projectileCount ?? 1) - a.ammo.damage * (a.ammo.projectileCount ?? 1))
}

/** Durability that lasts: points ÷ how fast the material wears (tarkov.dev `destructibility`, aramid 0.1875 … ceramic 0.6). */
function effectiveDurability(gear: GearStats) {
  return (gear.durability ?? 0) / (gear.destructibility || 0.5)
}

/** Movement speed + ergonomics + turn penalties, in percent (positive). */
export function mobilityPenalty(gear: GearStats) {
  return Math.round((Math.abs(gear.speedPenalty ?? 0) + Math.abs(gear.ergoPenalty ?? 0) + Math.abs(gear.turnPenalty ?? 0)) * 1000) / 10
}

const DEAFENING_PENALTY: Record<NonNullable<GearStats['deafening']>, number> = { None: 0, Low: 4, Medium: 8, High: 12 }

/**
 * Points 0–100, as the community weighs armor (class first, then durability that lasts, coverage, then how much it
 * slows you down): class up to 45, effective durability up to 15, hit zones up to 10, mobility up to 25, weight up to 5.
 * Helmets: their durability and zones are smaller (caps 400 and 6), and muffled sound (−4 … −12) and a helmet that
 * does not take a headset (−5) count against it.
 */
export function armorScore(gear: GearStats, weight = 0): number {
  const helmet = gear.kind === 'helmet'
  const durabilityCap = helmet ? 400 : 2000
  const zonesCap = helmet ? 6 : 15
  const protection = ((gear.armorClass ?? 1) - 1) / 5 * 45 + Math.min(effectiveDurability(gear), durabilityCap) / durabilityCap * 15
  const coverage = Math.min(gear.zones ?? 0, zonesCap) / zonesCap * 10
  const mobility = Math.max(0, 25 - mobilityPenalty(gear) * 1.2)
  const lightness = Math.max(0, 5 - weight / (helmet ? 0.4 : 2))
  let score = protection + coverage + mobility + lightness
  if (helmet) score -= (gear.deafening ? DEAFENING_PENALTY[gear.deafening] : 0) + (gear.blocksHeadset ? 5 : 0)
  return Math.round(score)
}

/**
 * Headsets: hearing distance first (`distanceModifier` 1.135 → +13.5 points), then clarity — every 0.01 of
 * distortion below 0.18 adds half a point (ComTac VI: 13.5 + 5 = 18.5; GSSh-01: 0 + 1.5). A headset with no
 * compressor gain hardly amplifies (Peltor TEP-300) and scores no distance.
 */
export function headsetScore(gear: GearStats): number {
  const range = gear.compressorGain === 0 ? 0 : Math.max(0, ((gear.distanceModifier ?? 1) - 1) * 100)
  const clarity = Math.max(0, (0.18 - (gear.distortion ?? 0.18)) * 50)
  return Math.round((range + clarity) * 10) / 10
}

export type GearGroup = 'armor' | 'rig' | 'plate' | 'helmet' | 'headphones' | 'backpack'

const buyPrice = (item: Item, mode: RaidMode) => displayPrice(item, mode)?.price

/**
 * The lists by protection level (owner, 02.11.2026): body armor by the class of its plates («тир лист бронежилетов - убери
 * цены и делай лист по уровню бронеплит s лист это 6 уровень»), armored rigs the same («разгрузки, так же»), armor plates
 * by their own class: S class 6, A 5, B 4, C 3, D the rest. Helmets with their visor («тир S шлема 5-6 уровень, тир A
 * шлема 4 уровень»): S 5–6, A 4, B 3, C 2, D 1. In a level, the points (armorScore) decide. Backpacks by their cells
 * («Тир лист рюкзаков составь по количеству ячеек … а цены убери»): S 40 and more, A 35, B 30, C 20, D fewer.
 */
export const LEVEL_GROUPS: ReadonlySet<GearGroup> = new Set(['armor', 'rig', 'plate', 'helmet', 'backpack'])
export const PLATE_CLASS_STEPS: readonly number[] = [6, 5, 4, 3]
export const HELMET_LEVEL_STEPS: readonly number[] = [5, 4, 3, 2]
export const BACKPACK_STEPS: readonly number[] = [40, 35, 30, 20]

/** The level a protection list ranks by: a helmet with its visor (the higher of the two), the rest by their class. */
export function protectionLevel(gear: GearStats) {
  return gear.kind === 'helmet' ? Math.max(gear.armorClass ?? 0, gear.faceClass ?? 0) : gear.armorClass ?? 0
}

/** A helmet's visor down on the face or raised (owner, 20.11.2026: «опустить, поднять забрало правой кнопкой… в тир-листе»). */
export type VisorPosition = 'down' | 'up'

/** A helmet as worn, its visor down or raised: what the tile and its card show. */
export interface HelmetWorn {
  /** The level it guards the head at: with the visor down the higher of the helmet's and the face's class. */
  level: number
  /** The face's class, 0 when nothing guards it. */
  faceClass: number
  zones: number
  ricochet?: number
  /** The visor's ricochet, while it is down. */
  visorRicochet?: number
  speedPenalty: number
  turnPenalty: number
  ergoPenalty: number
  weight: number
}

/**
 * A helmet with its visor down or raised, the way the game counts it (Assembly-CSharp of client 0.16.9): a raised visor takes no
 * shot (CompositeArmorComponent.ShotMatches is false while its TogglableComponent is off), so the face class, its zones and its
 * ricochet leave; its penalties stay, the game adds up every armor put on whatever its position (Player.RecalculateEquipmentParams),
 * and so does its weight. A helmet that guards the face itself (Tagilla's masks) has nothing to raise.
 */
export function helmetWorn(gear: GearStats, helmetWeight: number | undefined, position: VisorPosition): HelmetWorn {
  const visor = gear.visor
  const down = position === 'down' || !visor
  const faceClass = down ? gear.faceClass ?? 0 : 0
  return {
    level: Math.max(gear.armorClass ?? 0, faceClass),
    faceClass,
    zones: (gear.zones ?? 0) + (down ? visor?.zones ?? 0 : 0),
    ricochet: gear.ricochet,
    visorRicochet: down ? visor?.ricochet : undefined,
    speedPenalty: (gear.speedPenalty ?? 0) + (visor?.speedPenalty ?? 0),
    turnPenalty: (gear.turnPenalty ?? 0) + (visor?.turnPenalty ?? 0),
    ergoPenalty: (gear.ergoPenalty ?? 0) + (visor?.ergoPenalty ?? 0),
    weight: Math.round(((helmetWeight ?? 0) + (visor?.weight ?? 0)) * 1000) / 1000,
  }
}

/** The ricochet chance as the game's inventory names it (ArmorHolderComponent: RicochetParams.y above 0.3 high, above 0.15 medium). */
export function ricochetLevel(value: number): 'high' | 'medium' | 'low' {
  return value > 0.3 ? 'high' : value > 0.15 ? 'medium' : 'low'
}

/** What a level list ranks by: a backpack's cells, else the protection level. */
export function gearLevel(gear: GearStats) {
  return gear.kind === 'backpack' ? gear.capacity ?? 0 : protectionLevel(gear)
}

const LEVEL_STEPS: Partial<Record<GearGroup, readonly number[]>> = { helmet: HELMET_LEVEL_STEPS, backpack: BACKPACK_STEPS }

export function gearTierRows(items: readonly Item[], mode: RaidMode, group: GearGroup, stats: ReadonlyMap<string, GearStats>): TierRow[] {
  const byLevel = LEVEL_GROUPS.has(group)
  return items.flatMap((item) => {
    // The items file's stats when the panel read it (the catalog lacked them or had them without the visors), else the catalog's.
    const gear = stats.get(item.id) ?? item.gear
    if (gear?.kind !== group) return []
    const score = group === 'headphones' ? headsetScore(gear) : group === 'backpack' ? -mobilityPenalty(gear) - (item.weight ?? 0) : armorScore(gear, item.weight)
    const tier = byLevel ? tierOf(gearLevel(gear), LEVEL_STEPS[group] ?? PLATE_CLASS_STEPS) : tierOf(score, HEADSET_STEPS)
    return [{ item, tier, score, price: buyPrice(item, mode), gear }]
  }).sort((a, b) => (byLevel ? gearLevel(b.gear) - gearLevel(a.gear) || (b.gear.faceClass ?? 0) - (a.gear.faceClass ?? 0) : 0)
    || b.score - a.score || (a.price ?? Infinity) - (b.price ?? Infinity))
}

/** Helmets a headset cannot be worn with (its own conflicts, and helmets that take no headset at all). */
export function helmetsBlocking(headset: GearStats, helmets: readonly TierRow[]): number {
  const conflicts = new Set(headset.conflictingIds ?? [])
  return helmets.filter((row) => conflicts.has(row.item.id) || row.gear?.blocksHeadset).length
}
/** The calibers of a list for its «Калибр» filter: the most common first, then by name; none for an item without one. */
export function caliberOptions(calibers: readonly string[]) {
  const counts = new Map<string, number>()
  for (const caliber of calibers) if (caliber) counts.set(caliber, (counts.get(caliber) ?? 0) + 1)
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || caliberLabel(a[0]).localeCompare(caliberLabel(b[0]))).map(([caliber]) => caliber)
}
