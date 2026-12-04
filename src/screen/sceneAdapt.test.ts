import { describe, expect, it } from 'vitest'
import {
  analyzeFrame, autoBankFraction, autoBankStep, autoFull, autoMaxGain, autoTarget, AUTO_BALANCED, BANK_COUNT, cleanAuto, cleanZone, curveTables,
  daylightNow, DEFAULT_ZONE, evaluateCurve, INVENTORY_ROWS, inventoryFrom, inventoryOpen, isNeutralCurve, NEUTRAL_CURVE, SceneAdapter, SETTLE_FRAMES, type FrameStats,
} from './sceneAdapt'
import fixture from './fixtures/inventory-rows-20261204.json'
import quickSlots from './fixtures/quick-slots-rows-20261204.json'
import { BUILT_IN_PRESETS, cleanProfile, isNeutral, screenTables } from './screenCurve'

/** A flat BGRA frame of one grey. */
const flat = (value: number, width = 320, height = 180) => {
  const pixels = new Uint8Array(width * height * 4)
  for (let at = 0; at < pixels.length; at += 4) { pixels[at] = value; pixels[at + 1] = value; pixels[at + 2] = value; pixels[at + 3] = 255 }
  return pixels
}

const stats = (patch: Partial<FrameStats>): FrameStats => ({ p01: 0.01, shadow: 0.04, median: 0.06, highlight: 0.12, p99: 0.2, mean: 0.07, count: 1000, ...patch })

describe('scene adaptation (owner, 03.12.2026)', () => {
  it('measures a frame inside its zone: the HUD corners and the margins are not counted', () => {
    const width = 320, height = 180
    const pixels = flat(10, width, height)
    // a bright sky in the top 30 %: outside the default zone
    for (let y = 0; y < height * 0.25; y += 1) for (let x = 0; x < width; x += 1) pixels.fill(250, (y * width + x) * 4, (y * width + x) * 4 + 3)
    const found = analyzeFrame(pixels, width, height)!
    expect(found.median).toBeCloseTo(10 / 255, 2)
    expect(found.p99).toBeLessThan(0.1)
    const whole = analyzeFrame(pixels, width, height, { top: 0, bottom: 0, left: 0, right: 0 })!
    expect(whole.p99).toBeGreaterThan(0.9)
  })

  it('keeps the zone sensible: no side past 45 %, at least a fifth of the frame left', () => {
    expect(cleanZone({ top: 0.9, bottom: 0.9 })).toEqual({ top: 0.4, bottom: 0.4, left: 0.1, right: 0.1 })
    expect(cleanZone(null)).toEqual(DEFAULT_ZONE)
  })

  it('the curve keeps black black and white white, and never falls', () => {
    const full = autoFull(AUTO_BALANCED)
    expect(evaluateCurve(0, full)).toBeCloseTo(0, 2)
    expect(evaluateCurve(1, full)).toBeLessThanOrEqual(1)
    const table = curveTables(full).g
    for (let index = 1; index < 256; index += 1) expect(table[index]!).toBeGreaterThanOrEqual(table[index - 1]!)
    // the dark tones go up
    expect(table[12]!).toBeGreaterThan(12 / 255 * 1.5)
  })

  it('a dark frame lifts the shadows, a bright one leaves them', () => {
    const dark = autoTarget(stats({}), AUTO_BALANCED)
    const bright = autoTarget(stats({ shadow: 0.3, median: 0.45, highlight: 0.85, p99: 0.97, p01: 0.1 }), AUTO_BALANCED)
    expect(dark.gain!).toBeGreaterThan(1.5)
    expect(bright.gain).toBe(1)
    expect(isNeutralCurve(bright)).toBe(true)
  })

  it('night to day (owner, 03.12.2026): the gain falls as dawn comes, nothing outside in daylight', () => {
    // the game's Customs at 3:00, 6:00, 6:30, 7:00, 15:00 (E:/SPT-photo/presets/frames, garages)
    const series = [
      stats({ p01: 0.025, shadow: 0.031, median: 0.036, highlight: 0.07, p99: 0.12 }),
      stats({ p01: 0.028, shadow: 0.042, median: 0.051, highlight: 0.115, p99: 0.243 }),
      stats({ p01: 0.03, shadow: 0.053, median: 0.069, highlight: 0.295, p99: 0.512 }),
      stats({ p01: 0.037, shadow: 0.079, median: 0.11, highlight: 0.587, p99: 0.761 }),
      stats({ p01: 0.063, shadow: 0.141, median: 0.319, highlight: 0.723, p99: 0.839 }),
    ]
    const gains = series.map((frame) => autoTarget(frame, AUTO_BALANCED).gain!)
    for (let index = 1; index < gains.length; index += 1) expect(gains[index]!).toBeLessThanOrEqual(gains[index - 1]!)
    expect(gains[0]).toBeGreaterThan(5)
    expect(gains[4]).toBe(1)
    // never past the preset's own limit, and the colours stay: every channel alike
    expect(autoTarget(stats({ median: 0.01, p01: 0.005 }), AUTO_BALANCED).gain).toBeCloseTo(autoMaxGain(AUTO_BALANCED), 5)
    const tables = curveTables(autoTarget(series[0]!, AUTO_BALANCED))
    expect(Array.from(tables.r)).toEqual(Array.from(tables.b))
    expect(tables.r[255]).toBeLessThanOrEqual(1)
  })

  it('daylight has a gap so it does not flicker', () => {
    expect(daylightNow(stats({ median: 0.2 }), false)).toBe(true)
    expect(daylightNow(stats({ median: 0.15 }), true)).toBe(true)
    expect(daylightNow(stats({ median: 0.1, shadow: 0.05 }), true)).toBe(false)
  })

  it('moves smoothly, and «Не менять днём» fades an ordinary preset out in daylight', () => {
    const adapter = new SceneAdapter()
    const options = { auto: null, daylightOff: true }
    adapter.reset(options)
    adapter.push(stats({}), options)
    expect(adapter.strength).toBe(1)
    // daylight held for a moment (one frame of it is not the scene)
    adapter.push(stats({ median: 0.3, shadow: 0.2 }), options)
    expect(adapter.strengthTarget).toBe(1)
    adapter.push(stats({ median: 0.3, shadow: 0.2 }), options)
    expect(adapter.strengthTarget).toBe(0)
    adapter.step(0.1, options)
    expect(adapter.strength).toBeGreaterThan(0)
    expect(adapter.strength).toBeLessThan(1)
    for (let i = 0; i < 40; i += 1) adapter.step(0.1, options)
    expect(adapter.strength).toBeLessThan(0.01)
  })

  it('the first frame after switching on is shown at once, then the scene is followed smoothly (owner, 03.12.2026: «переключалось все быстро»)', () => {
    const adapter = new SceneAdapter()
    const options = { auto: AUTO_BALANCED, daylightOff: false }
    adapter.reset(options)
    adapter.push(stats({ shadow: 0.3, median: 0.45, highlight: 0.85, p99: 0.97, p01: 0.1 }), options)
    expect(adapter.current).toEqual(adapter.target)
    adapter.push(stats({}), options)
    adapter.push(stats({}), options)
    expect(adapter.current.gain!).toBeLessThan(adapter.target.gain!)
  })

  it('one frame or two of another scene change nothing; the scene held does (a player, 04.12.2026: «то темнеет, то светлеет»)', () => {
    const adapter = new SceneAdapter()
    const options = { auto: AUTO_BALANCED, daylightOff: false }
    adapter.reset(options)
    for (let i = 0; i < SETTLE_FRAMES; i += 1) adapter.push(stats({}), options)
    const night = adapter.target
    // a look at the sky, a flash: back to the dark at once
    adapter.push(stats({ shadow: 0.3, median: 0.45, highlight: 0.85, p99: 0.97, p01: 0.1 }), options)
    adapter.push(stats({ shadow: 0.3, median: 0.45, highlight: 0.85, p99: 0.97, p01: 0.1 }), options)
    adapter.push(stats({}), options)
    expect(adapter.target).toBe(night)
    // out into the light and staying there
    for (let i = 0; i < 3; i += 1) adapter.push(stats({ shadow: 0.3, median: 0.45, highlight: 0.85, p99: 0.97, p01: 0.1 }), options)
    expect(adapter.target).not.toBe(night)
    expect(adapter.target.gain!).toBeLessThan(night.gain!)
  })

  it('a small change of the scene changes nothing (the dead band)', () => {
    const adapter = new SceneAdapter()
    const options = { auto: AUTO_BALANCED, daylightOff: false }
    adapter.reset(options)
    adapter.push(stats({}), options)
    const target = adapter.target
    adapter.push(stats({ shadow: 0.045 }), options)
    expect(adapter.target).toBe(target)
  })

  it('sees the inventory: the lit tab along the top and no bottom bar of the menus', () => {
    const width = 640, height = 360
    const pixels = flat(20, width, height)
    // one lit tab at the left of the top bar
    const paint = (frame: Uint8Array, x0: number, x1: number, y0: number, y1: number, every = 1) => {
      for (let y = Math.round(height * y0); y < height * y1; y += 1) for (let x = Math.round(width * x0); x < width * x1; x += every) frame.fill(220, (y * width + x) * 4, (y * width + x) * 4 + 3)
    }
    paint(pixels, 0.01, 0.08, 0.011, 0.038)
    // without «Назад» at the top right it is not the inventory (the quick slots light one too)
    expect(inventoryOpen(pixels, width, height)).toBe(false)
    paint(pixels, 0.912, 0.955, 0.011, 0.034, 4)
    expect(inventoryOpen(pixels, width, height)).toBe(true)
    expect(inventoryOpen(flat(20, width, height), width, height)).toBe(false)
    // a lamp at the top edge of a dark room at night is not a tab: it reaches the edge of the screen
    const lamp = flat(20, width, height)
    for (let y = 0; y < height * 0.05; y += 1) for (let x = Math.round(width * 0.01); x < width * 0.08; x += 1) lamp.fill(220, (y * width + x) * 4, (y * width + x) * 4 + 3)
    expect(inventoryOpen(lamp, width, height)).toBe(false)
  })

  it('sees the inventory on the owner screenshot of a raid (04.12.2026), and not once it is gone', () => {
    expect(fixture.rows).toEqual(INVENTORY_ROWS)
    const rgb = Buffer.from(fixture.rgb, 'base64')
    const read = (data: Uint8Array) => (x: number, y: number): [number, number, number] => {
      const row = fixture.rows.indexOf(y)
      const at = (row * fixture.columns + Math.min(fixture.columns - 1, Math.floor(x * fixture.columns))) * 3
      return [data[at]! / 255, data[at + 1]! / 255, data[at + 2]! / 255]
    }
    expect(inventoryFrom(read(rgb))).toBe(true)
    // the same frame with the tab bar dimmed to the raid behind it: no inventory
    expect(inventoryFrom(read(Uint8Array.from(rgb, (value) => Math.round(value * 0.3))))).toBe(false)
  })

  it('the quick slots along the top in a raid are not the inventory (owner, 04.12.2026: the preset went off)', () => {
    const rgb = Buffer.from(quickSlots.rgb, 'base64')
    expect(inventoryFrom((x, y) => {
      const at = (quickSlots.rows.indexOf(y) * quickSlots.columns + Math.min(quickSlots.columns - 1, Math.floor(x * quickSlots.columns))) * 3
      return [rgb[at]! / 255, rgb[at + 1]! / 255, rgb[at + 2]! / 255]
    })).toBe(false)
  })

  it('the HDR bank goes from the game as it is to the preset in full', () => {
    expect(isNeutralCurve(autoBankStep(AUTO_BALANCED, 0))).toBe(true)
    expect(autoBankStep(AUTO_BALANCED, BANK_COUNT - 1).gain).toBeCloseTo(autoFull(AUTO_BALANCED).gain!, 5)
    expect(autoBankFraction(NEUTRAL_CURVE, AUTO_BALANCED)).toBe(0)
    expect(autoBankFraction(autoBankStep(AUTO_BALANCED, 20), AUTO_BALANCED) * (BANK_COUNT - 1)).toBeCloseTo(20, 0)
  })

  it('an «Авто» preset is a preset like the others: kept, cleaned, never neutral', () => {
    const auto = BUILT_IN_PRESETS.find((preset) => preset.id === 'builtin-auto-balanced')!
    expect(isNeutral(auto)).toBe(false)
    expect(cleanProfile({ ...auto, auto: { ...auto.auto, lift: 500 } })!.auto!.lift).toBe(100)
    expect(cleanAuto({})).toEqual(AUTO_BALANCED)
    // with a bright frame it does almost nothing, with a dark one it lifts
    const bright = screenTables(auto, stats({ shadow: 0.3, median: 0.45, highlight: 0.85, p99: 0.97, p01: 0.1 })).g
    const dark = screenTables(auto, stats({})).g
    expect(dark[10]!).toBeGreaterThan(bright[10]!)
  })
})
