import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { webServiceRequest } from './webAccount'

/** «Новогодние подарки» (src/account/newYearGifts.ts): the claim goes with the session and this phone's device id. */
const SESSION_KEY = 'tarkov-mobile-session-v1'
const token = 'a'.repeat(43)

describe('phone transport: the New Year gifts', () => {
  beforeEach(() => { localStorage.clear() })
  afterEach(() => { vi.unstubAllGlobals(); localStorage.clear() })

  it('the list and the claim go out with the session, the claim with the device; nothing else on them passes', async () => {
    const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => new Response(JSON.stringify({ status: 'granted', gift: 'ledx', days: 2 }), { status: 200, headers: { 'content-type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)
    expect(await webServiceRequest('POST', '/v1/me/new-year-gifts/ledx')).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()

    localStorage.setItem(SESSION_KEY, JSON.stringify({ token, email: 'player@example.com', kind: 'user' }))
    expect(await webServiceRequest('POST', '/v1/me/new-year-gifts/ration')).toEqual({ status: 'granted', gift: 'ledx', days: 2 })
    await webServiceRequest('GET', '/v1/me/new-year-gifts')
    const [claim, list] = fetchMock.mock.calls
    expect(claim?.[0]).toBe('https://raidos.app/v1/me/new-year-gifts/ration')
    const claimHeaders = claim?.[1]?.headers as Record<string, string>
    expect(claimHeaders.authorization).toBe(`Bearer ${token}`)
    expect(claimHeaders['x-raid-device']).toMatch(/^[A-Za-z0-9_-]{22,64}$/)
    expect(list?.[0]).toBe('https://raidos.app/v1/me/new-year-gifts')
    expect((list?.[1]?.headers as Record<string, string>).authorization).toBe(`Bearer ${token}`)

    for (const [method, path] of [['POST', '/v1/me/new-year-gifts/tree'], ['GET', '/v1/me/new-year-gifts/ledx'], ['POST', '/v1/me/new-year-gifts'], ['GET', '/v1/me/new-year-gifts?x=1']] as const) {
      await expect(webServiceRequest(method, path)).rejects.toThrow('Неизвестный запрос сервиса')
    }
  })
})
