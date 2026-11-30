import { describe, expect, it } from 'vitest'
import { RU_TASK_TEXT, withRussianTaskText } from './questTextRu'

describe('owner 30.11.2026: no goal left in English in Russian', () => {
  it('fills what tarkov.dev left in English or left out, keeps its own Russian', () => {
    const dictionary = {
      '69e5593e3f425636f1d762d9': 'Repair the equipment in the automation room leading to the engine room on Icebreaker',
      '69ce1f84ebbdbf36a200627f': 'Передать найденный предмет (их слова)',
      other: 'Другое',
    }
    const filled = withRussianTaskText(dictionary)
    expect(filled['69e5593e3f425636f1d762d9']).toBe('Отремонтировать оборудование в помещении автоматики по пути в машинное отделение на локации Ледокол')
    expect(filled['69ce1f84ebbdbf36a200627f']).toBe('Передать найденный предмет (их слова)')
    expect(filled['69ce213a298a6529b30d7136']).toMatch(/^Найти в рейде и передать/)
    expect(filled.other).toBe('Другое')
  })

  it('every line is Russian, and a dictionary with nothing missing comes back as it is', () => {
    for (const text of Object.values(RU_TASK_TEXT)) expect(text).toMatch(/[а-яё]/i)
    const complete = { ...RU_TASK_TEXT }
    expect(withRussianTaskText(complete)).toBe(complete)
  })
})
