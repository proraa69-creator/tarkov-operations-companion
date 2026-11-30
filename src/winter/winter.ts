import { NEW_YEAR_PREVIEW } from '../newYear/newYear'

/**
 * Winter (owner, 26.11.2026). Four winter colour schemes of their own, each with its own effects («Сделай на свое
 * усмотрение несколько зимних тем, 4 штуки… со всякими разными эффектами, типа висящие сосульки, по нажатию… с физикой…
 * разбиться на кусочки мелкие… фотореалистично»), and the winter «Смена дня и ночи» («С 1 декабря у нас будет новый
 * зимний режим… Ночью у нас будет северное сияние… днем у нас будет идти снег периодически. Рандомно»).
 * This file says what is on screen when; the effects themselves are the other files of src/winter, the colours
 * styles/theme-winter.css and theme/dayNight.ts. Two of the four stay (owner, the same day: «удали тему иней… и удали тему
 * новогодняя. Останется только северное сияние и лед»).
 */
export type WinterThemeId = 'aurora' | 'glacier'
export const WINTER_THEMES: readonly WinterThemeId[] = ['aurora', 'glacier']
export const isWinterTheme = (id: string | null | undefined): id is WinterThemeId => Boolean(id) && (WINTER_THEMES as readonly string[]).includes(id!)

/**
 * Winter: December, January and February by the player's own calendar — the winter schemes in the menus, the winter of «Смена дня
 * и ночи» (owner, 30.11.2026: «как у человека наступает 1 декабря, то есть по таймеру компьютера… у него появляется автоматически
 * тема»). The New Year test build shows it at once, so it can be seen before the first of December.
 */
export function isWinterSeason(now = Date.now(), preview = NEW_YEAR_PREVIEW) {
  if (preview) return true
  const month = new Date(now).getMonth()
  return month === 11 || month === 0 || month === 1
}

/** How the icicles look: clear ice, ice under rime, ice with snow on it, thick glacial ice. */
export type IcicleLook = 'clear' | 'rime' | 'snowy' | 'glacial'
/** What falls: nothing, a few flakes, snow in random spells, steady snow, glittering ice dust in the air. */
export type SnowKind = 'none' | 'light' | 'spells' | 'steady' | 'dust'

export interface WinterScene {
  /** 0–1: the northern lights over the page. */
  aurora: number
  /** 0–1: the stars behind them. */
  stars: number
  snow: SnowKind
  icicles: IcicleLook | null
  /** Water drips from the icicles' tips (a thaw by day). */
  drips: boolean
  /** A day's thaw: now and then an icicle melts off by itself (owner: «за время сессии может упасть одна-две сосульки сами»). */
  thaw?: boolean
  /** 0–1: the night sky of «Северное сияние» behind the page of «Смена дня и ночи» (owner: «Сделай такое же и в смену дня и ночи»). */
  nightSky?: number
  /** Snow settles on the blocks' tops while it falls (SnowDrifts.tsx; owner: «со временем начинает заметать все верхушки блоков»). */
  drifts?: boolean
  /** «Лёд»: each block its own piece of the thick ice (BlockPatterns.tsx), an ice axe driven into «Текущие задания» (IceAxe.tsx). */
  ice?: boolean
}

const smooth = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x) }

/**
 * 0 by day, 1 in the dark of the winter night: the winter hours of theme/dayNight.ts (WINTER_STOPS: dusk 16–18, the night from
 * 18:00 to 6:00, dawn 6–7.5). A winter evening is dark early; the lights are on from 18:00 (owner, 26.11.2026: «с 6 вечера до
 * 8:30 у нас нету северного сияния… чтобы оно начиналось в 6 вечера»).
 */
export function nightAmount(hour: number) {
  const h = ((hour % 24) + 24) % 24
  if (h >= 18 || h < 6) return 1
  if (h >= 16.5) return smooth((h - 16.5) / 1.5)
  if (h < 7.5) return 1 - smooth((h - 6) / 1.5)
  return 0
}

/** Bright winter day: 9–16, sliding in over the dawn and out over the dusk. */
export function dayAmount(hour: number) {
  const h = ((hour % 24) + 24) % 24
  if (h >= 9 && h < 16) return 1
  if (h >= 7.5 && h < 9) return smooth((h - 7.5) / 1.5)
  if (h >= 16 && h < 17.5) return 1 - smooth((h - 16) / 1.5)
  return 0
}

/**
 * The thaw of a winter day in «Смена дня и ночи»: the icicles drip from noon until four (owner, 26.11.2026: «днем, например, с 12
 * дня… капает, сосулька капает вода периодически, покапывает»), when the sun is highest; the morning and the evening are too cold.
 */
export function thawHours(hour: number) {
  const h = ((hour % 24) + 24) % 24
  return h >= 12 && h < 16
}

/** The lights of the winter «Смена дня и ночи»: from 18:00 (full by 18:45) until they fade before the dawn (5:30–6:30). */
export function auroraAmount(hour: number) {
  const h = ((hour % 24) + 24) % 24
  if (h >= 18) return smooth((h - 18) / 0.75)
  if (h < 5.5) return 1
  if (h < 6.5) return 1 - smooth(h - 5.5)
  return 0
}

/* ---------- the snow: always, by day only, or none (owner, 26.11.2026: «Снег всегда, снег днем и без снега. Там будут кнопки») ---------- */

/**
 * «Снег» on or off, nothing more (owner, 26.11.2026: «просто у нас будет включить снег и выключить снег. Все. Во всех темах…
 * кнопка "Снег всегда" и "Снег днем" убирается, у нас будет сверху просто кнопка "Снег"»). A «Снег днём» kept from before is on.
 */
export type SnowMode = 'always' | 'off'
export const WINTER_SNOW_EVENT = 'raidos-winter-snow'
/** One choice for every scheme (since 27.11.2026); before it each scheme kept its own under SCHEME_KEY + its id. */
const SNOW_KEY = 'raidos-winter-snow'
const SCHEME_KEY = 'raidos-winter-snow:'

/**
 * «Снег» switched on or off goes with every scheme (owner, 27.11.2026: «включил снег и хочу переключить тему на другую, и снег
 * исчезает. Если я включил снег, то он переключается вместе с темами, то есть он должен оставаться»). Until it is switched
 * once, the winter schemes (and «Смена дня и ночи» in its winter) snow and the others do not (owner, 26.11.2026: «в любой теме
 * можно включить снег»); a scheme's own choice from before counts until then.
 */
export function winterSnowMode(theme: string, winter = isWinterSeason()): SnowMode {
  try {
    const saved = localStorage.getItem(SNOW_KEY)
    if (saved === 'off') return 'off'
    if (saved === 'always') return 'always'
    const before = localStorage.getItem(SCHEME_KEY + theme)
    if (before === 'off') return 'off'
    if (before === 'always' || before === 'day') return 'always'
  } catch { /* storage unavailable */ }
  return isWinterTheme(theme) || (theme === 'daynight' && winter) ? 'always' : 'off'
}

/** «Снег» for every scheme (`theme`: the one on screen, kept for the callers). */
export function setWinterSnowMode(_theme: string, mode: SnowMode) {
  try { localStorage.setItem(SNOW_KEY, mode) } catch { /* storage unavailable */ }
  window.dispatchEvent(new Event(WINTER_SNOW_EVENT))
}

/** «Снег» on or off (the button beside «Обычный / Стекло»). */
export function toggleWinterSnow(theme: string) {
  setWinterSnowMode(theme, winterSnowMode(theme) === 'off' ? 'always' : 'off')
}

/** What falls: a scheme's own snow while «Снег» is on, else nothing. */
const snowOf = (kind: SnowKind, mode: SnowMode): SnowKind => (mode === 'off' ? 'none' : kind)

/**
 * The scene of a scheme at an hour; null where winter shows nothing (the other schemes, «Смена дня и ночи» out of winter).
 * The icicles are the big glacial ones everywhere (owner, 26.11.2026: «Как в цветовой схеме лед, оттуда возьми сосульки и
 * добавь их во все зимние темы»).
 */
export function winterScene(theme: string, hour: number, winter = isWinterSeason(), snow: SnowMode = winterSnowMode(theme, winter)): WinterScene | null {
  switch (theme) {
    // in the winter schemes the snow lies on the blocks while it is on
    case 'aurora':
      return { aurora: 1, stars: 1, snow: snowOf('light', snow), icicles: 'glacial', drips: false, drifts: snow !== 'off' }
    case 'glacier':
      return { aurora: 0, stars: 0, snow: snowOf('light', snow), icicles: 'glacial', drips: true, drifts: snow !== 'off', ice: true }
    case 'daynight': {
      if (!winter) return plainSnow(snow)
      const day = dayAmount(hour)
      // the day thaws the ice: drips from noon to four (they melt the snow under them), and now and then an icicle melts off; the
      // cold evening and night keep them still
      return { aurora: auroraAmount(hour), stars: nightAmount(hour), snow: snowOf('steady', snow), icicles: 'glacial', drips: thawHours(hour), thaw: day > 0.6, nightSky: nightAmount(hour), drifts: snow !== 'off' }
    }
    default:
      return plainSnow(snow)
  }
}

/**
 * A scheme that is not a winter one, with its snow switched on: steady snow falling, nothing else of winter — no icicles, and the
 * snow does not lie on the blocks (owner, 26.11.2026: «снег накапливается только на зимних темах. Как и сосульки. Сосульки в
 * обычных темах не будет»).
 */
function plainSnow(snow: SnowMode): WinterScene | null {
  if (snow === 'off') return null
  return { aurora: 0, stars: 0, snow: 'steady', icicles: null, drips: false, drifts: false }
}

/* ---------- snow in spells (owner: «Рандомно просто. Хоп, пошел снег, хоп, не пошел») ---------- */

/** One spell plan slot: whether it snows in these 5 minutes, decided by the date and the slot alone (the same after a restart). */
const SLOT_MS = 5 * 60_000
/** How long the snow takes to start or to stop at a slot's edge. */
const RAMP_MS = 45_000

function slotHash(slot: number) {
  let h = Math.imul(slot ^ 0x9e3779b9, 0x85ebca6b)
  h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

/** 0–1 of this slot: half the slots snow, light to heavy. */
function slotStrength(slot: number) {
  const roll = slotHash(slot)
  if (roll < 0.5) return 0
  return 0.35 + 0.65 * slotHash(slot * 31 + 7)
}

/** How hard it snows now in the «spells» kind (0–1), sliding between the slots. */
export function snowSpell(now = Date.now()) {
  const slot = Math.floor(now / SLOT_MS)
  const into = now - slot * SLOT_MS
  const here = slotStrength(slot)
  if (into < RAMP_MS) return slotStrength(slot - 1) + (here - slotStrength(slot - 1)) * smooth(into / RAMP_MS)
  return here
}

/* ---------- the preview of the test build: another hour ---------- */

export const WINTER_PREVIEW_EVENT = 'raidos-winter-preview'
/** The test build's «Сосулька тает»: an icicle melts off now (icicles/engine.ts). */
export const WINTER_THAW_EVENT = 'raidos-winter-thaw'
/** Every icicle that can be knocked off was, by the player's clicks (icicles/engine.ts → IcicleBonus.tsx, the Easter egg). */
export const ICICLES_CLEARED_EVENT = 'raidos-icicles-cleared'

export interface WinterPreview { hour: number | null }
let preview: WinterPreview = { hour: null }

export function winterPreview() { return preview }

export function setWinterPreview(next: Partial<WinterPreview>) {
  preview = { ...preview, ...next }
  const win = window as Window & { __raidosDayNightHour?: number }
  if (preview.hour === null) delete win.__raidosDayNightHour
  else win.__raidosDayNightHour = preview.hour
  window.dispatchEvent(new Event(WINTER_PREVIEW_EVENT))
}

/** The snow of a kind now (0–1). */
export function snowAmount(kind: SnowKind, now = Date.now()) {
  switch (kind) {
    case 'light': return 0.22
    case 'steady': return 0.5
    case 'spells': return snowSpell(now)
    case 'dust': return 1
    default: return 0
  }
}
