import { describe, expect, it } from 'vitest'
import { centroid, convexHull, seeded, signedArea, splitConvex, type Piece } from './geometry'
import { makeIcicle, hitsIcicle } from './shape'
import { makeBody, settleBodies, shatter, stepBodies, surfaceTop, worldPoints, type Body, type Impact, type World } from './physics'
import type { Sprite } from './paint'

const sprite = { canvas: null, dpr: 1, left: 0, top: 0, width: 1, height: 1 } as unknown as Sprite
const worldTips = (body: Body) => worldPoints(body).map((p) => p.y)

function icicleBody(length: number, x = 200, y = 100) {
  const shape = makeIcicle(77, length)
  const hull = convexHull(shape.outline)
  const piece: Piece = { poly: hull, fresh: hull.map(() => false) }
  return makeBody(sprite, shape.outline, [], piece, { x, y, angle: 0 }, true)!
}

function world(bodies: Body[]): World {
  return { bodies, dust: [], drops: [], rects: [{ left: 100, top: 220, right: 400, bottom: 400 }], wallLeft: 0, wallRight: 1000, bottom: 800, gravity: 2600, puddles: [] }
}

describe('icicles', () => {
  it('make long rippled cones that narrow to the tip', () => {
    const shape = makeIcicle(5, 60)
    expect(shape.length).toBe(60)
    const near = shape.rows[10]!.r
    const far = shape.rows[shape.rows.length - 10]!.r
    expect(near).toBeGreaterThan(far)
    expect(hitsIcicle(shape, shape.rows[20]!.cx, 10)).toBe(true)
    expect(hitsIcicle(shape, 40, 10)).toBe(false)
  })

  it('split a convex piece into two that keep its area', () => {
    const square: Piece = { poly: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }], fresh: [false, false, false, false] }
    const halves = splitConvex(square, { x: 5, y: 5 }, { x: 0.3, y: 1 })!
    expect(halves).not.toBeNull()
    const total = Math.abs(signedArea(halves[0].poly)) + Math.abs(signedArea(halves[1].poly))
    expect(total).toBeCloseTo(100, 6)
    // the cut is fresh ice on both halves
    expect(halves[0].fresh.some(Boolean)).toBe(true)
    expect(halves[1].fresh.some(Boolean)).toBe(true)
    expect(splitConvex(square, { x: 50, y: 50 }, { x: 0, y: 1 })).toBeNull()
  })

  it('fall under gravity with the push and spin they were given', () => {
    const body = icicleBody(50)
    body.vx = 80
    body.spin = 2
    const w = world([body])
    w.rects = []
    for (let i = 0; i < 60; i += 1) stepBodies(w, 1 / 240)
    expect(body.vy).toBeGreaterThan(500)
    expect(body.x).toBeGreaterThan(200)
    expect(body.angle).toBeGreaterThan(0.3)
  })

  it('shatter on a block into pieces, the smallest where they hit, which then lie still and melt', () => {
    const random = seeded(9)
    const body = icicleBody(60)
    const w = world([body])
    let broken = false
    for (let step = 0; step < 240 * 3 && !broken; step += 1) {
      for (const impact of stepBodies(w, 1 / 240)) {
        const result = shatter(impact.body, impact, random)
        if (!result) continue
        w.bodies = result.bodies
        w.dust.push(...result.dust)
        broken = true
        break
      }
    }
    expect(broken).toBe(true)
    expect(w.bodies.length).toBeGreaterThan(4)
    expect(w.dust.length).toBeGreaterThan(8)
    // the pieces make up the icicle that fell
    const area = w.bodies.reduce((sum, piece) => sum + piece.mass, 0)
    expect(area).toBeGreaterThan(body.mass * 0.9)
    expect(area).toBeLessThan(body.mass * 1.01)
    // they bounce, slide, come to rest on the block and melt away within seconds
    for (let t = 0; t < 240 * 9; t += 1) {
      stepBodies(w, 1 / 240)
      if (t % 4 === 0) settleBodies(w, 4 / 240, random)
    }
    expect(w.bodies.length).toBe(0)
    expect(centroid(body.piece.poly).y).toBeGreaterThan(0)
  })

  it('break on a block they drop onto from just above, never standing there on the tip (owner, 27.11.2026: «не должна просто встать и стоять… сломаться… Падать»)', () => {
    for (const gap of [0.5, 2, 4]) {
      const random = seeded(4)
      // a long one whose tip hangs just above the block below: the drop is too short for a hard hit
      const body = icicleBody(70, 250, 0)
      const tip = Math.max(...worldTips(body))
      body.y += 220 - gap - tip
      body.vy = 10
      const w = world([body])
      let broken = false
      for (let step = 0; step < 240 * 2 && !broken; step += 1) {
        for (const impact of stepBodies(w, 1 / 240)) {
          const result = shatter(impact.body, impact, random)
          if (!result) continue
          w.bodies = result.bodies
          broken = true
          break
        }
      }
      expect(broken).toBe(true)
      expect(w.bodies.length).toBeGreaterThan(2)
    }
  })

  it('tip over when a piece is left standing on its point, and lie on the block', () => {
    // a long splinter, point down, set upright on the block
    const poly = [{ x: -3, y: 0 }, { x: 3, y: 0 }, { x: 0, y: 40 }]
    const piece = makeBody(sprite, poly, [], { poly, fresh: poly.map(() => false) }, { x: 250, y: 0, angle: 0 }, false)!
    piece.y += 220 - Math.max(...worldTips(piece))
    const w = world([piece])
    for (let i = 0; i < 240 * 3; i += 1) stepBodies(w, 1 / 240)
    // fallen over onto its side: its top no higher than its width above the block
    expect(Math.min(...worldPoints(piece).map((p) => p.y))).toBeGreaterThan(220 - 12)
  })

  it('pass in front of a block they hung over instead of hitting it', () => {
    // a block right under the eave that the icicle overlaps: not given to the step, the icicle falls on to the bottom
    const body = icicleBody(40, 200, 80)
    const w = world([body])
    w.rects = []
    for (let i = 0; i < 240 * 2; i += 1) stepBodies(w, 1 / 240)
    // down to the window's lower edge, where it stops
    expect(body.y).toBeGreaterThan(700)
  })

  it('strike the window’s lower edge when no block catches them, and melt there into water that dries away (owner: «упирается в границу экрана»)', () => {
    const body = icicleBody(300, 600, 30)
    const w = world([body])
    w.rects = []
    const impacts: Impact[] = []
    for (let i = 0; i < 240; i += 1) impacts.push(...stepBodies(w, 1 / 240))
    expect(impacts.some((hit) => hit.ny === -1 && hit.y >= 799)).toBe(true)
    expect(body.y).toBeLessThan(800)
    // it lies, melts into a puddle, and the puddle dries
    let puddles = 0
    for (let k = 0; k < 240 * 12; k += 1) { stepBodies(w, 1 / 240); settleBodies(w, 1 / 240, () => 0.5); puddles = Math.max(puddles, w.puddles.length) }
    expect(w.bodies).toHaveLength(0)
    expect(puddles).toBe(1)
    for (let k = 0; k < 60 * 8; k += 1) settleBodies(w, 1 / 60, () => 0.5)
    expect(w.puddles).toHaveLength(0)
  })

  /** A small square piece of ice at (x, y), still. */
  function chip(x: number, y: number, side = 6) {
    const h = side / 2
    const poly = [{ x: -h, y: -h }, { x: h, y: -h }, { x: h, y: h }, { x: -h, y: h }]
    return makeBody(sprite, poly, [], { poly, fresh: poly.map(() => false) }, { x, y, angle: 0 }, false)!
  }

  it('slide off a block’s rounded corner, never resting on its square box in the air (owner: «куски льда в воздухе… на скругленных краях блока»)', () => {
    expect(surfaceTop({ left: 100, top: 220, right: 400, bottom: 400, radius: 12 }, 250)).toBe(220)
    // over the corner the top curves down to the side
    expect(surfaceTop({ left: 100, top: 220, right: 400, bottom: 400, radius: 12 }, 101)).toBeGreaterThan(225)
    for (const x of [99.5, 101, 103, 105, 108, 109.5]) {
      const piece = chip(x, 150)
      const w = world([piece])
      w.rects = [{ left: 100, top: 220, right: 400, bottom: 400, radius: 12 }]
      for (let i = 0; i < 240 * 3; i += 1) stepBodies(w, 1 / 240)
      // past the block, down to the window's lower edge
      expect(piece.y).toBeGreaterThan(700)
    }
    // laid gently over the corner: the square box of old held it there in the air, the round corner lets it roll off
    const held = chip(107, 216.9)
    const old = world([held])
    old.rects = [{ left: 100, top: 220, right: 400, bottom: 400 }]
    for (let i = 0; i < 240 * 3; i += 1) stepBodies(old, 1 / 240)
    expect(held.y).toBeLessThan(220)
    const rolls = chip(107, 216.9)
    const now = world([rolls])
    now.rects = [{ left: 100, top: 220, right: 400, bottom: 400, radius: 12 }]
    for (let i = 0; i < 240 * 3; i += 1) stepBodies(now, 1 / 240)
    expect(rolls.y).toBeGreaterThan(700)
  })

  it('leave their water on the flat of the block only, cut where its rounded corner starts', () => {
    const random = seeded(3)
    const piece = chip(116, 200, 8)
    const w = world([piece])
    w.rects = [{ left: 100, top: 220, right: 400, bottom: 400, radius: 12 }]
    for (let k = 0; k < 240 * 6 && !w.puddles.length; k += 1) { stepBodies(w, 1 / 240); settleBodies(w, 1 / 240, random) }
    expect(piece.y).toBeLessThan(220)
    expect(w.puddles).toHaveLength(1)
    const puddle = w.puddles[0]!
    // drawn 1.3 times its half-width at most: still on the flat
    expect(puddle.x - puddle.width * 1.3).toBeGreaterThanOrEqual(112 - 0.01)
    expect(puddle.y).toBe(220)
    expect(puddle.on).toBe(w.rects[0])
  })
})
