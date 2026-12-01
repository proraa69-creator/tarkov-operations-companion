/**
 * «Добавить» on a player's correction (owner, 01.12.2026: «приходит заявка, там будет три кнопки: Добавить, Скорректировать,
 * Отменить… Если я нажимаю Добавить, то этот предмет сразу же попадает в требования рейда квеста. Если это точка квеста, то
 * она сразу же отображается на карте. Если это предмет, то точка предмета сразу же отображается на карте в своей категории»).
 *
 * Shared by the report window (src/components/QuestReportSection.tsx, ItemReportSection.tsx), the owner's table
 * (src/reports/ReportsTable.tsx) and the server (server/src/routes/bugReports.ts), so what the table offers to add is what
 * the server can add.
 */
import type { QuestPointIcon } from './questPointConstructor.js'

/**
 * What «Добавить» makes of a report:
 * - `map-point`: the point the report carries (`suggest`: «Добавить точку», or an item of «Информация о предмете в рейде»)
 *   goes on the map under its emblem;
 * - `quest-point`: a new point of the quest at the proposed place;
 * - `quest-move`: the quest's point the player marked as wrong now stands at the proposed place;
 * - `raid-item`: the item goes into the quest's «Требования рейда»;
 * - `quest-text`: the proposed text replaces the objective's (or the quest's) description.
 */
export type ReportFixKind = 'map-point' | 'quest-point' | 'quest-move' | 'raid-item' | 'quest-text'

export const REPORT_FIX_LABELS: Record<ReportFixKind, string> = {
  'map-point': 'Точка на карту',
  'quest-point': 'Новая точка квеста',
  'quest-move': 'Перенести точку квеста',
  'raid-item': 'В требования рейда',
  'quest-text': 'Новое описание',
}

/** The kinds of requirement a report may add (the server's QuestRequirementKind; src/data/questRequirementOverrides.ts). */
export const REPORT_ITEM_KINDS = ['bring', 'key', 'handover', 'find', 'plant', 'use'] as const
export type ReportItemKind = typeof REPORT_ITEM_KINDS[number]
export const REPORT_ITEM_COUNT_MAX = 99
/** The proposed text of «Неверное описание» (the server's QUEST_TEXT_MAX_LENGTH). */
export const REPORT_FIX_TEXT_MAX = 2000

/**
 * Emblems a point of «Информация о предмете в рейде» may carry: the item's own category on the map (owner: «Категорию
 * предмета… приложение определяет само»; src/data/itemPointIcon.ts).
 */
export const REPORT_ITEM_POINT_ICONS = [
  'loot.key', 'loot.valuable', 'loot.weapon', 'loot.medical', 'loot.provision', 'loot.technical', 'loot.documents',
] as const satisfies readonly QuestPointIcon[]
export type ReportItemPointIcon = typeof REPORT_ITEM_POINT_ICONS[number]
export const isReportItemPointIcon = (icon: unknown): icon is ReportItemPointIcon =>
  typeof icon === 'string' && (REPORT_ITEM_POINT_ICONS as readonly string[]).includes(icon)

/** Subscription days for a correction «Добавить» puts in: a bug report's 2 (the window promises them), an idea's 1. */
export const REPORT_FIX_REWARD_DAYS = { bug: 2, idea: 1 } as const

/** What «Добавить» made of a report: the kind and the id of the point, requirement or text it became. */
export interface ReportFixApplied {
  kind: ReportFixKind
  id: string
  at?: string
}

/** «Скорректировать»: what the owner changed before «Добавить»; anything absent stays as the player sent it. */
export interface ReportFixAdjust {
  point?: { x: number; z: number; floor?: string }
  itemId?: string
  count?: number
  text?: string
  icon?: QuestPointIcon
}

interface FixQuest {
  issue?: string
  mapId?: string
  markerId?: string
  point?: { x: number; z: number; floor?: string }
  itemId?: string
  text?: string
}

/** What «Добавить» would make of this report; undefined: nothing to add (it is handled by hand, as before). */
export function reportFixKind(report: { quest?: FixQuest; suggest?: object }): ReportFixKind | undefined {
  if (report.suggest) return 'map-point'
  const quest = report.quest
  if (!quest) return undefined
  if ((quest.issue === 'missing-point' || quest.issue === 'wrong-point') && quest.point && quest.mapId) {
    return quest.issue === 'wrong-point' && quest.markerId ? 'quest-move' : 'quest-point'
  }
  if (quest.issue === 'raid-items' && quest.itemId) return 'raid-item'
  if (quest.issue === 'wrong-text' && quest.text) return 'quest-text'
  return undefined
}

/** Every kind, for reading a stored one back. */
export const REPORT_FIX_KINDS_STORED: readonly ReportFixKind[] = ['map-point', 'quest-point', 'quest-move', 'raid-item', 'quest-text']
