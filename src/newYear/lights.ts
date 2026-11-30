/**
 * The garland's lights as numbers: the modes of the remote's lower button, the bulbs' colours and how bright a bulb is at a
 * moment. Nothing here touches the page, so the threads that draw the garland and the tree (garlandWorker.ts,
 * treeWorker.ts) take it as it is; newYear.ts gives it to the rest of the app.
 */

/** The garland modes of the remote's lower button, in the order it steps through them. */
export const GARLAND_MODES = [
  { id: 'steady', ru: 'Ровный свет', en: 'Steady' },
  { id: 'breathe', ru: 'Дыхание', en: 'Breathing' },
  { id: 'chase', ru: 'Бегущий огонь', en: 'Chase' },
  { id: 'alternate', ru: 'Через одну', en: 'Alternating' },
  { id: 'twinkle', ru: 'Мерцание', en: 'Twinkle' },
  { id: 'wave', ru: 'Волна', en: 'Wave' },
  { id: 'colors', ru: 'Цвета по очереди', en: 'Colour by colour' },
  { id: 'flash', ru: 'Вспышки', en: 'Flashes' },
] as const

/**
 * The bulbs' glass, as on the owner's pictures of the old garlands: red, amber, green, teal, pink, warm white. A bulb's
 * colour is its place on the wire, so every garland of the window has the same rhythm of colours.
 */
export const BULB_COLORS = ['#ff3a2c', '#ffae1c', '#36d858', '#22c4dc', '#ff5aa5', '#ffe9b8'] as const

export interface GarlandState { on: boolean; mode: number }

export const wrapMode = (mode: number) => ((mode % GARLAND_MODES.length) + GARLAND_MODES.length) % GARLAND_MODES.length

const fract = (value: number) => value - Math.floor(value)
const smooth = (value: number) => value * value * (3 - 2 * value)
/** A steady number per bulb, 0–1. */
export const bulbSeed = (index: number) => fract(Math.sin(index * 127.1 + 311.7) * 43758.5453)

/**
 * How bright bulb `index` is at `ms` (0–1) in a mode: one rhythm for every garland of the window, so the header's, the
 * menu's and the tree's lights go together. Never quite dark while on: a lit filament dims, it does not vanish.
 * `ms` is the time since the page opened (performance.now() of the page; a worker adds its offset).
 */
export function bulbLevel(mode: number, index: number, ms: number): number {
  const t = ms / 1000
  const seed = bulbSeed(index)
  const color = index % BULB_COLORS.length
  switch (GARLAND_MODES[wrapMode(mode)].id) {
    case 'steady':
      // a living filament: a little unevenness, never a blink
      return 0.9 + 0.1 * Math.sin(t * 7.3 + seed * 40) * Math.sin(t * 2.9 + seed * 17)
    case 'breathe':
      return 0.14 + 0.86 * smooth((Math.sin(t * 1.15) + 1) / 2)
    case 'chase': {
      // bright heads running along the wire, each with a fading tail
      const phase = fract(index / 5 - t * 1.25)
      return 0.1 + 0.9 * Math.pow(1 - phase, 3)
    }
    case 'alternate':
      return 0.1 + 0.9 * smooth(Math.min(1, Math.max(0, Math.sin(t * Math.PI * 0.9 + (index % 2) * Math.PI) * 1.8 + 0.5)))
    case 'twinkle':
      return 0.22 + 0.78 * Math.pow((Math.sin(t * (1.1 + seed * 2.4) + seed * 6.283) + 1) / 2, 2.2)
    case 'wave':
      return 0.12 + 0.88 * Math.pow((Math.sin(index * 0.5 - t * 2.6) + 1) / 2, 1.7)
    case 'colors': {
      // one colour after another, each fading in and out
      const step = t / 1.5
      const current = Math.floor(step) % BULB_COLORS.length
      const blend = smooth(Math.min(1, fract(step) * 2.5))
      if (color === current) return 0.12 + 0.88 * blend
      if (color === (current + BULB_COLORS.length - 1) % BULB_COLORS.length) return 0.12 + 0.88 * (1 - blend)
      return 0.12
    }
    case 'flash': {
      // a burst of quick flashes, then steady light
      const cycle = t % 4.2
      if (cycle < 1.3) return Math.floor(cycle * 13 + (index % 2)) % 2 ? 1 : 0.1
      return 0.86 + 0.14 * Math.sin(t * 5 + seed * 9)
    }
    default:
      return 1
  }
}

/**
 * Refreshes to draw at, about `target` a second and evenly spaced whatever the screen's own rate: every refresh at 60 Hz,
 * every second at 120 and 144 Hz, every third at 165 Hz (owner, 26.11.2026: «Сделай, чтобы все было плавно»). Feed it
 * every animation frame's time; it answers whether to draw on this one.
 */
export function framePacer(target = 60) {
  const gaps: number[] = []
  let last = 0
  let count = 0
  let every = 1
  return (now: number) => {
    const gap = now - last
    last = now
    if (gap > 2 && gap < 60) {
      gaps.push(gap)
      if (gaps.length > 40) gaps.shift()
      // the screen's own rate, from the middle of the recent gaps (a busy moment does not change it)
      if (gaps.length >= 12 && count % 20 === 0) {
        const sorted = [...gaps].sort((a, b) => a - b)
        every = Math.max(1, Math.round(1000 / target / sorted[sorted.length >> 1]))
      }
    }
    count += 1
    return count % every === 0
  }
}
