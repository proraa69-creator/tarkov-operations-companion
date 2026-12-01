import type { StoryManual, StoryObjectiveReading, TaskProgressRecord } from '../domain/types'
import { STORY_QUEST_INDEX } from './storyQuestIndex'

/**
 * Stage layouts of the story chapters that changed after players had saved progress: an old stage index → the new one.
 * Stages are kept by their index (the seed's position, stage ids `story-<chapter>-<index>`), so a stage merged with another
 * moves every saved index after it.
 *
 * - «Борей» (owner, 02.12.2026): «Найти оборудование под вышкой» (old 2) and «Починить оборудование» (old 3) show on one
 *   pane in the game, so they are one stage (2) with two goals; the repair is that stage's `step-0`, every later stage is
 *   one up. Layout 1.
 *
 * `layout` counts the changes of one chapter: a saved chapter's hand marks carry the layout they were made in
 * (StoryManual chapter `layout`), so marks of an old layout coming back from the server are moved once, never twice.
 */
interface StageLayoutChange {
  layout: number
  stage: (old: number) => number
  /** A hand-mark goal key of the old stage in the new one (`main` of a stage merged into another becomes its step). */
  goal?: (old: number, key: string) => string
}

const LAYOUT_CHANGES: Record<string, StageLayoutChange> = {
  'boreas': {
    layout: 1,
    stage: (old) => (old >= 3 ? old - 1 : old),
    goal: (old, key) => (old === 3 && key === 'main' ? 'step-0' : key),
  },
}

/** The seed id of a chapter's quest id: `story-boreas` or the chapter's game quest id. */
export function storyChapterOfTask(taskId: string): string | undefined {
  if (taskId.startsWith('story-')) return taskId.slice('story-'.length)
  return STORY_QUEST_INDEX.find((row) => row.questId === taskId)?.id
}

function changeOf(taskId: string) {
  const chapter = storyChapterOfTask(taskId)
  return chapter ? LAYOUT_CHANGES[chapter] : undefined
}

/** The current stage layout of a chapter (by its quest id): 0 for a chapter that never changed. */
export function storyStageLayout(taskId: string): number {
  return changeOf(taskId)?.layout ?? 0
}

/** An index of a chapter's old stage layout in the current one; unchanged chapters keep it. */
export function remapStoryStageIndex(chapterId: string, index: number): number {
  const change = LAYOUT_CHANGES[chapterId]
  return change && Number.isInteger(index) && index >= 0 ? change.stage(index) : index
}

/** A record of a chapter saved in the old layout (its stage and the stages of its read objectives) in the current one. */
export function remapStoryRecord<T extends Pick<TaskProgressRecord, 'taskId' | 'currentStageIndex' | 'storyObjectives'>>(record: T): T {
  const change = changeOf(record.taskId)
  if (!change || (record.currentStageIndex == null && !record.storyObjectives?.some((objective) => objective.stageIndex != null))) return record
  const next = { ...record }
  if (record.currentStageIndex != null) next.currentStageIndex = change.stage(record.currentStageIndex)
  if (record.storyObjectives) {
    next.storyObjectives = record.storyObjectives.map((objective): StoryObjectiveReading => (objective.stageIndex == null ? objective : { ...objective, stageIndex: change.stage(objective.stageIndex) }))
  }
  return next
}

/** Every record of a layer of quest records, in the current layout. */
export function remapStoryRecords<T extends Pick<TaskProgressRecord, 'taskId' | 'currentStageIndex' | 'storyObjectives'>>(records: Record<string, T>): Record<string, T> {
  let changed = false
  const next: Record<string, T> = {}
  for (const [key, record] of Object.entries(records)) {
    next[key] = remapStoryRecord(record)
    if (next[key] !== record) changed = true
  }
  return changed ? next : records
}

type ManualChapter = StoryManual['chapters'][string]

/**
 * A chapter's hand marks in the current layout, stamped with it. A chapter saved in an older layout (no `layout`, or a lower
 * one) has its stage keys moved; marks of two stages merged into one are joined (the higher count of a goal wins).
 */
export function remapStoryManualChapter(taskId: string, chapter: ManualChapter): ManualChapter {
  const change = changeOf(taskId)
  if (!change || (chapter.layout ?? 0) >= change.layout) return chapter
  const marks: ManualChapter['marks'] = {}
  for (const [stageKey, goals] of Object.entries(chapter.marks ?? {})) {
    const old = Number(stageKey)
    if (!Number.isInteger(old) || old < 0) continue
    const stage = String(change.stage(old))
    const moved: Record<string, number> = { ...marks[stage] }
    for (const [goal, value] of Object.entries(goals ?? {})) {
      const key = change.goal ? change.goal(old, goal) : goal
      moved[key] = Math.max(moved[key] ?? 0, value)
    }
    marks[stage] = moved
  }
  return { ...chapter, marks, layout: change.layout }
}

/** A chapter's first hand marks, stamped with its current layout (so they are never taken for an old layout's). */
export function newStoryManualChapter(taskId: string): ManualChapter {
  const layout = storyStageLayout(taskId)
  return { marks: {}, ...(layout ? { layout } : {}) }
}

/** Every chapter of the hand marks in the current layout; the same object when nothing moved. */
export function remapStoryManual(manual: StoryManual): StoryManual {
  let changed = false
  const chapters: StoryManual['chapters'] = {}
  for (const [taskId, chapter] of Object.entries(manual.chapters ?? {})) {
    chapters[taskId] = remapStoryManualChapter(taskId, chapter)
    if (chapters[taskId] !== chapter) changed = true
  }
  return changed ? { ...manual, chapters } : manual
}

/**
 * A stage id kept on the server (src/sync/storyRecords.ts). Ids of a changed chapter are written as `<id>#<layout>`
 * (`story-boreas-2#1`): a plain `story-boreas-N` was written by a version before the change and is moved here.
 */
export function storyStageIdOut(stageId: string, taskId: string): string {
  const layout = storyStageLayout(taskId)
  return layout ? `${stageId}#${layout}` : stageId
}

/** A stage id read from the server, in the current layout (undefined: of a layout this version does not know). */
export function storyStageIdIn(stageId: string, taskId: string): string | undefined {
  const layout = storyStageLayout(taskId)
  const marked = /^(.*)#(\d+)$/.exec(stageId)
  if (marked) return Number(marked[2]) === layout ? marked[1] : undefined
  if (!layout) return stageId
  const plain = /^story-(.+)-(\d+)$/.exec(stageId)
  if (!plain) return stageId
  return `story-${plain[1]}-${remapStoryStageIndex(plain[1]!, Number(plain[2]))}`
}
