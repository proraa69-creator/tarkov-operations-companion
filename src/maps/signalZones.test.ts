import { describe, expect, it } from 'vitest'
import type { Quest } from '../domain/types'
import { isSignalObjective, signalZones } from './signalZones'

// Report 267: «выстрел сигнальным патроном не засчитало здесь хотя судя по карте должно было».
describe('where a flare counts', () => {
  const outline = [{ x: 145, z: -187 }, { x: 10.8, z: -153.6 }, { x: 33.6, z: -61.9 }, { x: 167.8, z: -95.3 }]
  const quest = {
    id: 'admin', name: 'Путь охотника. Администратор', trader: 'Егерь', level: 17, objectives: [], rewards: [], description: '',
    objectiveDetails: [
      { id: 'flare', type: 'useItem', description: 'Подать сигнал жёлтой ракетницей в зоне приемочного пункта на локации Резерв', zones: [{ id: 'z', mapId: 'reserve', position: { x: 89, z: -124 }, outline }] },
      { id: 'kill', type: 'shoot', description: 'Устранить любую цель на территории приемочного пункта', zones: [{ id: 'k', mapId: 'reserve', position: { x: 130, z: -139 }, outline }] },
    ],
  } as unknown as Quest
  const progress = { taskProgress: {}, objectiveProgress: {} }

  it('the flare objective\'s zone on its map, not the kill one, not when done', () => {
    expect(isSignalObjective({ type: 'useItem', description: 'Use a red flare' })).toBe(true)
    expect(isSignalObjective({ type: 'useItem', description: 'Использовать MS2000' })).toBe(false)
    const zones = signalZones([quest], 'reserve', progress, [])
    expect(zones.map((zone) => zone.objectiveId)).toEqual(['flare'])
    expect(zones[0]!.positions[0]).toEqual([-187, 145])
    expect(signalZones([quest], 'customs', progress, [])).toEqual([])
    expect(signalZones([quest], 'reserve', { taskProgress: {}, objectiveProgress: { flare: { current: 1, target: 1 } } } as never, [])).toEqual([])
  })
})
