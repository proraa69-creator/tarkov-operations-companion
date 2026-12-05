import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { OwnerPayoutLedger } from './ownerPayouts.js'

test('«Учёт выплат»: owed = paid payments minus the service fee minus the payouts entered (owner, 05.12.2026)', () => {
  const db = new DatabaseSync(':memory:')
  db.exec(`CREATE TABLE payments (id TEXT PRIMARY KEY, provider TEXT, method TEXT, amount INTEGER, status TEXT, test_mode INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL DEFAULT 0, paid_at INTEGER)`)
  const pay = db.prepare('INSERT INTO payments (id, provider, method, amount, status, test_mode) VALUES (?, ?, ?, ?, ?, ?)')
  pay.run('a', 'yookassa', 'sbp', 100_000, 'succeeded', 0) // 1000 ₽, 3.5 % → 965 ₽ (November, below)
  pay.run('b', null, 'bank_card', 100_000, 'succeeded', 0) // ЮKassa by default, 4.27 % → 957.30 ₽
  pay.run('c', 'yookassa', 'sbp', 100_000, 'canceled', 0) // not paid
  pay.run('d', 'yookassa', 'sbp', 100_000, 'succeeded', 1) // a test payment
  pay.run('e', 'bezebee', 'bezebee', 50_000, 'succeeded', 0) // 500 ₽, 5 % → 475 ₽
  pay.run('f', 'bezebee', 'bezebee', 50_000, 'refunded', 0)
  // 30.11 20:00 UTC is already 1.12 in Bangkok: «b» counts for December, «a» stays in November.
  db.exec(`UPDATE payments SET created_at = ${Date.parse('2026-11-20T10:00:00Z')}`)
  db.exec(`UPDATE payments SET paid_at = ${Date.parse('2026-11-30T20:00:00Z')} WHERE id = 'b'`)
  const ledger = new OwnerPayoutLedger(db, () => Date.parse('2026-12-05T12:00:00Z'))
  ledger.add('owner', { date: '2026-12-04', amount: 1000.5, source: 'yookassa', note: 'Сбер' })
  const summary = ledger.summary()
  const yookassa = summary.sources.find((row) => row.source === 'yookassa')!
  assert.deepEqual(yookassa, {
    source: 'yookassa', label: 'ЮKassa', gross: 2000, fees: 77.7, net: 1922.3, received: 1000.5, owed: 921.8, payments: 2,
    months: [{ month: '2026-12', gross: 1000, fees: 42.7, net: 957.3, payments: 1 }, { month: '2026-11', gross: 1000, fees: 35, net: 965, payments: 1 }],
  })
  const bzb = summary.sources.find((row) => row.source === 'bezebee')!
  assert.equal(bzb.net, 475)
  assert.equal(bzb.owed, 475)
  assert.equal(summary.total.owed, 1396.8)
  assert.equal(summary.entries.length, 1)
  assert.equal(summary.entries[0].note, 'Сбер')
  assert.equal(ledger.remove(summary.entries[0].id), true)
  assert.equal(ledger.remove(999), false)
  assert.equal(ledger.summary().total.received, 0)
})
