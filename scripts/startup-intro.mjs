// Writes src/startup/intro.html, the markup of the start intro, from the brand artwork in build/brand.
// Usage: node scripts/startup-intro.mjs (only when the logo changes; the result is committed).
//
// The markup stands in index.html, so the intro is on screen before the app's code has even been read. Everything in it
// moves by opacity and transform on elements of their own, which the graphics process animates by itself while the
// app's code keeps the page's main thread busy. That is why the stitch is 25 small pictures and not one animated path.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import sharp from 'sharp'

const STITCH_PATH = 'M68.64 22H187.36C226.58 22 234 29.42 234 68.64V187.36C234 226.58 226.58 234 187.36 234H68.64C29.42 234 22 226.58 22 187.36V68.64C22 29.42 29.42 22 68.64 22Z'
const LEG_CLIP = [[115.904, 132.0824], [198.4, 132.0824], [198.4, 206.04], [130.016, 206.04]]
const TILE = 256
const NAME_WIDTH = 623.75
/** Of each stitch step, the part drawn (the logo's dash 6, gap 4.5). */
const DASH_SHARE = 0.57
const DASH_STEP = 10.5
/** Dashes that appear together: at 8 ms a dash a screen shows two or three in one frame anyway. */
const DASHES_PER_PICTURE = 3
/** The stitch starts at the top centre of the patch and takes this long to go round it. */
const STITCH_START = 59.36
const STITCH_MS = 640
/** Half the thick bright stroke, and a little more. */
const STROKE_ROOM = 2.2

const percent = (value, whole) => +(value / whole * 100).toFixed(3)

function stitchLengthTable() {
  const [, x0, y0] = STITCH_PATH.match(/^M([\d.]+) ([\d.]+)/)
  const points = [[+x0, +y0]]
  const last = () => points[points.length - 1]
  for (const [, command, args] of STITCH_PATH.matchAll(/([HVC])([^HVCZ]+)/g)) {
    const n = args.trim().split(/\s+/).map(Number)
    if (command === 'H') points.push([n[0], last()[1]])
    if (command === 'V') points.push([last()[0], n[0]])
    if (command === 'C') {
      const [px, py] = last()
      for (let i = 1; i <= 200; i++) {
        const t = i / 200
        const u = 1 - t
        points.push([
          u * u * u * px + 3 * u * u * t * n[0] + 3 * u * t * t * n[2] + t * t * t * n[4],
          u * u * u * py + 3 * u * u * t * n[1] + 3 * u * t * t * n[3] + t * t * t * n[5],
        ])
      }
    }
  }
  points.push(points[0])
  const lengths = [0]
  for (let i = 1; i < points.length; i++) lengths.push(lengths[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]))
  return { points, lengths, total: lengths[lengths.length - 1] }
}

function pointAt({ points, lengths, total }, at) {
  const length = ((at % total) + total) % total
  let low = 0
  let high = lengths.length - 1
  while (high - low > 1) {
    const middle = (low + high) >> 1
    if (lengths[middle] <= length) low = middle
    else high = middle
  }
  const share = (length - lengths[low]) / ((lengths[high] - lengths[low]) || 1)
  return [points[low][0] + (points[high][0] - points[low][0]) * share, points[low][1] + (points[high][1] - points[low][1]) * share]
}

function stitchPictures() {
  const table = stitchLengthTable()
  const count = Math.round(table.total / DASH_STEP)
  const step = table.total / count
  const pictures = []
  for (let first = 0; first < count; first += DASHES_PER_PICTURE) {
    const dashes = []
    for (let i = first; i < Math.min(first + DASHES_PER_PICTURE, count); i++) {
      const at = STITCH_START + i * step
      dashes.push([pointAt(table, at), pointAt(table, at + step * DASH_SHARE)])
    }
    const all = dashes.flat()
    const left = Math.min(...all.map((p) => p[0])) - STROKE_ROOM
    const top = Math.min(...all.map((p) => p[1])) - STROKE_ROOM
    const width = Math.max(...all.map((p) => p[0])) + STROKE_ROOM - left
    const height = Math.max(...all.map((p) => p[1])) + STROKE_ROOM - top
    const path = dashes.map(([a, b]) => `M${a[0].toFixed(2)} ${a[1].toFixed(2)}L${b[0].toFixed(2)} ${b[1].toFixed(2)}`).join('')
    const place = `left:${percent(left, TILE)}%;top:${percent(top, TILE)}%;width:${percent(width, TILE)}%;height:${percent(height, TILE)}%;--k:${Math.round(first / count * STITCH_MS)}`
    const picture = (name) => `<svg class="${name}" style="${place}" viewBox="${left.toFixed(2)} ${top.toFixed(2)} ${width.toFixed(2)} ${height.toFixed(2)}"><path d="${path}"/></svg>`
    // Twice: the thin one stays, the thick bright one over it fades. Each has only one animation: two of them on one element would
    // be run by the page's own thread, and stop when the page is busy.
    pictures.push(picture('si-d'), picture('si-d si-hot'))
  }
  return pictures.join('')
}

/**
 * The thread that turns while the app loads: the whole stitch as a mask, in the stroke each size of the logo needs, and behind it one
 * bright arc that turns (src/startup/intro.css).
 */
function turningThread() {
  const table = stitchLengthTable()
  const count = Math.round(table.total / DASH_STEP)
  const step = table.total / count
  let path = ''
  for (let i = 0; i < count; i++) {
    const at = STITCH_START + i * step
    const [a, b] = [pointAt(table, at), pointAt(table, at + step * DASH_SHARE)]
    path += `M${a[0].toFixed(2)} ${a[1].toFixed(2)}L${b[0].toFixed(2)} ${b[1].toFixed(2)}`
  }
  const mask = (width) => "url('data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${TILE} ${TILE}"><path d="${path}" fill="none" stroke="#000" stroke-width="${width}"/></svg>`).replace(/'/g, '%27') + "')"
  return `<div class="si-spin" style="--si-m3:${mask(3.4)};--si-m5:${mask(5)};--si-m7:${mask(7)}"><i></i></div>`
}

const box = (text, what) => {
  if (!text) throw new Error(`${what} not found in build/brand`)
  return text
}

function letters(nameSvg) {
  const found = []
  for (const [, d, fill] of nameSvg.matchAll(/<path d="([^"]+)" fill="([^"]+)"/g)) {
    for (const sub of d.match(/M[^M]*/g)) {
      const n = sub.match(/-?\d*\.?\d+/g).map(Number)
      const xs = n.filter((_, i) => i % 2 === 0)
      const x0 = Math.min(...xs)
      const x1 = Math.max(...xs)
      const previous = found[found.length - 1]
      // A closed part inside the last letter (the hole of the D, the A, the O) belongs to it.
      if (previous && x0 >= previous.x0 && x1 <= previous.x1 && previous.fill === fill) { previous.d += sub; continue }
      found.push({ x0, x1, d: sub, fill })
    }
  }
  if (found.length !== 6) throw new Error(`expected the 6 letters of RAID OS, got ${found.length}`)
  return found.map((letter, i) => {
    const x = +(letter.x0 - 1).toFixed(2)
    const width = +(letter.x1 - letter.x0 + 2).toFixed(2)
    const os = letter.fill === '#a9b973'
    return `<span class="si-l${os ? ' si-os' : ''}" style="--i:${i};left:${percent(x + 2, NAME_WIDTH)}%;width:${percent(width, NAME_WIDTH)}%"><svg viewBox="${x} -2 ${width} 125.5" preserveAspectRatio="none"><path d="${letter.d.trim()}"/></svg></span>`
  }).join('')
}

const icon = await readFile('build/brand/icon.svg', 'utf8')
const nameSvg = await readFile('build/brand/name.svg', 'utf8')
const R = box(icon.match(/<g clip-path="url\(#nl168\)"><path d="([^"]+)"/)?.[1], 'the R')
const stitchAt = icon.indexOf('<path d="M68.64 22H')
if (stitchAt < 0) throw new Error('the stitch not found in build/brand/icon.svg')
// The patch without its stitch and without the R: those two are drawn by the intro.
const surface = `${icon.slice(0, stitchAt)}</svg>`
const tile = await sharp(Buffer.from(surface), { density: 288 }).resize(640, 640).webp({ quality: 72, alphaQuality: 90 }).toBuffer()

// The topographic map under the logo (scripts/textures/intro_topo.py; owner, 01.12.2026: «фон сделай топокарта… более детальный»).
const topo = await readFile('build/brand/intro-topo.webp')
// New Year (owner, 01.12.2026: «с шапкой новогодней, и чтобы рядом еще висели новогодние игрушки»; then «вместо елочных игрушек…
// чтобы там висели гранаты. РГО, РГН, F1»; «должны висеть и чуть-чуть болтаться рандомно… одна в одну, другая в другую… дай им
// чуть-чуть инерции… привяжи их за кольцо… две точки изгибов»): the hat on the patch, and three of the game's grenades (their own
// pictures, build/brand/intro-grenades) hanging over the name. Each hangs on a thread, the thread holds a steel ring, the grenade
// hangs from that ring by its pin's ring: the thread swings from its top, the ring on the thread (and turns), the grenade on the ring.
// The swinging is worked out here, once, as a damped chain moved by a soft wind of its own for each grenade, and written as keyframes:
// the screen's compositor plays them while the app's code loads, nothing runs on the page for it. Drawn always, shown only in the
// season (public/startup-intro.js data-startup-ny), so the markup stays one file.
const HAT = '<svg class="si-hat" viewBox="0 0 170 112"><defs><radialGradient id="si-hat-red" cx="38%" cy="34%" r="78%"><stop offset="0" stop-color="#e8423c"/><stop offset=".55" stop-color="#b61d1f"/><stop offset="1" stop-color="#6e0d10"/></radialGradient><linearGradient id="si-hat-fur" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".6" stop-color="#ecebe6"/><stop offset="1" stop-color="#bdbab2"/></linearGradient><radialGradient id="si-hat-pom" cx="38%" cy="32%" r="70%"><stop offset="0" stop-color="#ffffff"/><stop offset=".7" stop-color="#e6e4de"/><stop offset="1" stop-color="#a9a69e"/></radialGradient><filter id="si-hat-fluff" x="-10%" y="-20%" width="120%" height="140%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="3"/><feDisplacementMap in="SourceGraphic" scale="4.5"/></filter><filter id="si-hat-soft"><feGaussianBlur stdDeviation="1.4"/></filter></defs><path d="M18 86C22 52 44 20 80 12C112 6 140 20 152 48C157 59 158 68 155 78C150 70 143 62 133 56C121 50 111 56 105 66C100 74 98 82 97 90Z" fill="url(#si-hat-red)"/><path d="M58 28C70 46 78 66 80 88" stroke="#5c0a0d" stroke-opacity=".45" stroke-width="5" fill="none" filter="url(#si-hat-soft)"/><path d="M118 20C130 30 138 44 140 58" stroke="#5c0a0d" stroke-opacity=".4" stroke-width="4" fill="none" filter="url(#si-hat-soft)"/><path d="M108 60C118 52 132 56 146 70" stroke="#4a0709" stroke-opacity=".5" stroke-width="3" fill="none" filter="url(#si-hat-soft)"/><path d="M36 44C50 30 66 22 84 18" stroke="#ff8a7a" stroke-opacity=".35" stroke-width="4" fill="none" filter="url(#si-hat-soft)"/><g filter="url(#si-hat-fluff)"><path d="M8 80C30 70 70 68 104 76C112 78 118 82 120 88C121 96 114 102 104 101C72 96 40 96 16 101C6 103 0 97 1 90C2 85 4 82 8 80Z" fill="url(#si-hat-fur)"/><circle cx="154" cy="86" r="13" fill="url(#si-hat-pom)"/></g><path d="M10 96C38 91 74 91 108 96" stroke="#9e9b93" stroke-opacity=".5" stroke-width="2" fill="none" filter="url(#si-hat-soft)"/></svg>'
/** Each grenade: its picture, the top of its pin's ring in it (px of the 256 px high picture), where its thread hangs, how long it is. */
const GRENADES = [
  { file: 'f1', ringX: 71, ringY: 20, x: 30, thread: 18, seed: 11 },
  { file: 'rgn', ringX: 58.2, ringY: 4.9, x: 118, thread: 40, seed: 29 },
  { file: 'rgo', ringX: 64.3, ringY: 4.3, x: 200, thread: 6, seed: 47 },
]
/** In the units of the box over the name (240 wide; on the PC 1 unit is 1 px): the grenade's height and the steel ring's. */
const GRENADE_H = 72
const LINK_H = 13.5
/** One loop of the swinging, s; the frames written per second. */
const SWING_S = 16
const FRAMES_PER_S = 5

function random(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * The thread (from its top), the ring (on the thread's end) and the grenade (on the ring) as three damped pendulums, each pulled
 * towards the one it hangs on, moved by a wind of a few slow gusts that repeats every SWING_S: after a few loops the chain swings
 * the same way in every loop, so the last one loops without a seam. Angles in degrees, each relative to its parent.
 */
function swing(seed) {
  const next = random(seed)
  const gusts = Array.from({ length: 4 }, () => ({ n: 2 + Math.floor(next() * 9), a: 0.4 + next() * 0.8, p: next() * Math.PI * 2 }))
  const wind = (t) => gusts.reduce((sum, g) => sum + g.a * Math.sin((2 * Math.PI * g.n * t) / SWING_S + g.p), 0)
  const spring = (hz) => (2 * Math.PI * hz) ** 2
  const [k0, k1, k2] = [spring(0.55 + next() * 0.15), spring(1.5 + next() * 0.3), spring(0.95 + next() * 0.2)]
  const damp = (k) => 2 * 0.07 * Math.sqrt(k)
  let [a0, v0, a1, v1, a2, v2] = [0, 0, 0, 0, 0, 0]
  const dt = 1 / 600
  const frames = []
  const loops = 6
  for (let step = 0, t = 0; t < SWING_S * loops; step++, t = step * dt) {
    const w = wind(t)
    const f0 = -k0 * a0 - damp(k0) * v0 + 3 * w
    const f1 = -k1 * (a1 - a0) - damp(k1) * (v1 - v0) + 1.2 * w
    const f2 = -k2 * (a2 - a1) - damp(k2) * (v2 - v1) + 0.8 * w
    v0 += f0 * dt; v1 += f1 * dt; v2 += f2 * dt
    a0 += v0 * dt; a1 += v1 * dt; a2 += v2 * dt
    if (t >= SWING_S * (loops - 1) && step % Math.round(1 / (dt * FRAMES_PER_S)) === 0) frames.push([a0, a1 - a0, a2 - a1])
  }
  // the swing within a few degrees: the thread barely, the ring and the grenade more
  const most = [0, 1, 2].map((i) => Math.max(...frames.map((frame) => Math.abs(frame[i]))) || 1)
  // a little only (owner, 01.12.2026: «инерцию меньше, они прям чуть-чуть должны качаться»)
  const reach = [1.5, 4, 3.5]
  return frames.map((frame) => frame.map((value, i) => +((value / most[i]) * reach[i]).toFixed(2)))
}

const keyframes = (name, values, as) => `@keyframes ${name}{${values.map((value, i) => `${+((i / (values.length - 1)) * 100).toFixed(2)}%{transform:${as(value)}}`).join('')}}`
const grenadeParts = await Promise.all(GRENADES.map(async (grenade, i) => {
  const picture = await readFile(`build/brand/intro-grenades/${grenade.file}.webp`)
  const { width, height } = await sharp(picture).metadata()
  const scale = GRENADE_H / height
  const frames = swing(grenade.seed)
  frames.push(frames[0])
  // the ring turns about the thread: its width as the cosine of the turn
  const turn = frames.map((_, f) => +Math.max(0.28, Math.abs(Math.cos((2 * Math.PI * 2 * f) / (frames.length - 1) + grenade.seed))).toFixed(3))
  const style = [
    keyframes(`si-g0-${i}`, frames.map((frame) => frame[0]), (deg) => `rotate(${deg}deg)`),
    keyframes(`si-g1-${i}`, frames.map((frame) => frame[1]), (deg) => `rotate(${deg}deg)`),
    keyframes(`si-g2-${i}`, frames.map((frame) => frame[2]), (deg) => `rotate(${deg}deg)`),
    keyframes(`si-lt-${i}`, turn, (x) => `scaleX(${x})`),
  ].join('')
  const run = (name) => `animation:${name} ${SWING_S}s linear infinite`
  const markup = `<div class="si-g" style="left:${grenade.x}em"><div class="si-g0 si-swing" style="${run(`si-g0-${i}`)}"><i class="si-thread" style="height:${grenade.thread}em"></i>`
    + `<div class="si-g1 si-swing" style="top:${grenade.thread}em;${run(`si-g1-${i}`)}"><svg class="si-link si-swing" style="${run(`si-lt-${i}`)}" viewBox="-6 -1 12 16"><defs><linearGradient id="si-steel-${i}" x1="0" x2="1"><stop offset="0" stop-color="#8b9196"/><stop offset=".45" stop-color="#eef2f4"/><stop offset="1" stop-color="#5d6367"/></linearGradient></defs><ellipse cx="0" cy="6.8" rx="4.4" ry="6.8" fill="none" stroke="url(#si-steel-${i})" stroke-width="1.5"/></svg>`
    + `<div class="si-g2 si-swing" style="top:${LINK_H}em;${run(`si-g2-${i}`)}"><img class="si-grenade" src="data:image/webp;base64,${picture.toString('base64')}" alt="" draggable="false" decoding="sync" style="left:-${+(grenade.ringX * scale).toFixed(2)}em;top:-${+(grenade.ringY * scale).toFixed(2)}em;width:${+(width * scale).toFixed(2)}em;height:${GRENADE_H}em"></div></div></div></div>`
  return { style, markup }
}))
const GRENADES_HTML = `<div class="si-grenades"><style>${grenadeParts.map((part) => part.style).join('')}</style>${grenadeParts.map((part) => part.markup).join('')}</div>`
/**
 * A point dropping onto the map and going, again and again, somewhere else each time (owner, 01.12.2026: «на этих картах рандомно
 * где-то хоп появилась точка на карте… маркер геометки… потом в другом месте»): three pins, public/startup-intro.js moves each to a
 * new place as it starts again.
 */
const PINS_HTML = `<div class="si-pins">${[0, 1, 2].map((i) => `<i class="si-pin si-swing" style="animation-delay:${(i * 0.9 + 0.6).toFixed(1)}s"></i>`).join('')}</div>`

const clipPoints = LEG_CLIP.map((p) => p.join(',')).join(' ')
const clipPath = `M${LEG_CLIP.map((p) => p.join(' ')).join('L')}Z`
const markup = `<!-- Written by scripts/startup-intro.mjs from build/brand. Inlined into index.html by vite.config.ts. -->
<div id="startup-intro" aria-hidden="true"><div class="si-bg" style="background-image:url(data:image/webp;base64,${topo.toString('base64')})"></div>${PINS_HTML}<div class="si-lockup"><div class="si-mk"><img class="si-tile" src="data:image/webp;base64,${tile.toString('base64')}" alt="" draggable="false" decoding="sync">${stitchPictures()}${turningThread()}<div class="si-shock"></div><svg class="si-fill si-body" viewBox="0 0 ${TILE} ${TILE}"><clipPath id="si-c-body"><path clip-rule="evenodd" d="M-999 -999H2999V2999H-999Z ${clipPath}"/></clipPath><g clip-path="url(#si-c-body)"><path fill="#ecede8" d="${R}"/></g></svg><div class="si-rclip"><svg class="si-fill si-leg" viewBox="0 0 ${TILE} ${TILE}"><clipPath id="si-c-leg"><polygon points="${clipPoints}"/></clipPath><g clip-path="url(#si-c-leg)"><path fill="#a9b973" d="${R}"/></g></svg></div>${HAT}</div><div class="si-nm">${letters(nameSvg)}${GRENADES_HTML}</div></div></div>
`

await mkdir('src/startup', { recursive: true })
await writeFile('src/startup/intro.html', markup)
console.log(`src/startup/intro.html: ${markup.length} characters, the patch ${tile.length} bytes`)
