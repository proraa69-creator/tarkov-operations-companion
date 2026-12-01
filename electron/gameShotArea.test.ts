import { describe, expect, it } from 'vitest'
import { gameShotArea } from './gameShotArea'

describe('the quest scanner copies the game, not the display under the pointer', () => {
  // The game borderless on the left 2560×1440 monitor, the app on the right 1920×1080 one with the pointer over it.
  const game = { x: 0, y: 0, width: 2560, height: 1440 }
  const appDisplay = { x: 2560, y: 0, width: 1920, height: 1080 }

  it('takes the game’s window wherever the pointer is', () => {
    expect(gameShotArea(game, appDisplay)).toEqual(game)
  })

  it('takes a windowed game’s own area, not its whole display', () => {
    const windowed = { x: 200, y: 120, width: 1600, height: 900 }
    expect(gameShotArea(windowed, { x: 0, y: 0, width: 2560, height: 1440 })).toEqual(windowed)
  })

  it('falls back to the pointer’s display when the window was not found', () => {
    expect(gameShotArea(null, appDisplay)).toEqual(appDisplay)
    expect(gameShotArea({ x: 0, y: 0, width: 0, height: 0 }, appDisplay)).toEqual(appDisplay)
  })
})
