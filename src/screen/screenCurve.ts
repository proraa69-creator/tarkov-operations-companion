/**
 * «Настройка экрана» (owner, 27.10.2026: «настройка экрана в игре… более глубокая, чем PostFX: по кривой, по основному
 * цвету… тёмные коридоры, ночные рейды сделать светлее»). A profile is turned into one table per colour channel: value
 * on screen → value sent to the monitor. The same table colours the before / after preview (src/screen/ScreenTuningPage)
 * and, in the PC app, becomes the display's gamma ramp (electron/screenTuning.ts) — the picture the player sees, never
 * the game: nothing is read from or written to the game process.
 *
 * Imports end in .js: the main process compiles this file too.
 */
import { autoFull, autoTarget, cleanAuto, composeTables, AUTO_BALANCED, AUTO_NIGHT, AUTO_SOFT, type AutoParams, type FrameStats } from './sceneAdapt.js'

export interface CurvePoint { x: number; y: number }

export type ChannelCurves = Partial<Record<'r' | 'g' | 'b', CurvePoint[]>>

export interface ScreenProfile {
  id: string
  name: string
  /** One of ours (cannot be changed or deleted, only copied). */
  builtIn?: boolean
  /** One of ours the player tuned by hand («Вернуть как было» brings our own back). */
  edited?: boolean
  /** A line under the name: where the preset helps. */
  note?: string
  /** Mid-tones: above 1 brighter, below 1 darker (0.5…2.5). */
  gamma: number
  /** Raises the dark tones and keeps black black (0…0.4). */
  shadows: number
  /** Below 0 softens the brightest tones: a lamp or the sky stays readable after the shadows are raised (−0.4…0.1). */
  highlights: number
  /** −0.5…0.5 around the middle grey. */
  contrast: number
  /** An even shift of every tone (−0.25…0.25). */
  brightness: number
  /** The main colour: −1 cold (blue) … 1 warm (yellow). */
  temperature: number
  /** −1 green … 1 magenta. */
  tint: number
  /** The master curve, 0…1 both ways; [] or two end points is a straight line. */
  curve: CurvePoint[]
  /** Optional curve per channel, after the master curve. */
  channels?: ChannelCurves
  /** NVIDIA «Цифровая интенсивность» in % (50 is the driver's default); undefined: not touched. */
  vibrance?: number
  /**
   * Filter «Убрать дымку в темноте», in screen steps (0…16): the black point. Rooms like the hideout have no true black —
   * their darkest tone is a haze about eight steps up; this many steps are taken off before the curve, so the haze is
   * not lifted into a grey veil over the whole screen (owner, 28.10.2026: «светло в глубине картинки, а не перед экраном»).
   */
  haze?: number
  /**
   * Filter «Убрать красно-бурый налёт» (0…1): red's black is moved down to green's. In Tarkov's dark scenes red sits
   * about three steps above green and blue, which any brightening turns brown or red.
   */
  cast?: number
  /**
   * «Естественный цвет» (0…1; owner, 11.11.2026: «картинка отдает зеленой. Нужно, чтобы можно было выставить в нейтральное
   * положение… не зеленый, не синий, там, не фиолетовый, а именно в натуральный цвет»): the three channels' tables drawn
   * towards their mean, so the preset changes the light and the darks but no colour — a grey stays grey whatever the main
   * colour, the tint, the red filter or the channel curves do. 1: the game's own colours; 0: as tuned.
   */
  neutral?: number
  /**
   * The zones of the curve, as in Lightroom (owner, 28.10.2026: «более тоньше настраивать»): −1…1 each, they lift or lower
   * one part of the tones and leave the others — shadows (steps 0…9), darks (9…34), lights (34…95), highlights (95…255).
   */
  zones?: Zones
  /**
   * An «Авто» preset (src/screen/sceneAdapt.ts): its tone follows the scene in the raid within these limits, on top of the
   * colour and filters above.
   */
  auto?: AutoParams
}

export interface Zones { shadows: number; darks: number; lights: number; highlights: number }
export const ZONE_NAMES = ['shadows', 'darks', 'lights', 'highlights'] as const

export const NEUTRAL: Omit<ScreenProfile, 'id' | 'name'> = {
  gamma: 1, shadows: 0, highlights: 0, contrast: 0, brightness: 0, temperature: 0, tint: 0, curve: [],
}

export const LIMITS = {
  gamma: [0.5, 2.5], shadows: [0, 0.4], highlights: [-0.4, 0.1], contrast: [-0.5, 0.5], brightness: [-0.25, 0.25],
  temperature: [-1, 1], tint: [-1, 1], vibrance: [0, 100], haze: [0, 16], cast: [0, 1], neutral: [0, 1], zone: [-1, 1],
} as const

/**
 * «Тени крупно»: a scale where the dark tones take as much room as the rest (a logarithm, as film curves are drawn). Tarkov
 * keeps nearly everything within 30 steps of black; on a straight scale those are a corner of the graph (owner,
 * 28.10.2026: «кривая работает снизу в углу, где неудобно, сильно резко, а наверху практически не работает»). Half the
 * width is steps 0…34. The curve editor draws on it and the zones split on it.
 */
const SHADOW_KNEE = 6 / 255
const SHADOW_SPAN = Math.log(1 + 1 / SHADOW_KNEE)
export const toShadowScale = (value: number) => Math.log(1 + clamp(value) / SHADOW_KNEE) / SHADOW_SPAN
export const fromShadowScale = (place: number) => clamp((Math.exp(clamp(place) * SHADOW_SPAN) - 1) * SHADOW_KNEE)

/** How much of a zone a tone at this place (on the shadow scale) takes: a tent over the zone, nothing at black and white. */
function zoneWeight(zone: number, place: number) {
  const centre = 0.125 + zone * 0.25
  const edge = Math.min(1, place / 0.04, (1 - place) / 0.04)
  return Math.max(0, 1 - Math.abs(place - centre) / 0.25) * Math.max(0, edge)
}

/** How many steps red's black sits above the others in the game's dark scenes (filter «Убрать красно-бурый налёт»). */
const RED_ABOVE_BLACK = 3

const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, Number.isFinite(value) ? value : 0))

/**
 * A smooth curve through the points that never overshoots between them (monotone cubic, Fritsch–Carlson): a rising set of
 * points gives a rising curve, so no tone ever turns darker than a darker one.
 */
export function curveFunction(points: readonly CurvePoint[] | undefined): (x: number) => number {
  const sorted = [...(points ?? [])]
    .filter((point) => Number.isFinite(point.x) && Number.isFinite(point.y))
    .map((point) => ({ x: clamp(point.x), y: clamp(point.y) }))
    .sort((a, b) => a.x - b.x)
    .filter((point, index, all) => index === 0 || point.x - all[index - 1]!.x > 1e-4)
  if (!sorted.length || sorted[0]!.x > 0) sorted.unshift({ x: 0, y: sorted.length ? Math.min(sorted[0]!.y, 0) : 0 })
  if (sorted[sorted.length - 1]!.x < 1) sorted.push({ x: 1, y: Math.max(sorted[sorted.length - 1]!.y, 1) })
  if (sorted.length === 2 && sorted[0]!.y === 0 && sorted[1]!.y === 1) return (x) => clamp(x)
  const n = sorted.length
  const xs = sorted.map((point) => point.x), ys = sorted.map((point) => point.y)
  const slopes = xs.slice(0, -1).map((x, index) => (ys[index + 1]! - ys[index]!) / (xs[index + 1]! - x))
  const tangents = xs.map((_, index) => {
    if (index === 0) return slopes[0]!
    if (index === n - 1) return slopes[n - 2]!
    const before = slopes[index - 1]!, after = slopes[index]!
    return before * after <= 0 ? 0 : (before + after) / 2
  })
  for (let index = 0; index < n - 1; index += 1) {
    const slope = slopes[index]!
    if (slope === 0) { tangents[index] = 0; tangents[index + 1] = 0; continue }
    const a = tangents[index]! / slope, b = tangents[index + 1]! / slope
    const length = a * a + b * b
    if (length > 9) {
      const scale = 3 / Math.sqrt(length)
      tangents[index] = scale * a * slope
      tangents[index + 1] = scale * b * slope
    }
  }
  return (value) => {
    const x = clamp(value)
    let index = 0
    while (index < n - 2 && x > xs[index + 1]!) index += 1
    const h = xs[index + 1]! - xs[index]!
    const t = (x - xs[index]!) / h
    const t2 = t * t, t3 = t2 * t
    return clamp((2 * t3 - 3 * t2 + 1) * ys[index]! + (t3 - 2 * t2 + t) * h * tangents[index]! + (-2 * t3 + 3 * t2) * ys[index + 1]! + (t3 - t2) * h * tangents[index + 1]!)
  }
}

/** The tone part of a profile (every channel alike), 0…1 → 0…1. */
export function toneFunction(profile: Omit<ScreenProfile, 'id' | 'name'>): (x: number) => number {
  const gamma = clamp(profile.gamma || 1, LIMITS.gamma[0], LIMITS.gamma[1])
  const shadows = clamp(profile.shadows, LIMITS.shadows[0], LIMITS.shadows[1])
  const highlights = clamp(profile.highlights, LIMITS.highlights[0], LIMITS.highlights[1])
  const contrast = clamp(profile.contrast, LIMITS.contrast[0], LIMITS.contrast[1])
  const brightness = clamp(profile.brightness, LIMITS.brightness[0], LIMITS.brightness[1])
  const curve = curveFunction(profile.curve)
  return (input) => {
    let x = Math.pow(clamp(input), 1 / gamma)
    // A bump over the dark third (0 stays 0): what is in a dark corner shows, black stays black.
    x += shadows * 4 * x * (1 - x) * (1 - x)
    // Above 0.7: pulled towards 1 or pushed down, so raised shadows do not burn out a window or the sky.
    if (x > 0.7) x = 0.7 + (x - 0.7) * (1 + highlights)
    x = (x - 0.5) * (1 + contrast) + 0.5 + brightness
    return curve(clamp(x))
  }
}

export interface ScreenTables {
  /** 256 values per channel, 0…1, never falling. */
  r: Float64Array
  g: Float64Array
  b: Float64Array
}

/**
 * The profile as three tables of 256 steps (red, green, blue). An «Авто» preset's tone is the one it gives a frame with
 * these `stats` (the raid now, or the preview's picture); without a frame, its full strength.
 */
export function screenTables(profile: Omit<ScreenProfile, 'id' | 'name'>, stats?: FrameStats | null): ScreenTables {
  if (profile.auto) {
    const { auto, ...rest } = profile
    return composeTables(screenTables(rest), stats ? autoTarget(stats, auto) : autoFull(auto))
  }
  const tone = toneFunction(profile)
  const temperature = clamp(profile.temperature, -1, 1), tint = clamp(profile.tint, -1, 1)
  // The main colour as a white balance: warm adds red and takes blue, tint takes green (magenta) or adds it.
  const gains = {
    r: 1 + 0.12 * Math.max(temperature, 0) - 0.04 * Math.max(-temperature, 0) + 0.03 * Math.max(tint, 0),
    g: 1 - 0.08 * Math.max(tint, 0) + 0.06 * Math.max(-tint, 0) + 0.02 * Math.max(temperature, 0),
    b: 1 - 0.14 * Math.max(temperature, 0) + 0.12 * Math.max(-temperature, 0) + 0.03 * Math.max(tint, 0),
  }
  const scale = Math.max(gains.r, gains.g, gains.b)
  const haze = clamp(profile.haze ?? 0, LIMITS.haze[0], LIMITS.haze[1])
  const shift = { r: RED_ABOVE_BLACK * clamp(profile.cast ?? 0), g: 0, b: 0 }
  const zones = profile.zones && ZONE_NAMES.some((name) => profile.zones![name]) ? profile.zones : null
  const build = (channel: 'r' | 'g' | 'b') => {
    const own = curveFunction(profile.channels?.[channel])
    const table = new Float64Array(256)
    let previous = 0
    for (let index = 0; index < 256; index += 1) {
      // The filters first, on the step as the game drew it: red's black down to the others', then the haze taken off.
      const unshifted = Math.min(255, Math.max(0, (index - shift[channel]) / (255 - shift[channel]) * 255))
      const step = Math.max(0, (unshifted - haze) / (255 - haze) * 255)
      let toned = own(tone(step / 255))
      if (zones) {
        // The zones move the tone on the shadow scale, by where the step sits on it (the input, as in Lightroom).
        const place = toShadowScale(step / 255)
        const shift = ZONE_NAMES.reduce((sum, name, zone) => sum + zones[name] * zoneWeight(zone, place), 0) * 0.16
        toned = fromShadowScale(toShadowScale(toned) + shift)
      }
      const value = clamp(toned * gains[channel] / scale)
      previous = Math.max(previous, value)
      table[index] = previous
    }
    return table
  }
  const tables = { r: build('r'), g: build('g'), b: build('b') }
  const neutral = clamp(profile.neutral ?? 0)
  if (!neutral) return tables
  // «Естественный цвет»: each step of every channel towards the three's mean (each stays rising: the mean of rising tables rises).
  for (let index = 0; index < 256; index += 1) {
    const mean = (tables.r[index]! + tables.g[index]! + tables.b[index]!) / 3
    for (const channel of ['r', 'g', 'b'] as const) tables[channel][index] = tables[channel][index]! + (mean - tables[channel][index]!) * neutral
  }
  return tables
}

/** The tables for a picture: 0…255 per channel. */
export function byteTables(tables: ScreenTables) {
  const bytes = (table: Float64Array) => Uint8ClampedArray.from(table, (value) => Math.round(value * 255))
  return { r: bytes(tables.r), g: bytes(tables.g), b: bytes(tables.b) }
}

/** The tables as a Windows gamma ramp: 3 × 256 WORD values (red, then green, then blue). */
export function gammaRamp(tables: ScreenTables): Uint16Array {
  const ramp = new Uint16Array(768)
  ;(['r', 'g', 'b'] as const).forEach((channel, offset) => {
    for (let index = 0; index < 256; index += 1) ramp[offset * 256 + index] = Math.round(tables[channel][index]! * 65535)
  })
  return ramp
}

/** `amount` of the way from the straight line to the tables (Windows refuses ramps far from it on some systems). */
export function weakerTables(tables: ScreenTables, amount: number): ScreenTables {
  const k = clamp(amount)
  const mix = (table: Float64Array) => Float64Array.from(table, (value, index) => index / 255 + (value - index / 255) * k)
  return { r: mix(tables.r), g: mix(tables.g), b: mix(tables.b) }
}

/** Whether the profile changes nothing on the screen. */
export function isNeutral(profile: Omit<ScreenProfile, 'id' | 'name'>) {
  if (profile.auto) return false
  const tables = screenTables(profile)
  return (['r', 'g', 'b'] as const).every((channel) => tables[channel].every((value, index) => Math.abs(value - index / 255) < 0.5 / 255))
}

/** Colours a picture's pixels (RGBA, in place) with the tables. */
export function applyTables(pixels: Uint8ClampedArray | Uint8Array, tables: ReturnType<typeof byteTables>) {
  for (let index = 0; index < pixels.length; index += 4) {
    pixels[index] = tables.r[pixels[index]!]!
    pixels[index + 1] = tables.g[pixels[index + 1]!]!
    pixels[index + 2] = tables.b[pixels[index + 2]!]!
  }
  return pixels
}

/** Curve points written in screen steps 0…255, as an image editor shows them. */
const steps = (pairs: Array<[number, number]>): CurvePoint[] => pairs.map(([x, y]) => ({ x: x / 255, y: y / 255 }))

/**
 * The look of the owner's example (28.10.2026, a video of a «подбор пресета ИИ» tool: a nearly black garage becomes a
 * lit one, «как днём»): measured frame against frame, its dark tones rise like a camera's exposure — a logarithm from
 * black, steep for the first steps and gently flattening, the black itself not lifted into a grey veil, the brightest
 * tones held a little. `knee`: the steps where the rise starts to flatten (smaller — stronger, «как днём» is 2);
 * `top`: where white lands.
 */
const EXPOSURE_STEPS = [1, 2, 3, 5, 8, 12, 18, 28, 45, 70, 110, 170]

export function exposureCurve(knee: number, top = 255): CurvePoint[] {
  const rise = (step: number) => top * Math.log(1 + step / knee) / Math.log(1 + 255 / knee)
  return steps([[0, 0], ...EXPOSURE_STEPS.map((step): [number, number] => [step, Math.round(rise(step))]), [255, top]])
}

/**
 * Our presets: the five the owner tuned by hand in the app and kept (28.10.2026: «я сохранил пресеты… 1, 2, 3, 4, 5
 * пресетов и один стандартный»; checked again the same night), as saved in the owner's screen-tuning.json, after «Без изменений». The rest of the
 * earlier set went: players make their own («Добавить новый пресет»). Named by number since 15.11.2026 (owner: «переименуй все
 * пресеты. Пресет 1, пресет 2, 3 и так далее»); «Без изменений» stays the standard one.
 */
export const BUILT_IN_PRESETS: ScreenProfile[] = [
  { id: 'builtin-off', name: 'Без изменений', builtIn: true, note: 'Экран как есть', ...NEUTRAL },
  {
    id: 'builtin-owner-full-dark', name: 'Пресет 1', builtIn: true, note: 'Ночные рейды на Таможне',
    ...NEUTRAL, highlights: -0.04, brightness: -0.005, haze: 3, vibrance: 51,
    curve: [
      { x: 0, y: 0 }, { x: 0.02, y: 0.1511 }, { x: 0.0909, y: 0.2936 }, { x: 0.6364, y: 0.6814 }, { x: 1, y: 1 },
    ],
  },
  {
    id: 'builtin-owner-bright-room', name: 'Пресет 2', builtIn: true, note: 'Убежище, подвалы, бункеры, Лаборатория',
    ...NEUTRAL, gamma: 1.04, contrast: 0.02, haze: 3, vibrance: 56,
    curve: [
      { x: 0, y: 0.086 }, { x: 0.0078, y: 0.1412 }, { x: 0.0118, y: 0.1882 }, { x: 0.0196, y: 0.2588 }, { x: 0.0314, y: 0.3333 },
      { x: 0.0471, y: 0.4 }, { x: 0.0706, y: 0.4745 }, { x: 0.1098, y: 0.5569 }, { x: 0.1765, y: 0.651 }, { x: 0.2909, y: 0.736 },
      { x: 0.4314, y: 0.8275 }, { x: 0.6667, y: 0.9176 }, { x: 1, y: 1 },
    ],
  },
  {
    id: 'builtin-owner-bright', name: 'Пресет 3', builtIn: true, note: 'Ярче вся картинка, мягкий контраст',
    ...NEUTRAL, gamma: 1.82, shadows: 0.36, highlights: -0.04, contrast: 0.14, brightness: -0.02, haze: 4, vibrance: 60,
    curve: [
      { x: 0, y: 0 }, { x: 0.2576, y: 0.2678 }, { x: 0.5242, y: 0.5587 }, { x: 1, y: 1 },
    ],
  },
  {
    id: 'builtin-daylight', name: 'Пресет 4', builtIn: true, note: 'Ночь и сумерки на улице: светло и видно',
    ...NEUTRAL, contrast: 0.05,
    curve: [
      { x: 0, y: 0 }, { x: 0.0039, y: 0.0824 }, { x: 0.0078, y: 0.1412 }, { x: 0.0118, y: 0.1882 }, { x: 0.0196, y: 0.2588 },
      { x: 0.0314, y: 0.3333 }, { x: 0.0471, y: 0.4 }, { x: 0.0706, y: 0.4745 }, { x: 0.1098, y: 0.5569 }, { x: 0.1765, y: 0.651 },
      { x: 0.2745, y: 0.7373 }, { x: 0.4314, y: 0.8275 }, { x: 0.6667, y: 0.9176 }, { x: 1, y: 1 },
    ],
  },
  {
    id: 'builtin-daylight-rooms', name: 'Пресет 5', builtIn: true, note: 'Убежище, подвалы, бункеры, Лаборатория',
    ...NEUTRAL, gamma: 1.04, contrast: 0.02, haze: 5, cast: 0.25, vibrance: 67,
    curve: [
      { x: 0, y: 0.086 }, { x: 0.0078, y: 0.1412 }, { x: 0.0118, y: 0.1882 }, { x: 0.0196, y: 0.2588 }, { x: 0.0314, y: 0.3333 },
      { x: 0.0471, y: 0.4 }, { x: 0.0706, y: 0.4745 }, { x: 0.1098, y: 0.5569 }, { x: 0.1765, y: 0.651 }, { x: 0.2727, y: 0.7527 },
      { x: 0.4314, y: 0.8275 }, { x: 0.6667, y: 0.9176 }, { x: 1, y: 1 },
    ],
  },
  /**
   * «Ярко и чисто» (owner, 08.11.2026, two samples: «Без шума, без искажений… пробуй, тестируй и обучайся, чтобы результат был
   * таким»). Fitted to the samples' tones over 52 daytime frames of the owner's own screenshots (their histogram matched to
   * the samples'), then held so the picture stays clean: no step of the screen grows by more than 2.3 steps (the shadows'
   * noise and banding are not pulled up; the presets above go up to 20 near black), the bright third keeps its contrast
   * (no washed-out sky or walls), colours as they are with a little more vibrance. The samples' crisp edges are local
   * processing a colour table cannot do.
   */
  {
    id: 'builtin-bright-clean', name: 'Пресет 6', builtIn: true, note: 'Светло, живые цвета, без шума в тенях',
    ...NEUTRAL, vibrance: 62,
    curve: [
      { x: 0, y: 0.012 }, { x: 0.01, y: 0.022 }, { x: 0.025, y: 0.045 }, { x: 0.05, y: 0.1 }, { x: 0.08, y: 0.165 }, { x: 0.12, y: 0.25 },
      { x: 0.17, y: 0.34 }, { x: 0.24, y: 0.45 }, { x: 0.33, y: 0.56 }, { x: 0.45, y: 0.68 }, { x: 0.6, y: 0.8 }, { x: 0.8, y: 0.91 }, { x: 1, y: 0.98 },
    ],
  },
  /**
   * Night and day (owner, 03.12.2026: «сделай 4 разных пресета ночных… так, чтобы было видно ночью хорошо», «без пересветов,
   * без сильной контрастности… без изменения цвета оригинального», «пресеты под дневные рейды… чуть-чуть более насыщенные»).
   * Tuned on a night-to-day series of Customs frames from the game (E:/SPT-photo/presets): the game's night haze (six steps
   * over black) taken off, the dark lifted ×3, ×5, ×8, ×12 with g·x/(1+(g−1)·x) — every channel alike, so the colours stay
   * the game's, and lamps and the sky never reach white. The day ones change little: a touch of life in the colours.
   */
  { id: 'builtin-night-1', name: 'Ночь 1', builtIn: true, note: 'Ночь: мягко, ближе к игре', ...NEUTRAL, haze: 3, vibrance: 52,
    curve: [{ x: 0, y: 0 }, { x: 0.004, y: 0.0119 }, { x: 0.008, y: 0.0236 }, { x: 0.015, y: 0.0437 }, { x: 0.025, y: 0.0714 }, { x: 0.04, y: 0.1111 }, { x: 0.06, y: 0.1607 }, { x: 0.09, y: 0.2288 }, { x: 0.13, y: 0.3095 }, { x: 0.19, y: 0.413 }, { x: 0.27, y: 0.526 }, { x: 0.38, y: 0.6477 }, { x: 0.52, y: 0.7647 }, { x: 0.7, y: 0.875 }, { x: 0.85, y: 0.9444 }, { x: 1, y: 1 }] },
  { id: 'builtin-night-2', name: 'Ночь 2', builtIn: true, note: 'Ночь: светлее, цвета как в игре', ...NEUTRAL, haze: 4, vibrance: 53,
    curve: [{ x: 0, y: 0 }, { x: 0.004, y: 0.0197 }, { x: 0.008, y: 0.0388 }, { x: 0.015, y: 0.0708 }, { x: 0.025, y: 0.1136 }, { x: 0.04, y: 0.1724 }, { x: 0.06, y: 0.2419 }, { x: 0.09, y: 0.3309 }, { x: 0.13, y: 0.4276 }, { x: 0.19, y: 0.5398 }, { x: 0.27, y: 0.649 }, { x: 0.38, y: 0.754 }, { x: 0.52, y: 0.8442 }, { x: 0.7, y: 0.9211 }, { x: 0.85, y: 0.9659 }, { x: 1, y: 1 }] },
  { id: 'builtin-night-3', name: 'Ночь 3', builtIn: true, note: 'Тёмная ночь: видно далеко', ...NEUTRAL, haze: 5, vibrance: 54,
    curve: [{ x: 0, y: 0 }, { x: 0.004, y: 0.0311 }, { x: 0.008, y: 0.0606 }, { x: 0.015, y: 0.1086 }, { x: 0.025, y: 0.1702 }, { x: 0.04, y: 0.25 }, { x: 0.06, y: 0.338 }, { x: 0.09, y: 0.4417 }, { x: 0.13, y: 0.5445 }, { x: 0.19, y: 0.6524 }, { x: 0.27, y: 0.7474 }, { x: 0.38, y: 0.8306 }, { x: 0.52, y: 0.8966 }, { x: 0.7, y: 0.9492 }, { x: 0.85, y: 0.9784 }, { x: 1, y: 1 }] },
  { id: 'builtin-night-4', name: 'Ночь 4', builtIn: true, note: 'Самая тёмная ночь и помещения', ...NEUTRAL, haze: 5, vibrance: 55,
    curve: [{ x: 0, y: 0 }, { x: 0.004, y: 0.046 }, { x: 0.008, y: 0.0882 }, { x: 0.015, y: 0.1545 }, { x: 0.025, y: 0.2353 }, { x: 0.04, y: 0.3333 }, { x: 0.06, y: 0.4337 }, { x: 0.09, y: 0.5427 }, { x: 0.13, y: 0.642 }, { x: 0.19, y: 0.7379 }, { x: 0.27, y: 0.8161 }, { x: 0.38, y: 0.8803 }, { x: 0.52, y: 0.9286 }, { x: 0.7, y: 0.9655 }, { x: 0.85, y: 0.9855 }, { x: 1, y: 1 }] },
  { id: 'builtin-day-1', name: 'День 1', builtIn: true, note: 'День: чуть живее цвета', ...NEUTRAL, vibrance: 57,
    curve: [{ x: 0, y: 0 }, { x: 0.03, y: 0.034 }, { x: 0.08, y: 0.0868 }, { x: 0.15, y: 0.1587 }, { x: 0.25, y: 0.2607 }, { x: 0.37, y: 0.3838 }, { x: 0.5, y: 0.5174 }, { x: 0.63, y: 0.649 }, { x: 0.75, y: 0.7667 }, { x: 0.86, y: 0.8709 }, { x: 0.94, y: 0.945 }, { x: 1, y: 1 }] },
  { id: 'builtin-day-2', name: 'День 2', builtIn: true, note: 'День: насыщенно', ...NEUTRAL, vibrance: 61,
    curve: [{ x: 0, y: 0 }, { x: 0.03, y: 0.0362 }, { x: 0.08, y: 0.0901 }, { x: 0.15, y: 0.1628 }, { x: 0.25, y: 0.2661 }, { x: 0.37, y: 0.3916 }, { x: 0.5, y: 0.5282 }, { x: 0.63, y: 0.661 }, { x: 0.75, y: 0.7772 }, { x: 0.86, y: 0.8778 }, { x: 0.94, y: 0.9481 }, { x: 1, y: 1 }] },
  { id: 'builtin-day-3', name: 'День 3', builtIn: true, note: 'День: светлее в тенях и комнатах', ...NEUTRAL, haze: 2, vibrance: 57,
    curve: [{ x: 0, y: 0 }, { x: 0.004, y: 0.0064 }, { x: 0.008, y: 0.0127 }, { x: 0.015, y: 0.0238 }, { x: 0.025, y: 0.0394 }, { x: 0.04, y: 0.0625 }, { x: 0.06, y: 0.0927 }, { x: 0.09, y: 0.1366 }, { x: 0.13, y: 0.1929 }, { x: 0.19, y: 0.2729 }, { x: 0.27, y: 0.3718 }, { x: 0.38, y: 0.4951 }, { x: 0.52, y: 0.6341 }, { x: 0.7, y: 0.7887 }, { x: 0.85, y: 0.9007 }, { x: 1, y: 1 }] },
  // «Авто» (owner, 03.12.2026): the tone follows the scene in the raid (src/screen/sceneAdapt.ts)
  { id: 'builtin-auto-balanced', name: 'Авто', builtIn: true, note: 'Сам подстраивается под сцену', ...NEUTRAL, auto: AUTO_BALANCED, vibrance: 62 },
  { id: 'builtin-auto-night', name: 'Авто: ночь', builtIn: true, note: 'Сильнее в темноте и ночью', ...NEUTRAL, auto: AUTO_NIGHT, vibrance: 58 },
  { id: 'builtin-auto-soft', name: 'Авто: мягко', builtIn: true, note: 'Слабее, ближе к игре', ...NEUTRAL, auto: AUTO_SOFT, vibrance: 56 },
]

/** A profile read from storage or a page: every field in its range, unknown fields dropped. Null when it is not one. */
export function cleanProfile(value: unknown): ScreenProfile | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  const id = typeof raw.id === 'string' ? raw.id.trim().slice(0, 64) : ''
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 48) : ''
  if (!id || !name) return null
  const number = (key: keyof typeof LIMITS, fallback: number) => {
    const found = Number(raw[key])
    return Number.isFinite(found) ? clamp(found, LIMITS[key][0], LIMITS[key][1]) : fallback
  }
  const points = (list: unknown) => Array.isArray(list)
    ? list.slice(0, 16).map((point) => ({ x: clamp(Number((point as CurvePoint)?.x)), y: clamp(Number((point as CurvePoint)?.y)) }))
    : []
  const channels: ChannelCurves = {}
  const rawChannels = raw.channels && typeof raw.channels === 'object' ? raw.channels as Record<string, unknown> : {}
  for (const channel of ['r', 'g', 'b'] as const) if (Array.isArray(rawChannels[channel]) && (rawChannels[channel] as unknown[]).length) channels[channel] = points(rawChannels[channel])
  const vibrance = raw.vibrance === undefined || raw.vibrance === null ? undefined : number('vibrance', 50)
  return {
    id, name,
    ...(typeof raw.note === 'string' && raw.note.trim() ? { note: raw.note.trim().slice(0, 80) } : {}),
    gamma: number('gamma', 1), shadows: number('shadows', 0), highlights: number('highlights', 0), contrast: number('contrast', 0),
    brightness: number('brightness', 0), temperature: number('temperature', 0), tint: number('tint', 0),
    curve: points(raw.curve),
    ...(Object.keys(channels).length ? { channels } : {}),
    ...(vibrance === undefined ? {} : { vibrance }),
    ...(number('haze', 0) ? { haze: Math.round(number('haze', 0)) } : {}),
    ...(number('cast', 0) ? { cast: number('cast', 0) } : {}),
    ...(number('neutral', 0) ? { neutral: number('neutral', 0) } : {}),
    ...cleanZones(raw.zones),
    ...(raw.auto ? { auto: cleanAuto(raw.auto) ?? undefined } : {}),
  }
}

function cleanZones(value: unknown): { zones?: Zones } {
  if (!value || typeof value !== 'object') return {}
  const raw = value as Record<string, unknown>
  const zones = Object.fromEntries(ZONE_NAMES.map((name) => [name, clamp(Number(raw[name]) || 0, LIMITS.zone[0], LIMITS.zone[1])])) as unknown as Zones
  return ZONE_NAMES.some((name) => zones[name]) ? { zones } : {}
}
