import { describe, expect, it } from 'vitest'
import { STORY_CHAPTER_SEEDS } from './storyChapterSeeds'

// A player's report (02.12.2026): «Сюжетная линия. Борей… сразу с 8 на 10 перескакивает и уже требует ultralink, цели убить».
describe('«Борей» in the wiki\'s order', () => {
  const stages = STORY_CHAPTER_SEEDS.find((chapter) => chapter.id === 'boreas')!.stages
  const at = (en: string) => stages.findIndex((stage) => stage.en === en)

  it('after the transport come Prapor\'s branches, then the BTR driver; the Ultralink modules and the icebreaker\'s targets only after the icebreaker', () => {
    const transport = at('Arrange a transport to the icebreaker')
    const icebreaker = at('Arrive at the icebreaker')
    expect(stages.slice(transport + 1, transport + 9).map((stage) => stage.en)).toEqual([
      'Hand over the AMG-10 fluid to Prapor', 'Hand over 3 found in raid Military power filters to Prapor', 'Hand over the AMG-10 fluid to Prapor',
      'Eliminate any 30 targets on Reserve', 'Launch a yellow signal flare at the Woods transit on Reserve', 'Hand over the AMG-10 fluid to Prapor',
      'Find an alternative transport to the icebreaker', 'Talk to the BTR driver',
    ])
    expect(stages.slice(0, icebreaker).some((stage) => /Ultralink|on the icebreaker|respirators/.test(stage.en))).toBe(false)
    expect(at('Hand over 3 found in raid Ultralink satellite modules to Mechanic')).toBeGreaterThan(icebreaker)
  })

  it('keeps the stage count from the transport to the BTR driver, so saved stage indices still mean the same stages', () => {
    expect(at('Talk to the BTR driver') - at('Arrange a transport to the icebreaker')).toBe(8)
    expect(at('Find an alternative transport to the icebreaker')).toBe(13)
  })
})
