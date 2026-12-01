// The garland wound partly round «RAID OS» on the start intro (owner, 01.12.2026: «надпись рейдос на интро обмотана нашей гирляндой…
// не полностью а частично… супер реалистичное качество, гиперреализм»): a 3D render (scripts/textures/intro-garland3d.html, served
// with three.module.js, three.core.js and RoomEnvironment.js beside it, like intro-hat.html) packed for scripts/startup-intro.mjs.
//   node scripts/textures/intro-garland.mjs <render dir: front-unlit.png back-unlit.png front-lit.png back-lit.png layout.json> [out]
// (and bulb-<n>.png: each bulb alone, lit) writes back.webp (the wire and the bulbs unlit, behind the letters), front.webp (in front, with their shadows on the letters),
// lit/<n>.webp (each bulb lit, with a soft glow round it) and garland.json (the box and the bulbs) — `K` pixels per name unit.
import sharp from 'sharp'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const [, , dir, out = 'build/brand/intro-garland'] = process.argv
if (!dir) {
  console.error('usage: node scripts/textures/intro-garland.mjs <render dir> [out]')
  process.exit(1)
}
const K = 2.5
const layout = JSON.parse(await readFile(join(dir, 'layout.json'), 'utf8'))
const scale = K / layout.k
const [width, height] = layout.size.map((size) => Math.round(size * scale))
const shrink = (file) => sharp(join(dir, file)).resize(width, height, { kernel: 'lanczos3' })

await rm(out, { recursive: true, force: true })
await mkdir(join(out, 'lit'), { recursive: true })
for (const side of ['back', 'front']) await shrink(`${side}-unlit.png`).webp({ quality: 90, alphaQuality: 100, effort: 6 }).toFile(join(out, `${side}.webp`))
const bulbs = []
for (const [n, bulb] of layout.bulbs.entries()) {
  // the box in pixels of the shrunk pictures
  const left = Math.max(0, Math.floor((bulb.x0 + layout.pad.left) * K)), top = Math.max(0, Math.floor((bulb.y0 + layout.pad.top) * K))
  const right = Math.min(width, Math.ceil((bulb.x1 + layout.pad.left) * K)), bottom = Math.min(height, Math.ceil((bulb.y1 + layout.pad.top) * K))
  // the bulb alone, lit (bulb-<n>.png): its shadow and the wire stay in the unlit pictures, the same whether it is lit or not
  const crop = await shrink(`bulb-${n}.png`).extract({ left, top, width: right - left, height: bottom - top }).png().toBuffer()
  // only a faint coloured light round the glass (owner, 02.12.2026: «более насыщенными… без яркого света»)
  const glow = await sharp(crop).blur(2.2 * K / 2.5).modulate({ brightness: 0.8, saturation: 1.5 }).ensureAlpha(0.5).png().toBuffer()
  await sharp(glow).composite([{ input: crop }]).webp({ quality: 90, alphaQuality: 100, effort: 6 }).toFile(join(out, 'lit', `${n}.webp`))
  bulbs.push({ front: bulb.front, along: bulb.along, x0: +(left / K - layout.pad.left).toFixed(2), y0: +(top / K - layout.pad.top).toFixed(2), x1: +(right / K - layout.pad.left).toFixed(2), y1: +(bottom / K - layout.pad.top).toFixed(2) })
}
await writeFile(join(out, 'garland.json'), `${JSON.stringify({ pad: layout.pad, name: layout.name, k: K, path: layout.path, bulbs }, null, 1)}\n`)
console.log(out, `${bulbs.length} bulbs`)
