import { describe, expect, it } from 'vitest'
import { focusKeyStep } from './focusKey'

// Report 271 (owner, 01.12.2026): «нажал кнопку, нас перекинуло в приложение… нажал еще раз… обратно в игру»; and from any window:
// «если запущена не игра, а браузер или приложение RaidOS… должна открываться игра. Если я в игре… приложение»
describe('focusKeyStep', () => {
  it('from the game to the app', () => {
    expect(focusKeyStep({ appInFront: false, gameInFront: true, gameRunning: true, canGoBack: false })).toBe('to-app')
  })

  it('from the app or any other window to the game while it runs, however the player left it', () => {
    expect(focusKeyStep({ appInFront: true, gameInFront: false, gameRunning: true, canGoBack: false })).toBe('to-game')
    expect(focusKeyStep({ appInFront: false, gameInFront: false, gameRunning: true, canGoBack: false })).toBe('to-game')
  })

  it('no game: to the app, and from it back to the window the key came from', () => {
    expect(focusKeyStep({ appInFront: false, gameInFront: false, gameRunning: false, canGoBack: false })).toBe('to-app')
    expect(focusKeyStep({ appInFront: true, gameInFront: false, gameRunning: false, canGoBack: true })).toBe('back')
    expect(focusKeyStep({ appInFront: true, gameInFront: false, gameRunning: false, canGoBack: false })).toBe('none')
  })
})
