/**
 * Quests the game takes without a line in its logs (report 300, owner 06.12.2026): Lightkeeper's, taken on the island, and the
 * BTR driver's. The
 * app shows them as current by itself once their conditions are met (progression/requirementEngine.ts AUTO_OPEN_TRADERS);
 * the quest says the game does not log it, «Взял» on one of its items in «Требования рейда» marks it taken, and the map asks
 * once, in the raid where it first shows up, to mark it by hand.
 */
import { AUTO_OPEN_TRADERS } from '../progression/requirementEngine'
import type { ModeProgress, Quest } from '../domain/types'

export const UNLOGGED_QUEST_NOTE = 'Игра не записывает этот квест в логи — отметьте его вручную: «В текущие», когда взяли, и «Выполнено», когда сдали.'

/** A quest of a trader whose quests the game does not log. */
export function isUnloggedQuest(quest: Pick<Quest, 'traderId'> | undefined) {
  return Boolean(quest?.traderId && AUTO_OPEN_TRADERS.has(quest.traderId))
}

/** Current only by its conditions: no record of it (no log, screen or mark) says the player took it. */
export function shownByConditionsOnly(quest: Pick<Quest, 'id' | 'traderId'>, progress: ModeProgress) {
  return isUnloggedQuest(quest) && !progress.taskProgress[quest.id]
}

const noticeKey = (profileId: string, mode: string) => `raidos-unlogged-quest-notice-v1:${profileId}:${mode}`

/** The quests the map already asked about, once each. */
export function readAskedQuests(profileId: string, mode: string): Set<string> {
  try {
    const value = JSON.parse(localStorage.getItem(noticeKey(profileId, mode)) ?? '[]') as unknown
    return new Set(Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [])
  } catch {
    return new Set()
  }
}

export function markQuestsAsked(profileId: string, mode: string, ids: string[]) {
  const asked = readAskedQuests(profileId, mode)
  for (const id of ids) asked.add(id)
  try { localStorage.setItem(noticeKey(profileId, mode), JSON.stringify([...asked])) } catch { /* storage full or off: asked again next raid */ }
}
