import { taskPrestigeOf } from '../progression/prestigeQuests'
import type { AppDataset, GameMap, HideoutStation, Item, PriceQuote, Quest, RaidMode, Trader } from '../domain/types'
import { steadyFleaPrice } from '../domain/itemPrices'
import { maps as curatedMaps } from './demo'
import { hideoutPosition } from './hideoutLayout'
import { canonicalMapId, MAP_DISPLAY_NAMES } from './mapIds'
import { isStalePlace } from './stalePlaces'
import { byObjective, gameObjectiveIds } from './objectiveGameIds'
import { detectAnyMapQuest } from '../progression/questLocation'
import { fetchMapRenderingConfigs } from './mapConfigClient'
import { adaptLiveMapMarkers } from './mapMarkerAdapter'
import { withQuestTransits } from './questTransits'
import { fetchWikiQuestSync, mergeStoryChapters, mergeWikiQuestCatalog, mergeWikiQuestDetails, type WikiQuestSync } from './wikiQuestCatalog'
import { englishItemNames, englishItemResolver, fetchWikiBuildTables, wikiPageTitle, withWikiBuilds } from './wikiGunsmith'
import { fetchTarkovHelpGuides, withHelpGuides } from './tarkovHelpGunsmith'
import { withOwnerGuides } from './ownerGunsmithGuides'
import { adaptStoryQuestMarkers } from './storyQuestMarkers'
import { addMissingStoryChapters, applyCuratedStoryStages } from './storyChapters'
import { applyQuestCorrections } from './questCorrections'
import { markManualQuests } from './manualQuests'
import { applyCuratedQuestNotes, withCuratedTasks } from './curatedQuests'
import { withQuestItemSpots } from './questItemSpots'
import { withRussianTaskText } from './questTextRu'
import { eventSeriesWith, type EventQuestDefinition } from './eventQuestDefinitions'
import type { AppLocale } from '../i18n/LocaleProvider'
import { adaptObjectiveDetails, type ObjectiveConditionSource } from './objectiveDetails'
import { traderDisplayName } from './traderNames'
import { unlockFromRequirements } from './questUnlock'
import { gearStatsOf, presetIndex } from './gearStats'
import { questOfferUnlocks, withOfferUnlocks } from './questOfferUnlocks'
import { fleaBanned } from '../shared/fleaBan'

/** Live map ids that should not appear in the companion map picker. */
const BLOCKED_MAP_IDS = new Set([
  'factory-night',
  'night-factory',
  'the-lab-night',
  'laboratory-night',
  'labs-night',
  'dark-lab',
  'the-lab-dark',
  'laboratory-dark',
  'ground-zero-21',
  'ground-zero-tutorial',
])

const BLOCKED_MAP_NAME_RE = /ночн(ой|ая)\s*завод|dark\s*lab|лаборатор(ия)?\s*dark|night\s*factory/i

const BASE_URL = 'https://json.tarkov.dev'
const REQUEST_TIMEOUT = 45_000

type JsonRecord = Record<string, unknown>

interface Envelope {
  data: unknown
  /** Upstream version of the file: Last-Modified / ETag header, or a timestamp field of the envelope. */
  version?: string
}

export interface LiveCatalogOptions {
  /**
   * The Russian wiki's quest titles, pages and story chapters for the Russian catalog. Default: fetched live. The server
   * passes its disk cache (server/src/services/wikiCache.ts), so only its scheduled quest base builds reach the wiki.
   */
  wiki?: () => Promise<WikiQuestSync>
  /**
   * The owner's event quests (server/src/routes/eventQuests.ts), laid over the built-in curated series
   * (src/data/eventQuestDefinitions.ts). The server passes its store; without it only the built-in series.
   */
  eventQuests?: () => readonly EventQuestDefinition[]
  /** For the events' end; default now. */
  now?: number
}

export async function fetchLiveCatalog(mode: RaidMode, locale: AppLocale = 'ru', fetcher: typeof fetch = fetch, options: LiveCatalogOptions = {}): Promise<AppDataset> {
  const upstreamMode = mode === 'pve' ? 'pve' : mode === 'seasonal' ? 'pvp-season' : 'regular'
  const taskVersion: { version?: string } = {}
  // The items as upstream stores them (names are translation keys) and their dictionary: the wiki's Gunsmith tables name
  // parts in English (src/data/wikiGunsmith.ts).
  const rawItems: RawEndpoint = {}
  // The tasks untranslated: the game's keys of a kill objective's body parts and targets (src/data/objectiveConditions.ts).
  const rawTasks: RawEndpoint = {}
  const [upstreamTasks, items, maps, traders, hideout, mapConfigs, wiki, barters] = await Promise.all([
    fetchTranslated(upstreamMode, 'tasks', locale, taskVersion, fetcher, rawTasks),
    fetchTranslated(upstreamMode, 'items', locale, undefined, fetcher, rawItems),
    fetchTranslated(upstreamMode, 'maps', locale, undefined, fetcher),
    fetchTranslated(upstreamMode, 'traders', locale, undefined, fetcher),
    fetchTranslated(upstreamMode, 'hideout', locale, undefined, fetcher),
    fetchMapRenderingConfigs(fetcher).catch(() => new Map<string, Partial<GameMap>>()),
    // The quest wiki used for details is Russian; the English catalog keeps tarkov.dev's own English text.
    (locale === 'ru' ? (options.wiki ?? fetchWikiQuestSync)() : Promise.reject(new Error('ru only'))).catch(() => ({ titles: [] as string[], pages: [], storyQuests: [] })),
    // The barters only add what a quest opens for items (src/data/questOfferUnlocks.ts): without them the rest stays.
    fetchEnvelope(`${BASE_URL}/${upstreamMode}/barters`, fetcher).then((envelope) => envelope.data).catch(() => undefined),
  ])

  // Season: the quests its data lacks, from the PvP data (SEASON_BORROWED_TASKS); without the PvP data, Season as it is.
  // Every mode: quests tarkov.dev splits into more objectives than the game asks (TASK_OBJECTIVE_MERGES).
  // PvP and Season: quests the game asks otherwise than tarkov.dev's data (PVP_TASK_FIXES, SEASON_TASK_FIXES).
  const seasonTasks = withTaskObjectiveMerges(upstreamMode === 'pvp-season'
    ? withSeasonTaskFixes(await borrowRegularTasks(upstreamTasks, rawTasks, locale, fetcher).catch(() => upstreamTasks), rawTasks, locale)
    : upstreamMode === 'regular' ? withSeasonTaskFixes(upstreamTasks, rawTasks, locale, PVP_TASK_FIXES) : upstreamTasks, rawTasks, locale)

  // Quests the game has and tarkov.dev does not («На свет», src/data/curatedQuests.ts), in tarkov.dev's own shape.
  const now = options.now ?? Date.now()
  const series = eventSeriesWith(options.eventQuests?.() ?? [])
  const curated = withCuratedTasks(seasonTasks, { mode, locale, maps, traders, series, now })
  // Quest item spawns tarkov.dev lists only in part, from the SPT database (src/data/questItemSpots.ts).
  const tasks = withQuestItemSpots(curated.tasks)
  const traderRows = adaptTraders(traders)
  const traderById = new Map(traderRows.map((trader) => [trader.id, trader]))
  const itemRows = adaptItems(items, traderById, mode)
  const fleaMarket = adaptFleaMarket(items)
  const itemById = new Map(itemRows.map((item) => [item.id, item]))
  const mapRows = adaptMaps(maps, mapConfigs, locale)
  const mapNameById = buildMapNameIndex(maps)
  // Story chapters come from the Russian wiki; any chapter it does not list (or all of them when it is unreachable,
  // and in the English catalog, which does not load it) is added from the curated chapter data.
  // Transit objectives and the maps they lead to (src/data/questTransits.ts).
  const taskRows = withQuestTransits(adaptTasks(tasks, traderById, itemById, mapNameById, itemCategoryNames(items), conditionSourceOf(rawTasks.data, items, itemById)), tasks, maps, mapNameById)
  const withBuilds = await withBuildGuides(taskRows, tasks, traderById, itemById, locale, async () => {
    // English names for the wiki's tables: the `_en` dictionary (the English catalog has its own already).
    const english = locale === 'en' ? rawItems.dictionary ?? {}
      : await fetchEnvelope(`${BASE_URL}/${upstreamMode}/items_en`, fetcher).then((envelope) => asRecord(envelope.data)).catch(() => ({} as JsonRecord))
    return englishItemResolver(englishItemNames(recordValues(asRecord(asRecord(rawItems.data).items)), english))
  })
  // the quests changed by hand are marked (src/data/manualQuests.ts)
  const questRows = withOfferUnlocks(applyCuratedQuestNotes(markManualQuests(applyQuestCorrections(applyCuratedStoryStages(addMissingStoryChapters(mergeStoryChapters(
    mergeWikiQuestDetails(mergeWikiQuestCatalog(withBuilds, wiki.titles), wiki.pages),
    wiki.storyQuests,
  ), locale)), locale, mode), mode), curated.added, locale, itemById, series, now), questOfferUnlocks(tasks, items, barters))
  const hideoutRows = adaptHideout(hideout, itemById, traderById)
  const questItems = adaptQuestItems(tasks, questRows)
  const liveMarkers = adaptLiveMapMarkers(maps, tasks, { maps: mapRows, mapNameByApiId: mapNameById, quests: questRows, items: itemById, mode })
  const markers = [...liveMarkers, ...adaptStoryQuestMarkers(questRows, mapRows, liveMarkers)]

  return {
    maps: mapRows,
    markers,
    quests: questRows,
    items: itemRows,
    hideout: hideoutRows,
    traders: traderRows,
    ...(questItems.length ? { questItems } : {}),
    metadata: {
      source: 'json.tarkov.dev',
      mode,
      loadedAt: new Date().toISOString(),
      sourceUrl: `${BASE_URL}/${upstreamMode}/tasks`,
      ...(fleaMarket ? { fleaMarket } : {}),
      ...(taskVersion.version ? { sourceVersion: taskVersion.version } : {}),
      ...(taskVersion.version && Number.isFinite(Date.parse(taskVersion.version)) ? { sourceUpdatedAt: new Date(taskVersion.version).toISOString() } : {}),
      counts: {
        quests: questRows.length,
        items: itemRows.length,
        maps: mapRows.length,
        traders: traderRows.length,
        hideout: hideoutRows.length,
      },
    },
  }
}

/**
 * «Оружейник»: a ready build for every weapon-build task — tarkov.help's (its items table, who sells each part from which
 * loyalty level, the screenshot of the finished build, src/data/tarkovHelpGunsmith.ts), else the wiki's parts table
 * (src/data/wikiGunsmith.ts). Only the Russian catalog: the English one only lends its texts to it (src/i18n/englishDataset.ts).
 */
async function withBuildGuides(
  quests: Quest[],
  tasksRoot: JsonRecord,
  traders: Map<string, Trader>,
  items: Map<string, Item>,
  locale: AppLocale,
  englishResolver: () => Promise<(name: string) => string | undefined>,
): Promise<Quest[]> {
  const isBuild = (quest: Quest) => quest.objectiveDetails?.some((objective) => objective.build) ?? false
  // The parts the sites leave out of a build, at the end of their list (src/data/ownerGunsmithGuides.ts).
  if (locale !== 'ru' || !quests.some(isBuild)) return withOwnerGuides(quests, locale !== 'ru')
  const rawTasks = asRecord(tasksRoot.tasks)
  const traderOf = (quest: Quest) => traders.get(text(asRecord(rawTasks[quest.id]).trader))?.normalizedName
  const help = await fetchTarkovHelpGuides(quests.filter(isBuild).map((quest) => ({ id: quest.id, name: quest.name, trader: traderOf(quest) })))
  const isWeapon = (itemId: string) => (items.get(itemId)?.types ?? []).some((type) => type === 'gun' || type === 'preset')
  const guided = withOwnerGuides(withHelpGuides(quests, help, isWeapon))
  // The wiki only for the tasks tarkov.help has no build for.
  const pages = guided.flatMap((quest) => {
    const title = quest.objectiveDetails?.some((objective) => objective.build && !objective.build.guide) ? wikiPageTitle(quest.wikiLink) : undefined
    return title ? [title] : []
  })
  const tables = pages.length ? await fetchWikiBuildTables(pages) : new Map<string, never>()
  return tables.size ? withWikiBuilds(guided, tables, await englishResolver()) : guided
}

/** tarkov.dev «Launcher»: underbarrel grenade launchers (GP-25, M203). */
const LAUNCHER_CATEGORY = '55818b014bdc2ddc698b456b'

/**
 * What the kill objectives' conditions need (src/data/objectiveConditions.ts): each task's untranslated objectives, the
 * item names in the catalog's language, each item's equipment slot (its own category, `categories[0]`) and its kind
 * of weapon (a grenade's type, an underbarrel launcher).
 */
export function conditionSourceOf(rawTasksRoot: unknown, itemsRoot: JsonRecord, items: Map<string, Item>): ConditionSources {
  const rawTasks = asRecord(asRecord(rawTasksRoot).tasks)
  const rawItems = asRecord(itemsRoot.items)
  const context = {
    itemName: (id: string) => items.get(id)?.name,
    itemSlot: (id: string) => {
      const entry = asRecord(rawItems[id])
      const categories = Array.isArray(entry.categories) ? entry.categories : []
      return refId(categories[0]) || refId(entry.bsgCategoryId) || refId(entry.bsgCategory) || undefined
    },
    weaponKind: (id: string) => {
      const entry = asRecord(rawItems[id])
      const properties = asRecord(entry.properties)
      if (properties.propertiesType === 'ItemPropertiesGrenade' && typeof properties.type === 'string') return properties.type
      const categories = Array.isArray(entry.categories) ? entry.categories.map(refId) : []
      return categories.includes(LAUNCHER_CATEGORY) ? 'launcher' : undefined
    },
  }
  return (taskId) => ({ ...context, rawObjectives: asRecord(rawTasks[taskId]).objectives })
}

/** The conditions' source of a task by its id (task ids are never translated; objective ids are). */
export type ConditionSources = (taskId: string) => ObjectiveConditionSource

/** An endpoint as upstream serves it: the data with translation keys for its texts, and the dictionary of the locale. */
interface RawEndpoint { data?: unknown; dictionary?: JsonRecord }

/**
 * Quests the game gives in Season that the Season data (tarkov.dev `pvp-season`) lacks: the 0.16 branch between Skier and
 * the BTR driver (reports 184, 185, 17.11.2026: a Season player had «Выбирай друзей правильно» active in the game and found it
 * nowhere in the app). From «Задержка поставки» and «Навести мосты», both in Season: «Спросить дорогу» → «Стабилизировать
 * бизнес» → «Поменять батарейку» (Ragman's way) → «Цена независимости», and Skier's «Выше головы» → «Отклонение от
 * маршрута» → «Подстелить соломку» → «Ключевой партнёр» → «Убойный аргумент» → «Выбирай друзей правильно»; «Цена
 * независимости» and «Выбирай друзей правильно» fail each other. Every quest they need is in Season already.
 */
export const SEASON_BORROWED_TASKS: readonly string[] = [
  '674492b6909d2013670a347a', '6744a4717e3818d5bb0680bb', '6744a9dfef61d56e020b5c4a', '6744af0969a58fceba101fed', '6745cbee909d2013670a4a55',
  '6745fae369a58fceba10343d', '674600a366e6a521aa05eb66', '674602307e3818d5bb069489', '6746053b5b555b53460d9896', '674605df60a98cad1b0ec799',
  '67460662d0fbbc74ca0f7229',
]

/** `root`'s tasks with the borrowed ones `from` has and `root` has not, and their quest items. */
export function withBorrowedTasks(root: JsonRecord, from: JsonRecord, ids: readonly string[] = SEASON_BORROWED_TASKS): JsonRecord {
  const tasks = asRecord(root.tasks)
  const source = asRecord(from.tasks)
  const borrowed = ids.filter((id) => !tasks[id] && source[id])
  if (!borrowed.length) return root
  const questItems = { ...asRecord(from.questItems), ...asRecord(root.questItems) }
  return { ...root, questItems, tasks: { ...tasks, ...Object.fromEntries(borrowed.map((id) => [id, source[id]])) } }
}

interface SeasonTaskFix {
  /** By the objective's id: its count, kill targets (the game's keys) and line, as the game's Season gives them. */
  objectives: Record<string, { count?: number; targetNames?: string[]; description?: Record<AppLocale, string> }>
  /** The game's Season version opens nothing at the traders. */
  noOfferUnlock?: boolean
}

/**
 * Quests the game gives otherwise in Season than tarkov.dev's `pvp-season` data, a copy of the PvP version. Report 192
 * (18.11.2026, the game's own Season screen): «Освободить помещение» asks to eliminate 24 PMC operatives in the Labyrinth,
 * not any 36 targets, and its rewards open no «Алтын» at Ragman's.
 */
const VACATE_THE_PREMISES_PMC: SeasonTaskFix['objectives'] = {
  '67d03be712fb5f8fd2096334': {
    count: 24,
    targetNames: ['AnyPmc'],
    description: { ru: 'Устранить бойцов ЧВК в Лабиринте', en: 'Eliminate PMC operatives inside The Labyrinth' },
  },
}

export const SEASON_TASK_FIXES: Readonly<Record<string, SeasonTaskFix>> = {
  '67d03be712fb5f8fd2096332': { objectives: VACATE_THE_PREMISES_PMC, noOfferUnlock: true },
}

/**
 * Quests the game gives otherwise in PvP than tarkov.dev's `regular` data. «Освободить помещение» (a player's chat, 30.11.2026,
 * the EFT wiki in English and the owner: «в пве 36 любых целей а в пвп и сезоне 24 чвк»): tarkov.dev's PvP has the PvE objective,
 * any 36 targets; the game asks 24 PMC operatives in the Labyrinth. Its rewards stay as they are.
 */
export const PVP_TASK_FIXES: Readonly<Record<string, SeasonTaskFix>> = {
  '67d03be712fb5f8fd2096332': { objectives: VACATE_THE_PREMISES_PMC },
}

/**
 * `tasks` (translated) with SEASON_TASK_FIXES applied, and the untranslated ones in `raw` likewise (the kill conditions are
 * read from those). Objectives are found by their id in the untranslated data (the translated one has its text as id).
 */
export function withSeasonTaskFixes(tasks: JsonRecord, raw: RawEndpoint, locale: AppLocale, fixes: Readonly<Record<string, SeasonTaskFix>> = SEASON_TASK_FIXES): JsonRecord {
  const translated = asRecord(tasks.tasks)
  const rawRoot = asRecord(raw.data)
  const rawTasks = asRecord(rawRoot.tasks)
  const dictionary = raw.dictionary ?? {}
  const fixedTranslated: JsonRecord = {}
  const fixedRaw: JsonRecord = {}
  for (const [id, fix] of Object.entries(fixes)) {
    const rawTask = asRecord(rawTasks[id])
    const task = asRecord(translated[id])
    if (!translated[id] || !rawTasks[id]) continue
    const rawObjectives = asArray(rawTask.objectives).map(asRecord)
    const objectives = asArray(task.objectives).map(asRecord)
    const patch = (objective: JsonRecord, change: SeasonTaskFix['objectives'][string] | undefined, translate: boolean) => change ? {
      ...objective,
      ...(change.count !== undefined ? { count: change.count } : {}),
      ...(change.targetNames ? { targetNames: translate ? change.targetNames.map((name) => (typeof dictionary[name] === 'string' ? dictionary[name] : name)) : change.targetNames } : {}),
      ...(change.description && translate ? { description: change.description[locale] } : {}),
    } : objective
    const changes = rawObjectives.map((objective) => fix.objectives[text(objective.id)])
    const noUnlock = (value: unknown) => (fix.noOfferUnlock ? { ...asRecord(value), offerUnlock: [] } : value)
    fixedRaw[id] = { ...rawTask, objectives: rawObjectives.map((objective, at) => patch(objective, changes[at], false)), finishRewards: noUnlock(rawTask.finishRewards) }
    fixedTranslated[id] = { ...task, objectives: objectives.map((objective, at) => patch(objective, changes[at], true)), finishRewards: noUnlock(task.finishRewards) }
  }
  if (!Object.keys(fixedTranslated).length) return tasks
  raw.data = { ...rawRoot, tasks: { ...rawTasks, ...fixedRaw } }
  return { ...tasks, tasks: { ...translated, ...fixedTranslated } }
}

/** One objective the game asks, standing for objectives tarkov.dev lists apart (TASK_OBJECTIVE_MERGES). */
export interface TaskObjectiveMerge {
  /** The game's id of the objective kept (its ticks stay under it). */
  keep: string
  /** The game's ids of the objectives folded into it: their zones join it, they leave the quest. */
  drop: readonly string[]
  /** The zones' order on the kept objective; a zone neither data has comes from `places`. */
  zones: readonly string[]
  /** Zones some mode's data lacks, in tarkov.dev's own shape (`map` is tarkov.dev's map id). */
  places?: readonly JsonRecord[]
  description: Record<AppLocale, string>
}

const LIGHTHOUSE_API = '5704e4dad2720bb55b8b4567'

/**
 * Quests tarkov.dev lists with more objectives than the game asks, the same in every mode. «Ревизия. Маяк» (a player's report,
 * 27.11.2026, the game in PvP: «по квесту там одних из любых страйкеров и брдм по одному»; the EFT wiki: a BRDM and a Stryker,
 * three possible places each): tarkov.dev's PvP lists a first and a second BRDM and Stryker, one place each, and misses two
 * places; its PvE has the game's two objectives with all six places. Both modes now: any BRDM, any Stryker, three places each.
 */
export const TASK_OBJECTIVE_MERGES: Readonly<Record<string, readonly TaskObjectiveMerge[]>> = {
  '6179b4d1bca27a099552e04e': [
    {
      keep: '61952308aa0f643f9a0ae20f',
      drop: ['6195231dd07bdc6de57b40a5'],
      zones: ['qlight_mark_vech1', 'qlight_mark_vech6', 'qlight_mark_vech2'],
      places: [{ id: 'qlight_mark_vech6', map: LIGHTHOUSE_API, position: { x: 8.42, y: 7.42, z: 173.83 }, outline: [{ x: 7.56, y: 5.92, z: 170.68 }, { x: 6.58, y: 5.92, z: 176.52 }, { x: 9.29, y: 5.92, z: 176.98 }, { x: 10.27, y: 5.92, z: 171.14 }], top: 8.92, bottom: 5.92 }],
      description: { ru: 'Найти и пометить любую из трёх БРДМ Маркером MS2000 на локации Маяк', en: 'Locate and mark any of the three BRDMs with an MS2000 Marker on Lighthouse' },
    },
    {
      keep: '61952325aa0f643f9a0ae212',
      drop: ['6195232a1e972a652931edb6'],
      zones: ['qlight_mark_vech3', 'qlight_mark_vech4', 'qlight_mark_vech5'],
      places: [{ id: 'qlight_mark_vech5', map: LIGHTHOUSE_API, position: { x: 187.4, y: 1.28, z: -709.75 }, outline: [{ x: 191.14, y: -0.62, z: -712.42 }, { x: 191.14, y: -0.62, z: -707.08 }, { x: 183.67, y: -0.62, z: -707.08 }, { x: 183.67, y: -0.62, z: -712.42 }], top: 3.19, bottom: -0.62 }],
      description: { ru: 'Найти и пометить любой из трёх Stryker Маркером MS2000 на локации Маяк', en: 'Locate and mark any of the three Strykers with an MS2000 Marker on Lighthouse' },
    },
  ],
}

/**
 * `tasks` (translated) with TASK_OBJECTIVE_MERGES applied, and the untranslated ones in `raw` likewise. Objectives are found
 * by their id in the untranslated data and at the same place in the translated one (it has its text as id).
 */
export function withTaskObjectiveMerges(tasks: JsonRecord, raw: RawEndpoint, locale: AppLocale, merges: Readonly<Record<string, readonly TaskObjectiveMerge[]>> = TASK_OBJECTIVE_MERGES): JsonRecord {
  const translated = asRecord(tasks.tasks)
  const rawRoot = asRecord(raw.data)
  const rawTasks = asRecord(rawRoot.tasks)
  const fixedTranslated: JsonRecord = {}
  const fixedRaw: JsonRecord = {}
  for (const [id, list] of Object.entries(merges)) {
    if (!translated[id] || !rawTasks[id]) continue
    const rawTask = asRecord(rawTasks[id])
    const task = asRecord(translated[id])
    const rawObjectives = asArray(rawTask.objectives).map(asRecord)
    const objectives = asArray(task.objectives).map(asRecord)
    if (rawObjectives.length !== objectives.length) continue
    const ids = rawObjectives.map((objective) => text(objective.id))
    const dropped = new Set(list.flatMap((merge) => merge.drop))
    const zonesOf = (source: JsonRecord[], merge: TaskObjectiveMerge) => {
      const byId = new Map<string, JsonRecord>()
      for (const place of merge.places ?? []) byId.set(text(place.id), place)
      for (const at of ids.map((objectiveId, index) => (objectiveId === merge.keep || merge.drop.includes(objectiveId) ? index : -1)).filter((index) => index >= 0)) {
        for (const zone of asArray(source[at]?.zones).map(asRecord)) byId.set(text(zone.id), zone)
      }
      return [...merge.zones.map((zoneId) => byId.get(zoneId)).filter((zone): zone is JsonRecord => zone !== undefined), ...[...byId.entries()].filter(([zoneId]) => !merge.zones.includes(zoneId)).map(([, zone]) => zone)]
    }
    const patch = (source: JsonRecord[], translate: boolean) => source.flatMap((objective, at) => {
      if (dropped.has(ids[at]!)) return []
      const merge = list.find((entry) => entry.keep === ids[at])
      return merge ? [{ ...objective, zones: zonesOf(source, merge), ...(translate ? { description: merge.description[locale] } : {}) }] : [objective]
    })
    fixedRaw[id] = { ...rawTask, objectives: patch(rawObjectives, false) }
    fixedTranslated[id] = { ...task, objectives: patch(objectives, true) }
  }
  if (!Object.keys(fixedTranslated).length) return tasks
  raw.data = { ...rawRoot, tasks: { ...rawTasks, ...fixedRaw } }
  return { ...tasks, tasks: { ...translated, ...fixedTranslated } }
}

async function borrowRegularTasks(seasonTasks: JsonRecord, rawSeason: RawEndpoint, locale: AppLocale, fetcher: typeof fetch): Promise<JsonRecord> {
  const rawRegular: RawEndpoint = {}
  const regular = await fetchTranslated('regular', 'tasks', locale, undefined, fetcher, rawRegular)
  // the untranslated tasks too: a kill objective's conditions are read from them (conditionSourceOf)
  rawSeason.data = withBorrowedTasks(asRecord(rawSeason.data), asRecord(rawRegular.data))
  return withBorrowedTasks(seasonTasks, regular)
}

async function fetchTranslated(mode: string, endpoint: string, locale: AppLocale, version: { version?: string } | undefined, fetcher: typeof fetch, raw?: RawEndpoint): Promise<JsonRecord> {
  const path = `${mode}/${endpoint}`
  const [base, translations] = await Promise.all([
    fetchEnvelope(`${BASE_URL}/${path}`, fetcher),
    fetchEnvelope(`${BASE_URL}/${path}_${locale}`, fetcher),
  ])
  if (version && base.version) version.version = base.version
  // Russian goals tarkov.dev's Russian file left in English (src/data/questTextRu.ts)
  const dictionary = endpoint === 'tasks' && locale === 'ru' ? withRussianTaskText(asRecord(translations.data)) : asRecord(translations.data)
  if (raw) { raw.data = base.data; raw.dictionary = dictionary }
  return asRecord(translateDeep(base.data, dictionary))
}

async function fetchEnvelope(url: string, fetcher: typeof fetch): Promise<Envelope> {
  const controller = new AbortController()
  const timeout = globalThis.setTimeout(() => controller.abort(), REQUEST_TIMEOUT)
  try {
    const response = await fetcher(url, { signal: controller.signal, headers: { accept: 'application/json' } })
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`)
    const value = await response.json() as Envelope
    if (!value || typeof value !== 'object' || !('data' in value)) throw new Error(`${url}: invalid envelope`)
    const stamp = (value as { updated?: unknown }).updated
    const version = response.headers?.get?.('last-modified') ?? response.headers?.get?.('etag') ?? (typeof stamp === 'string' ? stamp : undefined)
    return version ? { data: value.data, version } : { data: value.data }
  } finally {
    globalThis.clearTimeout(timeout)
  }
}

function translateDeep(value: unknown, dictionary: JsonRecord): unknown {
  if (typeof value === 'string') return typeof dictionary[value] === 'string' ? dictionary[value] : value
  if (Array.isArray(value)) return value.map((entry) => translateDeep(entry, dictionary))
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, translateDeep(entry, dictionary)]))
}

function adaptTraders(root: JsonRecord): Trader[] {
  return recordValues(root).map((entry, index) => ({
    id: text(entry.id),
    name: traderDisplayName(text(entry.name), text(entry.normalizedName)) || 'Неизвестный торговец',
    role: text(entry.description, 'Торговец и источник заданий'),
    loyalty: Math.max(1, asArray(entry.levels).length),
    accent: ['#7d8d68', '#789096', '#9a7d64', '#6d8793', '#8e8265', '#877064'][index % 6],
    imageUrl: text(entry.imageLink) || text(entry.avatarLink) || undefined,
    ...(text(entry.normalizedName) ? { normalizedName: text(entry.normalizedName) } : {}),
    ...traderLevelPlayerLevels(entry),
  })).filter((trader) => trader.id)
}

/** `levels: [{ level, requiredPlayerLevel }]` → the player level of each loyalty level, in order. */
function traderLevelPlayerLevels(entry: JsonRecord): { levelPlayerLevels?: number[] } {
  const levels = asArray(entry.levels).map((level) => ({ level: number(level.level), player: number(level.requiredPlayerLevel) }))
    .filter((level) => level.level >= 1).sort((a, b) => a.level - b.level)
  return levels.length ? { levelPlayerLevels: levels.map((level) => level.player) } : {}
}

/**
 * The whole-gun picture of a weapon: its default preset (tarkov.dev `properties.defaultPreset`, an item id in
 * json.tarkov.dev, an object in GraphQL) — that preset's 512px / grid image, or its tarkov.dev asset by id.
 */
export function presetImageFor(entry: JsonRecord, rawItems: JsonRecord): string | undefined {
  const preset = asRecord(entry.properties).defaultPreset
  const presetId = typeof preset === 'string' ? preset : text(asRecord(preset).id)
  if (!presetId || presetId === text(entry.id)) return undefined
  const presetEntry = asRecord(rawItems[presetId])
  const inline = asRecord(preset)
  const images = [presetEntry.image512pxLink, inline.image512pxLink, presetEntry.gridImageLink, inline.gridImageLink, presetEntry.iconLink, inline.iconLink]
    .map(value => text(value)).filter(value => value && !/\/unknown-item-/i.test(value))
  if (images.length) return images[0]
  // Cosmetic editions whose upstream preset still has only a placeholder. Same model's
  // standard assembly is illustrative: neither its skin nor the player's attachments are inferred.
  const standardModels: Record<string, string> = {
    '6a15ae2ae5267ba21c07f98f': '5bb2475ed4351e00853264e3', // HK 416A5 RAL 8000 -> HK 416A5
    '6a78b7f8c2016eb33e0027cd': '5cc82d76e24e8d00134b4b83', // FN P90 Scourge -> FN P90
  }
  const standard = standardModels[text(entry.id)]
  if (standard && rawItems[standard]) return presetImageFor(asRecord(rawItems[standard]), rawItems)
  return `https://assets.tarkov.dev/${presetId}-512.webp`
}

type FleaMarketInfo = NonNullable<NonNullable<AppDataset['metadata']>['fleaMarket']>

/** tarkov.dev `fleaMarket` of the items file (json.tarkov.dev `<mode>/items`): whether this mode's flea is open, its fee rates and level. */
export function adaptFleaMarket(root: JsonRecord): FleaMarketInfo | undefined {
  const flea = asRecord(root.fleaMarket)
  if (!Object.keys(flea).length) return undefined
  const rate = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined)
  const offerFeeRate = rate(flea.sellOfferFeeRate)
  const requirementFeeRate = rate(flea.sellRequirementFeeRate)
  const minPlayerLevel = typeof flea.minPlayerLevel === 'number' && Number.isFinite(flea.minPlayerLevel) && flea.minPlayerLevel >= 1 ? Math.round(flea.minPlayerLevel) : undefined
  return {
    enabled: flea.enabled !== false,
    ...(offerFeeRate !== undefined ? { offerFeeRate } : {}),
    ...(requirementFeeRate !== undefined ? { requirementFeeRate } : {}),
    ...(minPlayerLevel !== undefined ? { minPlayerLevel } : {}),
  }
}

/**
 * Roubles a trader pays: `priceRUB`; the bare `price` only when it is in roubles. Peacekeeper pays in dollars: a quote
 * `{ price: 120, currency: 'USD' }` without `priceRUB` used to be read as 120 ₽.
 */
export function traderQuoteRub(quote: JsonRecord): number {
  const rub = number(quote.priceRUB)
  if (rub > 0) return rub
  const currency = text(quote.currency)
  return !currency || currency === 'RUB' ? number(quote.price) : 0
}

/**
 * The flea price shown to the player: the current lowest offer (`lastLowPrice`). When there is no current offer, or it is
 * a lone listing at more than twice the 24-hour average (itemPrices.ts steadyFleaPrice), the average (`avg24hPrice`),
 * flagged so the pages can say so. The average lags the market and is pulled up by
 * expensive listings, so it sits above the cheapest offer for most items — it is not what the item costs right now.
 * Flea-banned items (`types: noFlea`, unless tarkov.dev's scanner saw them on sale lately: src/shared/fleaBan.ts) and a
 * closed flea (`fleaMarket.enabled: false`) have no flea price.
 */
export function fleaPriceOf(entry: JsonRecord, fleaEnabled = true): { price: number; basis: 'last-low' | 'avg-24h' } | undefined {
  if (!fleaEnabled || fleaBanned(entry, Date.now())) return undefined
  return steadyFleaPrice(number(entry.lastLowPrice), number(entry.avg24hPrice))
}

function adaptItems(root: JsonRecord, traders: Map<string, Trader>, mode: RaidMode): Item[] {
  const rawItems = asRecord(root.items)
  const presets = presetIndex(rawItems)
  const fleaEnabled = adaptFleaMarket(root)?.enabled !== false
  return recordValues(rawItems).map((entry) => {
    const types = strings(entry.types)
    const properties = asRecord(entry.properties)
    const updatedAt = text(entry.updated, new Date().toISOString())
    // What each trader pays for the item (sell to trader), in roubles.
    const prices: PriceQuote[] = asArray(entry.sellToTrader).map((quote) => ({
      source: traders.get(text(quote.trader))?.name ?? 'Торговец',
      price: traderQuoteRub(quote),
      mode,
      updatedAt,
      kind: 'trader' as const,
    })).filter((quote) => quote.price > 0)
    const flea = fleaPriceOf(entry, fleaEnabled)
    if (flea) prices.unshift({ source: 'Барахолка', price: flea.price, mode, updatedAt, kind: 'flea', basis: flea.basis })
    const basePrice = number(entry.basePrice)
    if (!prices.length && basePrice > 0) prices.push({ source: 'Базовая цена', price: basePrice, mode, updatedAt, kind: 'base' })

    return {
      id: text(entry.id),
      normalizedName: text(entry.normalizedName),
      name: text(entry.name, 'Неизвестный предмет'),
      shortName: text(entry.shortName, text(entry.name, '—')),
      category: mapCategory(types),
      description: text(entry.description, 'Описание отсутствует.'),
      iconUrl: text(entry.iconLink) || undefined,
      presetImageUrl: types.includes('gun') ? presetImageFor(entry, rawItems) : undefined,
      weight: number(entry.weight) || undefined,
      width: number(entry.width) || undefined,
      height: number(entry.height) || undefined,
      slots: number(entry.width) && number(entry.height) ? `${number(entry.width)}×${number(entry.height)}` : undefined,
      prices,
      fleaPrice: flea?.price,
      fleaPriceBasis: flea?.basis,
      basePrice: basePrice || undefined,
      wikiLink: text(entry.wikiLink) || undefined,
      types,
      valuable: isValuableItem(entry) || undefined,
      caliber: text(properties.caliber) || text(properties.ammoType) || undefined,
      damage: number(properties.damage) || undefined,
      penetration: number(properties.penetrationPower) || number(properties.penetration) || undefined,
      armorClass: number(properties.class) || number(properties.armorClass) || undefined,
      keyUses: typeof properties.uses === 'number' ? properties.uses : undefined,
      stackSize: number(entry.stackMaxSize) > 1 ? number(entry.stackMaxSize) : undefined,
      gear: gearStatsOf(entry, root.armorMaterials, (id) => asRecord(rawItems[id]), (id) => presets.get(id)),
    } satisfies Item
  }).filter((item) => item.id)
}

/** Item category names by id from the items file (`itemCategories`, already in the catalog language). */
export function itemCategoryNames(itemsRoot: JsonRecord): Map<string, string> {
  return new Map(recordValues(asRecord(itemsRoot.itemCategories)).flatMap((category) => {
    const id = text(category.id)
    const name = text(category.name)
    return id && name ? [[id, name] as [string, string]] : []
  }))
}

/**
 * Quest rows of tasks of tarkov.dev's shape against a catalog that is already built (the app's event quests,
 * src/data/eventQuests.ts): the catalog's own adapter, with the maps named by normalizedName.
 */
export function adaptTaskRows(tasksRoot: JsonRecord, traders: readonly Trader[], items: readonly Item[]): Quest[] {
  const mapIds = new Map<string, string>()
  for (const task of recordValues(asRecord(tasksRoot.tasks))) {
    for (const objective of asArray(task.objectives)) {
      for (const id of strings(objective.maps)) if (canonicalMapId(id)) mapIds.set(id, canonicalMapId(id))
    }
  }
  return adaptTasks(tasksRoot, new Map(traders.map((trader) => [trader.id, trader])), new Map(items.map((item) => [item.id, item])), mapIds)
}

/**
 * A quest's reward items, one per item with the counts added up, in the feed's order. tarkov.dev lists some rewards as
 * separate entries of the same item (report 200, «Провокация»: two «Virtex × 1» where the game gives «Virtex × 2»).
 */
export function rewardItemTotals(rewards: readonly JsonRecord[]): Array<{ itemId: string; count: number }> {
  const totals = new Map<string, number>()
  for (const reward of rewards) {
    const itemId = refId(reward.item) || text(reward.item)
    if (!itemId) continue
    totals.set(itemId, (totals.get(itemId) ?? 0) + (number(reward.count) || 1))
  }
  return [...totals].map(([itemId, count]) => ({ itemId, count }))
}

function adaptTasks(
  root: JsonRecord,
  traders: Map<string, Trader>,
  items: Map<string, Item>,
  maps: Map<string, string>,
  categoryNames: Map<string, string> = new Map(),
  conditionSources: ConditionSources = () => ({}),
): Quest[] {
  const rawTasks = asRecord(root.tasks)
  return recordValues(rawTasks).map((entry) => {
    const stale = STALE_QUEST_KEYS[text(entry.id)]
    const objectives = stale ? asArray(entry.objectives).map((objective) => withoutKeys(objective, stale)) : asArray(entry.objectives)
    // the hand fixes of an objective are by the game's id; the translated objective has its text as id (src/data/objectiveGameIds.ts)
    const gameIdOf = gameObjectiveIds(objectives, conditionSources(text(entry.id)).rawObjectives)
    const requirements = asArray(entry.taskRequirements).map((requirement) => ({
      taskId: text(requirement.task) || text(asRecord(requirement.task).id) || text(requirement.taskId),
      allowedStatuses: strings(requirement.status).map((status) => status === 'completed' ? 'complete' : status).filter((status): status is 'complete' | 'failed' | 'active' => status === 'complete' || status === 'failed' || status === 'active'),
    })).map((requirement) => ({
      ...requirement,
      allowedStatuses: requirement.allowedStatuses.length ? requirement.allowedStatuses : ['complete' as const],
    })).filter((requirement) => requirement.taskId)
    const objectiveItems = objectives.flatMap((objective) => [
      ...strings(objective.items),
      text(objective.item),
      text(objective.markerItem),
      ...objectiveKeyGroups(objective, gameIdOf(objective)).flat(),
    ]).filter(Boolean)
    const keyGroups = stale ? asArray(entry.neededKeys).map((group) => ({ ...group, keys: strings(group.keys).filter((id) => !stale.includes(id)) })) : asArray(entry.neededKeys)
    const requiredKeys = keyGroups.flatMap((group) => strings(group.keys))
    const raidRequirements: NonNullable<Quest['raidRequirements']> = objectives.flatMap((objective) => {
      const type = text(objective.type).toLowerCase()
      // «Оружейник»: the weapon is modified in the stash and handed to Mechanic, it is not taken into a raid.
      if (type === 'buildweapon') return []
      const purpose: NonNullable<Quest['raidRequirements']>[number]['purpose'] = type.includes('mark') ? 'mark' : type.includes('plant') || type.includes('place') ? 'place' : type.includes('give') ? 'handover' : type.includes('find') ? 'find' : 'bring'
      const itemIds = [...new Set([...strings(objective.items), text(objective.item), text(objective.markerItem)].filter(Boolean))]
      const objectiveId = text(objective.id) || undefined
      return itemIds.map((itemId) => ({
        itemId,
        count: number(objective.count) || 1,
        purpose,
        mapIds: strings(objective.maps).map((id) => maps.get(id)).filter((id): id is string => Boolean(id) && !isStalePlace(gameIdOf(objective), id)),
        foundInRaid: objective.foundInRaid === true || undefined,
        objectiveId,
        alternatives: itemIds.length,
        optional: objective.optional === true || undefined,
        minDurability: number(objective.minDurability) || undefined,
        maxDurability: number(objective.maxDurability) > 0 && number(objective.maxDurability) < 100 ? number(objective.maxDurability) : undefined,
        dogTagLevel: number(objective.dogTagLevel) || undefined,
      }))
    })
    raidRequirements.push(...keyRequirements(objectives, keyGroups, maps, gameIdOf))
    raidRequirements.push(...questItemRequirements(objectives, maps, gameIdOf))
    // What an objective has the player use in the raid (tarkov.dev `useAny`: a flare, any one of them), and the green flare of an exit
    // opened by one, which the task data does not name (owner, 06.11.2026: «В требования рейда не появляется Сигнальный патрон (Зелёный)»).
    for (const objective of objectives) {
      const exitName = text(objective.exitName)
      const byFlare = FLARE_EXIT.test(exitName)
      const useAny = byFlare ? GREEN_FLARES : [...new Set((Array.isArray(objective.useAny) ? objective.useAny : []).map(refId).filter(Boolean))]
      if (!useAny.length) continue
      const places = objectivePlaceMaps(objective)
      const placeIds = places.length ? places : FLARE_EXIT_MAPS[exitName] ? [FLARE_EXIT_MAPS[exitName]!] : []
      const mapIds = [...new Set(placeIds.map((id) => maps.get(id) ?? maps.get(canonicalMapId(id))).filter((id): id is string => Boolean(id)))]
      const signal = byFlare || useAny.every((itemId) => FLARES.has(itemId) || /сигнальн|flare/i.test(items.get(itemId)?.name ?? ''))
      for (const itemId of useAny) {
        raidRequirements.push({ itemId, count: number(objective.count) || 1, purpose: signal ? 'signal' : 'use', mapIds, objectiveId: text(objective.id) || undefined, alternatives: useAny.length, optional: objective.optional === true || undefined })
      }
    }
    const rewardItems = rewardItemTotals(asArray(asRecord(entry.finishRewards).items))
    const rewards = [
      number(entry.experience) ? `${number(entry.experience).toLocaleString('ru-RU')} опыта` : '',
      ...rewardItems.slice(0, 5).map((reward) => {
        const item = items.get(reward.itemId)
        return `${item?.name ?? reward.itemId} × ${reward.count}`
      }),
    ].filter(Boolean)
    // a place the data keeps from an older version of the quest is no map of it (src/data/stalePlaces.ts; report 215, 23.11.2026:
    // «Витамины» still listed on Shoreline, «берег не при чем в этом квесте»)
    const objectiveMapIds = objectives.flatMap((objective) => objectivePlaceMaps(objective).filter((id) => !isStalePlace(gameIdOf(objective), maps.get(id))))
    const rawMapId = text(entry.map) || objectiveMapIds[0]
    const mapIds = [...new Set([rawMapId, ...objectiveMapIds].map((id) => maps.get(id)).filter((id): id is string => Boolean(id)))]
    const name = text(entry.name, 'Неизвестное задание')
    const anyMap = detectAnyMapQuest({
      traderId: text(entry.trader),
      name,
      normalizedName: text(entry.normalizedName),
      objectives: objectives.map((objective) => ({ type: text(objective.type), description: text(objective.description) })),
      mapIds,
    })
    const unlock = unlockFromRequirements(entry.otherRequirements)
    return {
      id: text(entry.id),
      normalizedName: text(entry.normalizedName),
      name,
      trader: traders.get(text(entry.trader))?.name ?? 'Неизвестный торговец',
      ...(refId(entry.trader) ? { traderId: refId(entry.trader) } : {}),
      // A trader line and its level, or a trader dialogue (src/data/questUnlock.ts).
      ...(unlock ? { unlock } : {}),
      mapId: maps.get(rawMapId),
      mapIds,
      anyMap,
      level: Math.max(1, number(entry.minPlayerLevel)),
      kappa: Boolean(entry.kappaRequired),
      description: `Задание от торговца ${traders.get(text(entry.trader))?.name ?? 'неизвестно'}.`,
      objectives: objectives.map((objective) => text(objective.description)).filter(Boolean),
      objectiveIds: objectives.map((objective) => text(objective.id)).filter(Boolean),
      objectiveDetails: adaptObjectiveDetails(objectives, (id) => maps.get(id) ?? maps.get(canonicalMapId(id)), (id) => categoryNames.get(id), conditionSources(text(entry.id))),
      rewards,
      requiredItems: [...new Set([...objectiveItems, ...requiredKeys])],
      raidRequirements,
      previous: requirements.map((requirement) => requirement.taskId),
      requirements,
      faction: text(entry.factionName),
      ...prestigeOf(entry, root),
      experience: number(entry.experience),
      wikiLink: text(entry.wikiLink) || undefined,
      imageUrl: text(entry.taskImageLink) || undefined,
      ...traderLoyaltyOf(entry, objectives),
      ...gameConditionsOf(entry),
    } satisfies Quest
  }).filter((quest) => quest.id)
}

/** The prestige the task is given at (src/progression/prestigeQuests.ts). */
function prestigeOf(entry: JsonRecord, root: JsonRecord): { prestige?: number } {
  const prestige = taskPrestigeOf(entry, root)
  return prestige == null ? {} : { prestige }
}

/** `traderRequirements` (type level) and «reach loyalty level» objectives (`traderLevel`, json `trader` + `level`). */
function traderLoyaltyOf(entry: JsonRecord, objectives: JsonRecord[]): { traderLoyalty?: NonNullable<Quest['traderLoyalty']> } {
  const needed = asArray(entry.traderRequirements)
    .filter((requirement) => text(requirement.requirementType, 'level') === 'level' && ['>=', '>', '='].includes(text(requirement.compareMethod, '>=')))
    .map((requirement) => ({ traderId: refId(requirement.trader) || text(requirement.trader_id), level: number(requirement.value) + (text(requirement.compareMethod) === '>' ? 1 : 0) }))
  const reached = objectives.filter((objective) => text(objective.type) === 'traderLevel')
    .map((objective) => ({ traderId: refId(objective.trader) || text(objective.trader_id), level: number(objective.level) || number(objective.count) }))
  const valid = (list: Array<{ traderId: string; level: number }>) => list.filter((entry) => entry.traderId && entry.level >= 1 && entry.level <= 4)
  const result = { needed: valid(needed), reached: valid(reached) }
  return result.needed.length || result.reached.length ? { traderLoyalty: result } : {}
}

/**
 * `otherRequirements` and a trader reputation below a value: conditions the game checks and the app cannot (a talk with the trader, `dialogue`; a hidden counter
 * of the trader's tasks, `globalVariable`, or any newer kind). Most of Mechanic's Gunsmith parts open this way now.
 */
function gameConditionsOf(entry: JsonRecord): { gameConditions?: NonNullable<Quest['gameConditions']> } {
  const kinds = new Set<NonNullable<Quest['gameConditions']>[number]>(asArray(entry.otherRequirements).map((requirement) => text(requirement.type)).filter(Boolean)
    .map((type) => (type === 'dialogue' ? 'dialogue' as const : 'progress' as const)))
  // reputation below a value (Fence's «Возмещение ущерба»): the app does not read reputation, and a usual player never has it
  if (asArray(entry.traderRequirements).some((requirement) => text(requirement.requirementType) === 'reputation' && ['<', '<='].includes(text(requirement.compareMethod)))) kinds.add('badStanding')
  return kinds.size ? { gameConditions: [...kinds] } : {}
}

/**
 * Exits opened by a green flare (tarkov.dev `exitName`): RSP-30 or 26x75, any one. The feed's dictionary has already turned a known name
 * into its text, «E9_sniper» into «Улица Климова (Сигнал)»; a name it does not know stays as the game's.
 */
const FLARE_EXIT = /\((?:Сигнал|Flare)\)|^(?:E9_sniper|customs_sniper_exit|ex_customs_pmc_flare|wood_sniper_exit|ex_interchange_pmc_sniper|Sniper_exit)$/i
const GREEN_FLARES = ['6217726288ed9f0845317459', '62389aaba63f32501b1b444f']
/** RSP-30 and 26x75 of every colour. */
const FLARES = new Set([...GREEN_FLARES, '62178c4d4ecf221597654e3d', '624c0b3340357b5f566e8766', '62389ba9a63f32501b1b4451', '62389be94d5d474bf712e709'])
/** An exit whose objective names no map in the feed. */
const FLARE_EXIT_MAPS: Record<string, string> = { customs_sniper_exit: '56f40101d2720b2a4d8b45d6' }

/** A reference given as `"id"` (json.tarkov.dev) or `{ id }` (GraphQL). */
function refId(value: unknown) {
  return text(value) || text(asRecord(value).id)
}

/**
 * Upstream map ids of one objective: its listed maps, otherwise the maps of its zones and quest-item spots
 * (a new «find the quest item» objective may list only `possibleLocations`).
 */
function objectivePlaceMaps(objective: JsonRecord): string[] {
  const listed = (Array.isArray(objective.maps) ? objective.maps : []).map(refId).filter(Boolean)
  if (listed.length) return listed
  return [...asArray(objective.zones), ...asArray(objective.possibleLocations)].map((place) => refId(place.map)).filter(Boolean)
}

/**
 * Keys the data still gives a quest from an older version of it, by quest id (report of 10.11.2026, «Витамины»: «Этот ключ никак
 * не связан с этим заданием» — the quest now wants the chemical container on Factory; the Health Resort west wing room 112 key
 * was for the old Shoreline container). Dropped from the quest's `neededKeys` and its objectives' `requiredKeys`.
 */
export const STALE_QUEST_KEYS: Readonly<Record<string, readonly string[]>> = {
  '5b478eca86f7744642012254': ['5a0dc95c86f77452440fc675'],
}

function withoutKeys(objective: JsonRecord, keys: readonly string[]): JsonRecord {
  if (!Array.isArray(objective.requiredKeys)) return objective
  const requiredKeys = objective.requiredKeys
    .map((group) => (Array.isArray(group) ? group : [group]).filter((key) => !keys.includes(refId(key))))
    .filter((group) => group.length > 0)
  return { ...objective, requiredKeys }
}

/**
 * Keys an objective needs that the game's data leaves out, by objective id, as groups of alternatives; used only while the data
 * lists none for it (report №102, 08.11.2026, «Должник»: «Сбор в рейд не показывает, что нужен ключ от этой комнаты»; the
 * warden's flat opens with the Chekannaya 15 apartment key, its door 4.6 m from the quest zone).
 */
export const MISSING_OBJECTIVE_KEYS: Readonly<Record<string, readonly (readonly string[])[]>> = {
  // «Должник»: «Найти квартиру коменданта частной тюрьмы» — «Ключ от квартиры на Чеканной 15»
  '6a5a9710671cbfe928bbfde2': [['63a39fc0af870e651d58e6ae']],
}

/** `requiredKeys` of an objective as groups of alternatives (ids or `{ id }`); a flat list is one key per group. */
function objectiveKeyGroups(objective: JsonRecord, gameId = text(objective.id)): string[][] {
  const listed = Array.isArray(objective.requiredKeys)
    ? objective.requiredKeys.map((group) => (Array.isArray(group) ? group : [group]).map(refId).filter(Boolean)).filter((group) => group.length > 0)
    : []
  if (listed.length) return listed
  return (byObjective(MISSING_OBJECTIVE_KEYS, gameId, text(objective.id)) ?? []).map((group) => [...group])
}

/**
 * The keys of a quest, each tied to the objectives that need it (tarkov.dev `requiredKeys: [[id, …], …]`: one of each inner list
 * is needed), so a key goes once they are done (owner, 06.11.2026: «до сих пор требует ключ от этой комнаты»). One row per key,
 * however many objectives it opens. `neededKeys` is deprecated upstream and a new quest may have none, yet it names the key's
 * map; a key only it lists has no objective and stays with the quest.
 */
/**
 * The quest items of a quest (tarkov.dev findQuestItem / giveQuestItem / plantQuestItem: `questItem`): what it finds, hands over and
 * plants, with their pictures in the quest and the one to plant in «Требования рейда» (report 162, owner 15.11.2026: «не отображается
 * диск с дезой, который нужно заложить»; «А где картинки жестких дисков… И не только флешки»). `pickUp`: the same quest has the item
 * to plant found first («Поднять и заложить»); otherwise the trader gave it or an earlier quest found it, and it is taken into the raid.
 */
const QUEST_ITEM_PURPOSES: Record<string, 'find' | 'handover' | 'place'> = { findQuestItem: 'find', giveQuestItem: 'handover', plantQuestItem: 'place' }

function questItemRequirements(objectives: JsonRecord[], maps: Map<string, string>, gameIdOf: (objective: JsonRecord) => string = (objective) => text(objective.id)): NonNullable<Quest['raidRequirements']> {
  const found = new Set(objectives.filter((objective) => text(objective.type) === 'findQuestItem').map((objective) => refId(objective.questItem)).filter(Boolean))
  return objectives.flatMap((objective) => {
    const purpose = QUEST_ITEM_PURPOSES[text(objective.type)]
    const itemId = purpose ? refId(objective.questItem) : ''
    if (!purpose || !itemId) return []
    return [{
      itemId,
      count: number(objective.count) || 1,
      purpose,
      mapIds: strings(objective.maps).map((id) => maps.get(id)).filter((id): id is string => Boolean(id) && !isStalePlace(gameIdOf(objective), id)),
      objectiveId: text(objective.id) || undefined,
      optional: objective.optional === true || undefined,
      questItem: true,
      ...(purpose === 'place' && found.has(itemId) ? { pickUp: true } : {}),
    }]
  })
}

/** The names of the quests' quest items (tarkov.dev `questItems` of the tasks file, translated); no picture: the app has its own (src/data/questItemPictures.ts). */
function adaptQuestItems(tasksRoot: JsonRecord, quests: readonly Quest[]): Item[] {
  const wanted = new Set(quests.flatMap((quest) => (quest.raidRequirements ?? []).filter((need) => need.questItem).map((need) => need.itemId)))
  const known = asRecord(tasksRoot.questItems)
  return [...wanted].flatMap((id) => {
    const entry = asRecord(known[id])
    const name = text(entry.name)
    if (!name || name.startsWith(id)) return []
    return [{ id, name, shortName: text(entry.shortName) || name, category: 'Бартер' as const, description: '', prices: [], ...(number(entry.width) ? { width: number(entry.width), height: number(entry.height) || 1 } : {}) }]
  })
}

function keyRequirements(objectives: JsonRecord[], keyGroups: JsonRecord[], maps: Map<string, string>, gameIdOf: (objective: JsonRecord) => string = (objective) => text(objective.id)): NonNullable<Quest['raidRequirements']> {
  const neededMaps = new Map<string, string[]>()
  for (const group of keyGroups) {
    const mapId = maps.get(text(group.map))
    for (const itemId of strings(group.keys)) neededMaps.set(itemId, [...new Set([...(neededMaps.get(itemId) ?? []), ...(mapId ? [mapId] : [])])])
  }
  const rows = new Map<string, NonNullable<Quest['raidRequirements']>[number]>()
  for (const objective of objectives) {
    const objectiveId = text(objective.id) || undefined
    const objectiveMaps = objectivePlaceMaps(objective).map((id) => maps.get(id) ?? maps.get(canonicalMapId(id))).filter((id): id is string => Boolean(id))
    const listed = new Set<string>()
    for (const group of objectiveKeyGroups(objective, gameIdOf(objective))) {
      for (const itemId of group) {
        if (listed.has(itemId)) continue
        listed.add(itemId)
        const row = rows.get(itemId)
        if (!row) {
          rows.set(itemId, { itemId, count: 1, purpose: 'key', mapIds: neededMaps.get(itemId)?.length ? neededMaps.get(itemId)! : [...new Set(objectiveMaps)], objectiveId, ...(group.length > 1 ? { alternatives: group.length } : {}) })
          continue
        }
        if (!neededMaps.get(itemId)?.length) row.mapIds = [...new Set([...row.mapIds, ...objectiveMaps])]
        // Two objectives may share a text, their `id` here (src/data/catalogWire.ts gives each its game id): both are listed.
        if (objectiveId && row.objectiveId) row.objectiveIds = [...(row.objectiveIds ?? [row.objectiveId]), objectiveId]
      }
    }
  }
  for (const [itemId, mapIds] of neededMaps) if (!rows.has(itemId)) rows.set(itemId, { itemId, count: 1, purpose: 'key', mapIds })
  return [...rows.values()]
}

/**
 * Jewelry / valuables (gold chains, Roler, skulls, horse figurines, bitcoins…), by the item's categories in the data:
 * BSG category «Jewelry» (57864a3d24597754843f8721) or handbook category «Valuables» (5b47574386f77428ca22b2f1).
 * Both ids (json.tarkov.dev `categories` / `handbookCategories` / `bsgCategoryId`) and GraphQL objects are accepted.
 */
export const VALUABLE_CATEGORY_IDS: ReadonlySet<string> = new Set(['57864a3d24597754843f8721', '5b47574386f77428ca22b2f1'])
const VALUABLE_CATEGORY_NAMES = new Set(['jewelry', 'valuables'])

export function isValuableItem(entry: JsonRecord): boolean {
  const categories = [...(Array.isArray(entry.categories) ? entry.categories : []), ...(Array.isArray(entry.handbookCategories) ? entry.handbookCategories : []), entry.bsgCategoryId, entry.category, entry.bsgCategory]
  return categories.some((category) => VALUABLE_CATEGORY_IDS.has(refId(category)) || VALUABLE_CATEGORY_NAMES.has(text(asRecord(category).normalizedName)))
}

function adaptMaps(root: JsonRecord, mapConfigs: Map<string, Partial<GameMap>>, locale: AppLocale): GameMap[] {
  const rawMaps = asRecord(root.maps)
  const live = recordValues(rawMaps)
  const byName = new Map(live.map((entry) => [text(entry.normalizedName), entry]))
  const merged = curatedMaps.map((map) => {
    const row = byName.get(map.id)
    const config = mapConfigs.get(map.id) ?? {}
    if (!row) return { ...map, name: locale === 'ru' ? (MAP_DISPLAY_NAMES[map.id] ?? map.name) : map.id.replace(/-/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()) }
    return {
      ...map,
      ...config,
      name: locale === 'ru' ? (MAP_DISPLAY_NAMES[map.id] ?? text(row.name, map.name)) : text(row.name, map.name),
      subtitle: map.subtitle,
      raidTime: number(row.raidDuration) || map.raidTime,
      players: text(row.players, map.players),
      markerCount: asArray(row.extracts).length + asArray(row.transits).length + asArray(row.spawns).length + asArray(row.bosses).length + asArray(row.lootContainers).length + asArray(row.lootLoose).length,
    }
  })
  const known = new Set(merged.map((map) => map.id))
  for (const [index, row] of live.entries()) {
    const id = canonicalMapId(text(row.normalizedName))
    const name = locale === 'ru' ? (MAP_DISPLAY_NAMES[id] ?? text(row.name, id)) : text(row.name, id)
    if (!id || known.has(id) || BLOCKED_MAP_IDS.has(id) || BLOCKED_MAP_IDS.has(text(row.normalizedName)) || BLOCKED_MAP_NAME_RE.test(name) || BLOCKED_MAP_NAME_RE.test(id)) continue
    const config = mapConfigs.get(id) ?? {}
    merged.push({
      id,
      name,
      subtitle: text(row.description, 'Локация Escape from Tarkov'),
      raidTime: number(row.raidDuration) || 40,
      players: text(row.players, '—'),
      difficulty: 'Высокая',
      ...config,
      accent: ['#7d8d68', '#789096', '#9a7d64'][index % 3],
      markerCount: asArray(row.extracts).length + asArray(row.transits).length + asArray(row.spawns).length + asArray(row.bosses).length + asArray(row.lootContainers).length + asArray(row.lootLoose).length,
      attribution: 'Данные карты © tarkov.dev contributors',
    })
  }
  return merged
}

function adaptHideout(root: JsonRecord, items: Map<string, Item>, traders: Map<string, Trader>): HideoutStation[] {
  const stations = recordValues(root)
  const nameById = new Map(stations.map((entry) => [text(entry.id), text(entry.name, text(entry.normalizedName, 'Станция'))]))
  return stations.map((entry, index) => {
    const levels = asArray(entry.levels)
    const normalizedName = text(entry.normalizedName)
    const normalizedLevels = levels.map((level, levelIndex) => {
      const itemRequirements = asArray(level.itemRequirements).map((requirement) => ({
        itemId: text(requirement.item) || text(asRecord(requirement.item).id),
        count: number(requirement.count) || number(requirement.quantity) || 1,
        foundInRaid: requirementFoundInRaid(requirement.attributes) || undefined,
      })).filter((requirement) => requirement.itemId)
      const requirements = itemRequirements.map((requirement) => {
        const item = items.get(requirement.itemId)
        const fir = requirement.foundInRaid ? ' (найти в рейде)' : ''
        return `${item?.name ?? requirement.itemId} × ${requirement.count}${fir}`
      })
      const stationRequirements = asArray(level.stationLevelRequirements).map((requirement) => {
        const stationName = nameById.get(text(requirement.station)) ?? text(requirement.station)
        return `${stationName} ур. ${number(requirement.level) || 1}`
      })
      const traderRequirements = asArray(level.traderRequirements).map((requirement) => {
        return `Лояльность: ${traders.get(text(requirement.trader))?.name ?? text(requirement.trader, 'торговец')} ур. ${number(requirement.level) || 1}`
      })
      const skillRequirements = asArray(level.skillRequirements).map((requirement) => {
        return `Навык ${text(requirement.name, text(requirement.skill, '—'))} ${number(requirement.level) || 1}`
      })
      const bonuses = asArray(level.bonuses).map((bonus) => `${text(bonus.name)}${bonus.value !== undefined ? `: ${number(bonus.value)}` : ''}`).filter(Boolean)
      const constructionTimeHours = number(level.constructionTime) / 3600
      return {
        level: number(level.level) || levelIndex + 1,
        requirements: [...requirements, ...traderRequirements, ...skillRequirements],
        stationRequirements,
        itemRequirements,
        bonus: [text(level.description), ...bonuses].filter(Boolean).join(' · ') || 'Новые возможности модуля',
        constructionTimeHours,
      }
    })
    const next = normalizedLevels[0]
    return {
      id: text(entry.id),
      name: text(entry.name, normalizedName || 'Станция'),
      normalizedName: normalizedName || undefined,
      level: 0,
      maxLevel: levels.length,
      status: 'locked' as const,
      requirements: [...(next?.requirements ?? []), ...(next?.stationRequirements ?? [])],
      bonus: next?.bonus ?? 'Бонусы открываются после постройки',
      imageUrl: text(entry.imageLink) || undefined,
      layout: hideoutPosition(normalizedName, index),
      levels: normalizedLevels,
    } satisfies HideoutStation
  }).filter((station) => station.id)
}

/**
 * tarkov.dev `RequirementItem.attributes` is `[{ type, name, value }]` (e.g. `{ type: 'foundInRaid', value: 'true' }`);
 * an object form `{ foundInRaid: true }` is accepted too.
 */
export function requirementFoundInRaid(attributes: unknown) {
  if (Array.isArray(attributes)) {
    return attributes.map(asRecord).some((entry) => (text(entry.type) === 'foundInRaid' || text(entry.name) === 'foundInRaid') && String(entry.value).toLowerCase() === 'true')
  }
  return asRecord(attributes).foundInRaid === true
}

function buildMapNameIndex(root: JsonRecord) {
  const index = new Map<string, string>()
  for (const entry of recordValues(asRecord(root.maps))) {
    const canonical = canonicalMapId(text(entry.normalizedName))
    if (!canonical) continue
    index.set(text(entry.id), canonical)
    index.set(text(entry.normalizedName), canonical)
    index.set(canonical, canonical)
  }
  return index
}

function mapCategory(types: string[]): Item['category'] {
  if (types.some((type) => type.includes('key'))) return 'Ключ'
  if (types.includes('ammo')) return 'Боеприпас'
  if (types.some((type) => ['gun', 'weapon', 'preset'].includes(type))) return 'Оружие'
  if (types.some((type) => type.includes('armor') || type === 'rig')) return 'Броня'
  if (types.some((type) => type.includes('med'))) return 'Медицина'
  if (types.some((type) => type === 'food' || type === 'drink')) return 'Еда'
  if (types.some((type) => type.includes('tool'))) return 'Инструмент'
  return 'Бартер'
}

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as JsonRecord : {}
}

function asArray(value: unknown): JsonRecord[] {
  return Array.isArray(value) ? value.map(asRecord) : []
}

function recordValues(value: JsonRecord) {
  return Object.values(value).map(asRecord)
}

function text(value: unknown, fallback = '') {
  return typeof value === 'string' ? value : fallback
}

function strings(value: unknown) {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : []
}

function number(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : Number.parseFloat(String(value)) || 0
}
