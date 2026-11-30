import { useMemo } from 'react'
import { ammoFromCatalog, useAmmoStats } from '../arsenal/ammoSource'
import { useLivePrices, withLivePrices } from '../data/livePrices'
import type { Item, RaidMode } from '../domain/types'
import { useLocale } from '../i18n/LocaleProvider'
import { useCatalogExtras } from './catalogExtras'
import { GEAR_GROUPS, itemPriceCategory, itemTier, type Tier } from './tierLists'

/**
 * The tier letter of the item card (components/MapItemCard.tsx) from the very data «Тир-листы» rank with (report 260): this
 * minute's prices, the items file's gear and food stats when the catalog lacks them, the ammo table's rounds.
 */
export function useItemTier(items: readonly Item[], mode: RaidMode, itemId: string): Tier | undefined {
  const { locale } = useLocale()
  const item = useMemo(() => items.find((entry) => entry.id === itemId), [items, itemId])
  const category = item ? itemPriceCategory(item) : undefined
  const group = category ? GEAR_GROUPS[category] : undefined
  const catalogHasGear = useMemo(() => !group || items.some((entry) => entry.gear?.kind === group && (group !== 'helmet' || entry.gear.ricochet !== undefined)), [items, group])
  const { extras } = useCatalogExtras(mode, (Boolean(group) && !catalogHasGear) || category === 'food')
  const isAmmo = category === 'ammo'
  const ammo = useAmmoStats(mode, locale, isAmmo)
  const live = useLivePrices(mode, Boolean(item))
  const priced = useMemo(() => withLivePrices([...items], mode, live), [items, mode, live])
  const rounds = useMemo(() => isAmmo ? (ammo.data?.length ? ammo.data : ammoFromCatalog(priced, mode)) : undefined, [ammo.data, isAmmo, priced, mode])
  return useMemo(() => item ? itemTier(priced, mode, itemId, { gear: extras?.gear, food: extras?.food, rounds }) : undefined, [item, priced, mode, itemId, extras, rounds])
}
