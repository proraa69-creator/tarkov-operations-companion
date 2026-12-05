/**
 * «Учёт выплат» from the server's folder (owner, 05.12.2026: «я буду кидать скриншоты или суммы, сколько я получил, ты будешь
 * вносить мои выплаты»): the payouts the owner reports in the chat go into the same table as the admin app's form, and the
 * admin app shows the new sums at its next look (it asks every 15 s while the tab is open).
 *
 *   node --import tsx src/cli/ownerPayout.ts                                    what each service still owes
 *   node --import tsx src/cli/ownerPayout.ts add 2026-12-05 15000 yookassa "Сбер"
 *   node --import tsx src/cli/ownerPayout.ts remove <id>
 */
import { openDatabase, resolveDbPath } from '../services/database.js'
import { OwnerPayoutLedger, PAYOUT_SOURCES, type PayoutSource } from '../services/ownerPayouts.js'

const ACTOR = 'Claude (по просьбе владельца)'
const [command, ...args] = process.argv.slice(2)
const db = openDatabase(resolveDbPath())
const ledger = new OwnerPayoutLedger(db)
const audit = (action: string, details: unknown) => db.prepare('INSERT INTO owner_audit_log (at, actor, action, target, details) VALUES (?, ?, ?, ?, ?)')
  .run(Date.now(), ACTOR, action, null, JSON.stringify(details))

try {
  if (command === 'add') {
    const [date, amountText, source, ...note] = args
    const amount = Number(String(amountText).replace(',', '.'))
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '') || !(amount > 0) || !(PAYOUT_SOURCES as readonly string[]).includes(source ?? '')) {
      throw new Error(`Usage: add YYYY-MM-DD <roubles> <${PAYOUT_SOURCES.join('|')}> [note]`)
    }
    const entry = { date, amount, source: source as PayoutSource, ...(note.length ? { note: note.join(' ') } : {}) }
    ledger.add(ACTOR, entry)
    audit('owner-payout.add', entry)
  } else if (command === 'remove') {
    const id = Number(args[0])
    if (!ledger.remove(id)) throw new Error(`No payout ${args[0]}`)
    audit('owner-payout.remove', { id })
  } else if (command) {
    throw new Error('Commands: (none) | add | remove')
  }
  const summary = ledger.summary()
  for (const row of summary.sources) console.log(`${row.label}: net ${row.net} received ${row.received} owed ${row.owed} (${row.payments} payments)`)
  console.log(`TOTAL owed ${summary.total.owed} received ${summary.total.received}`)
  for (const entry of summary.entries) console.log(`#${entry.id} ${entry.date} ${entry.amount} ${entry.source}${entry.note ? ` ${entry.note}` : ''}`)
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
} finally {
  db.close()
}
