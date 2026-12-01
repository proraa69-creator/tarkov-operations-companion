import { useState } from 'react'
import type { Item, MapMarker } from '../domain/types'
import { isDearItem, itemWorth } from '../data/itemWorth'
import { formatPrice } from '../shared/format'
import { uiText } from '../i18n/renderText'

/** The dear things of a «Драгоценности» point (jewelry, or worth a lot), dearest first as the adapter lists them. */
export function valuablesOfPoint(marker: Pick<MapMarker, 'lootIds'>, items: ReadonlyMap<string, Item>): string[] {
  return (marker.lootIds ?? []).filter((id) => {
    const item = items.get(id)
    return Boolean(item?.valuable || isDearItem(item))
  })
}

const FOLDED = 6

/**
 * What may lie at a «Драгоценности» point (owner, 01.12.2026: «при наведении или нажатии будет окно с списком остальных предметов
 * спавна в этом месте»): pictures, short names and prices, dearest first. `compact`: the hover card — six and «+N», no button.
 */
export function SpotLoot({ itemIds, items, compact = false }: { itemIds: readonly string[]; items: ReadonlyMap<string, Item>; compact?: boolean }) {
  const [all, setAll] = useState(false)
  const known = itemIds.filter((id) => items.has(id))
  if (!known.length) return null
  const shown = all ? known : known.slice(0, FOLDED)
  const more = known.length - shown.length
  return (
    <div className={`key-spot-keys spot-loot${compact ? ' is-compact' : ''}`}>
      <ul>
        {shown.map((id) => {
          const item = items.get(id)!
          const worth = itemWorth(item)
          return (
            <li key={id} title={uiText(item.name)}>
              {item.iconUrl ? <img src={item.iconUrl} alt="" loading="lazy" /> : <span className="key-spot-keys-blank" aria-hidden="true" />}
              <span>{uiText(item.shortName || item.name)}</span>
              {worth > 0 && <small className="spot-loot-price">{formatPrice(worth)}</small>}
            </li>
          )
        })}
      </ul>
      {more > 0 && (compact
        ? <small className="key-spot-keys-more">+{more}</small>
        : <button type="button" className="button small ghost key-spot-keys-all" onClick={() => setAll(true)}>{uiText('Показать все')} · {known.length}</button>)}
    </div>
  )
}
