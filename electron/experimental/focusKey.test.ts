import { describe, expect, it } from 'vitest'
import { focusKeyStep } from './focusKey'

// Report 271 (owner, 01.12.2026): «нажал кнопку, нас перекинуло в приложение… нажал еще раз… обратно в игру»
describe('focusKeyStep', () => {
  it('brings the app forward from any other window', () => {
    expect(focusKeyStep({ appInFront: false, canGoBack: false })).toBe('to-app')
    expect(focusKeyStep({ appInFront: false, canGoBack: true })).toBe('to-app')
  })

  it('sends the player back to the window the key came from, and does nothing without one', () => {
    expect(focusKeyStep({ appInFront: true, canGoBack: true })).toBe('back')
    expect(focusKeyStep({ appInFront: true, canGoBack: false })).toBe('none')
  })
})
