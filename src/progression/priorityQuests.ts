import type { Quest } from '../domain/types'
import { COLLECTOR_KEY_TASKS } from '../components/collectorKeyTasks'

type QuestLink = Pick<Quest, 'id' | 'kappa' | 'kind' | 'storyChapterId' | 'previous' | 'requirements' | 'unlock' | 'normalizedName'>

const COLLECTOR_KEYS = new Set(COLLECTOR_KEY_TASKS.flatMap((task) => task.alternatives))

/**
 * The priority quests (report 299, owner 05.12.2026: «у приоритетных квестов, у которых идет линия по каппе например или которая
 * ведет по сюжетной линии»): the quests the Kappa container needs (Fence's key tasks and what carries the catalog's Kappa flag),
 * the story steps, and every quest of the line that leads to one of them: its earlier quests and, since 1.0, the quests of the
 * same trader branch at a lower level (a branch opens its next quest at the next level).
 */
export function priorityQuestIds(quests: ReadonlyArray<QuestLink>): Set<string> {
  const byId = new Map(quests.map((quest) => [quest.id, quest]))
  const byBranch = new Map<string, Array<{ id: string; level: number }>>()
  for (const quest of quests) {
    for (const line of quest.unlock?.lines ?? []) {
      const list = byBranch.get(line.id) ?? []
      list.push({ id: quest.id, level: line.level })
      byBranch.set(line.id, list)
    }
  }
  const priority = new Set<string>()
  const stack = quests
    .filter((quest) => quest.kappa || quest.kind === 'story' || quest.storyChapterId || (quest.normalizedName && COLLECTOR_KEYS.has(quest.normalizedName)))
    .map((quest) => quest.id)
  while (stack.length) {
    const id = stack.pop()!
    if (priority.has(id)) continue
    priority.add(id)
    const quest = byId.get(id)
    if (!quest) continue
    const earlier = [
      ...(quest.previous ?? []),
      ...(quest.requirements ?? []).filter((need) => need.allowedStatuses.includes('complete')).map((need) => need.taskId),
      ...(quest.unlock?.lines ?? []).flatMap((line) => (byBranch.get(line.id) ?? []).filter((other) => other.level < line.level).map((other) => other.id)),
    ]
    for (const before of earlier) if (!priority.has(before)) stack.push(before)
  }
  return priority
}
