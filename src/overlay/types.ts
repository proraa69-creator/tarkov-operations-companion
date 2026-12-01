import type { PlayerPosition } from './screenshotPosition'
import type { ScreenshotKeyInfo } from './screenshotCheck'
import type { PictureQuery } from './iconMatch'
import type { GameLanguage, GameLanguageSetting } from '../import/gameLanguage'

export type { ScreenshotCheck, ScreenshotCheckFile, ScreenshotKeyInfo } from './screenshotCheck'

export interface QuestNeed {
  questId: string
  name: string
  trader: string
  count: number
  kappa: boolean
  purpose: string
}

/**
 * The recognised item's card: on «Карты» of the PC under «Вид», and on the phone of the account (owner, 15.10.2026:
 * «Информация о предмете будет появляться слева наверху на карте, под кнопкой вид»). The name is kept from the in-game
 * card it replaces.
 */
export interface ItemOverlayInfo {
  state: 'found'
  itemId: string
  name: string
  shortName: string
  iconUrl?: string
  /** Standard assembled weapon, not a reconstruction of the player's attachments. */
  weaponPreset?: boolean
  /** Flea price of the selected mode: the current lowest offer (or the 24-hour average, then `fleaAverage`). */
  fleaPrice?: number
  /** No current flea offer: `fleaPrice` is the 24-hour average. */
  fleaAverage?: boolean
  bestTrader?: { name: string; price: number }
  quests: QuestNeed[]
  kappa: boolean
  collector: boolean
  /** On the «Что не продавать» list of this mode: still needed for quests / hideout / Collector. */
  keep?: import('../raidprep/keepList').KeepBadge
  /** A friend or squad mate needs this item for a current quest (squad/mateNeeds.ts). */
  mate?: boolean
  /** Their Tarkov nicknames; empty from an older server (the badge then says «MATE»). */
  mateNames?: string[]
  /** How the tooltip lookup found it when not by the name at once (diagnostics): a remembered reading, the second
   * attempt's other OCR readings, or the picture check. */
  source?: 'memory' | 'retry' | 'picture'
}

export type ItemOverlayPayload =
  /** Nothing to show: a card not used yet, or one hidden while it was still reading (no spinner left running hidden). */
  | { state: 'idle' }
  | { state: 'loading' }
  | { state: 'not-found'; text?: string }
  | ItemOverlayInfo

/** electron/experimental/settings.ts: the item key, the Collector key and the position from the game's screenshots. */
export interface ExperimentalSettings {
  version: number
  itemLookup: boolean
  minimap: boolean
  tracking: boolean
  autoScreenshot: boolean
  screenshotIntervalMs: number
  itemKey: string
  collectorKey: string
  /** «Переход в приложение» (report 271): to the app and back; empty = none. */
  focusKey?: string
  playerMarker: 'arrow' | 'chevron' | 'dot'
  screenshotsDir: string
  /** «Отключить местоположение»: no position anywhere (electron/experimental/settings.ts). */
  minimapOff: boolean
  /** The game's language for the screen readers: the app's own, told by the renderer (src/import/gameLanguageSync.ts). */
  gameLanguage?: GameLanguageSetting
}

export interface ExperimentalStatus {
  hookReady: boolean
  hookError: string
  tracking: boolean
  screenshotsFolder: string
  /** Folders checked automatically, for the settings page. */
  screenshotCandidates: string[]
  /**
   * Newest screenshot in the followed folders since tracking started, and whether its name carries coordinates: its
   * folder, the coordinates read from its name, and whether it was too old to be the position now (apps from 16.10.2026).
   */
  lastScreenshot: { name: string; withCoordinates: boolean; at: number; folder?: string; position?: { x: number; y: number; z: number } | null; stale?: boolean } | null
  /** The owner's switch for every app as the main process has it (apps from 16.10.2026). */
  remoteMinimap?: boolean
  /** The owner's switch and the player's are both on: the screenshots folders are followed. */
  trackingOn?: boolean
  /** Every folder followed for the game's screenshots: whether it exists and is watched (the others are polled). */
  watchedFolders?: Array<{ folder: string; exists: boolean; watching: boolean }>
  /** When the last position went to «Карты» (and the phone); null: none since the start. */
  positionSentAt?: number | null
  /** The game's screenshot key: each screenshot it takes moves the player's dot (src/overlay/positionReadiness.ts). */
  screenshotKey: ScreenshotKeyInfo
  /** The app's hotkeys (item card, Collector scan). */
  otherKeys: string[]
  /** Administrator rights of this app; null = unknown (not Windows). */
  elevated: boolean | null
  /** Why the Windows functions (game window, keys) could not be loaded; empty when they work. */
  nativeError: string
  /** When the game window was last in front; null = not seen since the app started. */
  gameSeenAt: number | null
  /** Whether keys pressed while the game is in front reach this app (hidden: the game runs elevated). */
  gameKeys: 'visible' | 'hidden' | 'unknown'
  lastPosition: PlayerPosition | null
  raid: { inRaid: boolean; location?: string }
  /** Display mode of the game the last time it was in front. */
  displayMode: 'exclusive' | 'fullscreen' | 'normal' | 'unknown'
  /**
   * The game's language for the screen readers (electron/gameLanguage.ts): the player's choice, what the game's settings
   * file says (null: not found), the one used. Apps from 24.11.2026.
   */
  gameLanguage?: { setting: GameLanguageSetting; detected: GameLanguage | null; language: GameLanguage }
}

export type ExperimentalQuery =
  | { id: number; kind: 'item'; input: {
    text: string
    test?: boolean
    lines?: NearbyLine[]
    /** The text is the game's name tooltip (one full name). */
    tooltip?: boolean
    /** Second attempt: when this text names an item, remember these first readings as that item (see lookupMemory). */
    remember?: string[]
    /** The game's language the tooltip was read in (its names count too: src/data/gameNames.ts). Apps from 24.11.2026. */
    language?: GameLanguage
  } }
  /** Second attempt, picture check: the items the readings could name (src/overlay/iconMatch.ts). */
  | { id: number; kind: 'item-candidates'; input: { texts: string[] } }
  | { id: number; kind: 'item-picture'; input: PictureQuery }
  /** The item the picture search found by itself (src/overlay/pictureIndex.ts): its card, or «not found» when the catalog lacks it. */
  | { id: number; kind: 'item-id'; input: { id: string } }

/** An OCR line around the cursor and its distance from the cursor in screen pixels. */
export interface NearbyLine { text: string; distance: number }
