import { describe, expect, it } from 'vitest'
import type { Item } from '../domain/types'
import { catalogForWire } from './catalogWire'
import { adaptLiveMapMarkers, chanceText } from './mapMarkerAdapter'
import SPAWNS from './labModuleSpawns.json'
import { withQuestItemSpots } from './questItemSpots'
import { GUARANTEED_SPAWNS } from './guaranteedSpawns'

const GPS = '6389c7f115805221fb410466'
const CONVERTER = '6389c85357baa773a825b356'
const items = new Map<string, Item>([
  [GPS, { id: GPS, name: 'Передовой блок усилителя GPS сигнала', shortName: 'GPS' } as Item],
  [CONVERTER, { id: CONVERTER, name: 'Передовой преобразователь тока', shortName: 'AdvCC' } as Item],
])
const markersOf = (mapId: string) => adaptLiveMapMarkers(
  { maps: { [mapId]: { normalizedName: mapId } } }, {},
  { items, quests: [], maps: [{ id: mapId, name: mapId }], mapNameByApiId: new Map() } as unknown as Parameters<typeof adaptLiveMapMarkers>[2],
).filter((marker) => marker.layerId === 'loot.module')

describe('«Модули на лабе» (owner, 30.11.2026)', () => {
  it('the two modules, only on Labs, from the offline game\'s database', () => {
    expect(new Set(SPAWNS.map((spot) => spot.itemId))).toEqual(new Set([GPS, CONVERTER]))
    expect(SPAWNS.length).toBeGreaterThan(100)
    for (const spot of SPAWNS) expect(spot.chance).toBeGreaterThan(0)
    expect(markersOf('customs')).toEqual([])
  })

  it('one point per spot, the likelier module\'s picture, both modules and their chances on the card', () => {
    const markers = markersOf('the-lab')
    const spots = new Set(SPAWNS.map((spot) => `${spot.x}:${spot.y}:${spot.z}`))
    expect(markers).toHaveLength(spots.size)
    const both = markers.filter((marker) => marker.moduleItems?.length === 2)
    expect(both.length).toBeGreaterThan(50)
    const point = both[0]
    expect(point.itemId).toBe(point.moduleItems![0].itemId)
    expect(point.moduleItems![0].chance).toBeGreaterThanOrEqual(point.moduleItems![1].chance)
    // the names only, no chances (owner, 30.11.2026)
    expect(point.description).toMatch(/^Передовой (блок усилителя GPS сигнала|преобразователь тока) · Передовой (блок усилителя GPS сигнала|преобразователь тока)$/)
    expect(point.description).not.toMatch(/%/)
    expect(point.possibleSpawn).toBe(true)
  })

  it('older apps get the points as technical loot, the newer layer beside them', () => {
    const [point] = markersOf('the-lab')
    const wire = catalogForWire({ markers: [point], quests: [] } as unknown as Parameters<typeof catalogForWire>[0])
    expect(wire.markers[0]).toMatchObject({ layerId: 'loot.technical', wireLayer: 'loot.module' })
  })

  it('says a chance the way the card does', () => {
    expect(chanceText(0.0116)).toBe('1,2 %')
    expect(chanceText(0.00336)).toBe('0,3 %')
    expect(chanceText(0.00007)).toBe('< 0,1 %')
  })
})

describe('«Гидравлическая смазка АМГ-10» (owner, 30.11.2026: no «100 %», a place where it spawns, shown in its quest)', () => {
  it('no «Спавн 100 %» point; «Замена масла» shows the supply closet', () => {
    const AMG = '699f09de81a6c812900a77b7'
    const OIL_CHANGE = '69ce1de03e15cd80bd06f6c9'
    const ICEBREAKER = '69af492a4819ea4ba10a69c5'
    const tasks = { tasks: { [OIL_CHANGE]: { id: OIL_CHANGE, objectives: [
      { id: 'find', type: 'findItem', count: 5, items: [AMG], maps: [ICEBREAKER], zones: [] },
      { id: 'give', type: 'giveItem', count: 5, items: [AMG], maps: [], zones: [] },
    ] } } }
    const placed = withQuestItemSpots(tasks) as { tasks: Record<string, { objectives: Array<{ id: string; possibleLocations?: Array<{ map: string; positions: Array<{ y: number }> }> }> }> }
    const [find, give] = placed.tasks[OIL_CHANGE].objectives
    expect(find.possibleLocations).toHaveLength(1)
    expect(find.possibleLocations![0].map).toBe(ICEBREAKER)
    expect(find.possibleLocations![0].positions).toHaveLength(3)
    for (const position of find.possibleLocations![0].positions) expect(position.y).toBeGreaterThanOrEqual(25.3)
    expect(give.possibleLocations).toBeUndefined()
    expect(GUARANTEED_SPAWNS.some((spawn) => spawn.itemId === AMG)).toBe(false)
  })
})
