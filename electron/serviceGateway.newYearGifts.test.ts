// @vitest-environment node
import { mkdtemp } from 'node:fs/promises'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

/**
 * «Новогодние подарки» (owner, 26.11.2026 and 30.11.2026) and the icicles' day through the desktop request gateway against a
 * real API server: the claim goes with this PC's device id (each gift once per device), and the new end of the subscription
 * is in the very next status.
 */
const state = vi.hoisted(() => ({ dir: '', remote: '', key: '' }))
vi.mock('electron', () => ({
  app: { getPath: () => state.dir, getVersion: () => '0.6.0' },
  safeStorage: { isEncryptionAvailable: () => false, getSelectedStorageBackend: () => 'basic_text', encryptString: (value: string) => Buffer.from(value), decryptString: (value: Buffer) => value.toString() },
}))
vi.mock('./buildEdition.js', () => ({ isOwnerBuild: () => false, buildDefaultServerUrl: () => state.remote, buildEntitlementKeys: () => ({ [state.remote]: state.key }) }))
vi.mock('./localServer.js', () => ({ localServerEnabled: async () => false }))

const { accountRegister, accountStatus, refreshEntitlement, serviceRequest, setServerUrl } = await import('./serviceGateway')
const { createApi } = await import('../server/src/app')
const { AccountStore } = await import('../server/src/services/accountStore')
const { ProgressStore } = await import('../server/src/services/progressStore')
const { PaymentStore } = await import('../server/src/services/paymentStore')
const { EntitlementService } = await import('../server/src/services/entitlement')
const { openDatabase } = await import('../server/src/services/database')

const password = 'correct horse battery'
const GIFTS = '/v1/me/new-year-gifts'
const ICICLES = '/v1/accounts/me/icicle-bonus'
let server: Server

beforeAll(async () => {
  // The tree is open; the app and the server share this clock.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-01T12:00:00.000Z'))
  state.dir = await mkdtemp(join(tmpdir(), 'raidos-new-year-'))
  const db = openDatabase(':memory:')
  const now = () => Date.now()
  const accounts = new AccountStore({ db, now, ownerEmails: [] })
  const payments = new PaymentStore(db, undefined, { now })
  accounts.attachSubscriptions(payments)
  const entitlements = new EntitlementService(accounts)
  state.key = entitlements.publicKey
  server = createApi(new ProgressStore(':memory:'), undefined, accounts, { payments, entitlements }).listen(0, '127.0.0.1')
  await new Promise<void>((resolve) => server.on('listening', resolve))
  state.remote = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  await setServerUrl('')
})

afterAll(async () => {
  vi.useRealTimers()
  await new Promise<void>((resolve) => server.close(() => resolve()))
})

describe('«Новогодние подарки» through the desktop gateway', () => {
  it('the claim carries this PC, the popup and the new end of the subscription come at once', async () => {
    // Signed out: nothing is sent.
    expect(await serviceRequest('POST', `${GIFTS}/ledx`)).toBeNull()

    await accountRegister('player@example.com', password, undefined, 'RU')
    // Signing in registers this PC as a device of the account and starts the 2 free days.
    await refreshEntitlement(true)
    expect((await accountStatus()).entitlement?.until).toBe('2026-12-03T12:00:00.000Z')

    expect(await serviceRequest('POST', `${GIFTS}/ledx`)).toEqual({ status: 'granted', gift: 'ledx', days: 1, paidUntil: '2026-12-04T12:00:00.000Z' })
    // The next status asks for the entitlement again at once (its 3-hour renewal is far away).
    const status = await accountStatus()
    expect(status.subscription?.paidUntil).toBe('2026-12-04T12:00:00.000Z')
    expect(status.entitlement?.until).toBe('2026-12-04T12:00:00.000Z')
    const inbox = await serviceRequest('GET', '/v1/me/notices') as { notices: Array<{ title: string; text: string }> }
    expect(inbox.notices.map((notice) => `${notice.title} · ${notice.text}`)).toEqual(['Вам зачислен 1 день · Пасхалка на ёлке найдена!'])

    expect(await serviceRequest('POST', `${GIFTS}/ledx`)).toEqual({ status: 'already', gift: 'ledx' })
    // The ration under the tree: two days.
    expect(await serviceRequest('POST', `${GIFTS}/ration`)).toEqual({ status: 'granted', gift: 'ration', days: 2, paidUntil: '2026-12-06T12:00:00.000Z' })
    const taken = await serviceRequest('GET', GIFTS) as { gifts: Array<{ gift: string; days: number }> }
    expect(taken.gifts.map(({ gift, days }) => ({ gift, days }))).toEqual([{ gift: 'ledx', days: 1 }, { gift: 'ration', days: 2 }])

    // Only these: the gifts there are (the chain, the ring, the lighter and the moonshine are gone), no query string, no other method.
    for (const [method, path] of [['POST', `${GIFTS}/tree`], ['POST', `${GIFTS}/moonshine`], ['POST', `${GIFTS}/chain`], ['POST', GIFTS], ['GET', `${GIFTS}/ledx`], ['GET', `${GIFTS}?x=1`], ['PUT', GIFTS], ['DELETE', `${GIFTS}/ledx`]] as const) {
      await expect(serviceRequest(method, path)).rejects.toThrow('Неизвестный запрос сервиса')
    }
  })

  it('the icicles\' day goes with this PC too, once, and moves the end of the subscription at once', async () => {
    expect(await serviceRequest('POST', ICICLES)).toEqual({ granted: true, days: 1 })
    const status = await accountStatus()
    expect(status.subscription?.paidUntil).toBe('2026-12-07T12:00:00.000Z')
    expect(status.entitlement?.until).toBe('2026-12-07T12:00:00.000Z')
    expect(await serviceRequest('POST', ICICLES)).toEqual({ granted: false, days: 0 })
    for (const method of ['GET', 'PUT']) await expect(serviceRequest(method, ICICLES)).rejects.toThrow('Неизвестный запрос сервиса')
  })
})
