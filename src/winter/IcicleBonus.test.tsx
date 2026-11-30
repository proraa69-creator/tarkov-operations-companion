import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'

const sync = vi.hoisted(() => ({ refresh: vi.fn(async () => null), inbox: vi.fn(async () => undefined), preview: false }))
vi.mock('../newYear/newYear', () => ({ get NEW_YEAR_PREVIEW() { return sync.preview } }))
vi.mock('../sync/serverSync', () => ({
  useServerAccount: () => ({ status: { signedIn: true, online: true, email: 'player@example.com' } }),
  refreshServerStatus: sync.refresh,
}))
vi.mock('../notices/noticeInbox', () => ({ loadInbox: sync.inbox, noticeImage: async () => null }))

import { IcicleBonus } from './IcicleBonus'
import { ICICLE_BONUS_PATH } from '../shared/icicleBonus'
import { ICICLES_CLEARED_EVENT } from './winter'

function desktop(answer: () => Promise<unknown>) {
  const serviceRequest = vi.fn(async () => answer())
  Object.assign(window, { tarkovDesktop: { serviceRequest } })
  return serviceRequest
}
const sweep = () => act(async () => { window.dispatchEvent(new Event(ICICLES_CLEARED_EVENT)); await Promise.resolve() })

afterEach(() => {
  cleanup()
  Reflect.deleteProperty(window, 'tarkovDesktop')
  localStorage.clear()
  sync.refresh.mockClear()
  sync.inbox.mockClear()
  sync.preview = false
})

describe('the icicles\' Easter egg (owner, 26.11.2026: «Один раз на один аккаунт, все»)', () => {
  it('asks the server for the day once every icicle is knocked off, and shows its window at once', async () => {
    const request = desktop(async () => ({ granted: true, days: 1 }))
    render(<IcicleBonus />)
    await sweep()
    expect(request).toHaveBeenCalledTimes(1)
    expect(request).toHaveBeenCalledWith('POST', ICICLE_BONUS_PATH)
    expect(sync.inbox).toHaveBeenCalledTimes(1)
    expect(sync.refresh).toHaveBeenCalledTimes(1)
    // another sweep asks nothing more
    await sweep()
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('stays quiet when the account had it already', async () => {
    const request = desktop(async () => ({ granted: false, days: 0 }))
    render(<IcicleBonus />)
    await sweep()
    expect(request).toHaveBeenCalledTimes(1)
    expect(sync.inbox).not.toHaveBeenCalled()
    await sweep()
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('the test build against a server without the bonus: its window once per account, never again', async () => {
    sync.preview = true
    desktop(async () => { throw new Error('Сервис недоступен: 404') })
    render(<IcicleBonus />)
    await sweep()
    expect(document.body.textContent).toContain('Хорошая работа!')
    cleanup()
    render(<IcicleBonus />)
    await sweep()
    await sweep()
    expect(document.body.textContent).not.toContain('Хорошая работа!')
  })

  it('asks again on a later sweep when the server could not answer', async () => {
    const request = desktop(async () => { throw new Error('Сервис недоступен: 404') })
    render(<IcicleBonus />)
    await sweep()
    await sweep()
    expect(request).toHaveBeenCalledTimes(2)
    expect(sync.inbox).not.toHaveBeenCalled()
  })
})
