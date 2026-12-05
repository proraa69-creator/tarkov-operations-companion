/**
 * «Учёт выплат» (owner, 05.12.2026: «я буду вручную забивать, сколько мне пришло на Сбер… и ты будешь показывать, сколько мне
 * ещё должны… чистыми, с учётом процентов»). The owner enters each payout that reached his card; the server counts what the
 * payment services owe him: every paid payment of a service minus its fee (src/shared/revenue.ts, the same rates as «чистыми»
 * in the admin panel), minus the payouts he entered for that service. The streamers' share is not taken off: the service pays
 * the whole sum to the owner and he pays the streamers himself. Test payments and refunded ones are left out.
 *
 * Amounts are kept in kopecks and answered in roubles.
 */
import type { DatabaseSync } from 'node:sqlite'
import { providerFee } from '../../../src/shared/revenue'

export const PAYOUT_SOURCES = ['yookassa', 'bezebee', 'boosty', 'other'] as const
export type PayoutSource = typeof PAYOUT_SOURCES[number]

const LABEL: Record<PayoutSource, string> = { yookassa: 'ЮKassa', bezebee: 'BZB', boosty: 'Boosty', other: 'Другое' }

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS owner_payouts_received (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    received_on TEXT NOT NULL,
    amount INTEGER NOT NULL CHECK (amount > 0),
    source TEXT NOT NULL,
    note TEXT,
    actor TEXT NOT NULL,
    created_at INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS owner_payouts_received_on ON owner_payouts_received(received_on);
`

export interface OwnerPayoutEntry { id: number; date: string; amount: number; source: PayoutSource; note?: string; createdAt: string }
export interface OwnerPayoutRow { source: PayoutSource; label: string; gross: number; fees: number; net: number; received: number; owed: number; payments: number }
export interface OwnerPayoutSummary {
  generatedAt: string
  sources: OwnerPayoutRow[]
  total: Omit<OwnerPayoutRow, 'source' | 'label'>
  entries: OwnerPayoutEntry[]
}

const rub = (kopecks: number) => Math.round(kopecks) / 100

export class OwnerPayoutLedger {
  constructor(private readonly db: DatabaseSync, private readonly now: () => number = Date.now) {
    this.db.exec(SCHEMA)
  }

  add(actor: string, input: { date: string; amount: number; source: PayoutSource; note?: string }) {
    const kopecks = Math.round(input.amount * 100)
    this.db.prepare('INSERT INTO owner_payouts_received (received_on, amount, source, note, actor, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(input.date, kopecks, input.source, input.note?.trim() || null, actor, this.now())
  }

  remove(id: number) {
    return Number(this.db.prepare('DELETE FROM owner_payouts_received WHERE id = ?').run(id).changes) > 0
  }

  summary(): OwnerPayoutSummary {
    const due = new Map<PayoutSource, { gross: number; fees: number; payments: number }>()
    const hasPayments = Boolean(this.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'payments'").get())
    if (hasPayments) {
      const groups = this.db.prepare(`SELECT COALESCE(provider, 'yookassa') AS provider, method, COALESCE(SUM(amount), 0) AS gross, COUNT(*) AS n
        FROM payments WHERE status = 'succeeded' AND COALESCE(test_mode, 0) = 0 GROUP BY 1, 2`).all() as Array<Record<string, unknown>>
      for (const group of groups) {
        const provider = String(group.provider)
        const source: PayoutSource = (PAYOUT_SOURCES as readonly string[]).includes(provider) ? provider as PayoutSource : 'other'
        const gross = Number(group.gross)
        const row = due.get(source) ?? { gross: 0, fees: 0, payments: 0 }
        row.gross += gross
        row.fees += providerFee(provider, group.method == null ? null : String(group.method), gross)
        row.payments += Number(group.n)
        due.set(source, row)
      }
    }
    const received = new Map<string, number>()
    for (const row of this.db.prepare('SELECT source, COALESCE(SUM(amount), 0) AS n FROM owner_payouts_received GROUP BY source').all() as Array<Record<string, unknown>>) {
      received.set(String(row.source), Number(row.n))
    }
    const sources = PAYOUT_SOURCES.flatMap((source): OwnerPayoutRow[] => {
      const owed = due.get(source) ?? { gross: 0, fees: 0, payments: 0 }
      const got = received.get(source) ?? 0
      if (!owed.payments && !got) return []
      const net = owed.gross - owed.fees
      return [{ source, label: LABEL[source], gross: rub(owed.gross), fees: rub(owed.fees), net: rub(net), received: rub(got), owed: rub(net - got), payments: owed.payments }]
    })
    const sum = (key: 'gross' | 'fees' | 'net' | 'received' | 'owed' | 'payments') => Math.round(sources.reduce((total, row) => total + row[key], 0) * 100) / 100
    const entries = (this.db.prepare('SELECT id, received_on, amount, source, note, created_at FROM owner_payouts_received ORDER BY received_on DESC, id DESC').all() as Array<Record<string, unknown>>)
      .map((row) => ({
        id: Number(row.id),
        date: String(row.received_on),
        amount: rub(Number(row.amount)),
        source: String(row.source) as PayoutSource,
        ...(row.note == null ? {} : { note: String(row.note) }),
        createdAt: new Date(Number(row.created_at)).toISOString(),
      }))
    return {
      generatedAt: new Date(this.now()).toISOString(),
      sources,
      total: { gross: sum('gross'), fees: sum('fees'), net: sum('net'), received: sum('received'), owed: sum('owed'), payments: sum('payments') },
      entries,
    }
  }
}
