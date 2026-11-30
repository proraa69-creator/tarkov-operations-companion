import { describe, expect, it } from 'vitest'
import { adaptLiveMapMarkers } from './mapMarkerAdapter'

// The owner's audit of 30.11.2026: every objective with a place has its point, in the right place.
const maps = [{ id: 'streets-of-tarkov', name: 'Улицы Таркова' }, { id: 'shoreline', name: 'Берег' }, { id: 'the-labyrinth', name: 'Лабиринт' }]
const questMarkers = (task: Record<string, unknown>) => adaptLiveMapMarkers({}, { tasks: { [task.id as string]: task } },
  { items: new Map(), maps, mapNameByApiId: new Map(), quests: [{ id: task.id, name: 'Квест', trader: 'Торговец', level: 1, objectiveDetails: [] }] } as unknown as Parameters<typeof adaptLiveMapMarkers>[2])
  .filter((marker) => marker.questId === task.id)
const zone = (id: string, map: string, x: number, z: number, y = 10) => ({ id, map, position: { x, y, z }, top: y + 1, bottom: y - 1 })

describe('quest zones: one name at several places, stand-ins', () => {
  it('«Наводчик»: one zone name at two places 68 m apart is two points; a few metres apart stays one', () => {
    const markers = questMarkers({ id: '6396700fea19ac7ed845db32', objectives: [
      { id: 'cinema', type: 'visit', maps: ['streets-of-tarkov'], zones: [zone('quest_zone_keeper8_2', 'streets-of-tarkov', 36.98, 88.17, 11.08), zone('quest_zone_keeper8_2', 'streets-of-tarkov', 37.87, 155.78, 12.66)] },
      { id: 'concordia', type: 'visit', maps: ['streets-of-tarkov'], zones: [zone('quest_zone_keeper8_1', 'streets-of-tarkov', 219.39, 397.48), zone('quest_zone_keeper8_1', 'streets-of-tarkov', 224.98, 396.67), zone('quest_zone_keeper8_1', 'streets-of-tarkov', 214.79, 398.14)] },
    ] })
    const cinema = markers.filter((marker) => marker.objectiveId === 'cinema')
    expect(cinema.map((marker) => marker.id).sort()).toEqual([
      'streets-of-tarkov-quest-zone-6396700fea19ac7ed845db32-quest_zone_keeper8_2',
      'streets-of-tarkov-quest-zone-6396700fea19ac7ed845db32-quest_zone_keeper8_2-2',
    ])
    expect(markers.filter((marker) => marker.objectiveId === 'concordia')).toHaveLength(1)
  })

  it('«Разведка боем»: the stand-in zone at 0, 0, 0 of Labyrinth goes; the resort\'s bunker door on Shoreline is the point', () => {
    const markers = questMarkers({ id: '67a0970744893b9f3f0d9b68', objectives: [
      { id: '67dbe0f532ff08bfa13237a8', type: 'visit', maps: ['the-labyrinth'], zones: [{ id: 'stub', map: 'the-labyrinth', position: { x: 0, y: 0, z: 0 }, top: 15, bottom: -15 }] },
    ] })
    expect(markers.map((marker) => marker.mapId)).toEqual(['shoreline'])
    expect(markers[0].position).toEqual([-82.93, -195.13])
  })
})
