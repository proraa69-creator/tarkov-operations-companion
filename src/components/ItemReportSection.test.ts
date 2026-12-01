import { describe, expect, it } from 'vitest'
import type { GameMap, Item } from '../domain/types'
import { itemPointIcon } from '../data/itemPointIcon'
import { reportFixKind } from '../shared/reportFix'
import { itemReportState } from './ItemReportSection'

const item = (extra: Partial<Item>): Item => ({ id: '5c0e530286f7747fa1419862', name: 'Предмет', shortName: 'П', category: 'Бартер', description: '', prices: [], ...extra })
const GAME_SHOT = '2026-11-10[11-05]_-181.42, 3.27, -77.07_0.02063, -0.84017, 0.03179, 0.54108_11.02 (0).png'

// Owner, 01.12.2026: «Категорию предмета (ценности, медицина и т. д.) приложение определяет само».
describe('the map category of an item point', () => {
  it('by the item: key, medicine, provisions, weapons, documents, a valuable by its price, technical loot else', () => {
    expect(itemPointIcon(item({ category: 'Ключ' }))).toBe('loot.key')
    expect(itemPointIcon(item({ category: 'Медицина' }))).toBe('loot.medical')
    expect(itemPointIcon(item({ types: ['meds', 'barter'] }))).toBe('loot.medical')
    expect(itemPointIcon(item({ category: 'Еда' }))).toBe('loot.provision')
    expect(itemPointIcon(item({ category: 'Оружие' }))).toBe('loot.weapon')
    expect(itemPointIcon(item({ types: ['info'] }))).toBe('loot.documents')
    expect(itemPointIcon(item({ fleaPrice: 400_000 }))).toBe('loot.valuable')
    // A golden chain is a valuable however cheap it is on the flea market.
    expect(itemPointIcon(item({ types: ['barter'], fleaPrice: 19_999, valuable: true }))).toBe('loot.valuable')
    expect(itemPointIcon(item({ fleaPrice: 20_000 }))).toBe('loot.technical')
  })
})

describe('«Информация о предмете в рейде»', () => {
  const data = { maps: [{ id: 'customs', name: 'Таможня' } as GameMap], markers: [], items: [item({ name: 'Аптечка «Салева»', category: 'Медицина' })] }

  it('with a game screenshot the report carries the item\'s point under its category; without one, only the item', () => {
    const draft = { itemId: '5c0e530286f7747fa1419862', mapId: 'customs' }
    const withShot = itemReportState(draft, [{ name: GAME_SHOT }], data, 'pve')
    expect(withShot.icon).toBe('loot.medical')
    expect(withShot.payload).toEqual({ icon: 'loot.medical', name: 'Аптечка «Салева»', itemId: '5c0e530286f7747fa1419862', mapId: 'customs', mode: 'pve', shot: GAME_SHOT })
    expect(reportFixKind({ suggest: withShot.payload })).toBe('map-point')
    const without = itemReportState(draft, [{ name: 'photo.png' }], data, 'pve')
    expect(without.item?.name).toBe('Аптечка «Салева»')
    expect(without.payload).toBeUndefined()
    expect(itemReportState({ mapId: 'customs' }, [{ name: GAME_SHOT }], data, 'pve').payload).toBeUndefined()
  })
})

describe('what «Добавить» makes of a report', () => {
  it('a place, a moved point, an item, a text; a note alone is handled by hand', () => {
    expect(reportFixKind({ quest: { issue: 'missing-point', mapId: 'customs', point: { x: 1, z: 2 } } })).toBe('quest-point')
    expect(reportFixKind({ quest: { issue: 'wrong-point', mapId: 'customs', markerId: 'm', point: { x: 1, z: 2 } } })).toBe('quest-move')
    expect(reportFixKind({ quest: { issue: 'wrong-point', mapId: 'customs', point: { x: 1, z: 2 } } })).toBe('quest-point')
    expect(reportFixKind({ quest: { issue: 'raid-items', itemId: 'i' } })).toBe('raid-item')
    expect(reportFixKind({ quest: { issue: 'wrong-text', text: 'Найти' } })).toBe('quest-text')
    expect(reportFixKind({ quest: { issue: 'wrong-text' } })).toBeUndefined()
    expect(reportFixKind({ quest: { issue: 'missing-point', mapId: 'customs' } })).toBeUndefined()
    expect(reportFixKind({})).toBeUndefined()
  })
})
