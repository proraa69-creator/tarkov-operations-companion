import { describe, expect, it } from 'vitest'
import type { Quest } from '../domain/types'
import { firstStepOf, pathStepState, questPath } from './kappaPath'

const quest = (id: string, previous: string[] = []) => ({ id, name: id, trader: 'Лыжник', level: 1, objectives: [], rewards: [], description: '', previous } as unknown as Quest)

// Owner, 30.11.2026: «Реагент. Часть 4… должен быть список, какие квесты мне нужно сделать… хронология пути до данных квестов».
describe('the path to a key task for «Коллекционер»', () => {
  const quests = [
    quest('extortionist'),
    quest('chemical-1', ['extortionist']),
    quest('chemical-2', ['chemical-1']),
    quest('hunter', []),
    quest('chemical-3', ['chemical-2', 'hunter']),
    quest('chemical-4', ['chemical-3']),
    quest('unrelated', ['extortionist']),
  ]

  it('every quest before it, each after the quests it needs, the task itself last', () => {
    expect(questPath(quests[5]!, quests).map((entry) => entry.id)).toEqual(['extortionist', 'chemical-1', 'chemical-2', 'hunter', 'chemical-3', 'chemical-4'])
  })

  it('done green, current brass; the step shown first is the current one, else the first not done', () => {
    expect(pathStepState({ status: 'completed' } as never)).toBe('done')
    expect(pathStepState({ status: 'active' } as never)).toBe('active')
    expect(pathStepState(undefined)).toBe('open')
    const path = questPath(quests[5]!, quests)
    expect(firstStepOf(path, ['done', 'done', 'active', 'open', 'open', 'open'])).toBe(2)
    expect(firstStepOf(path, ['done', 'done', 'done', 'open', 'open', 'open'])).toBe(3)
    expect(firstStepOf(path, ['done', 'done', 'done', 'done', 'done', 'done'])).toBe(5)
  })
})
