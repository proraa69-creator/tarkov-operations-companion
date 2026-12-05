import type { GameMap, Item, KeycardColor, MapMarker, MarkerLayerId, MarkerLock, MarkerType, PossibleSpot, Quest, RaidMode } from '../domain/types'
import { addedExtractRecords } from './addedExtracts'
import { canonicalMapId, localizeMapCopy, mapDisplayName } from './mapIds'
import { KEY_DOOR_EXTRA_LOCKS, keyDoorExcluded } from './keyDoorNames'
import { lootContainerTitle } from './lootContainerKinds'
import { GUARANTEED_SPAWNS, ROUTE_ITEM_GROUPS, type GuaranteedSpawn } from './guaranteedSpawns'
import { EXTRA_KEY_SAME_SPOT_METRES, EXTRA_KEY_SPOTS } from './extraKeySpots'
import { CAR_LOCK_TITLE, CAR_PHOTOS, SPAWN_PHOTOS, carName, carNeedsText } from './carLocks'
import { isStalePlace } from './stalePlaces'
import { byObjective } from './objectiveGameIds'
import sptKeySpots from './sptKeySpots.json'
import sptValuableSpots from './sptValuableSpots.json'
import { isDearItem, itemWorth } from './itemWorth'
import sniperSpots from './sniperSpots.json'
import labModuleSpawns from './labModuleSpawns.json'
import gameLootContainers from './gameLootContainers.json'
import { BATTLE_PASS_DOCUMENT_ITEM_IDS, BATTLE_PASS_DOCUMENT_KINDS, BATTLE_PASS_DOCUMENTS, battlePassDocumentDescription } from './battlePassDocuments'
import { heightRange, markerFloor, markerPosition, outlineToLatLng, pointHeight } from './mapProjection'
import { resolveSupplementArea, supplementBossesFor, supplementChanceText, type LiveBossZone } from './bossSpawnSupplement'
import { adaptMapTransits, questTransitPoints, questTransitTexts } from './questTransits'
import { POWER_SWITCHES, exitLeversOverridden, powerSwitchesOfExit } from './powerSwitches'
import { minesRemoved } from './removedMines'
import { SCAV_TWIN_SUFFIX } from '../domain/mapLayers'

type JsonRecord = Record<string, unknown>

interface MarkerContext {
  maps: GameMap[]
  mapNameByApiId: Map<string, string>
  quests: Quest[]
  items: Map<string, Item>
  /** Game mode of the loaded feed; bosses from the research list (bossSpawnSupplement) are added only when it is known. */
  mode?: RaidMode
}

export function adaptLiveMapMarkers(root: JsonRecord, taskRoot: JsonRecord, context: MarkerContext): MapMarker[] {
  const markers: MapMarker[] = []
  const mapById = new Map(context.maps.map((map) => [map.id, map]))
  const rawMaps = asRecord(root.maps)
  const mobs = mobIndex(asRecord(root.mobs))

  for (const rawMap of recordValues(rawMaps)) {
    const mapId = text(rawMap.normalizedName)
    const map = mapById.get(mapId)
    if (!map) continue
    markers.push(...adaptExtracts(map, rawMap, context.items))
    markers.push(...adaptTransits(map, rawMap, context))
    markers.push(...adaptBosses(map, rawMap, mobs, context.items, context.mode))
    markers.push(...adaptSpawns(map, rawMap))
    markers.push(...adaptHazards(map, rawMap))
    markers.push(...adaptSniperSpots(map))
    markers.push(...adaptLoot(map, rawMap, context.items))
    markers.push(...adaptLocks(map, rawMap, context.items))
    markers.push(...adaptStationaryWeapons(map, rawMap, context.items))
    markers.push(...adaptBattlePassDocuments(map, rawMap))
    markers.push(...adaptPowerSwitches(map, rawMap))
    markers.push(...adaptBtrStops(map, rawMap))
    markers.push(...adaptRouteItems(map, rawMap, context.items))
    markers.push(...adaptGuaranteedSpawns(map, context.items))
    markers.push(...adaptLabModules(map, context.items))
  }

  markers.push(...adaptQuestZones(taskRoot, context))
  markers.push(...adaptQuestTransits(root, taskRoot, context))
  return [...new Map(markers.map((marker) => [marker.id, marker])).values()]
}

/** A live (tarkov.dev loose loot) document and a community pin closer than this are one place. */
const SAME_DOCUMENT_SPOT_METRES = 3

function adaptBattlePassDocuments(map: GameMap, rawMap: JsonRecord): MapMarker[] {
  // Exact spawns, if the tarkov.dev loose-loot feed lists the document items.
  const live: MapMarker[] = asArray(rawMap.lootLoose).flatMap((loot, index) => {
    const kinds = [...new Set(strings(loot.items).flatMap((id) => BATTLE_PASS_DOCUMENT_ITEM_IDS.get(id) ?? []))]
    if (!kinds.length) return []
    const base = baseMarker(map, `battle-pass-documents-live-${index}`, loot.position, undefined, asRecord(loot.position).y, asRecord(loot.position).y)
    if (!base) return []
    return [{
      ...base,
      type: 'cache' as const,
      layerId: 'loot.documents' as const,
      title: 'Документы боевого пропуска',
      description: `${kinds.map((kind) => BATTLE_PASS_DOCUMENT_KINDS[kind].ru).join(', ')}.`,
      meta: 'Боевой пропуск',
      itemId: BATTLE_PASS_DOCUMENT_KINDS[kinds[0]].itemId,
      documentKinds: kinds,
      source: 'json.tarkov.dev/maps',
    }]
  })
  const community: MapMarker[] = (BATTLE_PASS_DOCUMENTS[map.id] ?? []).flatMap((point, index) => {
    // No height: the point stays on the general map (a guessed y put it on the wrong floor / underground).
    const base = baseMarker(map, `battle-pass-documents-${index}`, { x: point.x, y: point.y, z: point.z }, undefined, undefined, undefined)
    if (!base) return []
    if (live.some((marker) => Math.hypot(marker.position[0] - base.position[0], marker.position[1] - base.position[1]) < SAME_DOCUMENT_SPOT_METRES)) return []
    return [{
      ...base,
      type: 'cache' as const,
      layerId: 'loot.documents' as const,
      title: 'Документы боевого пропуска',
      description: battlePassDocumentDescription(point),
      meta: 'Боевой пропуск',
      itemId: point.documents[0] ? BATTLE_PASS_DOCUMENT_KINDS[point.documents[0]].itemId : undefined,
      approximate: true,
      source: 'battle-pass-documents',
    }]
  })
  // The feed's points are the game's own, as many as there are spawns: once it lists a map's documents, the pins placed by hand
  // would only stand next to them.
  return live.length ? live : community
}

const SHARED_EXTRACT_DISTANCE = 15
/** How far past the map's bounds (a share of their size) a point still counts as on the map. */
const MAP_BOUNDS_MARGIN = 0.15
/**
 * Exits tarkov.dev lists on a map that has no such exit, at another map's coordinates (checked against the EFT Wiki's
 * «Extractions» of the map, 02.11.2026). Ground Zero: Woods' «UN Roadblock» and «East Gate» (Scav Bunker), far off the
 * map, and Streets' co-op E10 «Подвал в Pinewood», 15 m past the map's edge — too close for the bounds check.
 */
const MISPLACED_EXTRACTS: Record<string, readonly string[]> = {
  'ground-zero': ['495c627fb5f7498fb7621bf193f16b74e1c952b9', '47e9492ade77358f16b17e94f44e09fa50b82276', 'b8427fbbffcf849ead5619fcc6c4d19225468f28'],
}

/** The game x / z of a feed point lie on the map (its tile bounds plus a margin); a map without bounds takes every point. */
function onMap(map: GameMap, position: JsonRecord) {
  const x = Number(position.x)
  const z = Number(position.z)
  if (!map.bounds || !Number.isFinite(x) || !Number.isFinite(z)) return true
  const [[x1, z1], [x2, z2]] = map.bounds
  if (![x1, z1, x2, z2].every(Number.isFinite)) return true
  const marginX = Math.abs(x2 - x1) * MAP_BOUNDS_MARGIN
  const marginZ = Math.abs(z2 - z1) * MAP_BOUNDS_MARGIN
  return x >= Math.min(x1, x2) - marginX && x <= Math.max(x1, x2) + marginX && z >= Math.min(z1, z2) - marginZ && z <= Math.max(z1, z2) + marginZ
}

/** A true co-op exit, by its name in either language or the data's own key. */
const COOP_EXIT = /\((?:совм|co-?op)|coop/i

/** Customs' railway to Reserve: its PMC record (the game's key ex_customs_pmc_rail_milbase) is listed as the Scavs'. */
const EXIT_SIDE_FIX: Readonly<Record<string, string>> = { f367bab752ed8474989104613d1151e9434f2bd4: 'pmc' }
const sideOf = (extract: JsonRecord) => EXIT_SIDE_FIX[text(extract.id)] ?? text(extract.faction)

function sameExtractSpot(a: JsonRecord, b: JsonRecord) {
  if (text(a.name).trim().toLowerCase() !== text(b.name).trim().toLowerCase()) return false
  const pa = asRecord(a.position)
  const pb = asRecord(b.position)
  const dx = Number(pa.x) - Number(pb.x)
  const dz = Number(pa.z) - Number(pb.z)
  return Number.isFinite(dx) && Number.isFinite(dz) && Math.hypot(dx, dz) <= SHARED_EXTRACT_DISTANCE
}

function adaptExtracts(map: GameMap, rawMap: JsonRecord, items: Map<string, Item>): MapMarker[] {
  // Exits the game has that tarkov.dev does not list yet (src/data/addedExtracts.ts).
  const listed = asArray(rawMap.extracts)
  const extracts = [...listed, ...addedExtractRecords(text(rawMap.normalizedName), listed) as unknown as JsonRecord[]]
  const pmcExtracts = extracts.filter((extract) => sideOf(extract) === 'pmc')
  return extracts.flatMap((extract, index) => {
    // Another map's exit listed on this one is not drawn: one far off the map, or one of MISPLACED_EXTRACTS.
    if (MISPLACED_EXTRACTS[map.id]?.includes(text(extract.id)) || !onMap(map, asRecord(extract.position))) return []
    // Every exit is its own mark for who may use it (owner, 06.11.2026: «каждый выход должен быть отдельно, а не в одном окне»).
    // The same exit listed once per side is one place: the Scavs' mark stands by the PMC's, with its text and photo.
    const raw = sideOf(extract)
    const pmcOfSamePlace = raw === 'scav' ? pmcExtracts.find((pmc) => sameExtractSpot(pmc, extract)) : undefined
    const place = pmcOfSamePlace ?? extract
    const base = baseMarker(map, `extract-${text(place.id, String(index))}`, place.position, place.outline, place.top, place.bottom)
    if (!base) return []
    // the levers that turn it on, drawn on the map: the exit's card shows where they are (report 296)
    const levers = powerSwitchesOfExit(text(extract.id), [...strings(extract.switches), text(extract.switch)]).map((id) => `${map.id}-switch-${id}`)
    const mark = (faction: 'pmc' | 'scav' | 'coop', scavTwin: boolean): MapMarker => {
      const factionLabel = faction === 'pmc' ? 'Выход ЧВК' : faction === 'scav' ? 'Выход Диких' : 'Совместный выход'
      return {
        ...base,
        id: scavTwin ? `${base.id}${SCAV_TWIN_SUFFIX}` : base.id,
        type: 'extract',
        layerId: faction === 'pmc' ? 'extract.pmc' : faction === 'scav' ? 'extract.scav' : 'extract.coop',
        extractFaction: faction,
        extractId: text(place.id),
        title: localizeMapCopy(text(extract.name, factionLabel)),
        description: extractDescription(faction, extract, items),
        meta: factionLabel,
        requiresPower: levers.length > 0 || (!exitLeversOverridden(text(extract.id)) && feedNeedsSwitch(extract)),
        ...(levers.length ? { powerSwitchIds: levers } : {}),
        requiresCoop: faction === 'coop',
        source: 'json.tarkov.dev/maps',
      }
    }
    if (raw === 'pmc') return [mark('pmc', false)]
    if (raw === 'scav') return [mark('scav', Boolean(pmcOfSamePlace))]
    // «Совместный» in the data is either a true co-op exit, named so, or an exit both sides may use alone: a mark for each.
    return COOP_EXIT.test(text(extract.name)) || raw !== 'shared' ? [mark('coop', false)] : [mark('pmc', false), mark('scav', true)]
  })
}

function adaptTransits(map: GameMap, rawMap: JsonRecord, context: MarkerContext): MapMarker[] {
  return asArray(rawMap.transits).flatMap((transit, index) => {
    const base = baseMarker(map, `transit-${text(transit.id, String(index))}`, transit.position, transit.outline, transit.top, transit.bottom)
    if (!base) return []
    const targetId = resolveApiMapId(text(transit.map), context)
    const targetName = targetId ? mapDisplayName(targetId, context.maps) : ''
    const title = targetName ? `Переход на карту ${targetName}` : 'Переход'
    return [{
      ...base,
      type: 'extract',
      layerId: 'transit',
      title,
      description: targetName ? `Переход на карту ${targetName}.` : localizeMapCopy(text(transit.description, 'Точка перехода между локациями.')),
      meta: 'Переход',
      source: 'json.tarkov.dev/maps',
    }]
  })
}

const GEAR_SLOTS = ['FirstPrimaryWeapon', 'SecondPrimaryWeapon', 'Holster', 'Headwear', 'ArmorVest', 'TacticalVest']

/**
 * Spawn zones tarkov.dev does not list yet, keyed by map and mob normalizedName. `preferred`: where it merges with a
 * feed point, the marker stands here (a place a player saw the boss).
 */
const EXTRA_BOSS_LOCATIONS: Record<string, Record<string, JsonRecord[]>> = {
  shoreline: {
    sanitar: [{ name: 'Санаторий (главный корпус)', positions: [{ x: -250, y: -2, z: -138 }] }],
  },
  // A player's report (serdub203, 01.11.2026, owner: «Добавь босса глухаря еще на это место. На резерве»): Glukhar and his
  // guards spawned here less than a minute into the raid — by the railway, south of the transit's building, read off the
  // player's map picture (approximate). The feed's rail-storage point in that building is 49 m north and joins this marker.
  reserve: {
    glukhar: [{ name: 'Ж/д пути у перехода', preferred: true, positions: [{ x: -135, y: -5, z: -83 }] }],
  },
}

/** Real bosses and boss groups; anything else in the feed (test or unreleased mobs) is not shown. */
const KNOWN_BOSSES = new Set([
  'reshala', 'killa', 'glukhar', 'shturman', 'sanitar', 'tagilla', 'zryachiy', 'kaban', 'kollontay', 'partisan',
  'knight', 'big-pipe', 'birdeye', 'cultist-priest', 'rogue', 'raider', 'kollontay', 'relic', 'svetloozerskiy',
])

/**
 * Spawn points of one boss closer than this (in-game metres, x/z) are drawn as one marker: the owner saw several
 * markers of one boss inside a ~100 m sector. Every zone, every listing (two raider groups, a zone listed twice) and
 * every point of that boss on the map are merged, so no two markers of one boss end up closer than this.
 * 120 rather than 100: Reshala's and the Goons' two Customs Stronghold spots are 101 m apart in the feed.
 */
export const BOSS_MERGE_METRES = 120

/**
 * Lighthouse's water treatment plant, the Rogues' base until patch 1.1.5.0, in game metres (x / z). Every tarkov.dev label of
 * the plant (Water Treatment, Plant 1–3, Pipes, Gunner Nest), every old Rogue zone of the game's data (SPT 08.2026:
 * Zone_Blockpost, Zone_Roof…, Zone_Treatment…, Zone_Hellicopter) and the 8 stationary weapons tarkov.dev still lists there
 * (25.11.2026) lie inside; the island village (z −356) and the chalets (z −136…+154) lie far outside.
 */
const LIGHTHOUSE_TREATMENT_PLANT = { minX: -260, maxX: 120, minZ: -800, maxZ: -420 } as const

function inLighthouseTreatmentPlant(x: number, z: number) {
  const area = LIGHTHOUSE_TREATMENT_PLANT
  return x >= area.minX && x <= area.maxX && z >= area.minZ && z <= area.maxZ
}

/** The Rogues' old zones at the plant, by the game's names (SPT 08.2026 base.json). */
const OLD_ROGUE_ZONE = /^Zone_?(Treatment|Roof|Blockpost|Hel+icopter)/i

/**
 * Spawn points where a boss must not be drawn although the feed lists them (product owner corrections).
 * Rogues (ex-USEC): patch 1.1.5.0 (8 Sep 2026; official notes: «Отступники переместились с очистных сооружений к шале в
 * горах») moved their Lighthouse base to the chalets on the mountainside. Their old plant zones are not drawn, by name or by
 * place; every other zone is: the live feed of 25.11.2026 has Zone_Chalet (the Pikes Peak resort chalets) and Zone_Rocks (the
 * slope with the upper chalet and the tennis court), which the earlier chalet-only rule dropped (report 233). With no point
 * left the research supplement puts them in the chalets (bossSpawnSupplement.ts).
 */
function allowedBossPoint(mapId: string, mobId: string, zone: string, x: number, z: number) {
  if (mapId === 'lighthouse' && mobId === 'rogue') return !OLD_ROGUE_ZONE.test(zone) && !inLighthouseTreatmentPlant(x, z)
  return true
}

/** One raw boss spawn point of one listing and zone (before merging). */
interface BossSpawnPoint {
  position: JsonRecord
  x: number
  z: number
  zone: string
  /** `bossIndex-locationIndex`: the zone of one listing, so its chance is counted once per merged marker. */
  zoneKey: string
  zoneChance: number
  /** An extra location the merged marker should stand on (EXTRA_BOSS_LOCATIONS). */
  preferred?: boolean
}

interface BossGroup {
  key: string
  name: string
  spawnChance: number
  /** Some listing of this boss needs a trigger (lever, extract switch): even a 100 % chance is not a certain spawn. */
  triggered: boolean
  escorts: string[]
  info: ReturnType<typeof bossInfoFromMob>
  points: BossSpawnPoint[]
}

function adaptBosses(map: GameMap, rawMap: JsonRecord, mobs: Map<string, JsonRecord>, items: Map<string, Item>, mode?: RaidMode): MapMarker[] {
  // All listings of one boss on this map (two raider groups, a duplicated zone, tarkov.dev + our extra zone)
  // are collected first and merged together, so the map never shows the same boss twice within ~100 m.
  const groups = new Map<string, BossGroup>()
  /** Bosses the feed lists with an explicit 0 % for this mode: the research supplement must not add them back. */
  const zeroed: Array<{ key: string; name: string }> = []
  asArray(rawMap.bosses).forEach((boss, bossIndex) => {
    const mobKey = text(boss.mob)
    const mob = mobs.get(mobKey)
    // Knight always roams with Big Pipe and Birdeye, so the marker stands for the whole trio.
    const mobId = text(mob?.normalizedName)
    const isGoons = mobId === 'knight' || mobKey === 'bossKnight'
    if (map.id === 'lighthouse' && mobId === 'glukhar') return
    if (!mob || (!KNOWN_BOSSES.has(mobId) && !text(mob.imagePortraitLink))) return
    // Big Pipe and Birdeye are drawn as part of the Goons marker.
    if (mobId === 'big-pipe' || mobId === 'birdeye') return
    // The maps feed is loaded per game mode (regular / pve / pvp-season). A boss the feed lists with an explicit
    // 0 % chance does not spawn in this mode; one started by a trigger (a lever, an extract switch) still does.
    const name = isGoons ? 'Кочевники' : text(mob?.name, mobKey || 'Босс')
    const key = isGoons ? 'goons' : mobId || name
    if (explicitZero(boss.spawnChance) && !text(boss.spawnTrigger)) { zeroed.push({ key, name }); return }
    const group = groups.get(key) ?? { key, name, spawnChance: 0, triggered: false, escorts: [], info: bossInfoFromMob(mob, name, items), points: [] }
    groups.set(key, group)
    group.spawnChance = Math.max(group.spawnChance, number(boss.spawnChance))
    if (text(boss.spawnTrigger)) group.triggered = true
    if (!group.escorts.length) group.escorts = bossEscorts(boss, mobs, isGoons)
    const locations = [...asArray(boss.spawnLocations), ...(bossIndex === firstListingIndex(rawMap, mobs, mobId) ? EXTRA_BOSS_LOCATIONS[text(rawMap.normalizedName)]?.[mobId] ?? [] : [])]
    locations.forEach((location, locationIndex) => {
      // A zone with an explicit 0 % chance is not used by this boss in this mode.
      if (explicitZero(location.chance)) return
      const zone = prettifyZone(text(location.name))
      const zoneKey = `${bossIndex}-${locationIndex}`
      const positions = asArray(location.positions)
      const valid = positions.filter((position) => Number.isFinite(Number(position.x)) && Number.isFinite(Number(position.z)))
      // A zone without usable coordinates keeps its (unplaceable) first point, like before: baseMarker drops it.
      for (const position of valid.length ? valid : positions.slice(0, 1)) {
        if (!allowedBossPoint(map.id, mobId, text(location.name), number(position.x), number(position.z))) continue
        group.points.push({ position, x: number(position.x), z: number(position.z), zone, zoneKey, zoneChance: number(location.chance), ...(location.preferred === true ? { preferred: true } : {}) })
      }
    })
  })

  const liveMarkers = [...groups.values()].flatMap((group) => mergeBossSpawnPoints(group.points).flatMap((cluster, clusterIndex) => {
    const center = cluster.center
    const base = baseMarker(map, `boss-${group.key}-${clusterIndex}`, center.position, undefined, center.position.y, center.position.y)
    if (!base) return []
    const zones = [...new Set(cluster.points.map((point) => point.zone).filter(Boolean))]
    // Chance of the merged zones of this place (each zone counted once), e.g. two dorm zones of 33 % → 66 %.
    const zoneChances = new Map(cluster.points.map((point) => [point.zoneKey, point.zoneChance]))
    const locationChance = Math.min(1, [...zoneChances.values()].reduce((sum, chance) => sum + chance, 0))
    return [{
      ...base,
      type: 'boss',
      layerId: 'boss',
      title: group.name,
      description: `Возможная зона появления: ${zones.join(', ') || 'неизвестная зона'}.`,
      meta: group.spawnChance ? `${Math.round(group.spawnChance * 100)}%` : undefined,
      // Only the loaded mode's own feed says «100 %» (a PvP 100 % never marks the PvE map and vice versa).
      ...(isCertain(group.spawnChance) && !group.triggered ? { guaranteedSpawn: true } : {}),
      boss: {
        ...group.info,
        spawnChance: group.spawnChance || undefined,
        locationChance: locationChance || undefined,
        locationName: zones.join(', ') || undefined,
        escorts: group.escorts.length ? group.escorts : undefined,
      },
      source: 'json.tarkov.dev/maps',
    } satisfies MapMarker]
  }))
  if (!mode) return liveMarkers
  // Placed only when the live group has a drawable point (a zone-less listing or one filtered out does not count).
  const present = [...groups.values()].filter((group) => group.points.some((point) => Number.isFinite(Number(point.position.x)) && Number.isFinite(Number(point.position.z))))
  const liveZones: LiveBossZone[] = [...groups.values()].flatMap((group) => group.points.filter((point) => Number.isFinite(Number(point.position.x)) && Number.isFinite(Number(point.position.z))).map((point) => ({ zone: point.zone, x: point.x, y: Number.isFinite(Number(point.position.y)) ? Number(point.position.y) : undefined, z: point.z })))
  return [...liveMarkers, ...adaptSupplementBosses(map, mode, present, zeroed, liveZones, mobs, items)]
}

/**
 * Bosses from the owner's research list that the live feed has no points for on this map in this mode
 * (see bossSpawnSupplement.ts): approximate area markers with the research chance per mode.
 */
function adaptSupplementBosses(map: GameMap, mode: RaidMode, present: BossGroup[], zeroed: Array<{ key: string; name: string }>, liveZones: LiveBossZone[], mobs: Map<string, JsonRecord>, items: Map<string, Item>): MapMarker[] {
  return supplementBossesFor(map.id, mode, { present, zeroed }).flatMap((boss) => {
    const points = boss.areas.map((area) => ({ ...resolveSupplementArea(area, map, liveZones), zone: area.zone }))
    const mob = mobs.get(boss.infoKey) ?? [...mobs.values()].find((entry) => text(entry.normalizedName) === boss.infoKey)
    const info = mob ? bossInfoFromMob(mob, boss.name, items) : { key: boss.infoKey, name: boss.name }
    const chance = boss.modes[mode]?.chance
    return mergeBossSpawnPoints(points).flatMap((cluster, clusterIndex) => {
      const center = cluster.center
      const base = baseMarker(map, `boss-${boss.key}-supplement-${clusterIndex}`, { x: center.x, y: center.y, z: center.z }, undefined, center.y, center.y)
      if (!base) return []
      const zones = [...new Set(cluster.points.map((point) => point.zone))]
      return [{
        ...base,
        type: 'boss',
        layerId: 'boss',
        title: boss.name,
        description: [
          `Возможная зона появления: ${zones.join(', ')}.`,
          boss.note,
          supplementChanceText(boss),
          'Точное место босса здесь не отмечено — зона по списку боссов, точка приблизительная.',
        ].filter(Boolean).join(' '),
        meta: chance ? `${Math.round(chance * 100)}%` : undefined,
        approximate: true,
        boss: {
          ...info,
          key: boss.infoKey,
          name: boss.name,
          spawnChance: chance,
          locationName: zones.join(', '),
          escorts: boss.escorts,
        },
        source: 'boss-spawn-supplement',
      } satisfies MapMarker]
    })
  })
}

/** Our extra zones are added once per boss (to its first listing), not to every raider group. */
function firstListingIndex(rawMap: JsonRecord, mobs: Map<string, JsonRecord>, mobId: string) {
  return asArray(rawMap.bosses).findIndex((boss) => text(mobs.get(text(boss.mob))?.normalizedName) === mobId)
}

/** A chance the data gives as 100 % (tarkov.dev sends 1). Rounding up from 99.6 % does not count. */
export function isCertain(chance: unknown) {
  return typeof chance === 'number' && Number.isFinite(chance) && chance >= 1
}

function explicitZero(value: unknown) {
  return value != null && value !== '' && Number.isFinite(Number(value)) && Number(value) === 0
}

function bossEscorts(boss: JsonRecord, mobs: Map<string, JsonRecord>, isGoons: boolean) {
  const escorts = asArray(boss.escorts).map((escort) => {
    const escortName = text(mobs.get(text(escort.mob))?.name, text(escort.mob))
    const count = Math.max(0, ...asArray(escort.amount).map((amount) => number(amount.count)))
    return count > 1 ? `${escortName} ×${count}` : escortName
  }).filter(Boolean)
  if (isGoons) {
    for (const member of ['Birdeye', 'Big Pipe', 'Knight']) {
      if (!escorts.some((escort) => escort.toLowerCase().replace(/\s/g, '').includes(member.toLowerCase().replace(/\s/g, '')))) escorts.unshift(member)
    }
  }
  return escorts
}

/**
 * Merges the spawn points of one boss on one map into places at least BOSS_MERGE_METRES apart.
 * Agglomerative: the two closest places merge until every pair is ≥ BOSS_MERGE_METRES apart. Each place is drawn at
 * its most central real spawn point (the medoid) — an average landed on roads and open ground between buildings
 * (Killa outside the mall, Shturman beside the sawmill), sometimes outside the building.
 */
export function mergeBossSpawnPoints<T extends { x: number; z: number; preferred?: boolean }>(points: T[], metres = BOSS_MERGE_METRES): Array<{ center: T; points: T[] }> {
  if (!points.length) return []
  const distance = (a: T, b: T) => Math.hypot(a.x - b.x, a.z - b.z)
  const order = new Map(points.map((point, index) => [point, index]))
  let clusters = points.map((point) => ({ center: point, points: [point] }))
  for (;;) {
    let best: [number, number, number] | undefined
    for (let i = 0; i < clusters.length; i += 1) {
      for (let j = i + 1; j < clusters.length; j += 1) {
        const gap = distance(clusters[i].center, clusters[j].center)
        if (gap < metres && (!best || gap < best[2])) best = [i, j, gap]
      }
    }
    if (!best) break
    // Points keep the feed order (zone names are listed in that order).
    const merged = [...clusters[best[0]].points, ...clusters[best[1]].points].sort((a, b) => order.get(a)! - order.get(b)!)
    const center = medoid(merged, distance)
    clusters = [...clusters.filter((_, index) => index !== best![0] && index !== best![1]), { center, points: merged }]
  }
  // Stable order: the place with more spawn points (the boss's main spot) first, then west → east.
  return clusters.sort((a, b) => b.points.length - a.points.length || a.center.x - b.center.x || a.center.z - b.center.z)
}

function medoid<T extends { preferred?: boolean }>(points: T[], distance: (a: T, b: T) => number) {
  const preferred = points.find((point) => point.preferred)
  if (preferred) return preferred
  const spread = (candidate: T) => points.reduce((sum, other) => sum + distance(other, candidate), 0)
  return points.reduce((best, candidate) => (spread(candidate) < spread(best) ? candidate : best), points[0])
}

function mobIndex(rawMobs: JsonRecord) {
  const index = new Map<string, JsonRecord>()
  for (const [key, value] of Object.entries(rawMobs)) {
    const mob = asRecord(value)
    index.set(key, mob)
    for (const alias of [text(mob.id), text(mob.name), text(mob.normalizedName)]) {
      if (alias && !index.has(alias)) index.set(alias, mob)
    }
  }
  return index
}

function bossInfoFromMob(mob: JsonRecord, name: string, items: Map<string, Item>) {
  const equipment = asArray(mob.equipment)
  const gear = GEAR_SLOTS.flatMap((slot) => {
    const entry = equipment.find((candidate) => text(asRecord(candidate.attributes).slot) === slot)
    const item = entry ? items.get(text(entry.item)) : undefined
    return item ? [{ name: item.shortName || item.name, iconUrl: item.iconUrl, slot }] : []
  })
  const health = asArray(mob.health).reduce((sum, part) => sum + number(part.max), 0)
  return {
    key: text(mob.normalizedName) || undefined,
    name,
    portraitUrl: text(mob.imagePortraitLink) || undefined,
    gear: gear.length ? gear : undefined,
    health: health || undefined,
  }
}

function prettifyZone(zone: string) {
  return zone
    .replace(/^Zone_?/i, '')
    .replace(/([a-z])([A-Z0-9])/g, '$1 $2')
    .replace(/_/g, ' ')
    .trim()
}

/**
 * Spawn points this near are one mark (owner, 07.11.2026: «Добавь на все карты, спавны ЧВК и места спавна диких»). A map lists
 * up to 200 of each, in groups a few metres apart, where an icon covers many at once. PMC groups stand clear of each other at
 * this distance (their count barely changes up to 40 m); Scav points are spread wider.
 */
export const SPAWN_MERGE_METRES = { pmc: 15, scav: 25 } as const
/** Points further apart than this in height are on different floors: never one mark. */
const SPAWN_SAME_LEVEL_METRES = 3
/** The Lab's bots are Raiders, not Scavs, and it has no Scav players: its points would name someone who is not there. */
const MAPS_WITHOUT_SCAVS = new Set(['the-lab', 'the-lab-dark', 'infected-lab'])

function spawnSide(spawn: JsonRecord, mapId: string): 'pmc' | 'scav' | undefined {
  const sides = strings(spawn.sides), categories = strings(spawn.categories)
  // A sniper's perch is not where a raid starts; those stand in «Опасности».
  if (categories.includes('sniper')) return undefined
  if ((sides.includes('pmc') || sides.includes('all')) && categories.includes('player')) return 'pmc'
  if (!sides.includes('scav') || MAPS_WITHOUT_SCAVS.has(mapId)) return undefined
  return categories.includes('player') || categories.includes('bot') || categories.includes('all') ? 'scav' : undefined
}

/** The kept point is a real one: the one with the most others near it. */
function mergeNearSpawns(points: JsonRecord[], metres: number) {
  const place = (point: JsonRecord) => asRecord(point.position)
  const near = (a: JsonRecord, b: JsonRecord) => {
    const from = place(a), to = place(b)
    return Math.hypot(number(from.x) - number(to.x), number(from.z) - number(to.z)) <= metres && Math.abs(number(from.y) - number(to.y)) <= SPAWN_SAME_LEVEL_METRES
  }
  const left = [...points]
  const kept: JsonRecord[] = []
  while (left.length) {
    let best = left[0]!
    let most = -1
    for (const point of left) {
      const around = left.filter((other) => near(point, other)).length
      if (around > most) { best = point; most = around }
    }
    kept.push(best)
    for (let index = left.length - 1; index >= 0; index -= 1) if (near(left[index]!, best)) left.splice(index, 1)
  }
  return kept
}

function adaptSpawns(map: GameMap, rawMap: JsonRecord): MapMarker[] {
  const spawns = asArray(rawMap.spawns)
  return (['pmc', 'scav'] as const).flatMap((side) => {
    const points = mergeNearSpawns(spawns.filter((spawn) => spawnSide(spawn, map.id) === side), SPAWN_MERGE_METRES[side])
    return points.flatMap((spawn, index): MapMarker[] => {
      const base = baseMarker(map, `spawn-${side}-${index}`, spawn.position, undefined, asRecord(spawn.position).y, asRecord(spawn.position).y)
      if (!base) return []
      return [{
        ...base,
        type: 'spawn',
        layerId: side === 'pmc' ? 'spawn.pmc' : 'spawn.scav',
        title: side === 'pmc' ? 'Спавн ЧВК' : 'Спавн дикого',
        description: side === 'pmc' ? 'Здесь ЧВК начинают рейд.' : 'Здесь появляются дикие.',
        source: 'json.tarkov.dev/maps',
      }]
    })
  })
}

function adaptHazards(map: GameMap, rawMap: JsonRecord): MapMarker[] {
  const listed = asArray(rawMap.hazards).filter((hazard) => !(minesRemoved(map.id) && text(hazard.hazardType) === 'minefield'))
  const hazards = [...listed, ...asArray(asRecord(rawMap.artillery).zones)]
  const seen = new Set<string>()
  return hazards.flatMap((hazard, index) => {
    // The Labyrinth's corridors repeat one id for ten zones: each is its own point.
    const id = text(hazard.id, String(index))
    const unique = seen.has(id) ? `${id}-${index}` : id
    seen.add(id)
    const base = baseMarker(map, `hazard-${unique}`, hazard.position, hazard.outline, hazard.top, hazard.bottom ?? hazard.botom)
    if (!base) return []
    return [{
      ...base,
      type: 'danger',
      layerId: 'hazard',
      title: 'Опасная зона',
      description: text(hazard.name, 'Опасная зона или зона артиллерии.'),
      meta: 'Опасность',
      source: 'json.tarkov.dev/maps',
    }]
  })
}

const SNIPER_SPOTS = (sniperSpots as unknown as { maps: Record<string, Array<[number, number, number, string]>> }).maps
export const SNIPER_SPOT_TITLE = 'Снайпер (дикий)'
export const SNIPER_SPOT_TEXT = 'Здесь появляется дикий-снайпер.'

/**
 * Where Scav snipers appear (report 131, 10.11.2026: «добавьте пожалуйста места снайперов на карте»): the sniper bot zones of the
 * game's own location files (src/data/sniperSpots.json; the feed tells them on Streets only). A layer of their own, «Снайперы»
 * (owner, 12.11.2026: on «Опасности», hidden by default, nobody saw them); apps before it get them on «Опасности» (catalogWire).
 */
function adaptSniperSpots(map: GameMap): MapMarker[] {
  return (SNIPER_SPOTS[map.id] ?? []).flatMap(([x, y, z], index): MapMarker[] => {
    const base = baseMarker(map, `sniper-${index}`, { x, y, z }, undefined, y, y)
    if (!base) return []
    // No floor, height or roof on them (owner, 13.11.2026: «убери у точек снайперов этажи»): no badge, shown on every floor.
    return [{ ...base, floor: undefined, height: undefined, heightRange: undefined, type: 'danger', layerId: 'sniper', title: SNIPER_SPOT_TITLE, description: SNIPER_SPOT_TEXT, meta: 'Опасность', source: 'game-sniper-zones' }]
  })
}

/** The levers that turn on an exit or the power (src/data/powerSwitches.ts); other tarkov.dev switches are not drawn. */
function adaptPowerSwitches(map: GameMap, rawMap: JsonRecord): MapMarker[] {
  return asArray(rawMap.switches).flatMap((entry) => {
    const known = POWER_SWITCHES[text(entry.id)]
    const base = known && baseMarker(map, `switch-${text(entry.id)}`, entry.position, undefined, entry.top, entry.bottom)
    if (!base) return []
    return [{ ...base, type: 'landmark', layerId: 'switch', title: known.title, description: known.description, meta: 'Рубильник', source: 'json.tarkov.dev/maps' }]
  })
}

/**
 * Lighthouse has BTR stops since 1.1.5, but upstream's map data lists none (06.11.2026). Their places are read off the wiki's map
 * of the stops, matched to game metres by that map's door padlocks against upstream's doors (owner: «Да, добавь примерно»;
 * docs/quests/lighthouse-balance-shift.md), a few metres off in the north, more in the far south; the card says the place is
 * approximate. They give way as soon as upstream lists the map's own. «Честный отзыв» points at three of them (src/data/curatedQuests.ts).
 */
const APPROXIMATE_BTR_STOPS: Readonly<Record<string, ReadonlyArray<{ name: string; x: number; z: number }>>> = {
  lighthouse: [
    { name: 'Северный КПП', x: 101, z: -944 },
    { name: 'Парковка корпуса 2 водоочистки', x: -165, z: -748 },
    { name: 'Парковка корпуса 1 водоочистки', x: 37, z: -576 },
    { name: 'Перекрёсток у деревни', x: -195, z: -243 },
    { name: 'Стройка', x: 7, z: -186 },
    { name: 'КПП ООН', x: 17, z: 117 },
    { name: 'Южная дорога', x: -209, z: 419 },
    { name: 'Дорога к маяку', x: 0, z: 467 },
  ],
}

/** The BTR's stops (owner, 06.11.2026: «добавь на всех картах, где есть остановки БТРа… обозначь значком БТРа»); upstream lists them for Streets and Woods. */
function adaptBtrStops(map: GameMap, rawMap: JsonRecord): MapMarker[] {
  const listed = asArray(rawMap.btrStops)
  if (!listed.length) {
    return (APPROXIMATE_BTR_STOPS[map.id] ?? []).flatMap((stop) => {
      const base = baseMarker(map, `btr-stop-${stop.x}-${stop.z}`, stop, undefined, undefined, undefined)
      return base ? [{ ...base, type: 'landmark' as const, layerId: 'btr' as const, title: stop.name, description: 'Здесь останавливается БТР. Место примерное.', meta: 'Остановка БТР', source: 'approximate' }] : []
    })
  }
  return listed.flatMap((stop) => {
    const base = baseMarker(map, `btr-stop-${Math.round(Number(stop.x))}-${Math.round(Number(stop.z))}`, stop, undefined, stop.y, stop.y)
    const name = text(stop.name)
    // A name without its translation is a key of the game's: the marker still says what it is.
    if (!base) return []
    return [{ ...base, type: 'landmark', layerId: 'btr', title: name && !name.includes('/') ? name : 'Остановка БТР', description: 'Здесь останавливается БТР.', meta: 'Остановка БТР', source: 'json.tarkov.dev/maps' }]
  })
}

/**
 * The Labyrinth's keys and tools, each spot of each item its own point (owner, 06.11.2026: «Указать все спавны ключей и
 * инструментов (газовый резак) для прохождения "головоломок-ловушек"»). A loose spot lists all it may hold, so the plain loot
 * layers cannot show which key lies where.
 */
const ROUTE_ITEMS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'the-labyrinth': {
    '679baa2c61f588ae2b062a24': 'Открывает проход в комнате 1.',
    '679baa4f59b8961f370dd683': 'Открывает проход в комнате 2.',
    '679baa5a59b8961f370dd685': 'Открывает проход в комнате 3.',
    '679baa9091966fe40408f149': 'Открывает проход в комнате 4.',
    '67ab3d4b83869afd170fdd3f': 'Вскрывает двери в комнатах 3 и 5.',
    '678fa929819ddc4c350c0317': 'Отключает пар в комнате 2.',
    '679bab714e9ca6b3d80586b4': 'Открывает помещение с телами.',
    '679baace4e9ca6b3d80586b2': 'Открывает комнату наблюдения.',
  },
}

/**
 * Where on a spot of the feed a route item lies, as players told (report 182, 17.11.2026: «Спавн ключа на лопате в этом месте»,
 * Лабиринт, beside «Комната 1»): within EXTRA_KEY_SAME_SPOT_METRES of the feed's spot of that item. The text goes after the
 * item's own (src/i18n/uiEnglishMap.ts has its English), and the spot keeps its own point (`ownSpot`).
 */
export const ROUTE_ITEM_PLACES: ReadonlyArray<{ mapId: string; itemId: string; x: number; z: number; ru: string }> = [
  // «Ключ 01»: the middle of the three rooms by the toxic pool (room 1), the feed's spot at y 0.5 — on the floor, on the shovel
  { mapId: 'the-labyrinth', itemId: '679baa2c61f588ae2b062a24', x: -42.57, z: 64.85, ru: 'Лежит на лопате.' },
]

/** Two spots of a route item group this close are one place (SPT lists a few twice, a hand's width apart). */
const ROUTE_GROUP_SAME_SPOT_METRES = 1

/** A group's spots, one per place. */
function routeGroupSpots(group: GuaranteedSpawn) {
  const spots: Array<{ x: number; y: number; z: number }> = []
  for (const position of group.positions) {
    if (!spots.some((spot) => Math.hypot(spot.x - position.x, spot.y - position.y, spot.z - position.z) < ROUTE_GROUP_SAME_SPOT_METRES)) spots.push(position)
  }
  return spots
}

/** Card text of a route item spot of a group that always holds one (src/data/guaranteedSpawns.ts, ROUTE_ITEM_GROUPS). */
export const routeGroupText = (count: number) => `Всегда в одной из ${count} точек.`

function adaptRouteItems(map: GameMap, rawMap: JsonRecord, items: Map<string, Item>): MapMarker[] {
  const route = ROUTE_ITEMS[map.id]
  if (!route) return []
  const groups = ROUTE_ITEM_GROUPS.filter((group) => group.mapId === map.id)
  const near = (a: JsonRecord | { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) =>
    Math.hypot(number(a.x) - b.x, number(a.y) - b.y, number(a.z) - b.z) < ROUTE_GROUP_SAME_SPOT_METRES
  const groupOf = (itemId: string, at: JsonRecord) => groups.find((group) => group.itemId === itemId && group.positions.some((spot) => near(at, spot)))
  const marker = (itemId: string, id: string, at: JsonRecord, source: string): MapMarker[] => {
    const description = route[itemId]
    const item = items.get(itemId)
    const base = description && item && baseMarker(map, id, at, undefined, at.y, at.y)
    if (!base) return []
    const place = ROUTE_ITEM_PLACES.find((spot) => spot.mapId === map.id && spot.itemId === itemId
      && Math.hypot(number(at.x) - spot.x, number(at.z) - spot.z) <= EXTRA_KEY_SAME_SPOT_METRES)
    const group = groupOf(itemId, at)
    const text = [description, group ? routeGroupText(routeGroupSpots(group).length) : '', place?.ru ?? ''].filter(Boolean).join(' ')
    return [{
      ...base, type: 'cache', layerId: 'loot.key', title: item.name, description: text,
      meta: item.shortName, itemId, source, ...(place ? { ownSpot: true } : {}),
    }]
  }
  const loose = asArray(rawMap.lootLoose)
  const listed = loose.flatMap((loot, index) => strings(loot.items).flatMap((itemId) => marker(itemId, `route-item-${itemId}-${index}`, asRecord(loot.position), 'json.tarkov.dev/maps')))
  // The spots of a group the feed has not got (SPT's raid statistics).
  const added = groups.flatMap((group, at) => routeGroupSpots(group)
    .filter((spot) => !loose.some((loot) => strings(loot.items).includes(group.itemId) && near(asRecord(loot.position), spot)))
    .flatMap((spot, index) => marker(group.itemId, `route-item-${group.itemId}-group-${at}-${index}`, { ...spot }, 'raid-statistics')))
  return [...listed, ...added]
}

/** Card text of a jewelry spot: the items are listed in `meta` (and the first one's icon); the data has no chance. */
export const VALUABLE_SPOT_TEXT = 'Здесь может появиться драгоценность. Шанс появления не указан.'

function adaptLoot(map: GameMap, rawMap: JsonRecord, items: Map<string, Item>): MapMarker[] {
  const containerMarkers: MapMarker[] = asArray(rawMap.lootContainers).flatMap((container, index) => {
    const base = baseMarker(map, `loot-container-${index}`, container.position, undefined, asRecord(container.position).y, asRecord(container.position).y)
    if (!base) return []
    return [{
      ...base,
      type: 'cache',
      layerId: 'loot.container' as MarkerLayerId,
      title: lootContainerTitle(text(container.lootContainer)) ?? 'Контейнер с лутом',
      description: 'Контейнер или ящик с добычей.',
      meta: text(container.lootContainer, 'container'),
      source: 'json.tarkov.dev/maps',
    }]
  })
  containerMarkers.push(...adaptGameContainers(map, rawMap))
  const routeIds = new Set(Object.keys(ROUTE_ITEMS[map.id] ?? {}))
  // The dear items of the offline game's statistics (src/data/sptValuableSpots.json): on the feed's point within reach, else a
  // point of their own (owner, 01.12.2026: LEDX, bitcoin… where they lie).
  const feedLoose = asArray(rawMap.lootLoose)
  const sptExtra = new Map<number, string[]>()
  const sptOwn: JsonRecord[] = []
  for (const [x, y, z, ids] of SPT_VALUABLE_SPOTS[map.id] ?? []) {
    const known = ids.filter((id) => items.has(id))
    if (!known.length) continue
    const at = feedLoose.findIndex((loot) => {
      const position = asRecord(loot.position)
      return Math.hypot(number(position.x) - x, number(position.z) - z) <= VALUABLE_SAME_SPOT_METRES && Math.abs(number(position.y) - y) <= VALUABLE_SAME_SPOT_HEIGHT
    })
    if (at >= 0) sptExtra.set(at, [...new Set([...(sptExtra.get(at) ?? []), ...known])])
    else sptOwn.push({ position: { x, y, z }, items: known, spt: true })
  }
  const looseMarkers: MapMarker[] = [...feedLoose.map((loot, index) => sptExtra.has(index)
    ? { ...loot, items: [...new Set([...strings(loot.items), ...sptExtra.get(index)!])] } : loot), ...sptOwn].flatMap((loot, index) => {
    // Battle pass documents get their own layer (adaptBattlePassDocuments).
    if (strings(loot.items).some((id) => BATTLE_PASS_DOCUMENT_ITEM_IDS.has(id))) return []
    const base = baseMarker(map, `loot-loose-${index}`, loot.position, undefined, asRecord(loot.position).y, asRecord(loot.position).y)
    if (!base) return []
    // Keys and keycards lying loose go on «Ключи» (report №108); the spot's other items stay on their layer.
    const keyIds = strings(loot.items).filter((id) => isKeyItem(items.get(id)))
    const keySpot = keyMarker(base, keyIds.filter((id) => !routeIds.has(id) && !isGroupSpot(map.id, id, asRecord(loot.position))), items)
      .map((marker) => withKeySpotPhotos(marker, map.id, asRecord(loot.position)))
    const itemIds = strings(loot.items).filter((id) => !keyIds.includes(id))
    if (!itemIds.length) return keySpot
    // Jewelry / valuables (by the items' categories) first: the spot is drawn on the «Драгоценности» layer and its card
    // starts with them. tarkov.dev gives loose loot no spawn chance, so these spots never claim a certain spawn.
    // And dear things (LEDX, bitcoin, a graphics card…; owner, 01.12.2026): the point shows the dearest one's picture, the
    // rest are listed dearest first in its card.
    const dearest = (a: string, b: string) => itemWorth(items.get(b)) - itemWorth(items.get(a))
    const valuables = itemIds.filter((id) => items.get(id)?.valuable || isDearItem(items.get(id))).sort(dearest)
    const layerId = valuables.length ? 'loot.valuable' : lootLayer(itemIds, items)
    // The weapon layer holds only mounted weapons (adaptStationaryWeapons); loose guns and ammo are not shown.
    if (layerId === 'loot.weapon') return []
    const type: MarkerType = layerId === 'loot.medical' ? 'landmark' : 'cache'
    const shown = [...valuables, ...itemIds.filter((id) => !valuables.includes(id)).sort(dearest)]
    const top = valuables.length ? items.get(valuables[0]!) : undefined
    return [{
      ...base,
      type,
      layerId,
      title: top?.name ?? lootTitle(layerId),
      description: valuables.length ? VALUABLE_SPOT_TEXT : 'Точка свободного лута.',
      meta: shown.slice(0, 3).map((id) => items.get(id)?.shortName ?? id).join(', '),
      itemId: shown[0],
      lootIds: shown,
      source: loot.spt ? 'raidos' : 'json.tarkov.dev/maps',
    }, ...keySpot]
  })
  return [...containerMarkers, ...looseMarkers, ...adaptExtraKeySpots(map, rawMap, items), ...adaptSptKeySpots(map, rawMap, items)]
}

const SPT_VALUABLE_SPOTS = (sptValuableSpots as unknown as { maps: Record<string, Array<[number, number, number, string[]]>> }).maps
/** An SPT spot this close to a feed point is that point (the two lists of one place differ by centimetres). */
const VALUABLE_SAME_SPOT_METRES = 1.5
const VALUABLE_SAME_SPOT_HEIGHT = 2.5

const SPT_KEY_SPOTS = (sptKeySpots as unknown as { maps: Record<string, Array<[number, number, number, string[]]>> }).maps

/**
 * Loose key spots of live raids' statistics (SPT database, src/data/sptKeySpots.json) the feed lacks (owner, 10.11.2026: «на картах
 * не хватает очень много спавнов ключей»); one the feed lists later, within EXTRA_KEY_SAME_SPOT_METRES, is not drawn twice.
 */
function adaptSptKeySpots(map: GameMap, rawMap: JsonRecord, items: Map<string, Item>): MapMarker[] {
  const loose = asArray(rawMap.lootLoose)
  return (SPT_KEY_SPOTS[map.id] ?? []).flatMap(([x, y, z, keyIds], index): MapMarker[] => {
    const known = keyIds.filter((id) => items.has(id))
    if (!known.length) return []
    const listed = loose.some((loot) => strings(loot.items).some((id) => known.includes(id))
      && Math.hypot(number(asRecord(loot.position).x) - x, number(asRecord(loot.position).z) - z) <= EXTRA_KEY_SAME_SPOT_METRES)
    if (listed) return []
    const base = baseMarker(map, `spt-key-${index}`, { x, y, z }, undefined, y, y)
    if (!base) return []
    return keyMarker(base, known, items).map((marker) => withKeySpotPhotos({ ...marker, source: 'raidos' }, map.id, { x, z }))
  })
}

/** The photos players gave of a feed key spot (src/data/extraKeySpots.ts): on the point of the same key within reach. */
function withKeySpotPhotos(marker: MapMarker, mapId: string, position: JsonRecord): MapMarker {
  const keys = marker.keyIds ?? (marker.itemId ? [marker.itemId] : [])
  const photos = EXTRA_KEY_SPOTS.filter((spot) => spot.mapId === mapId && keys.includes(spot.itemId)
    && Math.hypot(number(position.x) - spot.position.x, number(position.z) - spot.position.z) <= EXTRA_KEY_SAME_SPOT_METRES)
    .flatMap((spot) => spot.photos.map((photo) => ({ ...photo })))
  return photos.length ? { ...marker, spotPhotos: photos } : marker
}

/** Keys players found where the feed has none (src/data/extraKeySpots.ts), with the photo of the place; not where the feed has them now. */
function adaptExtraKeySpots(map: GameMap, rawMap: JsonRecord, items: Map<string, Item>): MapMarker[] {
  return EXTRA_KEY_SPOTS.flatMap((spot, index): MapMarker[] => {
    if (spot.mapId !== map.id) return []
    const listed = asArray(rawMap.lootLoose).some((loot) => strings(loot.items).includes(spot.itemId)
      && Math.hypot(number(asRecord(loot.position).x) - spot.position.x, number(asRecord(loot.position).z) - spot.position.z) <= EXTRA_KEY_SAME_SPOT_METRES)
    // a spot of a «один из N» group (guaranteedSpawns.ts): its photo goes on that point (adaptGuaranteedSpawns)
    if (listed || isGroupSpot(map.id, spot.itemId, spot.position)) return []
    const base = baseMarker(map, `extra-key-${spot.itemId}-${index}`, spot.position, undefined, spot.position.y, spot.position.y)
    if (!base) return []
    return keyMarker(base, [spot.itemId], items).map((marker) => ({ ...marker, source: 'raidos', spotPhotos: spot.photos.map((photo) => ({ ...photo })) }))
  })
}

const isKeyItem = (item: Item | undefined) => item?.category === 'Ключ'
/** A key of a «один из N» group (guaranteedSpawns.ts) at one of its spots: drawn once, by the group's own point. */
const GROUP_SPOT_METRES = 3
function isGroupSpot(mapId: string, itemId: string, position: JsonRecord) {
  const x = number(position.x), z = number(position.z)
  return GUARANTEED_SPAWNS.some((spawn) => spawn.mapId === mapId && spawn.itemId === itemId && spawn.kind === 'one-of'
    && spawn.positions.some((spot) => Math.hypot(spot.x - x, spot.z - z) < GROUP_SPOT_METRES))
}
/** How many key names a key spot's card lists. */
const KEY_NAMES_SHOWN = 8

/** Card text of a loose key spot: what may lie there. */
export const keySpotText = (names: readonly string[]) => names.length === 1
  ? 'Может лежать здесь.'
  : `Может лежать один из: ${names.slice(0, KEY_NAMES_SHOWN).join(', ')}${names.length > KEY_NAMES_SHOWN ? ` и ещё ${names.length - KEY_NAMES_SHOWN}` : ''}.`

/**
 * A spot where keys or keycards lie loose, not in a container (report №108, owner 09.11.2026: «где прям ключи спавнятся… именно
 * где они просто лежат на карте… Ключ-карт, ключей… в одной вкладке»). One point per spot, its first key's picture and name.
 */
/** A key's worth for the point's picture: the flea price, else the handbook price (marked keys and keycards first). */
export const keyWorth = (item: Pick<Item, 'fleaPrice' | 'basePrice'> | undefined) => item?.fleaPrice ?? item?.basePrice ?? 0

function keyMarker(base: NonNullable<ReturnType<typeof baseMarker>>, spotKeys: readonly string[], items: Map<string, Item>): MapMarker[] {
  if (!spotKeys.length) return []
  // Owner, 09.11.2026: «на основной картинке самый дорогой ключ, который там бывает»: the dearest first.
  const keyIds = [...spotKeys].sort((a, b) => keyWorth(items.get(b)) - keyWorth(items.get(a)))
  const names = keyIds.map((id) => items.get(id)?.name ?? id)
  return [{
    ...base,
    id: base.id.replace('-loot-loose-', '-loot-key-'),
    type: 'cache',
    layerId: 'loot.key',
    title: keyIds.length === 1 ? names[0]! : `Ключи: ${keyIds.length}`,
    description: keySpotText(names),
    meta: keyIds.slice(0, 3).map((id) => items.get(id)?.shortName ?? id).join(', '),
    itemId: keyIds[0],
    ...(keyIds.length > 1 ? { keyCount: keyIds.length } : {}),
    keyIds: [...keyIds],
    source: 'json.tarkov.dev/maps',
  }]
}

/** A game-file container this close to one of tarkov.dev's is that one. */
const SAME_CONTAINER_METRES = 2
const GAME_CONTAINERS = (gameLootContainers as unknown as { points: Record<string, Array<[string, number, number, number]>> }).points

/**
 * Containers the game's own scene files hold and tarkov.dev had not (09.11.2026: the new camps of Interchange and
 * Lighthouse, Terminal, Icebreaker, the infected maps). The same container id as tarkov.dev's, so the kind and icon match;
 * a point tarkov.dev adds later is drawn once.
 */
function adaptGameContainers(map: GameMap, rawMap: JsonRecord): MapMarker[] {
  const listed = asArray(rawMap.lootContainers).map((container) => asRecord(container.position))
  return (GAME_CONTAINERS[map.id] ?? []).flatMap(([containerId, x, y, z], index): MapMarker[] => {
    if (listed.some((position) => Math.hypot(number(position.x) - x, number(position.y) - y, number(position.z) - z) < SAME_CONTAINER_METRES)) return []
    const base = baseMarker(map, `loot-container-game-${index}`, { x, y, z }, undefined, y, y)
    if (!base) return []
    return [{
      ...base,
      type: 'cache',
      layerId: 'loot.container',
      title: lootContainerTitle(containerId) ?? 'Контейнер с лутом',
      description: 'Контейнер или ящик с добычей.',
      meta: containerId,
      source: 'game-files',
    }]
  })
}

/** Card text of a «Спавн 100 %» point. */
export const guaranteedSpawnText = (kind: 'here' | 'one-of', count: number) =>
  kind === 'here' || count < 2 ? 'Лежит здесь в каждом рейде.' : `Одна из ${count} возможных точек спавна.`

/** Our frames of a guaranteed spawn's spot (owner, 23.11.2026: the machinery key's jacket): its own, else the offline game's. */
const spawnPhotos = (spawn: GuaranteedSpawn, mapId: string) => spawn.photos ?? SPAWN_PHOTOS[`${canonicalMapId(mapId)}/${spawn.itemId}`] ?? []

/** «Спавн 100 %»: ordinary items that spawn every raid (src/data/guaranteedSpawns.ts). */
function adaptGuaranteedSpawns(map: GameMap, items: Map<string, Item>): MapMarker[] {
  return GUARANTEED_SPAWNS.filter((spawn) => spawn.mapId === map.id).flatMap((spawn) => spawn.positions.flatMap((position, index): MapMarker[] => {
    const base = baseMarker(map, `guaranteed-${spawn.itemId}-${index}`, position, undefined, position.y, position.y)
    if (!base) return []
    const item = items.get(spawn.itemId)
    // Owner, 09.11.2026: only an item that always lies at its one spot is «Спавн 100 %»; a spot of a group («один из 12») is a
    // possible spawn on «Ключи», with the other keys.
    const certain = spawn.kind === 'here' || spawn.positions.length < 2
    return [withKeySpotPhotos({
      ...base,
      type: 'cache',
      layerId: certain ? 'loot.guaranteed' : 'loot.key',
      ...(certain ? {} : { possibleSpawn: true }),
      title: item?.name ?? spawn.name,
      description: spawn.text ?? guaranteedSpawnText(spawn.kind, spawn.positions.length),
      meta: item?.shortName,
      itemId: spawn.itemId,
      ...(spawnPhotos(spawn, map.id).length ? { spotPhotos: spawnPhotos(spawn, map.id).map((photo) => ({ ...photo })) } : {}),
      // The badge only where the item always lies; a spot of a group holds it in some raids.
      guaranteedSpawn: spawn.kind === 'here' || spawn.positions.length < 2,
      source: 'raid-statistics',
    }, map.id, position)]
  }))
}

/** A chance per raid as the card says it: «0,4 %», «< 0,1 %». */
export const chanceText = (chance: number) => chance < 0.001 ? '< 0,1 %' : `${(Math.round(chance * 1000) / 10).toLocaleString('ru-RU')} %`

/**
 * «Модули на лабе» (owner, 30.11.2026: «редкий модуль, который спавнится только на лаборатории… GPS, но все-таки модуль… иконка
 * каждого предмета»): «Передовой блок усилителя GPS сигнала» and «Передовой преобразователь тока» lie loose on Labs and nowhere
 * else (the offline game's database and tarkov.dev agree). One point per spot, the likelier module's picture; the card names
 * each with its chance per raid (scripts/lab-module-spawns.mjs).
 */
function adaptLabModules(map: GameMap, items: Map<string, Item>): MapMarker[] {
  if (canonicalMapId(map.id) !== 'the-lab') return []
  const spots = new Map<string, { x: number; y: number; z: number; modules: Array<{ itemId: string; chance: number }> }>()
  for (const spot of labModuleSpawns as Array<{ itemId: string; x: number; y: number; z: number; chance: number }>) {
    const key = `${spot.x}:${spot.y}:${spot.z}`
    const known = spots.get(key) ?? { x: spot.x, y: spot.y, z: spot.z, modules: [] }
    known.modules.push({ itemId: spot.itemId, chance: spot.chance })
    spots.set(key, known)
  }
  return [...spots.values()].flatMap((spot, index): MapMarker[] => {
    const position = { x: spot.x, y: spot.y, z: spot.z }
    const base = baseMarker(map, `lab-module-${index}`, position, undefined, spot.y, spot.y)
    if (!base) return []
    const modules = [...spot.modules].sort((a, b) => b.chance - a.chance)
    const name = (itemId: string) => items.get(itemId)?.name ?? itemId
    return [{
      ...base,
      type: 'cache',
      layerId: 'loot.module',
      title: name(modules[0].itemId),
      // the names only (owner, 30.11.2026: «убери все вот эти надписи… без этого описания с процентами»)
      description: modules.map((module) => name(module.itemId)).join(' · '),
      meta: items.get(modules[0].itemId)?.shortName,
      itemId: modules[0].itemId,
      moduleItems: modules,
      possibleSpawn: true,
      source: 'raid-statistics',
    }]
  })
}

/** TerraGroup Labs keycards by tarkov.dev item id (names are localized, ids are not). */
const KEYCARD_IDS: Record<string, KeycardColor> = {
  '5c1d0efb86f7744baf2e7b7b': 'red',
  '5c1d0dc586f7744baf2e7b79': 'green',
  '5c1d0c5f86f7744bb2683cf0': 'blue',
  '5c1e495a86f7743109743dfb': 'violet',
  '5c1d0d6d86f7744bb2683e1f': 'yellow',
  '5c1d0f4986f7744bb01837fa': 'black',
  '5efde6b4f5448336730dbd61': 'blue-marking',
  '6711039f9e648049e50b3307': 'residential',
  '5c94bbff86f7747ee735c08f': 'access',
}

const KEYCARD_NAME_PATTERNS: Array<[RegExp, KeycardColor]> = [
  [/blue marking|синей (полос|марк|метк)/i, 'blue-marking'],
  [/residential|жил(ого|ой|ые)/i, 'residential'],
  [/access keycard|пропуск|доступа/i, 'access'],
  [/\(red\)|красн/i, 'red'],
  [/\(green\)|зел[её]н/i, 'green'],
  [/\(violet\)|фиолет/i, 'violet'],
  [/\(yellow\)|ж[её]лт/i, 'yellow'],
  [/\(black\)|ч[её]рн/i, 'black'],
  [/\(blue\)|син/i, 'blue'],
]

export function keycardColor(keyId: string, keyName = ''): KeycardColor | undefined {
  if (KEYCARD_IDS[keyId]) return KEYCARD_IDS[keyId]
  if (!/keycard|ключ-?карт/i.test(keyName)) return undefined
  return KEYCARD_NAME_PATTERNS.find(([pattern]) => pattern.test(keyName))?.[1]
}

const KEYCARD_LABELS: Record<KeycardColor, string> = {
  red: 'Ключ-карта TerraGroup Labs (красная)',
  green: 'Ключ-карта TerraGroup Labs (зелёная)',
  blue: 'Ключ-карта TerraGroup Labs (синяя)',
  violet: 'Ключ-карта TerraGroup Labs (фиолетовая)',
  yellow: 'Ключ-карта TerraGroup Labs (жёлтая)',
  black: 'Ключ-карта TerraGroup Labs (чёрная)',
  'blue-marking': 'Ключ-карта с синей полосой',
  residential: 'Ключ-карта жилого блока TerraGroup Labs',
  access: 'Ключ-карта доступа в Лабораторию',
}

function adaptLocks(map: GameMap, rawMap: JsonRecord, items: Map<string, Item>): MapMarker[] {
  const live = asArray(rawMap.locks)
  const liveIds = new Set(live.map((lock) => text(lock.id)))
  // Locks the current feed lost, from an older tarkov.dev feed (src/data/keyDoorNames.ts KEY_DOOR_EXTRA_LOCKS).
  const kept: JsonRecord[] = KEY_DOOR_EXTRA_LOCKS
    .filter((lock) => lock.mapId === map.id && !liveIds.has(lock.id))
    .map((lock) => ({ id: lock.id, lockType: lock.lockType, key: lock.keyId, needsPower: false, position: lock.position, top: lock.top, bottom: lock.bottom, kept: true }))
  return [...live, ...kept].flatMap((lock, index) => {
    const base = baseMarker(map, `lock-${text(lock.id, String(index))}`, lock.position, undefined, asRecord(lock.position).y, asRecord(lock.position).y)
    if (!base) return []
    const keyId = text(lock.key) || text(asRecord(lock.key).id)
    const lockType = text(lock.lockType, 'door')
    // A lock ruled out for its key (src/data/keyDoorNames.ts KEY_DOOR_EXCLUSIONS) is not drawn either, as the key's door
    // list already leaves it out: report 156 (14.11.2026, «маркер авто за картой»), the Factory emergency exit key on
    // car trunks of Ground Zero (one beyond the map's edge), Lighthouse, Streets and Shoreline.
    const point = asRecord(lock.position)
    if (keyId && keyDoorExcluded(keyId, canonicalMapId(map.id), Number(point.x), Number(point.z), typeof point.y === 'number' ? point.y : undefined, lockKind(lockType))) return []
    const key = items.get(keyId)
    const keycard = keycardColor(keyId, key?.name ?? text(asRecord(lock.key).name))
    // tarkov.dev names the card in the catalog language; a Russian catalog without the name gets our label.
    const keyName = (key?.name ?? text(asRecord(lock.key).name)).trim()
    const shownName = keyName || (keycard ? KEYCARD_LABELS[keycard] : '')
    const needsPower = Boolean(lock.needsPower)
    const needs = keycard ? `Нужна ключ-карта «${shownName}».` : `Нужен ключ «${shownName}».`
    const lockLabel = lockType === 'container' ? 'Запертый контейнер' : 'Дверь'
    // A car (owner, 23.11.2026): «Багажник машины. Нужен ключ от автомобиля «Жигули»», with our frame of the car.
    const car = lockType === 'trunk'
    const carPhotos = car ? CAR_PHOTOS[text(lock.id)] : undefined
    return [{
      ...base,
      type: 'key' as const,
      layerId: 'key' as const,
      title: car ? CAR_LOCK_TITLE : shownName ? `${lockLabel} · открывает: ${shownName}` : lockType === 'door' ? 'Запертая дверь' : lockLabel,
      description: `${car && shownName && !keycard ? carNeedsText(carName(keyId, shownName)) : shownName ? needs : 'Требуется ключ.'}${needsPower ? ' Также необходимо питание.' : ''}`,
      ...(carPhotos?.length ? { spotPhotos: carPhotos.map((photo) => ({ ...photo })) } : {}),
      // Keycard doors show the card colour in the tooltip instead.
      meta: keycard ? undefined : 'Запертая дверь',
      itemId: keyId || undefined,
      lock: { keyId: keyId || undefined, keyName: shownName, keycard, needsPower: needsPower || undefined, kind: lockKind(lockType) },
      source: lock.kept ? 'json.tarkov.dev/maps 29.09.2026' : 'json.tarkov.dev/maps',
    }]
  })
}

/**
 * Quest points whose floor the map's heights get wrong, by objective id: the floor's number (report №101, 08.11.2026, «Слежка» on
 * Streets: «Метки указывают на первый. Это второй этаж» — the place stands at 5–7 m, Streets' floors start at 10 m for the whole
 * map, so it fell on the main level).
 */
export const QUEST_POINT_FLOORS: Readonly<Record<string, number>> = {
  // «Слежка»: «Обнаружить место слежки» and «Найти результаты наблюдений»
  '63a7d8665199ab1f7d4a7747': 2,
  '639136fa9444fb141f4e6eef': 2,
}

/** The map's floor of this number («2 этаж» / «2nd Floor»), if it has one. */
function floorNumbered(map: GameMap, number: number) {
  return map.floors?.find((name) => Number(/^(\d+)/.exec(name)?.[1]) === number)
}

function lockKind(lockType: string): MarkerLock['kind'] {
  return lockType === 'trunk' || lockType === 'container' ? lockType : 'door'
}

/**
 * Stationary weapons the game no longer has although the feed lists them. Lighthouse: patch 1.1.5.0 took every one off the
 * water treatment plant (official notes: «На территории очистных сооружений больше нет стационарного вооружения»); tarkov.dev
 * still lists the old 8 there on 25.11.2026 (6 «Утёс», 2 АГС-30). No source places new ones at the chalets: none are added.
 */
function removedStationaryWeapon(mapId: string, position: JsonRecord) {
  return mapId === 'lighthouse' && inLighthouseTreatmentPlant(number(position.x), number(position.z))
}

function adaptStationaryWeapons(map: GameMap, rawMap: JsonRecord, items: Map<string, Item>): MapMarker[] {
  return asArray(rawMap.stationaryWeapons).flatMap((weapon, index) => {
    if (removedStationaryWeapon(map.id, asRecord(weapon.position))) return []
    const base = baseMarker(map, `stationary-weapon-${index}`, weapon.position, undefined, asRecord(weapon.position).y, asRecord(weapon.position).y)
    if (!base) return []
    const itemId = text(weapon.stationaryWeapon)
    const item = items.get(itemId)
    return [{
      ...base,
      type: 'cache' as const,
      layerId: 'loot.weapon' as const,
      title: item?.name ?? 'Стационарное оружие',
      description: 'Стационарное вооружение на локации.',
      meta: item?.shortName,
      itemId: itemId || undefined,
      source: 'json.tarkov.dev/maps',
    }]
  })
}

/** Candidate points of one objective closer than this (and on one floor) are one room / building. */
export const POSSIBLE_SPOT_METRES = 20
/** Height difference that still counts as the same floor. */
const SAME_FLOOR_METRES = 3
/** The same zone or spawn point listed twice (e.g. once per map variant) is drawn once; distinct points are all kept. */
const DUPLICATE_POINT_METRES = 0.25
/**
 * Spawn points of one quest item within this distance of a kept spawn, on any floor, are drawn as that one point (owner,
 * 02.11.2026: «там где показывается возможное место квестового предмета, их бывает несколько рядом, показывай только одну
 * точку»). Quest points are shown on every floor (mapProjection.ts markerVisibleOnFloor), so spawns of one room or one
 * stairwell stood on top of each other. The kept point is a real spawn: the one with the most others near it.
 */
export const ITEM_SPOT_MERGE_METRES = 15

interface QuestPoint {
  kind: 'zone' | 'item'
  map: GameMap
  x: number
  y?: number
  z: number
  idSuffix: string
  zone?: JsonRecord
  position: JsonRecord
  /** A spawn the app added to the feed's (src/data/questItemSpots.ts, `added`): never the id of a merged point. */
  added?: boolean
}

/**
 * Places of an objective the feed does not mark, by objective id (game coordinates of a place the maps file has): report 123
 * (10.11.2026), «Умный в гору не пойдёт», «доп место секрет выход» — Customs' other secret exit, «Лодка Контрабандистов»,
 * opened by the same note «Ворон» as the bunker ZB-1012 the feed marks.
 */
export const QUEST_EXTRA_PLACES: Record<string, ReadonlyArray<{ map: string; id: string; position: { x: number; y: number; z: number } }>> = {
  '675c1cf4a757ddd00404f0a6': [{ map: 'customs', id: 'smugglers-boat', position: { x: -41.51, y: -12.63, z: 122.67 } }],
  // «Разведка боем» (owner's audit, 30.11.2026): «Узнать, что находится за бункерной дверью Санатория на локации Берег». The feed's
  // only zone is a stand-in at 0, 0, 0 of Labyrinth; the door is Shoreline's transit to Labyrinth (maps file, transit 43), where
  // our own photo of the door was shot.
  '67dbe0f532ff08bfa13237a8': [{ map: 'shoreline', id: 'resort-bunker-door', position: { x: -195.13, y: -9.83, z: -82.93 } }],
}

function adaptQuestZones(taskRoot: JsonRecord, context: MarkerContext): MapMarker[] {
  const markers: MapMarker[] = []
  const maps = new Map(context.maps.map((map) => [map.id, map]))

  for (const quest of context.quests) {
    const rawTask = asRecord(asRecord(taskRoot.tasks)[quest.id])
    const questMarkers: MapMarker[] = []
    const details = quest.objectiveDetails ?? []
    for (const [objectiveIndex, objective] of asArray(rawTask.objectives).entries()) {
      const objectiveId = text(objective.id)
      // the hand fixes below are by the game's id; the translated objective has its text as id (src/data/objectiveGameIds.ts)
      const detail = details[objectiveIndex]?.id === objectiveId ? details[objectiveIndex] : details.find((entry) => entry.id === objectiveId)
      const gameId = detail?.gameId ?? objectiveId
      const points: QuestPoint[] = []
      // One zone name at several places (owner's audit, 30.11.2026: «Наводчик», the sniper spot over the cinema, is
      // «quest_zone_keeper8_2» at two places 68 m apart): each place its own point. The first keeps the plain id, which the
      // owner's point edits know; the others get «-2», «-3».
      const zoneNames = new Map<string, number>()
      for (const zone of asArray(objective.zones)) {
        const map = resolveMap(text(zone.map) || strings(objective.maps)[0], context, maps)
        if (!map) continue
        const center = zonePlace(zone)
        // a stand-in zone at the map's 0, 0, 0 is no place («Разведка боем» on Labyrinth)
        if (!number(center.x) && !number(center.z) && !number(center.y)) continue
        const name = text(zone.id, objectiveId)
        const coords = pointCoords(center)
        // the same name a few metres away is the same place drawn once (as before)
        if (points.some((other) => other.zone && text(other.zone.id, objectiveId) === name && other.map.id === map.id && Math.hypot(other.x - coords.x, other.z - coords.z) < POSSIBLE_SPOT_METRES)) continue
        const seen = (zoneNames.get(name) ?? 0) + 1
        zoneNames.set(name, seen)
        points.push({ kind: 'zone', map, ...coords, idSuffix: seen > 1 ? `${name}-${seen}` : name, zone, position: center })
      }
      for (const place of byObjective(QUEST_EXTRA_PLACES, gameId, objectiveId) ?? []) {
        const map = maps.get(place.map)
        if (map) points.push({ kind: 'zone', map, ...pointCoords(place.position), idSuffix: place.id, position: place.position })
      }
      // Quest items (findQuestItem) carry exact spawn points instead of zones.
      asArray(objective.possibleLocations).forEach((location, locationIndex) => {
        const map = resolveMap(text(location.map) || strings(objective.maps)[0], context, maps)
        if (!map || isStalePlace(gameId, map.id)) return
        asArray(location.positions).forEach((position, index) => {
          const idSuffix = `${objectiveId}-${locationIndex ? `${locationIndex}-` : ''}${index}`
          points.push({ kind: 'item', map, ...pointCoords(position), idSuffix, position, ...(position.added === true ? { added: true } : {}) })
        })
      })
      const itemObjective = objectiveLayer(objective) === 'quest.item' || asArray(objective.possibleLocations).length > 0
      const itemId = text(objective.questItem) || text(asRecord(objective.questItem).id) || undefined
      const unique = uniquePoints(points)
      // A quest item with one listed spawn position in the whole data (all maps) is always there: «Спавн 100 %».
      const singleItemSpot = unique.filter((point) => point.kind === 'item').length === 1
      for (const mapPoints of groupBy(unique, (point) => point.map.id).values()) {
        const shown = mergeNearbyItemSpots(mapPoints)
        const possible = possibleSpots(shown.map((entry) => entry.point), itemObjective)
        shown.forEach(({ point, members }, index) => {
          // A merged point keeps the id of the feed's own spawn it covers, when the kept one is an added spawn: the owner's
          // point edits find markers by id.
          const idSuffix = point.added ? (members.find((member) => !member.added) ?? point).idSuffix : point.idSuffix
          const base = point.kind === 'zone'
            ? baseMarker(point.map, `quest-zone-${quest.id}-${point.idSuffix}`, point.position, point.zone?.outline, point.zone?.top, point.zone?.bottom)
            : baseMarker(point.map, `quest-item-${quest.id}-${idSuffix}`, point.position, undefined, undefined, undefined)
          if (!base) return
          const spot = possible.get(index)
          const isItem = point.kind === 'item'
          // The floors of the spawns this point stands for: on more than one, the point has no floor of its own.
          const floors = members.length > 1 ? [...new Set(members.map((member) => baseMarker(member.map, 'floor', member.position, undefined, undefined, undefined)?.floor ?? ''))].filter(Boolean) : []
          const floorNumber = byObjective(QUEST_POINT_FLOORS, gameId, objectiveId)
          const fixedFloor = floorNumber ? floorNumbered(point.map, floorNumber) : undefined
          questMarkers.push({
            ...base,
            ...(floors.length > 1 ? { floor: undefined } : {}),
            ...(fixedFloor ? { floor: fixedFloor } : {}),
            ...(members.length > 1 ? { nearbySpots: { count: members.length, ...(floors.length > 1 ? { floors } : {}) } } : {}),
            type: 'quest',
            layerId: isItem ? 'quest.item' : objectiveLayer(objective),
            title: quest.name,
            description: text(objective.description, isItem ? 'Квестовый предмет.' : 'Зона выполнения задания.'),
            // «Возможное место предмета · 1 из 4» is drawn by the tooltip from `possibleSpot`.
            meta: `${quest.trader} · ур. ${quest.level}${isItem && !spot ? ' · место предмета' : ''}`,
            questId: quest.id,
            objectiveId: objectiveId || undefined,
            possibleSpot: spot,
            ...(isItem && singleItemSpot ? { guaranteedSpawn: true } : {}),
            itemId: isItem ? itemId : undefined,
            source: 'json.tarkov.dev/tasks',
          })
        })
      }
    }
    markers.push(...unifyQuestLayers(questMarkers))
  }

  return markers
}

/**
 * Quests that need a transit: a transit objective is drawn at its transit (src/data/questTransits.ts). Same layer, icon and
 * click as the quest's other points.
 */
function adaptQuestTransits(root: JsonRecord, taskRoot: JsonRecord, context: MarkerContext): MapMarker[] {
  const maps = new Map(context.maps.map((map) => [map.id, map]))
  const resolve = (rawId: string) => resolveApiMapId(rawId, context)
  const transits = adaptMapTransits(root, resolve)
  if (!transits.length) return []
  const tasks = asRecord(taskRoot.tasks)
  return context.quests.flatMap((quest) => {
    const task = asRecord(tasks[quest.id])
    if (quest.anyMap || !text(task.id)) return []
    return questTransitPoints(task, transits, resolve).flatMap((point) => {
      const map = maps.get(point.transit.mapId)
      if (!map) return []
      const base = baseMarker(map, `quest-transit-${quest.id}-${point.transit.id}`, point.transit.position, point.transit.outline, point.transit.top, point.transit.bottom)
      if (!base) return []
      const texts = questTransitTexts(point, quest, context.maps)
      return [{
        ...base,
        type: 'quest' as const,
        layerId: 'quest.zone' as const,
        title: texts.title,
        description: texts.description,
        meta: texts.meta,
        questId: quest.id,
        objectiveId: point.objectiveId,
        source: 'quest-transit',
      } satisfies MapMarker]
    })
  })
}

function pointCoords(position: JsonRecord) {
  const y = Number(position.y)
  return { x: number(position.x), y: position.y == null || !Number.isFinite(y) ? undefined : y, z: number(position.z) }
}

function sameFloor(a: { y?: number }, b: { y?: number }, metres: number) {
  return a.y == null || b.y == null || Math.abs(a.y - b.y) <= metres
}

/**
 * Zones whose point the data puts away from their own outline: the outline is right, the point is drawn at its centre. Owner,
 * 06.12.2026, «Подозрительный подрядчик» on Ground Zero: «машина в одном месте, а точки две, первую точку перенеси ко второй» —
 * one of the car's two zones has its point 39 m off its outline. Not for every such zone: Woods' «bunker1» has the point right
 * and the outline off the map.
 */
const ZONE_POINT_FROM_OUTLINE: ReadonlySet<string> = new Set(['event_labyrinth_01_mech_place_01'])
const OUTLINE_SLACK_METRES = 10

function zonePlace(zone: JsonRecord): JsonRecord {
  const position = asRecord(zone.position)
  const outline = asArray(zone.outline).map(asRecord).filter((point) => Number.isFinite(number(point.x)) && Number.isFinite(number(point.z)))
  if (!ZONE_POINT_FROM_OUTLINE.has(text(zone.id)) || !outline.length) return position
  const xs = outline.map((point) => number(point.x))
  const zs = outline.map((point) => number(point.z))
  const x = number(position.x)
  const z = number(position.z)
  const off = Math.hypot(Math.max(Math.min(...xs) - x, 0, x - Math.max(...xs)), Math.max(Math.min(...zs) - z, 0, z - Math.max(...zs)))
  if (off <= OUTLINE_SLACK_METRES) return position
  return { ...position, x: (Math.min(...xs) + Math.max(...xs)) / 2, z: (Math.min(...zs) + Math.max(...zs)) / 2 }
}

/** Drops repeated points of one objective (tarkov.dev lists some zones twice, e.g. once per map variant). */
function uniquePoints(points: QuestPoint[]) {
  const kept: QuestPoint[] = []
  for (const point of points) {
    const twin = kept.find((other) => other.map.id === point.map.id && other.kind === point.kind
      && Math.hypot(other.x - point.x, other.z - point.z) < DUPLICATE_POINT_METRES && sameFloor(other, point, DUPLICATE_POINT_METRES))
    if (!twin) kept.push(point)
  }
  return kept
}

/**
 * The points of one objective on one map as drawn: zones as they are; item spawns within ITEM_SPOT_MERGE_METRES of a kept
 * spawn (any floor) become that one point, `members` being the spawns it stands for. A kept spawn is the one with the most
 * others near it (then the least spread, then the first listed), so a group never reaches further than the distance from
 * it, and the same data always keeps the same point (its marker id; the owner's point edits find markers by id).
 */
export function mergeNearbyItemSpots<T extends { kind: 'zone' | 'item'; x: number; z: number }>(points: T[]): Array<{ point: T; members: T[] }> {
  const items = points.filter((point) => point.kind === 'item')
  const left = new Set(items.map((_, index) => index))
  const near = (a: T, b: T) => Math.hypot(a.x - b.x, a.z - b.z) <= ITEM_SPOT_MERGE_METRES
  const groups = new Map<T, T[]>()
  while (left.size) {
    let kept = -1
    let keptCount = -1
    let keptSpread = Infinity
    for (const index of left) {
      const around = [...left].filter((other) => near(items[index], items[other]))
      const spread = around.reduce((sum, other) => sum + Math.hypot(items[index].x - items[other].x, items[index].z - items[other].z), 0)
      if (around.length > keptCount || (around.length === keptCount && spread < keptSpread)) {
        kept = index
        keptCount = around.length
        keptSpread = spread
      }
    }
    const members = [...left].filter((other) => near(items[kept], items[other]))
    for (const member of members) left.delete(member)
    groups.set(items[kept], members.sort((a, b) => a - b).map((member) => items[member]))
  }
  return points.flatMap((point) => point.kind === 'zone' ? [{ point, members: [point] }] : groups.has(point) ? [{ point, members: groups.get(point)! }] : [])
}

/**
 * Candidate points of one objective on one map. The item of a find objective lies at one of its listed
 * spawn points, so all of them are «possible places». Zones of other objectives count as alternatives
 * only when several of them sit in one room / building (closer than POSSIBLE_SPOT_METRES, same floor).
 */
export function possibleSpots(points: Array<{ x: number; y?: number; z: number }>, itemObjective: boolean): Map<number, PossibleSpot> {
  const result = new Map<number, PossibleSpot>()
  if (points.length < 2) return result
  const candidates = itemObjective
    ? points.map((_, index) => index)
    : points.map((_, index) => index).filter((index) => points.some((other, otherIndex) => otherIndex !== index
      && Math.hypot(other.x - points[index].x, other.z - points[index].z) <= POSSIBLE_SPOT_METRES
      && sameFloor(other, points[index], SAME_FLOOR_METRES)))
  if (candidates.length < 2) return result
  candidates.forEach((pointIndex, order) => result.set(pointIndex, { kind: itemObjective ? 'item' : 'zone', index: order + 1, count: candidates.length }))
  return result
}

/** The tooltip / card line of a spawn the data gives as certain (MapMarker.guaranteedSpawn). */
export const GUARANTEED_SPAWN_TEXT = 'Спавн 100 %'
/** A spot of a «Спавн 100 %» group (owner, 09.11.2026): one of them holds it, so no «100 %» there — «возможная точка спавна». */
export const POSSIBLE_SPAWN_LABEL = 'Возможная точка спавна'
export const isPossibleSpawnSpot = (marker: { layerId?: string; guaranteedSpawn?: boolean; possibleSpawn?: boolean }) => marker.possibleSpawn === true || (marker.layerId === 'loot.guaranteed' && !marker.guaranteedSpawn)
/** The «?» badge: a possible spawn still drawn on «Спавн 100 %» (on «Ключи» the key icon stays). */
export const usesPossibleSpawnBadge = (marker: { layerId?: string; guaranteedSpawn?: boolean }) => marker.layerId === 'loot.guaranteed' && !marker.guaranteedSpawn

/** «Возможное место предмета · 2 из 4»: the tooltip / card line for a candidate point (also for the map card). */
export function possibleSpotText(spot: PossibleSpot) {
  return `${spot.kind === 'item' ? 'Возможное место предмета' : 'Возможная точка задания'} · ${spot.index} из ${spot.count}`
}

/** «Мест рядом: 4»: the tooltip line of a point that stands for several spawns close together (MapMarker.nearbySpots). */
export function nearbySpotsText(count: number) {
  return `Мест рядом: ${count}`
}

/**
 * One quest keeps one icon on a map: a quest whose points there are all item spawns stays «Квестовый предмет»,
 * any other quest (e.g. «visit the room» + «find the drive» in that room) is drawn with the quest icon everywhere.
 */
function unifyQuestLayers(markers: MapMarker[]): MapMarker[] {
  const layerByMap = new Map<string, MarkerLayerId>()
  for (const [mapId, onMap] of groupBy(markers, (marker) => marker.mapId)) {
    layerByMap.set(mapId, onMap.every((marker) => marker.layerId === 'quest.item') ? 'quest.item' : 'quest.zone')
  }
  return markers.map((marker) => ({ ...marker, layerId: layerByMap.get(marker.mapId) ?? marker.layerId }))
}

function groupBy<T>(values: T[], key: (value: T) => string) {
  const groups = new Map<string, T[]>()
  for (const value of values) {
    const id = key(value)
    const group = groups.get(id)
    if (group) group.push(value)
    else groups.set(id, [value])
  }
  return groups
}

function resolveApiMapId(rawId: string, context: MarkerContext) {
  if (!rawId) return ''
  return canonicalMapId(context.mapNameByApiId.get(rawId) ?? context.mapNameByApiId.get(canonicalMapId(rawId)) ?? rawId)
}

function resolveMap(rawId: string, context: MarkerContext, maps: Map<string, GameMap>) {
  const resolved = resolveApiMapId(rawId, context)
  return maps.get(resolved) ?? maps.get(canonicalMapId(rawId))
}

function baseMarker(
  map: GameMap,
  id: string,
  position: unknown,
  outline: unknown,
  top: unknown,
  bottom: unknown,
): Pick<MapMarker, 'id' | 'mapId' | 'position' | 'outline' | 'heightRange' | 'height' | 'floor'> | undefined {
  const markerPos = markerPosition(asRecord(position), outline)
  if (!markerPos) return undefined
  const range = heightRange(top, bottom)
  const height = pointHeight(asRecord(position), range)
  return {
    id: `${map.id}-${id}`,
    mapId: map.id,
    position: markerPos,
    outline: outlineToLatLng(outline),
    heightRange: range,
    height,
    floor: markerFloor(map, range, markerPos, height),
  }
}

/** The feed says the exit needs a switch (set aside for the Lab's exits, src/data/powerSwitches.ts LAB_EXIT_LEVERS). */
const feedNeedsSwitch = (extract: JsonRecord) => strings(extract.switches).length > 0 || Boolean(text(extract.switch))

function extractDescription(faction: string, extract: JsonRecord, items: Map<string, Item>) {
  const parts = [faction === 'pmc' ? 'Выход ЧВК.' : faction === 'scav' ? 'Выход Диких.' : 'Совместный выход.']
  if (exitLeversOverridden(text(extract.id)) ? powerSwitchesOfExit(text(extract.id), []).length : feedNeedsSwitch(extract)) parts.push('Может требовать активации.')
  const transfer = asRecord(extract.transferItem)
  const itemId = text(transfer.item)
  if (itemId) {
    const item = items.get(itemId)
    const count = Math.max(1, number(transfer.count))
    parts.push(`Требуется: ${item?.name ?? itemId}${count > 1 ? ` ×${count}` : ''}.`)
  }
  if (text(extract.note)) parts.push(text(extract.note))
  return parts.join(' ')
}

function objectiveLayer(objective: JsonRecord): MarkerLayerId {
  const type = text(objective.type).toLowerCase()
  return type.includes('find') || type.includes('pickup') || strings(objective.items).length ? 'quest.item' : 'quest.zone'
}

function lootLayer(itemIds: string[], items: Map<string, Item>): MarkerLayerId {
  const itemTypes = itemIds.flatMap((id) => items.get(id)?.types ?? [])
  if (itemTypes.some((type) => type.includes('med'))) return 'loot.medical'
  if (itemTypes.some((type) => type === 'food' || type === 'drink')) return 'loot.provision'
  if (itemTypes.some((type) => ['gun', 'weapon', 'ammo', 'preset'].includes(type))) return 'loot.weapon'
  if (itemTypes.some((type) => type.includes('tool') || type.includes('electronics'))) return 'loot.technical'
  return 'loot.technical'
}

function lootTitle(layerId: MarkerLayerId) {
  if (layerId === 'loot.medical') return 'Медицинский лут'
  if (layerId === 'loot.provision') return 'Провизия'
  if (layerId === 'loot.weapon') return 'Станковое оружие'
  if (layerId === 'loot.valuable') return 'Ценный лут'
  return 'Технический лут'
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
