// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { LocalProfile, StoryManual, TaskProgressRecord } from '../domain/types'
import { createLocalProfile, migrateProfile } from '../domain/progress'
import { STORY_CHAPTER_SEEDS } from './storyChapterSeeds'
import { STORY_QUEST_INDEX } from './storyQuestIndex'
import { storyProgressRecords, storyRecordsOf } from '../sync/storyRecords'
import { addMissingStoryChapters } from './storyChapters'
import {
  newStoryManualChapter, remapStoryManual, remapStoryManualChapter, remapStoryRecord, remapStoryStageIndex, storyChapterOfTask, storyStageIdIn, storyStageIdOut,
} from './storyStageRemap'

const AT = '2026-12-01T10:00:00.000Z'
const record = (taskId: string, stage: number, objectives: number[] = []): TaskProgressRecord => ({
  taskId, status: 'active', source: 'screen-scan', updatedAt: AT, currentStageIndex: stage,
  ...(objectives.length ? { storyObjectives: objectives.map((index, position) => ({ id: `o${position}`, text: 't', optional: false, completed: false, stageIndex: index })) } : {}),
})

// Owner, 02.12.2026: «Найти» (old 2) and «Починить оборудование под вышкой» (old 3) of «Борей» are one stage in the game.
describe('«Борей»: the stages saved in the old layout', () => {
  it('old 3 is the merged stage 2, every later one is one up, the first ones stay', () => {
    expect([0, 1, 2, 3, 4, 5, 29, 76].map((old) => remapStoryStageIndex('boreas', old))).toEqual([0, 1, 2, 2, 3, 4, 28, 75])
    // Another chapter keeps its indexes.
    expect(remapStoryStageIndex('the-ticket', 46)).toBe(46)
  })

  it('the stage the moved index lands on is the same stage of the game', () => {
    const boreas = STORY_CHAPTER_SEEDS.find((chapter) => chapter.id === 'boreas')!
    expect(boreas.stages[remapStoryStageIndex('boreas', 3)]).toMatchObject({ en: 'Locate the equipment under the cellular tower on Woods', needs: 'Toolset' })
    expect(boreas.stages[remapStoryStageIndex('boreas', 3)]!.steps).toMatchObject([{ ru: 'Починить оборудование под вышкой сотовой связи в Лесу' }])
    expect(boreas.stages[remapStoryStageIndex('boreas', 4)]).toMatchObject({ en: 'Report back to Mechanic' })
    expect(boreas.stages[remapStoryStageIndex('boreas', 30)]).toMatchObject({ en: 'Check if any crew members survived on the ship' })
  })

  it('a record by the chapter id or by the game quest id; its read objectives move too', () => {
    const questId = STORY_QUEST_INDEX.find((row) => row.id === 'boreas')!.questId
    expect(storyChapterOfTask('story-boreas')).toBe('boreas')
    expect(storyChapterOfTask(questId)).toBe('boreas')
    expect(remapStoryRecord(record('story-boreas', 3, [3, 2]))).toMatchObject({ currentStageIndex: 2, storyObjectives: [{ stageIndex: 2 }, { stageIndex: 2 }] })
    expect(remapStoryRecord(record(questId, 45))).toMatchObject({ currentStageIndex: 44 })
    const other = record('story-the-ticket', 20)
    expect(remapStoryRecord(other)).toBe(other)
  })

  it('hand marks: the repair ticked on old 3 is the step of stage 2, later stages one up, stamped with the layout', () => {
    const old: StoryManual = { chapters: { 'story-boreas': { marks: { 2: { main: 1 }, 3: { main: 1 }, 5: { main: 1, 'step-0': 1 } } }, 'story-batya': { marks: { 3: { main: 1 } } } }, choices: { 'boreas-transport': 'friends' } }
    const moved = remapStoryManual(old)
    expect(moved.chapters['story-boreas']).toEqual({ marks: { 2: { main: 1, 'step-0': 1 }, 4: { main: 1, 'step-0': 1 } }, layout: 1 })
    expect(moved.chapters['story-batya']).toBe(old.chapters['story-batya'])
    expect(moved.choices).toEqual(old.choices)
    // Moved once: marks already in the current layout stay as they are.
    expect(remapStoryManual(moved)).toBe(moved)
    expect(remapStoryManualChapter('story-boreas', moved.chapters['story-boreas']!)).toBe(moved.chapters['story-boreas'])
  })

  it('a new chapter of hand marks is born in the current layout', () => {
    expect(newStoryManualChapter('story-boreas')).toEqual({ marks: {}, layout: 1 })
    expect(newStoryManualChapter('story-batya')).toEqual({ marks: {} })
  })

  it('the server stage id: written with the layout, a plain old one moved, an unknown layout dropped', () => {
    expect(storyStageIdOut('story-boreas-2', 'story-boreas')).toBe('story-boreas-2#1')
    expect(storyStageIdOut('story-batya-4', 'story-batya')).toBe('story-batya-4')
    expect(storyStageIdIn('story-boreas-2#1', 'story-boreas')).toBe('story-boreas-2')
    expect(storyStageIdIn('story-boreas-3', 'story-boreas')).toBe('story-boreas-2')
    expect(storyStageIdIn('story-boreas-46', 'story-boreas')).toBe('story-boreas-45')
    expect(storyStageIdIn('story-boreas-2#9', 'story-boreas')).toBeUndefined()
    expect(storyStageIdIn('story-batya-4', 'story-batya')).toBe('story-batya-4')
  })

  it('story records through the server keep the stage both ways', () => {
    const quests = addMissingStoryChapters([], 'ru').filter((quest) => quest.kind === 'story')
    const progress = { taskProgress: { 'story-boreas': record('story-boreas', 5) } }
    const out = storyRecordsOf(progress, quests)
    expect(out).toEqual([{ chapterId: 'story-boreas', status: 'active', stageId: 'story-boreas-5#1', updatedAt: AT }])
    expect(storyProgressRecords(out, quests)).toEqual([{ taskId: 'story-boreas', status: 'active', updatedAt: AT, currentStageIndex: 5 }])
    // Written by a version before the merge: old stage 6 is stage 5 now.
    expect(storyProgressRecords([{ chapterId: 'story-boreas', status: 'active', stageId: 'story-boreas-6', updatedAt: AT }], quests))
      .toEqual([{ taskId: 'story-boreas', status: 'active', updatedAt: AT, currentStageIndex: 5 }])
  })
})

describe('profile migration v6 → v7: the saved story stages', () => {
  function v6(): LocalProfile {
    const profile = JSON.parse(JSON.stringify(createLocalProfile('Operator', 'p1'))) as LocalProfile
    ;(profile as unknown as { schemaVersion: number }).schemaVersion = 6
    const pvp = profile.modes.pvp
    pvp.taskProgress = { 'story-boreas': record('story-boreas', 6, [6]) }
    pvp.questInputs = { log: {}, server: {}, manual: {}, table: {}, story: { 'story-boreas': record('story-boreas', 6, [6]), 'story-batya': record('story-batya', 6) }, legacy: {} }
    pvp.storyManual = { chapters: { 'story-boreas': { marks: { 3: { main: 1 }, 6: { main: 1 } } } }, choices: {} }
    return profile
  }

  it('moves the current stage, the read objectives and the hand marks once', () => {
    const migrated = migrateProfile(v6())!
    expect(migrated.schemaVersion).toBe(7)
    const pvp = migrated.modes.pvp
    expect(pvp.questInputs?.story['story-boreas']).toMatchObject({ currentStageIndex: 5, storyObjectives: [{ stageIndex: 5 }] })
    expect(pvp.questInputs?.story['story-batya']).toMatchObject({ currentStageIndex: 6 })
    expect(pvp.taskProgress['story-boreas']).toMatchObject({ currentStageIndex: 5 })
    expect(pvp.storyManual?.chapters['story-boreas']).toEqual({ marks: { 2: { 'step-0': 1 }, 5: { main: 1 } }, layout: 1 })
    // Loaded again (a v7 profile): nothing moves a second time.
    const again = migrateProfile(JSON.parse(JSON.stringify(migrated)))!
    expect(again.modes.pvp.questInputs?.story['story-boreas']).toMatchObject({ currentStageIndex: 5 })
    expect(again.modes.pvp.storyManual?.chapters['story-boreas']).toEqual({ marks: { 2: { 'step-0': 1 }, 5: { main: 1 } }, layout: 1 })
  })
})
