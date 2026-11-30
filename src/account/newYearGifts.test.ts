import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'

const state = vi.hoisted(() => ({
  account: 'https://raidos.example|e:player@example.com' as string | null,
  refresh: vi.fn(async () => null),
  reload: vi.fn(async () => {}),
}))
vi.mock('../sync/serverSync', () => ({
  accountIdentity: () => state.account,
  cleanIpcError: (error: unknown) => (error instanceof Error ? error.message : String(error)).replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/, ''),
  refreshServerStatus: state.refresh,
  useServerStatus: () => (state.account ? { signedIn: true, online: true } : null),
  usesWebAccount: () => false,
}))
vi.mock('../notices/noticeInbox', () => ({ reloadInbox: state.reload }))

import { claimNewYearGift, loadNewYearGifts, resetNewYearGifts, useNewYearGiftsTaken } from './newYearGifts'

const KEY = 'raidos-new-year-gifts:https://raidos.example|e:player@example.com'

/** The desktop gateway answering `answer` for the claim and `gifts` for the list. */
function desktop(answer: () => Promise<unknown>, gifts: unknown = { gifts: [] }) {
  const serviceRequest = vi.fn(async (method: string) => (method === 'GET' ? (typeof gifts === 'function' ? (gifts as () => unknown)() : gifts) : answer()))
  Object.assign(window, { tarkovDesktop: { serviceRequest } })
  return serviceRequest
}
const claims = (request: ReturnType<typeof desktop>) => request.mock.calls.filter(([method]) => method === 'POST').length

afterEach(() => {
  Reflect.deleteProperty(window, 'tarkovDesktop')
  state.account = 'https://raidos.example|e:player@example.com'
  state.refresh.mockClear()
  state.reload.mockClear()
  resetNewYearGifts()
  localStorage.clear()
})

// Owner, 26.11.2026, 27.11.2026 and 30.11.2026: a click on a gift on the tree or under it gives its days, once per account,
// and a taken gift is gone for good.
describe('the New Year gifts on the tree', () => {
  it('granted: the popup and the new end of the subscription are asked for at once, and the gift counts as taken on this device', async () => {
    const request = desktop(async () => ({ status: 'granted', gift: 'ration', days: 2, paidUntil: '2026-12-05T12:00:00.000Z' }), { gifts: [{ gift: 'bitcoin', days: 1, claimedAt: '2026-12-01T12:00:00.000Z' }, { gift: 'tree' }, { gift: 'moonshine' }] })
    const hook = renderHook(() => useNewYearGiftsTaken())
    await waitFor(() => expect(hook.result.current).toEqual(new Set(['bitcoin'])))

    let result: Awaited<ReturnType<typeof claimNewYearGift>> | undefined
    await act(async () => { result = await claimNewYearGift('ration') })
    expect(result).toEqual({ status: 'granted', days: 2, paidUntil: '2026-12-05T12:00:00.000Z' })
    expect(request).toHaveBeenCalledWith('POST', '/v1/me/new-year-gifts/ration')
    expect(state.reload).toHaveBeenCalledTimes(1)
    expect(state.refresh).toHaveBeenCalledTimes(1)
    expect(hook.result.current).toEqual(new Set(['bitcoin', 'ration']))
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual(['bitcoin', 'ration'])
  })

  it('the owner\'s test brings the popup and takes the gift once; lifetime access takes it without a popup', async () => {
    desktop(async () => ({ status: 'granted', gift: 'ledx', days: 1, test: true }))
    expect(await claimNewYearGift('ledx')).toEqual({ status: 'granted', days: 1, test: true })
    expect(state.reload).toHaveBeenCalledTimes(1)
    const hook = renderHook(() => useNewYearGiftsTaken())
    await waitFor(() => expect(hook.result.current).toEqual(new Set(['ledx'])))

    desktop(async () => ({ status: 'granted', gift: 'ration', days: 0, lifetime: true }))
    await act(async () => { expect(await claimNewYearGift('ration')).toEqual({ status: 'granted', days: 0, lifetime: true }) })
    expect(state.reload).toHaveBeenCalledTimes(1)
    expect(hook.result.current).toEqual(new Set(['ledx', 'ration']))
  })

  it('«already», by this account or by another one on this device: gone for this account, and never asked for again', async () => {
    let answer: unknown = { status: 'already', gift: 'ledx' }
    const request = desktop(async () => answer)
    const hook = renderHook(() => useNewYearGiftsTaken())
    await waitFor(() => expect(hook.result.current).toEqual(new Set()))
    await act(async () => { expect(await claimNewYearGift('ledx')).toEqual({ status: 'already' }) })
    expect(hook.result.current).toEqual(new Set(['ledx']))
    answer = { status: 'already', gift: 'bitcoin', device: true }
    await act(async () => { expect(await claimNewYearGift('bitcoin')).toEqual({ status: 'already', device: true }) })
    expect(hook.result.current).toEqual(new Set(['ledx', 'bitcoin']))
    expect(claims(request)).toBe(2)
    // a click on them again sends nothing: the server would only count another refusal
    answer = { status: 'granted', gift: 'ledx', days: 1 }
    expect(await claimNewYearGift('ledx')).toEqual({ status: 'already' })
    expect(await claimNewYearGift('bitcoin')).toEqual({ status: 'already' })
    expect(claims(request)).toBe(2)
    expect(state.reload).not.toHaveBeenCalled()
  })

  it('not yet, over, and an answer it does not know: nothing taken', async () => {
    let answer: unknown = { status: 'not-yet', gift: 'ration', from: '2026-11-30T10:00:00.000Z' }
    desktop(async () => answer)
    expect(await claimNewYearGift('ration')).toEqual({ status: 'not-yet', from: '2026-11-30T10:00:00.000Z' })
    answer = { status: 'over', gift: 'ration', until: '2027-01-15T12:00:00.000Z' }
    expect(await claimNewYearGift('ration')).toEqual({ status: 'over' })
    for (const odd of [{ status: 'granted', days: -1 }, { status: 'not-yet' }, { ok: true }, 'granted']) {
      answer = odd
      expect(await claimNewYearGift('ration')).toEqual({ status: 'failed' })
    }
    expect(localStorage.getItem(KEY)).toBeNull()
    expect(state.reload).not.toHaveBeenCalled()
    expect(state.refresh).not.toHaveBeenCalled()
  })

  it('a second click while the claim is on its way sends nothing more and gets the same answer', async () => {
    let answer: (value: unknown) => void = () => {}
    const request = desktop(() => new Promise((resolve) => { answer = resolve }))
    const first = claimNewYearGift('bitcoin')
    const second = claimNewYearGift('bitcoin')
    await waitFor(() => expect(claims(request)).toBe(1))
    answer({ status: 'granted', gift: 'bitcoin', days: 1 })
    expect(await first).toEqual({ status: 'granted', days: 1 })
    expect(await second).toEqual({ status: 'granted', days: 1 })
    expect(claims(request)).toBe(1)
  })

  it('an offline restart keeps what was taken on this device; the server\'s list adds to it and takes nothing away', async () => {
    localStorage.setItem(KEY, JSON.stringify(['bitcoin', 'chain']))
    let list: unknown = null
    const request = desktop(async () => ({ status: 'granted', gift: 'ledx', days: 1 }), () => { if (list === null) throw new Error('Сервер недоступен'); return list })
    const hook = renderHook(() => useNewYearGiftsTaken())
    await waitFor(() => expect(hook.result.current).toEqual(new Set(['bitcoin'])))
    // offline: the bitcoin is not asked for
    expect(await claimNewYearGift('bitcoin')).toEqual({ status: 'already' })
    expect(claims(request)).toBe(0)
    // back online: the server knows the ration (another device of the account); the bitcoin stays gone here
    list = { gifts: [{ gift: 'ration', days: 2 }] }
    await act(async () => { expect(await loadNewYearGifts()).toEqual(['ration']) })
    expect(hook.result.current).toEqual(new Set(['bitcoin', 'ration']))
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual(['bitcoin', 'ration'])
    // another account on this device has its own
    state.account = 'https://raidos.example|e:other@example.com'
    hook.rerender()
    expect(await claimNewYearGift('bitcoin')).toEqual({ status: 'granted', days: 1 })
  })

  it('signed out, an expired session, offline or an older app or server', async () => {
    expect(await claimNewYearGift('ledx')).toEqual({ status: 'signed-out' })
    desktop(async () => null)
    expect(await claimNewYearGift('ledx')).toEqual({ status: 'signed-out' })
    desktop(async () => { throw new Error('Error invoking remote method \'service:request\': Error: Сессия истекла. Войдите в аккаунт сервера снова.') })
    expect(await claimNewYearGift('ledx')).toEqual({ status: 'signed-out' })
    expect(state.refresh).toHaveBeenCalledTimes(1)
    for (const message of ['Сервер недоступен', 'Неизвестный запрос сервиса', 'Не найдено', 'Устройство не активировано. Войдите в аккаунт в приложении заново.']) {
      desktop(async () => { throw new Error(message) })
      expect(await claimNewYearGift('ledx')).toEqual({ status: 'failed' })
    }
    expect(state.reload).not.toHaveBeenCalled()
    state.account = null
    expect(await loadNewYearGifts()).toBeNull()
    expect(renderHook(() => useNewYearGiftsTaken()).result.current).toBeNull()
  })
})
