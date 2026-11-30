import type { MapMarker, ModeProgress, Quest, QuestObjective } from '../domain/types'
import { canonicalMapId } from '../data/mapIds'
import { objectiveDone } from '../raidprep/objectives'

/** A flare objective's area on the map: the flare counts only when fired inside it (report 267). */
export interface SignalZone {
  key: string
  questId: string
  questName: string
  objectiveId: string
  text: string
  positions: Array<[number, number]>
}

/** A flare to fire in a place: «Подать сигнал… ракетницей», «Use a … flare». */
export const isSignalObjective = (objective: Pick<QuestObjective, 'type' | 'description'>) =>
  objective.type === 'useItem' && /сигнал|ракетниц|flare/i.test(objective.description ?? '')

/**
 * The areas of the current quests' flare objectives on this map (report 267, player 30.11.2026: «выстрел сигнальным
 * патроном не засчитало здесь хотя судя по карте должно было»): the map showed the objective's point only, while the game
 * counts the flare inside its zone, a smaller one than the quest's kill area. The point's own outline (the quest
 * constructor may have moved it), else the feed's; done objectives leave.
 */
export function signalZones(quests: readonly Quest[], mapId: string, progress: Pick<ModeProgress, 'taskProgress' | 'objectiveProgress'>, points: readonly MapMarker[]): SignalZone[] {
  const map = canonicalMapId(mapId)
  const zones: SignalZone[] = []
  for (const quest of quests) {
    for (const objective of quest.objectiveDetails ?? []) {
      if (!objective.id || !isSignalObjective(objective) || objectiveDone(progress, quest.id, objective.id)) continue
      const own = points.filter((point) => point.questId === quest.id && point.objectiveId === objective.id && canonicalMapId(point.mapId) === map && (point.outline?.length ?? 0) >= 3)
      const shapes = own.length
        ? own.map((point) => point.outline!.map(([lat, lng]): [number, number] => [lat, lng]))
        : (objective.zones ?? []).filter((zone) => canonicalMapId(zone.mapId) === map && (zone.outline?.length ?? 0) >= 3).map((zone) => zone.outline!.map((point): [number, number] => [point.z, point.x]))
      shapes.forEach((positions, index) => zones.push({ key: `${quest.id}:${objective.id}:${index}`, questId: quest.id, questName: quest.name, objectiveId: objective.id!, text: objective.description, positions }))
    }
  }
  return zones
}
