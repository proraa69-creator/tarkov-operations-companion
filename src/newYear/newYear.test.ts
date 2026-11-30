import { beforeEach, describe, expect, it } from 'vitest'
import { BULB_COLORS, bulbLevel, GARLAND_MODES, garlandState, isNewYearSeason, nextGarlandMode, setGarland, toggleGarland } from './newYear'

/** «Новогодняя версия» (owner, 26.11.2026): the garlands' modes and the remote; when it is on. */
describe('new year: the garland', () => {
  beforeEach(() => { localStorage.clear(); setGarland({ on: true, mode: 0 }) })

  it('every mode keeps every bulb between dark and full, at any moment', () => {
    for (let mode = 0; mode < GARLAND_MODES.length; mode += 1) {
      for (let index = 0; index < 60; index += 1) {
        for (let ms = 0; ms < 9000; ms += 137) {
          const level = bulbLevel(mode, index, ms)
          expect(level, `${GARLAND_MODES[mode].id} #${index} at ${ms}`).toBeGreaterThanOrEqual(0)
          expect(level).toBeLessThanOrEqual(1)
        }
      }
    }
  })

  it('«Ровный свет» never goes dim; «Бегущий огонь» is bright in one place and dim in another; colours light one at a time', () => {
    const steady = GARLAND_MODES.findIndex((mode) => mode.id === 'steady')
    for (let ms = 0; ms < 5000; ms += 50) expect(bulbLevel(steady, 7, ms)).toBeGreaterThan(0.79)
    const chase = GARLAND_MODES.findIndex((mode) => mode.id === 'chase')
    const levels = Array.from({ length: 10 }, (_, index) => bulbLevel(chase, index, 1000))
    expect(Math.max(...levels) - Math.min(...levels)).toBeGreaterThan(0.5)
    const colors = GARLAND_MODES.findIndex((mode) => mode.id === 'colors')
    const lit = Array.from({ length: 24 }, (_, index) => index).filter((index) => bulbLevel(colors, index, 1050) > 0.9)
    expect(lit.length).toBeGreaterThan(0)
    expect(new Set(lit.map((index) => index % BULB_COLORS.length)).size).toBe(1)
  })

  it('the remote: the upper button switches it on and off, the lower one steps the modes round, both kept on this device', () => {
    toggleGarland()
    expect(garlandState().on).toBe(false)
    nextGarlandMode()
    expect(garlandState()).toEqual({ on: true, mode: 1 })
    for (let step = 1; step < GARLAND_MODES.length; step += 1) nextGarlandMode()
    expect(garlandState().mode).toBe(0)
    expect(JSON.parse(localStorage.getItem('raidos-new-year-garland-v1')!)).toEqual({ on: true, mode: 0 })
  })

})

describe('new year: when (owner, 27.11.2026: «1 декабря мы добавляем просто елку, гирлянду… 15 декабря… самогона»)', () => {
  it('the tree and the garland from 1 December to 14 January by the player\'s calendar; the test build at once', () => {
    expect(isNewYearSeason(new Date(2026, 10, 30, 23, 59).getTime(), false)).toBe(false)
    expect(isNewYearSeason(new Date(2026, 11, 1, 0, 0).getTime(), false)).toBe(true)
    expect(isNewYearSeason(new Date(2027, 0, 14, 23, 59).getTime(), false)).toBe(true)
    expect(isNewYearSeason(new Date(2027, 0, 15, 0, 0).getTime(), false)).toBe(false)
    expect(isNewYearSeason(new Date(2026, 10, 28).getTime(), true)).toBe(true)
  })

})
