import { desktopCapturer, nativeImage, screen, type NativeImage } from 'electron'
import { countScanFrames, saveScanFrame } from './scanFrameBuffer.js'
import { backgroundScansHeld, isOcrTimeout, runOcrJob } from './ocrQueue.js'
import { createWorker, gameLanguageNow, idleRelease, languageEngine, ocrLanguagePath, type OcrWorker } from './ocrEngine.js'
import { cjkBlocksText, joinCjkSpaces } from '../src/shared/cjk.js'
import { extraGameLanguage, type GameLanguage } from '../src/import/gameLanguage.js'
import { captureScreenRegion, foregroundGame, gameCaptureAvailable, visibleGameRect } from './experimental/win32.js'
import { gameShotArea } from './gameShotArea.js'
import { isGameWindowTitle } from './experimental/gameWindow.js'
import { raidLikely } from './experimental/raidSignals.js'
import { bgraToPgm, bgraToPpm, picturePrint } from './ocrPicture.js'
import { TOOLTIP_OCR_PARAMETERS, tooltipForOcr } from '../src/overlay/tooltipDetect.js'
import { createFleaWatch, type FleaLook, type FleaRect } from '../src/import/fleaReading.js'
import { screenshotsFolder } from './experimental/positionTracker.js'
import { readFreshQuestScreenshot } from './questScreenshot.js'
import { isFreshGame, reuseQuestReading, reuseStableReading, similarFrame, STORY_SCAN_TIMING, unchangedFrame } from '../src/import/storyScanTiming.js'
import { gameUiBox, isStoryObjectivesText, isStoryPaneOcr, isStoryTitleText, ocrWordBoxes, storyPaneRects, storyPaneText, type OcrWordBox, type PaneRect, type StoryPaneReading, type StoryPaneRects } from '../src/import/storyPaneLayout.js'
import { cardLevelWord, confirmCards, confirmTraderLevel, findNameLevel, foldNickname, interfaceUnit, isModeSelectText, looseNickname, isTraderScreenText, modeSelectHeaders, NAME_LEVEL_OCR_WHITELIST, nameLineBox, ocrLines, parseTraderLevel, parseTraderNickname, traderLevelWord, traderScreenParts, type CardReadings, type ModeSelectCard, type TraderScreenReading } from '../src/import/modeSelectScreen.js'
import { checkNameGlyphs } from '../src/import/nameGlyphs.js'
import { grayPicture, readLevelShapes } from '../src/import/levelDigits.js'
import { isTasksTableText } from '../src/import/tasksTableText.js'
import { classifyLoyaltyBadge, confirmLoyalty, traderBadgeRects } from '../src/import/traderLoyalty.js'

/** The quest scanner's engine, for the game's language (electron/ocrEngine.ts languageEngine). */
const questEngine = languageEngine(async (model) => {
  const langPath = await ocrLanguagePath(model)
  const next = await createWorker(model, 1, { langPath, cachePath: langPath, gzip: false })
  await next.setParameters({ tessedit_pageseg_mode: '6' })
  return next
})

/** What a reading says, its Japanese and Chinese characters without the spaces the OCR puts between them. */
const ocrText = (text: string | undefined) => joinCjkSpaces(text ?? '')

/** A Japanese or Chinese model: its readings are rebuilt from their word boxes (src/shared/cjk.ts cjkBlocksText). */
const cjkModel = (model: string) => /jpn|chi_/.test(model)

/** The text of a whole reading: a Japanese or Chinese one from its boxes, every other one as the OCR gave it. */
function readingText(data: { text?: string; blocks?: Parameters<typeof cjkBlocksText>[0] }, model: string) {
  return cjkModel(model) ? cjkBlocksText(data.blocks) ?? ocrText(data.text) : data.text ?? ''
}

/** The OCR output a whole reading needs: the boxes too for a Japanese or Chinese model. */
const textOutput = (model: string) => ({ text: true, blocks: cjkModel(model) })

/** The game's language and its models at the start of a look: the whole look reads in it. */
interface Reading { language: GameLanguage; model: string }

/** getSources renders a thumbnail of every open window, so the probe stays tiny. */
const PROBE_SIZE = { width: 160, height: 90 }
/**
 * The last reading of the game and the print of its screen (electron/ocrPicture.ts): a print that moved a little means
 * «re-read soon» (reuseQuestReading), an unchanged one «no need to read again» (reuseStableReading). `partial`: a
 * reading of the locked app's identity reader (no story pane parts), never reused for a whole look.
 */
let lastWatch: { fine: Uint8Array; text: string; sourceName: string; story?: StoryPaneReading; profiles?: ModeSelectCard[]; trader?: TraderScreenReading; at: number; detail: boolean; reads: number; partial?: boolean; language: GameLanguage } | null = null
let lastScreenshot: { key: string; text: string; sourceName: string; story?: StoryPaneReading; observedAt: number; language: GameLanguage } | null = null
/** Where the parts of the last story pane were: while it stays open (flipping chapters) no whole-screen pass is needed. */
let storyLayout: { width: number; height: number; rects: StoryPaneRects } | null = null

interface GameShot { width: number; height: number; data: Uint8Array }

/**
 * The game's screen while it is in front: one GDI copy of its display (a few ms) instead of desktopCapturer,
 * which renders a thumbnail of every open window (browser, Discord, …) on each call. The copy's BGRA bytes as they are:
 * no image object yet (an unchanged screen never needs one). Null when unavailable or black.
 */
function grabGameDisplay(): GameShot | null {
  if (process.platform !== 'win32') return null
  // The game's window, not the display under the pointer: on two monitors that one may show this app (gameShotArea.ts).
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  const rect = gameShotArea(visibleGameRect(), screen.dipToScreenRect(null, display.bounds))
  const shot = captureScreenRegion(rect.x, rect.y, rect.width, rect.height)
  return shot && !isBlank(shot.data) ? shot : null
}

/**
 * A picture to read: its size, its BGRA bytes when they are at hand (a GDI copy that needed no resizing), and the image
 * object for cutting parts out — made only when a part is cut (the story pane, the mode cards, the traders' level).
 */
interface GameFrame {
  width: number
  height: number
  bgra: Uint8Array | null
  image(): NativeImage
  /** The screen at its own resolution when this frame is it brought down (a 1440p screen read at 1080p). */
  full?: { width: number; height: number; image(): NativeImage }
}

const bufferOf = (data: Uint8Array) => Buffer.from(data.buffer, data.byteOffset, data.byteLength)

/**
 * A GDI copy as a frame: read as it is while the game's menu area (gameUiBox) is up to 1920 wide; a bigger screen is
 * brought down until that area is 1920 (OCR at Full HD). By the menu area, not the screen: a 3440×1440 screen became
 * 1920×804 and its menus' text shrank to that of a 800-line screen.
 */
function shotFrame(shot: GameShot): GameFrame {
  const menus = gameUiBox(shot).width
  if (menus > 1920) {
    const original = nativeImage.createFromBitmap(bufferOf(shot.data), { width: shot.width, height: shot.height })
    const image = original.resize({ width: Math.round(shot.width * 1920 / menus), quality: 'good' })
    // Kept for the few close-ups that need the screen's own pixels (the nickname's slashed «0»: readModeSelect).
    return { ...imageFrame(image), full: { width: shot.width, height: shot.height, image: () => original } }
  }
  let image: NativeImage | null = null
  return { width: shot.width, height: shot.height, bgra: shot.data, image: () => (image ??= nativeImage.createFromBitmap(bufferOf(shot.data), { width: shot.width, height: shot.height })) }
}

function imageFrame(image: NativeImage): GameFrame {
  const { width, height } = image.getSize()
  return { width, height, bgra: null, image: () => image }
}

/** The OCR input of a colour picture: a PPM, the same pixels a PNG had (electron/ocrPicture.ts), without compressing them. */
function frameInput(frame: GameFrame) {
  return bgraToPpm(frame.bgra ?? frame.image().toBitmap(), frame.width, frame.height)
}

const ocrInput = (image: NativeImage) => frameInput(imageFrame(image))

/**
 * After a black GDI copy (an exclusive full-screen game hides from GDI; a loading screen fades through black) the frame is
 * taken through desktopCapturer instead, which renders a thumbnail of every open window: tried again only this long after
 * a try that brought no picture either.
 */
const BLACK_FALLBACK_RETRY_MS = 30_000
let blackFallback = { triedAt: 0, useful: false }

/** An all-black picture (sampled): what GDI copies of an exclusive full-screen game. */
function isBlank(data: Uint8Array) {
  for (let index = 0; index < data.length; index += 4 * 997) if (data[index]! > 8 || data[index + 1]! > 8 || data[index + 2]! > 8) return false
  return true
}

/**
 * A new game window (audit P4d): «Выбор профиля и режима» comes within seconds and shows only briefly, so the engine is
 * loaded now — while the game itself is loading — instead of on the first look at that screen, which used to wait a
 * second or two for it (more after the minute unused that frees it). Kept loaded through the quick looks of a start.
 */
function warmQuestWorker(model: string) {
  void questEngine.get(model).then(() => touchQuestWorker()).catch(() => {})
}

/**
 * `context.logsWatched`: the game's Logs folder is watched, so the logs tell the raids (electron/experimental/raidSignals.ts).
 * `context.identity`: the locked app's identity reader (captureIdentityFrame) — the mode selection and the traders'
 * screens only, no story pane parts.
 * A watching call answers `raid` (a raid is likely: nothing was copied), `busy` (an item lookup or a Kappa scan runs:
 * nothing was copied), `freshGame` (the game window came moments ago, src/import/storyScanTiming.ts) and `gameSince` (when
 * this game window was first seen: a new value is a new game start) besides what was read.
 */
export async function captureQuestFrame(watch = false, detail = false, context: { logsWatched?: boolean; identity?: boolean } = {}) {
  let freshGame: boolean | undefined
  let gameSince: number | undefined
  const identity = context.identity === true
  // The game's language (the player's choice in «Язык игры»): the engine, the words and the names of this look.
  const { language, model } = await gameLanguageNow()
  const reading: Reading = { language, model }
  if (watch && process.platform === 'win32') {
    // Nothing to read unless the game is in front (its process, not a window about it); then one cheap copy of its screen.
    const game = foregroundGame()
    if (!game) return { text: '', sourceName: '', gameWindow: false }
    const now = Date.now()
    freshGame = isFreshGame(game.since, now)
    gameSince = game.since
    // A raid the logs do not report (no Logs folder, an offline raid): no copy of the game's screen at all.
    if (raidLikely(now, context)) return { text: '', sourceName: '', gameWindow: true, raid: true, freshGame, gameSince, language }
    // An item lookup or a Kappa scan is running (electron/ocrQueue.ts): the player waits for those, the scanner yields.
    if (backgroundScansHeld(now)) return { text: '', sourceName: '', gameWindow: true, busy: true, freshGame, gameSince, language }
    if (freshGame) warmQuestWorker(model)
    const shot = grabGameDisplay()
    if (shot && !identity) {
      // The flea market (docs/flea-prices-from-players.md): its prices are read from this same copy, and the quest
      // scanner has nothing to read there — no whole-screen pass (~6 s of a core) while the player browses the flea.
      const flea = await lookAtFlea(shot, reading)
      if (flea.flea) return { text: '', sourceName: 'EscapeFromTarkov', gameWindow: true, observedAt: Date.now(), freshGame, gameSince, language, flea: { ...(flea.reading ? { reading: flea.reading } : {}) } }
    }
    if (shot) {
      // The print straight from the copy's bytes: an unchanged screen costs no image work at all.
      const fine = picturePrint(shot.data, shot.width, shot.height)
      const capturedAt = Date.now()
      const unchanged = unchangedFrame(lastWatch?.fine, fine)
      if (lastWatch && lastWatch.language === language && (identity || !lastWatch.partial) && (reuseStableReading(lastWatch, capturedAt, detail, unchanged) || reuseQuestReading(lastWatch, capturedAt, detail, similarFrame(lastWatch.fine, fine)))) {
        return { text: lastWatch.text, sourceName: lastWatch.sourceName, gameWindow: true, observedAt: lastWatch.at, freshGame, gameSince, language, ...(lastWatch.story ? { story: lastWatch.story } : {}), ...(lastWatch.profiles ? { profiles: lastWatch.profiles } : {}), ...(lastWatch.trader ? { trader: lastWatch.trader } : {}) }
      }
      const result = await readQuestFrame(shotFrame(shot), detail, 'EscapeFromTarkov', reading, true, identity)
      lastWatch = { fine, ...result, at: capturedAt, detail, reads: unchanged && lastWatch?.detail === detail ? lastWatch.reads + 1 : 1, partial: identity, language }
      return { ...result, gameWindow: true, observedAt: lastWatch.at, freshGame, gameSince, language }
    }
    if (gameCaptureAvailable()) {
      if (!blackFallback.useful && now - blackFallback.triedAt < BLACK_FALLBACK_RETRY_MS) return { text: '', sourceName: '', gameWindow: true, freshGame, gameSince, language }
      blackFallback = { triedAt: now, useful: false }
    }
  }
  if (watch) {
    const names = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 0, height: 0 } })
    if (!names.some((source) => isTarkovWindow(source.name))) {
      lastWatch = null
      return { text: '', sourceName: '', gameWindow: false }
    }
    const windows = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: PROBE_SIZE })
    const probe = windows.find((source) => isTarkovWindow(source.name))
    if (!probe) {
      lastWatch = null
      return { text: '', sourceName: '', gameWindow: false }
    }
    // The probe itself (160 × 90) is the print.
    const fine = probe.thumbnail.isEmpty() ? null : new Uint8Array(probe.thumbnail.toBitmap())
    const unchanged = Boolean(fine && unchangedFrame(lastWatch?.fine, fine))
    // Hideout and menus barely move between checks — reuse the last reading instead of OCR.
    if (fine && lastWatch && lastWatch.language === language && (identity || !lastWatch.partial) && (reuseStableReading(lastWatch, Date.now(), detail, unchanged) || reuseQuestReading(lastWatch, Date.now(), detail, similarFrame(lastWatch.fine, fine)))) {
      return { text: lastWatch.text, sourceName: lastWatch.sourceName, gameWindow: true, observedAt: lastWatch.at, freshGame, gameSince, language, ...(lastWatch.story ? { story: lastWatch.story } : {}), ...(lastWatch.profiles ? { profiles: lastWatch.profiles } : {}), ...(lastWatch.trader ? { trader: lastWatch.trader } : {}) }
    }
    const sources = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 1920, height: 1080 } })
    const game = sources.find((source) => isTarkovWindow(source.name))
    if (!game || game.thumbnail.isEmpty()) return { text: '', sourceName: game?.name ?? '', gameWindow: Boolean(game), freshGame, gameSince, language }
    // Black here too: nothing to read, and no reason to come back soon.
    if (isBlank(game.thumbnail.toBitmap())) return { text: '', sourceName: game.name, gameWindow: true, freshGame, gameSince, language }
    blackFallback.useful = true
    const capturedAt = Date.now()
    const result = await readQuestFrame(game.thumbnail, detail, game.name, reading, true, identity)
    lastWatch = fine ? { fine, ...result, at: capturedAt, detail, reads: unchanged && lastWatch?.detail === detail ? lastWatch.reads + 1 : 1, partial: identity, language } : null
    return { ...result, gameWindow: true, observedAt: capturedAt, freshGame, gameSince, language }
  }
  const sources = await desktopCapturer.getSources({
    types: ['window', 'screen'],
    thumbnailSize: { width: 1920, height: 1080 },
  })
  const game = sources.find((source) => isTarkovWindow(source.name))
  const preferred = game ?? sources.find((source) => source.id.startsWith('screen'))
  if (!preferred) return { text: '', sourceName: '', gameWindow: false, storedFrames: await countScanFrames(), language }
  const gameWindow = Boolean(game) || isTarkovWindow(preferred.name)
  const prepared = prepareImage(preferred.thumbnail)
  const result = await recognizeQuestImage(prepared, preferred.name, model)
  const storedFrames = await persistFrame(prepared)
  return { ...result, gameWindow, storedFrames, observedAt: Date.now(), language }
}

/**
 * The identity reader of the locked app — the sign-in and subscription screens (audit P4a; #202 «персонаж должен
 * находиться сразу при первом запуске»): a game started before the sign-in shows «Выбор профиля и режима» only then.
 * The screen is copied and read only within a game start — a game window not seen before, for FRESH_GAME_MS
 * (src/import/storyScanTiming.ts, electron/experimental/gameWindow.ts) — and then only for the mode selection and the
 * traders' screens. At any other time nothing is copied: the answer says only whether the game is in front. No raid
 * report from the logs here: the minimap left open counts as a likely raid too.
 */
export async function captureIdentityFrame() {
  if (process.platform !== 'win32') return { text: '', sourceName: '', gameWindow: false }
  const game = foregroundGame()
  if (!game) return { text: '', sourceName: '', gameWindow: false }
  if (!isFreshGame(game.since, Date.now())) return { text: '', sourceName: '', gameWindow: true, freshGame: false, gameSince: game.since }
  return captureQuestFrame(true, true, { identity: true })
}

/**
 * Fallback for capture failures: a screenshot taken after this profile/mode watch started. Never while a raid is likely
 * (the minimap, a position screenshot, movement: electron/experimental/raidSignals.ts; without the logs' word, the minimap
 * left open counts too), and only one young enough for the scanner to use (STORY_SCAN_TIMING.screenshotMaxAgeMs): an
 * older one was read and thrown away before (audit P5d).
 */
export async function captureQuestScreenshot(after: number) {
  const now = Date.now()
  if (raidLikely(now)) return null
  const file = await readFreshQuestScreenshot(screenshotsFolder(), Math.max(after, now - STORY_SCAN_TIMING.screenshotMaxAgeMs), now)
  if (!file) return null
  const key = `${file.file}:${file.modifiedAt}:${file.size}`
  const reading = await gameLanguageNow()
  if (lastScreenshot?.key === key && lastScreenshot.language === reading.language) return { ...lastScreenshot, gameWindow: true }
  const image = nativeImage.createFromBuffer(file.data)
  if (image.isEmpty()) return null
  const result = await readQuestFrame(image, true, 'EFT screenshot', reading, false)
  lastScreenshot = { key, ...result, observedAt: file.modifiedAt, language: reading.language }
  return { ...lastScreenshot, gameWindow: true }
}

/** OCR for a small screen region (the game's exit list), in the game's language; small UI text is upscaled first. */
export async function recognizeRegion(image: NativeImage, model?: string) {
  const { width } = image.getSize()
  const scaled = width && width < 1000 ? image.resize({ width: width * 2, quality: 'best' }) : image
  return (await recognizeQuestImage(scaled, 'region', model ?? (await gameLanguageNow()).model)).text
}

/** The item card's engine, for the game's language: one line, the item's name inside the game's tooltip. */
const tooltipEngine = languageEngine(async (model) => {
  const langPath = await ocrLanguagePath(model)
  const next = await createWorker(model, 1, { langPath, cachePath: langPath, gzip: false })
  await next.setParameters(TOOLTIP_OCR_PARAMETERS)
  return next
})
/** The item card's one-line reading: longer than this and the engine is taken to have hung. */
const TOOLTIP_OCR_TIMEOUT_MS = 8_000

const dropTooltipEngine = () => tooltipEngine.drop()
async function tooltipOcr(model?: string) {
  return tooltipEngine.get(model ?? (await gameLanguageNow()).model)
}

/**
 * The text of the game's name tooltip, prepared as black-on-white BGRA pixels (see tooltipForOcr): a grey PGM, exactly
 * the grey levels a PNG of it carried (electron/ocrPicture.ts).
 */
export async function recognizeTooltip(pixels: { width: number; height: number; data: Uint8Array }) {
  const picture = bgraToPgm(pixels.data, pixels.width, pixels.height)
  const ocr = await tooltipOcr()
  try {
    // The player waits for the card: before any background reading waiting. One line reads in well under a second.
    const result = await runOcrJob(() => ocr.recognize(picture), 'interactive', TOOLTIP_OCR_TIMEOUT_MS)
    return ocrText(result.data.text).replace(/\s+/g, ' ').trim()
  } catch (error) {
    // A hung engine is dropped: the next key press starts a fresh one instead of waiting on it for good.
    if (isOcrTimeout(error)) dropTooltipEngine()
    throw error
  } finally {
    touchTooltip()
  }
}

/**
 * The item card's engine (~100 MB) goes after 5 minutes unused (was 10): sorting the stash keeps it, a raid without a
 * lookup frees it. It is loaded on the first key press (warmUpOcr, while the screen is searched for the tooltip), no
 * longer 4 seconds after every app start: that cost every player a second or two of a processor core and 100 MB, often
 * while the game itself was loading, for a lookup they might never make. The price: the first lookup of a session (or
 * after 5 idle minutes) waits about a second longer for its reading.
 */
const touchTooltip = idleRelease(5 * 60_000, dropTooltipEngine)

/** One flea line: longer than this and the engine is taken to have hung (the item card's limit). */
const FLEA_LINE_TIMEOUT_MS = TOOLTIP_OCR_TIMEOUT_MS

/** The copy the flea lines of the current look are cut from. */
let fleaShot: { shot: GameShot; reading: Reading } | null = null
const fleaWatch = createFleaWatch((rect, unit) => recognizeFleaLine(rect, unit), Date.now, () => fleaShot?.reading.language)

async function lookAtFlea(shot: GameShot, reading: Reading): Promise<FleaLook> {
  fleaShot = { shot, reading }
  try {
    return await fleaWatch.look({ width: shot.width, height: shot.height, data: shot.data, channels: 4, bgr: true })
  } catch {
    // An engine that failed: the list is read again on the next look.
    fleaWatch.reset()
    return { flea: true }
  } finally {
    fleaShot = null
  }
}

/**
 * One line of the flea's list (a seller, a name, «Всего 1 ⚒ 40/40», the version line) by the item card's engine — one
 * line of text, black on white, as a tooltip — at background priority: an item lookup goes first (electron/ocrQueue.ts).
 * Scaled to the size the card's text is read at (×3 of 1080p).
 */
async function recognizeFleaLine(rect: FleaRect, unit: number) {
  const current = fleaShot
  if (!current) return ''
  const picture = tooltipForOcr(current.shot, rect, Math.max(1, Math.round(12 / unit) / 4))
  const ocr = await tooltipOcr(current.reading.model)
  try {
    const result = await runOcrJob(() => ocr.recognize(bgraToPgm(picture.data, picture.width, picture.height)), 'background', FLEA_LINE_TIMEOUT_MS)
    return ocrText(result.data.text).replace(/\s+/g, ' ').trim()
  } catch (error) {
    if (isOcrTimeout(error)) dropTooltipEngine()
    throw error
  } finally {
    touchTooltip()
  }
}

/** Loads the OCR model ahead of the first lookup. */
export async function warmUpOcr() {
  await tooltipOcr()
  touchTooltip()
}

export { clearScanFrames, countScanFrames, MAX_SCAN_FRAMES } from './scanFrameBuffer.js'

async function persistFrame(image: Buffer | NativeImage) {
  try {
    const png = Buffer.isBuffer(image) ? image : image.toPNG()
    return await saveScanFrame(png)
  } catch {
    return countScanFrames()
  }
}

async function recognizeQuestImage(image: Buffer | NativeImage, sourceName: string, model: string) {
  const ocr = await questEngine.get(model)
  try {
    const payload = Buffer.isBuffer(image) ? image : ocrInput(image)
    const result = await questOcrJob(() => ocr.recognize(payload, {}, textOutput(model)))
    return { text: readingText(result.data, model), sourceName }
  } finally {
    touchQuestWorker()
  }
}

/** The whole-screen pass with word boxes: they place the story pane parts (anchors «ИСТОРИЯ», «Главные задачи»). */
async function recognizeQuestWords(frame: GameFrame, model: string) {
  const ocr = await questEngine.get(model)
  try {
    const payload = frameInput(frame)
    const result = await questOcrJob(() => ocr.recognize(payload, {}, { text: true, blocks: true }))
    return { text: readingText(result.data, model), words: ocrWordBoxes(result.data.blocks) }
  } finally {
    touchQuestWorker()
  }
}

/**
 * One game frame for the quest scanner. The story pane is read part by part (src/import/storyPaneLayout.ts): while it
 * stays open — the player flips chapters — straight from the last layout, without the whole-screen pass; otherwise
 * after a whole-screen pass has found it. Menu probes (`detail` off) are read as before.
 */
async function readQuestFrame(source: NativeImage | GameFrame, detail: boolean, sourceName: string, reading: Reading, remember = true, identity = false): Promise<{ text: string; sourceName: string; story?: StoryPaneReading; profiles?: ModeSelectCard[]; trader?: TraderScreenReading }> {
  const frame = 'bgra' in source ? source : imageFrame(source)
  const { language, model } = reading
  if (!detail) {
    const { text } = await recognizeQuestImage(prepareImage(frame.image(), 1100, true), sourceName, model)
    return { text, sourceName }
  }
  // Read as it is when its size is right (no image object for the whole pass); prepareImage otherwise. A screen of
  // another shape (21:9, 32:9, 16:10) is read as the game's 16:9 menu area alone (owner, 31.10.2026: «программа сама
  // должна определять какой размер экрана»): the dark sides go, and the menus keep the 16:9 text size instead of being
  // shrunk with them. Everything below — word boxes, the pane parts, the remembered layout — is of that picture.
  const box = gameUiBox(frame)
  const whole = box.width === frame.width && box.height === frame.height
  const prepared = whole && frame.width >= 900 && frame.width <= 2020 ? frame
    : imageFrame(prepareImage(whole ? frame.image() : frame.image().crop(box), 1920, false))
  const size = { width: prepared.width, height: prepared.height }
  if (!identity && storyLayout && storyLayout.width === size.width && storyLayout.height === size.height) {
    const story = await readStoryPane(prepared.image(), storyLayout.rects, model)
    if (story) return { text: storyPaneText(story), sourceName, story }
    if (remember) storyLayout = null
  }
  const full = await recognizeQuestWords(prepared, model)
  // «Выбор профиля и режима» at the game's start: the nickname and every mode's level (src/import/modeSelectScreen.ts).
  if (isModeSelectText(full.text, language)) {
    const profiles = await readModeSelect(prepared.image(), full.words, model, language, closeUpSource(frame, prepared, box, whole))
    return { text: full.text, sourceName, ...(profiles.length ? { profiles } : {}) }
  }
  // The traders' screen: the nickname and the level of the mode the game is in (the player is there often).
  // The loyalty badges also on a frame whose «Текущее отношение» or «(вы)» the pass did not read, as long as the strip of
  // traders' portraits is there (report №197, owner 19.11.2026: «чтобы программа искала чаще уровни… постоянно актуальные
  // данные»): their shapes cost no OCR.
  const loyaltyOnly = (): TraderScreenReading | null => {
    if (traderBadgeRects(full.words, prepared.image().getSize(), language).length < TRADER_STRIP_MIN) return null
    const loyalty = readTraderLoyalty(prepared.image(), full.words, language)
    return loyalty ? { loyalty } : null
  }
  // A German, Japanese… game whose standing words the OCR misread (the players' screenshots: «現在の状態» as «watcowne.»): the
  // strip of the traders' portraits is enough to look for the nickname and the level (each still confirmed close up).
  const portraits = () => Boolean(extraGameLanguage(language)) && traderBadgeRects(full.words, prepared.image().getSize(), language).length >= TRADER_STRIP_MIN
  const trader = isTraderScreenText(full.text, language) || portraits() ? await readTraderScreen(prepared.image(), full.words, model, language) : loyaltyOnly()
  const extra = trader ? { trader } : {}
  // The locked app's identity reader reads the mode selection and the traders' screens only (audit P4a).
  // The Tasks table itself (its column heads, rows with a location and a status) is never read as a story pane, whatever
  // word of it looked like the pane's «ИСТОРИЯ» (report 232: «Лаборатория» in a row of «Побочные»).
  if (identity || !isStoryPaneOcr(full.text) || isTasksTableText(full.text)) return { text: full.text, sourceName, ...extra }
  const rects = storyPaneRects(size, full.words, true)
  const story = rects ? await readStoryPane(prepared.image(), rects, model) : null
  if (!story) return { text: full.text, sourceName, ...extra }
  // The next frames start the body under the banner: another chapter's description has another length.
  const layout = storyPaneRects(size, full.words)
  if (remember) storyLayout = layout ? { width: size.width, height: size.height, rects: layout } : null
  return { text: full.text, sourceName, story, ...extra }
}

/** Title column 2× (the name on the banner art), status label 2× as one line, description and objectives as they are. */
async function readStoryPane(image: NativeImage, rects: StoryPaneRects, model: string): Promise<StoryPaneReading | null> {
  const ocr = await questEngine.get(model)
  try {
    // One queue job for the three reads, so another scan cannot run between them and the page mode is restored.
    return await questOcrJob(async () => {
      const read = async (rect: PaneRect, scale: number, mode: '6' | '7') => {
        const part = image.crop(rect)
        const scaled = scale === 1 ? part : part.resize({ width: Math.round(rect.width * scale), quality: 'best' })
        if (mode !== '6') await ocr.setParameters({ tessedit_pageseg_mode: mode })
        try {
          return readingText((await ocr.recognize(ocrInput(scaled), {}, textOutput(model))).data, model)
        } finally {
          if (mode !== '6') await ocr.setParameters({ tessedit_pageseg_mode: '6' })
        }
      }
      const title = await read(rects.title, 2, '6')
      const body = await read(rects.body, 1, '6')
      // Either part proves the pane: the name may sit on bright art, the headings may be scrolled away.
      if (!isStoryTitleText(title) && !isStoryObjectivesText(body)) return null
      const status = await read(rects.status, 2, '7')
      return { title, status, body }
    })
  } finally {
    touchQuestWorker()
  }
}

/** The grey pixels of a close-up, for reading the level's digits from their shapes (src/import/levelDigits.ts). */
function closeUpPicture(image: NativeImage) {
  const { width, height } = image.getSize()
  const bitmap = image.toBitmap()
  return bitmap.length >= width * height * 4 ? grayPicture(bitmap, width, height) : null
}

/**
 * The screen at its own resolution for the mode cards' close-ups: a 1440p or 4K screen is read brought down to 1080p, and
 * at that size the game's «0» loses its slash. `map` takes a box of the read picture to the screen, `scale` is the
 * screen's pixels to one of the read picture's.
 */
interface CloseUpSource { image: () => NativeImage; map: (rect: PaneRect) => PaneRect; scale: number }

/** The close-up source of a frame read as `prepared` (its menu area `box` when not `whole`); none when they are the same. */
function closeUpSource(frame: GameFrame, prepared: GameFrame, box: PaneRect, whole: boolean): CloseUpSource | undefined {
  const original = frame.full ?? { width: frame.width, height: frame.height, image: () => frame.image() }
  const toOriginal = original.width / frame.width
  const area = whole ? { x: 0, y: 0, width: frame.width, height: frame.height } : box
  const toFrame = area.width / prepared.width
  const scale = toFrame * toOriginal
  if (Math.abs(scale - 1) < 0.01) return undefined
  return {
    image: () => original.image(),
    scale,
    map: (rect) => {
      const x = Math.max(0, Math.round((area.x + rect.x * toFrame) * toOriginal)), y = Math.max(0, Math.round((area.y + rect.y * toFrame) * toOriginal))
      return { x, y, width: Math.max(1, Math.min(original.width - x, Math.round(rect.width * scale))), height: Math.max(1, Math.min(original.height - y, Math.round(rect.height * scale))) }
    },
  }
}

/** The card's «ник | уровень» line in `region` of the screen, found by its pixels (src/import/modeSelectScreen.ts nameLineBox). */
function nameLineRect(screenImage: NativeImage, region: PaneRect, unit: number): PaneRect | null {
  if (region.width < 8 || region.height < 8) return null
  const picture = closeUpPicture(screenImage.crop(region))
  const box = picture ? nameLineBox(picture, unit) : null
  return box ? { x: region.x + box.x0, y: region.y + box.y0, width: box.x1 - box.x0 + 1, height: box.y1 - box.y0 + 1 } : null
}

/** The nickname each card's close-up read in the last frame of the mode selection screen (confirmCards' `earlier`). */
let lastCloseUps: { at: number; names: Partial<Record<ModeSelectCard['mode'], string>> } | null = null

/**
 * The mode selection screen: each card's «ник | уровень» line once more, close up (3×), next to what the whole pass read,
 * and the level's digits read from their shapes in that close-up. Only the levels an OCR reading and the shapes agree on
 * are returned, and the nicknames two readings agree on (confirmCards). A few small reads, and only while this screen is open.
 */
async function readModeSelect(image: NativeImage, words: OcrWordBox[], model: string, language: GameLanguage, source?: CloseUpSource): Promise<ModeSelectCard[]> {
  const size = image.getSize()
  const headers = modeSelectHeaders(words, size, language)
  if (!headers.length) return []
  const screenImage = source ? source.image() : image
  const scale = source?.scale ?? 1
  const unit = interfaceUnit(size) * scale
  const ocr = await questEngine.get(model)
  try {
    const readings = await questOcrJob(async () => {
      // The nickname is Latin letters, digits, «_» and «-», the bar reads as «|», «!», «/», «\»: a whitelist keeps the
      // engine from turning a letter into a Cyrillic look-alike and dropping it (owner, 25.11.2026). Cleared after.
      await ocr.setParameters({ tessedit_char_whitelist: NAME_LEVEL_OCR_WHITELIST })
      try {
        const result: CardReadings[] = []
        for (const header of headers) {
          // Where the line is: the rows of the line the whole pass found (pulled out to the band's edges), else the band.
          const around = header.full?.box ?? header.band
          // The line found by its pixels and cut tight from the screen at its own resolution, 3× of a 1080p screen's
          // letters (owner, 25.11.2026: a wide box took the character art in and read «0_ | 25»); else the box as before.
          const tight = nameLineRect(screenImage, source ? source.map(around) : around, unit)
          const scaled = tight
            ? screenImage.crop(tight).resize({ width: Math.round(tight.width * 3 / scale), quality: 'best' })
            : image.crop(around).resize({ width: around.width * 3, quality: 'best' })
          const oneLine = Boolean(tight || header.full)
          if (oneLine) await ocr.setParameters({ tessedit_pageseg_mode: '7' })
          let data: Awaited<ReturnType<OcrWorker['recognize']>>['data']
          try {
            data = (await ocr.recognize(ocrInput(scaled), {}, { text: true, blocks: true })).data
            data = { ...data, text: readingText(data, model) }
          } finally {
            if (oneLine) await ocr.setParameters({ tessedit_pageseg_mode: '6' })
          }
          const found = findNameLevel(data.text ?? '')
          const lines = ocrLines(data.blocks)
          const picture = closeUpPicture(scaled)
          // The name's glyphs checked by their shapes: the game's slashed «0» is the digit whatever the OCR read
          // (src/import/nameGlyphs.ts; owner, 25.11.2026: «разделять, где цифра, а где буква»).
          const nameWord = found ? lines.flat().find((candidate) => candidate.text.includes(found.nickname)) : undefined
          const checked = found && nameWord && picture ? checkNameGlyphs(picture, nameWord, found.nickname) : null
          const line = found ? { ...found, ...(checked ? { nickname: checked.nickname, zeros: checked.zeros } : {}) } : undefined
          const full = header.full ? { nickname: header.full.nickname, level: header.full.level } : undefined
          const word = cardLevelWord(lines, oneLine)
          const digits = word && picture ? readLevelShapes(picture, word.bbox, [line?.level, full?.level]) : undefined
          result.push({ mode: header.mode, ...(full ? { full } : {}), ...(line ? { line } : {}), ...(digits ? { digits } : {}) })
        }
        return result
      } finally {
        await ocr.setParameters({ tessedit_char_whitelist: '' })
      }
    })
    const now = Date.now()
    const earlier = lastCloseUps && now - lastCloseUps.at < 30_000 ? lastCloseUps.names : {}
    lastCloseUps = { at: now, names: Object.fromEntries(readings.filter((reading) => reading.line).map((reading) => [reading.mode, reading.line!.nickname])) }
    return confirmCards(readings, earlier)
  } finally {
    touchQuestWorker()
  }
}

/**
 * The traders' screen: «LVL 12» of the current standing and the name before «(вы)», each once more close up (3×). The
 * level counts when an OCR reading and its digits' shapes agree, the name when the whole pass and the close-up do; null
 * when nothing does.
 */
async function readTraderScreen(image: NativeImage, words: OcrWordBox[], model: string, language: GameLanguage): Promise<TraderScreenReading | null> {
  const loyalty = readTraderLoyalty(image, words, language)
  const parts = traderScreenParts(words, image.getSize(), language)
  if (!parts.level && !parts.nickname) return loyalty ? { loyalty } : null
  const ocr = await questEngine.get(model)
  try {
    return await questOcrJob(async () => {
      const read = async (rect: { x: number; y: number; width: number; height: number }) => {
        const scaled = image.crop(rect).resize({ width: rect.width * 3, quality: 'best' })
        await ocr.setParameters({ tessedit_pageseg_mode: '7' })
        try {
          const { data } = await ocr.recognize(ocrInput(scaled), {}, { text: true, blocks: true })
          return { text: readingText(data, model), lines: ocrLines(data.blocks), scaled }
        } finally {
          await ocr.setParameters({ tessedit_pageseg_mode: '6' })
        }
      }
      const reading: TraderScreenReading = {}
      if (parts.level) {
        const close = await read(parts.level.box)
        const closeLevel = parseTraderLevel(close.text)
        const word = traderLevelWord(close.lines)
        const picture = word ? closeUpPicture(close.scaled) : null
        const digits = word && picture ? readLevelShapes(picture, word.bbox, [closeLevel, parts.level.value]) : undefined
        const level = confirmTraderLevel(parts.level.value, closeLevel, digits)
        if (level) reading.level = level
      }
      if (parts.nickname) {
        const close = await read(parts.nickname.box)
        const name = parseTraderNickname(close.text, language)
        // Its glyphs checked by their shapes, as on the mode cards: the game's slashed «0» is the digit (src/import/nameGlyphs.ts).
        const nameWord = name ? close.lines.flat().find((candidate) => candidate.text.includes(name)) : undefined
        const picture = nameWord ? closeUpPicture(close.scaled) : null
        const checked = name && nameWord && picture ? checkNameGlyphs(picture, nameWord, name) : null
        const spelled = checked?.nickname ?? name
        const fold = checked ? looseNickname : foldNickname
        if (spelled && fold(spelled) === fold(parts.nickname.value)) {
          reading.nickname = spelled
          if (checked) reading.zeros = checked.zeros
        }
      }
      if (loyalty) reading.loyalty = loyalty
      return reading.level || reading.nickname || reading.loyalty ? reading : null
    })
  } finally {
    touchQuestWorker()
  }
}

/** The traders' names on one strip that make a frame the traders' portraits (a quest's text names one or two). */
const TRADER_STRIP_MIN = 5

/** The loyalty badges of the last frames: a level counts once the next frame shows it too (confirmLoyalty). */
let lastLoyalty: { at: number; levels: Record<string, number> } | null = null

/**
 * The traders' loyalty levels: each badge in the top left of a portrait (I, II, III, a crown for IV), read from its
 * shape, not by OCR (src/import/traderLoyalty.ts). A few dozen pixels a trader, no OCR at all.
 */
function readTraderLoyalty(image: NativeImage, words: OcrWordBox[], language: GameLanguage): Record<string, number> | undefined {
  const levels: Record<string, number> = {}
  for (const badge of traderBadgeRects(words, image.getSize(), language)) {
    const bitmap = image.crop(badge.rect).toBitmap()
    const { width, height } = badge.rect
    if (bitmap.length < width * height * 4) continue
    const gray = new Uint8Array(width * height)
    for (let index = 0; index < gray.length; index += 1) gray[index] = Math.round((bitmap[index * 4]! + bitmap[index * 4 + 1]! + bitmap[index * 4 + 2]!) / 3)
    const level = classifyLoyaltyBadge(gray, width, height)
    if (level) levels[badge.key] = level
  }
  const now = Date.now()
  const previous = lastLoyalty && now - lastLoyalty.at < 30_000 ? lastLoyalty.levels : {}
  lastLoyalty = { at: now, levels }
  const confirmed = confirmLoyalty(levels, previous)
  return Object.keys(confirmed).length ? confirmed : undefined
}

const dropQuestEngine = () => questEngine.drop()

/** The quest scanner's engine goes after a minute unused (was 2): a raid frees it soon, the menus keep it busy anyway. */
const touchQuestWorker = idleRelease(60_000, dropQuestEngine)

/** A quest scanner reading; a hung engine is dropped so the next pass starts a fresh one (ocrQueue.ts). */
function questOcrJob<T>(job: () => Promise<T>) {
  return runOcrJob(job).catch((error: unknown) => {
    if (isOcrTimeout(error)) dropQuestEngine()
    throw error
  })
}

/** desktopCapturer names a window source by its title: the game's is exactly «EscapeFromTarkov» (gameWindow.ts). */
function isTarkovWindow(name: string) {
  return isGameWindowTitle(name)
}

function prepareImage(image: NativeImage, maxWidth = 1500, cropTable = true) {
  const size = image.getSize()
  if (!size.width || !size.height) return image
  const widescreen = size.width / size.height >= 1.3 && size.width >= 700
  // The Tasks table and the story pane start at the left edge of the game's menus (tabs, chapter title, «Главные
  // задачи»); only the right-hand «Предметы» panel is dropped. Measured inside the game's 16:9 menu area, so a 21:9 or
  // 32:9 screen loses its dark sides and keeps the same part of the menus as a 16:9 one (owner, 31.10.2026).
  const box = gameUiBox(size)
  const cropped = widescreen && cropTable
    ? image.crop({
        x: box.x,
        y: box.y,
        width: Math.min(size.width - box.x, Math.max(320, Math.round(box.width * 0.74))),
        height: box.height,
      })
    : image
  const width = cropped.getSize().width
  if (width < 900) return cropped.resize({ width: 1100, quality: 'better' })
  if (width > maxWidth + 100) return cropped.resize({ width: maxWidth, quality: 'better' })
  return cropped
}
