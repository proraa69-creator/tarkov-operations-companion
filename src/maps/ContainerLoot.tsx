import { useEffect, useState } from 'react'
import type { Item } from '../domain/types'
import { uiText } from '../i18n/renderText'
import { containerKeyOf } from '../data/lootContainerKinds'

type LootTable = Record<string, Record<string, Array<[string, number]>>>
let table: LootTable | null = null
let loading: Promise<LootTable> | null = null

/** The offline game's statistics of what lies in each container (src/data/containerLoot.json), read when a container is first shown. */
function loadTable(): Promise<LootTable> {
  if (table) return Promise.resolve(table)
  loading ??= import('../data/containerLoot.json').then((module) => {
    table = (module.default as unknown as { maps: LootTable }).maps
    return table
  })
  return loading
}

function useLoot(mapId: string, containerId: string | undefined) {
  const [loaded, setLoaded] = useState<LootTable | null>(table)
  useEffect(() => {
    if (table || !containerId) return
    let live = true
    void loadTable().then((all) => { if (live) setLoaded(all) })
    return () => { live = false }
  }, [containerId])
  return containerId ? (loaded ?? table)?.[mapId]?.[containerId] : undefined
}

const FOLDED = 6
const percent = (permille: number) => `${permille >= 100 ? Math.round(permille / 10) : (permille / 10).toFixed(1).replace(/\.0$/, '')} %`

/**
 * A container's card (owner, 02.12.2026: «схрон штурмана, контейнеры, ящик с добычей… показывай предметы, которые там могут
 * спавниться, и покажи требования для открытия. Нужен ключ штурмана, указывай»): the key it needs, then what may lie in it, the
 * likeliest first, with the chance to find each. `compact`: the hover card — six and «+N», no button.
 */
export function ContainerLoot({ mapId, containerId, items, owned, compact = false }: {
  mapId: string
  containerId: string | undefined
  items: ReadonlyMap<string, Item>
  owned?: { has(id: string): boolean }
  compact?: boolean
}) {
  const list = useLoot(mapId, containerId)
  const [all, setAll] = useState(false)
  const keyId = containerKeyOf(containerId)
  const key = keyId ? items.get(keyId) : undefined
  const known = (list ?? []).filter(([id]) => items.has(id))
  const shown = all ? known : known.slice(0, FOLDED)
  const more = known.length - shown.length
  return (
    <div className="container-loot">
      {key && (
        <p className={`container-loot-key${owned?.has(key.id) ? ' is-owned' : ''}`}>
          {key.iconUrl && <img src={key.iconUrl} alt="" loading="lazy" />}
          <span>{uiText('Нужен ключ')}: {uiText(key.name || key.shortName)}{owned?.has(key.id) ? <> · {uiText('есть')}</> : null}</span>
        </p>
      )}
      {known.length > 0 && <>
        <p className="container-loot-head">{uiText('Может лежать')}</p>
        <div className={`key-spot-keys container-loot-items${compact ? ' is-compact' : ''}`}>
          <ul>
            {shown.map(([id, permille]) => {
              const item = items.get(id)!
              return (
                <li key={id} title={uiText(item.name)}>
                  {item.iconUrl ? <img src={item.iconUrl} alt="" loading="lazy" /> : <span className="key-spot-keys-blank" aria-hidden="true" />}
                  <span>{uiText(item.shortName || item.name)}</span>
                  <small className="container-loot-chance">{percent(permille)}</small>
                </li>
              )
            })}
          </ul>
          {more > 0 && (compact
            ? <small className="key-spot-keys-more">+{more}</small>
            : <button type="button" className="button small ghost key-spot-keys-all" onClick={() => setAll(true)}>{uiText('Показать все')} · {known.length}</button>)}
        </div>
      </>}
    </div>
  )
}
