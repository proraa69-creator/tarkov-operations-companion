import type { Item } from '../domain/types'
import type { ReportItemPointIcon } from '../shared/reportFix'
import { isKeyItem } from './keyDoors'

/** Above this flea price an item counts as a valuable (the map's own rule for loot points, src/data/mapMarkerAdapter.ts lootLayer). */
const VALUABLE_PRICE = 100_000

/**
 * The map category an item's point goes under (owner, 01.12.2026: «Категорию предмета (ценности, медицина и т. д.)
 * приложение определяет само»), by the same rules the map sorts its loot points: a key; medicine; food and drink;
 * weapons and ammunition; documents and info items; jewelry and other valuables (or anything dear); technical loot else.
 */
export function itemPointIcon(item: Pick<Item, 'category' | 'types' | 'fleaPrice' | 'valuable'>): ReportItemPointIcon {
  const types = item.types ?? []
  if (isKeyItem(item)) return 'loot.key'
  if (item.category === 'Медицина' || types.some((type) => type.includes('med'))) return 'loot.medical'
  if (item.category === 'Еда' || types.some((type) => type === 'food' || type === 'drink' || type === 'provisions')) return 'loot.provision'
  if (item.category === 'Оружие' || item.category === 'Боеприпас' || types.some((type) => ['gun', 'weapon', 'ammo', 'preset'].includes(type))) return 'loot.weapon'
  if (types.includes('info')) return 'loot.documents'
  // Jewelry by the catalog's own categories (src/data/catalogSource.ts isValuableItem), else by its price.
  if (item.valuable || (item.fleaPrice ?? 0) > VALUABLE_PRICE) return 'loot.valuable'
  return 'loot.technical'
}
