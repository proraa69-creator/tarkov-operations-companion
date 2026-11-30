import { describe, expect, it } from 'vitest'
import { localDay, newsOnDay, type NewsEntry } from './newsState'

/**
 * A release installed before its day keeps its news until that day of the player's own calendar (owner, 30.11.2026: «как у
 * человека наступает 1 декабря, то есть по таймеру компьютера… автоматически у него появляется новость. Добавлены новогодние темы»).
 */
describe('news: a release\'s lines from its day on', () => {
  const list: NewsEntry[] = [
    { version: '0.6.0.358', date: '2026-12-01', from: '2026-12-01', items: [{ kind: 'added', ru: 'Новогодние темы', en: 'New Year themes' }] },
    { version: '0.6.0.357', date: '2026-11-30', items: [{ kind: 'changed', ru: 'Квесты', en: 'Quests' }] },
  ]
  it('the player\'s own day, not the UTC one', () => {
    expect(localDay(new Date(2026, 10, 30, 23, 59).getTime())).toBe('2026-11-30')
    expect(localDay(new Date(2026, 11, 1, 0, 0).getTime())).toBe('2026-12-01')
  })
  it('before the day: not there; from it: there', () => {
    expect(newsOnDay(list, '2026-11-30').map((entry) => entry.version)).toEqual(['0.6.0.357'])
    expect(newsOnDay(list, '2026-12-01').map((entry) => entry.version)).toEqual(['0.6.0.358', '0.6.0.357'])
    expect(newsOnDay(list, '2027-01-10')).toHaveLength(2)
  })
})
