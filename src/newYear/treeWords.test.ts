import { describe, expect, it } from 'vitest'
import { wordFor } from './treeWords'

/** The word over a clicked gift on the tree (owner, 26.11.2026: a click gives days at once). */
describe('new year: the word over a clicked gift', () => {
  it('days given, in Russian and English', () => {
    expect(wordFor('ledx', { status: 'granted', days: 1 }, 'ru')).toEqual({ text: '+1 день', good: true })
    expect(wordFor('bitcoin', { status: 'granted', days: 1 }, 'en')).toEqual({ text: '+1 day', good: true })
    // the ration under the tree gives two days (owner, 30.11.2026: «сухпайок под елкой 2 дня»)
    expect(wordFor('ration', { status: 'granted', days: 2 }, 'ru')).toEqual({ text: '+2 дня', good: true })
    expect(wordFor('ration', { status: 'granted', days: 2 }, 'en')).toEqual({ text: '+2 days', good: true })
  })

  it('not yet: the gift’s own day; taken, over, signed out, failed', () => {
    expect(wordFor('bitcoin', { status: 'not-yet', from: '2026-11-30T10:00:00.000Z' }, 'ru').text).toBe('Откроется 1 декабря')
    expect(wordFor('ration', { status: 'not-yet', from: '2026-11-30T10:00:00.000Z' }, 'en').text).toBe('Opens on 1 December')
    expect(wordFor('ration', { status: 'already' }, 'ru').text).toBe('Уже получено')
    expect(wordFor('ration', { status: 'over' }, 'ru').text).toBe('Подарки закончились')
    expect(wordFor('ledx', { status: 'signed-out' }, 'ru').text).toBe('Войдите в аккаунт')
    expect(wordFor('ledx', { status: 'failed' }, 'en')).toEqual({ text: 'Failed, try later', good: false })
  })
})
