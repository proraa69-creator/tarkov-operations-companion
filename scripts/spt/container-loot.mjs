// What may lie in each kind of loot container on each map (owner, 02.12.2026: «схрон штурмана, контейнеры, ящик с добычей… показывай
// предметы, которые там могут спавниться, и покажи требования для открытия»): the offline game's static loot (live raids' statistics),
// per map and container model, the TOP items by the chance to find at least one in a container, dearest-looking ones not favoured.
//
//   node scripts/spt/container-loot.mjs <SPT_Data/database> [out = src/data/containerLoot.json]
//
// chance ≈ 1 − (1 − p)^n: p the item's share of the container's draws, n the container's mean number of items.
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const [, , database, out = 'src/data/containerLoot.json'] = process.argv
if (!database) {
  console.error('usage: node scripts/spt/container-loot.mjs <SPT_Data/database> [out]')
  process.exit(1)
}
const LOC = { bigmap: 'customs', factory4_day: 'factory', interchange: 'interchange', laboratory: 'the-lab', labyrinth: 'the-labyrinth', lighthouse: 'lighthouse', rezervbase: 'reserve', sandbox: 'ground-zero', shoreline: 'shoreline', tarkovstreets: 'streets-of-tarkov', woods: 'woods' }
/** How many items a container lists at most, and the least chance kept (in tenths of a percent). */
const TOP = 16
const MIN_PERMILLE = 5

const maps = {}
for (const [location, mapId] of Object.entries(LOC)) {
  const file = join(database, 'locations', location, 'staticLoot.json')
  if (!existsSync(file)) continue
  const loot = JSON.parse(readFileSync(file, 'utf8'))
  const containers = {}
  for (const [containerId, table] of Object.entries(loot)) {
    const counts = table.itemcountDistribution ?? []
    const countTotal = counts.reduce((sum, entry) => sum + (entry.relativeProbability ?? 0), 0)
    const meanCount = countTotal ? counts.reduce((sum, entry) => sum + entry.count * (entry.relativeProbability ?? 0), 0) / countTotal : 0
    const items = table.itemDistribution ?? []
    const total = items.reduce((sum, entry) => sum + (entry.relativeProbability ?? 0), 0)
    if (!total || !meanCount) continue
    const list = items
      .map((entry) => [entry.tpl, Math.round((1 - (1 - (entry.relativeProbability ?? 0) / total) ** meanCount) * 1000)])
      .filter(([, permille]) => permille >= MIN_PERMILLE)
      .sort((a, b) => b[1] - a[1])
      .slice(0, TOP)
    if (list.length) containers[containerId] = list
  }
  maps[mapId] = containers
}
const source = `SPT database staticLoot.json (statistics of live raids), ${new Date().toISOString().slice(0, 10)}: per map and container model, the ${TOP} items most likely to be found in one (chance in tenths of a percent)`
writeFileSync(out, `${JSON.stringify({ source, maps })}\n`)
console.log(out, Object.fromEntries(Object.entries(maps).map(([id, list]) => [id, Object.keys(list).length])))
