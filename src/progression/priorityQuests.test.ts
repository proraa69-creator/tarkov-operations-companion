import { describe, expect, it } from 'vitest'
import { priorityQuestIds } from './priorityQuests'

describe('priorityQuestIds (report 299)', () => {
  it('a Kappa quest, a story step and every quest of the line before them; nothing else', () => {
    const ids = priorityQuestIds([
      { id: 'a', kappa: false },
      { id: 'b', kappa: false, previous: ['a'] },
      { id: 'c', kappa: false, requirements: [{ taskId: 'b', allowedStatuses: ['complete'] }] },
      { id: 'kappa', kappa: true, requirements: [{ taskId: 'c', allowedStatuses: ['complete'] }, { taskId: 'rival', allowedStatuses: ['failed'] }] },
      { id: 'rival', kappa: false },
      { id: 'side', kappa: false, previous: ['a'] },
      { id: 'before-story', kappa: false },
      { id: 'story', kappa: false, kind: 'story', previous: ['before-story'] },
      { id: 'chapter-step', kappa: false, storyChapterId: 'tour' },
    ])
    expect([...ids].sort()).toEqual(['a', 'b', 'before-story', 'c', 'chapter-step', 'kappa', 'story'])
  })
})
