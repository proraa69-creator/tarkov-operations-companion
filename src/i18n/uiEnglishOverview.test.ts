import { describe, expect, it } from 'vitest'
import { translateUiText } from './uiEnglish'
import { OVERVIEW_PHRASES } from './uiEnglishOverview'

describe('Overview English', () => {
  it('translates the Kappa card, its list and the reused Overview texts', () => {
    expect(translateUiText('Задания для Каппы')).toBe('Kappa-required tasks')
    expect(translateUiText('Выполнено 3 из 13')).toBe('Completed 3 of 13')
    expect(translateUiText('Репутация у Скупщика от +3,0')).toBe('Fence reputation +3.0 or higher')
    expect(translateUiText('4 ключевых задания')).toBe('4 key tasks')
    expect(translateUiText('Квесты')).toBe('Tasks')
    expect(translateUiText('Закрыть')).toBe('Close')
    expect(translateUiText('Требования рейда')).toBe('Raid requirements')
    expect(translateUiText('Взять и заложить')).toBe('Take and plant')
    // «Приоритет карт»: what the tiles count (report 230)
    expect(['Все', 'Задания', 'Устранения', 'Какие квесты считать'].map((text) => translateUiText(text))).toEqual(['All', 'Tasks', 'Eliminations', 'Which tasks to count'])
    // «Настроить блоки»: the lock right of the cross
    expect(['Закрепить блок', 'Открепить блок', 'Удалить блок'].map((text) => translateUiText(text))).toEqual(['Pin the block', 'Unpin the block', 'Remove block'])
  })

  it('has an English text for every phrase, without leftover Cyrillic', () => {
    for (const [ru, en] of OVERVIEW_PHRASES) {
      expect(translateUiText(ru)).toBe(en)
      expect(en).not.toMatch(/[А-Яа-яЁё]/)
    }
  })
})
