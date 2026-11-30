import { seeded } from './icicles/geometry'
import { snowBand, windGust } from './wind'
import type { SnowKind } from './winter'

/**
 * Falling snow as a camera sees it (owner, 26.11.2026: «днем у нас будет идти снег периодически»): flakes at many
 * distances — far ones tiny and slow, near ones big, soft and fast past the lens — each falling at its own speed, swaying
 * as it tumbles, all pushed by the same gusts of wind. Near flakes are clumps of crystals, not discs; the nearest are
 * out-of-focus discs over the page («bokeh»), few and faint so the text stays easy to read. «Иней» has no snow: diamond
 * dust — tiny ice crystals hanging in the frosty air that flash when they turn to the light.
 */
interface Flake {
  x: number
  y: number
  /** 0 far – 1 near. */
  z: number
  size: number
  vy: number
  sway: number
  swayRate: number
  phase: number
  alpha: number
  sprite: number
  glint: number
}

const TAU = Math.PI * 2

/** A canvas to draw on: an element on the page, an OffscreenCanvas in the snow's own thread (snowWorker.ts). */
export type Surface = HTMLCanvasElement | OffscreenCanvas
/** Both contexts draw alike; the page's type stands for both. */
export type Ctx2D = CanvasRenderingContext2D

function surface(width: number, height: number): Surface {
  if (typeof document === 'undefined') return new OffscreenCanvas(width, height)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

function blob(size: number, clump: boolean, softness: number, seed: number) {
  const pad = Math.ceil(size * (clump ? 1.9 : 1.4)) + 2
  const canvas = surface(pad * 2, pad * 2)
  const ctx = canvas.getContext('2d') as Ctx2D
  const random = seeded(seed)
  const disc = (x: number, y: number, r: number, a: number) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, `rgba(255,255,255,${a})`)
    g.addColorStop(Math.max(0.05, 1 - softness), `rgba(248,252,255,${a * 0.85})`)
    g.addColorStop(1, 'rgba(240,248,255,0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(x, y, r, 0, TAU)
    ctx.fill()
  }
  if (!clump) disc(pad, pad, size, 1)
  else {
    // an aggregate of crystals: a few soft lobes around a denser middle
    disc(pad, pad, size * 0.75, 0.95)
    const lobes = 4 + Math.floor(random() * 4)
    for (let i = 0; i < lobes; i += 1) {
      const a = random() * TAU
      const d = size * (0.35 + random() * 0.55)
      disc(pad + Math.cos(a) * d, pad + Math.sin(a) * d, size * (0.35 + random() * 0.35), 0.55 + random() * 0.35)
    }
  }
  return canvas
}

export interface SnowSprites { flakes: Surface[]; bokeh: Surface[] }

export function makeSnowSprites(dpr: number): SnowSprites {
  const flakes: Surface[] = []
  const sizes = [0.55, 0.8, 1.1, 1.5, 2, 2.6, 3.3, 4.2]
  sizes.forEach((size, index) => flakes.push(blob(size * dpr, index >= 4, index < 3 ? 0.55 : 0.7, 11 + index)))
  const bokeh = [9, 13, 18].map((size, index) => blob(size * dpr, false, 0.98, 41 + index))
  return { flakes, bokeh }
}

export class Snowfall {
  private flakes: Flake[] = []
  private front: Flake[] = []
  private time = 0
  private random = seeded(Date.now() & 0xffff)
  private width = 0
  private height = 0
  private readonly sprites: SnowSprites
  private readonly dpr: number

  constructor(dpr: number) {
    this.dpr = dpr
    this.sprites = makeSnowSprites(dpr)
  }

  resize(width: number, height: number) {
    this.width = width
    this.height = height
  }

  private wind(t: number) {
    // a steady drift with gusts coming and going
    return 14 + 26 * Math.sin(t * 0.07) + 22 * Math.sin(t * 0.23 + 1.3) * Math.max(0, Math.sin(t * 0.05 + 0.4))
  }

  private spawn(front: boolean, anywhere: boolean, kind: SnowKind): Flake {
    const random = this.random
    // in front: now and then a big out-of-focus disc, mostly ordinary flakes passing in front of the page
    const bokeh = front && random() < 0.3
    const z = front ? (bokeh ? 0.94 + random() * 0.06 : 0.55 + random() * 0.35) : Math.pow(random(), 1.15) * 0.86
    const dust = kind === 'dust'
    const size = dust ? 0.4 + random() * 0.7 : bokeh ? 9 + random() * 9 : 0.8 + z * 4.2 + random() * 0.6
    const sizes = [0.55, 0.8, 1.1, 1.5, 2, 2.6, 3.3, 4.2]
    const nearest = sizes.reduce((best, value, index) => (Math.abs(value - size * 0.85) < Math.abs(sizes[best]! - size * 0.85) ? index : best), 0)
    const sprite = dust ? 0 : bokeh ? 100 + Math.floor(random() * 3) : nearest
    // thicker in some bands than in others (wind.ts)
    let x = random() * (this.width + 160) - 80
    if (!dust) {
      const now = Date.now()
      for (let k = 0; k < 4 && random() > snowBand(x / Math.max(1, this.width), now); k += 1) x = random() * (this.width + 160) - 80
    }
    return {
      x,
      y: anywhere ? random() * this.height : -20 - random() * 60,
      z,
      size,
      // terminal velocity of a snowflake is about 1 m/s: on screen far flakes crawl, near ones rush
      vy: dust ? 4 + random() * 8 : (26 + 115 * z * z + random() * 20) * (bokeh ? 1.6 : 1),
      sway: dust ? 6 + random() * 6 : 6 + z * 26 + random() * 8,
      swayRate: 0.4 + random() * 1.3,
      phase: random() * TAU,
      alpha: dust ? 0.9 : bokeh ? 0.1 + random() * 0.1 : front ? 0.45 + random() * 0.3 : 0.45 + 0.55 * z * (0.8 + random() * 0.2),
      sprite,
      glint: dust ? random() : 0,
    }
  }

  /**
   * Advances `dt` seconds with `amount` (0–1) of snow of `kind`. `land`: a near flake (not an out-of-focus disc) that passed
   * from `fromY` to `toY` at `x` lands if it says so — it is gone from the air and lies on a block (snowLink.ts).
   */
  step(dt: number, amount: number, kind: SnowKind, land?: (x: number, fromY: number, toY: number, size: number) => boolean) {
    this.time += dt
    const area = (this.width * this.height) / (1920 * 1080)
    // a gust of wind (wind.ts): more snow, blown aside
    const gust = kind === 'dust' ? 0 : windGust(Date.now())
    // as many as look like snow and no more: each flake is drawn 30 times a second (owner: «нужна оптимизация»)
    const target = Math.round((kind === 'dust' ? 60 : 300) * amount * (1 + 1.3 * gust) * area)
    const frontTarget = kind === 'dust' ? 0 : Math.round(64 * amount * (1 + 1.3 * gust) * area)
    while (this.flakes.length < target) this.flakes.push(this.spawn(false, this.time < 0.6 || kind === 'dust', kind))
    while (this.front.length < frontTarget) this.front.push(this.spawn(true, this.time < 0.6, kind))
    // diamond dust hangs in still frosty air: barely any wind
    const wind = this.wind(this.time) * (kind === 'dust' ? 0.15 : 1 + 2.2 * gust) + 150 * gust
    const move = (flake: Flake) => {
      flake.y += flake.vy * dt
      flake.x += (wind * (0.3 + flake.z) + Math.cos(flake.phase + this.time * flake.swayRate * TAU * 0.3) * flake.sway) * dt
    }
    for (const flake of this.flakes) move(flake)
    for (const flake of this.front) {
      const fromY = flake.y
      move(flake)
      // landed on a block's top: out of the air (dropped below)
      if (land && flake.sprite < 100 && land(flake.x, fromY, flake.y, flake.size)) flake.y = Infinity
    }
    // gone below or aside: dropped; while it still snows, new ones come from the top on the next step
    const inside = (flake: Flake) => flake.y <= this.height + 30 && flake.x <= this.width + 100 && flake.x >= -100
    if (kind !== 'dust') {
      this.flakes = this.flakes.filter(inside)
      this.front = this.front.filter(inside)
    }
    if (kind === 'dust') {
      for (const flake of this.flakes) {
        if (flake.y > this.height + 10) flake.y = -10
        if (flake.x > this.width + 20) flake.x = -20
        else if (flake.x < -20) flake.x = this.width + 20
      }
    }
  }

  get empty() { return this.flakes.length === 0 && this.front.length === 0 }

  /** The far and middle flakes (behind the page), or the near ones (over it). */
  draw(ctx: Ctx2D, layer: 'back' | 'front', kind: SnowKind) {
    const dpr = this.dpr
    if (layer === 'front') {
      for (const flake of this.front) {
        const sprite = flake.sprite >= 100 ? this.sprites.bokeh[flake.sprite - 100]! : this.sprites.flakes[flake.sprite]!
        ctx.globalAlpha = flake.alpha
        const s = sprite.width / dpr
        ctx.drawImage(sprite, flake.x - s / 2, flake.y - s / 2, s, s)
      }
      ctx.globalAlpha = 1
      return
    }
    if (kind === 'dust') {
      for (const flake of this.flakes) {
        // a crystal turning: mostly a faint speck, now and then a bright flash with rays
        const turn = Math.sin(this.time * (0.8 + flake.glint * 2.4) + flake.phase * 7)
        const flash = Math.pow(Math.max(0, turn), 18)
        ctx.globalAlpha = 0.18 + 0.25 * flake.glint
        ctx.fillStyle = '#eaf6ff'
        ctx.fillRect(flake.x, flake.y, flake.size, flake.size)
        if (flash > 0.04) {
          ctx.globalAlpha = flash * 0.95
          ctx.strokeStyle = '#ffffff'
          ctx.lineWidth = 0.6
          const l = 2 + 5 * flash
          ctx.beginPath()
          ctx.moveTo(flake.x - l, flake.y); ctx.lineTo(flake.x + l, flake.y)
          ctx.moveTo(flake.x, flake.y - l); ctx.lineTo(flake.x, flake.y + l)
          ctx.stroke()
          ctx.fillStyle = '#ffffff'
          ctx.beginPath()
          ctx.arc(flake.x, flake.y, 0.9 + flash, 0, TAU)
          ctx.fill()
        }
      }
      ctx.globalAlpha = 1
      return
    }
    for (const flake of this.flakes) {
      const sprite = this.sprites.flakes[flake.sprite]!
      ctx.globalAlpha = flake.alpha
      const s = sprite.width / dpr
      ctx.drawImage(sprite, flake.x - s / 2, flake.y - s / 2, s, s)
    }
    ctx.globalAlpha = 1
  }
}
