// «Модули на лабе» (owner, 30.11.2026: «найти редкий модуль, который спавнится только на лаборатории… GPS, но все-таки модуль…
// добавь их на карту… иконка каждого предмета»). The rare modules that lie loose on Labs and nowhere else, with every spot
// the offline game's database knows and its chance per raid.
//
//   node scripts/lab-module-spawns.mjs <SPT_Data/database> [out = src/data/labModuleSpawns.json]
//
// Checked 30.11.2026 against tarkov.dev's loose loot (json.tarkov.dev/regular/maps, lootLoose): both items lie only on
// the-lab / the-lab-dark there too, at 33 of these spots.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [, , database, out = 'src/data/labModuleSpawns.json'] = process.argv
if (!database) {
  console.error('usage: node scripts/lab-module-spawns.mjs <SPT_Data/database> [out]')
  process.exit(1)
}

/** The modules: «Передовой блок усилителя GPS сигнала», «Передовой преобразователь тока». */
const MODULES = ['6389c7f115805221fb410466', '6389c85357baa773a825b356']

/** Labs' frame (src/data/mapGeometry.ts 'the-lab' bounds): one spot of the database lies 80 m outside the building. */
const insideLabs = ({ x, z }) => x <= -80 && x >= -287 && z >= -477 && z <= -193

const loot = JSON.parse(readFileSync(join(database, 'locations', 'laboratory', 'looseLoot.json'), 'utf8'))
const round = (value, step = 100) => Math.round(value * step) / step
const spots = new Map()
for (const point of [...(loot.spawnpointsForced ?? []), ...(loot.spawnpoints ?? [])]) {
  const template = point.template ?? {}
  const items = template.Items ?? []
  const distribution = point.itemDistribution ?? []
  const total = distribution.reduce((sum, entry) => sum + (entry.relativeProbability ?? 0), 0)
  for (const itemId of MODULES) {
    const pieces = items.filter((item) => item._tpl === itemId).map((item) => item.composedKey ?? item._id)
    if (!pieces.length) continue
    const weight = distribution.filter((entry) => pieces.includes(entry.composedKey?.key)).reduce((sum, entry) => sum + (entry.relativeProbability ?? 0), 0)
    const chance = (point.probability ?? 0) * (total ? weight / total : 1 / items.length)
    const position = { x: round(template.Position.x), y: round(template.Position.y), z: round(template.Position.z) }
    if (!insideLabs(position)) continue
    const key = `${itemId}:${position.x}:${position.y}:${position.z}`
    const known = spots.get(key)
    if (!known || known.chance < chance) spots.set(key, { itemId, ...position, chance: Number(chance.toPrecision(3)) })
  }
}
const list = [...spots.values()].sort((a, b) => a.itemId.localeCompare(b.itemId) || a.x - b.x || a.z - b.z)
writeFileSync(out, `${JSON.stringify(list, null, 1)}\n`)
const byItem = Object.fromEntries(MODULES.map((id) => [id, list.filter((spot) => spot.itemId === id).length]))
console.log(out, list.length, byItem)
