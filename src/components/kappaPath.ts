import type { Quest } from '../domain/types'
import { prerequisiteIds } from '../progression/questChronology'
import type { TaskAvailability } from '../progression/requirementEngine'

export type PathStepState = 'done' | 'active' | 'open'

/**
 * Every quest before `target`, the earliest first, and `target` last: the previous tasks of each, depth first, so a quest
 * always stands after all the quests it needs.
 */
export function questPath(target: Quest, quests: readonly Quest[]): Quest[] {
  const byId = new Map(quests.map((quest) => [quest.id, quest]))
  const seen = new Set<string>()
  const path: Quest[] = []
  const visit = (quest: Quest) => {
    if (seen.has(quest.id)) return
    seen.add(quest.id)
    for (const id of prerequisiteIds(quest)) {
      const before = byId.get(id)
      if (before) visit(before)
    }
    path.push(quest)
  }
  visit(target)
  return path
}

/** Done as the base has it (green), taken in the game (brass), or not yet. */
export function pathStepState(availability: TaskAvailability | undefined): PathStepState {
  return availability?.status === 'completed' ? 'done' : availability?.status === 'active' ? 'active' : 'open'
}

/** The step shown first: the current quest of the path, else the first one not done, else the last. */
export function firstStepOf(path: readonly Quest[], states: readonly PathStepState[]): number {
  const active = states.indexOf('active')
  if (active >= 0) return active
  const open = states.indexOf('open')
  return open >= 0 ? open : Math.max(0, path.length - 1)
}
