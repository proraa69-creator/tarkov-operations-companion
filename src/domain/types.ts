export type RaidMode = 'pvp' | 'pve' | 'seasonal'
export type MarkerType = 'quest' | 'extract' | 'key' | 'boss' | 'spawn' | 'cache' | 'danger' | 'landmark'
export type MarkerLayerId =
  | 'extract.pmc'
  | 'extract.scav'
  | 'extract.coop'
  | 'transit'
  | 'quest.zone'
  | 'quest.item'
  | 'key'
  | 'boss'
  | 'spawn'
  | 'spawn.pmc'
  | 'spawn.scav'
  | 'sniper'
  | 'hazard'
  | 'loot.valuable'
  | 'loot.weapon'
  | 'loot.medical'
  | 'loot.provision'
  | 'loot.technical'
  | 'loot.container'
  | 'loot.documents'
  /** «Модули на лабе» (owner, 30.11.2026): the rare modules that lie loose on Labs only (src/data/labModuleSpawns.json). */
  | 'loot.module'
  | 'loot.guaranteed'
  | 'loot.key'
  | 'landmark'
  | 'switch'
  | 'btr'
export type ExtractFaction = 'pmc' | 'scav' | 'coop' | 'unknown'
export type TaskProgressStatus = 'unknown' | 'locked' | 'available' | 'active' | 'completed' | 'failed'
/**
 * `manual-fix`: «Ручная отметка» (owner, 15.10.2026), the player's own mark for a quest a bug got wrong. `manual`: the
 * marks of versions before 0.5 (nothing creates them now).
 */
export type ProgressSource = 'manual' | 'manual-fix' | 'eft-log' | 'profile-import' | 'backup' | 'migration' | 'inferred' | 'screen-scan'

export interface TaskRequirement {
  taskId: string
  allowedStatuses: Array<'complete' | 'failed' | 'active'>
  group?: string
}

/**
 * Story chapters marked by hand. A chapter's status and stage live in the story layer of `questInputs`, as a reading would; here is what
 * no reading has: chapter → stage → goal → its mark (data/storyRoutes.ts, progression/storyStageGoals.ts), and the answers that choose a route.
 */
export interface StoryManual {
  /** `layout`: the chapter's stage layout the marks were made in (src/data/storyStageRemap.ts); none: the first one. */
  chapters: Record<string, { marks: Record<string, Record<string, number>>; layout?: number }>
  choices: Record<string, string>
}

export interface TaskProgressRecord {
  taskId: string
  status: 'active' | 'completed' | 'failed'
  source: ProgressSource
  updatedAt: string
  /** An `eft-log` decision taken from the server's records (another PC's logs), src/quests/questEngine.ts. */
  origin?: 'server'
  inferredFromTaskId?: string
  currentStageIndex?: number
  /** Latest visible objectives, not a prediction from the chapter's sequence. */
  storyObjectives?: StoryObjectiveReading[]
}

// The quest-state engine's inputs (src/quests/questEngine.ts), kept per mode in ModeProgress.questInputs.
/** One source's word on a quest: its status and when it was seen (ISO, UTC). */
export interface QuestObservation { status: 'active' | 'completed' | 'failed'; at: string }
/** A manual mark: `cleared` is «Снять отметку», kept as a tombstone so it syncs too. */
/** `absent`: «У меня нет этого квеста», the quest goes back to not taken (src/quests/questEngine.ts). */
export interface ManualMark { status: 'active' | 'completed' | 'cleared' | 'absent'; at: string }

/** What each source said, per quest id, never merged (ModeProgress.questInputs). */
export interface QuestInputLayers {
  log: Record<string, QuestObservation>
  server: Record<string, QuestObservation>
  manual: Record<string, ManualMark>
  /** Tasks-table readings (source 'screen-scan'): every mode (owner, 01.11.2026). */
  table: Record<string, TaskProgressRecord>
  /** Story-pane readings of chapters (source 'screen-scan'): stage and objectives. */
  story: Record<string, TaskProgressRecord>
  /** `manual` records of older versions. */
  legacy: Record<string, TaskProgressRecord>
  /**
   * The account's copy from the server (PUT /v1/me/quest-mirror/:mode): another PC's decisions, or this one's from before
   * the logs the game still keeps. Fills a gap only (owner, 03.11.2026). Missing on older profiles and on the server.
   */
  mirror?: Record<string, TaskProgressRecord>
}

export interface StoryObjectiveReading {
  id: string
  text: string
  optional: boolean
  completed: boolean
  /** Catalogue reference for map points only; never a displayed stage number. */
  stageIndex?: number
  current?: number
  total?: number
  /** The grey hint line under the objective in the game («Для ремонта понадобится набор инструментов»). */
  hint?: string
}

/** Where an objective value came from. `sync` = another device / the server copy whose origin is unknown. */
export type ObjectiveSource = 'log' | 'ocr' | 'manual' | 'sync'

/** Per-mode state of one quest objective, keyed by the tarkov.dev objective id (names are display only). */
export interface ObjectiveProgress {
  objectiveId: string
  taskId: string
  /** tarkov.dev objective type (giveItem, visit, shoot…) or 'unknown'. */
  type: string
  target: number
  current: number
  /** Set when `current >= target`. */
  completedAt?: string
  source: ObjectiveSource
  /** 0…1: manual 1, log 0.95, OCR ≤ 0.8. */
  confidence: number
  observedAt: string
}

export type ProgressEventType = 'objective' | 'task-status' | 'undo' | 'conflict-resolved'

/** One recorded change of quest/objective state with its provenance (spec table `progress_events`). */
export interface ProgressEvent {
  id: string
  mode: RaidMode
  taskId: string
  objectiveId?: string
  eventType: ProgressEventType
  /** Objective: current count (null = no record). Task: status (null = no record). */
  oldValue: number | string | null
  newValue: number | string | null
  source: ObjectiveSource
  confidence: number
  observedAt: string
  /** Automatic changes can be undone from «История изменений». */
  reversible: boolean
  undoneAt?: string
  /** Event id this undo / resolution refers to. */
  refersTo?: string
  /** Already stored on the server. */
  synced?: boolean
}

/** A log-confirmed completion that would override the user's manual «not done»: applied only after asking. */
export interface ObjectiveConflict {
  objectiveId: string
  taskId: string
  incoming: ObjectiveProgress
  detectedAt: string
}

export interface ModeRegistration {
  status: 'unregistered' | 'registered'
  enteredNickname?: string
  nickname?: string
  accountId?: number
  verifiedAt?: string
}

export interface PlayerProfileSnapshot {
  accountId: number
  nickname: string
  experience: number
  level: number
  faction: 'usec' | 'bear' | 'unknown'
  prestige: number
  accountType?: string
  totalInGameTime?: number
  equipment?: Array<{ itemId: string; slotId: string }>
  fetchedAt: string
  upstreamUpdatedAt?: string
}

/**
 * Where the mode's level last came from (owner, 13.10.2026: «побеждают свежие, но приоритет у тарков дев»): the newer
 * reading wins; Tarkov.dev keeps the anchor when the game's screen shows the same level (it knows the exact experience).
 */
export interface LevelAnchor {
  level: number
  /** When the level was true: the game's screen at that moment, Tarkov.dev's update time of the profile, or the entry's time. */
  observedAt: string
  /**
   * `manual`: «Указать уровень» on the mode's card (owner, 27.11.2026), the player's own entry while no reading has the level
   * (src/domain/progress.ts setManualLevel). A newer reading of the game or Tarkov.dev replaces it.
   */
  source: 'screen' | 'tarkov-dev' | 'manual'
  /**
   * A screen reading whose digits were also read from their shapes (src/import/levelDigits.ts). Readings stored before
   * 14.10.2026 were OCR alone, which took the game's «3» for a «5» (PvE 39 shown as 59): any newer reading replaces those.
   */
  checked?: true
  /** Total experience (Tarkov.dev only): quest experience after the anchor adds to it. */
  experience?: number
}

export interface ModeProgress {
  registration: ModeRegistration
  playerSnapshot?: PlayerProfileSnapshot
  /**
   * The level the mode's quests and items are filtered by. Without an anchor: the level the quests completed in the mode prove
   * at least (src/profile/questExperience.ts levelProvenByQuests), shown as «Уровень не ниже N»; 1 without any.
   */
  playerLevel: number
  /** The level's source and time; `playerLevel` may be higher by the experience of quests completed since. */
  levelAnchor?: LevelAnchor
  faction: 'usec' | 'bear' | 'unknown'
  prestige: number
  /**
   * Since when `prestige` is the player's own value: the level chosen in «Престиж +» (owner, 15.10.2026). A later game
   * reading (Tarkov.dev) after it may raise it, never lower it. Undefined: the prestige is Tarkov.dev's.
   */
  prestigeSetAt?: string
  /**
   * The quest-state engine's output (src/quests/questEngine.ts resolveQuestStates over `questInputs`): written only by
   * it, read by everything. Kept in the stored profile so older readers work.
   */
  taskProgress: Record<string, TaskProgressRecord>
  /** What each quest source said, kept apart (src/quests/questInputs.ts). Missing in profiles of 0.6.0.41 and older. */
  questInputs?: QuestInputLayers
  /** Story chapters marked by hand (components/StoryChapterPanel.tsx). */
  storyManual?: StoryManual
  trackedTaskIds: string[]
  favoriteItemIds: string[]
  raidItemIds: string[]
  hideoutLevels: Record<string, number>
  /** «Что не продавать»: how many of each item the player says they already have (found / bought), per mode. */
  itemCounts?: Record<string, number>
  seasonId?: string
  lastLogSyncAt?: string
  logCharacterId?: string
  /** The latest trusted profile reset of this character the records were cut at (src/import/logApply.ts logEpochChange). */
  logResetAt?: string
  /**
   * When the mode's current character or the history since its last reset began (a character change or a trusted reset,
   * src/import/logApply.ts): every quest, story and objective record older than this was dropped then. Undefined until one.
   */
  logEpochAt?: string
  /**
   * The floor of 0.6.0.40/41: «Престиж +» or a nickname change at the press. No longer written: a profile that has one gets
   * a pending `resetMarker` instead at load (src/domain/progress.ts). A press's floor is `logResetAt` now (floorAfterReset).
   */
  modeResetAt?: string
  /**
   * A new nickname of versions up to 0.6.0.345 (and «Престиж +» / «Вайп» of versions before 0.6.0.233): the game's profile may be another since `at`. While pending, the
   * logs before it still count (it may be an app-only reset); the game's own reset after it in the logs (a new profile id,
   * a quest taken again after its hand-in, the prestige / new-profile request) becomes the floor and resolves it
   * (`resolvedAt`). src/state/AppState.tsx applyLogState.
   */
  resetMarker?: { kind: 'prestige' | 'wipe' | 'nickname'; at: string; resolvedAt?: string }
  /**
   * The times of this app's reset presses (newest last, a few): such a time is the press's floor, or a server's answer
   * repeating it, never the game's own reset (floorAfterReset, src/state/AppState.tsx applyLogState).
   */
  appResetTimes?: string[]
  /** Objective state keyed by objectiveId (schema v6). */
  objectiveProgress: Record<string, ObjectiveProgress>
  /** Newest last; capped (see MAX_LOCAL_EVENTS). */
  progressEvents: ProgressEvent[]
  objectiveConflicts: ObjectiveConflict[]
  /** Kept on this PC, not sent anywhere. Missing until this version's first start, and after what empties the mode. */
  tableSync?: TableSyncState
}

/** The first sync of a mode's Tasks table on this PC (src/import/tableSync.ts). */
export interface TableSyncState {
  /** When this PC began it, with the mended reader: a record of a title the old reader invented from before this goes (src/quests/questChain.ts). */
  startedAt: string
  /** The quests the table's readings named so far. */
  seen: string[]
  /** The visits to the table that counted. */
  visits: number
  /** It ended: the table is read no more, the logs go on. */
  doneAt?: string
}

export interface LocalProfile {
  schemaVersion: 7
  id: string
  displayName: string
  createdAt: string
  updatedAt: string
  selectedMode: RaidMode
  modes: Record<RaidMode, ModeProgress>
}

export interface GameMap {
  id: string
  name: string
  subtitle: string
  raidTime: number
  players: string
  difficulty: 'Низкая' | 'Средняя' | 'Высокая' | 'Экстремальная'
  imageUrl?: string
  tileUrl?: string
  bounds?: [[number, number], [number, number]]
  /** Game-space bounds of the SVG scheme when they differ from the tile bounds (tarkov.dev `svgBounds`, e.g. Reserve). */
  svgBounds?: [[number, number], [number, number]]
  transform?: [number, number, number, number]
  coordinateRotation?: number
  tileSize?: number
  minZoom?: number
  maxZoom?: number
  accent: string
  floors?: string[]
  layers?: MapFloorLayer[]
  markerCount: number
  attribution?: string
  /** Named places of the map (tarkov.dev maps.json `labels`, game x/z), used to anchor curated markers by name. */
  labels?: Array<{ text: string; x: number; z: number }>
}

/** How a map is drawn: tarkov.dev's top-down render tiles («Спутник») or its vector SVG scheme («Схема»). */
export type MapView = 'satellite' | 'digital'

export interface MapFloorExtent {
  height: [number, number]
  /** Game-space [x, z] rectangles; absent means the whole map. */
  bounds?: Array<[[number, number], [number, number]]>
}

export interface MapFloorLayer {
  svgLayer?: string
  id?: string
  name: string
  imageUrl?: string
  tileUrl?: string
  heightRange?: [number, number]
  extents?: MapFloorExtent[]
  /** True when the floor has its own tiles/svg instead of reusing the main map. */
  ownTiles?: boolean
}

export interface BossGear {
  name: string
  iconUrl?: string
  slot?: string
}

export interface BossInfo {
  key?: string
  name: string
  portraitUrl?: string
  spawnChance?: number
  locationChance?: number
  locationName?: string
  escorts?: string[]
  gear?: BossGear[]
  health?: number
}

export interface PossibleSpot {
  kind: 'item' | 'zone'
  /** 1-based position of this point among the objective's candidates on the map. */
  index: number
  /** Number of candidate points of the objective on this map. */
  count: number
}

export type KeycardColor = 'red' | 'green' | 'blue' | 'violet' | 'yellow' | 'black' | 'blue-marking' | 'residential' | 'access'

export interface MarkerLock {
  /** Key or keycard item id (tarkov.dev). */
  keyId?: string
  keyName: string
  /** Set for TerraGroup Labs keycards and other card readers. */
  keycard?: KeycardColor
  needsPower?: boolean
  /** tarkov.dev `lockType`: a door, a car door / trunk, or a locked container. */
  kind?: 'door' | 'trunk' | 'container'
}

export interface MapMarker {
  id: string
  mapId: string
  type: MarkerType
  layerId?: MarkerLayerId
  /** On the wire only: the marker's own layer while `layerId` names one older apps know (src/data/catalogWire.ts). */
  wireLayer?: MarkerLayerId
  title: string
  description: string
  position: [number, number]
  outline?: Array<[number, number]>
  floor?: string
  heightRange?: [number, number]
  /** Game-space Y of the point, used to pick the floor. */
  height?: number
  /** Position is a guess (e.g. map center), not a known objective point. */
  approximate?: boolean
  boss?: BossInfo
  questId?: string
  /** tarkov.dev objective id; all markers of one objective share it (and one icon). */
  objectiveId?: string
  /**
   * The point is one of several candidates of one quest objective: the item spawns at one of them
   * (`kind: 'item'`) or any of the close-together zones counts (`kind: 'zone'`). Shown as «Возможное место».
   */
  possibleSpot?: PossibleSpot
  /**
   * A quest-item point that stands for several spawns close together (mapMarkerAdapter.ts ITEM_SPOT_MERGE_METRES):
   * how many, and their floors when they are on more than one (the point then has no `floor`).
   */
  nearbySpots?: { count: number; floors?: string[] }
  /** Locked door / keycard reader: which key opens it. */
  lock?: MarkerLock
  /**
   * The data says this spawn is certain («Спавн 100 %»): a boss with a 100 % spawn chance in the loaded mode, or a quest
   * item with a single listed spawn position. Never set from guesses; loose loot has no chance in the data.
   */
  guaranteedSpawn?: boolean
  /** «Модули на лабе»: what may lie at the point and its chance per raid, likeliest first (the picture is the first one's). */
  moduleItems?: Array<{ itemId: string; chance: number }>
  /** One of a group of spots, one of which holds the item every raid: «Возможная точка спавна». */
  possibleSpawn?: boolean
  /** A loose key spot (layer «Ключи»): how many keys may lie there. */
  keyCount?: number
  /** The key spots of one locked room drawn as one point: how many spots the room has (src/maps/lockedRoomSpots.ts). */
  roomSpots?: number
  /** A spot players described (where on it the item lies): its own point at any zoom, never one of a heap (lockedRoomSpots.ts). */
  ownSpot?: boolean
  /** A loose key spot: every key that may lie there («Нужные ключи» filters by them). */
  keyIds?: string[]
  /** A loose loot spot: every item that may lie there («Найти точку…» finds them by name, src/maps/mapSearch.ts). */
  lootIds?: string[]
  /** Photos of the place (a key players found where the feed has none, src/data/extraKeySpots.ts). */
  spotPhotos?: Array<{ file: string; ru: string; en: string }>
  stageIndex?: number
  itemId?: string
  extractId?: string
  extractFaction?: ExtractFaction
  source?: string
  requiresPower?: boolean
  /** An exit's levers drawn on the map (their marker ids, `<map>-switch-<tarkov.dev id>`): «Где включить» on its card (report 296). */
  powerSwitchIds?: string[]
  requiresItem?: boolean
  requiresCoop?: boolean
  meta?: string
  /** A battle pass document: which of them lie here (src/data/battlePassDocuments.ts); a spot can hold two. */
  documentKinds?: string[]
  /**
   * The owner's description of a quest point «где и что искать» in the app's language, and the curated requirements
   * linked to this point (src/data/questPointOverrides.ts, src/data/questRequirementOverrides.ts).
   */
  hint?: MarkerHint
}

/** What the owner wrote for players at a quest point. */
export interface MarkerHint {
  title?: string
  text?: string
  /** Items / keys the owner linked to this point (resolved names, for the tooltip). */
  needs?: Array<{ itemId: string; name: string; iconUrl?: string; kind: string; count: number }>
  /** The point constructor (owner, 16.10.2026): catalog items to look for here (ids, then resolved) and photos of the place. */
  itemIds?: string[]
  items?: Array<{ itemId: string; name: string; iconUrl?: string }>
  photoIds?: string[]
  /** «Требования рейда» (map editor, 10.11.2026): catalog items needed here (ids, then resolved) and a short condition. */
  requiredItemIds?: string[]
  requiredItems?: Array<{ itemId: string; name: string; iconUrl?: string }>
  conditions?: string
}

/** A quest point's description, gathered on the quest for its card (objective / stage it belongs to). */
export interface QuestPointHint {
  markerId: string
  mapId: string
  objectiveId?: string
  stageIndex?: number
  title?: string
  text: string
  /** Catalog items to look for and photos of the place (the point constructor). */
  items?: Array<{ itemId: string; name: string; iconUrl?: string }>
  photoIds?: string[]
}

/** Kinds of the requirements the owner adds in the quest constructor (src/data/questRequirementOverrides.ts). */
export type CuratedRequirementKind = 'bring' | 'handover' | 'find' | 'key' | 'plant' | 'use'

export interface QuestStage {
  id: string
  title: string
  description: string
  mapIds: string[]
  optional?: boolean
  landmarkHints?: string[]
  /** Extra strings for OCR matching of the in-game Tasks → Story detail panel. */
  ocrAliases?: string[]
  /** Expected progress denominator when the stage shows counters like 0/3. */
  progressTotal?: number
  /** Known map points of the stage (game x/z, tarkov.dev space); `outline` ([x, z][]) marks an area. */
  points?: Array<{ mapId: string; x: number; z: number; y?: number; outline?: Array<[number, number]>; note?: string }>
}

/** A map zone of an objective in game coordinates (tarkov.dev `zones`). */
export interface ObjectiveZone {
  id?: string
  /** App map id (canonical). */
  mapId: string
  position: { x: number; y?: number; z: number }
  outline?: Array<{ x: number; y?: number; z: number }>
  top?: number
  bottom?: number
}

/** One objective of a trader task as the catalog describes it (spec table `task_objectives`). */
export interface QuestObjective {
  id: string
  /**
   * The server's catalog: the game's own id of a tarkov.dev objective whose `id` travels as its translated text, as every
   * app before 0.6.0.184 keys its ticks; the app takes it as `id` on arrival (src/data/catalogWire.ts).
   */
  gameId?: string
  /** In the app: the translated text this objective's ticks were kept under before (src/domain/progress.ts normalizeObjectiveKeys). */
  legacyId?: string
  type: string
  description: string
  optional?: boolean
  /** Required count (1 for yes/no objectives). */
  count: number
  itemIds?: string[]
  foundInRaid?: boolean
  mapIds?: string[]
  zones?: ObjectiveZone[]
  /** Spawn points of a quest item (findQuestItem), game coordinates. */
  itemSpots?: Array<{ mapId: string; x: number; y?: number; z: number }>
  /** Has zones or possible spots on a map (a map point); otherwise a checklist step (raid briefing). */
  zoneBound?: boolean
  /** buildWeapon objectives (Механик, «Оружейник»): the weapon to modify, the parts it must hold and its stats. */
  build?: WeaponBuildRequirement
  /**
   * What a kill objective asks of the player's gear and the kill (tarkov.dev TaskObjectiveShoot: `usingWeapon`,
   * `usingWeaponMods`, `wearing`, `notWearing`, `distance`, `bodyParts`, `timeFromHour`…); src/data/objectiveConditions.ts.
   * The objective's `count`, `mapIds` and `zones` stay where they are.
   */
  conditions?: ObjectiveConditions
  /** A transit objective («Совершить переход с Улиц Таркова на Лабораторию»): the transit it is done at (src/data/questTransits.ts). */
  transit?: QuestObjectiveTransit
}

/**
 * An item a condition names: its id (the picture comes from the catalog's item of that id, or tarkov.dev's
 * `<id>-icon.webp`) and its name in the catalog's language. No full item: the quest base stays small.
 */
export interface ItemRef {
  id: string
  name: string
}

/**
 * The conditions of a kill objective (tarkov.dev TaskObjectiveShoot), compact. Alternatives as the game stores them
 * (BSG `weaponModsInclusive` / `equipmentInclusive`): `mods` and `wearing` are a list of options — any one option will
 * do, and every item of that option is needed («AK-12 with the suppressor AND the PS-320» is one option of two items;
 * «any suppressor» is thirty options of one). Only what tarkov.dev has; nothing is guessed.
 */
export interface ObjectiveConditions {
  /** Any one of these weapons (`usingWeapon`). */
  weapons?: ItemRef[]
  /** Weapon parts: any one option, all of its items (`usingWeaponMods`). */
  mods?: ItemRef[][]
  /** Gear to wear: any one option, all of its items (`wearing`). */
  wearing?: ItemRef[][]
  /** Gear that must not be worn: none of these (`notWearing`). */
  notWearing?: ItemRef[]
  /** Distance to the target in metres (`distance`, when its value is above 0). */
  distance?: { compare: '>=' | '<='; value: number }
  /** Body parts that count (`bodyParts`): `key` is the game's part (Head, Chest…), `name` the catalog's word for it. */
  bodyParts?: Array<{ key: string; name: string }>
  /** The targets (`targetNames`): `key` is the game's role (AnyPmc, Savage, Any, a boss…), `name` the catalog's text. */
  targets?: Array<{ key: string; name: string }>
  /** Named zones of the objective (GraphQL `zoneNames`; the JSON feed has only the zones' shapes, `QuestObjective.zones`). */
  zoneNames?: string[]
  /** In-game hours (`timeFromHour`–`timeUntilHour`, both 0 = any time). */
  time?: { from: number; until: number }
  /** A hit is enough (`shotType: hit`); otherwise the target is killed. */
  hitOnly?: boolean
  /** The target must be under these effects (`enemyHealthEffect`, e.g. stunned). */
  enemyEffects?: string[]
  /** The player must be under these effects (`playerHealthEffect`, e.g. a stimulant). */
  playerEffects?: string[]
}

/** Where a transit objective is done: the map, the map it leads to and the transit's id in the tarkov.dev maps file. */
export interface QuestObjectiveTransit {
  fromMapId: string
  toMapId: string
  transitId?: string
}

/** A stat a modified weapon must reach (tarkov.dev `attributes` of a buildWeapon objective), e.g. ergonomics ≥ 50. */
export interface WeaponBuildAttribute {
  /** tarkov.dev name: ergonomics, recoil, weight, magazineCapacity, effectiveDistance, durability, accuracy… */
  name: string
  compare: '>=' | '<=' | '>' | '<' | '='
  value: number
}

/** What a buildWeapon objective asks for (tarkov.dev TaskObjectiveBuildItem). */
export interface WeaponBuildRequirement {
  /** Item id of the weapon to modify. */
  weaponId: string
  /** Every one of these parts must be installed (containsAll). */
  partIds: string[]
  /** At least one of these must be installed (containsOne, older data). */
  anyOfIds?: string[]
  /** A part of each of these categories must be installed (containsCategory). */
  categories?: Array<{ id: string; name: string }>
  attributes: WeaponBuildAttribute[]
  /** A ready build of this weapon that passes the task: tarkov.help's guide, else the wiki's table (src/data/buildGuides.ts). */
  guide?: BuildGuide
}

/** A build that passes a Gunsmith task, as a guide site lists it: the parts to put on the weapon and who sells them. */
export interface BuildGuide {
  source: 'tarkov.help' | 'wiki'
  /** The guide's page. */
  url?: string
  /** The game's «Сборки оружия» screen with this build finished (tarkov.help). */
  image?: string
  parts: BuildGuidePart[]
  /**
   * Slots (their nameId: mod_stock, …) the build leaves empty though the weapon comes with a part in them — a stock taken off
   * for the weight limit, which a list of parts to buy cannot say (src/data/ownerGunsmithGuides.ts).
   */
  withoutSlots?: string[]
}

/** One part of a build guide: the item, whether it must be installed, who sells it. */
export interface BuildGuidePart {
  /** Catalog item id; missing when the catalog has no item by the guide's name. */
  itemId?: string
  /** The guide's item name (the wiki's is English). */
  name: string
  required?: boolean
  /** Trader key (tarkov.dev normalizedName) and the loyalty level; `barter` for a barter. */
  sellers: Array<{ trader: string; level: number; barter?: boolean }>
  /** Sold on the flea only (tarkov.help «Цена в барахолке»). */
  fleaOnly?: boolean
  /** Not sold anywhere (tarkov.help «Нельзя купить»): found in raid or from a task. */
  notSold?: boolean
}

/**
 * How a task opens besides its previous tasks (tarkov.dev `otherRequirements`, src/data/questGrid.ts). Since the 2026
 * versions of the game most trader tasks open by a trader «ветка» (a game variable) reaching a level: «Дефицит» at level 1
 * of Therapist's first line, «Осеннее недомогание» at level 4 of it. A trader's first tasks are given in a dialogue.
 */
export interface QuestUnlock {
  /** `id` = the game variable; `level` = the value it must reach; `order` / `ll` = the line's place among the trader's lines and its loyalty level (tarkov.help). */
  lines?: Array<{ id: string; level: number; order?: number; ll?: number }>
  dialogue?: boolean
}

/** tarkov.help's view of a task (src/data/questGrid.snapshot.json): its loyalty level, level and previous tasks there. */
export interface QuestHelpView {
  ll?: number
  level?: number
  kappa?: boolean
  /** Previous tasks there that the game has (task ids) and that it no longer has (names). */
  after?: string[]
  afterNames?: string[]
  /** tarkov.help's name when it is not the game's. */
  name?: string
}

export interface Quest {
  id: string
  normalizedName?: string
  /** The title in the app's language. */
  name: string
  /**
   * The title as the game shows it in Russian and in English, whatever the app's language: the screen reader matches
   * both, so a Russian game read by the English app (or the other way round) still finds its quests (product roadmap:
   * «Quest counts must not change when switching interface language»). Absent from catalogs that do not carry them.
   */
  nameRu?: string
  nameEn?: string
  /** Other titles the game has shown for this quest (renames, the owner's corrections), for the same matching. */
  ocrAliases?: string[]
  trader: string
  /** The trader's game id (tarkov.dev), when known. */
  traderId?: string
  /** Line and dialogue conditions (src/data/questGrid.ts). */
  unlock?: QuestUnlock
  /** tarkov.help's view of the task, for the chronology and the comparison (src/data/questGrid.ts). */
  helpView?: QuestHelpView
  /**
   * Trader loyalty the task tells about (tarkov.dev, by trader id): `needed` to take it (`traderRequirements` of type
   * level), `reached` once it is completed (its «reach loyalty level N» objectives). Used to estimate the player's levels.
   */
  traderLoyalty?: { needed: Array<{ traderId: string; level: number }>; reached: Array<{ traderId: string; level: number }> }
  /**
   * The game's own conditions of the task that the app cannot see (tarkov.dev `otherRequirements`): a talk with the trader
   * (`dialogue`) or a hidden progress counter of the trader's tasks (`progress`, a `globalVariable`). Such a task is never
   * «available» on a guess, only once the game logs have it (src/progression/requirementEngine.ts; owner, 12.10.2026:
   * Mechanic was still closed in the season, yet the Overview offered «Оружейник. АКС-74Н»). `badStanding`: the trader
   * gives it only below a reputation (`traderRequirements` of type reputation, `<` / `<=`: Fence's «Возмещение ущерба»
   * at −1 and below; owner, 16.10.2026: offered at Fence 0.44).
   */
  gameConditions?: Array<'dialogue' | 'progress' | 'badStanding'>
  /**
   * The quest's data was corrected by hand from a checked source (src/data/questCorrections.ts, and the quests listed in
   * src/data/manualQuests.json) and is pinned: catalog and server updates do not overwrite it. `changes`: what was changed and
   * when, from the list.
   */
  manualCorrection?: { source: string; checkedAt: string; changes?: string[] }
  /**
   * A quest the game has and tarkov.dev does not, added from Raid OS's own data (src/data/curatedQuests.ts): the id of
   * its series. The owner's event quests are laid over these (src/data/eventQuests.ts).
   */
  curatedSeriesId?: string
  mapId?: string
  level: number
  kappa: boolean
  kind?: 'trader' | 'story'
  storyOrder?: number
  /** An internal story objective quest belongs to its chapter, not the trader task list. */
  storyChapterId?: string
  description: string
  objectives: string[]
  stages?: QuestStage[]
  rewards: string[]
  /** What the quest opens at the traders once it is done (src/data/questOfferUnlocks.ts): items, parts, ammo. */
  offerUnlocks?: QuestOfferUnlock[]
  requiredItems?: string[]
  previous?: string[]
  requirements?: TaskRequirement[]
  faction?: string
  /**
   * The prestige the character must have to be given the quest («Новое начало» for the next prestige,
   * src/progression/prestigeQuests.ts): at any other prestige it is not given.
   */
  prestige?: number
  experience?: number
  wikiLink?: string
  imageUrl?: string
  objectiveIds?: string[]
  /** Structured objectives (id, type, count, zones); `objectives` keeps the display lines. */
  objectiveDetails?: QuestObjective[]
  mapIds?: string[]
  anyMap?: boolean
  raidRequirements?: Array<{
    itemId: string
    count: number
    /** `signal`: a flare to fire, for an objective or an exit opened by one; `use`: another item the objective has the player use. */
    purpose: 'place' | 'mark' | 'key' | 'bring' | 'handover' | 'find' | 'signal' | 'use'
    mapIds: string[]
    /** The item must be found in raid (tarkov.dev TaskObjectiveItem.foundInRaid). */
    foundInRaid?: boolean
    /** tarkov.dev objective id the requirement comes from. */
    objectiveId?: string
    /** A key several objectives need: all of them, `objectiveId` being the first. One row, as one key opens them all. */
    objectiveIds?: string[]
    /** Number of items the objective accepts; above 1 any of them counts (e.g. «hand over 3 of any medical»). */
    alternatives?: number
    optional?: boolean
    /** Item condition the objective accepts, in % (tarkov.dev min/maxDurability). */
    minDurability?: number
    maxDurability?: number
    dogTagLevel?: number
    /**
     * A quest item to plant (tarkov.dev `questItem` of a plantQuestItem objective): not sold and not kept in the stash; its
     * name in `AppDataset.questItems`. `pickUp`: the same quest has it found in a raid first (report 162, owner 15.11.2026:
     * «квестовый предмет, который сначала нужно поднять, а потом заложить»); else the trader gives it or an earlier quest finds it.
     */
    questItem?: boolean
    pickUp?: boolean
    /**
     * Added or corrected by the owner in the quest constructor («добавлено Raid OS»): its own kind, comment and the point
     * it is tied to; `replaced` when it corrects the catalog's requirement of the same item and kind.
     */
    curated?: { id: string; kind: CuratedRequirementKind; comment?: string; pointId?: string; replaced?: boolean }
  }>
  /** The owner's point descriptions «где искать» of this quest (src/data/questPointOverrides.ts). */
  pointHints?: QuestPointHint[]
  /**
   * Pictures of where to look (curated quests, src/data/curatedQuests.ts): a file of src/assets/quest-guides, resolved to
   * a URL by the interface (src/components/QuestCuratedInfo.tsx `QuestGuideImages`), and its caption.
   */
  guideImages?: Array<{ file: string; caption: string }>
}

/** Raid briefing / route name for the unified objective shape. */
export type QuestObjectiveDetail = QuestObjective

export interface PriceQuote {
  source: string
  /** Roubles per item. */
  price: number
  mode: RaidMode
  updatedAt: string
  /** flea: the flea listing price; trader: what the trader pays; base: the handbook base price (no offer). Older data: by `source`. */
  kind?: 'flea' | 'trader' | 'base'
  /** Flea quotes: the current lowest offer (`lastLowPrice`) or, when there is none, the 24-hour average. */
  basis?: 'last-low' | 'avg-24h'
}

/** An item a quest opens at a trader: on sale from this loyalty level once the quest is done (`barter`: for items only). */
export interface QuestOfferUnlock {
  itemId: string
  /** The catalog's trader id. */
  traderId: string
  level: number
  barter?: boolean
}

export interface Item {
  id: string
  /** A key's uses (upstream `properties.uses`): how many doors one copy opens; 0: it does not wear out. */
  keyUses?: number
  normalizedName?: string
  name: string
  shortName: string
  category: 'Ключ' | 'Медицина' | 'Бартер' | 'Боеприпас' | 'Оружие' | 'Броня' | 'Еда' | 'Инструмент'
  description: string
  iconUrl?: string
  weight?: number
  slots?: string
  mapId?: string
  questIds?: string[]
  prices: PriceQuote[]
  caliber?: string
  damage?: number
  penetration?: number
  armorClass?: number
  width?: number
  height?: number
  /**
   * Flea price in the catalog's mode: the current lowest offer (tarkov.dev `lastLowPrice`); the 24-hour average only
   * when there is no current offer (`fleaPriceBasis: 'avg-24h'`). Missing for flea-banned items.
   */
  fleaPrice?: number
  fleaPriceBasis?: 'last-low' | 'avg-24h'
  /** Handbook base price (tarkov.dev `basePrice`): needed for the flea fee. */
  basePrice?: number
  wikiLink?: string
  types?: string[]
  /** Jewelry / valuables by the item's tarkov.dev categories (src/data/catalogSource.ts `isValuableItem`). */
  valuable?: boolean
  /**
   * Weapons: picture of the whole gun — tarkov.dev's default preset (properties.defaultPreset), whose 512px image
   * shows the assembled weapon; the base item's own icon is just the receiver. Missing for other items.
   */
  presetImageUrl?: string
  /** How many fit in one cell (tarkov.dev `stackMaxSize`), when more than one: ammo's price per slot. */
  stackSize?: number
  /** Body armor, armored rigs, helmets and headsets: their stats for the tier lists (src/data/gearStats.ts). */
  gear?: GearStats
}

/** tarkov.dev `properties` of wearable protection and headsets that the tier lists rank by (src/screen/tierLists.ts). */
export interface GearStats {
  kind: 'armor' | 'rig' | 'helmet' | 'headphones' | 'plate' | 'backpack'
  /** Armor class with the default plates, 1–6 (an armor plate: its own). */
  armorClass?: number
  /** Points of durability with the default plates. */
  durability?: number
  /** tarkov.dev armor material id (`Aramid`, `UHMWPE`, `Ceramic`…) and how fast it wears (`destructibility`). */
  material?: string
  destructibility?: number
  /** Hit zones the armor covers. */
  zones?: number
  /** Fractions, negative: −0.09 is −9 % movement speed. */
  speedPenalty?: number
  turnPenalty?: number
  ergoPenalty?: number
  /** Helmets: how much it muffles the sound and whether a headset fits under it. */
  deafening?: 'None' | 'Low' | 'Medium' | 'High'
  blocksHeadset?: boolean
  /** Helmets: the class that guards the face — its own, or its best armored visor's (`visorId`); 0 when nothing does. */
  faceClass?: number
  visorId?: string
  /** Helmets: the game's preset of the helmet with that visor on (its picture shows them together). */
  presetId?: string
  /**
   * Helmets and their visors: the game's ricochet value (tarkov.dev `ricochetY`, the item's RicochetParams.y); the game's inventory
   * calls it high above 0.3, medium above 0.15, else low (src/screen/tierLists.ts ricochetLevel).
   */
  ricochet?: number
  /** Helmets: the visor's own stats (`visorId`), counted on the face only while it is down (src/screen/tierLists.ts helmetWorn). */
  visor?: VisorStats
  /** Backpacks: cells inside (owner, 02.11.2026: «Тир лист рюкзаков составь по количеству ячеек»). */
  capacity?: number
  /** Headsets: hearing distance multiplier (1.135 = +13.5 %), distortion 0–1 and the compressor. */
  distanceModifier?: number
  distortion?: number
  ambientVolume?: number
  compressorGain?: number
  compressorThreshold?: number
  /** Headsets: items they cannot be worn with (helmets among them). */
  conflictingIds?: string[]
}

/** A helmet's armored visor by itself (tarkov.dev `properties` of the face shield; penalties are fractions, negative). */
export interface VisorStats {
  armorClass: number
  durability?: number
  material?: string
  /** Hit zones it covers (the face: eyes, jaw…). */
  zones?: number
  ricochet?: number
  speedPenalty: number
  turnPenalty: number
  ergoPenalty: number
  weight?: number
}

export interface HideoutStation {
  id: string
  name: string
  normalizedName?: string
  level: number
  status: 'ready' | 'progress' | 'locked'
  requirements: string[]
  bonus: string
  maxLevel?: number
  imageUrl?: string
  layout?: { x: number; y: number }
  levels?: Array<{
    level: number
    requirements: string[]
    stationRequirements?: string[]
    /** Structured item requirements (tarkov.dev RequirementItem); `requirements` keeps the display strings. */
    itemRequirements?: Array<{ itemId: string; count: number; foundInRaid?: boolean }>
    bonus: string
    constructionTimeHours?: number
  }>
}

export interface Trader {
  id: string
  name: string
  role: string
  loyalty: number
  accent: string
  imageUrl?: string
  /** tarkov.dev normalized name (prapor, mechanic, …), the key of trader offers. */
  normalizedName?: string
  /** Player level each loyalty level needs: index 0 = level 1 (tarkov.dev `levels[].requiredPlayerLevel`). */
  levelPlayerLevels?: number[]
}

export interface AppDataset {
  maps: GameMap[]
  markers: MapMarker[]
  quests: Quest[]
  items: Item[]
  hideout: HideoutStation[]
  traders: Trader[]
  /** The quest items the quests plant (raid requirements with `questItem`): their names; pictures are the app's own (src/data/localItemPictures.ts). */
  questItems?: Item[]
  metadata?: {
    source: string
    mode: RaidMode
    loadedAt: string
    counts: Record<string, number>
    /** Upstream URL of the task data. */
    sourceUrl?: string
    /** Upstream data version (Last-Modified / ETag of the tasks file) when the server sent one. */
    sourceVersion?: string
    /** Upstream timestamp of the task data, ISO. */
    sourceUpdatedAt?: string
    /** The flea market of this mode (tarkov.dev `fleaMarket` of the items file): open or not, and its fee rates. */
    fleaMarket?: { enabled: boolean; offerFeeRate?: number; requirementFeeRate?: number; minPlayerLevel?: number }
    /**
     * Desktop app: the server's version of this catalog's content (its ETag, electron/serviceGateway.ts). The next
     * request sends it back and gets «not modified» while nothing changed (src/data/tarkovJsonClient.ts).
     */
    contentVersion?: string
    /**
     * The server's quest base this catalog comes from (server/src/services/questBase.ts): a content hash of the mode's
     * Russian and English snapshots, so the same in both languages. Quest ids and titles are the same for every
     * reader of one version. Absent from catalogs built on this device.
     */
    questBaseVersion?: string
  }
}
