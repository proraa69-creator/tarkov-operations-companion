/**
 * The motion of «Настроить блоки» on the PC Overview (owner, 27.11.2026: «Сделай максимально плавно… все блоки должны плавать
 * плавно. Меняться размеры должны плавно, ничего не должно дергаться»). A block that moves or changes its size follows a
 * critically damped spring: it slides to its place and stops there, never swinging past it (owner, 20.11.2026: «убери тряску
 * вообще»). A new place while it is still on its way takes it on from where it is, at the speed it has: no jump, no sudden start.
 *
 * Plain numbers only (offsets from the place, px; speeds, px/s; time, s); useOverviewEditor.ts draws them.
 */

/** An offset from the target and its speed at the start. */
export interface Spring {
  from: number
  velocity: number
}

/** Stiffness of the springs (1/s): about the old glide's 460 ms for a move across a block, the settle a little quicker. */
export const GLIDE_RATE = 17
export const SETTLE_RATE = 19
export const SIZE_RATE = 20

/** Close enough to stop: under half a pixel away and slower than this (px/s). */
const REST_OFFSET = 0.45
const REST_SPEED = 12
/** The longest a spring runs (s): a block thrown from far away still lands within it. */
const LONGEST = 1.6
/** Keyframes per second of a drawn spring: between them the browser goes in a straight line. */
const FRAMES_PER_SECOND = 120

/** Where the spring is `t` seconds after its start, and how fast it goes there: x(t) = (x0 + (v0 + ω·x0)·t)·e^(−ω·t). */
export function springAt(spring: Spring, rate: number, t: number): { x: number; v: number } {
  if (t <= 0) return { x: spring.from, v: spring.velocity }
  const b = spring.velocity + rate * spring.from
  const decay = Math.exp(-rate * t)
  return { x: (spring.from + b * t) * decay, v: (spring.velocity - rate * b * t) * decay }
}

/**
 * The speed a spring may start with: towards the target at most as fast as it would come by itself (faster would carry it past),
 * none at all when it is there already. Away from the target it keeps its speed: it turns round softly and comes back.
 */
export function calmVelocity(from: number, velocity: number, rate: number): number {
  if (!Number.isFinite(velocity)) return 0
  if (Math.abs(from) < REST_OFFSET) return 0
  if (from * velocity < 0 && Math.abs(velocity) > rate * Math.abs(from)) return -rate * from
  return velocity
}

/** A spring that starts at `from` with `velocity`, tamed so that it never passes its target. */
export const spring = (from: number, velocity: number, rate: number): Spring => ({ from, velocity: calmVelocity(from, velocity, rate) })

export const springResting = (spring: Spring) => Math.abs(spring.from) < REST_OFFSET && Math.abs(spring.velocity) < REST_SPEED

/** How long (s) the springs need until every one of them rests. */
export function springsDuration(springs: readonly Spring[], rate: number): number {
  if (springs.every(springResting)) return 0
  const step = 1 / 240
  for (let t = step; t < LONGEST; t += step) {
    if (springs.every((each) => {
      const { x, v } = springAt(each, rate, t)
      return Math.abs(x) < REST_OFFSET && Math.abs(v) < REST_SPEED
    })) return t
  }
  return LONGEST
}

/** The times (s) the springs are drawn at: the start, a frame every 1/120 s, and the end. */
export function springTimes(duration: number): number[] {
  const count = Math.max(1, Math.ceil(duration * FRAMES_PER_SECOND))
  return Array.from({ length: count + 1 }, (_, at) => (duration * at) / count)
}

/**
 * A move drawn as keyframes of `translate` (the compositor plays them, whatever the page does meanwhile). `translate`, not
 * `transform`: a block's scale (the lift's) is drawn inside it and does not stretch the way it goes.
 */
export function glideFrames(x: Spring, y: Spring, rate: number, duration: number): Keyframe[] {
  const times = springTimes(duration)
  return times.map((t, at) => {
    if (at === times.length - 1) return { translate: '0px 0px' }
    const dx = springAt(x, rate, t).x
    const dy = springAt(y, rate, t).x
    return { translate: `${round(dx)}px ${round(dy)}px` }
  })
}

/** A size drawn as keyframes of one property (`width`, `min-height`) around its new value `to`. */
export function sizeFrames(property: 'width' | 'minHeight', size: Spring, to: number, rate: number, duration: number): Keyframe[] {
  const times = springTimes(duration)
  return times.map((t, at) => ({ [property]: `${round(at === times.length - 1 ? to : to + springAt(size, rate, t).x)}px` }))
}

const round = (value: number) => Math.round(value * 100) / 100
