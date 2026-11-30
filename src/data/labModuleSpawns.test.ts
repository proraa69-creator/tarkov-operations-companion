import { describe, expect, it } from 'vitest'
import type { Item } from '../domain/types'
import { catalogForWire } from './catalogWire'
import { adaptLiveMapMarkers, chanceText } from './mapMarkerAdapter'
import SPAWNS from './labModuleSpawns.json'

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
    expect(point.description).toMatch(/^Передовой (блок усилителя GPS сигнала|преобразователь тока): .+ % за рейд · Передовой/)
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

describe('«Гидравлическая смазка АМГ-10» on Icebreaker (a player, 29.11.2026: «100% шанс появления в трех местах»)', () => {
  it('three «Спавн 100 %» points in the supply closet of the lower accommodation deck', () => {
    const AMG = '699f09de81a6c812900a77b7'
    const amg = new Map<string, Item>([[AMG, { id: AMG, name: 'Гидравлическая смазка АМГ-10', shortName: 'АМГ-10' } as Item]])
    const points = adaptLiveMapMarkers({ maps: { icebreaker: { normalizedName: 'icebreaker' } } }, {},
      { items: amg, quests: [], maps: [{ id: 'icebreaker', name: 'Ледокол' }], mapNameByApiId: new Map() } as unknown as Parameters<typeof adaptLiveMapMarkers>[2])
      .filter((marker) => marker.itemId === AMG)
    expect(points).toHaveLength(3)
    for (const point of points) {
      expect(point).toMatchObject({ layerId: 'loot.guaranteed', guaranteedSpawn: true, title: 'Гидравлическая смазка АМГ-10' })
      expect(point.height).toBeGreaterThanOrEqual(25.3)
      expect(point.height).toBeLessThanOrEqual(28.2)
    }
  })
})
