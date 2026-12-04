import type { ScreenTables } from './screenCurve.js'

/**
 * «Подстройка под сцену» in «Настройка экрана» (owner, 03.12.2026):
 * A few times a second a small copy of the game's screen is measured (only the part the player keeps: the HUD's corners
 * and the zones he took out are not counted), and the picture follows the scene:
 * - an «Авто» preset builds its curve from what is on the screen now — dark corners lifted, lamps and windows held back,
 *   the night's narrow range stretched — within the limits the preset sets;
 * - any preset can step aside in daylight («Не менять днём») and stand still while the inventory is open.
 * The change is smooth: quick when a lamp or the sun comes into view, slow back into the dark, and a small move of the
 * camera changes nothing (a dead band). Nothing is read from the game; the picture is the monitor's.
 *
 * No Electron, no DOM: the main process runs it on each frame, the page on its preview.
 */

/** An «Авто» preset's limits: percents and milliseconds, as its sliders show them. */
export interface AutoParams {
  /** How far the darkest tones may be lifted, 0…100. */
  lift: number
  /** The strongest mid-tone gamma ×100, 100…180. */
  gamma: number
  /** How much lamps, windows and the sky may be held back, 0…100. */
  rolloff: number
  /** Contrast kept while the shadows rise, 0…50. */
  contrast: number
  /** The brightness the darkest fifth of the picture is brought to, 8…28 (% of white). */
  target: number
  /** How fast it reacts to light, ms (60…1000). */
  attack: number
  /** How fast it goes back into the dark, ms (200…3000). */
  release: number
}

export const AUTO_LIMITS: Record<keyof AutoParams, readonly [number, number]> = {
  lift: [0, 100], gamma: [100, 180], rolloff: [0, 100], contrast: [0, 50], target: [8, 28], attack: [60, 1000], release: [200, 3000],
}

/**
 * Tuned on night-to-day series of the game (owner, 03.12.2026: «зашел в 3 ночи, и потихоньку начинает светлеть… пресет сам
 * адаптируется»; «без пересветов, без сильной контрастности… без изменения цвета»): at 3:00 the dark is lifted about ×4,
 * ×7 and ×10, at dawn less and less, in daylight outside not at all. One «Авто» since 04.12.2026 (owner: «оставь только
 * один, назови его просто авто»): the night, a dark room and the day are all this one; slower, so a window coming into
 * view in a building never blinks the screen dark.
 */
export const AUTO_BALANCED: AutoParams = { lift: 90, gamma: 100, rolloff: 25, contrast: 0, target: 13, attack: 600, release: 1800 }

/** The strongest gain an «Авто» preset allows: its «Подъём теней» 0…100 % is ×1…×11. */
export const autoMaxGain = (auto: AutoParams) => 1 + clamp(auto.lift, 0, 100) / 10

const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, Number.isFinite(value) ? value : 0))

export function cleanAuto(value: unknown): AutoParams | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  const result = {} as AutoParams
  for (const key of Object.keys(AUTO_LIMITS) as Array<keyof AutoParams>) {
    const [min, max] = AUTO_LIMITS[key]
    const found = Number(raw[key])
    result[key] = Math.round(clamp(Number.isFinite(found) ? found : AUTO_BALANCED[key], min, max))
  }
  return result
}

/** The curve on the screen now. */
export interface CurveParams {
  lift: number
  gamma: number
  rolloff: number
  contrast: number
  /** The black kept black under lifted shadows (anti-haze), 0…0.075. */
  anchor: number
  /** The night's narrow range stretched, 0…1.2. */
  night: number
  /**
   * The dark lifted this many times (1: not at all), the light held under white: g·x / (1 + (g − 1)·x). The «Авто» presets'
   * main tone since 03.12.2026: every channel alike, so the game's colours stay, and nothing reaches white.
   */
  gain?: number
}

export const NEUTRAL_CURVE: CurveParams = { lift: 0, gamma: 1, rolloff: 0, contrast: 0, anchor: 0, night: 0, gain: 1 }

export const isNeutralCurve = (p: CurveParams) =>
  p.lift < 0.002 && Math.abs(p.gamma - 1) < 0.002 && p.rolloff < 0.002 && p.contrast < 0.002 && p.anchor < 0.0005 && p.night < 0.002 && (p.gain ?? 1) < 1.002

export const curveDelta = (a: CurveParams, b: CurveParams) => Math.max(
  Math.abs(a.lift - b.lift), Math.abs(a.gamma - b.gamma), Math.abs(a.rolloff - b.rolloff), Math.abs(a.contrast - b.contrast),
  Math.abs(a.anchor - b.anchor) * 10, Math.abs(a.night - b.night), Math.abs((a.gain ?? 1) - (b.gain ?? 1)) / 10,
)

function softBlackAnchor(x: number, anchor: number) {
  if (anchor <= 0.0001) return x
  const a = clamp(anchor, 0, 0.075)
  const eps = Math.max(0.004, a * 0.38)
  const softplus = (v: number) => 0.5 * (v + Math.sqrt(v * v + eps * eps))
  const s0 = softplus(-a), s1 = softplus(1 - a)
  return clamp((softplus(x - a) - s0) / (s1 - s0))
}

/** One tone through the curve, 0…1 → 0…1. */
export function evaluateCurve(input: number, p: CurveParams): number {
  let x = clamp(input)
  if (p.anchor > 0.0001) x = softBlackAnchor(x, p.anchor)
  const gain = p.gain ?? 1
  if (gain > 1.0001) x = (gain * x) / (1 + (gain - 1) * x)
  if (p.night > 0.001) {
    const g = 1 + clamp(p.night, 0, 1.2) * 2.2
    const stretched = (g * x) / (1 + (g - 1) * x)
    x += (stretched - x) * Math.exp(-1.6 * x)
  }
  if (p.lift > 0.0001) {
    const alpha = clamp(p.lift, 0, 1.5) * 5.8
    const toe = ((1 + alpha) * x) / (1 + alpha * x)
    x += (toe - x) * Math.exp(-3.2 * x)
  }
  if (p.gamma > 1.0001) x = Math.pow(clamp(x), 1 / p.gamma)
  else if (p.gamma < 0.9999) x = Math.pow(clamp(x), 1 / Math.max(0.25, p.gamma))
  if (p.contrast > 0.0001) {
    const ct = clamp(p.contrast, 0, 0.65)
    const dark = 1 + ct * 1.3, light = 1 + ct * 0.48, pivot = 0.36
    x = x <= pivot ? pivot * Math.pow(x / pivot, dark) : 1 - (1 - pivot) * Math.pow((1 - x) / (1 - pivot), light)
  }
  if (p.rolloff > 0.0001) {
    const hr = clamp(p.rolloff)
    const knee = 0.68 - 0.22 * hr, ceiling = 1 - 0.18 * hr
    if (x > knee) {
      const t = (x - knee) / (1 - knee)
      const b = Math.max(0, 1 / ((ceiling - knee) / (1 - knee)) - 1)
      x = knee + (1 - knee) * (t / (1 + b * t))
    }
  }
  return clamp(x)
}

/** The curve as our three tables (every channel alike), never falling. */
export function curveTables(p: CurveParams): ScreenTables {
  const table = new Float64Array(256)
  let previous = 0
  for (let index = 0; index < 256; index += 1) {
    previous = Math.max(previous, evaluateCurve(index / 255, p))
    table[index] = previous
  }
  return { r: table, g: Float64Array.from(table), b: Float64Array.from(table) }
}

/** The curve put on top of a preset's own tables (its colour, filters and curve stay; the scene's tone goes after them). */
export function composeTables(base: ScreenTables, p: CurveParams): ScreenTables {
  if (isNeutralCurve(p)) return base
  const map = (table: Float64Array) => {
    const out = new Float64Array(256)
    let previous = 0
    for (let index = 0; index < 256; index += 1) {
      previous = Math.max(previous, evaluateCurve(table[index]!, p))
      out[index] = previous
    }
    return out
  }
  return { r: map(base.r), g: map(base.g), b: map(base.b) }
}

/**
 * The part of the screen that is measured: margins cut off each side, 0…0.45 each. Chosen by the app, not by hand (owner,
 * 04.12.2026: «сделай, как считаешь нужным, самое оптимальное»): where the player looks — the top quarter (the sky, a
 * ceiling lamp), the bottom fifth (the weapon, the hands) and a tenth at each side left out.
 */
export interface SceneZone { top: number; bottom: number; left: number; right: number }
export const DEFAULT_ZONE: SceneZone = { top: 0.25, bottom: 0.2, left: 0.1, right: 0.1 }
const MAX_EDGE = 0.45
const MIN_SPAN = 0.2

export function cleanZone(value: unknown): SceneZone {
  const raw = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  const edge = (key: keyof SceneZone) => {
    const found = Number(raw[key])
    return clamp(Number.isFinite(found) ? found : DEFAULT_ZONE[key], 0, MAX_EDGE)
  }
  let top = edge('top'), bottom = edge('bottom'), left = edge('left'), right = edge('right')
  if (top + bottom > 1 - MIN_SPAN) { const excess = (top + bottom - (1 - MIN_SPAN)) / 2; top = Math.max(0, top - excess); bottom = Math.max(0, bottom - excess) }
  if (left + right > 1 - MIN_SPAN) { const excess = (left + right - (1 - MIN_SPAN)) / 2; left = Math.max(0, left - excess); right = Math.max(0, right - excess) }
  const round = (v: number) => Math.round(v * 1000) / 1000
  return { top: round(top), bottom: round(bottom), left: round(left), right: round(right) }
}

/** The game's own HUD corners, never measured: health top-left, stance and the watermark bottom-left. */
export const isHudCorner = (x: number, y: number) => (x < 0.14 && y < 0.28) || (x < 0.24 && y > 0.68)

export const inZone = (x: number, y: number, zone: SceneZone) =>
  y >= zone.top && y <= 1 - zone.bottom && x >= zone.left && x <= 1 - zone.right && !isHudCorner(x, y)

/** What the measured part of the picture holds: percentiles of brightness (sRGB, 0…1). */
export interface FrameStats {
  p01: number
  shadow: number
  median: number
  highlight: number
  p99: number
  mean: number
  count: number
}

const GRID_W = 160, GRID_H = 90

function percentile(histogram: Uint32Array, total: number, share: number) {
  if (total <= 0) return 0
  const target = clamp(share / 100) * (total - 1)
  let cumulative = 0
  for (let index = 0; index < 256; index += 1) {
    const next = cumulative + histogram[index]!
    if (next > target) return clamp((index + (histogram[index]! ? (target - cumulative) / histogram[index]! : 0)) / 255)
    cumulative = next
  }
  return 1
}

/**
 * Measures a frame (BGRA as Windows copies it, `bgra` false for RGBA): a 160×90 grid of it, inside the zone. The darkest
 * fifth and the brightest twentieth are what the curve answers.
 */
export function analyzeFrame(pixels: Uint8Array | Uint8ClampedArray, width: number, height: number, zone: SceneZone = DEFAULT_ZONE, bgra = true): FrameStats | null {
  if (width <= 0 || height <= 0 || pixels.length < width * height * 4) return null
  const histogram = new Uint32Array(256)
  const stepX = Math.max(1, Math.floor(width / GRID_W)), stepY = Math.max(1, Math.floor(height / GRID_H))
  let sum = 0, count = 0
  const [rAt, bAt] = bgra ? [2, 0] : [0, 2]
  for (let y = Math.floor(stepY / 2); y < height; y += stepY) {
    const yn = y / height
    for (let x = Math.floor(stepX / 2); x < width; x += stepX) {
      if (!inZone(x / width, yn, zone)) continue
      const at = (y * width + x) * 4
      const luma = (54 * pixels[at + rAt]! + 183 * pixels[at + 1]! + 19 * pixels[at + bAt]!) >> 8
      histogram[luma] = histogram[luma]! + 1
      sum += luma
      count += 1
    }
  }
  if (!count) return null
  return {
    p01: percentile(histogram, count, 1), shadow: percentile(histogram, count, 20), median: percentile(histogram, count, 50),
    highlight: percentile(histogram, count, 95), p99: percentile(histogram, count, 99), mean: sum / (255 * count), count,
  }
}

/**
 * The curve an «Авто» preset wants for this frame: the dark lifted just enough that the frame's middle tone comes up to
 * «Тени поднимать до» (never more than the preset's «Подъём теней»), the game's own haze over black taken off first so
 * black stays black, lamps and the sky held under white. A frame already that bright: nothing changes.
 */
export function autoTarget(stats: FrameStats, auto: AutoParams): CurveParams {
  const maxGain = autoMaxGain(auto)
  const want = clamp(auto.target / 100, 0.02, 0.6)
  // the game's haze: its darkest tone, a few steps over black at night
  const haze = clamp(stats.p01 - 0.002, 0, 0.024)
  const middle = clamp((stats.median - haze) / (1 - haze), 0.004, 1)
  const gain = clamp(middle >= want ? 1 : (want * (1 - middle)) / (middle * (1 - want)), 1, maxGain)
  const share = maxGain > 1.01 ? (gain - 1) / (maxGain - 1) : 0
  const bright = Math.max(clamp((stats.highlight - 0.28) / 0.52), 0.75 * clamp((stats.p99 - 0.8) / 0.18))
  return {
    lift: 0, night: 0, gain,
    anchor: haze * clamp((gain - 1) / 1.5),
    gamma: 1 + (auto.gamma / 100 - 1) * share,
    contrast: (auto.contrast / 100) * share,
    rolloff: (auto.rolloff / 100) * clamp(0.3 * share + bright) * clamp((gain - 1) / 0.5),
  }
}

/** An «Авто» preset at its full strength: what the preview shows without a frame, and the HDR bank's last step. */
export function autoFull(auto: AutoParams): CurveParams {
  return { lift: 0, gamma: auto.gamma / 100, rolloff: auto.rolloff / 100, contrast: auto.contrast / 100, anchor: 0.018, night: 0, gain: autoMaxGain(auto) }
}

/**
 * A bright daytime scene, with a gap so it does not flicker at the edge: it turns on above a median of 19 % and goes off
 * only below 12.5 % with dark shadows (a building, a bunker, the night).
 */
export function daylightNow(stats: FrameStats, was: boolean) {
  if (!was) return stats.median >= 0.19 || (stats.shadow >= 0.11 && stats.median >= 0.16)
  return !(stats.median <= 0.125 && stats.shadow <= 0.085)
}

export interface AdaptOptions {
  /** The «Авто» preset's limits; null: an ordinary preset, only its strength moves. */
  auto: AutoParams | null
  /** «Не менять днём»: in daylight the picture is the game's own. */
  daylightOff: boolean
}

/**
 * Follows the scene: `push` each measured frame, `step` each tick. For an «Авто» preset
 * the curve moves; for an ordinary one its strength, 1 (all of it) or 0 (the game as it is, in daylight).
 */
/** How many of the last frames the scene is read from (their median): at four looks a second, a second and a quarter. */
export const SETTLE_FRAMES = 5

/** Each measure's median over the frames: what most of them saw. */
export function settled(frames: readonly FrameStats[]): FrameStats {
  if (frames.length === 1) return frames[0]!
  const middle = (pick: (frame: FrameStats) => number) => {
    const values = frames.map(pick).sort((a, b) => a - b)
    return values[Math.floor((values.length - 1) / 2)]!
  }
  return {
    p01: middle((frame) => frame.p01), shadow: middle((frame) => frame.shadow), median: middle((frame) => frame.median),
    highlight: middle((frame) => frame.highlight), p99: middle((frame) => frame.p99), mean: middle((frame) => frame.mean),
    count: frames[frames.length - 1]!.count,
  }
}

export class SceneAdapter {
  current: CurveParams = { ...NEUTRAL_CURVE }
  target: CurveParams = { ...NEUTRAL_CURVE }
  strength = 1
  strengthTarget = 1
  daylight = false
  private anchored: FrameStats | null = null
  private key = ''
  private last: FrameStats | null = null
  /** The first frame after a reset is shown at once, not slid into (a preset switched on starts as it should be). */
  private primed = false
  /** The last frames looked at, newest last (SETTLE_FRAMES). */
  private recent: FrameStats[] = []

  reset(options?: AdaptOptions) {
    this.primed = false
    this.recent = []
    this.anchored = null
    this.last = null
    this.daylight = false
    this.key = options ? JSON.stringify(options) : ''
    const start = options?.auto ? autoFull(options.auto) : { ...NEUTRAL_CURVE }
    this.current = { ...start }
    this.target = { ...start }
    this.strength = 1
    this.strengthTarget = 1
  }

  get stats() { return this.last }

  push(stats: FrameStats, options: AdaptOptions) {
    // the scene as it stands, not one frame of it: a look at the sky or the ground, a muzzle flash, one frame do not pump
    // the picture (a player, 04.12.2026: «экран то темнеет, то светлеет»); the median of the last frames moves only once
    // most of them agree, half a second at four looks a second
    this.recent.push(stats)
    if (this.recent.length > SETTLE_FRAMES) this.recent.shift()
    this.follow(settled(this.recent), options)
    if (this.primed) return
    this.primed = true
    this.current = { ...this.target }
    this.strength = this.strengthTarget
  }

  private follow(stats: FrameStats, options: AdaptOptions) {
    this.last = stats
    const key = JSON.stringify(options)
    const changed = key !== this.key
    this.key = key
    this.daylight = options.daylightOff ? daylightNow(stats, this.daylight) : false
    this.strengthTarget = this.daylight ? 0 : 1
    if (!options.auto) { this.anchored = stats; return }
    if (this.daylight) { this.anchored = stats; this.target = { ...NEUTRAL_CURVE }; return }
    const previous = this.anchored
    if (!changed && previous) {
      // the dead band: grass in the wind, the counter of frames, a look at the sky change nothing
      const day = (previous.median >= 0.14 || previous.highlight >= 0.45) && stats.p99 < 0.9
      const moved = Math.abs(stats.shadow - previous.shadow) >= (day ? 0.026 : 0.015)
        || Math.abs(stats.median - previous.median) >= (day ? 0.04 : 0.02)
        || Math.abs(stats.highlight - previous.highlight) >= (day ? 0.08 : 0.05)
        || Math.abs(stats.p99 - previous.p99) >= (day ? 0.12 : 0.08)
      if (!moved) return
      const candidate = autoTarget(stats, options.auto)
      if (day && curveDelta(candidate, this.target) < 0.075) return
      this.target = candidate
      this.anchored = stats
      return
    }
    this.target = autoTarget(stats, options.auto)
    this.anchored = stats
  }

  /** One tick of `seconds`: quick towards light, slow back into the dark. */
  step(seconds: number, options: AdaptOptions) {
    if (seconds <= 0) return
    const auto = options.auto
    const attack = Math.max(0.05, (auto?.attack ?? 200) / 1000), release = Math.max(0.15, (auto?.release ?? 1100) / 1000)
    const fast = 1 - Math.exp(-seconds / attack), slow = 1 - Math.exp(-seconds / release)
    // strength: off in daylight quickly, back on in the dark slowly
    this.strength = move(this.strength, this.strengthTarget, this.strengthTarget < this.strength ? fast : slow)
    if (!auto) return
    const c = this.current, t = this.target
    // only a step out into daylight is followed fast; a window's glare in a building is not (owner, 04.12.2026: the screen
    // blinked dark while moving inside)
    const urgent = (c.gain ?? 1) - (t.gain ?? 1) >= 3 && (this.anchored?.median ?? 0) >= 0.12
    const down = urgent ? fast : slow
    this.current = {
      lift: move(c.lift, t.lift, t.lift < c.lift ? down : slow),
      gamma: move(c.gamma, t.gamma, t.gamma < c.gamma ? down : slow),
      rolloff: move(c.rolloff, t.rolloff, t.rolloff > c.rolloff ? down : slow),
      contrast: move(c.contrast, t.contrast, t.contrast < c.contrast ? down : slow),
      anchor: move(c.anchor, t.anchor, t.anchor < c.anchor ? down : slow),
      night: move(c.night, t.night, t.night < c.night ? down : slow),
      // less gain: towards light, quickly; more: back into the dark, slowly (dawn comes slowly by itself)
      gain: move(c.gain ?? 1, t.gain ?? 1, (t.gain ?? 1) < (c.gain ?? 1) ? down : slow),
    }
  }
}

const move = (from: number, to: number, alpha: number) => Math.abs(to - from) < 0.0005 ? to : from + (to - from) * alpha

/**
 * The inventory open in a raid: the bright tab bar along the top with one tab lit (a box: dark just over and under it)
 * and the dark header gap before «Назад», and no lit pill of the menus' bottom bar (that is the stash or the menus).
 * Read from the frame, never from a key (owner, 04.12.2026: the key may be another, and it is left by Esc or «Назад»); the
 * lit tab is told while the window still fades in. And «Назад» (or «Back»…) at the top right, white letters over dark: the
 * quick slots shown along the top in a raid (a lit slot there too), the health at the bottom left and a quest done at the
 * bottom right have none of it, and the preset stays (owner, 04.12.2026).
 * While it is open the picture keeps what it had: the bright window of the inventory does not darken the raid behind it.
 */
export function inventoryOpen(pixels: Uint8Array | Uint8ClampedArray, width: number, height: number, bgra = true): boolean {
  if (width < 320 || height < 180 || pixels.length < width * height * 4) return false
  const [rAt, bAt] = bgra ? [2, 0] : [0, 2]
  return inventoryFrom((x, y) => {
    const at = (Math.min(height - 1, Math.max(0, Math.round(y * height))) * width + Math.min(width - 1, Math.max(0, Math.round(x * width)))) * 4
    return [pixels[at + rAt]! / 255, pixels[at + 1]! / 255, pixels[at + bAt]! / 255]
  })
}

/** The rows of the frame the inventory is told by: five along the top bar, five along the menus' bottom bar. */
export const INVENTORY_ROWS = [0, 1, 2, 3, 4].map((row) => 0.011 + row * 0.0052).concat([0, 1, 2, 3, 4].map((row) => 0.974 + row * 0.005))
  // just above and just below the tab bar: the lit tab is a box, dark over and under it (a lamp at the screen's edge is not)
  .concat([0.004, 0.045])

/** The rows of the measuring grid (analyzeFrame's 90 rows). */
export const GRID_ROWS = Array.from({ length: 90 }, (_, row) => (row + 0.5) / 90)

/** The inventory from a picture read through `read(x, y)` (fractions of the frame; red, green, blue 0…1). */
export function inventoryFrom(read: (x: number, y: number) => [number, number, number]): boolean {
  const pixel = (x: number, y: number) => {
    const [r, g, b] = read(x, y)
    return { luma: 0.2126 * r + 0.7152 * g + 0.0722 * b, chroma: Math.max(r, g, b) - Math.min(r, g, b) }
  }
  // the top tab bar
  let lit = 0, dark = 0
  for (let bucket = 0; bucket < 10; bucket += 1) {
    const x0 = 0.01 + bucket * 0.071, x1 = x0 + 0.071
    let bright = 0, sum = 0, total = 0
    for (let row = 0; row < 5; row += 1) {
      for (let column = 0; column < 10; column += 1) {
        const found = pixel(x0 + (column + 0.5) * (x1 - x0) / 10, INVENTORY_ROWS[row]!)
        if (found.luma >= 0.5 && found.chroma <= 0.16) bright += 1
        sum += found.luma
        total += 1
      }
    }
    if (bright / total >= 0.3) {
      // a tab, not a lamp or the sky: dark just over and under it
      for (const row of [10, 11]) {
        let edge = 0
        for (let column = 0; column < 10; column += 1) edge += pixel(x0 + (column + 0.5) * (x1 - x0) / 10, INVENTORY_ROWS[row]!).luma
        if (edge / 10 > 0.3) return false
      }
      lit += 1
    } else if (sum / total <= 0.3 && bright / total < 0.15) dark += 1
  }
  if (lit < 1 || lit > 2 || dark < 6) return false
  let gap = 0
  for (let row = 0; row < 5; row += 1) for (let column = 0; column < 12; column += 1) gap += pixel(0.72 + (column + 0.5) * 0.16 / 12, INVENTORY_ROWS[row]!).luma
  if (gap / 60 > 0.26) return false
  // «Назад»: some white letters on a dark bar, dark under it
  let letters = 0, under = 0
  for (let column = 0; column < 20; column += 1) {
    const x = 0.909 + (column + 0.5) * 0.049 / 20
    for (let row = 0; row < 5; row += 1) if (pixel(x, INVENTORY_ROWS[row]!).luma >= 0.6) letters += 1
    under += pixel(x, INVENTORY_ROWS[11]!).luma
  }
  if (letters / 100 < 0.04 || letters / 100 > 0.5 || under / 20 > 0.3) return false
  // the menus' bottom bar (stash, traders): one or two lit pills on a dark bar
  let pills = 0, darkBottom = 0
  for (let bucket = 0; bucket < 14; bucket += 1) {
    const x0 = 0.02 + bucket * (0.96 / 14), x1 = x0 + 0.96 / 14
    let bright = 0, luma = 0, chroma = 0, total = 0
    for (let row = 0; row < 5; row += 1) {
      for (let column = 0; column < 10; column += 1) {
        const found = pixel(x0 + (column + 0.5) * (x1 - x0) / 10, INVENTORY_ROWS[5 + row]!)
        if (found.luma >= 0.58 && found.chroma <= 0.06) bright += 1
        luma += found.luma
        chroma += found.chroma
        total += 1
      }
    }
    if (bright / total >= 0.3 && chroma / total <= 0.06) pills += 1
    else if (luma / total <= 0.24 && chroma / total <= 0.07 && bright / total < 0.18) darkBottom += 1
  }
  return !(pills >= 1 && pills <= 2 && darkBottom >= 9)
}

/**
 * The HDR bank: Windows switches between profiles made once, instead of
 * writing a gamma ramp, which it refuses while HDR is on. Steps 0…35: from the game as it is to the preset's full
 * strength; 36…47 for an «Авто» preset: the night's stretch.
 */
export const BANK_COUNT = 48
export const BANK_NORMAL_MAX = 35

/**
 * An «Авто» preset's curve at bank step `index`: steps 0…47 from the game as it is to its strongest gain, evenly in
 * the eye's terms (log of the gain).
 */
export function autoBankStep(auto: AutoParams, index: number): CurveParams {
  const i = Math.round(clamp(index, 0, BANK_COUNT - 1))
  if (i === 0) return { ...NEUTRAL_CURVE }
  const full = autoFull(auto)
  const t = i / (BANK_COUNT - 1)
  const gain = Math.exp(Math.log(full.gain ?? 1) * t)
  return { ...full, gain, anchor: 0.018 * clamp((gain - 1) / 1.5), gamma: 1 + (full.gamma - 1) * t, contrast: full.contrast * t, rolloff: full.rolloff * t }
}

/** Where an «Авто» curve sits in the bank, 0…1. */
export function autoBankFraction(curve: CurveParams, auto: AutoParams): number {
  if (isNeutralCurve(curve)) return 0
  const max = Math.log(autoMaxGain(auto))
  return max > 0.001 ? clamp(Math.log(Math.max(1, curve.gain ?? 1)) / max) : 0
}
