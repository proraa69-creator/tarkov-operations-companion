import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { readdir, readFile, stat, writeFile, rename } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { app, ipcMain, nativeImage, powerMonitor, shell, utilityProcess, type UtilityProcess } from 'electron'
import { cleanProfile, isNeutral, screenTables, weakerTables, type ScreenProfile, type ScreenTables } from '../../src/screen/screenCurve.js'
import { autoBankFraction, autoBankStep, BANK_COUNT, composeTables, SceneAdapter, type AdaptOptions, type FrameStats } from '../../src/screen/sceneAdapt.js'
import { captureScreenRegion, foregroundDisplayMode, foregroundGame, isVirtualKeyDown, visibleGameRect, wasVirtualKeyPressed } from '../experimental/win32.js'
import { bankFiles, bankName, bankReady, colorDisplays, colorFolder, currentDefault, presetBank, profilesAvailable, restoreDisplayProfile, setupScript, showStep, writeBank, type ColorDisplay } from './colorProfiles.js'
import { measure, type SceneJob, type SceneResult } from './sceneWorker.js'
import { appendStartLog } from '../startLog.js'
import { screenshotsFolder } from '../experimental/positionTracker.js'
import { displayAt, displayNames, gammaAvailable, readRamp, readVibrance, writeRamp, writeVibrance } from './display.js'
import { activePreset, allPresets, backgroundFrameDue, bindKey, presetShown, cleanSettings, DEFAULT_SETTINGS, deletePreset, hotkeyKeys, nextPresetId, noteRaidResult, plausibleOriginal, REFUSED_RETRY_MS, renamePreset, reorderPresets, restoreBuiltIns, revertBuiltIn, sameRamp, savePreset, writeStrongest, type RaidResult, type ScreenTuningSettings } from './state.js'
import { defaultRun, elevatedRunner, FIRST_STEPS, optimize, OPTIMIZE_ITEM_IDS, optimizeOpenTarget, optimizeStatus, parseOptimizeBackup, revert, type OptimizeBackup, type OptimizeItemId } from './optimizer.js'
import { readPcInfo, type PcInfo } from './pcInfo.js'
import { followGameFront } from '../gamePriority.js'
import { powershellExe, programFilesDirectory } from '../windowsSystem.js'

/**
 * «Настройка экрана» in the main process (owner, 27.10.2026). The chosen preset goes only into the game (owner: «рабочий
 * стол не должен применять этот пресет… только в игру Таркова»): it becomes the gamma ramp of the game's monitor (or the
 * one the player picked) only while the game's window is on it and not covered — the game in front, or uncovered on
 * another monitor beside this app. Covered, minimised or closed: that monitor is put back as it was. The page gets a
 * full-size, lossless picture of the game for its before / after preview, and the curve being edited is live in the game.
 * «Оптимизировать компьютер» lives here too (optimizer.ts).
 *
 * Every ramp the app wrote is put back when the game is not shown, the preset is turned off and the app closes — and,
 * after a crash, at the next start (screen-tuning-restore.json keeps the monitors' own ramps while ours is on).
 */

const settingsFile = () => join(app.getPath('userData'), 'screen-tuning.json')
const restoreFile = () => join(app.getPath('userData'), 'screen-tuning-restore.json')
const optimizeFile = () => join(app.getPath('userData'), 'pc-optimize-backup.json')

let settings: ScreenTuningSettings = DEFAULT_SETTINGS
let timer: NodeJS.Timeout | null = null
let keyTimer: NodeJS.Timeout | null = null
let sceneTimer: NodeJS.Timeout | null = null
/** Each monitor's own ramp from before the app changed it. */
const originals = new Map<string, Uint16Array | null>()
/** The ramp the app last wrote to each monitor: a rewrite is skipped while the monitor still has it (report 227). */
const written = new Map<string, Uint16Array>()
let originalVibrance: number | null | undefined
/** What is on the screen now. */
let applied: { key: string; displays: string[]; strength: number; at: number; vibrance: string } | null = null
/**
 * The curve being edited on the page, live in the game in place of the chosen preset (owner, 27.10.2026: «в режиме
 * реального времени в игре прям должно меняться»), until the page lets go or it runs out.
 */
let editing: { profile: ScreenProfile; until: number } | null = null
const EDITING_MS = 5 * 60_000
/**
 * The last picture of the game, at full size and lossless (owner, 27.10.2026: «не ухудшай качество скриншота»): the
 * pixels as copied; turned into a PNG only when the page asks, so a copy taken in the background costs no encoding. How
 * often it is taken: state.ts backgroundFrameDue (report 227).
 */
type Frame = { pixels: { data: Uint8Array; width: number; height: number }; at: number; source: 'game' }
let lastFrame: Frame | null = null
/** The page «Настройка экрана» was opened since the start: the player uses it, so its preview is kept fresh. */
let pageOpened = false
const TICK_MS = 500
/** Games in exclusive full screen set their own ramp: ours is written again this often while the game is shown. */
const REWRITE_MS = 4000
/** The game's picture on screen now (physical pixels), or null: not running, minimised or covered. */
let gameRect: ReturnType<typeof visibleGameRect> = null
let gameInFront = false
/** Whether the player is in a raid now (the game's logs, or its signs): main.ts. */
let inRaid: () => boolean = () => false
/** In a raid at the last look (for the page). */
let lastRaid = false
/** The chosen preset the last time it was on the game's screen, and whether Windows took it (noteRaidResult). */
let raidResult: RaidResult | null = null
/**
 * Turned on by hand (the key, the switch or the phone): on at once, not after the raid shows in the game's logs (owner,
 * 11.11.2026: «нажимаю, и только секунд через 10 оно включается… Я нажал на телефоне включить, и тут же оно включается на
 * компьютере»). The logs and the raid signals see a raid seconds after it starts; until then the press itself says the player
 * wants it. Held while the raid is still unseen, up to MANUAL_ON_MS; a raid ending by the logs ends it (never in the menus).
 */
let manualOnAt = 0
/** For the page: a key is never taken from other programs now, so none is «busy». */
const keysOk = { hotkey: true, cycleKey: true }
const KEY_POLL_MS = 40
/** Whether each key was down at the previous look: one press, one action. */
const keyWasDown: Record<string, boolean> = { hotkey: false, cycleKey: false }

function readJson(file: string): unknown {
  try { return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null } catch { return null }
}

async function writeJson(file: string, value: unknown) {
  const temporary = `${file}.tmp`
  await writeFile(temporary, JSON.stringify(value), 'utf8')
  await rename(temporary, file)
}

function saveSettings() {
  void writeJson(settingsFile(), settings).catch(() => {})
}

function rememberOriginals() {
  const value = Object.fromEntries([...originals].filter(([, ramp]) => ramp).map(([name, ramp]) => [name, Array.from(ramp!)]))
  // HDR monitors: their own colour profile, put back at the next start after a crash
  const profiles = Object.fromEntries([...hdrShown].map(([name, state]) => [name, state.previous]))
  try {
    if (Object.keys(value).length || originalVibrance != null || Object.keys(profiles).length) {
      // a crash: the screen is put back at the next start (restoreLeftovers). No hidden PowerShell waits for the crash any more:
      // antiviruses took it for a trojan and ended it, the app with it, as a preset was switched on (a player, 04.12.2026)
      writeFileSync(restoreFile(), JSON.stringify({ ramps: value, vibrance: originalVibrance ?? null, profiles }))
    }
  } catch { /* the next start just finds nothing to restore */ }
}

/** A ramp left on the screen by a copy that did not close properly. */
function restoreLeftovers() {
  const saved = readJson(restoreFile()) as { ramps?: Record<string, number[]>; vibrance?: number | null; profiles?: Record<string, string | null> } | null
  if (!saved) return
  for (const [name, previous] of Object.entries(saved.profiles ?? {})) {
    const display = colorDisplays().find((entry) => entry.source.toUpperCase() === name.toUpperCase())
    if (display) restoreDisplayProfile(display, typeof previous === 'string' ? previous : null)
  }
  for (const [name, values] of Object.entries(saved.ramps ?? {})) {
    if (Array.isArray(values) && values.length === 768) writeRamp(name, Uint16Array.from(values))
  }
  if (typeof saved.vibrance === 'number') writeVibrance(saved.vibrance)
  try { unlinkSync(restoreFile()) } catch { /* gone */ }
}

function restoreDisplay(name: string) {
  const original = originals.get(name)
  if (original) writeRamp(name, original)
  originals.delete(name)
  written.delete(name)
}

function restoreAll() {
  restoreHdr()
  for (const name of [...originals.keys()]) restoreDisplay(name)
  if (originalVibrance != null) writeVibrance(originalVibrance)
  originalVibrance = undefined
  applied = null
  try { unlinkSync(restoreFile()) } catch { /* nothing kept */ }
}

/** The monitor the game is shown on now ('' when the game is not shown). */
const gameDisplay = () => gameRect ? displayAt(gameRect.x + gameRect.width / 2, gameRect.y + gameRect.height / 2) : ''

/**
 * Whether the chosen preset is on: turned on (the switch or the key) and the player is in a raid — never in the game's
 * menus (owner, 28.10.2026: «пресет в меню не должен работать, он работал только в рейде»).
 */
function presetOn(now = Date.now()) {
  const raid = inRaid()
  // the raid ended (or the player left it) after the press: back to the rule of the menus
  if (lastRaid && !raid) manualOnAt = 0
  lastRaid = raid
  return presetShown({ enabled: settings.enabled, raid, manualOnAt, now })
}

/**
 * «Вкл/выкл пресет»: the chosen preset on or off, from the game. Turned on but not on the screen (the raid not seen yet):
 * the press puts it on the screen instead of turning it off.
 */
function toggleByKey() {
  if (settings.enabled && !applied) { manualOnAt = Date.now(); tick(); return }
  change({ ...settings, enabled: !settings.enabled })
}

/** «Сменить пресет»: the next preset in the list, on. */
function cycleByKey() {
  change({ ...settings, activeId: nextPresetId(settings), enabled: true })
}

/**
 * A preset's own key turns that preset on and off (owner, 04.12.2026: «она должна включать и выключать этот пресет»):
 * on while it is the one on, off — whether or not it is written on the monitor yet (an HDR monitor shows it through its
 * colour profiles, not a written ramp, and the off never came there).
 */
function presetByKey(id: string) {
  if (settings.enabled && settings.activeId === id) { change({ ...settings, enabled: false }); return }
  change({ ...settings, activeId: id, enabled: true })
}

/**
 * The chosen keys are read, never taken (owner, 01.11.2026: «эта кнопка перестает работать в других приложениях… сделай
 * что бы кнопки нажимались только когда игра открыта на экране. И кнопки не должны блокировать другие действия»). They
 * used to be Windows global shortcuts (RegisterHotKey), which swallow the key in every program. Now the key state is
 * polled like the item key (electron/experimental/index.ts): the key still reaches the game and every other program,
 * and the action runs only while the game's window is in front.
 */
function pollKeys() {
  // the game left the front (Alt+Tab, a click on another monitor) or came back: the screen follows at once
  if ((foregroundGame() !== null) !== gameInFront) tick()
  const jobs: Array<[string, string, () => void]> = [
    ['hotkey', settings.hotkey, toggleByKey],
    ['cycleKey', settings.cycleKey, cycleByKey],
    ...Object.entries(settings.presetKeys).map(([id, key]): [string, string, () => void] => [`preset:${id}`, key, () => presetByKey(id)]),
  ]
  for (const [name, key, action] of jobs) {
    const keys = hotkeyKeys(key)
    const down = Boolean(keys) && wasVirtualKeyPressed(keys!.vk)
    const fresh = down && !keyWasDown[name]
    keyWasDown[name] = down
    if (!fresh || !keys) continue
    const modifiers = isVirtualKeyDown(0x11) === keys.ctrl && isVirtualKeyDown(0x12) === keys.alt && isVirtualKeyDown(0x10) === keys.shift
    if (modifiers && foregroundGame() !== null) action()
  }
}

/** The profile that should be on the screen now and on which monitor; null: every monitor as it is. */
function wanted(now: number): { profile: ScreenProfile; displays: string[] } | null {
  if (editing && editing.until < now) editing = null
  const profile = editing?.profile ?? (presetOn() ? activePreset(settings) : null)
  if (!profile || (isNeutral(profile) && profile.vibrance === undefined)) return null
  // Only into the game (owner, 03.12.2026: «сделай так что бы пресет работал только в игре, если два монитора, то только
  // на экране с игрой»): while the game's window is in front, on the monitor it is on, never the desktop. The curve being
  // tuned on the page is also shown while the game is only visible beside it.
  if (!editing && !gameInFront) return null
  // The inventory open in the raid: the screen as it is at once, the preset back when it closes (owner, 03.12.2026).
  if (!editing && settings.scene.pauseInventory && inventory) return null
  const display = gameDisplay()
  if (!display) return null
  return { profile, displays: [display] }
}

/** Writes `tables` (known by `key`) on these monitors' gamma ramps; `vibrance` is NVIDIA's (undefined: as it was). */
function apply(key: string, tables: ScreenTables, vibrance: number | undefined, displays: string[], now: number) {
  if (applied?.key === key) {
    // The same picture on the same monitors: written again only when the game (exclusive full screen) put its own ramp
    // back, and a refused one only now and then (state.ts REFUSED_RETRY_MS).
    if (now - applied.at < (applied.strength > 0 ? REWRITE_MS : REFUSED_RETRY_MS)) return
    if (applied.strength > 0 && displays.every((name) => sameRamp(written.get(name), readRamp(name)))) {
      applied.at = now
      return
    }
  }
  for (const name of [...originals.keys()]) if (!displays.includes(name)) restoreDisplay(name)
  let strength = 1
  for (const name of displays) {
    if (!originals.has(name)) originals.set(name, plausibleOriginal(readRamp(name)))
    strength = Math.min(strength, writeStrongest(tables, originals.get(name) ?? null, (ramp) => {
      const done = writeRamp(name, ramp)
      if (done) written.set(name, ramp)
      return done
    }))
  }
  const vibranceKey = JSON.stringify(vibrance ?? null)
  const changed = !applied || applied.vibrance !== vibranceKey
  if (changed && vibrance !== undefined) {
    if (originalVibrance === undefined) originalVibrance = readVibrance()
    if (originalVibrance !== null) writeVibrance(vibrance)
  } else if (changed && originalVibrance != null) {
    writeVibrance(originalVibrance)
    originalVibrance = undefined
  }
  if (!applied || applied.key !== key) rememberOriginals()
  applied = { key, displays, strength, at: now, vibrance: vibranceKey }
}

/**
 * «Подстройка под сцену» (src/screen/sceneAdapt.ts): what the adapter follows for this preset, or null — the preset as it
 * is, no copies of the screen (report 227: nothing is copied for a player who does not use it). While a curve is tuned,
 * an «Авто» one still follows the scene, an ordinary one is shown as it is.
 */
function sceneOptions(profile: ScreenProfile): AdaptOptions | null {
  const options: AdaptOptions = { auto: profile.auto ?? null, daylightOff: !editing && settings.scene.daylightOff }
  return options.auto || options.daylightOff ? options : null
}

const adapter = new SceneAdapter()
/** The preset and options the adapter follows now. */
let adapterFor = ''
let lastSampleAt = 0
let lastStepAt = 0
/** The inventory was open at the last look: the picture stands still. */
let inventory = false
/** Looks in a row that saw the inventory otherwise than `inventory`; INVENTORY_LOOKS of them turn it. */
let inventoryVotes = 0
const INVENTORY_LOOKS = 2
const INVENTORY_CLOSED_LOOKS = 10
/** The preset's turns off and on by the inventory, for the start log: a few a minute at most, the count of the rest. */
let inventoryTurns: number[] = []
let frontTurns: number[] = []
function noteFront(inFront: boolean) {
  const now = Date.now()
  frontTurns = frontTurns.filter((at) => now - at < 60_000)
  frontTurns.push(now)
  if (frontTurns.length <= 6) screenLog(`game ${inFront ? 'in front: preset on' : 'not in front: preset off'} (${frontTurns.length} in a minute)`)
}
function noteInventory(open: boolean) {
  const now = Date.now()
  inventoryTurns = inventoryTurns.filter((at) => now - at < 60_000)
  inventoryTurns.push(now)
  if (inventoryTurns.length <= 6) screenLog(`inventory ${open ? 'open: preset off' : 'closed: preset on'} (${inventoryTurns.length} in a minute)`)
}
/** How long the last small copy of the screen took, ms (shown on the page). */
let sampleMs = 0
/** The curve and strength last written, so a change smaller than a step is not written again. */
let shownScene: { followed: string; tables: ScreenTables; fraction: number; key: string } | null = null
/** What wanted() gave at the last tick: the scene loop shows it between the ticks. */
let current: { profile: ScreenProfile; displays: string[] } | null = null
const SCENE_MS = 25

/** A preset's own tables, kept while it is the one shown (the scene loop asks ten times a second). */
let baseCache: { key: string; tables: ScreenTables } | null = null
function baseTables(profile: ScreenProfile): ScreenTables {
  const key = JSON.stringify(profile)
  if (baseCache?.key !== key) baseCache = { key, tables: screenTables(profile.auto ? { ...profile, auto: undefined } : profile) }
  return baseCache.tables
}

/** The largest difference between two sets of tables, in screen steps. */
function tablesApart(a: ScreenTables, b: ScreenTables) {
  let most = 0
  for (const channel of ['r', 'g', 'b'] as const) for (let index = 0; index < 256; index += 1) most = Math.max(most, Math.abs(a[channel][index]! - b[channel][index]!))
  return most * 255
}

/**
 * The tables to show now, their key, and the share of the HDR bank (0…1). A change of the scene is written only once it
 * moves some tone by half a screen step or more: smaller ones the eye cannot see, and every gamma write costs the driver
 * a little (report 227).
 */
function liveTables(profile: ScreenProfile, options: AdaptOptions | null) {
  if (!options) return { tables: baseTables(profile), key: JSON.stringify(profile), fraction: 1 }
  const followed = JSON.stringify([profile, options])
  if (followed !== adapterFor) {
    adapter.reset(options)
    // the scene as last measured: the preset starts as it should be, not at full strength for a moment
    if (warmStats && Date.now() - warmStats.at < 3000) adapter.push(warmStats.stats, options)
    adapterFor = followed
    shownScene = null
    lastStepAt = Date.now()
  }
  const curve = adapter.current, strength = adapter.strength
  let tables = profile.auto ? composeTables(baseTables(profile), curve) : baseTables(profile)
  if (strength < 0.999) tables = weakerTables(tables, strength)
  const fraction = (profile.auto ? autoBankFraction(curve, profile.auto) : 1) * strength
  if (!shownScene || shownScene.followed !== followed || tablesApart(tables, shownScene.tables) >= 0.5) {
    shownScene = { followed, tables, fraction, key: `${followed}#${++sceneVersion}` }
  }
  return { tables: shownScene.tables, key: shownScene.key, fraction: shownScene.fraction }
}
let sceneVersion = 0
/** The last measured scene, also while no preset follows it (kept warm while the preset is on and the game shown). */
let warmStats: { stats: FrameStats; at: number } | null = null

/** The colour mode of each monitor, read again every few seconds (QueryDisplayConfig). */
let colorInfo: { at: number; list: ColorDisplay[] } = { at: 0, list: [] }
const colorOf = (name: string) => {
  if (Date.now() - colorInfo.at > 5000) colorInfo = { at: Date.now(), list: process.platform === 'win32' ? colorDisplays() : [] }
  return colorInfo.list.find((display) => display.source.toUpperCase() === name.toUpperCase()) ?? null
}

/** The monitor goes through the HDR profiles: HDR or colour management on, the profiles made, the switch on. */
function hdrRoute(name: string): ColorDisplay | null {
  if (!settings.hdr || process.platform !== 'win32' || !profilesAvailable()) return null
  const display = colorOf(name)
  return display?.advancedColor && bankReady(display.source) ? display : null
}

/** Each HDR monitor's profile before ours, the step shown and the preset its bank holds. */
const hdrShown = new Map<string, HdrState>()
interface HdrState { display: ColorDisplay; previous: string | null; index: number; at: number; baked: string; baking: string }

/**
 * Writes the bank for `profile` eight profiles per turn of the event loop; the monitor keeps the step it shows until the
 * whole bank is new, then Windows is made to read it again (another step and back).
 */
function bakeLater(state: HdrState, profile: ScreenProfile, key: string, vibrance: number | undefined) {
  state.baking = key
  const steps = bankSteps(profile)
  let next = 0
  const turn = () => {
    if (state.baking !== key || !hdrShown.has(state.display.source)) return
    try {
      const end = Math.min(BANK_COUNT, next + 8)
      writeBank(colorFolder(), state.display, steps, vibrance, next, end)
      next = end
    } catch {
      state.baking = ''
      return
    }
    if (next < BANK_COUNT) { setImmediate(turn); return }
    state.baked = key
    state.baking = ''
    if (state.index >= 0) { showStep(state.display, state.index ? state.index - 1 : 1); showStep(state.display, state.index) }
  }
  setImmediate(turn)
}

/** The bank's steps for this preset: the game as it is … the preset in full (an «Авто» one: its curve's steps). */
function bankSteps(profile: ScreenProfile): (index: number) => ScreenTables {
  if (!profile.auto) return presetBank(screenTables(profile))
  const base = screenTables({ ...profile, auto: undefined })
  const auto = profile.auto
  return (index) => composeTables(base, autoBankStep(auto, index))
}

/** Shows the preset on an HDR monitor at `fraction` of its bank; false when Windows refused. */
function applyHdr(profile: ScreenProfile, display: ColorDisplay, fraction: number, now: number): boolean {
  let state = hdrShown.get(display.source)
  if (!state) {
    state = { display, previous: currentDefault(display), index: -1, at: 0, baked: '', baking: '' }
    hdrShown.set(display.source, state)
    rememberOriginals()
  }
  // NVIDIA's vibrance works in HDR too; without it the profile's colour matrix gives the preset's saturation
  const matrixVibrance = readVibrance() === null ? profile.vibrance : undefined
  const bakeKey = JSON.stringify([profile, display.hdr, Math.round(display.sdrWhiteNits), matrixVibrance ?? null])
  // another preset: its profiles are written a few at a time between the ticks (48 at once held the app ~50 ms)
  if (state.baked !== bakeKey && state.baking !== bakeKey) bakeLater(state, profile, bakeKey, matrixVibrance)
  if (state.baked !== bakeKey) return true
  const raw = Math.min(1, Math.max(0, fraction)) * (BANK_COUNT - 1)
  if (state.index >= 0 && (now - state.at < 50 || Math.abs(raw - state.index) < 0.78)) return true
  const next = Math.round(raw)
  if (next === state.index) return true
  const done = showStep(display, next)
  if (done) state.index = next
  state.at = now
  return done
}

function restoreHdr(source?: string) {
  for (const [name, state] of [...hdrShown]) {
    if (source && name !== source) continue
    restoreDisplayProfile(state.display, state.previous)
    hdrShown.delete(name)
  }
}

/** The preset on its monitors now: HDR ones through the profiles, the others through the gamma ramp. */
function show(profile: ScreenProfile, displays: string[], now: number) {
  const options = sceneOptions(profile)
  const live = liveTables(profile, options)
  const hdr = displays.map((name) => [name, hdrRoute(name)] as const)
  const ramps = hdr.filter(([, display]) => !display).map(([name]) => name)
  for (const name of [...hdrShown.keys()]) if (!hdr.some(([, display]) => display?.source === name)) restoreHdr(name)
  let hdrStrength = 1
  for (const [, display] of hdr) if (display && !applyHdr(profile, display, live.fraction, now)) hdrStrength = 0
  apply(live.key, live.tables, profile.vibrance, ramps, now)
  if (applied && ramps.length < displays.length) applied.strength = ramps.length ? Math.min(applied.strength, hdrStrength) : hdrStrength
}

function noteMeasure(result: SceneResult) {
  measuring = false
  if (result.same) return
  sampleMs = result.ms
  // the inventory opened: two looks in a row (50 ms) say so, then the screen follows at once; closed: a quarter of a second
  // without it. One odd frame (a window fading, a flash), or a look that misses the open inventory, does not turn the
  // preset off and on (a player, 04.12.2026, «Ночь 1»: «экран то темнеет, то светлеет»)
  if (result.inventory === inventory) inventoryVotes = 0
  else if (++inventoryVotes >= (inventory ? INVENTORY_CLOSED_LOOKS : INVENTORY_LOOKS)) {
    inventoryVotes = 0
    inventory = result.inventory
    noteInventory(inventory)
    safely(tick)
  }
  if (result.stats) warmStats = { stats: result.stats, at: Date.now() }
}

/** One measurement waits for its answer before the next is asked. */
let measuring = false
let measuringSince = 0
let sceneChild: UtilityProcess | null = null
let childAnswer: ((result: SceneResult) => void) | null = null
/** The copying process ended by itself this many times in this run: after a few, no more copies (the app stays up). */
let childFailures = 0
const CHILD_FAILURES_MAX = 3
const NO_ANSWER: SceneResult = { stats: null, inventory: false, ms: 0 }

function screenLog(line: string) {
  try { appendStartLog(app.getPath('userData'), `screen: ${line}`) } catch { /* no log */ }
}

/**
 * The copy and its measuring run in a process of their own in the built app (sceneWorker.js next to this file): a failure
 * in the graphics driver ends that process, never the app. The sources the tests run measure in place.
 */
function runMeasure(job: SceneJob): Promise<SceneResult> {
  if (!import.meta.url.endsWith('.js')) return Promise.resolve(measure(job))
  if (childFailures >= CHILD_FAILURES_MAX) return Promise.resolve(NO_ANSWER)
  if (!sceneChild) {
    try {
      const child = utilityProcess.fork(fileURLToPath(new URL('./sceneWorker.js', import.meta.url)), [], { serviceName: 'Raid OS screen', stdio: 'ignore' })
      child.on('message', (result: SceneResult) => { const answer = childAnswer; childAnswer = null; answer?.(result) })
      child.on('exit', (code) => {
        if (sceneChild !== child) return
        sceneChild = null
        if (!stoppingChild) {
          childFailures += 1
          screenLog(`the copying process ended (code ${code}), ${childFailures} of ${CHILD_FAILURES_MAX}`)
        }
        const answer = childAnswer
        childAnswer = null
        answer?.(NO_ANSWER)
      })
      sceneChild = child
    } catch (error) {
      childFailures = CHILD_FAILURES_MAX
      screenLog(`no copying process: ${error instanceof Error ? error.message : String(error)}`)
      return Promise.resolve(NO_ANSWER)
    }
  }
  return new Promise((resolve) => {
    childAnswer = resolve
    sceneChild!.postMessage(job)
  })
}
let stoppingChild = false

/**
 * The scene loop. While the preset is on the game's screen (or waits for the inventory to close) the game's frame is
 * looked at every SCENE_MS: the inventory turns it off and on at once (owner, 03.12.2026: «при включении инвентаря в
 * рейде, пресет должен моментально выключаться»), and an «Авто» preset follows the scene at its own rate. The preset on
 * and the game shown otherwise (menus, before the raid): once a second, so a preset that follows the scene starts right.
 */
function sceneTick() {
  const now = Date.now()
  // an answer that never came (the copying process stuck): asked again
  if (measuring && now - measuringSince > 3000) measuring = false
  if (!gameRect || !gameInFront) {
    inventory = false
    inventoryVotes = 0
    return
  }
  const options = current ? sceneOptions(current.profile) : null
  // on the screen now, or held off only by the inventory
  const live = Boolean(current) || (settings.scene.pauseInventory && inventory && !editing && presetOn(now) && Boolean(activePreset(settings)))
  const every = live && settings.scene.pauseInventory ? SCENE_MS : options ? 1000 / settings.scene.rate : settings.enabled ? 1000 : 0
  if (every && !measuring && now - lastSampleAt >= every) {
    lastSampleAt = now
    measuring = true
    measuringSince = now
    const job: SceneJob = { rect: { ...gameRect }, zone: settings.scene.zone, pauseInventory: live && settings.scene.pauseInventory }
    void runMeasure(job).then((result) => {
      noteMeasure(result)
      const still = current && sceneOptions(current.profile)
      if (result.stats && still && now - lastPushAt >= 1000 / settings.scene.rate - 5) {
        lastPushAt = now
        adapter.push(result.stats, still)
      }
    })
  }
  if (!current || !options) return
  if (!inventory) adapter.step(Math.min(1, (now - lastStepAt) / 1000), options)
  lastStepAt = now
  show(current.profile, current.displays, now)
}
let lastPushAt = 0

/** A loop's turn that fails is noted and let go: the loops, and the app, go on. */
function safely(action: () => void) {
  try { action() } catch (error) {
    if (Date.now() - lastErrorAt > 10_000) screenLog(`error: ${error instanceof Error ? error.stack ?? error.message : String(error)}`.slice(0, 600))
    lastErrorAt = Date.now()
  }
}
let lastErrorAt = 0

function tick() {
  const now = Date.now()
  const wasInFront = gameInFront
  gameInFront = foregroundGame() !== null
  // the game left the front (another window, an overlay): the preset goes off; noted, so a blinking screen can be told
  if (wasInFront !== gameInFront && settings.enabled) noteFront(gameInFront)
  // The app runs below normal priority while the game is in front (electron/gamePriority.ts): all of its processes.
  followGameFront(gameInFront, undefined, appProcessIds)
  gameRect = visibleGameRect()
  const target = wanted(now)
  current = target
  if (target) show(target.profile, target.displays, now)
  else if (applied || originals.size || hdrShown.size) restoreAll()
  // what the raid had, kept for the page once the app is in front (the curve being tuned does not count)
  raidResult = noteRaidResult(raidResult, target && !editing && applied ? { name: target.profile.name, strength: applied.strength } : null, now)
  // report 227: the whole game screen copied only for a player who uses this page, and for anyone else outside raids, rarely
  const inUse = settings.enabled || Boolean(editing) || pageOpened
  if (gameRect && backgroundFrameDue({ inUse, raid: lastRaid, lastAt: lastFrame?.at ?? null, now })) {
    const frame = captureGame()
    if (frame) lastFrame = frame
  }
}

/** The app's processes (main, page, graphics, utilities): each gives way to the game (electron/gamePriority.ts). */
function appProcessIds() {
  return app.getAppMetrics().map((metric) => metric.pid)
}

/**
 * The game's picture as it is drawn (a ramp changes what the monitor shows, not this copy), every pixel of it. The copy's
 * alpha is set opaque only when the page asks for it (frameView): a copy taken in the background costs no loop over it.
 */
function captureGame(): Frame | null {
  const rect = visibleGameRect()
  if (!rect) return null
  const shot = captureScreenRegion(rect.x, rect.y, rect.width, rect.height)
  if (!shot) return null
  return { pixels: shot, at: Date.now(), source: 'game' }
}

/** A frame for the page: PNG, full size, nothing lost; every pixel opaque (GDI leaves the alpha byte unset). */
function frameView(frame: Frame) {
  const { data, width, height } = frame.pixels
  for (let index = 3; index < data.length; index += 4) data[index] = 255
  const image = nativeImage.createFromBitmap(Buffer.from(data.buffer, data.byteOffset, data.byteLength), { width, height })
  return image.isEmpty() ? null : { dataUrl: `data:image/png;base64,${image.toPNG().toString('base64')}`, at: frame.at, source: frame.source }
}

/** The newest screenshot the game saved (its own key, Print Screen by default): the file itself, not re-encoded. */
async function latestScreenshot() {
  const folder = screenshotsFolder()
  const names = await readdir(folder).catch(() => [] as string[])
  let newest: { file: string; at: number } | null = null
  for (const name of names) {
    if (!/\.(png|jpe?g)$/i.test(name)) continue
    const file = join(folder, name)
    const at = await stat(file).then((info) => info.mtimeMs).catch(() => 0)
    if (!newest || at > newest.at) newest = { file, at }
  }
  if (!newest) return null
  const bytes = await readFile(newest.file).catch(() => null)
  if (!bytes?.length) return null
  const type = /\.png$/i.test(newest.file) ? 'image/png' : 'image/jpeg'
  return { dataUrl: `data:${type};base64,${bytes.toString('base64')}`, at: newest.at, source: 'screenshot' as const }
}

function status() {
  return {
    available: process.platform === 'win32' && gammaAvailable(),
    gameShown: Boolean(gameRect),
    gameDisplay: gameDisplay(),
    displays: displayNames(),
    exclusive: gameInFront && foregroundDisplayMode() === 'exclusive',
    applied: applied ? { displays: applied.displays.length, strength: applied.strength } : null,
    lastRaid: raidResult ? { ...raidResult } : null,
    editing: Boolean(editing),
    inRaid: lastRaid,
    on: presetOn(),
    keysOk: { ...keysOk },
    vibrance: readVibrance(),
    scene: sceneStatus(),
    hdr: hdrStatus(),
  }
}

/** What «Подстройка под сцену» sees now (for the page): null when the preset on the screen does not follow the scene. */
function sceneStatus() {
  const options = current ? sceneOptions(current.profile) : null
  const stats = adapter.stats
  if (!options || !stats) return null
  return {
    shadow: Math.round(stats.shadow * 1000) / 10, median: Math.round(stats.median * 1000) / 10, highlight: Math.round(stats.highlight * 1000) / 10,
    strength: Math.round(adapter.strength * 100), daylight: adapter.daylight, inventory, sampleMs,
  }
}

/** HDR on the monitor the preset goes on: the mode, and whether the profiles are made. */
function hdrStatus() {
  const name = settings.display || gameDisplay() || displayNames()[0] || ''
  const display = name ? colorOf(name) : null
  if (!display) return { mode: 'sdr' as const, ready: false, available: profilesAvailable(), display: name, using: false }
  const ready = bankReady(display.source)
  return { mode: display.hdr ? 'hdr' as const : display.advancedColor ? 'acm' as const : 'sdr' as const, ready, available: profilesAvailable(), display: display.source, using: hdrShown.has(display.source) }
}

/** The account the profiles are made for (the setup runs as administrator, maybe another account). */
async function userSid() {
  const text = await defaultRun(powershellExe(), ['-NoProfile', '-NonInteractive', '-Command', '[System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value']).catch(() => '')
  return /^S-1-[\d-]+$/.test(text.trim()) ? text.trim() : ''
}

/**
 * «Настроить HDR»: the profiles of every monitor with HDR or colour management on are made by the app in a temporary
 * folder, then copied into Windows' colour folder once, as administrator (Windows asks). After it the app switches them
 * as the player's own account.
 */
async function setupHdr() {
  colorInfo = { at: 0, list: [] }
  const displays = colorDisplays().filter((display) => display.advancedColor)
  if (!displays.length) throw new Error('HDR в Windows выключен: включите его в «Параметры → Дисплей», затем нажмите ещё раз.')
  const sid = await userSid()
  if (!sid) throw new Error('Не удалось узнать учётную запись Windows.')
  const folder = join(tmpdir(), `raidos-hdr-${randomUUID()}`)
  try {
    const profile = activePreset(settings)
    const files: string[] = []
    for (const display of displays) {
      writeBank(folder, display, bankSteps(profile), readVibrance() === null ? profile.vibrance : undefined)
      for (let index = 0; index < BANK_COUNT; index += 1) files.push(bankName(display.source, index))
    }
    const result = await elevatedRunner(defaultRun)(setupScript(folder, files, sid))
    if (!result?.done) throw new Error('Windows не дал прав администратора: профили не установлены.')
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
  colorInfo = { at: 0, list: [] }
  tick()
  return view()
}

/** «Убрать HDR-профили»: the monitors as they were, our files out of Windows' colour folder (as administrator). */
async function removeHdr() {
  restoreHdr()
  for (const display of colorDisplays()) restoreDisplayProfile(display, null)
  const files = bankFiles()
  if (files.length) {
    const result = await elevatedRunner(defaultRun)(setupScript('', files, '', true))
    if (!result?.done) throw new Error('Windows не дал прав администратора: профили остались.')
  }
  tick()
  return view()
}

function view() {
  return { settings, presets: allPresets(settings), status: status(), frame: lastFrame ? { at: lastFrame.at, source: lastFrame.source } : null }
}

let optimizeBackup: OptimizeBackup | null = null
/** «Ваш компьютер»: read once (one PowerShell call, a few seconds) and kept 5 minutes; again after the steps. */
let pcInfo: { at: number; value: PcInfo | null } | null = null
const PC_INFO_MS = 5 * 60_000
async function pcNow(fresh = false) {
  if (!fresh && pcInfo && Date.now() - pcInfo.at < PC_INFO_MS) return pcInfo.value
  const value = process.platform === 'win32' ? await readPcInfo(defaultRun, powershellExe()) : null
  pcInfo = { at: Date.now(), value }
  return value
}

async function saveOptimizeBackup() {
  if (optimizeBackup) await writeJson(optimizeFile(), optimizeBackup).catch(() => {})
  else { try { unlinkSync(optimizeFile()) } catch { /* none */ } }
}

function change(next: ScreenTuningSettings) {
  const was = settings
  settings = cleanSettings(next)
  // on by hand, or another preset chosen while on: on the screen at once (see manualOnAt)
  if (settings.enabled && (!was.enabled || was.activeId !== settings.activeId)) manualOnAt = Date.now()
  if (!settings.enabled) manualOnAt = 0
  // the screen first, the file after: the press is seen at once
  tick()
  saveSettings()
  return view()
}

export function startScreenTuning(options: { inRaid?: () => boolean } = {}) {
  if (timer) return
  if (options.inRaid) inRaid = options.inRaid
  settings = cleanSettings(readJson(settingsFile()))
  // off at each start unless the player asked for it to come back on by itself
  if (!settings.autoOn) settings = { ...settings, enabled: false }
  optimizeBackup = parseOptimizeBackup(readJson(optimizeFile()))
  if (process.platform === 'win32') {
    restoreLeftovers()
    timer = setInterval(() => safely(tick), TICK_MS)
    keyTimer = setInterval(() => safely(pollKeys), KEY_POLL_MS)
    sceneTimer = setInterval(() => safely(sceneTick), SCENE_MS)
  }

  ipcMain.handle('screen:state', () => view())
  ipcMain.handle('screen:update', (_event, patch: unknown) => {
    const raw = patch && typeof patch === 'object' ? patch as Record<string, unknown> : {}
    let bound = settings
    if ('hotkey' in raw) bound = bindKey(bound, 'hotkey', String(raw.hotkey ?? ''))
    if ('cycleKey' in raw) bound = bindKey(bound, 'cycleKey', String(raw.cycleKey ?? ''))
    const presetKey = raw.presetKey && typeof raw.presetKey === 'object' ? raw.presetKey as Record<string, unknown> : null
    if (presetKey && typeof presetKey.id === 'string') bound = bindKey(bound, presetKey.id, String(presetKey.key ?? ''))
    return change({
      ...bound,
      ...('activeId' in raw ? { activeId: String(raw.activeId ?? '') } : {}),
      ...('enabled' in raw ? { enabled: raw.enabled === true } : {}),
      ...('autoOn' in raw ? { autoOn: raw.autoOn === true } : {}),
      ...('display' in raw ? { display: String(raw.display ?? '') } : {}),
      ...('hdr' in raw ? { hdr: raw.hdr === true } : {}),
      // «Выключать пресет в инвентаре» (owner, 05.12.2026): the inventory open in a raid turns the preset off, closed back on
      ...(raw.scene && typeof raw.scene === 'object' && 'pauseInventory' in raw.scene
        ? { scene: { ...bound.scene, pauseInventory: (raw.scene as Record<string, unknown>).pauseInventory === true } } : {}),
    })
  })
  ipcMain.handle('screen:hdr-setup', () => setupHdr())
  ipcMain.handle('screen:hdr-remove', () => removeHdr())
  ipcMain.handle('screen:save-preset', (_event, preset: unknown) => {
    const result = savePreset(settings, preset, () => `own-${randomUUID()}`)
    editing = null
    return { ...change({ ...result.settings, activeId: result.preset.id }), savedId: result.preset.id }
  })
  ipcMain.handle('screen:rename-preset', (_event, id: unknown, name: unknown) => change(renamePreset(settings, String(id ?? ''), name)))
  ipcMain.handle('screen:delete-preset', (_event, id: unknown) => change(deletePreset(settings, String(id ?? ''))))
  ipcMain.handle('screen:reorder-presets', (_event, ids: unknown) => change(reorderPresets(settings, ids)))
  ipcMain.handle('screen:restore-presets', () => change(restoreBuiltIns(settings)))
  ipcMain.handle('screen:revert-preset', (_event, id: unknown) => change(revertBuiltIn(settings, String(id ?? ''))))
  ipcMain.handle('screen:edit', (_event, profile: unknown) => {
    const clean = profile === null ? null : cleanProfile(profile)
    editing = clean ? { profile: clean, until: Date.now() + EDITING_MS } : null
    tick()
    return status()
  })
  ipcMain.handle('screen:frame', async (_event, kind: unknown) => {
    // Only the page «Настройка экрана» asks for frames (the cards and the phone read screen:state): the player uses it.
    pageOpened = true
    if (kind === 'screenshot') return latestScreenshot()
    if (kind === 'game') {
      const frame = captureGame()
      if (frame) lastFrame = frame
      return frame ? frameView(frame) : null
    }
    return lastFrame ? frameView(lastFrame) : null
  })
  ipcMain.handle('screen:optimize-status', async () => optimizeStatus(defaultRun, powerMonitor.isOnBatteryPower(), optimizeBackup, await pcNow()))
  // The ticked steps (an older window sends none: the first three).
  ipcMain.handle('screen:optimize-apply', async (_event, selection: unknown) => {
    const picked = Array.isArray(selection) ? OPTIMIZE_ITEM_IDS.filter((id) => selection.includes(id)) : [...FIRST_STEPS] as OptimizeItemId[]
    const result = await optimize(defaultRun, powerMonitor.isOnBatteryPower(), optimizeBackup, picked, { pc: await pcNow(), elevated: elevatedRunner(defaultRun) })
    optimizeBackup = result.backup
    await saveOptimizeBackup()
    return { done: result.done, skipped: result.skipped, restart: result.restart, status: await optimizeStatus(defaultRun, powerMonitor.isOnBatteryPower(), optimizeBackup, await pcNow(true)) }
  })
  ipcMain.handle('screen:optimize-revert', async () => {
    const result = await revert(defaultRun, optimizeBackup, { elevated: elevatedRunner(defaultRun) })
    optimizeBackup = result.left
    await saveOptimizeBackup()
    return { done: result.done, restart: result.restart, status: await optimizeStatus(defaultRun, powerMonitor.isOnBatteryPower(), optimizeBackup, await pcNow(true)) }
  })
  ipcMain.handle('screen:optimize-open', async (_event, target: unknown) => {
    const entry = optimizeOpenTarget(target, programFilesDirectory())
    if (!entry) return false
    if (entry.exe && existsSync(entry.exe)) return (await shell.openPath(entry.exe)) === ''
    await shell.openExternal(entry.url)
    return true
  })
}

/** The app closes: the screen as it was. */
export function stopScreenTuning() {
  if (sceneTimer) clearInterval(sceneTimer)
  sceneTimer = null
  stoppingChild = true
  sceneChild?.kill()
  sceneChild = null
  if (keyTimer) clearInterval(keyTimer)
  keyTimer = null
  if (timer) clearInterval(timer)
  timer = null
  editing = null
  restoreAll()
}
