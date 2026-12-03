import { BUILT_IN_PRESETS, cleanProfile, gammaRamp, weakerTables, type ScreenProfile, type ScreenTables } from '../../src/screen/screenCurve.js'
import { cleanZone, DEFAULT_ZONE, type SceneZone } from '../../src/screen/sceneAdapt.js'

/**
 * What «Настройка экрана» keeps (screen-tuning.json in the app's data folder): the player's own presets, the chosen one,
 * whether it is on, the monitor, and the player's names for our presets and the ones of ours taken off the list. Our
 * presets live in the code (src/screen/screenCurve.ts BUILT_IN_PRESETS).
 */
export interface ScreenTuningSettings {
  presets: ScreenProfile[]
  activeId: string
  enabled: boolean
  /**
   * The preset comes back on by itself when the app starts (owner, 02.12.2026: «по умолчанию пресеты не должны включаться сами…
   * Сделай настройку автовключения»). Off by default: each start begins with the preset off, as the player switches it on.
   */
  autoOn: boolean
  /**
   * The monitor the preset goes on («\\.\DISPLAY2»); '' — the one the game is on. Either way only while the game is on
   * that monitor and not covered (owner, 27.10.2026: «рабочий стол не должен применять этот пресет… только в игру»).
   */
  display: string
  /**
   * Keys (Electron accelerators: «F8», «Alt+F9»; '' — not set, the default) the player binds (owner, 28.10.2026): one turns
   * the chosen preset on and off from the game, the other moves to the next preset in the list.
   */
  hotkey: string
  cycleKey: string
  /**
   * A key of its own for any preset, by id (owner, 03.12.2026: «чтобы каждый пресет можно было поставить, забиндить кнопку
   * любую. Прямо возле каждого пресета»): the press puts that preset on; pressed again while it is on, turns it off.
   */
  presetKeys: Record<string, string>
  /**
   * Our presets as the player changed them, by id: a new name, taken off the list, or tuned by hand (owner, 28.10.2026:
   * «возможность редактировать штатные стандартные пресеты») — the profile replaces our curve, sliders and filters.
   */
  builtIns: Record<string, BuiltInChange>
  /**
   * The player's order of the list, by id (report 179, owner 17.11.2026: «по зажатию блока с пресетом можно перенести вверх
   * или вниз»); [] — ours first, then the player's own. A preset not in it (new, or one of ours put back) goes at the end.
   */
  order: string[]
  /** «Подстройка под сцену» (src/screen/sceneAdapt.ts, owner 03.12.2026). */
  scene: SceneSettings
  /**
   * With HDR (or Windows' automatic colour management) on, the preset goes through Windows colour profiles made once for
   * the monitor («Настроить HDR»), as Windows refuses a gamma ramp then (report 223). On by default; it works only once
   * the profiles are made.
   */
  hdr: boolean
}

export interface SceneSettings {
  /** «Не менять днём»: a bright daytime scene shows the game's own picture. */
  daylightOff: boolean
  /** «Пауза в инвентаре»: the picture stands still while the inventory is open in a raid. */
  pauseInventory: boolean
  /** The measured part of the screen (margins). */
  zone: SceneZone
  /** How many times a second the screen is measured, 1…8. */
  rate: number
}

export const DEFAULT_SCENE: SceneSettings = { daylightOff: false, pauseInventory: true, zone: DEFAULT_ZONE, rate: 4 }

export function cleanScene(value: unknown): SceneSettings {
  const raw = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  const rate = Math.round(Number(raw.rate))
  return {
    daylightOff: raw.daylightOff === true,
    pauseInventory: raw.pauseInventory !== false,
    zone: cleanZone(raw.zone),
    rate: Number.isFinite(rate) ? Math.min(8, Math.max(1, rate)) : DEFAULT_SCENE.rate,
  }
}

export interface BuiltInChange {
  name?: string
  hidden?: boolean
  profile?: ScreenProfile
}

export const DEFAULT_SETTINGS: ScreenTuningSettings = { presets: [], activeId: 'builtin-daylight', enabled: false, autoOn: false, display: '', hotkey: '', cycleKey: '', presetKeys: {}, builtIns: {}, order: [], scene: DEFAULT_SCENE, hdr: true }

/** Modifiers and one key: «F8», «Ctrl+Shift+L», «Alt+Num5»… (what the page records, in Electron's accelerator spelling). */
const HOTKEY = /^(?:(?:Ctrl|Alt|Shift)\+){0,3}(?:F(?:[1-9]|1[0-9]|2[0-4])|[A-Z0-9]|num[0-9]|Insert|Delete|Home|End|PageUp|PageDown)$/

const NAMED_KEYS: Record<string, number> = { Insert: 0x2d, Delete: 0x2e, Home: 0x24, End: 0x23, PageUp: 0x21, PageDown: 0x22 }

export interface HotkeyKeys { vk: number; ctrl: boolean; alt: boolean; shift: boolean }

/** A recorded key as Windows virtual-key codes, for reading the key state (electron/screenTuning/index.ts); null: none. */
export function hotkeyKeys(hotkey: string): HotkeyKeys | null {
  if (!HOTKEY.test(hotkey)) return null
  const parts = hotkey.split('+')
  const key = parts.pop()!
  const vk = /^F\d+$/.test(key) ? 0x6f + Number(key.slice(1))
    : /^num\d$/.test(key) ? 0x60 + Number(key.slice(3))
      : NAMED_KEYS[key] ?? key.charCodeAt(0)
  return { vk, ctrl: parts.includes('Ctrl'), alt: parts.includes('Alt'), shift: parts.includes('Shift') }
}

export const MAX_PRESETS = 100

const isBuiltIn = (id: unknown) => BUILT_IN_PRESETS.some((preset) => preset.id === id)
const cleanName = (value: unknown) => typeof value === 'string' ? value.trim().slice(0, 48) : ''

/**
 * The names our presets had before they were numbered, in both languages. A tuned preset kept its name with the curve, so
 * such a stored name is not the player's own: it gives way to «Пресет N» (owner, 15.11.2026: «Если у людей пресеты не
 * переименованы, значит, они должны переименоваться… если… переименован уже… пусть остается его версия»).
 */
const STOCK_NAMES: Record<string, string[]> = {
  'builtin-owner-full-dark': ['Таможня ночь', 'Customs at night'],
  'builtin-owner-bright-room': ['Светло', 'Light'],
  'builtin-owner-bright': ['Светло и мягко', 'Light and soft'],
  'builtin-daylight': ['Как днём', 'Like daytime'],
  'builtin-daylight-rooms': ['Светлое помещение', 'A lit room'],
  'builtin-bright-clean': ['Ярко и чисто', 'Bright and clean'],
}
/** `name` is one of our preset's own names (its number in either language, or the one it had before): not the player's. */
function isStockName(id: string, name: string) {
  const preset = BUILT_IN_PRESETS.find((entry) => entry.id === id)
  if (!preset) return false
  const number = /^Пресет (\d+)$/.exec(preset.name)?.[1]
  return name === preset.name || (number !== undefined && name === `Preset ${number}`) || (STOCK_NAMES[id] ?? []).includes(name)
}

export function cleanSettings(value: unknown): ScreenTuningSettings {
  const raw = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  const seen = new Set<string>()
  const presets = (Array.isArray(raw.presets) ? raw.presets : [])
    .map(cleanProfile)
    .filter((preset): preset is ScreenProfile => Boolean(preset) && !isBuiltIn(preset!.id) && !seen.has(preset!.id) && Boolean(seen.add(preset!.id)))
    .slice(0, MAX_PRESETS)
  const builtIns: ScreenTuningSettings['builtIns'] = {}
  const rawBuiltIns = raw.builtIns && typeof raw.builtIns === 'object' ? raw.builtIns as Record<string, Record<string, unknown>> : {}
  for (const [id, entry] of Object.entries(rawBuiltIns)) {
    if (!isBuiltIn(id) || !entry || typeof entry !== 'object') continue
    const stored = cleanName(entry.name)
    const name = stored && !isStockName(id, stored) ? stored : ''
    const profile = entry.profile ? cleanProfile({ ...(entry.profile as object), id, name: 'x' }) : null
    if (name || entry.hidden === true || profile) builtIns[id] = { ...(name ? { name } : {}), ...(entry.hidden === true ? { hidden: true } : {}), ...(profile ? { profile } : {}) }
  }
  const display = typeof raw.display === 'string' && /^\\\\\.\\DISPLAY\d{1,2}$/.test(raw.display) ? raw.display : ''
  const key = (value: unknown) => typeof value === 'string' && HOTKEY.test(value) ? value : ''
  const hotkey = key(raw.hotkey)
  // One key, one job: the same key for both would turn on and switch at once.
  const cycleKey = key(raw.cycleKey) === hotkey ? '' : key(raw.cycleKey)
  const known = new Set([...BUILT_IN_PRESETS.map((preset) => preset.id), ...presets.map((preset) => preset.id)])
  const order = cleanOrder(raw.order, known)
  const result: ScreenTuningSettings = { presets, activeId: '', enabled: raw.enabled === true, autoOn: raw.autoOn === true, display, hotkey, cycleKey, presetKeys: {}, builtIns, order, scene: cleanScene(raw.scene), hdr: raw.hdr !== false }
  const ids = new Set(allPresets(result).map((preset) => preset.id))
  result.presetKeys = cleanPresetKeys(raw.presetKeys, ids, [hotkey, cycleKey])
  const fallback = allPresets(result)[0]?.id ?? BUILT_IN_PRESETS[0]!.id
  result.activeId = typeof raw.activeId === 'string' && ids.has(raw.activeId) ? raw.activeId : ids.has(DEFAULT_SETTINGS.activeId) ? DEFAULT_SETTINGS.activeId : fallback
  return result
}

/** Each preset's own key: presets on the list only, a valid key, each key for one job (not the two keys above, not twice). */
function cleanPresetKeys(value: unknown, ids: ReadonlySet<string>, taken: string[]): Record<string, string> {
  const raw = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
  const used = new Set(taken.filter(Boolean))
  const result: Record<string, string> = {}
  for (const [id, key] of Object.entries(raw)) {
    if (!ids.has(id) || typeof key !== 'string' || !HOTKEY.test(key) || used.has(key)) continue
    used.add(key)
    result[id] = key
  }
  return result
}

/**
 * A key given to one job takes it from any other: the toggle, the switch, another preset. `job` is 'hotkey', 'cycleKey'
 * or a preset's id.
 */
export function bindKey(settings: ScreenTuningSettings, job: string, key: string): ScreenTuningSettings {
  const clean = HOTKEY.test(key) ? key : ''
  const presetKeys = Object.fromEntries(Object.entries(settings.presetKeys).filter(([id, bound]) => id !== job && (!clean || bound !== clean)))
  const next = { ...settings, presetKeys, hotkey: clean && settings.hotkey === clean ? '' : settings.hotkey, cycleKey: clean && settings.cycleKey === clean ? '' : settings.cycleKey }
  if (job === 'hotkey' || job === 'cycleKey') return { ...next, [job]: clean }
  return clean ? { ...next, presetKeys: { ...presetKeys, [job]: clean } } : next
}

/** Ids that are presets, each once. */
function cleanOrder(value: unknown, known: ReadonlySet<string>): string[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  return value.filter((id): id is string => typeof id === 'string' && known.has(id) && !seen.has(id) && Boolean(seen.add(id)))
}

/**
 * The list the player sees: ours (as the player changed them, without the ones taken off), then the player's own — in the
 * player's order where he set one.
 */
export function allPresets(settings: ScreenTuningSettings): ScreenProfile[] {
  const ours = BUILT_IN_PRESETS
    .filter((preset) => !settings.builtIns[preset.id]?.hidden)
    .map((preset) => {
      const change = settings.builtIns[preset.id]
      if (!change) return preset
      const tuned = change.profile ? { ...change.profile, id: preset.id, builtIn: true, note: preset.note, edited: true } : preset
      return { ...tuned, name: change.name ?? preset.name }
    })
  const list = [...ours, ...settings.presets]
  const order = settings.order ?? []
  if (!order.length) return list
  const place = new Map(order.map((id, index) => [id, index]))
  return list
    .map((preset, index) => ({ preset, key: place.get(preset.id) ?? order.length + index }))
    .sort((a, b) => a.key - b.key)
    .map((entry) => entry.preset)
}

/** The list in a new order (the ids the page sends, top to bottom); an id that is not a preset is ignored. */
export function reorderPresets(settings: ScreenTuningSettings, ids: unknown): ScreenTuningSettings {
  const shown = allPresets(settings).map((preset) => preset.id)
  const order = cleanOrder(ids, new Set(shown))
  // whatever the page did not send keeps its place after the ones it did
  return { ...settings, order: [...order, ...shown.filter((id) => !order.includes(id))] }
}

export function activePreset(settings: ScreenTuningSettings): ScreenProfile {
  return allPresets(settings).find((preset) => preset.id === settings.activeId) ?? BUILT_IN_PRESETS[0]!
}

/**
 * Adds or replaces one of the player's presets; one of ours keeps its place in the list and takes the player's curve,
 * sliders, filters and name (its own come back with «Вернуть как было»).
 */
export function savePreset(settings: ScreenTuningSettings, value: unknown, newId: () => string): { settings: ScreenTuningSettings; preset: ScreenProfile } {
  const raw = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  if (isBuiltIn(raw.id)) {
    const id = String(raw.id)
    const profile = cleanProfile(raw)
    if (!profile) throw new Error('Укажите название пресета')
    // Saved under our own name: no name of the player's, so the preset keeps ours.
    const { name: _old, ...rest } = settings.builtIns[id] ?? {}
    const named = isStockName(id, profile.name) ? (_old && !isStockName(id, _old) ? { name: _old } : {}) : { name: profile.name }
    const next = { ...settings, builtIns: { ...settings.builtIns, [id]: { ...rest, ...named, profile } } }
    return { settings: next, preset: allPresets(next).find((preset) => preset.id === id) ?? profile }
  }
  const own = settings.presets.some((preset) => preset.id === raw.id)
  const preset = cleanProfile({ ...raw, id: own && !isBuiltIn(raw.id) ? raw.id : newId() })
  if (!preset) throw new Error('Укажите название пресета')
  const exists = settings.presets.some((entry) => entry.id === preset.id)
  if (!exists && settings.presets.length >= MAX_PRESETS) throw new Error(`Можно сохранить до ${MAX_PRESETS} своих пресетов`)
  const presets = exists ? settings.presets.map((entry) => entry.id === preset.id ? preset : entry) : [...settings.presets, preset]
  return { settings: { ...settings, presets }, preset }
}

/** A new name for any preset: ours keep their curve, only the name the player sees changes. */
export function renamePreset(settings: ScreenTuningSettings, id: string, name: unknown): ScreenTuningSettings {
  const clean = cleanName(name)
  if (!clean) throw new Error('Укажите название пресета')
  if (isBuiltIn(id)) return { ...settings, builtIns: { ...settings.builtIns, [id]: { ...settings.builtIns[id], name: clean } } }
  return { ...settings, presets: settings.presets.map((preset) => preset.id === id ? { ...preset, name: clean } : preset) }
}

/** The player's own is deleted; one of ours is taken off the list («Вернуть стандартные» brings it back). */
export function deletePreset(settings: ScreenTuningSettings, id: string): ScreenTuningSettings {
  const next = isBuiltIn(id)
    ? { ...settings, builtIns: { ...settings.builtIns, [id]: { ...settings.builtIns[id], hidden: true } } }
    : { ...settings, presets: settings.presets.filter((preset) => preset.id !== id), order: (settings.order ?? []).filter((entry) => entry !== id) }
  if (next.activeId !== id) return next
  return { ...next, activeId: allPresets(next)[0]?.id ?? BUILT_IN_PRESETS[0]!.id }
}

/** The preset after the chosen one in the list, round to the first (the «Сменить пресет» key). */
export function nextPresetId(settings: ScreenTuningSettings): string {
  const list = allPresets(settings)
  const index = list.findIndex((preset) => preset.id === settings.activeId)
  return list[(index + 1) % list.length]?.id ?? settings.activeId
}

/** One of ours as it came with the app: its own curve and name, back on the list. */
export function revertBuiltIn(settings: ScreenTuningSettings, id: string): ScreenTuningSettings {
  const builtIns = { ...settings.builtIns }
  delete builtIns[id]
  return { ...settings, builtIns }
}

/** Our presets back on the list under their own names. */
export function restoreBuiltIns(settings: ScreenTuningSettings): ScreenTuningSettings {
  return { ...settings, builtIns: {} }
}

/**
 * Our tables on top of the monitor's own ramp (a colour-calibrated monitor keeps its calibration): the monitor's table
 * is read at the value ours gives.
 */
export function composeRamp(tables: ScreenTables, original: Uint16Array | null): Uint16Array {
  const ours = gammaRamp(tables)
  if (!original || original.length !== 768) return ours
  const result = new Uint16Array(768)
  for (let channel = 0; channel < 3; channel += 1) {
    for (let index = 0; index < 256; index += 1) {
      const position = ours[channel * 256 + index]! / 65535 * 255
      const low = Math.floor(position), high = Math.min(255, low + 1), t = position - low
      result[channel * 256 + index] = Math.round(original[channel * 256 + low]! * (1 - t) + original[channel * 256 + high]! * t)
    }
  }
  return result
}

/** The strengths tried in turn when Windows refuses a ramp (it limits how far one may go from a straight line). */
export const STRENGTHS = [1, 0.85, 0.7, 0.55, 0.4, 0.25] as const

/** Writes the strongest ramp Windows accepts; the strength used, or 0 when every one was refused. */
export function writeStrongest(tables: ScreenTables, original: Uint16Array | null, write: (ramp: Uint16Array) => boolean): number {
  for (const strength of STRENGTHS) if (write(composeRamp(weakerTables(tables, strength), original))) return strength
  return 0
}

/**
 * How the chosen preset went the last time it was put on the game's screen: its name, the strength Windows let through
 * (0: Windows refused every ramp — HDR on, a driver's own colour filter) and when (report 223: a player with one monitor
 * sees the page only with the app in front, when the preset is off, so the page shows what happened in the raid).
 */
export interface RaidResult { name: string; strength: number; at: number }

/** The result kept after this tick: the preset just written (never the curve being tuned) replaces the one before. */
export function noteRaidResult(last: RaidResult | null, shown: { name: string; strength: number } | null, now: number): RaidResult | null {
  return shown ? { name: shown.name, strength: shown.strength, at: now } : last
}

/** A preset turned on by hand stays on the screen this long while the game's logs have not shown the raid yet. */
export const MANUAL_ON_MS = 10 * 60_000

/**
 * Whether the chosen preset is on the screen: turned on, and in a raid — or turned on by hand (the key, the switch, the
 * phone) a moment ago, before the logs see the raid (owner, 11.11.2026: «нажимаю, и только секунд через 10 оно включается»).
 */
export function presetShown(state: { enabled: boolean; raid: boolean; manualOnAt: number; now: number }) {
  return state.enabled && (state.raid || (state.manualOnAt > 0 && state.now - state.manualOnAt < MANUAL_ON_MS))
}

/**
 * The game's picture kept for the page's before / after preview is a copy of the whole game screen: on a 3440×1440 screen
 * 71 ms, 47 of them the main process's processor time, and Windows' compositor hands the frame back from the graphics card
 * for it (report 227, 25.11.2026: «игра фризит», a laptop). It was taken every 30 s while the game was shown, raids
 * included, for every player. Now:
 * - the player uses «Настройка экрана» (a preset on, a curve being tuned, the page opened since the start): every
 *   FRAME_IN_USE_MS, raids included — the preview shows a raid;
 * - otherwise: outside a raid only, every FRAME_IDLE_MS — the page still has a picture of the game when first opened.
 * «Снимок из игры» on the page copies the game at once, as before.
 */
export const FRAME_IN_USE_MS = 2 * 60_000
export const FRAME_IDLE_MS = 10 * 60_000

export function backgroundFrameDue(state: { inUse: boolean; raid: boolean; lastAt: number | null; now: number }) {
  const age = state.lastAt === null ? Infinity : state.now - state.lastAt
  if (state.inUse) return age >= FRAME_IN_USE_MS
  return !state.raid && age >= FRAME_IDLE_MS
}

/**
 * Games in exclusive full screen set their own ramp, so the preset's is written again every REWRITE_MS while it is on. A
 * gamma write makes some drivers reload the monitor's colour table, a hitch of its own (report 227): the ramp is read
 * first (GetDeviceGammaRamp, no change to anything) and written only when it is no longer the one the app wrote. A ramp
 * Windows refused at every strength (HDR, a driver's colour filter) is tried again every REFUSED_RETRY_MS, not every 4 s.
 */
export const REFUSED_RETRY_MS = 30_000

/** The same ramp: every value within one step (a driver may hand back what it was given rounded by one). */
export function sameRamp(a: Uint16Array | null | undefined, b: Uint16Array | null | undefined) {
  if (!a || !b || a.length !== b.length || !a.length) return false
  for (let index = 0; index < a.length; index += 1) if (Math.abs(a[index]! - b[index]!) > 1) return false
  return true
}

/**
 * A monitor's «own» ramp as read before the preset goes on, or a straight one in its place when what was read is a preset
 * left on the screen (owner, 03.12.2026: after a crash the preset stayed on, and the next run kept it as the monitor's
 * own). A lifted black is never a monitor's calibration: it is a preset. Straight: what Windows has without any.
 */
export function plausibleOriginal(ramp: Uint16Array | null): Uint16Array | null {
  if (!ramp || ramp.length !== 768) return ramp
  const lifted = [0, 256, 512].some((start) => ramp[start]! > 1300 || ramp[start + 16]! > 16 * 257 + 2600)
  return lifted ? straightRamp() : ramp
}

export function straightRamp(): Uint16Array {
  const ramp = new Uint16Array(768)
  for (let index = 0; index < 256; index += 1) ramp[index] = ramp[index + 256] = ramp[index + 512] = index * 257
  return ramp
}
