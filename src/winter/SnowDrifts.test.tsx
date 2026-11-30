import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'

vi.mock('../app/appActivity', () => ({ isAppActive: () => true }))

import { SnowDrifts } from './SnowDrifts'
import { driftFill, resetDriftsForTests } from './driftState'
import { currentCatchers, landed, meltSnow, resetSnowLink, snowDepth } from './snowLink'

/** A page with blocks where the test says they are (jsdom lays nothing out). */
function page(boxes: Array<{ left: number; top: number; width: number; height: number }>) {
  const content = document.createElement('main')
  content.className = 'content'
  document.body.appendChild(content)
  return boxes.map((box) => {
    const block = document.createElement('section')
    block.className = 'panel'
    block.getBoundingClientRect = () => ({ ...box, right: box.left + box.width, bottom: box.top + box.height, x: box.left, y: box.top, toJSON: () => ({}) })
    content.appendChild(block)
    return block
  })
}
const drifts = () => Array.from(document.querySelectorAll<HTMLElement>('.winter-drift'))
/** The snow lies in patches (owner, 30.11.2026: «только там, где он упал»): the deepest place between `from` and `to` on the line `top`. */
function deepest(from: number, to: number, top: number) {
  let best = from
  for (let x = from; x <= to; x += 1) if (snowDepth(x, top) > snowDepth(best, top)) best = x
  return best
}
const snowOf = (drift: HTMLElement) => Number(drift.dataset.snow ?? 0)

// the same unevenness every run: where the patches of snow lie is the drift's own chance (SnowDrifts.tsx patchOf)
beforeEach(() => {
  vi.useFakeTimers(); resetDriftsForTests(); resetSnowLink()
  let seed = 31337
  vi.spyOn(Math, 'random').mockImplementation(() => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646 })
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); document.body.innerHTML = '' })

describe('snow settling on the blocks (owner, 26.11.2026: «со временем начинает заметать все верхушки блоков… при любой раскладке»)', () => {
  it('lays a drift on the flat of every block\'s top, its foot on the top line, and tells the falling snow where the tops are', () => {
    page([{ left: 260, top: 180, width: 230, height: 160 }, { left: 600, top: 180, width: 230, height: 160 }])
    render(<SnowDrifts kind="steady" />)
    expect(drifts()).toHaveLength(2)
    const one = drifts()[0]!
    expect(one.style.left).toBe('260px')
    expect(parseFloat(one.style.top) + parseFloat(one.style.height) - 7).toBe(180)
    const catchers = currentCatchers()
    expect(catchers).toHaveLength(2)
    expect(catchers[0]).toMatchObject({ left: 260, top: 179 })
  })

  it('lays snow on the topmost blocks only, none on a block under another, none in the gaps (owner, 27.11.2026: «снег будет только на них… На остальных блоках не надо»)', async () => {
    // two side by side on top, a wide one under both, one more on top far right
    page([{ left: 260, top: 180, width: 230, height: 160 }, { left: 510, top: 180, width: 230, height: 160 }, { left: 260, top: 356, width: 480, height: 160 }, { left: 800, top: 180, width: 200, height: 330 }])
    render(<SnowDrifts kind="steady" />)
    expect(drifts()).toHaveLength(3)
    expect(drifts().map((drift) => parseFloat(drift.style.top) + parseFloat(drift.style.height) - 7)).toEqual([180, 180, 180])
    // the near flakes land on those tops only
    expect(currentCatchers().every((one) => one.top === 179)).toBe(true)
    expect(document.querySelector('.winter-gap-snow')).toBeNull()
    expect(snowDepth(500, 356)).toBe(0)
  })

  it('lays the snow in patches where it fell, never as a strip along the whole top (owner, 30.11.2026: «таких полосок быть не должно… Только там, где он упал»)', async () => {
    page([{ left: 260, top: 180, width: 400, height: 160 }])
    render(<SnowDrifts kind="steady" />)
    const bare = () => { let none = 0; for (let x = 262; x < 658; x += 3) if (snowDepth(x, 180) <= 0.35) none += 1; return none / 132 }
    // a little snow: on a few places only
    await act(async () => { vi.advanceTimersByTime(4 * 60_000) })
    expect(bare()).toBeGreaterThan(0.35)
    // much snow: more of the top, still not all of it in one strip
    await act(async () => { vi.advanceTimersByTime(60 * 60_000) })
    expect(bare()).toBeLessThan(0.75)
    expect(bare()).toBeGreaterThan(0.05)
  })

  it('keeps the layer middling: never higher than 20 px, however long it snows (owner: «должны быть границы по высоте»)', async () => {
    page([{ left: 260, top: 180, width: 400, height: 160 }])
    render(<SnowDrifts kind="steady" />)
    const id = currentCatchers()[0]!.id
    await act(async () => {
      vi.advanceTimersByTime(25 * 60_000)
      landed(Array.from({ length: 400 }, (_, k) => [id, (k % 40) / 40, 4] as [number, number, number]))
      vi.advanceTimersByTime(200)
    })
    let most = 0
    for (let x = 262; x < 660; x += 3) most = Math.max(most, snowDepth(x, 180))
    expect(most).toBeGreaterThan(8)
    expect(most).toBeLessThanOrEqual(20)
  }, 20_000)

  it('keeps the snow of each block when the snow goes and comes back (owner: «перехожу обратно, снег остается такой, как и был»)', async () => {
    page([{ left: 260, top: 180, width: 300, height: 160 }])
    const view = render(<SnowDrifts kind="steady" />)
    await act(async () => { vi.advanceTimersByTime(40 * 60_000) })
    const before = snowOf(drifts()[0]!)
    expect(before).toBeGreaterThan(100)
    view.unmount()
    expect(drifts()).toHaveLength(0)
    render(<SnowDrifts kind="none" />)
    await act(async () => { vi.advanceTimersByTime(200) })
    expect(Math.abs(snowOf(drifts()[0]!) - before) / before).toBeLessThan(0.01)
  })

  it('sweeps the snow away where the cursor goes through it, the way it moves (owner: «провел мышкой, убрал снег, сошкрябал… и кнопку видно»)', async () => {
    page([{ left: 260, top: 180, width: 300, height: 160 }])
    render(<SnowDrifts kind="steady" />)
    await act(async () => { vi.advanceTimersByTime(40 * 60_000) })
    const spot = deepest(330, 490, 180)
    const before = snowDepth(spot, 180)
    expect(before).toBeGreaterThan(3)
    await act(async () => {
      for (let x = spot - 40; x <= spot + 40; x += 4) window.dispatchEvent(new MouseEvent('pointermove', { clientX: x, clientY: 178 }))
      vi.advanceTimersByTime(200)
    })
    expect(snowDepth(spot, 180)).toBeLessThan(before / 2)
  })

  it('shoves the snow ahead of the cursor, none of it lost (owner, 27.11.2026: «снег должен не исчезать… сталкивать. Влево, вправо»)', async () => {
    page([{ left: 100, top: 180, width: 700, height: 160 }])
    render(<SnowDrifts kind="steady" />)
    await act(async () => { vi.advanceTimersByTime(40 * 60_000) })
    // all the snow lying on the block, sample by sample (3 px each)
    const lying = () => { let sum = 0; for (let x = 101; x < 800; x += 3) sum += snowDepth(x, 180) * 3; return sum }
    const total = lying()
    expect(total).toBeGreaterThan(1000)
    // through a patch of snow (it lies in patches), low
    const spot = deepest(300, 600, 180)
    const ahead = snowDepth(spot + 90, 180)
    await act(async () => {
      // right, through the middle of the patch, low
      for (let x = spot - 50; x <= spot + 50; x += 4) window.dispatchEvent(new MouseEvent('pointermove', { clientX: x, clientY: 176 }))
      vi.advanceTimersByTime(200)
    })
    expect(snowDepth(spot, 180)).toBeLessThan(4)
    // heaped up ahead of where it went
    expect(Math.max(snowDepth(spot + 60, 180), snowDepth(spot + 70, 180), snowDepth(spot + 80, 180), snowDepth(spot + 90, 180))).toBeGreaterThan(ahead)
    expect(Math.abs(lying() - total) / total).toBeLessThan(0.03)
    // and back to the left: it goes that way
    const leftAhead = snowDepth(spot - 90, 180)
    await act(async () => {
      for (let x = spot + 10; x >= spot - 50; x -= 4) window.dispatchEvent(new MouseEvent('pointermove', { clientX: x, clientY: 176 }))
      vi.advanceTimersByTime(200)
    })
    expect(Math.max(snowDepth(spot - 90, 180), snowDepth(spot - 80, 180), snowDepth(spot - 70, 180))).toBeGreaterThan(leftAhead)
    expect(Math.abs(lying() - total) / total).toBeLessThan(0.03)
  })

  it('melts the snow where the drops of the thaw fall, nowhere else (owner: «если под сосулькой есть снег, то вода капает, и снег тает»)', async () => {
    page([{ left: 260, top: 180, width: 300, height: 160 }])
    render(<SnowDrifts kind="steady" />)
    await act(async () => { vi.advanceTimersByTime(40 * 60_000) })
    const spot = deepest(330, 490, 180)
    const before = snowDepth(spot, 180)
    const side = spot > 410 ? spot - 70 : spot + 70
    const aside = snowDepth(side, 180)
    expect(before).toBeGreaterThan(2)
    const total = snowOf(drifts()[0]!)
    await act(async () => { for (let k = 0; k < 40; k += 1) meltSnow(spot, 180); vi.advanceTimersByTime(200) })
    expect(snowDepth(spot, 180)).toBeLessThan(before - 1.5)
    expect(snowDepth(side, 180)).toBeCloseTo(aside, 1)
    expect(snowOf(drifts()[0]!)).toBeLessThan(total)
    // no snow under another block's line: nothing to melt, nothing to stop the drop
    expect(snowDepth(400, 500)).toBe(0)
  })

  it('goes with its block at once while the blocks are arranged, thrown off by a jerk, falling off a block no longer on top (owner, 27.11.2026: «снег стоит на месте… с задержкой 3-4 секунды… у него должна быть физика»)', async () => {
    const [block] = page([{ left: 260, top: 180, width: 300, height: 160 }])
    render(<SnowDrifts kind="steady" />)
    await act(async () => { vi.advanceTimersByTime(40 * 60_000) })
    const drift = drifts()[0]!
    const lying = () => { let sum = 0; for (let x = 262; x < 900; x += 3) sum += snowDepth(x, block!.getBoundingClientRect().top) * 3; return sum }
    const before = lying()
    expect(before).toBeGreaterThan(500)
    document.querySelector('main.content')!.classList.add('overview-editing')
    const at = (left: number, top: number) => { block!.getBoundingClientRect = () => ({ left, top, width: 300, height: 160, right: left + 300, bottom: top + 160, x: left, y: top, toJSON: () => ({}) }) }
    // carried slowly: the snow goes along, a frame behind at most, none thrown off
    for (let k = 1; k <= 20; k += 1) { at(260 + k * 2, 180 + k); await act(async () => { vi.advanceTimersByTime(16) }) }
    await act(async () => { vi.advanceTimersByTime(32) })
    expect(parseFloat(drift.style.left)).toBe(260 + 20 * 2)
    expect(Math.abs(lying() - before) / before).toBeLessThan(0.02)
    expect(document.querySelectorAll('.winter-drift-crumb')).toHaveLength(0)
    // jerked hard aside: some of it flies off
    for (let k = 1; k <= 6; k += 1) { at(300 + k * 60, 200); await act(async () => { vi.advanceTimersByTime(16) }) }
    await act(async () => { vi.advanceTimersByTime(32) })
    expect(lying()).toBeLessThan(before * 0.95)
    expect(document.querySelectorAll('.winter-drift-crumb').length).toBeGreaterThan(0)
    // another block set above it: it is no longer on top, its snow falls off
    const above = document.createElement('section')
    above.className = 'panel'
    above.getBoundingClientRect = () => ({ left: 600, top: 20, width: 300, height: 150, right: 900, bottom: 170, x: 600, y: 20, toJSON: () => ({}) })
    document.querySelector('main.content')!.appendChild(above)
    await act(async () => { vi.advanceTimersByTime(600) })
    expect(drifts().some((one) => one === drift)).toBe(false)
    document.querySelector('main.content')!.classList.remove('overview-editing')
  })

  it('heaps up the snow where the near flakes landed', async () => {
    page([{ left: 260, top: 180, width: 300, height: 160 }])
    render(<SnowDrifts kind="steady" />)
    const id = currentCatchers()[0]!.id
    await act(async () => { landed(Array.from({ length: 12 }, () => [id, 0.3, 3] as [number, number, number])); vi.advanceTimersByTime(200) })
    expect(snowOf(drifts()[0]!)).toBeGreaterThan(50)
  })

  it('grows from the snow at large while it snows, and follows the blocks to a new layout', async () => {
    const blocks = page([{ left: 260, top: 180, width: 230, height: 160 }, { left: 520, top: 180, width: 230, height: 160 }])
    render(<SnowDrifts kind="steady" />)
    await act(async () => { vi.advanceTimersByTime(40 * 60_000) })
    expect(driftFill()).toBeGreaterThan(0.9)
    expect(drifts().every((drift) => snowOf(drift) > 100)).toBe(true)
    // the second block moves under the first one, the first one goes
    blocks[1]!.getBoundingClientRect = () => ({ left: 260, top: 400, width: 500, height: 200, right: 760, bottom: 600, x: 260, y: 400, toJSON: () => ({}) })
    blocks[0]!.remove()
    await act(async () => { await Promise.resolve(); vi.advanceTimersByTime(700) })
    expect(drifts()).toHaveLength(1)
    expect(parseFloat(drifts()[0]!.style.width)).toBeGreaterThan(490)
  })

  it('does not grow while nothing falls, and goes with the snow scheme', async () => {
    page([{ left: 260, top: 180, width: 230, height: 160 }])
    const view = render(<SnowDrifts kind="none" />)
    await act(async () => { vi.advanceTimersByTime(5 * 60_000) })
    expect(driftFill()).toBe(0)
    view.unmount()
    expect(drifts()).toHaveLength(0)
    expect(currentCatchers()).toHaveLength(0)
  })
})
