// The New Year tree for the app (src/newYear/fir.bin) from the owner's model (26.11.2026: «Добавь эту елку вместо нашей»):
// «CHRISTMAS TREE» by POZITIVIK6, https://sketchfab.com/3d-models/christmas-tree-b90ac48cc8b748eeaeaa689813d6d3aa, CC BY 4.0.
// The model itself is not in the repository; run: node scripts/newYearTree.mjs <christmas_tree.glb> [out.bin] [--preview <file>]
// What changes: the branches' bones are baked into still geometry (no skinning); part of the needles is left out (the rest a
// little wider), the wood simplified; every vertex coloured (the model has no textures; owner: «цвет потемнее, темно-зеленый и
// не такой яркий»): dark inside, fresher at the tips, a shade per branch; quantised, ordered for the GPU's vertex cache
// (meshoptimizer) and coded as FIR2 (src/newYear/firCodec.ts: gzip, nothing for the app to compile).
import { readFileSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'
import { FIR_PARTS, firFile, packFirBody } from '../src/newYear/firCodec.ts'

const [input, output = 'src/newYear/fir.bin', ...rest] = process.argv.slice(2)
if (!input) throw new Error('usage: node scripts/newYearTree.mjs <christmas_tree.glb> [out.bin] [--preview <file>]')
const previewAt = rest.indexOf('--preview')
const preview = previewAt >= 0 ? rest[previewAt + 1] : null
const KEEP_NEEDLES = Number(process.env.TREE_KEEP_NEEDLES ?? 0.56)
/** The needles kept are this much wider, so the crown stays as full. */
const WIDEN = 1 + (1 - KEEP_NEEDLES) * 0.7
const KEEP_WOOD = Number(process.env.TREE_KEEP_WOOD ?? 0.5)
const GRID_H = 48
const GRID_A = 32

function random(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const hash = (n) => { const r = random(n * 7919 + 13); r(); return r() }

const file = readFileSync(input)
if (file.readUInt32LE(0) !== 0x46546c67) throw new Error('not a GLB')
let at = 12
let gltf = null
let bin = null
while (at < file.length) {
  const length = file.readUInt32LE(at)
  const type = file.readUInt32LE(at + 4)
  const chunk = file.subarray(at + 8, at + 8 + length)
  if (type === 0x4e4f534a) gltf = JSON.parse(chunk.toString('utf8'))
  else if (type === 0x004e4942) bin = chunk
  at += 8 + length
}

const SIZES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }
const READ = { 5120: ['readInt8', 1], 5121: ['readUInt8', 1], 5122: ['readInt16LE', 2], 5123: ['readUInt16LE', 2], 5125: ['readUInt32LE', 4], 5126: ['readFloatLE', 4] }
function accessor(index) {
  const a = gltf.accessors[index]
  const view = gltf.bufferViews[a.bufferView]
  const size = SIZES[a.type]
  const [method, bytes] = READ[a.componentType]
  const stride = view.byteStride || size * bytes
  const base = (view.byteOffset || 0) + (a.byteOffset || 0)
  const out = new Float64Array(a.count * size)
  for (let i = 0; i < a.count; i += 1) for (let k = 0; k < size; k += 1) out[i * size + k] = bin[method](base + i * stride + k * bytes)
  return { data: out, size, count: a.count }
}

// 4×4 matrices, column-major as in glTF
const identity = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
function multiply(a, b) {
  const out = new Array(16).fill(0)
  for (let c = 0; c < 4; c += 1) for (let r = 0; r < 4; r += 1) for (let k = 0; k < 4; k += 1) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]
  return out
}
function compose(node) {
  if (node.matrix) return node.matrix.slice()
  const [x, y, z, w] = node.rotation ?? [0, 0, 0, 1]
  const [sx, sy, sz] = node.scale ?? [1, 1, 1]
  const [tx, ty, tz] = node.translation ?? [0, 0, 0]
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ]
}
const world = new Array(gltf.nodes.length)
function walk(index, parent) {
  world[index] = multiply(parent, compose(gltf.nodes[index]))
  for (const child of gltf.nodes[index].children ?? []) walk(child, world[index])
}
for (const root of gltf.scenes[gltf.scene ?? 0].nodes) walk(root, identity())
const apply = (m, x, y, z, w) => [m[0] * x + m[4] * y + m[8] * z + m[12] * w, m[1] * x + m[5] * y + m[9] * z + m[13] * w, m[2] * x + m[6] * y + m[10] * z + m[14] * w]
const origin = (node) => [world[node][12], world[node][13], world[node][14]]

// every mesh baked into world space: positions, normals, the bone (twig) each vertex mostly follows
const parts = []
gltf.nodes.forEach((node, index) => {
  if (node.mesh === undefined) return
  for (const primitive of gltf.meshes[node.mesh].primitives) {
    const position = accessor(primitive.attributes.POSITION)
    const normal = accessor(primitive.attributes.NORMAL)
    const indices = primitive.indices !== undefined ? Uint32Array.from(accessor(primitive.indices).data) : Uint32Array.from({ length: position.count }, (_, i) => i)
    const count = position.count
    const positions = new Float32Array(count * 3)
    const normals = new Float32Array(count * 3)
    const bone = new Int32Array(count).fill(-1)
    if (node.skin !== undefined) {
      const skin = gltf.skins[node.skin]
      const inverse = accessor(skin.inverseBindMatrices).data
      const joints = accessor(primitive.attributes.JOINTS_0).data
      const weights = accessor(primitive.attributes.WEIGHTS_0).data
      const matrices = skin.joints.map((joint, j) => multiply(world[joint], Array.from(inverse.subarray(j * 16, j * 16 + 16))))
      for (let i = 0; i < count; i += 1) {
        const p = [0, 0, 0], n = [0, 0, 0]
        let best = 0
        for (let k = 0; k < 4; k += 1) {
          const weight = weights[i * 4 + k]
          if (!weight) continue
          const m = matrices[joints[i * 4 + k]]
          const q = apply(m, position.data[i * 3], position.data[i * 3 + 1], position.data[i * 3 + 2], 1)
          const r = apply(m, normal.data[i * 3], normal.data[i * 3 + 1], normal.data[i * 3 + 2], 0)
          for (let c = 0; c < 3; c += 1) { p[c] += q[c] * weight; n[c] += r[c] * weight }
          if (weight > best) { best = weight; bone[i] = skin.joints[joints[i * 4 + k]] }
        }
        const length = Math.hypot(n[0], n[1], n[2]) || 1
        positions.set(p, i * 3)
        normals.set([n[0] / length, n[1] / length, n[2] / length], i * 3)
      }
    } else {
      const m = world[index]
      for (let i = 0; i < count; i += 1) {
        positions.set(apply(m, position.data[i * 3], position.data[i * 3 + 1], position.data[i * 3 + 2], 1), i * 3)
        const r = apply(m, normal.data[i * 3], normal.data[i * 3 + 1], normal.data[i * 3 + 2], 0)
        const length = Math.hypot(r[0], r[1], r[2]) || 1
        normals.set([r[0] / length, r[1] / length, r[2] / length], i * 3)
      }
    }
    parts.push({ name: node.name, positions, normals, bone, indices, skinned: node.skin !== undefined })
  }
})
const needleParts = parts.filter((part) => part.skinned)
const wood = parts.find((part) => !part.skinned)

// the bounds, and the canopy's outer radius by height and side (from the needles): what hangs on the tree hangs there
const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
for (const part of parts) for (let i = 0; i < part.positions.length; i += 3) for (let c = 0; c < 3; c += 1) { min[c] = Math.min(min[c], part.positions[i + c]); max[c] = Math.max(max[c], part.positions[i + c]) }
const cells = Array.from({ length: GRID_H * GRID_A }, () => [])
const cellOf = (x, y, z) => {
  const h = Math.min(GRID_H - 1, Math.max(0, Math.floor(((y - min[1]) / (max[1] - min[1])) * GRID_H)))
  const a = Math.min(GRID_A - 1, Math.max(0, Math.floor(((Math.atan2(z, x) + Math.PI) / (Math.PI * 2)) * GRID_A)))
  return h * GRID_A + a
}
for (const part of needleParts) for (let i = 0; i < part.positions.length; i += 3) {
  const x = part.positions[i], y = part.positions[i + 1], z = part.positions[i + 2]
  cells[cellOf(x, y, z)].push(Math.hypot(x, z))
}
const radii = new Float32Array(GRID_H * GRID_A)
cells.forEach((values, n) => {
  if (!values.length) return
  values.sort((a, b) => a - b)
  radii[n] = values[Math.floor(values.length * 0.9)]
})
// empty cells (the very top, the trunk below the branches) take their side neighbours'
for (let h = 0; h < GRID_H; h += 1) for (let a = 0; a < GRID_A; a += 1) {
  if (radii[h * GRID_A + a]) continue
  let sum = 0, n = 0
  for (const d of [-1, 1, -2, 2]) { const v = radii[h * GRID_A + ((a + d + GRID_A) % GRID_A)]; if (v) { sum += v; n += 1 } }
  radii[h * GRID_A + a] = n ? sum / n : 0
}
// a little smoothing round the tree, so one long twig does not make a bump
const smooth = new Float32Array(radii.length)
for (let h = 0; h < GRID_H; h += 1) for (let a = 0; a < GRID_A; a += 1) {
  const at2 = (dh, da) => radii[Math.min(GRID_H - 1, Math.max(0, h + dh)) * GRID_A + ((a + da + GRID_A) % GRID_A)]
  smooth[h * GRID_A + a] = (at2(0, 0) * 4 + at2(0, -1) * 2 + at2(0, 1) * 2 + at2(-1, 0) + at2(1, 0)) / 10
}
const outerRadius = (x, y, z) => smooth[cellOf(x, y, z)] || 1

// colours: sRGB as seen, stored linear
const linear = (c) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)
const DEEP = [9, 21, 14] // inside the crown, in its own shade
const OUTER = [22, 44, 27] // the outside of the branches
const TIP = [36, 62, 37] // the youngest needles at the very tips
const SPRUCE = [16, 38, 34] // a blue-green branch here and there
const OLD = [44, 46, 26] // a few old, olive needles

const next = random(2611)
const needleOut = { positions: [], normals: [], colors: [], indices: [] }
for (const part of needleParts) {
  const quads = part.indices.length / 6
  for (let q = 0; q < quads; q += 1) {
    const corners = [...new Set(Array.from(part.indices.subarray(q * 6, q * 6 + 6)))]
    if (corners.length !== 4) throw new Error(`needle ${q} of ${part.name} is not a quad`)
    if (next() > KEEP_NEEDLES) continue
    const point = (i) => [part.positions[i * 3], part.positions[i * 3 + 1], part.positions[i * 3 + 2]]
    // the two ends of the needle: the two pairs of corners closest together
    const [a, b, c, d] = corners
    const pairings = [[[a, b], [c, d]], [[a, c], [b, d]], [[a, d], [b, c]]]
    const spread = ([[p, q2], [r, s]]) => Math.hypot(...point(p).map((v, k) => v - point(q2)[k])) + Math.hypot(...point(r).map((v, k) => v - point(s)[k]))
    const ends = pairings.reduce((best, pairing) => (spread(pairing) < spread(best) ? pairing : best))
    const centre = (pair) => point(pair[0]).map((v, k) => (v + point(pair[1])[k]) / 2)
    // the end nearer its twig (the bone it follows) is the base
    const boneNode = part.bone[corners[0]]
    const head = boneNode >= 0 ? origin(boneNode) : [0, 0, 0]
    const child = boneNode >= 0 ? gltf.nodes[boneNode].children?.[0] : undefined
    const tail = child !== undefined ? origin(child) : head
    const toSegment = (p) => {
      const seg = tail.map((v, k) => v - head[k])
      const len2 = seg[0] ** 2 + seg[1] ** 2 + seg[2] ** 2 || 1
      const t = Math.max(0, Math.min(1, ((p[0] - head[0]) * seg[0] + (p[1] - head[1]) * seg[1] + (p[2] - head[2]) * seg[2]) / len2))
      return Math.hypot(p[0] - head[0] - seg[0] * t, p[1] - head[1] - seg[1] * t, p[2] - head[2] - seg[2] * t)
    }
    const [first, second] = toSegment(centre(ends[0])) <= toSegment(centre(ends[1])) ? ends : [ends[1], ends[0]]
    // the needle's shade: how far out in the crown, its branch's own tone, its own
    const mid = centre(first).map((v, k) => (v + centre(second)[k]) / 2)
    const out = Math.min(1, Math.max(0, Math.hypot(mid[0], mid[2]) / outerRadius(mid[0], mid[1], mid[2])))
    const branchTone = hash(boneNode + 7)
    let base = mix(DEEP, OUTER, Math.pow(out, 1.6))
    if (branchTone < 0.22) base = mix(base, SPRUCE, 0.55)
    const own = 0.88 + next() * 0.24
    base = base.map((v) => v * own * (0.92 + branchTone * 0.16))
    let tip = mix(base, TIP, 0.25 + 0.5 * Math.pow(out, 2))
    if (next() < 0.04) { base = mix(base, OLD, 0.6); tip = mix(tip, OLD, 0.7) }
    const start = needleOut.positions.length / 3
    for (const [pair, color] of [[first, base], [second, tip]]) {
      const c2 = centre(pair)
      for (const corner of pair) {
        // the needles left are a little wider, so the crown stays as full
        const p = point(corner).map((v, k) => c2[k] + (v - c2[k]) * WIDEN)
        needleOut.positions.push(...p)
        needleOut.normals.push(part.normals[corner * 3], part.normals[corner * 3 + 1], part.normals[corner * 3 + 2])
        needleOut.colors.push(...color.map(linear))
      }
    }
    // the original two triangles, renumbered: base pair 0, 1, tip pair 2, 3
    const local = new Map([[first[0], 0], [first[1], 1], [second[0], 2], [second[1], 3]])
    for (let k = 0; k < 6; k += 1) needleOut.indices.push(start + local.get(part.indices[q * 6 + k]))
  }
}

await MeshoptSimplifier.ready
await MeshoptEncoder.ready
// the wood: simplified, bark dark, the thin twigs a little warmer
const [woodIndices] = MeshoptSimplifier.simplify(wood.indices, wood.positions, 3, Math.floor((wood.indices.length * KEEP_WOOD) / 3) * 3, 0.004, [])
const woodOut = { positions: Array.from(wood.positions), normals: Array.from(wood.normals), colors: [], indices: Array.from(woodIndices) }
for (let i = 0; i < wood.positions.length; i += 3) {
  const x = wood.positions[i], y = wood.positions[i + 1], z = wood.positions[i + 2]
  const out = Math.min(1, Math.hypot(x, z) / outerRadius(x, y, z))
  const bark = mix([34, 25, 19], [58, 40, 27], out).map((v) => v * (0.9 + hash(Math.floor(y * 40) * 31 + Math.floor(Math.atan2(z, x) * 9)) * 0.2))
  woodOut.colors.push(...bark.map(linear))
}

// the quantisation box: every vertex written (the widened needles reach a little past the model's own bounds)
const qMin = [Infinity, Infinity, Infinity], qMax = [-Infinity, -Infinity, -Infinity]
for (const mesh of [needleOut, woodOut]) for (let i = 0; i < mesh.positions.length; i += 3) for (let c = 0; c < 3; c += 1) { qMin[c] = Math.min(qMin[c], mesh.positions[i + c]); qMax[c] = Math.max(qMax[c], mesh.positions[i + c]) }
const centre = qMin.map((v, k) => (v + qMax[k]) / 2)
const half = qMin.map((v, k) => (qMax[k] - v) / 2)
const quantise = (value, k) => Math.max(-32767, Math.min(32767, Math.round(((value - centre[k]) / half[k]) * 32767)))

function pack(mesh) {
  const indices = Uint32Array.from(mesh.indices)
  const vertexCount = mesh.positions.length / 3
  const [remap, unique] = MeshoptEncoder.reorderMesh(indices, true, true)
  const positions = new Int16Array(unique * 3)
  const normals = new Int8Array(unique * 3)
  const colors = new Uint8Array(unique * 3)
  for (let old = 0; old < vertexCount; old += 1) {
    const n = remap[old]
    if (n === 0xffffffff) continue
    for (let k = 0; k < 3; k += 1) {
      positions[n * 3 + k] = quantise(mesh.positions[old * 3 + k], k)
      normals[n * 3 + k] = Math.round(mesh.normals[old * 3 + k] * 127)
      colors[n * 3 + k] = Math.round(Math.min(1, mesh.colors[old * 3 + k]) * 255)
    }
  }
  return { vertices: unique, indices: indices.length, raw: { positions, normals, colors, indices } }
}
const packed = { needles: pack(needleOut), wood: pack(woodOut) }

const meta = {
  source: 'CHRISTMAS TREE by POZITIVIK6 (sketchfab.com/n.narejniy), CC BY 4.0, baked and recoloured',
  min: qMin, max: qMax,
  grid: { heights: GRID_H, angles: GRID_A, bottom: min[1], top: max[1], radii: Array.from(smooth, (v) => Math.round(v * 1000) / 1000) },
  parts: Object.fromEntries(FIR_PARTS.map((name) => [name, { vertices: packed[name].vertices, indices: packed[name].indices }])),
}
const fileBytes = firFile(meta, gzipSync(packFirBody(FIR_PARTS.map((name) => packed[name].raw)), { level: 9 }))
writeFileSync(output, fileBytes)
console.log('needles', packed.needles.vertices, 'vertices', packed.needles.indices / 3, 'triangles; wood', packed.wood.vertices, 'vertices', packed.wood.indices / 3, 'triangles')
console.log('written', output, fileBytes.length, 'bytes')

if (preview) {
  // for a look without the app: [vertices][triangles] float32 positions, float32 normals, uint8 sRGB colours, uint32 indices
  const all = [packed.wood, packed.needles]
  const vertices = all.reduce((sum, part) => sum + part.vertices, 0)
  const triangles = all.reduce((sum, part) => sum + part.indices / 3, 0)
  const positions = new Float32Array(vertices * 3), normals = new Float32Array(vertices * 3), colors = new Uint8Array(vertices * 3), indices = new Uint32Array(triangles * 3)
  const srgb = (v) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055))
  let v = 0, t = 0
  for (const part of all) {
    for (let i = 0; i < part.vertices; i += 1) for (let k = 0; k < 3; k += 1) {
      positions[(v + i) * 3 + k] = (part.raw.positions[i * 3 + k] / 32767) * half[k] + centre[k]
      normals[(v + i) * 3 + k] = part.raw.normals[i * 3 + k] / 127
      colors[(v + i) * 3 + k] = srgb(part.raw.colors[i * 3 + k] / 255)
    }
    for (let i = 0; i < part.indices; i += 1) indices[t * 3 + i] = part.raw.indices[i] + v
    v += part.vertices
    t += part.indices / 3
  }
  const header = Buffer.alloc(8)
  header.writeUInt32LE(vertices, 0)
  header.writeUInt32LE(triangles, 4)
  writeFileSync(preview, Buffer.concat([header, Buffer.from(positions.buffer), Buffer.from(normals.buffer), Buffer.from(colors.buffer), Buffer.alloc((4 - (colors.length % 4)) % 4), Buffer.from(indices.buffer)]))
}
