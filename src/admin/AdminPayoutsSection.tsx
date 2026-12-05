import { useCallback, useEffect, useState } from 'react'
import { Banknote, Trash2 } from 'lucide-react'
import { uiText } from '../i18n/renderText'
import { ownerDayAgo } from '../shared/ownerTime'
import { adminApi, type OwnerPayoutSource, type OwnerPayoutSummary } from './adminApi'
import { count, dateOnly, errorText } from './adminFormat'
import { AdminLoading } from './adminShared'

const SOURCES: Array<{ id: OwnerPayoutSource; label: string }> = [
  { id: 'yookassa', label: 'ЮKassa' },
  { id: 'bezebee', label: 'BZB' },
  { id: 'boosty', label: 'Boosty' },
  { id: 'other', label: 'Другое' },
]
const SOURCE_LABEL = Object.fromEntries(SOURCES.map((source) => [source.id, source.label])) as Record<OwnerPayoutSource, string>
/** How often the open tab asks again (owner, 05.12.2026: «расчёты должны считаться моментально»). */
const REFRESH_MS = 15_000
const kopecks = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const rub = (value: number) => `${kopecks.format(value)} ₽`
const monthFormat = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const monthName = (month: string) => /^\d{4}-\d{2}$/.test(month) ? monthFormat.format(new Date(`${month}-15T12:00:00Z`)) : month

/**
 * «Учёт выплат» (owner, 05.12.2026: «я буду вручную забивать, сколько мне пришло на Сбер… ты будешь показывать, сколько мне
 * ещё должны… чистыми, с учётом процентов»). Per payment service: paid by players, its fee, what is left («чистыми»), what
 * reached the card and what it still owes; below, the form for a new payout and the payouts entered, each can be removed.
 */
export function AdminPayoutsSection({ refreshKey }: { refreshKey: number }) {
  const [data, setData] = useState<OwnerPayoutSummary | null>(null)
  const [error, setError] = useState('')
  const [date, setDate] = useState(() => ownerDayAgo(0))
  const [amount, setAmount] = useState('')
  const [source, setSource] = useState<OwnerPayoutSource>('yookassa')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    let active = true
    adminApi.ownerPayouts().then(
      (value) => { if (active) { setData(value); setError('') } },
      (reason: unknown) => { if (active) setError(errorText(reason)) },
    )
    return () => { active = false }
  }, [])
  useEffect(() => load(), [load, refreshKey])
  // The payouts entered elsewhere (the other admin app, the server's ownerPayout.ts) show up by themselves.
  useEffect(() => {
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') load() }, REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [load])

  const value = Number(amount.replace(/\s/g, '').replace(',', '.'))
  const valid = Number.isFinite(value) && value > 0 && /^\d{4}-\d{2}-\d{2}$/.test(date)

  const add = async () => {
    if (!valid || busy) return
    setBusy(true)
    try {
      setData(await adminApi.addOwnerPayout({ date, amount: Math.round(value * 100) / 100, source, ...(note.trim() ? { note: note.trim() } : {}) }))
      setAmount('')
      setNote('')
      setError('')
    } catch (reason) {
      setError(errorText(reason))
    } finally {
      setBusy(false)
    }
  }
  const remove = async (id: number) => {
    if (busy || !window.confirm(uiText('Удалить эту выплату?'))) return
    setBusy(true)
    try {
      setData(await adminApi.removeOwnerPayout(id))
    } catch (reason) {
      setError(errorText(reason))
    } finally {
      setBusy(false)
    }
  }

  if (!data) return error ? <div className="admin-inline-error" role="alert">{uiText(error)}</div> : <AdminLoading />
  return <>
    {error && <div className="admin-inline-error" role="alert">{uiText(error)}</div>}
    {/* Each service apart (owner, 05.12.2026: «разделяя ещё, сколько мне должны BZB и сколько мне должны ЮKassa»). */}
    <div className="admin-overview admin-payout-total">
      {data.sources.map((row) => <article key={row.source}><span><Banknote size={16} />{uiText(`${row.label}: ждём`)}</span><strong>{rub(row.owed)}</strong><small>{uiText(`доход ${rub(row.net)} · выплачено ${rub(row.received)}`)}</small></article>)}
      <article><span>{uiText('В ожидании выплаты')}</span><strong>{rub(data.total.owed)}</strong><small>{uiText(`доход ${rub(data.total.net)} · выплачено ${rub(data.total.received)}`)}</small></article>
    </div>

    <section className="admin-block">
      <div className="admin-block-title"><div><span>{uiText('По платёжным системам')}</span></div></div>
      <div className="admin-list">
        {data.sources.map((row) => <div className="admin-payout-source" key={row.source}>
          <div className="admin-payout-source-head"><strong>{row.label}</strong><small>{uiText(`оплат: ${count.format(row.payments)}`)}</small></div>
          <dl>
            <dt>{uiText('Оплатили игроки')}</dt><dd>{rub(row.gross)}</dd>
            <dt>{uiText('Комиссия')}</dt><dd>−{rub(row.fees)}</dd>
            <dt>{uiText('Доход (после комиссии)')}</dt><dd>{rub(row.net)}</dd>
            <dt>{uiText('Выплачено')}</dt><dd>−{rub(row.received)}</dd>
            <dt className="admin-payout-owed">{uiText('В ожидании выплаты')}</dt><dd className="admin-payout-owed">{rub(row.owed)}</dd>
          </dl>
          {row.months && row.months.length > 0 && <details className="admin-payout-months">
            <summary>{uiText('Оплаты по месяцам')}</summary>
            <table>
              <thead><tr><th>{uiText('Месяц')}</th><th>{uiText('Оплат')}</th><th>{uiText('Оплатили')}</th><th>{uiText('Доход')}</th></tr></thead>
              <tbody>{row.months.map((month) => <tr key={month.month}><td>{monthName(month.month)}</td><td>{count.format(month.payments)}</td><td>{rub(month.gross)}</td><td>{rub(month.net)}</td></tr>)}</tbody>
            </table>
          </details>}
        </div>)}
        {!data.sources.length && <p className="admin-payout-empty">{uiText('Оплат пока нет')}</p>}
      </div>
    </section>

    <section className="admin-block">
      <div className="admin-block-title"><div><span>{uiText('Добавить выплату')}</span></div></div>
      <form className="admin-filter-grid" onSubmit={(event) => { event.preventDefault(); void add() }}>
        <label>{uiText('Сумма, ₽')}<input className="input" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0" aria-label={uiText('Сумма, ₽')} /></label>
        <label>{uiText('Дата')}<input className="input" type="date" value={date} onChange={(event) => setDate(event.target.value)} aria-label={uiText('Дата')} /></label>
        <label>{uiText('Откуда')}<select className="select" value={source} onChange={(event) => setSource(event.target.value as OwnerPayoutSource)} aria-label={uiText('Откуда')}>
          {SOURCES.map((item) => <option key={item.id} value={item.id}>{uiText(item.label)}</option>)}
        </select></label>
        <label>{uiText('Заметка')}<input className="input" value={note} maxLength={200} onChange={(event) => setNote(event.target.value)} aria-label={uiText('Заметка')} /></label>
        <button type="submit" className="button primary admin-payout-add" disabled={!valid || busy}>{uiText('Добавить')}</button>
      </form>
    </section>

    <section className="admin-block">
      <div className="admin-block-title"><div><span>{uiText('Выплачено')}</span></div></div>
      <div className="admin-list">
        {data.entries.map((entry) => <div className="admin-payout-entry" key={entry.id}>
          <div className="admin-row-copy"><strong>{rub(entry.amount)}</strong><small>{uiText(SOURCE_LABEL[entry.source] ?? entry.source)}{entry.note ? ` · ${entry.note}` : ''}</small></div>
          <div className="admin-row-side"><small>{dateOnly(`${entry.date}T12:00:00+07:00`)}</small></div>
          <button type="button" className="icon-button" onClick={() => void remove(entry.id)} disabled={busy} aria-label={uiText('Удалить')}><Trash2 size={16} /></button>
        </div>)}
        {!data.entries.length && <p className="admin-payout-empty">{uiText('Выплат пока не записано')}</p>}
      </div>
    </section>
    <p className="admin-summary-note">{uiText('Комиссии: ЮKassa 3,5–4,27 % по способу оплаты, BZB 5 %. Возвраты и тестовые оплаты не считаются.')}</p>
  </>
}
