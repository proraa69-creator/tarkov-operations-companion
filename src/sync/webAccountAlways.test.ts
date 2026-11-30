import { describe, expect, it } from 'vitest'
import { alwaysUseWebAccount, usesWebAccount } from './serverSync'

// Owner, 30.11.2026, the Mac admin app: «в чате я не могу загрузить скриншоты. У меня пишет: скриншот недоступен». Its
// window is wide and not a phone, so nothing let the chat's screenshots reach the server.
describe('the standalone admin app talks to the server at any width', () => {
  it('a wide window that is neither the phone nor the PC shell uses the web account once the admin app says so', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1512 })
    expect(usesWebAccount()).toBe(false)
    alwaysUseWebAccount()
    expect(usesWebAccount()).toBe(true)
  })
})
