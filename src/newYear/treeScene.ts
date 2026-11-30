import {
  ACESFilmicToneMapping, AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, CylinderGeometry,
  DirectionalLight, DoubleSide, ExtrudeGeometry, Group, HemisphereLight, InstancedMesh, InterleavedBuffer, InterleavedBufferAttribute,
  LatheGeometry, Line, LineBasicMaterial, Material, Matrix4, Mesh, MeshStandardMaterial, Object3D, PerspectiveCamera, PlaneGeometry,
  PMREMGenerator, PointLight, Raycaster, Scene, Shape, SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace, Texture,
  TubeGeometry, Vector2, Vector3, WebGLRenderer,
} from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { NewYearGift } from '../shared/newYearGifts'
import type { Fir, FirPart } from './firModel'
import { BULB_COLORS, bulbLevel, type GarlandState } from './lights'
import bitcoinUrl from './items/bitcoin.webp'
import f1Url from './items/f1.webp'
import ledxUrl from './items/ledx.webp'
import m67Url from './items/m67.webp'
import ornamentRedUrl from './items/ornament-red.webp'
import ornamentVioletUrl from './items/ornament-violet.webp'
import ornamentWhiteUrl from './items/ornament-white.webp'
import rationUrl from './items/ration.webp'
import rgd5Url from './items/rgd5.webp'
import rgnUrl from './items/rgn.webp'
import rgoUrl from './items/rgo.webp'
import rolerUrl from './items/roler.webp'
import tushonkaUrl from './items/tushonka.webp'
import vog25Url from './items/vog25.webp'
import zaryaUrl from './items/zarya.webp'

/**
 * The fir tree between the bosses (owner, 26.11.2026: «Добавь эту елку вместо нашей… висящие биткоины, гранаты, тушенки,
 * лидикс… Будет только одна елка… только тарковская… Все это висит на веревочках, кроме сухпайка… под елку положи бутылку
 * самогона… только предметы… одной клеткой… короб… убери»): the owner's fir (firModel.ts, dark green, «потемнее… не такой
 * яркий») on a wooden cross stand half buried in cotton snow; it stands still (27.11.2026: «Елка не должна крутиться»); a red
 * star; the garland wound up it in the header's rhythm; the machine-gun belt across the front; one-cell Tarkov things on
 * strings — one LEDX in the middle, not large, and one bitcoin, large and sharp, apart from it, the two gifts on the tree (owner,
 * 30.11.2026: «должен один четкий биткоин быть… моделька биткоина, прям четкая, чтобы ее было хорошо видно. И один лидекс четкий,
 * не сильно огромный»), tushonka, grenades, larger («Должны быть гранаты побольше»), a Roler, Tarkov's own glass ornaments.
 * Under it: the ration with the game's picture (a gift, eaten with a crunch). Nothing else to take: the moonshine comes on 15
 * December and the gift under the tree on 30 December with later updates, the small things of the game are gone («самогон и
 * подарок пока убираем, оставляем только лидекс, биткоин на елке и сухпай под елкой»; their pictures stay in items/, not in the
 * app). A gift answers a click; a taken one goes.
 *
 * Nothing here touches the page: the scene is drawn in its own thread (treeWorker.ts, on an OffscreenCanvas; owner,
 * 26.11.2026: «как будто снег тормозит, фризы… Сделай, чтобы все было плавно»), on the page only where a thread cannot draw.
 */
export type TreeGift = NewYearGift

/** Where the trunk's foot stands: in the cotton over the cross stand. */
const STAND_TOP = 0.04
const TREE_HEIGHT = 2.45
const FRONT = Math.PI / 2 // the side the camera looks at (+z)
/** What the camera keeps in view: the floor to the star, the tree's width. */
const VIEW = { bottom: -0.04, top: 2.76, width: 1.78 }
const FOV = 26

function random(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

/** A canvas to paint a texture on: off the page in a thread, an element on the page. */
function makeCanvas(width: number, height: number): HTMLCanvasElement | OffscreenCanvas {
  if (typeof OffscreenCanvas === 'function') return new OffscreenCanvas(width, height)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

function canvasTexture(width: number, height: number, paint: (context: Context2D) => void) {
  const canvas = makeCanvas(width, height)
  const context = canvas.getContext('2d') as Context2D | null
  if (context) paint(context)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

function glowTexture() {
  return canvasTexture(64, 64, (context) => {
    const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32)
    gradient.addColorStop(0, 'rgba(255,255,255,1)')
    gradient.addColorStop(0.25, 'rgba(255,255,255,0.55)')
    gradient.addColorStop(1, 'rgba(255,255,255,0)')
    context.fillStyle = gradient
    context.fillRect(0, 0, 64, 64)
  })
}

/** The floor's soft shadow under the stand and what lies by it. */
function shadowTexture() {
  return canvasTexture(128, 64, (context) => {
    const gradient = context.createRadialGradient(64, 32, 0, 64, 32, 64)
    gradient.addColorStop(0, 'rgba(0,0,0,0.75)')
    gradient.addColorStop(0.55, 'rgba(0,0,0,0.35)')
    gradient.addColorStop(1, 'rgba(0,0,0,0)')
    context.fillStyle = gradient
    context.fillRect(0, 0, 128, 64)
  })
}

/** Dark wood with its grain, for the cross stand's planks. */
function woodTexture() {
  const next = random(5)
  return canvasTexture(256, 64, (context) => {
    context.fillStyle = '#4a3523'
    context.fillRect(0, 0, 256, 64)
    for (let line = 0; line < 18; line += 1) {
      context.strokeStyle = `rgba(24, 14, 6, ${0.18 + next() * 0.25})`
      context.lineWidth = 1 + next() * 1.6
      context.beginPath()
      const y = next() * 64
      context.moveTo(0, y)
      context.bezierCurveTo(90, y + (next() - 0.5) * 8, 170, y + (next() - 0.5) * 8, 256, y + (next() - 0.5) * 6)
      context.stroke()
    }
  })
}

function starShape() {
  const shape = new Shape()
  for (let point = 0; point < 10; point += 1) {
    const radius = point % 2 ? 0.046 : 0.115
    const angle = Math.PI / 2 + (point * Math.PI) / 5
    const x = Math.cos(angle) * radius, y = Math.sin(angle) * radius
    if (point === 0) shape.moveTo(x, y)
    else shape.lineTo(x, y)
  }
  shape.closePath()
  return shape
}

/** The fir's needles or wood as a mesh (its own vertex colours; quantised normals and colours as they came). */
function firMesh(part: FirPart, material: MeshStandardMaterial) {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(part.positions, 3))
  geometry.setAttribute('normal', new InterleavedBufferAttribute(new InterleavedBuffer(part.normals, 4), 3, 0, true))
  geometry.setAttribute('color', new InterleavedBufferAttribute(new InterleavedBuffer(part.colors, 4), 3, 0, true))
  geometry.setIndex(new BufferAttribute(part.indices, 1))
  geometry.computeBoundingSphere()
  return new Mesh(geometry, material)
}

interface Swinging { pivot: Object3D; base: number; seed: number }
interface Pickable { gift: TreeGift; object: Object3D; scale: number; gone: number }
interface Built {
  scene: Scene
  tree: Group
  bulbs: Array<{ mesh: Mesh<BufferGeometry, MeshStandardMaterial>; glow: Sprite; index: number }>
  swinging: Swinging[]
  pickables: Pickable[]
  light: PointLight
  textures: Texture[]
}

/**
 * How far a thing on a string is turned to the side of the tree it hangs on: half of it (a picture turned the whole way on the
 * tree's side looked squeezed, owner 27.11.2026: «Гранат РГО… какая-то сплющенная вся»).
 */
const FACING = 0.5

/** The scene; `picture` gives a Tarkov picture's texture (filled when the picture comes). */
function build(fir: Fir, picture: (url: string) => Texture): Built {
  const next = random(29)
  const scene = new Scene()
  const tree = new Group()
  scene.add(tree)
  const textures: Texture[] = []
  const scale = TREE_HEIGHT / fir.height
  /** A point on the crown's outside (h 0–1 up it, the side), `out` of its radius. */
  const surface = (h: number, angle: number, out = 1) => {
    const radius = fir.radius(h, angle) * scale * out
    return new Vector3(Math.cos(angle) * radius, STAND_TOP + fir.heightAt(h) * scale, Math.sin(angle) * radius)
  }

  scene.add(new HemisphereLight('#c9d6ff', '#2a1d12', 0.42))
  const key = new DirectionalLight('#fff0d8', 1.15)
  key.position.set(-2.4, 4, 5)
  scene.add(key)
  const rim = new DirectionalLight('#a6bcff', 0.7)
  rim.position.set(2.6, 2.6, -3)
  scene.add(rim)
  // a soft light from the front, so what hangs on the tree reads
  const fill = new DirectionalLight('#ffffff', 0.5)
  fill.position.set(0.4, 1.4, 6)
  scene.add(fill)
  const light = new PointLight('#ffd49a', 0, 3.2, 1.6)
  light.position.set(0, 1.25, 1.3)
  scene.add(light)

  // the floor: a soft shadow; under the tree a wooden cross stand half buried in cotton snow, as at home in the old days
  // (owner: «деревянный короб… убери. Придумай какую-то туда подставку»)
  const shadowMap = shadowTexture()
  textures.push(shadowMap)
  const shadow = new Mesh(new PlaneGeometry(1.4, 0.56), new MeshStandardMaterial({ map: shadowMap, transparent: true, depthWrite: false, color: '#000000', roughness: 1 }))
  shadow.rotation.x = -Math.PI / 2
  shadow.position.set(0, 0.002, 0.06)
  scene.add(shadow)
  const wood = woodTexture()
  textures.push(wood)
  const plank = new MeshStandardMaterial({ map: wood, color: '#8a6a4c', roughness: 0.9 })
  for (const turn of [0.42, 0.42 + Math.PI / 2]) {
    const arm = new Mesh(new BoxGeometry(0.62, 0.045, 0.07), plank)
    arm.position.y = 0.0225
    arm.rotation.y = turn
    scene.add(arm)
  }
  const block = new Mesh(new BoxGeometry(0.12, 0.07, 0.12), plank)
  block.position.y = 0.035
  block.rotation.y = 0.42
  scene.add(block)
  // the cotton: a low, uneven mound round the trunk, soft and white, hiding most of the cross
  const mound: Vector2[] = []
  for (let step = 0; step <= 14; step += 1) {
    const u = step / 14
    mound.push(new Vector2(Math.max(0.0001, 0.28 * u), 0.085 * Math.cos((u * Math.PI) / 2) ** 0.7))
  }
  const cottonShape = new LatheGeometry(mound.reverse(), 72)
  const bumps = cottonShape.attributes.position
  for (let i = 0; i < bumps.count; i += 1) {
    const x = bumps.getX(i), y = bumps.getY(i), z = bumps.getZ(i)
    const around = Math.atan2(z, x)
    // soft, puffy lumps, no sharp edges
    const lump = 1 + 0.13 * Math.sin(around * 5 + 1.3) * Math.sin(around * 3 + 0.4) + 0.05 * Math.sin(around * 11 + 2)
    bumps.setXYZ(i, x * lump, y * (0.92 + 0.12 * Math.sin(around * 7 + 0.6)), z * lump)
  }
  cottonShape.computeVertexNormals()
  scene.add(new Mesh(cottonShape, new MeshStandardMaterial({ color: '#e9eef2', roughness: 1, emissive: '#c9d4de', emissiveIntensity: 0.08 })))

  // the fir
  const firGroup = new Group()
  firGroup.scale.setScalar(scale)
  firGroup.position.y = STAND_TOP
  firGroup.add(firMesh(fir.wood, new MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })))
  firGroup.add(firMesh(fir.needles, new MeshStandardMaterial({ vertexColors: true, roughness: 0.72, side: DoubleSide })))
  tree.add(firGroup)

  // the red star on top, glowing a little
  const glow = glowTexture()
  textures.push(glow)
  const star = new Mesh(new ExtrudeGeometry(starShape(), { depth: 0.026, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.008, bevelSegments: 2 }),
    new MeshStandardMaterial({ color: '#cf2016', emissive: '#ff2a14', emissiveIntensity: 0.5, metalness: 0.35, roughness: 0.35 }))
  star.position.set(0, STAND_TOP + fir.height * scale + 0.05, 0.01)
  tree.add(star)
  const starGlow = new Sprite(new SpriteMaterial({ map: glow, color: '#ff4a2a', blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.45 }))
  starGlow.position.copy(star.position).add(new Vector3(0, 0.02, 0.05))
  starGlow.scale.setScalar(0.36)
  tree.add(starGlow)

  // the garland wound up the tree over the branch tips, its bulbs big and bright enough to be seen among the toys (owner,
  // 27.11.2026: «не вижу гирлянды на елке. Она должна быть»)
  const path: Vector3[] = []
  for (let step = 0; step <= 240; step += 1) {
    const s = step / 240
    const h = 0.06 + s * 0.86
    const angle = s * Math.PI * 2 * 5.2 + 0.4
    path.push(surface(h, angle, 1.01))
  }
  const curve = new CatmullRomCurve3(path)
  tree.add(new Mesh(new TubeGeometry(curve, 480, 0.006, 4, false), new MeshStandardMaterial({ color: '#14301d', roughness: 0.6 })))
  const bulbs: Built['bulbs'] = []
  const bulbShape = new SphereGeometry(0.024, 12, 10)
  bulbShape.scale(1, 1.45, 1)
  const count = 64
  for (let index = 0; index < count; index += 1) {
    const color = BULB_COLORS[index % BULB_COLORS.length]
    const mesh = new Mesh(bulbShape, new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.5, roughness: 0.25, transparent: true, opacity: 0.95 }))
    mesh.position.copy(curve.getPointAt((index + 0.5) / count)).add(new Vector3(0, -0.022, 0))
    tree.add(mesh)
    const halo = new Sprite(new SpriteMaterial({ map: glow, color, blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }))
    halo.position.copy(mesh.position)
    halo.scale.setScalar(0.13)
    tree.add(halo)
    bulbs.push({ mesh, glow: halo, index })
  }

  // things on strings (owner: «Все это висит на веревочках»): the string from a twig at the crown's edge down to the thing
  const swinging: Swinging[] = []
  const pickables: Pickable[] = []
  const twine = new LineBasicMaterial({ color: '#cbb98a', transparent: true, opacity: 0.85 })
  const hang = (thing: Object3D, h: number, angle: number, height: number, string = 0.05 + next() * 0.05, out = 0.98) => {
    const pivot = new Group()
    pivot.position.copy(surface(h, angle, out))
    pivot.add(new Line(new BufferGeometry().setFromPoints([new Vector3(0, 0, 0), new Vector3(0, -string, 0)]), twine))
    thing.position.y = -string - height / 2
    // a little out of the needles, so it reads
    thing.position.z = 0.025
    pivot.add(thing)
    // turned to the side of the tree it hangs on (owner: «если они висят на елке слева, то биткоин должен быть повернут…»), half
    // the way, so a picture is not seen squeezed
    const base = (Math.PI / 2 - angle) * FACING
    pivot.rotation.y = base
    tree.add(pivot)
    swinging.push({ pivot, base, seed: next() })
    return pivot
  }
  const pictureMaterial = (url: string) => new MeshStandardMaterial({ map: picture(url), alphaTest: 0.4, side: DoubleSide, roughness: 0.5, metalness: 0.15 })
  /** A gift lit a little from within, so it reads among the needles. */
  const glint = (material: MeshStandardMaterial) => {
    material.emissive.set('#ffffff')
    material.emissiveMap = material.map
    material.emissiveIntensity = 0.16
    return material
  }
  const hangPicture = (url: string, height: number, h: number, turn: number, out?: number) => {
    const plane = new Mesh(new PlaneGeometry(1, 1), pictureMaterial(url))
    // the plane takes the picture's proportions once it is loaded; until then a square of the right height
    plane.scale.set(height, height, 1)
    plane.userData.height = height
    return { plane, pivot: hang(plane, h, FRONT + turn * 0.8, height, undefined, out) }
  }

  // the LEDX in the middle of the side seen, not large (owner: «чуть-чуть поменьше»; 30.11.2026: «один лидекс четкий, не сильно
  // огромный»), and a gift: out of the needles, so it is seen and takes a click
  const ledx = hangPicture(ledxUrl, 0.13, 0.5, 0.02, 1.06)
  glint(ledx.plane.material as MeshStandardMaterial)
  pickables.push({ gift: 'ledx', object: ledx.pivot, scale: 1, gone: 0 })
  // one bitcoin, a coin with Tarkov's picture on both faces, large and turned to the one who looks (owner, 27.11.2026: «Биткоин
  // должно быть хорошо и четко видно… Размести их в разных местах»; 30.11.2026: «должен один четкий биткоин быть… прям четкая,
  // чтобы ее было хорошо видно»), on the right, apart from the LEDX; its rim milled gold
  const coinFace = picture(bitcoinUrl)
  const coinEdge = new MeshStandardMaterial({ color: '#d6a43a', metalness: 0.95, roughness: 0.28 })
  const coinMaterial = glint(new MeshStandardMaterial({ map: coinFace, metalness: 0.25, roughness: 0.38 }))
  const coinRadius = 0.09
  const coin = new CylinderGeometry(coinRadius, coinRadius, 0.014, 48)
  const bitcoin = new Mesh(coin, [coinEdge, coinMaterial, coinMaterial])
  bitcoin.rotation.x = Math.PI / 2
  // (a turn to the plus side is to the left as seen)
  const bitcoinPivot = hang(bitcoin, 0.34, FRONT - 0.42 * 0.8, coinRadius * 2, 0.045, 1.07)
  // facing the eye more than the things on strings do: the coin reads as a bitcoin
  bitcoinPivot.rotation.y *= 0.35
  swinging[swinging.length - 1]!.base = bitcoinPivot.rotation.y
  pickables.push({ gift: 'bitcoin', object: bitcoinPivot, scale: 1, gone: 0 })
  // tushonka, grenades and the rest of Tarkov's things, each one cell in the game (owner: «Добавь только предметы, которые в самой
  // игре маленькие, одной клеткой»; the cat and the rooster gone, the GP coin too: «GP-шки убери»), Tarkov's own glass ornaments
  // among them; the grenades larger (27.11.2026: «Гранат РГО сделай чуть больше… Или РГН»; 30.11.2026: «Должны быть гранаты
  // побольше»)
  const things: Array<[string, number, number, number, number?]> = [
    [tushonkaUrl, 0.12, 0.8, -0.1], [tushonkaUrl, 0.11, 0.27, 0.74],
    [f1Url, 0.14, 0.62, -0.45], [rgd5Url, 0.14, 0.2, 0.4], [m67Url, 0.135, 0.75, 0.4], [rgnUrl, 0.165, 0.15, -0.68, 1.03],
    [rgoUrl, 0.17, 0.53, 0.84, 1.03], [vog25Url, 0.125, 0.58, -1.08], [zaryaUrl, 0.135, 0.24, -1.04], [rolerUrl, 0.08, 0.7, 1.0],
    [ornamentRedUrl, 0.1, 0.38, 0.3], [ornamentWhiteUrl, 0.095, 0.63, 0.6], [ornamentVioletUrl, 0.1, 0.45, -0.84],
    [ornamentRedUrl, 0.09, 0.87, 0.45], [ornamentWhiteUrl, 0.09, 0.1, 0.05],
  ]
  for (const [url, height, h, turn, out] of things) hangPicture(url, height, h, turn, out)

  // the machine-gun belt (owner: «реалистичную пулеметную ленту… повешай на елку»): 7.62×54R in steel links, two swags
  // across the front, the cartridges side by side across the belt, bullets down
  const caseShape = new LatheGeometry([
    new Vector2(0, 0), new Vector2(0.0071, 0), new Vector2(0.0071, 0.0016), new Vector2(0.0062, 0.0019), new Vector2(0.0062, 0.004),
    new Vector2(0.0058, 0.039), new Vector2(0.0042, 0.046), new Vector2(0.0041, 0.053),
  ], 14)
  const bulletShape = new LatheGeometry([new Vector2(0.0039, 0.053), new Vector2(0.0039, 0.062), new Vector2(0.0033, 0.072), new Vector2(0.0016, 0.081), new Vector2(0.0003, 0.084)], 14)
  const linkShape = new CylinderGeometry(0.0074, 0.0074, 0.017, 14, 1, true)
  const spineShape = new BoxGeometry(1, 0.0045, 0.0026)
  const swags: Array<[number, number, number, number, number]> = [[-1.05, 0.34, 1.08, 0.38, 0.06], [-0.85, 0.63, 0.8, 0.67, 0.04]]
  const pitch = 0.0235
  const rounds: Array<{ position: Vector3; tangent: Vector3; outward: Vector3 }> = []
  for (const [fromTurn, fromH, toTurn, toH, sag] of swags) {
    const points: Vector3[] = []
    for (let step = 0; step <= 40; step += 1) {
      const s = step / 40
      const h = fromH + (toH - fromH) * s - sag * 4 * s * (1 - s)
      points.push(surface(h, FRONT + fromTurn + (toTurn - fromTurn) * s, 0.98))
    }
    const swag = new CatmullRomCurve3(points)
    const count = Math.floor(swag.getLength() / pitch)
    for (let n = 0; n < count; n += 1) {
      const u = (n + 0.5) / count
      const position = swag.getPointAt(u)
      rounds.push({ position, tangent: swag.getTangentAt(u), outward: new Vector3(position.x, 0, position.z).normalize() })
    }
  }
  const brass = new InstancedMesh(caseShape, new MeshStandardMaterial({ color: '#b8913a', metalness: 0.9, roughness: 0.3 }), rounds.length)
  const bullets = new InstancedMesh(bulletShape, new MeshStandardMaterial({ color: '#8f8a7e', metalness: 0.85, roughness: 0.35 }), rounds.length)
  const links = new InstancedMesh(linkShape, new MeshStandardMaterial({ color: '#2f3335', metalness: 0.85, roughness: 0.45, side: DoubleSide }), rounds.length)
  const spines = new InstancedMesh(spineShape, new MeshStandardMaterial({ color: '#272a2c', metalness: 0.8, roughness: 0.5 }), rounds.length)
  const axis = new Vector3(), outward = new Vector3(), tangent = new Vector3()
  rounds.forEach((round, n) => {
    tangent.copy(round.tangent).normalize()
    outward.copy(round.outward).addScaledVector(tangent, -round.outward.dot(tangent)).normalize()
    axis.crossVectors(outward, tangent).normalize()
    if (axis.y > 0) axis.negate() // bullets down
    const cartridge = new Matrix4().makeBasis(tangent, axis, outward).setPosition(round.position.clone().addScaledVector(axis, -0.03))
    brass.setMatrixAt(n, cartridge)
    bullets.setMatrixAt(n, cartridge)
    links.setMatrixAt(n, new Matrix4().makeBasis(tangent, axis, outward).setPosition(round.position.clone().addScaledVector(axis, -0.002)))
    spines.setMatrixAt(n, new Matrix4().makeBasis(tangent.clone().multiplyScalar(pitch), axis, outward).setPosition(round.position.clone().addScaledVector(outward, 0.0075).addScaledVector(axis, -0.002)))
  })
  tree.add(brass, bullets, links, spines)

  // under the tree, on the floor: the ration (a gift), bigger than before (owner, 27.11.2026: «Паек тоже сделай побольше»)
  const standing = (url: string, height: number, x: number, z: number, lean: number) => {
    // its foot on the floor: it shrinks to there when taken
    const spot = new Group()
    spot.position.set(x, 0, z)
    spot.rotation.set(-0.12, lean, 0)
    const plane = new Mesh(new PlaneGeometry(1, 1), pictureMaterial(url))
    plane.scale.set(height, height, 1)
    plane.userData.height = height
    plane.position.y = height / 2
    spot.add(plane)
    scene.add(spot)
    return spot
  }
  // the ration as in the game (owner: «Добавь картинку пайка из игры»), leaning on the cotton; taken, it never comes back
  // («Больше сухпайок не появляется, если его нажали»)
  const ration = standing(rationUrl, 0.24, -0.3, 0.27, 0.22)
  glint((ration.children[0] as Mesh<BufferGeometry, MeshStandardMaterial>).material)
  pickables.push({ gift: 'ration', object: ration, scale: 1, gone: 0 })

  return { scene, tree, bulbs, swinging, pickables, light, textures }
}

/** Where the tree is drawn: a canvas handed to the tree's thread, or (no thread) the page's own. */
export type TreeSurface = OffscreenCanvas | HTMLCanvasElement

/** A Tarkov picture fetched and decoded off the page, turned over for WebGL (an ImageBitmap is not turned at upload). */
async function loadBitmap(url: string) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${url}: ${response.status}`)
  return createImageBitmap(await response.blob(), { imageOrientation: 'flipY', premultiplyAlpha: 'none' })
}

/**
 * The tree drawn: the renderer, the camera that keeps the floor to the star in view, the scene once fir.bin is in, the
 * gifts taken and the one under the pointer, the garland's state. Throws when there is no WebGL.
 */
export class TreeView {
  private readonly renderer: WebGLRenderer
  private readonly camera = new PerspectiveCamera(FOV, 0.58, 0.1, 40)
  private readonly pmrem: PMREMGenerator
  private readonly environment: Texture
  private readonly raycaster = new Raycaster()
  private readonly pointer = new Vector2()
  private readonly pictures = new Map<string, Texture>()
  private readonly bitmaps: ImageBitmap[] = []
  private built: Built | null = null
  private hovered: Pickable | null = null
  private taken = new Set<TreeGift>()
  private garland: GarlandState = { on: true, mode: 0 }
  private width = 1
  private height = 1
  private disposed = false

  constructor(surface: TreeSurface, private readonly options: { still: boolean; onPicture?: () => void }) {
    this.renderer = new WebGLRenderer({ canvas: surface, antialias: true, alpha: true, powerPreference: 'low-power' })
    this.renderer.outputColorSpace = SRGBColorSpace
    this.renderer.toneMapping = ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.0
    this.pmrem = new PMREMGenerator(this.renderer)
    this.environment = this.pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  }

  /** The slot's size in CSS pixels and the pixels per CSS pixel to draw at. */
  setSize(width: number, height: number, pixelRatio: number) {
    if (!width || !height) return
    this.width = width
    this.height = height
    this.renderer.setPixelRatio(pixelRatio)
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height
    // the floor to the star and the tree's width, whatever the slot's proportions
    const half = Math.tan(((FOV / 2) * Math.PI) / 180)
    const tall = VIEW.top - VIEW.bottom
    const distance = Math.max(tall / 2 / half, VIEW.width / 2 / (half * this.camera.aspect)) + 0.6
    this.camera.position.set(0, (VIEW.top + VIEW.bottom) / 2 + 0.22, distance)
    this.camera.lookAt(0, (VIEW.top + VIEW.bottom) / 2, 0)
    this.camera.updateProjectionMatrix()
  }

  /** The scene, once the fir is in; the pictures come in after it. */
  show(fir: Fir) {
    const built = build(fir, (url) => this.picture(url))
    built.scene.environment = this.environment
    built.scene.environmentIntensity = 0.35
    this.built = built
  }

  private picture(url: string) {
    const known = this.pictures.get(url)
    if (known) return known
    const texture = new Texture()
    texture.colorSpace = SRGBColorSpace
    texture.anisotropy = 4
    texture.flipY = false
    this.pictures.set(url, texture)
    void loadBitmap(url).then((bitmap) => {
      if (this.disposed) { bitmap.close(); return }
      this.bitmaps.push(bitmap)
      texture.image = bitmap
      texture.needsUpdate = true
      // the planes take the picture's proportions
      this.built?.scene.traverse((thing) => {
        const mesh = thing as Mesh<BufferGeometry, MeshStandardMaterial>
        if (!mesh.userData?.height || Array.isArray(mesh.material) || mesh.material?.map !== texture) return
        mesh.scale.set((mesh.userData.height * bitmap.width) / bitmap.height, mesh.userData.height, 1)
      })
      this.options.onPicture?.()
    }, () => { /* a picture that did not come: its plane stays empty */ })
    return texture
  }

  setTaken(gifts: Iterable<TreeGift>) { this.taken = new Set(gifts) }
  setGarland(state: GarlandState) { this.garland = state }

  /** The gift under a point of the slot (CSS pixels from its corner; outside: null); it stands out a little while there. */
  pick(x: number, y: number): TreeGift | null {
    const built = this.built
    let found: Pickable | null = null
    if (built && x >= 0 && y >= 0 && x <= this.width && y <= this.height) {
      this.pointer.set((x / this.width) * 2 - 1, -(y / this.height) * 2 + 1)
      this.raycaster.setFromCamera(this.pointer, this.camera)
      const live = built.pickables.filter((pickable) => !pickable.gone && pickable.object.visible)
      // the thing itself, never its string: a line is hit within a whole unit of the ray (three.js's Line threshold), which made
      // half the tree a click on the gift whose string was near
      const hits = this.raycaster.intersectObjects(live.map((pickable) => pickable.object), true).filter((hit) => (hit.object as Mesh).isMesh)
      if (hits.length) {
        found = live.find((pickable) => { let at: Object3D | null = hits[0].object; while (at) { if (at === pickable.object) return true; at = at.parent } return false }) ?? null
      }
    }
    this.hovered = found
    return found?.gift ?? null
  }

  /** One frame at `now` (ms of the page's clock: the garlands of the window blink together). */
  draw(now: number) {
    const built = this.built
    if (!built) { this.renderer.clear(); return }
    const t = now / 1000
    const still = this.options.still
    // the tree stands still (owner, 27.11.2026: «Елка не должна крутиться»); only the things on strings sway a little
    const { on, mode } = this.garland
    let sum = 0
    for (const bulb of built.bulbs) {
      const level = on ? bulbLevel(mode, bulb.index, now) : 0
      sum += level
      bulb.mesh.material.emissiveIntensity = 0.35 + level * 3.2
      bulb.glow.material.opacity = (on ? 0.1 : 0) + level * 0.6
      bulb.glow.scale.setScalar(0.09 + level * 0.06)
    }
    built.light.intensity = (sum / built.bulbs.length) * 2.2
    if (!still) for (const thing of built.swinging) {
      thing.pivot.rotation.y = thing.base + Math.sin(t * 0.85 + thing.seed * 20) * 0.22
      thing.pivot.rotation.z = Math.sin(t * 1.3 + thing.seed * 31) * 0.05
    }
    // a taken gift shrinks away; the one under the pointer stands out a little
    for (const pickable of built.pickables) {
      if (this.taken.has(pickable.gift) && !pickable.gone) pickable.gone = now
      const fade = pickable.gone ? (still ? 0 : Math.max(0, 1 - (now - pickable.gone) / 320)) : 1
      pickable.object.visible = fade > 0
      const target = pickable === this.hovered && !pickable.gone ? 1.12 : 1
      pickable.scale = still ? target : pickable.scale + (target - pickable.scale) * 0.3
      pickable.object.scale.setScalar(pickable.scale * fade)
    }
    this.renderer.render(built.scene, this.camera)
  }

  dispose() {
    this.disposed = true
    this.built?.scene.traverse((thing) => {
      const mesh = thing as Mesh
      mesh.geometry?.dispose()
      const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : []
      for (const material of materials as Material[]) material.dispose()
    })
    for (const texture of this.built?.textures ?? []) texture.dispose()
    for (const texture of this.pictures.values()) texture.dispose()
    for (const bitmap of this.bitmaps) bitmap.close()
    this.environment.dispose()
    this.pmrem.dispose()
    this.renderer.dispose()
    this.built = null
  }
}
