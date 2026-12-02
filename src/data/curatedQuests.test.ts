import { describe, expect, it } from 'vitest'
import type { RaidMode } from '../domain/types'
import { fetchLiveCatalog } from './catalogSource'
import { BALANCE_SHIFT, BALANCE_SHIFT_QUEST_IDS, HALLOWEEN_QUEST_IDS, LIGHTHOUSE_BTR_QUEST_IDS, PAY_THE_FARE_ID, PLACE_SOURCE_TASKS, SCOURGE_INVASION, SCOURGE_QUEST_IDS, TO_THE_LIGHT, TO_THE_LIGHT_IDS, withCuratedTasks } from './curatedQuests'
import { KORD_BREACH, KORD_BREACH_IDS } from './kordBreachQuests'
import { definitionOfBuiltIn, eventSeriesWith, type EventQuestDefinition } from './eventQuestDefinitions'
import { SCOURGE_EVENT_END } from '../events/scourgeEvent'
import { adaptLiveMapMarkers } from './mapMarkerAdapter'
import { FEED_TASK_IDS, INFORMATION_SOURCE_ID, toTheLightFetcher, type FeedOptions } from './__fixtures__/toTheLightFeed'
import ownerLogs from '../progression/__fixtures__/owner-logs-2026-09.json'

const noWiki = { wiki: async () => ({ titles: [], pages: [], storyQuests: [] }) }
/** During «Вторжение Scourge» (the event ends on 20.10.2026), whatever day the tests run. */
const DURING_EVENT = Date.UTC(2026, 9, 16, 12)
const build = (mode: RaidMode, locale: 'ru' | 'en', options: FeedOptions = {}, eventQuests: EventQuestDefinition[] = [], now = DURING_EVENT) =>
  fetchLiveCatalog(mode, locale, toTheLightFetcher(options), { ...noWiki, eventQuests: () => eventQuests, now })

const ORDER = [
  TO_THE_LIGHT_IDS.trustButVerify, TO_THE_LIGHT_IDS.falseCall, TO_THE_LIGHT_IDS.someoneCalled, TO_THE_LIGHT_IDS.clipTheirWings,
  TO_THE_LIGHT_IDS.fallenBird, TO_THE_LIGHT_IDS.dangerousAmbitions, TO_THE_LIGHT_IDS.biteTheDust, TO_THE_LIGHT_IDS.throwStones,
  TO_THE_LIGHT_IDS.gatherStones, TO_THE_LIGHT_IDS.otherSide, TO_THE_LIGHT_IDS.gettingAcquainted,
]
const SERIES = new Set<string>(ORDER)
/** The other curated series (Scourge's event quests), left out where only «На свет» is counted. */
const OTHER_CURATED = new Set<string>([...Object.values(SCOURGE_QUEST_IDS), ...Object.values(BALANCE_SHIFT_QUEST_IDS), ...Object.values(LIGHTHOUSE_BTR_QUEST_IDS), PAY_THE_FARE_ID, ...Object.values(HALLOWEEN_QUEST_IDS), ...Object.values(KORD_BREACH_IDS)])
const RESEARCH_NOTE = /tarkov\.(help|dev)|tarkov-?dev|wiki|вики|fandom|координат|coordinat|источник(и|а|ов)? (не|даёт)|no source|игра \d|game \d/i

const RU_NAMES = [
  'На свет. Доверяй, но проверяй', 'На свет. Ложный вызов', 'На свет. Вызывали?', 'На свет. Подрезать крылья', 'На свет. Павшая птица',
  'На свет. Опасные амбиции', 'На свет. Фиаско', 'На свет. Время разбрасывать камни', 'На свет. Время собирать камни', 'На свет. Изнанка',
  'На свет. Новое знакомство',
]
const EN_NAMES = [
  'To the Light - Trust but Verify', 'To the Light - False Call', 'To the Light - Someone Called?', 'To the Light - Clip Their Wings',
  'To the Light - Fallen Bird', 'To the Light - Dangerous Ambitions', 'To the Light - Bite the Dust', 'To the Light - A Time to Throw Stones',
  'To the Light - A Time to Gather Stones', 'To the Light - The Other Side', 'To the Light - Getting Acquainted',
]

/** The previous quest of each, in the series' order (Bite the Dust is Peacekeeper's and opens with Dangerous Ambitions). */
const PREVIOUS: Record<string, string[]> = {
  [TO_THE_LIGHT_IDS.trustButVerify]: [],
  [TO_THE_LIGHT_IDS.falseCall]: [TO_THE_LIGHT_IDS.trustButVerify],
  [TO_THE_LIGHT_IDS.someoneCalled]: [TO_THE_LIGHT_IDS.falseCall],
  [TO_THE_LIGHT_IDS.clipTheirWings]: [TO_THE_LIGHT_IDS.falseCall],
  [TO_THE_LIGHT_IDS.fallenBird]: [TO_THE_LIGHT_IDS.clipTheirWings],
  [TO_THE_LIGHT_IDS.dangerousAmbitions]: [TO_THE_LIGHT_IDS.fallenBird],
  [TO_THE_LIGHT_IDS.biteTheDust]: [TO_THE_LIGHT_IDS.fallenBird],
  [TO_THE_LIGHT_IDS.throwStones]: [TO_THE_LIGHT_IDS.dangerousAmbitions],
  [TO_THE_LIGHT_IDS.gatherStones]: [TO_THE_LIGHT_IDS.throwStones],
  [TO_THE_LIGHT_IDS.otherSide]: [TO_THE_LIGHT_IDS.gatherStones],
  [TO_THE_LIGHT_IDS.gettingAcquainted]: [TO_THE_LIGHT_IDS.otherSide],
}

describe('«На свет» (To the Light): the series tarkov.dev lacks is in the catalog', () => {
  it('the series data holds the game\'s quest ids, in the game\'s order', () => {
    expect(TO_THE_LIGHT.quests.map((quest) => quest.id)).toEqual(ORDER)
    // the ru wiki's infobox `node` of each page; Getting Acquainted's id is also the key of its name in tarkov.dev's
    // tasks_ru / tasks_en («На свет. Новое знакомство» / «To the Light - Getting Acquainted»)
    for (const id of ORDER) expect(id).toMatch(/^[0-9a-f]{24}$/)
    expect(new Set(ORDER).size).toBe(11)
  })

  for (const mode of ['pvp', 'pve', 'seasonal'] as const) {
    for (const locale of ['ru', 'en'] as const) {
      it(`${mode}, ${locale}: all 11 quests with their trader, names, requirements and objectives; the other quests are unchanged`, async () => {
        const catalog = await build(mode, locale)
        const series = ORDER.map((id) => catalog.quests.find((quest) => quest.id === id)!)
        expect(series.every(Boolean)).toBe(true)
        expect(series.map((quest) => quest.name)).toEqual(locale === 'ru' ? RU_NAMES : EN_NAMES)
        expect(series.map((quest) => quest.traderId)).toEqual(ORDER.map((id) => (id === TO_THE_LIGHT_IDS.biteTheDust ? '5935c25fb3acc3127c3d8cd9' : '5a7c2eca46aef81a7ca2145d')))
        expect(series.map((quest) => quest.trader)).toEqual(ORDER.map((id) => (id === TO_THE_LIGHT_IDS.biteTheDust
          ? (locale === 'ru' ? 'Миротворец' : 'Peacekeeper') : (locale === 'ru' ? 'Механик' : 'Mechanic'))))
        for (const quest of series) {
          expect(quest.requirements?.map((requirement) => requirement.taskId)).toEqual(PREVIOUS[quest.id])
          expect(quest.objectives.length).toBeGreaterThan(0)
          expect(quest.objectiveDetails?.length).toBe(quest.objectives.length)
          expect(quest.kappa).toBe(false)
          expect(quest.kind).toBeUndefined()
          expect(quest.description).toContain(locale === 'ru' ? 'Серия «На свет»' : 'To the Light series')
          // player-facing texts: no source names, no notes about the data (docs/quests/na-svet-audit.md keeps those)
          for (const line of [quest.description, ...quest.objectives, ...quest.rewards]) expect(line).not.toMatch(RESEARCH_NOTE)
          // no source gives a player level for any of them: the catalog's floor for «no level requirement» (catalogSource.ts)
          expect(quest.level).toBe(1)
        }
        // the other quests: the feed's own and the story chapters, nothing else and nothing lost
        const others = catalog.quests.filter((quest) => !SERIES.has(quest.id) && !OTHER_CURATED.has(quest.id))
        expect(others.filter((quest) => quest.kind !== 'story').map((quest) => quest.id).sort()).toEqual([...FEED_TASK_IDS].sort())
        const without = await build(mode, locale, { withoutSeriesTraders: true })
        expect(without.quests.some((quest) => SERIES.has(quest.id))).toBe(false)
        expect(others.length).toBe(without.quests.filter((quest) => !OTHER_CURATED.has(quest.id)).length)
        expect(catalog.quests.filter((quest) => !OTHER_CURATED.has(quest.id)).length).toBe(without.quests.filter((quest) => !OTHER_CURATED.has(quest.id)).length + 11)
        // Mechanic's side task of «Вторжение Scourge» needs Mechanic and «Облегчить переезд» Peacekeeper: two more without the series' traders
        // and in Season the four Mechanic quests of «KORD BREACH»
        expect(catalog.metadata?.counts?.quests).toBe(without.quests.length + 11 + 2 + (mode === 'seasonal' ? 4 : 0))
      })
    }
  }

  it('the first quest opens in a dialogue with loyalty 3 at the seven traders; the objectives, items, keys and maps are kept', async () => {
    const catalog = await build('pvp', 'ru')
    const byId = (id: string) => catalog.quests.find((quest) => quest.id === id)!
    const first = byId(TO_THE_LIGHT_IDS.trustButVerify)
    expect(first.gameConditions).toEqual(['dialogue'])
    expect(first.unlock).toEqual({ dialogue: true })
    expect(first.traderLoyalty?.needed.map((entry) => entry.level)).toEqual([3, 3, 3, 3, 3, 3, 3])
    expect(first.mapIds).toEqual(['the-lab'])
    expect(first.objectiveDetails?.map((objective) => objective.optional ?? false)).toEqual([false, true, false])

    const falseCall = byId(TO_THE_LIGHT_IDS.falseCall)
    expect(falseCall.objectiveDetails?.map((objective) => [objective.type, objective.count])).toEqual([['shoot', 5], ['shoot', 1], ['plantItem', 1], ['useItem', 1]])
    expect(falseCall.raidRequirements?.map((need) => [need.itemId, need.purpose])).toEqual([
      ['5b4391a586f7745321235ab2', 'place'], ['624c0b3340357b5f566e8766', 'signal'], ['62389be94d5d474bf712e709', 'signal'],
    ])

    const wings = byId(TO_THE_LIGHT_IDS.clipTheirWings)
    expect(wings.mapIds).toEqual(['woods', 'customs', 'shoreline'])
    expect(wings.raidRequirements?.filter((need) => need.itemId === '5ac78a9b86f7741cca0bbd8d')).toHaveLength(4)

    const stones = byId(TO_THE_LIGHT_IDS.gatherStones)
    expect(stones.raidRequirements?.map((need) => [need.itemId, need.count, need.foundInRaid, need.dogTagLevel, need.alternatives])).toEqual([
      ['59f32bb586f774757e1e8442', 3, true, 30, 2], ['59f32c3b86f77472a31742f0', 3, true, 30, 2],
    ])

    const otherSide = byId(TO_THE_LIGHT_IDS.otherSide)
    expect(otherSide.mapIds).toEqual(['reserve', 'streets-of-tarkov', 'customs'])
    const keys = otherSide.raidRequirements?.filter((need) => need.purpose === 'key').map((need) => [need.itemId, need.mapIds[0], need.alternatives])
    expect(keys).toEqual([
      ['5d80c60f86f77440373c4ece', 'reserve', 3], ['5ede7a8229445733cb4c18e2', 'reserve', 3], ['5d80c62a86f7744036212b3f', 'reserve', 3],
      ['63a3a93f8a56922e82001f5d', 'streets-of-tarkov', 2], ['64ccc25f95763a1ae376e447', 'streets-of-tarkov', 2],
      ['5780cf7f2459777de4559322', 'customs', undefined],
    ])
    expect(otherSide.rewards).toContain('Рубли × 300000')
    expect(otherSide.rewards).toContain('Репутация у Смотрителя +0,01')

    const last = byId(TO_THE_LIGHT_IDS.gettingAcquainted)
    expect(last.mapIds).toEqual(['lighthouse'])
    expect(last.ocrAliases).toEqual(['Новое знакомство', 'Getting Acquainted'])
    expect(last.objectiveDetails?.[0]).toMatchObject({ type: 'findQuestItem', itemIds: ['6331bb0d1aa9f42b804997a6'] })
  })

  it('the map points are the feeds\' own places (extract, transits, doors, other tasks\' zones of the same place, the archived lighthouse zone) and three places of the community maps', async () => {
    for (const mode of ['pvp', 'pve', 'seasonal'] as const) {
      const catalog = await build(mode, 'en')
      // floors by tarkov.dev's map config (the catalog keeps the Russian floor names; the UI translates them)
      const points = catalog.markers.filter((marker) => marker.questId && SERIES.has(marker.questId))
        .map((marker) => [marker.questId, marker.mapId, marker.id.replace(/^.*-quest-zone-[0-9a-f]{24}-/, ''), marker.floor])
      expect(points).toEqual([
        [TO_THE_LIGHT_IDS.trustButVerify, 'the-lab', 'point-wiki-trust-verify-lab', 'Основной'],
        [TO_THE_LIGHT_IDS.trustButVerify, 'the-lab', 'extract-bb32a5dbbe8116e0765ed80a5ec7980e47676dc6', 'Технический уровень'],
        [TO_THE_LIGHT_IDS.falseCall, 'customs', 'zone-place_2A2_unlock_3_customs', 'Основной'],
        [TO_THE_LIGHT_IDS.falseCall, 'customs', 'transit-42', 'Основной'],
        [TO_THE_LIGHT_IDS.clipTheirWings, 'woods', 'zone-q14_8_2', 'Основной'],
        [TO_THE_LIGHT_IDS.clipTheirWings, 'woods', 'point-th-15806', 'Основной'],
        [TO_THE_LIGHT_IDS.clipTheirWings, 'woods', 'transit-41', 'Основной'],
        [TO_THE_LIGHT_IDS.clipTheirWings, 'customs', 'point-wiki-clip-wings-customs', 'Основной'],
        [TO_THE_LIGHT_IDS.clipTheirWings, 'customs', 'transit-42', 'Основной'],
        [TO_THE_LIGHT_IDS.clipTheirWings, 'shoreline', 'extract-3475b9df1bf661d3c746ff1a1a8493bae828b939', '2 этаж'],
        [TO_THE_LIGHT_IDS.otherSide, 'reserve', 'lock-5d80c60f86f77440373c4ece', expect.any(String)],
        [TO_THE_LIGHT_IDS.otherSide, 'reserve', 'lock-5ede7a8229445733cb4c18e2', expect.any(String)],
        [TO_THE_LIGHT_IDS.otherSide, 'reserve', 'lock-5d80c62a86f7744036212b3f', expect.any(String)],
        [TO_THE_LIGHT_IDS.otherSide, 'streets-of-tarkov', 'lock-63a3a93f8a56922e82001f5d', expect.any(String)],
        [TO_THE_LIGHT_IDS.otherSide, 'streets-of-tarkov', 'lock-64ccc25f95763a1ae376e447', expect.any(String)],
        [TO_THE_LIGHT_IDS.otherSide, 'customs', 'lock-5780cf7f2459777de4559322', '3 этаж'],
        // the V3 drive's 21 spawns at the Rogue base (reports 286, 287), each on its floor
        ...Array.from({ length: 21 }, (_, i) => [TO_THE_LIGHT_IDS.gettingAcquainted, 'lighthouse', `point-v3-drive-${i + 1}`, expect.any(String)]),
        [TO_THE_LIGHT_IDS.gettingAcquainted, 'lighthouse', 'zone-63ab727b1287ef0b827d0c95-z0', 'Основной'],
      ])
    }
    const catalog = await build('pvp', 'en')
    const dorm = catalog.quests.find((quest) => quest.id === TO_THE_LIGHT_IDS.otherSide)!.objectiveDetails![2]
    expect(dorm.zones).toEqual([{ id: 'lock-5780cf7f2459777de4559322', mapId: 'customs', position: { x: 180.67, y: 6.85, z: 183.72 } }])
    const marker = (id: string) => catalog.markers.find((entry) => entry.questId && SERIES.has(entry.questId) && entry.id.endsWith(id))!
    // the weather station on the mountain: Steady Signal's zone exactly (position, outline, heights)
    expect(marker('zone-q14_8_2')).toMatchObject({ height: 77.52, heightRange: [75.52, 79.52], objectiveId: `${TO_THE_LIGHT_IDS.clipTheirWings}-objective-1` })
    expect(marker('zone-q14_8_2').outline).toHaveLength(4)
    // a building only: the store (Thirsty's stash spot is in its back room) keeps its position, not that spot's outline
    expect(marker('zone-place_2A2_unlock_3_customs')).toMatchObject({ height: -0.72, heightRange: undefined, outline: undefined, objectiveId: `${TO_THE_LIGHT_IDS.falseCall}-objective-3` })
    // the admin building (its basement extract), on its 2nd floor: no height of its own, tarkov.dev's 2nd-floor heights
    expect(marker('extract-3475b9df1bf661d3c746ff1a1a8493bae828b939')).toMatchObject({ heightRange: [-1, 2], outline: undefined, objectiveId: `${TO_THE_LIGHT_IDS.clipTheirWings}-objective-6` })
    const admin = catalog.quests.find((quest) => quest.id === TO_THE_LIGHT_IDS.clipTheirWings)!.objectiveDetails![5]
    expect(admin.zones).toEqual([{ id: 'extract-3475b9df1bf661d3c746ff1a1a8493bae828b939', mapId: 'shoreline', position: { x: -256.87, z: -149.78 }, top: 2, bottom: -1 }])
    // the places no file has, from the community maps (owner, 26.11.2026): the sawmill guardhouse (tarkov.help's marker), the
    // Customs construction site and the Labs covered server room (the wiki's marked maps); positions only, no height
    const wings = catalog.quests.find((quest) => quest.id === TO_THE_LIGHT_IDS.clipTheirWings)!
    expect(wings.objectiveDetails!.map((objective) => objective.zones?.length ?? 0)).toEqual([1, 1, 1, 1, 1, 1])
    expect(wings.objectiveDetails![1].zones).toEqual([{ id: 'point-th-15806', mapId: 'woods', position: { x: -27.5, z: 46.5 } }])
    expect(wings.objectiveDetails![3].zones).toEqual([{ id: 'point-wiki-clip-wings-customs', mapId: 'customs', position: { x: 220, z: -13 } }])
    const trust = catalog.quests.find((quest) => quest.id === TO_THE_LIGHT_IDS.trustButVerify)!
    expect(trust.objectiveDetails!.map((objective) => objective.zones?.length ?? 0)).toEqual([1, 0, 1])
    expect(trust.objectiveDetails![0].zones).toEqual([{ id: 'point-wiki-trust-verify-lab', mapId: 'the-lab', position: { x: -184, z: -327.5 } }])
  })

  it('a place another task names is not pointed at when the mode\'s tasks file lacks that task', async () => {
    const steadySignal = { [PLACE_SOURCE_TASKS.steadySignal]: undefined }
    const catalog = await build('pvp', 'en', { extraTasks: steadySignal })
    expect(catalog.markers.some((marker) => marker.id.endsWith('zone-q14_8_2'))).toBe(false)
    const wings = catalog.quests.find((quest) => quest.id === TO_THE_LIGHT_IDS.clipTheirWings)!
    expect(wings.objectiveDetails![0].zones ?? []).toEqual([])
    expect(wings.objectives[0]).toBe('Plant a Signal jammer at the weather station on the mountain on Woods (In one raid)')
  })

  for (const locale of ['ru', 'en'] as const) {
    it(`Getting Acquainted (${locale}): objectives, maps, points on their map and floor, items, start gear, no keys`, async () => {
      const catalog = await build('pvp', locale)
      const quest = catalog.quests.find((entry) => entry.id === TO_THE_LIGHT_IDS.gettingAcquainted)!
      expect(quest.objectives).toEqual(locale === 'ru'
        ? ['Раздобыть флеш-накопитель V3 на локации Маяк', 'Перепрошить радиопередатчик с помощью флеш-накопителя V3', 'Передать флешку', 'Посетить здание Маяка']
        : ['Obtain the V3 Flash drive on Lighthouse', 'Reflash the Radio transmitter using the V3 Flash drive', 'Hand over the flash drive', 'Visit the Lighthouse building'])
      expect(quest.mapIds).toEqual(['lighthouse'])
      expect(quest.requirements?.map((requirement) => requirement.taskId)).toEqual([TO_THE_LIGHT_IDS.otherSide])
      const details = quest.objectiveDetails!
      expect(details.map((objective) => [objective.type, objective.count, objective.itemIds ?? []])).toEqual([
        ['findQuestItem', 1, ['6331bb0d1aa9f42b804997a6']], ['hideout', 1, []], ['giveQuestItem', 1, ['6331bb0d1aa9f42b804997a6']], ['visit', 1, []],
      ])
      // the flash drive: its spawns at the Rogue base, the water treatment plant (reports 286, 287)
      expect(details[0].zones?.map((zone) => [zone.id, zone.mapId, zone.position])).toEqual([
        ['point-v3-drive-1', 'lighthouse', { x: -65.78, y: 5.83, z: -734.93 }],
        ['point-v3-drive-2', 'lighthouse', { x: -122.48, y: 5.42, z: -733.8 }],
        ['point-v3-drive-3', 'lighthouse', { x: -114.45, y: 9.1, z: -731.51 }],
        ['point-v3-drive-4', 'lighthouse', { x: -68.65, y: 2.98, z: -697.17 }],
        ['point-v3-drive-5', 'lighthouse', { x: -61.82, y: 2.76, z: -689.45 }],
        ['point-v3-drive-6', 'lighthouse', { x: -139.22, y: 2.42, z: -686.05 }],
        ['point-v3-drive-7', 'lighthouse', { x: -134.96, y: 2.88, z: -678.85 }],
        ['point-v3-drive-8', 'lighthouse', { x: -69.88, y: 2.44, z: -654.62 }],
        ['point-v3-drive-9', 'lighthouse', { x: -197.68, y: 5.79, z: -651.96 }],
        ['point-v3-drive-10', 'lighthouse', { x: 27.95, y: 9.1, z: -650.57 }],
        ['point-v3-drive-11', 'lighthouse', { x: 50.55, y: 5.93, z: -649.86 }],
        ['point-v3-drive-12', 'lighthouse', { x: -178.27, y: 5.82, z: -649.6 }],
        ['point-v3-drive-13', 'lighthouse', { x: 30.52, y: 9.11, z: -646.71 }],
        ['point-v3-drive-14', 'lighthouse', { x: -171.33, y: 9.23, z: -633.39 }],
        ['point-v3-drive-15', 'lighthouse', { x: -63.18, y: 5.28, z: -627.41 }],
        ['point-v3-drive-16', 'lighthouse', { x: 0.19, y: 2.88, z: -598.2 }],
        ['point-v3-drive-17', 'lighthouse', { x: -28.76, y: 2.82, z: -525.29 }],
        ['point-v3-drive-18', 'lighthouse', { x: -46.72, y: 8.12, z: -519.99 }],
        ['point-v3-drive-19', 'lighthouse', { x: -133.49, y: 2.88, z: -497.99 }],
        ['point-v3-drive-20', 'lighthouse', { x: -100.29, y: 1.02, z: -492.17 }],
        ['point-v3-drive-21', 'lighthouse', { x: -100.75, y: 1.07, z: -491.32 }],
      ])
      expect(details[0].zones?.[0].outline).toBeUndefined()
      // the lighthouse building: the zone tarkov.dev gave this objective of this quest id, with its outline and heights
      expect(details[3].zones).toEqual([expect.objectContaining({
        id: 'zone-63ab727b1287ef0b827d0c95-z0', mapId: 'lighthouse', position: { x: 442.2326, y: 24.1148987, z: 460.690674 }, top: 29.9708977, bottom: 18.2589,
      })])
      expect(details[3].zones?.[0].outline).toHaveLength(4)
      const markers = catalog.markers.filter((marker) => marker.questId === quest.id)
      expect(markers.map((marker) => [marker.mapId, marker.objectiveId, marker.title, marker.description])).toEqual([
        // the V3 drive's 21 spawns at the Rogue base (reports 286, 287), then the lighthouse visit
        ...Array.from({ length: 21 }, () => ['lighthouse', details[0].id, quest.name, quest.objectives[0]]),
        ['lighthouse', details[3].id, quest.name, quest.objectives[3]],
      ])
      // the spawns lie on several floors of the plant's buildings: each point keeps its height (the map has no floors there)
      expect(markers.slice(0, 21).every((marker) => typeof marker.height === 'number')).toBe(true)
      expect(new Set(markers.slice(0, 21).map((marker) => Math.round(marker.height ?? 0))).size).toBeGreaterThan(2)
      // what to bring: the transmitter (catalog item, icon) for the visit; no key is needed (its quest item, found and handed over, comes apart: report 162)
      expect(quest.raidRequirements?.filter((need) => !need.questItem).map((need) => [need.itemId, need.purpose, need.objectiveId])).toEqual([['62e910aaf957f2915e0a5e36', 'bring', details[3].id]])
      expect(quest.raidRequirements?.some((need) => need.purpose === 'key')).toBe(false)
      // given with the task (catalog items by name) and the craft it opens
      const on = locale === 'ru' ? 'При взятии задания' : 'On taking the task'
      expect(quest.rewards).toEqual([
        expect.stringMatching(/^32\s000 /),
        `${on}: Цифровой защищенный DSP радиопередатчик × 1`, `${on}: Ключ от схрона на Маяке × 1`, `${on}: Оружейный кейс × 1`,
        `${locale === 'ru' ? 'Открывает крафт' : 'Unlocks the craft'}: Цифровой защищенный DSP радиопередатчик (${locale === 'ru' ? 'Разведцентр, ур. 2' : 'Intelligence Center level 2'})`,
      ])
      expect(quest.description).toMatch(locale === 'ru' ? /водоочистная станция.*20 мест.*Зрячего/ : /water treatment plant.*20 places.*Zryachiy/)
    })
  }

  it('the points come out of adaptLiveMapMarkers from the tasks file with the curated tasks', async () => {
    const fetcher = toTheLightFetcher()
    const read = async (endpoint: string) => ((await (await fetcher(`https://json.tarkov.dev/regular/${endpoint}`)).json()) as { data: Record<string, unknown> }).data
    const [tasksRoot, mapsRoot, traders] = await Promise.all([read('tasks'), read('maps'), read('traders')])
    const curated = withCuratedTasks(tasksRoot, { mode: 'pvp', locale: 'en', maps: mapsRoot, traders })
    const catalog = await build('pvp', 'en')
    const mapNameByApiId = new Map(Object.values(mapsRoot.maps as Record<string, { id: string; normalizedName: string }>).map((map) => [map.id, map.normalizedName]))
    const quest = catalog.quests.find((entry) => entry.id === TO_THE_LIGHT_IDS.gettingAcquainted)!
    const markers = adaptLiveMapMarkers(mapsRoot, curated.tasks, { maps: catalog.maps, mapNameByApiId, quests: [quest], items: new Map(), mode: 'pvp' })
      .filter((marker) => marker.questId === quest.id)
    expect(markers.map((marker) => [marker.id, marker.mapId, marker.position])).toEqual([
      ...Array.from({ length: 21 }, (_, i) => [`lighthouse-quest-zone-625d700cc48e6c62a440fab5-point-v3-drive-${i + 1}`, 'lighthouse', expect.any(Array)]),
      ['lighthouse-quest-zone-625d700cc48e6c62a440fab5-zone-63ab727b1287ef0b827d0c95-z0', 'lighthouse', expect.any(Array)],
    ])
    expect(markers.map((marker) => marker.id)).toEqual(catalog.markers.filter((marker) => marker.questId === quest.id).map((marker) => marker.id))
  })

  it('«Источник информации» follows the series again, unless tarkov.dev gives it a previous task', async () => {
    const catalog = await build('pve', 'ru')
    expect(catalog.quests.find((quest) => quest.id === INFORMATION_SOURCE_ID)?.requirements).toEqual([{ taskId: TO_THE_LIGHT_IDS.gettingAcquainted, allowedStatuses: ['complete'] }])
  })

  it('a quest tarkov.dev lists again is tarkov.dev\'s: not doubled, not rewritten', async () => {
    const upstream = { id: TO_THE_LIGHT_IDS.trustButVerify, name: 'Доверяй, но проверяй (tarkov.dev)', trader: '5a7c2eca46aef81a7ca2145d', objectives: [] }
    const catalog = await build('pvp', 'ru', { extraTasks: { [upstream.id]: upstream } })
    const rows = catalog.quests.filter((quest) => quest.id === upstream.id)
    expect(rows).toHaveLength(1)
    expect(rows[0].name).toBe(upstream.name)
    expect(rows[0].description).not.toContain('Серия «На свет»')
    expect(catalog.quests.filter((quest) => SERIES.has(quest.id))).toHaveLength(11)
  })

  it('the owner\'s log event of 18.09.2026 (game 1.1.5.1, PvP: task 6a880acc… taken) now names a catalog quest', async () => {
    const event = ownerLogs.events.pvp.find(([, , id]) => id === TO_THE_LIGHT_IDS.trustButVerify)
    expect(event).toEqual(['2026-09-18T16:56:45Z', 'active', TO_THE_LIGHT_IDS.trustButVerify])
    const catalog = await build('pvp', 'ru')
    expect(catalog.quests.find((quest) => quest.id === event![2])?.name).toBe('На свет. Доверяй, но проверяй')
  })
})

describe('«Вторжение Scourge»: the event quests from the owner\'s screenshots', () => {
  for (const mode of ['pvp', 'pve', 'seasonal'] as const) {
    it(`${mode}: both quests with Therapist, the order, the rewards and the skill lines`, async () => {
      const catalog = await build(mode, 'ru')
      const route = catalog.quests.find((quest) => quest.id === SCOURGE_QUEST_IDS.hiddenRoute)!
      const simple = catalog.quests.find((quest) => quest.id === SCOURGE_QUEST_IDS.simpleTask)!
      expect(route.name).toBe('Скрытый маршрут')
      expect(simple.name).toBe('Простая задача в непростом месте')
      expect(route.traderId).toBe('54cb57776803fa99248b456e')
      expect(simple.requirements?.map((need) => need.taskId)).toEqual([SCOURGE_QUEST_IDS.hiddenRoute])
      expect(simple.mapIds).toEqual(['the-lab'])
      expect(route.description).toContain('Серия «Вторжение Scourge» (ивент до 26 октября), задание 1 из 6.')
      expect(route.rewards.join(' | ')).toContain('Хирургия +1 уровень')
      expect(simple.rewards.join(' | ')).toContain('Здоровье +1 уровень')
      expect(simple.rewards.join(' | ')).toMatch(/При взятии задания: .+ × 1/)
      const third = catalog.quests.find((quest) => quest.id === SCOURGE_QUEST_IDS.coordination)!
      expect(third.requirements?.map((need) => need.taskId)).toEqual([SCOURGE_QUEST_IDS.simpleTask])
      expect(third.objectiveDetails?.map((objective) => [objective.type, objective.count])).toEqual([['shoot', 6]])
      expect(third.mapIds).toEqual(['the-lab'])
      expect(third.rewards.join(' | ')).toContain('Хирургия +1 уровень')
      expect(third.rewards.join(' | ')).toMatch(/При взятии задания: .+ × 3/)
    })
  }

  it('in every mode, and gone once tarkov.dev lists a quest of the same title', async () => {
    expect(SCOURGE_INVASION.modes).toEqual(['pvp', 'pve', 'seasonal'])
    const tasks = { tasks: { real: { id: '6b0000000000000000000001', name: 'Скрытый маршрут', trader: '54cb57776803fa99248b456e', objectives: [] } } }
    const traders = { a: { id: '54cb57776803fa99248b456e' } }
    const result = withCuratedTasks(tasks, { mode: 'pvp', locale: 'ru', maps: {}, traders, now: DURING_EVENT })
    expect(result.added.has(SCOURGE_QUEST_IDS.hiddenRoute)).toBe(false)
    expect(result.added.has(SCOURGE_QUEST_IDS.simpleTask)).toBe(true)
  })

  it('ends with the event (20.10.2026, the same moment as the app\'s event notices)', async () => {
    expect(Date.parse(SCOURGE_INVASION.endsAt!)).toBe(SCOURGE_EVENT_END)
    const before = await build('pvp', 'ru', {}, [], SCOURGE_EVENT_END - 1)
    const after = await build('pvp', 'ru', {}, [], SCOURGE_EVENT_END)
    expect(before.quests.some((quest) => quest.id === SCOURGE_QUEST_IDS.hiddenRoute)).toBe(true)
    expect(after.quests.some((quest) => (Object.values(SCOURGE_QUEST_IDS) as string[]).includes(quest.id))).toBe(false)
    // «На свет» is not an event: it stays
    expect(after.quests.some((quest) => quest.id === TO_THE_LIGHT_IDS.trustButVerify)).toBe(true)
  })
})

describe('«Туман войны» (Prapor, Lighthouse): the event quest tarkov.dev lacks', () => {
  for (const mode of ['pvp', 'pve', 'seasonal'] as const) {
    it(`${mode}: Prapor's quest with three Lighthouse visits and its rewards, in both languages`, async () => {
      const ru = (await build(mode, 'ru')).quests.find((quest) => quest.id === BALANCE_SHIFT_QUEST_IDS.fogOfWar)!
      const en = (await build(mode, 'en')).quests.find((quest) => quest.id === BALANCE_SHIFT_QUEST_IDS.fogOfWar)!
      expect(ru.name).toBe('Туман войны')
      expect(en.name).toBe('Fog of War')
      expect(ru.traderId).toBe('54cb50c76803fa8b248b4571')
      expect(ru.mapIds).toEqual(['lighthouse'])
      expect(ru.objectiveDetails?.map((objective) => objective.type)).toEqual(['visit', 'visit', 'visit'])
      expect(ru.objectives[0]).toContain('БРДМ')
      expect(en.objectives[2]).toContain('roof')
      expect(ru.requirements ?? []).toEqual([])
      expect(ru.description).toContain('Серия «Смещение баланса»')
      for (const line of [ru.description, en.description]) expect(line).not.toMatch(RESEARCH_NOTE)
    })
  }

  it('steps aside once tarkov.dev lists a quest of the same title', () => {
    expect(BALANCE_SHIFT.quests[0].id).toBe(BALANCE_SHIFT_QUEST_IDS.fogOfWar)
    const tasks = { tasks: { real: { id: '6b0000000000000000000002', name: 'Туман войны', trader: '54cb50c76803fa8b248b4571', objectives: [] } } }
    const result = withCuratedTasks(tasks, { mode: 'pve', locale: 'ru', maps: {}, traders: { a: { id: '54cb50c76803fa8b248b4571' } }, now: DURING_EVENT })
    expect(result.added.has(BALANCE_SHIFT_QUEST_IDS.fogOfWar)).toBe(false)
  })
})

describe('«Ивент-квесты»: the owner\'s definitions over the built-in series (src/data/eventQuestDefinitions.ts)', () => {
  const builtIn = (id: string) => {
    const quest = SCOURGE_INVASION.quests.find((entry) => entry.id === id)!
    return definitionOfBuiltIn(SCOURGE_INVASION, quest)
  }
  /** «???» renamed by the owner, the rest as it was. */
  const renamed: EventQuestDefinition = {
    ...builtIn(SCOURGE_QUEST_IDS.coordination),
    name: { ru: 'Нарушить координацию', en: 'Disrupt the Coordination' },
    updatedAt: '2026-10-16T12:00:00.000Z',
  }
  const fourth: EventQuestDefinition = {
    id: 'raidos-event-green1',
    trader: '54cb57776803fa99248b456e',
    name: { ru: 'Зелёный коридор', en: '' },
    after: [SCOURGE_QUEST_IDS.coordination],
    experience: 30_000,
    objectives: [{ type: 'giveItem', count: 2, items: ['5c1d0d6d86f7744bb2683e1f'], foundInRaid: true, text: { ru: 'Передать жёлтую ключ-карту', en: 'Hand over the yellow keycard' } }],
    rewards: [['5449016a4bdc2d6f028b456f', 100_000]],
    skills: [{ ru: 'Здоровье +1 уровень', en: '' }],
    note: { ru: 'Четвёртое задание цепочки.', en: '' },
    modes: ['pvp', 'pve'],
    series: { name: { ru: 'Вторжение Scourge', en: 'Scourge Invasion' }, route: { ru: 'ивент до 20 октября', en: 'event until 20 October' } },
    endsAt: SCOURGE_INVASION.endsAt,
    createdAt: '2026-10-16T12:01:00.000Z',
  }
  const own: EventQuestDefinition = {
    ...fourth,
    id: 'raidos-event-halloween',
    name: { ru: 'Тыквенный рейд', en: 'Pumpkin Raid' },
    after: [],
    modes: ['pvp'],
    series: { name: { ru: 'Хэллоуин', en: 'Halloween' }, route: { ru: 'ивент до 3 ноября', en: '' } },
    endsAt: '2026-11-03T07:00:00.000Z',
  }

  it('a built-in quest\'s id replaces its fields: «???» gets its title, the rest of the series stays', async () => {
    for (const locale of ['ru', 'en'] as const) {
      const catalog = await build('pve', locale, {}, [renamed])
      const third = catalog.quests.find((quest) => quest.id === SCOURGE_QUEST_IDS.coordination)!
      expect(third.name).toBe(locale === 'ru' ? 'Нарушить координацию' : 'Disrupt the Coordination')
      expect(third.requirements?.map((need) => need.taskId)).toEqual([SCOURGE_QUEST_IDS.simpleTask])
      expect(third.objectiveDetails?.map((objective) => [objective.type, objective.count])).toEqual([['shoot', 6]])
      expect(third.curatedSeriesId).toBe(SCOURGE_INVASION.id)
      expect(catalog.quests.find((quest) => quest.id === SCOURGE_QUEST_IDS.hiddenRoute)?.name).toBe(locale === 'ru' ? 'Скрытый маршрут' : 'Hidden Route')
    }
    // «???» is no title: it is never kept as another title of the quest (the built-in title is)
    const merged = eventSeriesWith([renamed]).find((series) => series.id === SCOURGE_INVASION.id)!
    expect(merged.quests[2].aliases ?? []).not.toContain('???')
    // the map place of the first quest is the built-in one's, kept where the editor has no field
    const route = eventSeriesWith([{ ...builtIn(SCOURGE_QUEST_IDS.hiddenRoute), name: { ru: 'Маршрут', en: 'Route' } }]).find((series) => series.id === SCOURGE_INVASION.id)!.quests[0]
    expect(route.objectives[0].spots).toEqual([{ map: 'factory', transit: '14' }])
    expect(route.aliases).toEqual(['Скрытый маршрут', 'Hidden Route'])
  })

  it('a new id adds a quest to the series of the same name (the last task) or to a series of its own, in its modes only', async () => {
    const pve = await build('pve', 'ru', {}, [renamed, fourth, own])
    const added = pve.quests.find((quest) => quest.id === fourth.id)!
    expect(added.name).toBe('Зелёный коридор')
    expect(added.trader).toBe('Терапевт')
    expect(added.requirements?.map((need) => need.taskId)).toEqual([SCOURGE_QUEST_IDS.coordination])
    expect(added.description).toBe('Серия «Вторжение Scourge» (ивент до 26 октября), задание 7 из 7. Четвёртое задание цепочки.')
    expect(added.raidRequirements?.map((need) => [need.itemId, need.count, need.purpose, need.foundInRaid])).toEqual([['5c1d0d6d86f7744bb2683e1f', 2, 'handover', true]])
    expect(added.rewards.join(' | ')).toContain('Здоровье +1 уровень')
    expect(pve.quests.find((quest) => quest.id === SCOURGE_QUEST_IDS.hiddenRoute)!.description).toContain('задание 1 из 7.')
    expect(pve.quests.some((quest) => quest.id === own.id)).toBe(false)
    const english = await build('pve', 'en', {}, [renamed, fourth, own])
    expect(english.quests.find((quest) => quest.id === fourth.id)!.name).toBe('Зелёный коридор') // no English title: the Russian one
    const pvp = await build('pvp', 'ru', {}, [renamed, fourth, own])
    const halloween = pvp.quests.find((quest) => quest.id === own.id)!
    expect(halloween.description).toBe('Серия «Хэллоуин» (ивент до 3 ноября), задание 1 из 1. Четвёртое задание цепочки.')
    expect((await build('seasonal', 'ru', {}, [renamed, fourth, own])).quests.some((quest) => quest.id === fourth.id)).toBe(false)
  })

  it('a switched-off quest is left out and the series counts without it; the event\'s end hides a quest, an override may clear it', async () => {
    const off = await build('pvp', 'ru', {}, [{ ...builtIn(SCOURGE_QUEST_IDS.simpleTask), hidden: true }])
    expect(off.quests.some((quest) => quest.id === SCOURGE_QUEST_IDS.simpleTask)).toBe(false)
    expect(off.quests.find((quest) => quest.id === SCOURGE_QUEST_IDS.coordination)!.description).toContain('задание 2 из 5.')

    const later = SCOURGE_EVENT_END + 60_000
    const extended = { ...renamed, endsAt: '2026-10-27T07:00:00.000Z' }
    const noEnd: EventQuestDefinition = { ...builtIn(SCOURGE_QUEST_IDS.hiddenRoute) }
    delete noEnd.endsAt
    const after = await build('pvp', 'ru', {}, [extended, noEnd, fourth], later)
    expect(after.quests.some((quest) => quest.id === SCOURGE_QUEST_IDS.coordination)).toBe(true)
    expect(after.quests.some((quest) => quest.id === SCOURGE_QUEST_IDS.hiddenRoute)).toBe(true)
    expect(after.quests.some((quest) => quest.id === SCOURGE_QUEST_IDS.simpleTask)).toBe(false)
    expect(after.quests.some((quest) => quest.id === fourth.id)).toBe(false)
    expect((await build('pvp', 'ru', {}, [extended], Date.parse('2026-10-27T07:00:00.000Z'))).quests.some((quest) => quest.id === SCOURGE_QUEST_IDS.coordination)).toBe(false)
  })

  it('an owner\'s title tarkov.dev already has steps aside as the built-in ones do', () => {
    const tasks = { tasks: { real: { id: '6b0000000000000000000002', name: 'Нарушить координацию', trader: '54cb57776803fa99248b456e', objectives: [] } } }
    const traders = { a: { id: '54cb57776803fa99248b456e' } }
    const result = withCuratedTasks(tasks, { mode: 'pvp', locale: 'ru', maps: {}, traders, series: eventSeriesWith([renamed]), now: DURING_EVENT })
    expect(result.added.has(SCOURGE_QUEST_IDS.coordination)).toBe(false)
    expect(result.added.has(SCOURGE_QUEST_IDS.simpleTask)).toBe(true)
  })
})

describe('«KORD BREACH» (Season 1): the season line tarkov.dev lacks', () => {
  const traders = Object.fromEntries([...new Set(KORD_BREACH.quests.map((quest) => quest.trader))].map((id) => [id, { id }]))
  const added = (mode: RaidMode) => withCuratedTasks({ tasks: {} }, { mode, locale: 'ru', maps: {}, traders }).added

  it('all 21 quests in Season only, with the game\'s ids the owner\'s log of 19.11.2026 names', () => {
    expect(KORD_BREACH.quests).toHaveLength(21)
    expect([...added('seasonal')].filter((id) => Object.values(KORD_BREACH_IDS).includes(id as never))).toHaveLength(21)
    expect([...added('pvp')].some((id) => Object.values(KORD_BREACH_IDS).includes(id as never))).toBe(false)
    expect([...added('pve')].some((id) => Object.values(KORD_BREACH_IDS).includes(id as never))).toBe(false)
    // taken in Season at 12:53 and 12:58 (Prapor, the BTR Driver, Therapist); Digital Puzzle is the condition of its season reward
    for (const id of ['6a4f528221e50974ab006f6f', '6a4f53f6be2cd3a87c0b708d', '6a4f83001b7350af050b2e1f', '6a4f7a63e41198323708563b']) {
      expect(Object.values(KORD_BREACH_IDS)).toContain(id)
    }
  })

  it('the chain: every previous quest is in the line and comes earlier in it', () => {
    const order = KORD_BREACH.quests.map((quest) => quest.id)
    for (const [index, quest] of KORD_BREACH.quests.entries()) {
      for (const previous of [...quest.after ?? [], ...quest.afterAccepted ?? [], ...quest.afterDecided ?? []]) {
        expect(order.indexOf(previous)).toBeGreaterThanOrEqual(0)
        expect(order.indexOf(previous)).toBeLessThan(index)
      }
      for (const line of [quest.note.ru, quest.note.en]) expect(line).not.toMatch(RESEARCH_NOTE)
    }
    const first = KORD_BREACH.quests[0]
    expect(first.id).toBe(KORD_BREACH_IDS.uninvitedGuests1)
    expect(first.after ?? []).toEqual([])
    const tasks = withCuratedTasks({ tasks: {} }, { mode: 'seasonal', locale: 'ru', maps: {}, traders }).tasks.tasks as Record<string, { name: string; taskRequirements: unknown[] }>
    expect(tasks[KORD_BREACH_IDS.uninvitedGuests1].name).toBe('Незваные гости. Часть 1 [KORD BREACH]')
    expect(tasks[KORD_BREACH_IDS.unansweredCalls].taskRequirements).toEqual([{ task: KORD_BREACH_IDS.uninvitedGuests1, status: ['active', 'complete'] }])
    expect(tasks[KORD_BREACH_IDS.desperateAssault].taskRequirements).toEqual([
      { task: KORD_BREACH_IDS.finalStretch, status: ['complete', 'failed'] }, { task: KORD_BREACH_IDS.consequences, status: ['complete', 'failed'] },
    ])
  })

  // report 204 (20.11.2026): «Не отображаются места закладки» — the camera spots found in the offline copy of the game
  it('the four WI-FI camera spots: where «Забросить невод» puts them and «Задняя передача» takes them, with their heights', async () => {
    const quest = (id: string) => KORD_BREACH.quests.find((entry) => entry.id === id)!
    const spots = (id: string) => quest(id).objectives.filter((objective) => objective.spots?.length)
      .map((objective) => objective.spots!.map((spot) => ('point' in spot ? `${spot.map} ${spot.point.x} ${spot.point.y} ${spot.point.z}` : '')))
    const cameras = [
      ['shoreline -180.39 -38.31 141.08'],
      ['shoreline -603.54 -28.33 -203.79'],
      ['ground-zero 118.59 23.46 63.41', 'ground-zero-21 118.59 23.46 63.41'],
      ['ground-zero 82.02 15.49 121.42', 'ground-zero-21 82.02 15.49 121.42'],
    ]
    expect(spots(KORD_BREACH_IDS.castTheNet)).toEqual(cameras)
    expect(spots(KORD_BREACH_IDS.reverseGear)).toEqual(cameras)
    // in the catalog the point keeps its height (the map's level), on the maps the feed has
    const catalog = await build('seasonal', 'ru')
    const zones = catalog.quests.find((entry) => entry.id === KORD_BREACH_IDS.castTheNet)!.objectiveDetails![0]!.zones
    expect(zones).toEqual([{ id: 'point-kb-camera-ural', mapId: 'shoreline', position: { x: -180.39, y: -38.31, z: 141.08 } }])
  })

  it('the case of «Незваные гости» at the weather station and the power station, the breaches of «Капкан», the chimney transmitter', () => {
    const quest = (id: string) => KORD_BREACH.quests.find((entry) => entry.id === id)!
    const spots = (id: string) => quest(id).objectives.map((objective) => (objective.spots ?? []).map((spot) => ('point' in spot ? `${spot.map} ${spot.point.x} ${spot.point.y} ${spot.point.z}` : '')))
    const weatherStation = 'shoreline -506.08 -21.48 234.41'
    const powerStation = 'shoreline -220.27 -34.11 195.17'
    expect(spots(KORD_BREACH_IDS.uninvitedGuests1)).toEqual([[weatherStation, powerStation], [], [weatherStation], [powerStation]])
    expect(spots(KORD_BREACH_IDS.breakTheChain).flat()).toContain('customs 124.84 68.01 -63.57')
    // the other two breaches come from the wiki's map (no height)
    expect(spots(KORD_BREACH_IDS.stayClear)).toEqual([['shoreline -128.23 -4.26 -98.77'], ['shoreline -128 undefined -67.3'], ['shoreline -377.8 undefined -96']])
  })

  it('«Во имя человечества...» and «Исторические перспективы»: the Burger Spot panel, the saferoom exit, the marked room\'s door', () => {
    const quest = (id: string) => KORD_BREACH.quests.find((entry) => entry.id === id)!
    const spots = (id: string) => quest(id).objectives.filter((objective) => objective.spots?.length).map((objective) => objective.spots)
    expect(spots(KORD_BREACH_IDS.nameOfHumanity)).toEqual([
      [{ map: 'interchange', point: { id: 'kb-burger-spot-panel', x: -51.55, y: 36.86, z: -125.44 } }],
      [{ map: 'interchange', extract: '7bdf4ff52b59f4bb8d60cc0ec90a932596b0f6ac' }],
      [{ map: 'interchange', transit: '7' }],
    ])
    expect(spots(KORD_BREACH_IDS.historicalProspects)).toEqual([[{ map: 'customs', lockKey: '5780cf7f2459777de4559322' }]])
  })
})
