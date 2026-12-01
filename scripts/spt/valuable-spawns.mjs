// «Драгоценности» on the maps (owner, 01.12.2026: «проверь еще места спавна в таркове или спт на драгоценные предметы… ледыкс
// биткоин… у каждого предмета своя иконка»). The loose spots of the offline game's database where a dear item lies at least
// MIN_CHANCE of raids, and which dear items those are (dearest first). The map adds them to tarkov.dev's loose loot points:
// an item a feed point within reach lacks joins that point's list, a spot the feed has not got becomes a point of its own.
//
//   node scripts/spt/valuable-spawns.mjs <SPT_Data/database> <tarkov.dev regular items.json> [out = src/data/sptValuableSpots.json]
//
// Dear: jewelry / valuables worth JEWELRY_PRICE or more, anything else (not a key, weapon, armour, part or ammo) worth DEAR_PRICE
// or more — by the best of its flea price and what the traders pay, on the day the list is made.
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const [, , database, itemsFile, out = 'src/data/sptValuableSpots.json'] = process.argv
if (!database || !itemsFile) {
  console.error('usage: node scripts/spt/valuable-spawns.mjs <SPT_Data/database> <tarkov.dev items.json> [out]')
  process.exit(1)
}

const MIN_CHANCE = 0.003
const DEAR_PRICE = 150_000
const JEWELRY_PRICE = 50_000
const LOC = { bigmap: 'customs', factory4_day: 'factory', interchange: 'interchange', laboratory: 'the-lab', labyrinth: 'the-labyrinth', lighthouse: 'lighthouse', rezervbase: 'reserve', sandbox: 'ground-zero', shoreline: 'shoreline', tarkovstreets: 'streets-of-tarkov', woods: 'woods' }
const EVENT = /christmas|halloween|event_|_event/i
const KEY_CATEGORY = '543be5e94bdc2df1348b4568'
const JEWELRY = new Set(['57864a3d24597754843f8721', '5b47574386f77428ca22b2f1'])
const GEAR = new Set(['gun', 'preset', 'armor', 'armorPlate', 'rig', 'helmet', 'backpack', 'mods', 'ammo', 'ammoBox', 'headphones', 'glasses', 'wearable'])

const json = (path) => JSON.parse(readFileSync(path, 'utf8'))
const rawItems = json(itemsFile).data.items
const items = Array.isArray(rawItems) ? Object.fromEntries(rawItems.map((item) => [item.id, item])) : rawItems
const worth = (item) => Math.max(item.lastLowPrice ?? 0, item.avg24hPrice ?? 0, ...(item.sellToTrader ?? item.sellFor ?? []).map((offer) => offer.priceRUB ?? 0), 0)
const categories = (item) => new Set([...(item.categories ?? []), ...(item.handbookCategories ?? [])].map((category) => category?.id ?? category))
function dear(id) {
  const item = items[id]
  if (!item) return false
  const kinds = categories(item)
  if (kinds.has(KEY_CATEGORY) || (item.types ?? []).some((type) => GEAR.has(type))) return false
  const price = worth(item)
  return price >= DEAR_PRICE || ([...kinds].some((kind) => JEWELRY.has(kind)) && price >= JEWELRY_PRICE)
}

const round = (value) => Math.round(value * 100) / 100
const maps = {}
for (const [location, mapId] of Object.entries(LOC)) {
  const file = join(database, 'locations', location, 'looseLoot.json')
  if (!existsSync(file)) continue
  const loot = json(file)
  const spots = new Map()
  for (const point of [...(loot.spawnpointsForced ?? []), ...(loot.spawnpoints ?? [])]) {
    const template = point.template ?? {}
    if (EVENT.test(template.Id ?? '')) continue
    const tplOf = new Map((template.Items ?? []).map((item) => [item.composedKey ?? item._id, item._tpl]))
    const distribution = point.itemDistribution ?? []
    const total = distribution.reduce((sum, entry) => sum + (entry.relativeProbability ?? 0), 0)
    if (!total) continue
    const chances = new Map()
    for (const entry of distribution) {
      const id = tplOf.get(entry.composedKey?.key)
      if (id && dear(id)) chances.set(id, (chances.get(id) ?? 0) + (point.probability ?? 0) * (entry.relativeProbability ?? 0) / total)
    }
    const kept = [...chances].filter(([, chance]) => chance >= MIN_CHANCE)
    if (!kept.length) continue
    const position = template.Position
    const key = `${round(position.x)}:${round(position.y)}:${round(position.z)}`
    const known = spots.get(key) ?? { x: round(position.x), y: round(position.y), z: round(position.z), ids: new Map() }
    for (const [id, chance] of kept) known.ids.set(id, Math.max(known.ids.get(id) ?? 0, chance))
    spots.set(key, known)
  }
  const list = [...spots.values()]
    .map((spot) => [spot.x, spot.y, spot.z, [...spot.ids].sort((a, b) => worth(items[b[0]]) - worth(items[a[0]])).map(([id]) => id)])
    .sort((a, b) => a[0] - b[0] || a[2] - b[2] || a[1] - b[1])
  if (list.length) maps[mapId] = list
}
const source = `SPT database looseLoot.json (statistics of live raids) + tarkov.dev prices, ${new Date().toISOString().slice(0, 10)}: loose spots where a dear item (jewelry ≥ ${JEWELRY_PRICE}, else ≥ ${DEAR_PRICE} ₽) lies in at least ${MIN_CHANCE * 100}% of raids; items dearest first`
writeFileSync(out, `${JSON.stringify({ source, maps })}\n`)
console.log(out, Object.fromEntries(Object.entries(maps).map(([id, list]) => [id, list.length])))
