import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { createApi } from '../app.js'
import { AccountStore } from '../services/accountStore.js'
import { openDatabase } from '../services/database.js'
import { icicleBonusNoticeTexts } from '../services/grantNotice.js'
import { PaymentStore } from '../services/paymentStore.js'
import { ProgressStore } from '../services/progressStore.js'

/**
 * The winter schemes' Easter egg (owner, 26.11.2026: «Если сбить все сосульки… хорошая работа, вот вам бонус, один день. Это
 * работает только один раз… Один раз на один аккаунт, все»; 30.11.2026: «больше он за них никогда ничего не получает»): one day
 * once per account, with its own popup, never again. Every ask after it is counted: the third makes one report «Попытка обмана:
 * сосульки» for the owner, and the account gets no more winter days.
 */
const password = 'correct horse battery'
const DAY = 86_400_000
const PC = 'a'.repeat(32)
let clock = Date.parse('2026-12-02T10:00:00.000Z')

async function setup() {
  clock = Date.parse('2026-12-02T10:00:00.000Z')
  const db = openDatabase(':memory:')
  const first = new AccountStore({ db, ownerEmails: [], now: () => clock })
  await first.register('owner@example.com', password)
  first.markEmailVerified(first.accountByEmail('owner@example.com')!.id)
  const accounts = new AccountStore({ db, ownerEmails: ['owner@example.com'], now: () => clock })
  const payments = new PaymentStore(db, { shopId: '1', secretKey: 'test_x', monthPrice: 300, receipts: false, streamerPercent: 0, publicUrl: 'https://raidos.example.com' }, { fetch: (async () => new Response('{}')) as unknown as typeof fetch, now: () => clock })
  accounts.attachSubscriptions(payments)
  const server = createApi(new ProgressStore(':memory:'), undefined, accounts, { payments, guard: { quickCheckEveryMs: 0 } }).listen(0, '127.0.0.1')
  await new Promise<void>((resolve) => server.on('listening', resolve))
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`
  const call = async <T = Record<string, unknown>>(method: string, path: string, token?: string, options: { device?: string; body?: unknown } = {}) => {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(options.device ? { 'x-raid-device': options.device } : {}), ...(options.body === undefined ? {} : { 'content-type': 'application/json' }) },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    })
    const text = await response.text()
    let json: unknown
    try { json = JSON.parse(text) } catch { json = undefined }
    return { status: response.status, json: json as T }
  }
  /** Signed up, and this PC signed in as the app does (POST /v1/entitlement registers the device). */
  const player = async (email: string, device: string | null = PC) => {
    const registered = await fetch(`${base}/accounts/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password, country: 'RU' }) })
    assert.equal(registered.status, 201)
    const token = ((await registered.json()) as { token: string }).token
    if (device) assert.ok([200, 402].includes((await call('POST', '/entitlement', token, { body: { deviceId: device, deviceName: 'Windows · PC · Raid OS' } })).status))
    return token
  }
  /** `null`: without the device header. */
  const bonus = (token: string | undefined, device: string | null = PC) => call<{ granted: boolean; days: number; test?: true; code?: string }>('POST', '/accounts/me/icicle-bonus', token, { device: device ?? undefined })
  const paidUntil = (email: string) => (db.prepare('SELECT s.paid_until AS until FROM subscriptions s JOIN accounts a ON a.id = s.account_id WHERE a.email = ?').get(email) as { until?: number } | undefined)?.until
  const inbox = async (token: string) => (await call<{ notices: Array<{ title: string; text: string }> }>('GET', '/me/notices', token)).json.notices
  const idOf = (email: string) => accounts.accountByEmail(email)!.id
  const refusals = (email: string, scope = 'icicles') => (db.prepare('SELECT reason FROM winter_bonus_refusals WHERE account_id = ? AND scope = ? ORDER BY id').all(idOf(email), scope) as Array<{ reason: string }>).map((row) => row.reason)
  const reports = () => (db.prepare("SELECT topic, description, email FROM bug_reports WHERE source = 'server' ORDER BY id").all() as Array<{ topic: string; description: string; email: string }>).map((row) => ({ ...row }))
  const history = () => (db.prepare("SELECT days, reason FROM owner_subscription_grants WHERE reason LIKE 'Пасхалка%'").all() as Array<{ days: number; reason: string }>).map((row) => ({ ...row }))
  return { db, call, player, bonus, paidUntil, inbox, idOf, refusals, reports, history, close: () => new Promise<void>((resolve) => server.close(() => resolve())) }
}

test('every icicle knocked off: one day and «Хорошая работа!» once per account, never again', async () => {
  const t = await setup()
  try {
    const token = await t.player('icicles@example.com')
    const before = t.paidUntil('icicles@example.com')
    const first = await t.bonus(token)
    assert.equal(first.status, 200)
    assert.deepEqual(first.json, { granted: true, days: 1 })
    // after the free days still waiting, so it never burns inside them (AdminStore.applyGrant)
    const until = t.paidUntil('icicles@example.com')!
    assert.ok(until >= clock + DAY && until > (before ?? 0), 'a day of subscription')
    const notices = await t.inbox(token)
    const texts = icicleBonusNoticeTexts()
    assert.equal(notices.filter((notice) => notice.title === texts.title && notice.text === texts.text).length, 1)
    assert.equal(notices.filter((notice) => /Вам зачислен/.test(notice.title)).length, 0, 'no second, generic popup')
    // again: nothing more, now or another day — counted
    clock += 3 * DAY
    const again = await t.bonus(token)
    assert.deepEqual(again.json, { granted: false, days: 0 })
    assert.equal(t.paidUntil('icicles@example.com'), until)
    assert.equal((await t.inbox(token)).filter((notice) => notice.title === texts.title).length, 1)
    assert.deepEqual(t.refusals('icicles@example.com'), ['account'])
    assert.deepEqual(t.reports(), [])
    // the grant history names it
    assert.deepEqual(t.history(), [{ days: 1, reason: 'Пасхалка: сбиты все сосульки' }])
    // another account has its own once, on the same PC too
    const other = await t.player('other@example.com')
    assert.deepEqual((await t.bonus(other)).json, { granted: true, days: 1 })
  } finally {
    await t.close()
  }
})

test('the day needs this session\'s device: without it 403, nothing taken or counted', async () => {
  const t = await setup()
  try {
    const token = await t.player('device@example.com')
    for (const device of [null, 'c'.repeat(32)]) {
      const refused = await t.bonus(token, device)
      assert.equal(refused.status, 403)
      assert.equal(refused.json.code, 'device_inactive')
    }
    assert.deepEqual(t.refusals('device@example.com'), [])
    assert.deepEqual((await t.bonus(token)).json, { granted: true, days: 1 })
  } finally {
    await t.close()
  }
})

test('more than two asks after the day: one report «Попытка обмана: сосульки», and no more winter days', async () => {
  const t = await setup()
  try {
    const token = await t.player('cheat@example.com')
    assert.deepEqual((await t.bonus(token)).json, { granted: true, days: 1 })
    const until = t.paidUntil('cheat@example.com')
    for (let ask = 1; ask <= 4; ask += 1) {
      // a few asks a minute at most
      clock += 61_000
      assert.deepEqual((await t.bonus(token, ask % 2 ? PC : null)).json, { granted: false, days: 0 })
      assert.equal(t.reports().length, ask >= 3 ? 1 : 0, `ask ${ask}`)
    }
    const [report] = t.reports()
    assert.equal(report!.topic, 'Попытка обмана: сосульки')
    assert.equal(report!.email, 'cheat@example.com')
    for (const part of ['Аккаунт: cheat@example.com', 'Отказов: 3 — бонус за сосульки.', 'Получено раньше: сосульки: +1 день, 2026-12-02 17:00:00', `Устройства: ${PC}`, 'уже получен этим аккаунтом — без устройства']) {
      assert.ok(report!.description.includes(part), `${part}\n---\n${report!.description}`)
    }
    assert.deepEqual(t.refusals('cheat@example.com'), ['account', 'account', 'account', 'account'])
    assert.equal(t.paidUntil('cheat@example.com'), until)
    // The tree's gifts give nothing now either.
    const gift = await t.call<{ status: string }>('POST', '/me/new-year-gifts/ledx', token, { device: PC })
    assert.deepEqual(gift.json, { status: 'already', gift: 'ledx' })
    assert.equal(t.paidUntil('cheat@example.com'), until)
    assert.deepEqual(t.refusals('cheat@example.com', 'tree'), ['frozen'])
  } finally {
    await t.close()
  }
})

test('the owner: once, with the popup, without days; then counted like anybody', async () => {
  const t = await setup()
  try {
    const owner = String((await t.call<{ token: string }>('POST', '/accounts/login', undefined, { body: { email: 'owner@example.com', password } })).json.token)
    // without a device too
    assert.deepEqual((await t.bonus(owner, null)).json, { granted: true, days: 1, test: true })
    assert.deepEqual((await t.bonus(owner, null)).json, { granted: false, days: 0 })
    assert.equal(t.paidUntil('owner@example.com'), undefined)
    assert.deepEqual(t.history(), [])
    assert.equal((await t.inbox(owner)).filter((notice) => notice.title === icicleBonusNoticeTexts().title).length, 1)
    assert.deepEqual(t.refusals('owner@example.com'), ['account'])
  } finally {
    await t.close()
  }
})

test('two asks at once grant once', async () => {
  const t = await setup()
  try {
    const token = await t.player('twice@example.com')
    const answers = await Promise.all([t.bonus(token), t.bonus(token)])
    assert.deepEqual(answers.map((answer) => answer.json.granted).sort(), [false, true])
    assert.deepEqual(t.history(), [{ days: 1, reason: 'Пасхалка: сбиты все сосульки' }])
    assert.equal((await t.inbox(token)).filter((notice) => notice.title === icicleBonusNoticeTexts().title).length, 1)
  } finally {
    await t.close()
  }
})

test('lifetime access: taken without the day or a popup, asked again it is counted', async () => {
  const t = await setup()
  try {
    const token = await t.player('streamer@example.com', null)
    t.db.prepare("UPDATE accounts SET kind = 'streamer', referral_code = 'STREAM1' WHERE id = ?").run(t.idOf('streamer@example.com'))
    assert.deepEqual((await t.bonus(token, null)).json, { granted: false, days: 0 })
    assert.deepEqual(t.refusals('streamer@example.com'), [])
    assert.deepEqual((await t.bonus(token, null)).json, { granted: false, days: 0 })
    assert.deepEqual(t.refusals('streamer@example.com'), ['account'])
    assert.deepEqual(t.history(), [])
    assert.deepEqual(await t.inbox(token), [])
  } finally {
    await t.close()
  }
})

test('the icicles\' bonus: signed in only, a few calls a minute at most', async () => {
  const t = await setup()
  try {
    assert.equal((await t.bonus(undefined)).status, 401)
    const token = await t.player('busy@example.com')
    for (let i = 0; i < 3; i += 1) assert.equal((await t.bonus(token)).status, 200)
    assert.equal((await t.bonus(token)).status, 429)
  } finally {
    await t.close()
  }
})
