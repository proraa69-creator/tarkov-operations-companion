// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { GLIDE_RATE, SETTLE_RATE, calmVelocity, glideFrames, sizeFrames, spring, springAt, springsDuration, springTimes } from './overviewMotion'

const along = (from: number, velocity: number, rate: number) => {
  const tamed = spring(from, velocity, rate)
  const seconds = springsDuration([tamed], rate)
  return springTimes(seconds).map((t) => springAt(tamed, rate, t))
}

describe('the blocks\' springs (owner, 27.11.2026: «все блоки должны плавать плавно… ничего не должно дергаться»)', () => {
  it('a block slides to its place and stops there: never past it, whatever speed it had (owner, 20.11.2026: «убери тряску»)', () => {
    for (const [from, velocity] of [[300, 0], [-450, 0], [120, -9000], [-80, 5000], [200, 1500], [0.2, 3000]] as const) {
      const path = along(from, velocity, GLIDE_RATE)
      expect(path.every((point) => Math.sign(point.x) !== -Math.sign(from) || Math.abs(point.x) < 0.5)).toBe(true)
      expect(Math.abs(path[path.length - 1]!.x)).toBeLessThan(0.5)
    }
    // towards the place at most as fast as it comes by itself; away from it, its speed is kept (it turns round softly)
    expect(calmVelocity(100, -5000, GLIDE_RATE)).toBe(-GLIDE_RATE * 100)
    expect(calmVelocity(100, 800, GLIDE_RATE)).toBe(800)
    expect(calmVelocity(0.1, 800, GLIDE_RATE)).toBe(0)
  })

  it('a new place on the way: it goes on from where it is, at the speed it has (no jump, no sudden start)', () => {
    const first = spring(-300, 0, GLIDE_RATE)
    const t = 0.12
    const now = springAt(first, GLIDE_RATE, t)
    // the place moved 190 px further: the new spring starts where the block is drawn, going as fast
    const second = spring(now.x - 190, now.v, GLIDE_RATE)
    const start = springAt(second, GLIDE_RATE, 0)
    expect(start.x + 190).toBeCloseTo(now.x, 6)
    expect(start.v).toBeCloseTo(now.v, 6)
    // one frame on, the speed changes as little as the first spring's would have
    const frame = 1 / 60
    const changed = Math.abs(springAt(second, GLIDE_RATE, frame).v - start.v)
    const own = Math.abs(springAt(first, GLIDE_RATE, t + frame).v - now.v)
    expect(changed).toBeLessThan(own + GLIDE_RATE * GLIDE_RATE * 190 * frame + 1)
  })

  it('drawn as keyframes from the offset to the place, the settle a little quicker than the glide', () => {
    const x = spring(-240, 0, GLIDE_RATE)
    const y = spring(96, 0, GLIDE_RATE)
    const seconds = springsDuration([x, y], GLIDE_RATE)
    expect(seconds).toBeGreaterThan(0.3)
    expect(seconds).toBeLessThan(0.9)
    const frames = glideFrames(x, y, GLIDE_RATE, seconds)
    expect(frames[0]).toEqual({ translate: '-240px 96px' })
    expect(frames[frames.length - 1]).toEqual({ translate: '0px 0px' })
    expect(springsDuration([spring(-240, 0, SETTLE_RATE)], SETTLE_RATE)).toBeLessThan(springsDuration([spring(-240, 0, GLIDE_RATE)], GLIDE_RATE))
    const widths = sizeFrames('width', spring(180, 0, GLIDE_RATE), 540, GLIDE_RATE, seconds)
    expect(widths[0]).toEqual({ width: '720px' })
    expect(widths[widths.length - 1]).toEqual({ width: '540px' })
    // at rest: nothing to draw
    expect(springsDuration([spring(0.2, 0, GLIDE_RATE)], GLIDE_RATE)).toBe(0)
  })
})
