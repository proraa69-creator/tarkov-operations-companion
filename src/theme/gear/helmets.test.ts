import { describe, expect, it } from 'vitest'
import { availableHelmets } from './helmets'

// Owner, 13.11.2026: «Килла НГ» — «добавим маску 1 декабря».
describe('the mask list', () => {
  const ids = (at: Date, preview = false) => availableHelmets(at.getTime(), preview).map((helmet) => helmet.id)
  it('offers «Килла НГ» from 1 December by the player’s own clock, not before (owner, 30.11.2026: «по таймеру компьютера»)', () => {
    expect(ids(new Date(2026, 10, 30, 23, 59))).not.toContain('killa-ng')
    expect(ids(new Date(2026, 11, 1, 0, 0))).toContain('killa-ng')
    expect(ids(new Date(2026, 10, 13, 12, 0))).toEqual(['original', 'killa', 'knight', 'pumpkin'])
    // the New Year test build: at once
    expect(ids(new Date(2026, 10, 13, 12, 0), true)).toContain('killa-ng')
  })
})
