import { describe, expect, it } from 'vitest'
import { measureHeader } from './garlandPaint'

describe('the top bar\'s garland', () => {
  it('hangs a bunch of bulbs every 36–82 px (owner: «более частой… мало лампочек»), none by the remote', () => {
    const remoteX = 700
    const layout = measureHeader(1280, remoteX)
    // before, a bunch every 52–112 px: 21 bulbs on this width; now 28
    expect(layout.bulbs.length).toBeGreaterThanOrEqual(26)
    expect(layout.bulbs.every((bulb) => Math.abs(bulb.x - (remoteX + 6)) > 14)).toBe(true)
  })
})
