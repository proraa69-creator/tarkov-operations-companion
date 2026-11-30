import { beforeEach, describe, expect, it } from 'vitest'
import { auroraAmount, dayAmount, isWinterSeason, isWinterTheme, nightAmount, setWinterSnowMode, snowSpell, toggleWinterSnow, winterScene, winterSnowMode, WINTER_THEMES } from './winter'
import { THEMES } from '../theme/theme'
import { dayNightPalette } from '../theme/dayNight'

describe('winter', () => {
  beforeEach(() => localStorage.clear())

  it('lists the two winter schemes left among the colour schemes («Иней» and «Новогодняя» taken out)', () => {
    expect(WINTER_THEMES).toEqual(['aurora', 'glacier'])
    for (const gone of ['frost', 'newyear']) {
      expect(THEMES.some((theme) => theme.id === gone)).toBe(false)
      expect(winterScene(gone, 12)).toBeNull()
    }
    for (const id of WINTER_THEMES) expect(THEMES.find((theme) => theme.id === id)?.winter).toBe(true)
    expect(isWinterTheme('tarkov')).toBe(false)
  })

  it('starts winter on the first of December by the player’s own clock and ends it with February (owner, 30.11.2026: «по таймеру компьютера»)', () => {
    expect(isWinterSeason(new Date(2026, 10, 30, 23, 59).getTime(), false)).toBe(false)
    expect(isWinterSeason(new Date(2026, 11, 1, 0, 0).getTime(), false)).toBe(true)
    expect(isWinterSeason(new Date(2027, 1, 28, 23, 59).getTime(), false)).toBe(true)
    expect(isWinterSeason(new Date(2027, 2, 1, 0, 0).getTime(), false)).toBe(false)
    expect(isWinterSeason(Date.parse('2026-07-01T12:00:00Z'), true)).toBe(true)
  })

  it('gives each winter scheme its own effects, and the big icicles of «Лёд» to all of them', () => {
    expect(winterScene('aurora', 12)).toMatchObject({ aurora: 1, snow: 'light', icicles: 'glacial' })
    expect(winterScene('glacier', 12)).toMatchObject({ icicles: 'glacial', drips: true, snow: 'light' })
    expect(winterScene('daynight', 12, true)).toMatchObject({ icicles: 'glacial' })
    expect(winterScene('tarkov', 12)).toBeNull()
  })

  it('shows the northern lights from 18:00 in the winter «Смена дня и ночи» (owner: «чтобы оно начиналось в 6 вечера»)', () => {
    expect(winterScene('daynight', 1, false)).toBeNull()
    const night = winterScene('daynight', 1, true)!
    expect(night.aurora).toBe(1)
    expect(night.nightSky).toBe(1)
    expect(winterScene('daynight', 17.9, true)!.aurora).toBe(0)
    expect(auroraAmount(18)).toBe(0)
    expect(auroraAmount(18.5)).toBeGreaterThan(0.5)
    for (const hour of [18.75, 19.5, 20.5, 21, 23.9, 3]) expect(auroraAmount(hour)).toBe(1)
    // they fade before the dawn and are gone by day
    expect(auroraAmount(6)).toBeGreaterThan(0)
    expect(auroraAmount(6)).toBeLessThan(1)
    expect(winterScene('daynight', 13, true)!.aurora).toBe(0)
  })

  it('lets the snow settle on the blocks where snow falls, never with «Без снега»', () => {
    expect(winterScene('aurora', 12)!.drifts).toBe(true)
    expect(winterScene('glacier', 12)!.drifts).toBe(true)
    expect(winterScene('glacier', 12, true, 'off')!.drifts).toBe(false)
    // «Смена дня и ночи» in its winter: day and night alike
    expect(winterScene('daynight', 1, true)).toMatchObject({ snow: 'steady', drifts: true })
    expect(winterScene('daynight', 13, true, 'off')!.drifts).toBe(false)
  })

  it('lets «Снег» snow in any scheme: off in the ordinary ones until switched on, a winter one switched off and on again', () => {
    expect(winterScene('tarkov', 12)).toBeNull()
    toggleWinterSnow('tarkov')
    // it falls, it does not lie, and no icicles (owner: «снег накапливается только на зимних темах. Как и сосульки»)
    expect(winterScene('tarkov', 12)).toMatchObject({ snow: 'steady', drifts: false, icicles: null, aurora: 0 })
    toggleWinterSnow('tarkov')
    expect(winterScene('tarkov', 12)).toBeNull()
    // a winter scheme: off, and back to how it snowed
    setWinterSnowMode('daynight', 'always')
    toggleWinterSnow('daynight')
    expect(winterScene('daynight', 13, true)!.snow).toBe('none')
    toggleWinterSnow('daynight')
    expect(winterScene('daynight', 13, true)!.snow).toBe('steady')
    // «Смена дня и ночи» out of winter: nothing by itself, only the snow once switched on
    localStorage.clear()
    expect(winterScene('daynight', 13, false)).toBeNull()
    setWinterSnowMode('daynight', 'always')
    expect(winterScene('daynight', 13, false)).toMatchObject({ snow: 'steady', icicles: null })
  })

  it('lets the day thaw the icicles, never the evening or the night', () => {
    expect(winterScene('daynight', 13, true)).toMatchObject({ thaw: true, drips: true })
    for (const hour of [18, 20, 23, 2, 6.5]) expect(winterScene('daynight', hour, true)!.thaw).toBe(false)
    // the drips from noon to four (owner: «днем, например, с 12 дня… капает»)
    for (const hour of [12, 13.5, 15.9]) expect(winterScene('daynight', hour, true)!.drips).toBe(true)
    for (const hour of [9, 11.9, 16, 20, 2]) expect(winterScene('daynight', hour, true)!.drips).toBe(false)
    expect(winterScene('aurora', 13)!.thaw).toBeFalsy()
  })

  it('snows while «Снег» is on, in any scheme, each its own (owner: «просто у нас будет включить снег и выключить снег»)', () => {
    expect(winterSnowMode('daynight', true)).toBe('always')
    expect(winterSnowMode('daynight', false)).toBe('off')
    expect(winterSnowMode('glacier')).toBe('always')
    expect(winterSnowMode('tarkov')).toBe('off')
    // day and night alike
    expect(winterScene('daynight', 13, true)!.snow).toBe('steady')
    expect(winterScene('daynight', 1, true)!.snow).toBe('steady')
    expect(winterScene('daynight', 13, true, 'off')!.snow).toBe('none')
    expect(winterScene('glacier', 22, true)!.snow).toBe('light')
    // a «Снег днём» kept from before is on
    localStorage.setItem('raidos-winter-snow:aurora', 'day')
    expect(winterSnowMode('aurora')).toBe('always')
    // switched off, it is off in every scheme
    setWinterSnowMode('glacier', 'off')
    expect(winterSnowMode('glacier')).toBe('off')
    expect(winterScene('glacier', 12)!.snow).toBe('none')
    expect(winterSnowMode('aurora')).toBe('off')
  })

  it('keeps «Снег» switched on in the next scheme too (owner, 27.11.2026: «включил снег и хочу переключить тему на другую, и снег исчезает… он должен оставаться»)', () => {
    expect(winterScene('tarkov', 12)).toBeNull()
    toggleWinterSnow('tarkov')
    for (const other of ['steel', 'crimson', 'blackmc', 'tarkov']) expect(winterScene(other, 12)).toMatchObject({ snow: 'steady', icicles: null })
    expect(winterScene('glacier', 12)!.snow).toBe('light')
    // and off in all of them once switched off anywhere
    toggleWinterSnow('steel')
    for (const other of ['steel', 'crimson', 'tarkov']) expect(winterScene(other, 12)).toBeNull()
    expect(winterScene('aurora', 12)!.snow).toBe('none')
  })

  it('slides the winter night and day over dusk and dawn: dark from 18:00 to 6:00, bright 9–16', () => {
    expect(nightAmount(0)).toBe(1)
    expect(nightAmount(18)).toBe(1)
    expect(nightAmount(12)).toBe(0)
    expect(nightAmount(17)).toBeGreaterThan(0)
    expect(nightAmount(17)).toBeLessThan(1)
    expect(nightAmount(7)).toBeGreaterThan(0)
    expect(nightAmount(7)).toBeLessThan(1)
    expect(dayAmount(12)).toBe(1)
    expect(dayAmount(2)).toBe(0)
    expect(dayAmount(18)).toBe(0)
  })

  it('snows in random spells: about half of the time, the same after a restart, never out of 0–1', () => {
    const start = Date.parse('2026-12-05T08:00:00Z')
    const samples = Array.from({ length: 2000 }, (_, i) => snowSpell(start + i * 37_000))
    for (const value of samples) { expect(value).toBeGreaterThanOrEqual(0); expect(value).toBeLessThanOrEqual(1) }
    const snowing = samples.filter((value) => value > 0.05).length / samples.length
    expect(snowing).toBeGreaterThan(0.3)
    expect(snowing).toBeLessThan(0.7)
    expect(snowSpell(start + 123_456)).toBe(snowSpell(start + 123_456))
  })

  it('paints the winter day and night of «Смена дня и ночи» in their own colours, the night «Северное сияние»\'s', () => {
    expect(dayNightPalette(1, true).bg).toBe('rgb(4 7 14)')
    expect(dayNightPalette(1, true).brass).toBe('rgb(79 227 164)')
    // out of winter the night is the starry one too, without the lights (owner, 28.11.2026; theme/dayNight.ts OLIVE.night)
    expect(dayNightPalette(1, false).bg).toBe('rgb(4 7 14)')
    expect(dayNightPalette(13, true).brass).toBe('rgb(159 210 255)')
    // a winter evening is night at 18:00 already; out of winter it is still day then
    expect(dayNightPalette(18.5, true).bg).toBe('rgb(4 7 14)')
    expect(dayNightPalette(18.5, false).bg).not.toBe(dayNightPalette(1, false).bg)
  })
})
