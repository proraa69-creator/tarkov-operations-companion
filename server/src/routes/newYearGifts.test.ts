import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { createApi } from '../app.js'
import { AccountStore } from '../services/accountStore.js'
import { BugReportStore } from '../services/bugReportStore.js'
import { openDatabase } from '../services/database.js'
import { FakeEmailSender } from '../services/email/index.js'
import { newYearGiftNoticeTexts } from '../services/grantNotice.js'
import { LIFETIME_UNTIL } from '../services/invites.js'
import { PaymentStore } from '../services/paymentStore.js'
import { ProgressStore } from '../services/progressStore.js'
import { NEW_YEAR_GIFT_CLAIM_PATH, NEW_YEAR_GIFT_IDS, NEW_YEAR_GIFTS, newYearGiftWindow } from '../../../src/shared/newYearGifts.js'

/**
 * «Новогодние подарки» (owner, 26.11.2026, 27.11.2026 and 30.11.2026): the LEDX and the bitcoin on the app's tree give a day
 * each, the dry ration under it two, once per account and per device, in their window. A claim refused as taken is counted:
 * the third one makes one report «Попытка обмана» for the owner and no more days for the account. The owner's claims count
 * once, like anybody's, without days.
 */
const password = 'correct horse battery'
const DAY = 24 * 60 * 60 * 1000
const GIFTS = '/v1/me/new-year-gifts'
const ICICLES = '/v1/accounts/me/icicle-bonus'
const PC = 'a'.repeat(32)
const OTHER_PC = 'b'.repeat(32)
const REPORTS_TO = 'reports@example.com'

type Json = Record<string, unknown>
interface ServerReport { id: number; topic: string; description: string; account_id: string | null; email: string | null; source: string; work_status: string }

async function setup(start = '2026-12-01T12:00:00.000Z') {
  let clock = Date.parse(start)
  const now = () => clock
  const db = openDatabase(':memory:')
  const first = new AccountStore({ db, now, ownerEmails: [] })
  await first.register('owner@example.com', password)
  first.markEmailVerified(first.accountByEmail('owner@example.com')!.id)
  const accounts = new AccountStore({ db, now, ownerEmails: ['owner@example.com'] })
  const payments = new PaymentStore(db, undefined, { now })
  accounts.attachSubscriptions(payments)
  const mail = new FakeEmailSender()
  const server = createApi(new ProgressStore(':memory:'), undefined, accounts, { payments, guard: { quickCheckEveryMs: 0 }, bugReportMail: { sender: mail, to: REPORTS_TO } }).listen(0, '127.0.0.1')
  await new Promise<void>((resolve) => server.on('listening', resolve))
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const call = async (method: string, path: string, token?: string, body?: unknown, device?: string) => {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(token ? { authorization: `Bearer ${token}` } : {}), ...(device ? { 'x-raid-device': device } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await response.text()
    let json: Json = {}
    try { json = JSON.parse(text) as Json } catch { /* 204 */ }
    return { status: response.status, json }
  }
  const register = async (email: string) => {
    const answer = await call('POST', '/v1/accounts/register', undefined, { email, password, country: 'RU' })
    assert.equal(answer.status, 201, JSON.stringify(answer.json))
    return String(answer.json.token)
  }
  const login = async (email: string) => String((await call('POST', '/v1/accounts/login', undefined, { email, password })).json.token)
  /** The app signs this device in (POST /v1/entitlement registers it, with or without a subscription). */
  const device = async (token: string, id = PC) => {
    const answer = await call('POST', '/v1/entitlement', token, { deviceId: id, deviceName: 'Windows · PC · Raid OS' })
    assert.ok([200, 402].includes(answer.status), JSON.stringify(answer.json))
    return id
  }
  const claim = (token: string | undefined, gift: string, deviceId?: string) => call('POST', `${GIFTS}/${gift}`, token, undefined, deviceId)
  const taken = async (token: string) => {
    const answer = await call('GET', GIFTS, token)
    assert.equal(answer.status, 200, JSON.stringify(answer.json))
    return (answer.json.gifts as Array<{ gift: string; days: number; claimedAt: string }>)
  }
  const notices = async (token: string) => ((await call('GET', '/v1/me/notices', token)).json.notices as Array<{ title: string; text: string; titleEn?: string; textEn?: string }>)
  const idOf = (email: string) => accounts.accountByEmail(email)!.id
  const grants = (id: string) => db.prepare('SELECT days, reason, actor, paid_until_before, paid_until_after FROM owner_subscription_grants WHERE account_id = ? ORDER BY id').all(id) as Array<{ days: number; reason: string; actor: string; paid_until_before: number | null; paid_until_after: number }>
  const refusals = (id: string, scope = 'tree') => (db.prepare('SELECT gift, reason, device_id, other_account_id FROM winter_bonus_refusals WHERE account_id = ? AND scope = ? ORDER BY id').all(id, scope) as Array<{ gift: string; reason: string; device_id: string | null; other_account_id: string | null }>).map((row) => ({ ...row }))
  const reports = () => (db.prepare("SELECT id, topic, description, account_id, email, source, work_status FROM bug_reports WHERE source = 'server' ORDER BY id").all() as unknown as ServerReport[]).map((row) => ({ ...row }))
  const close = () => new Promise<void>((resolve) => server.close(() => resolve()))
  return { db, accounts, mail, call, register, login, device, claim, taken, notices, idOf, grants, refusals, reports, payments, close, now, set: (iso: string) => { clock = Date.parse(iso) } }
}

const waitFor = async (check: () => boolean) => {
  for (let i = 0; i < 100 && !check(); i += 1) await new Promise((resolve) => setTimeout(resolve, 10))
  assert.ok(check(), 'waited too long')
}

test('three gifts only — the LEDX and the bitcoin a day each, the ration two — in the window from 1 December at UTC+14 to 15 January', async () => {
  assert.deepEqual(NEW_YEAR_GIFT_IDS, ['ledx', 'bitcoin', 'ration'])
  assert.deepEqual(Object.fromEntries(NEW_YEAR_GIFT_IDS.map((gift) => [gift, NEW_YEAR_GIFTS[gift].days])), { ledx: 1, bitcoin: 1, ration: 2 })
  for (const gift of NEW_YEAR_GIFT_IDS) {
    assert.equal(newYearGiftWindow(gift, Date.parse('2026-11-30T09:59:59.999Z')), 'not-yet')
    assert.equal(newYearGiftWindow(gift, Date.parse('2026-11-30T10:00:00.000Z')), 'open')
    assert.equal(newYearGiftWindow(gift, Date.parse('2027-01-15T11:59:59.999Z')), 'open')
    assert.equal(newYearGiftWindow(gift, Date.parse('2027-01-15T12:00:00.000Z')), 'over')
    assert.ok(NEW_YEAR_GIFT_CLAIM_PATH.test(`${GIFTS}/${gift}`))
  }
  for (const gone of ['chain', 'ring', 'lighter', 'moonshine', 'tree']) assert.ok(!NEW_YEAR_GIFT_CLAIM_PATH.test(`${GIFTS}/${gone}`))
  assert.ok(!NEW_YEAR_GIFT_CLAIM_PATH.test(GIFTS))

  const t = await setup('2026-11-30T09:59:59.000Z')
  try {
    let token = await t.register('player@example.com')
    await t.device(token)
    assert.deepEqual((await t.claim(token, 'ledx', PC)).json, { status: 'not-yet', gift: 'ledx', from: '2026-11-30T10:00:00.000Z' })
    t.set('2026-11-30T10:00:00.000Z')
    assert.equal((await t.claim(token, 'ledx', PC)).json.status, 'granted')

    t.set('2027-01-15T11:59:59.000Z')
    token = await t.login('player@example.com')
    await t.device(token)
    assert.equal((await t.claim(token, 'bitcoin', PC)).json.status, 'granted')
    t.set('2027-01-15T12:00:00.000Z')
    assert.deepEqual((await t.claim(token, 'ration', PC)).json, { status: 'over', gift: 'ration', until: '2027-01-15T12:00:00.000Z' })
    // Taken stays taken after the end.
    assert.equal((await t.claim(token, 'ledx', PC)).json.status, 'already')
    assert.deepEqual((await t.taken(token)).map((entry) => entry.gift), ['ledx', 'bitcoin'])
    // A window's answer is no refusal; only the taken LEDX was.
    assert.deepEqual(t.refusals(t.idOf('player@example.com')).map((row) => `${row.gift}:${row.reason}`), ['ledx:account'])
  } finally {
    await t.close()
  }
})

test('a day for the LEDX and the bitcoin, two for the ration: after the running free period, in the grant history and the audit log, with the popup; once per account', async () => {
  const t = await setup()
  try {
    const token = await t.register('player@example.com')
    // The first sign-in in an app starts the 2 free days.
    await t.device(token)
    const id = t.idOf('player@example.com')
    const trialEnd = t.now() + 2 * DAY

    const ledx = await t.claim(token, 'ledx', PC)
    assert.equal(ledx.status, 200)
    assert.deepEqual(ledx.json, { status: 'granted', gift: 'ledx', days: 1, paidUntil: new Date(trialEnd + DAY).toISOString() })
    assert.equal(t.payments.paidUntil(id), trialEnd + DAY)
    assert.deepEqual(t.grants(id).map((row) => ({ ...row })), [{ days: 1, reason: 'Новый год: LEDX на ёлке', actor: 'new-year', paid_until_before: null, paid_until_after: trialEnd + DAY }])
    const audit = t.db.prepare("SELECT actor, target, details FROM owner_audit_log WHERE action = 'subscription.grant'").all() as Array<{ actor: string; target: string; details: string }>
    assert.equal(audit.length, 1)
    assert.equal(audit[0]!.actor, 'new-year')
    assert.equal(audit[0]!.target, 'player@example.com')
    assert.equal((JSON.parse(audit[0]!.details) as { reason: string }).reason, 'Новый год: LEDX на ёлке')
    assert.deepEqual((await t.notices(token)).map(({ title, text, titleEn, textEn }) => ({ title, text, titleEn, textEn })), [
      { title: 'Вам зачислен 1 день', text: 'Пасхалка на ёлке найдена!', titleEn: '1 day added', textEn: 'You found the tree\'s easter egg!' },
    ])

    // Once per account: nothing more, no second popup — and the refused claim is counted.
    assert.deepEqual((await t.claim(token, 'ledx', PC)).json, { status: 'already', gift: 'ledx' })
    assert.equal(t.payments.paidUntil(id), trialEnd + DAY)
    assert.equal(t.grants(id).length, 1)
    assert.equal((await t.notices(token)).length, 1)
    assert.deepEqual(t.refusals(id), [{ gift: 'ledx', reason: 'account', device_id: PC, other_account_id: null }])
    assert.deepEqual(t.reports(), [])

    // The ration: two days, after the days already granted; then the bitcoin's one.
    const ration = await t.claim(token, 'ration', PC)
    assert.deepEqual(ration.json, { status: 'granted', gift: 'ration', days: 2, paidUntil: new Date(trialEnd + 3 * DAY).toISOString() })
    assert.equal((await t.claim(token, 'bitcoin', PC)).json.paidUntil, new Date(trialEnd + 4 * DAY).toISOString())
    assert.equal(t.payments.paidUntil(id), trialEnd + 4 * DAY)
    assert.deepEqual(t.grants(id).map((row) => `${row.days} · ${row.reason}`), ['1 · Новый год: LEDX на ёлке', '2 · Новый год: сухпаёк под ёлкой', '1 · Новый год: биткоин на ёлке'])
    assert.deepEqual((await t.notices(token)).map((notice) => `${notice.title} · ${notice.text}`), [
      'Вам зачислен 1 день · Пасхалка на ёлке найдена!',
      'Вам зачислено 2 дня · Пасхалка под ёлкой найдена!',
      'Вам зачислен 1 день · Пасхалка на ёлке найдена!',
    ])
    const gifts = await t.taken(token)
    assert.deepEqual(gifts.map(({ gift, days }) => ({ gift, days })), [{ gift: 'ledx', days: 1 }, { gift: 'ration', days: 2 }, { gift: 'bitcoin', days: 1 }])
    assert.ok(gifts.every((entry) => entry.claimedAt === new Date(t.now()).toISOString()))
  } finally {
    await t.close()
  }
})

test('the popups: under the tree the ration with its two days, on it the LEDX and the bitcoin', () => {
  assert.deepEqual(newYearGiftNoticeTexts('ration', 2), { title: 'Вам зачислено 2 дня', text: 'Пасхалка под ёлкой найдена!', titleEn: '2 days added', textEn: 'You found the easter egg under the tree!' })
  assert.deepEqual(newYearGiftNoticeTexts('bitcoin', 1), { title: 'Вам зачислен 1 день', text: 'Пасхалка на ёлке найдена!', titleEn: '1 day added', textEn: 'You found the tree\'s easter egg!' })
  assert.equal(newYearGiftNoticeTexts('ledx', 1).text, 'Пасхалка на ёлке найдена!')
})

test('two quick clicks grant once, and two accounts on one PC at once take one gift', async () => {
  const t = await setup()
  try {
    const token = await t.register('player@example.com')
    await t.device(token)
    const id = t.idOf('player@example.com')
    const answers = await Promise.all([1, 2, 3].map(() => t.claim(token, 'bitcoin', PC)))
    assert.deepEqual(answers.map((answer) => answer.json.status).sort(), ['already', 'already', 'granted'])
    // The free period's 2 days, then the gift's 1: once.
    assert.equal(t.payments.paidUntil(id), t.now() + 3 * DAY)
    assert.equal(t.grants(id).length, 1)
    assert.equal((await t.notices(token)).length, 1)
    assert.equal((await t.taken(token)).length, 1)
    // Two refused clicks: counted, not yet a report (more than two makes one).
    assert.equal(t.refusals(id).length, 2)
    assert.deepEqual(t.reports(), [])

    const second = await t.register('second@example.com')
    await t.device(second)
    const together = await Promise.all([t.claim(token, 'ration', PC), t.claim(second, 'ration', PC)])
    assert.deepEqual(together.map((answer) => answer.json.status).sort(), ['already', 'granted'])
    assert.equal((t.db.prepare("SELECT COUNT(*) AS n FROM new_year_gifts WHERE gift = 'ration'").get() as { n: number }).n, 1)
    assert.equal((t.db.prepare("SELECT COUNT(*) AS n FROM owner_subscription_grants WHERE reason = 'Новый год: сухпаёк под ёлкой'").get() as { n: number }).n, 1)
  } finally {
    await t.close()
  }
})

test('one device, one gift: another account on this PC gets none, and without the device of this session no days', async () => {
  const t = await setup()
  try {
    const first = await t.register('first@example.com')
    await t.device(first)
    assert.equal((await t.claim(first, 'bitcoin', PC)).json.status, 'granted')

    // A second account signed in on the same PC.
    const second = await t.register('second@example.com')
    await t.device(second)
    assert.deepEqual((await t.claim(second, 'bitcoin', PC)).json, { status: 'already', gift: 'bitcoin', device: true })
    assert.deepEqual(await t.taken(second), [])
    assert.equal(t.payments.paidUntil(t.idOf('second@example.com')), undefined)
    // Counted, with the account that took it on this PC.
    assert.deepEqual(t.refusals(t.idOf('second@example.com')), [{ gift: 'bitcoin', reason: 'device', device_id: PC, other_account_id: t.idOf('first@example.com') }])
    // Another gift is still its own.
    assert.equal((await t.claim(second, 'ledx', PC)).json.status, 'granted')

    // No device, a device never registered, a device of another account's session: refused, nothing taken or counted.
    const third = await t.register('third@example.com')
    await t.device(third, OTHER_PC)
    for (const device of [undefined, 'c'.repeat(32), PC]) {
      const refused = await t.claim(third, 'ration', device)
      assert.equal(refused.status, 403)
      assert.equal(refused.json.code, 'device_inactive')
    }
    assert.deepEqual(await t.taken(third), [])
    assert.deepEqual(t.refusals(t.idOf('third@example.com')), [])
    assert.equal((await t.claim(third, 'ration', OTHER_PC)).json.status, 'granted')
  } finally {
    await t.close()
  }
})

test('more than two refused claims: one report «Попытка обмана: подарки ёлки» for the owner, the player hears nothing, and no more winter days', async () => {
  const t = await setup()
  try {
    const token = await t.register('player@example.com')
    await t.device(token)
    const id = t.idOf('player@example.com')
    const owner = await t.login('owner@example.com')
    assert.equal((await t.claim(token, 'ledx', PC)).json.status, 'granted')
    const paidUntil = t.payments.paidUntil(id)

    // The patched app keeps asking for the LEDX it took: the first two are counted…
    for (let round = 0; round < 2; round += 1) assert.deepEqual((await t.claim(token, 'ledx', PC)).json, { status: 'already', gift: 'ledx' })
    assert.deepEqual(t.reports(), [])
    // …the third (more than 2) is the report, once; without a device it is counted all the same.
    assert.deepEqual((await t.claim(token, 'ledx')).json, { status: 'already', gift: 'ledx' })
    const [report, ...more] = t.reports()
    assert.equal(more.length, 0)
    assert.equal(report!.topic, 'Попытка обмана: подарки ёлки')
    assert.equal(report!.account_id, id)
    assert.equal(report!.email, 'player@example.com')
    assert.equal(report!.work_status, 'review')
    const text = report!.description
    for (const part of ['Аккаунт: player@example.com', 'Отказов: 3 — подарки ёлки.', 'не получает дни ни за подарки ёлки, ни за сосульки', 'Получено раньше: LEDX: +1 день, 2026-12-01 19:00:00',
      `Устройства: ${PC}`, 'Попытки (время Бангкока):', `2026-12-01 19:00:00 — LEDX — уже получен этим аккаунтом — устройство ${PC}`, '2026-12-01 19:00:00 — LEDX — уже получен этим аккаунтом — без устройства']) {
      assert.ok(text.includes(part), `${part}\n---\n${text}`)
    }
    assert.equal(t.db.prepare("SELECT refusals, report_id FROM winter_bonus_fraud WHERE account_id = ? AND scope = 'tree'").get(id)!.report_id, report!.id)

    // In the owner's «Отчёты» (the table and the mailbox), marked as the server's; Claude's analysis does not take it.
    const table = await t.call('GET', '/v1/accounts/me/admin/bug-reports/table?view=active', owner)
    const row = (table.json.rows as Array<{ id: number; source?: string; email?: string; topic: string }>).find((entry) => entry.id === report!.id)
    assert.deepEqual({ source: row?.source, email: row?.email, topic: row?.topic }, { source: 'server', email: 'player@example.com', topic: 'Попытка обмана: подарки ёлки' })
    assert.deepEqual(new BugReportStore(t.db, { prune: false }).agentPending(10).map((entry) => entry.id), [])
    await waitFor(() => t.mail.to(REPORTS_TO).length === 1)
    assert.equal(t.mail.to('player@example.com').length, 0)

    // Asking again: counted, no second report; a gift never taken gives nothing now, nor do the icicles.
    assert.deepEqual((await t.claim(token, 'ledx', PC)).json, { status: 'already', gift: 'ledx' })
    assert.deepEqual((await t.claim(token, 'bitcoin', PC)).json, { status: 'already', gift: 'bitcoin' })
    assert.deepEqual((await t.claim(token, 'ration', PC)).json, { status: 'already', gift: 'ration' })
    assert.deepEqual((await t.call('POST', ICICLES, token, undefined, PC)).json, { granted: false, days: 0 })
    assert.equal(t.reports().length, 1)
    assert.deepEqual(t.refusals(id).map((entry) => `${entry.gift}:${entry.reason}`), ['ledx:account', 'ledx:account', 'ledx:account', 'ledx:account', 'bitcoin:frozen', 'ration:frozen'])
    assert.deepEqual(t.refusals(id, 'icicles').map((entry) => `${entry.gift}:${entry.reason}`), ['icicles:frozen'])
    assert.equal(t.payments.paidUntil(id), paidUntil)
    assert.equal(t.grants(id).length, 1)
    assert.deepEqual((await t.taken(token)).map((entry) => entry.gift), ['ledx'])
    // Another account may take on this PC what the frozen one did not.
    const other = await t.register('other@example.com')
    await t.device(other)
    assert.equal((await t.claim(other, 'bitcoin', PC)).json.status, 'granted')

    // The owner's buttons on it tell the player nothing, and no days are granted for it.
    for (const action of ['take', 'implemented']) {
      assert.equal((await t.call('POST', `/v1/accounts/me/admin/bug-reports/${report!.id}/work`, owner, { action })).status, 200)
    }
    const reward = await t.call('POST', `/v1/accounts/me/admin/bug-reports/${report!.id}/reward`, owner, { days: 1 })
    assert.equal(reward.status, 409)
    assert.deepEqual((await t.notices(token)).map((notice) => notice.title), ['Вам зачислен 1 день'])
    assert.equal(t.grants(id).length, 1)
  } finally {
    await t.close()
  }
})

test('a second account on a PC that took everything: three refusals by the device, one report naming the account that took them', async () => {
  const t = await setup()
  try {
    const first = await t.register('first@example.com')
    await t.device(first)
    for (const gift of ['ledx', 'bitcoin', 'ration']) assert.equal((await t.claim(first, gift, PC)).json.status, 'granted')
    const second = await t.register('second@example.com')
    await t.device(second)
    for (const gift of ['ledx', 'bitcoin', 'ration']) assert.deepEqual((await t.claim(second, gift, PC)).json, { status: 'already', gift, device: true })
    const [report, ...more] = t.reports()
    assert.equal(more.length, 0)
    assert.equal(report!.email, 'second@example.com')
    assert.ok(report!.description.includes(`сухпаёк — на этом устройстве его получил другой аккаунт (first@example.com) — устройство ${PC}`), report!.description)
    assert.ok(report!.description.includes('Получено раньше: ничего'), report!.description)
    // The first account is not touched.
    assert.equal(t.db.prepare('SELECT 1 FROM winter_bonus_fraud WHERE account_id = ?').get(t.idOf('first@example.com')), undefined)

    // Deleting the reported account masks its e-mail in the report's text, as the report loses the link.
    t.accounts.deleteAccount(t.idOf('second@example.com'))
    const after = t.reports()[0]!
    assert.equal(after.account_id, null)
    assert.equal(after.email, null)
    assert.ok(!after.description.includes('second@example.com') && after.description.includes('Аккаунт: se•••@example.com'), after.description)
    assert.ok(after.description.includes('(first@example.com)'))
  } finally {
    await t.close()
  }
})

test('refused claims at once make one report', async () => {
  const t = await setup()
  try {
    const token = await t.register('player@example.com')
    await t.device(token)
    assert.equal((await t.claim(token, 'ration', PC)).json.status, 'granted')
    const answers = await Promise.all([1, 2, 3, 4, 5].map(() => t.claim(token, 'ration', PC)))
    assert.ok(answers.every((answer) => answer.json.status === 'already'))
    assert.equal(t.refusals(t.idOf('player@example.com')).length, 5)
    assert.equal(t.reports().length, 1)
    assert.ok(t.reports()[0]!.description.includes('Отказов: 3'))
  } finally {
    await t.close()
  }
})

test('the owner tests once like anybody: at any date, the popup that once, taken without days; refusals and the report work for him too', async () => {
  const t = await setup('2026-11-01T12:00:00.000Z')
  try {
    const owner = await t.login('owner@example.com')
    const id = t.idOf('owner@example.com')
    // Before the window, without a device.
    assert.deepEqual((await t.claim(owner, 'ration')).json, { status: 'granted', gift: 'ration', days: 2, test: true })
    assert.deepEqual((await t.claim(owner, 'ration')).json, { status: 'already', gift: 'ration' })
    assert.deepEqual((await t.taken(owner)).map(({ gift, days }) => ({ gift, days })), [{ gift: 'ration', days: 0 }])
    assert.deepEqual((await t.notices(owner)).map((notice) => `${notice.title} · ${notice.text}`), ['Вам зачислено 2 дня · Пасхалка под ёлкой найдена!'])

    // With his PC: taken on it, so another account there gets none of it.
    await t.device(owner)
    assert.deepEqual((await t.claim(owner, 'bitcoin', PC)).json, { status: 'granted', gift: 'bitcoin', days: 1, test: true })
    t.set('2026-12-01T12:00:00.000Z')
    const player = await t.register('player@example.com')
    await t.device(player)
    assert.deepEqual((await t.claim(player, 'bitcoin', PC)).json, { status: 'already', gift: 'bitcoin', device: true })

    // After the end too; nothing granted, nothing in the grant history or the audit log.
    t.set('2027-02-01T12:00:00.000Z')
    const late = await t.login('owner@example.com')
    assert.deepEqual((await t.claim(late, 'ledx')).json, { status: 'granted', gift: 'ledx', days: 1, test: true })
    assert.equal(t.payments.paidUntil(id), undefined)
    assert.deepEqual(t.grants(id), [])
    assert.equal((t.db.prepare("SELECT COUNT(*) AS n FROM owner_audit_log WHERE action = 'subscription.grant' AND target = 'owner@example.com'").get() as { n: number }).n, 0)
    assert.deepEqual((await t.notices(late)).map((notice) => notice.title), ['Вам зачислено 2 дня', 'Вам зачислен 1 день', 'Вам зачислен 1 день'])

    // Two more refusals (one was the second ration): the third makes his report, and he is frozen as anybody.
    assert.equal((await t.claim(late, 'ledx')).json.status, 'already')
    assert.deepEqual(t.reports(), [])
    assert.equal((await t.claim(late, 'bitcoin')).json.status, 'already')
    assert.deepEqual(t.reports().map((report) => `${report.topic} · ${report.email}`), ['Попытка обмана: подарки ёлки · owner@example.com'])
    assert.deepEqual((await t.call('POST', ICICLES, late)).json, { granted: false, days: 0 })
  } finally {
    await t.close()
  }
})

test('lifetime access: the gift is taken without days and without a popup', async () => {
  const t = await setup()
  try {
    const streamer = await t.register('streamer@example.com')
    t.db.prepare("UPDATE accounts SET kind = 'streamer', referral_code = 'STREAM1' WHERE id = ?").run(t.idOf('streamer@example.com'))
    assert.deepEqual((await t.claim(streamer, 'ledx')).json, { status: 'granted', gift: 'ledx', days: 0, lifetime: true })
    assert.deepEqual((await t.claim(streamer, 'ledx')).json, { status: 'already', gift: 'ledx' })
    assert.deepEqual((await t.taken(streamer)).map(({ gift, days }) => ({ gift, days })), [{ gift: 'ledx', days: 0 }])
    assert.deepEqual(await t.notices(streamer), [])

    // The «Легенда» rank of «Пригласи друга».
    const legend = await t.register('legend@example.com')
    const legendId = t.idOf('legend@example.com')
    t.db.prepare('INSERT INTO subscriptions (account_id, paid_until) VALUES (?, ?)').run(legendId, LIFETIME_UNTIL)
    assert.deepEqual((await t.claim(legend, 'ration')).json, { status: 'granted', gift: 'ration', days: 0, lifetime: true })
    assert.equal(t.payments.paidUntil(legendId), LIFETIME_UNTIL)
    assert.deepEqual(t.grants(legendId), [])
  } finally {
    await t.close()
  }
})

test('an unknown gift is 404 — the chain, the ring, the lighter and the moonshine are gone — a signed-out request 401', async () => {
  const t = await setup()
  try {
    const token = await t.register('player@example.com')
    await t.device(token)
    for (const gift of ['chain', 'ring', 'lighter', 'moonshine', 'tree', 'LEDX', 'ledx2', '__proto__', 'constructor']) {
      const answer = await t.claim(token, gift, PC)
      assert.equal(answer.status, 404, gift)
    }
    assert.equal((await t.claim(undefined, 'ledx', PC)).status, 401)
    assert.equal((await t.claim('not-a-session-token-at-all', 'ledx', PC)).status, 401)
    assert.equal((await t.call('GET', GIFTS)).status, 401)
    assert.deepEqual(await t.taken(token), [])
    assert.deepEqual(t.refusals(t.idOf('player@example.com')), [])
  } finally {
    await t.close()
  }
})
