import { afterEach, describe, expect, it, vi } from 'vitest'
import type { GarlandSurface } from './garlandPaint'
import { createGarlandRunner } from './garlandRunner'
import { framePacer } from './lights'
import { createTreeRunner, type TreeFromRunner } from './treeRunner'

/** A 2D context that draws nothing: every call answers something gradient-like. */
const fakeContext = () => new Proxy({} as Record<string | symbol, unknown>, {
  get: (target, key) => (key in target ? target[key] : () => ({ addColorStop: () => {} })),
})
/** A canvas handed over to the drawing (OffscreenCanvas-like), with a context that draws nothing. */
const surface = () => ({ width: 0, height: 0, getContext: () => fakeContext() }) as unknown as GarlandSurface

/** Animation frames by hand: `tick` runs the ones asked for, `pending` counts them. */
function fakeClock() {
  let now = 1000
  let next = 1
  const asked = new Map<number, (now: number) => void>()
  return {
    clock: {
      now: () => now,
      timeOrigin: 0,
      frame: (callback: (now: number) => void) => { const id = next++; asked.set(id, callback); return id },
      cancel: (id: number) => { asked.delete(id) },
    },
    pending: () => asked.size,
    tick: (ms = 1000 / 60) => {
      now += ms
      const due = [...asked.values()]
      asked.clear()
      for (const callback of due) callback(now)
    },
  }
}

afterEach(() => { vi.unstubAllGlobals() })

describe('framePacer: about 60 frames a second, evenly, on any screen', () => {
  const drawn = (hz: number, refreshes: number) => {
    const pace = framePacer(60)
    let count = 0
    for (let n = 0; n < refreshes; n += 1) if (pace((n * 1000) / hz)) count += 1
    return count
  }
  it('every refresh at 60 Hz, every second at 120 and 144 Hz, every third at 165 Hz', () => {
    expect(drawn(60, 600)).toBe(600)
    expect(drawn(120, 1200)).toBeGreaterThanOrEqual(600)
    expect(drawn(120, 1200)).toBeLessThanOrEqual(612)
    expect(drawn(144, 1440)).toBeGreaterThanOrEqual(720)
    expect(drawn(144, 1440)).toBeLessThanOrEqual(732)
    expect(drawn(165, 1650)).toBeGreaterThanOrEqual(550)
    expect(drawn(165, 1650)).toBeLessThanOrEqual(570)
  })
})

describe('the garlands\' drawing asks for frames only while something moves', () => {
  it('lit bulbs: frames; switched off: none; the game in front: none; a hovered button: until its lights are out', () => {
    // the sprites and the wires' cache are painted on OffscreenCanvases, as in the garlands' thread
    vi.stubGlobal('OffscreenCanvas', class { width: number; height: number; constructor(width: number, height: number) { this.width = width; this.height = height } getContext() { return fakeContext() } })
    const { clock, pending, tick } = fakeClock()
    const run = createGarlandRunner(clock)
    run({ type: 'init', header: surface(), menu: surface(), dpr: 1, state: { on: false, mode: 0 }, running: true, timeOrigin: 0 })
    run({ type: 'header', width: 900, remoteX: 500 })
    run({ type: 'menu', rects: { width: 238, height: 600, left: 14, top: 20, right: 224, bottom: 60, leadY: -10, scrollTop: 0 } })
    expect(pending()).toBe(0)
    run({ type: 'state', state: { on: true, mode: 2 } })
    expect(pending()).toBe(1)
    tick()
    tick()
    expect(pending()).toBe(1)
    run({ type: 'running', running: false })
    expect(pending()).toBe(0)
    run({ type: 'running', running: true })
    expect(pending()).toBe(1)
    run({ type: 'state', state: { on: false, mode: 2 } })
    tick()
    expect(pending()).toBe(0)
    run({ type: 'glass-add', id: 1, surface: surface(), width: 210, height: 40, seed: 5 })
    expect(pending()).toBe(1)
    tick()
    run({ type: 'glass-leave', id: 1 })
    for (let n = 0; n < 30; n += 1) tick()
    expect(pending()).toBe(0)
  })
})

describe('the tree\'s drawing', () => {
  it('says why there is no tree when the canvas gives no WebGL, and nothing after', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const heard: TreeFromRunner[] = []
    const { clock, pending } = fakeClock()
    const run = createTreeRunner((message) => heard.push(message), clock)
    const canvas = { width: 300, height: 150, getContext: () => null, addEventListener: () => {}, removeEventListener: () => {} } as unknown as OffscreenCanvas
    run({ type: 'init', canvas, width: 300, height: 500, pixelRatio: 1, still: false, garland: { on: true, mode: 0 }, taken: [], running: true, timeOrigin: 0 })
    expect(heard).toEqual([expect.objectContaining({ type: 'failed', what: 'WebGL' })])
    run({ type: 'pointer', x: 10, y: 10 })
    run({ type: 'size', width: 320, height: 520, pixelRatio: 1 })
    expect(heard).toHaveLength(1)
    expect(pending()).toBe(0)
  })
})

