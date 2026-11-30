import { useEffect, useRef, useState } from 'react'
import { ArrowLeftRight, Coins } from 'lucide-react'
import type { RaidMode } from '../domain/types'
import { fleaRatesOf } from '../data/screenFleaPrices'
import type { FleaRates } from '../import/fleaScreen'
import { convertCurrency, CURRENCIES, roundCurrency, type Currency } from './currency'
import './currencyConverter.css'

/**
 * «Обмен валют» in «Торговля», left of «Купленные» (report 266): the amount, the currency the player has and the one he
 * needs, swapped by the arrow; the result at the rates of the mode played.
 */
export function CurrencyConverter({ mode, locale }: { mode: RaidMode; locale: string }) {
  const t = (ru: string, en: string) => locale === 'en' ? en : ru
  const [open, setOpen] = useState(false)
  const [amount, setAmount] = useState('1000')
  const [from, setFrom] = useState<Currency>('₽')
  const [to, setTo] = useState<Currency>('$')
  const root = useRef<HTMLDivElement>(null)
  // the rates of the mode, asked for once the panel opens (fleaRatesOf keeps them an hour)
  const [rates, setRates] = useState<FleaRates | undefined>()
  useEffect(() => {
    if (!open) return
    let live = true
    void fleaRatesOf(mode).then((found) => { if (live) setRates(found) })
    return () => { live = false }
  }, [open, mode])
  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false) }
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', key) }
  }, [open])
  const number = Number(amount.replace(/\s/g, '').replace(',', '.'))
  const result = rates ? convertCurrency(number, from, to, rates) : undefined
  const format = (value: number, currency: Currency) => `${roundCurrency(currency, value).toLocaleString(locale === 'en' ? 'en-US' : 'ru-RU')} ${currency}`
  const label = t('Обмен валют', 'Currency exchange')
  return <div className="currency-converter" ref={root}>
    <div className="mode-switch">
      <button type="button" className={open ? 'active' : ''} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((state) => !state)}><Coins size={13} aria-hidden="true" /> {label}</button>
    </div>
    {open && <div className="currency-converter-panel" role="dialog" aria-label={label}>
      <div className="currency-converter-row">
        <input className="input" inputMode="decimal" value={amount} aria-label={t('Сумма', 'Amount')} onChange={(event) => setAmount(event.target.value.replace(/[^\d\s.,]/g, ''))} />
        <select className="select" value={from} aria-label={t('Из валюты', 'From')} onChange={(event) => setFrom(event.target.value as Currency)}>{CURRENCIES.map((entry) => <option key={entry}>{entry}</option>)}</select>
        <button type="button" className="icon-button currency-converter-swap" aria-label={t('Поменять местами', 'Swap')} title={t('Поменять местами', 'Swap')} onClick={() => { setFrom(to); setTo(from) }}><ArrowLeftRight size={14} aria-hidden="true" /></button>
        <select className="select" value={to} aria-label={t('В валюту', 'To')} onChange={(event) => setTo(event.target.value as Currency)}>{CURRENCIES.map((entry) => <option key={entry}>{entry}</option>)}</select>
      </div>
      <strong className="currency-converter-result mono">{result !== undefined ? format(result, to) : rates ? t('Курс не известен', 'Rate not known') : t('Загрузка курса…', 'Loading the rate…')}</strong>
      {rates && <small className="currency-converter-rates">
        {rates['$'] ? <span>1 $ = {format(rates['$'], '₽')} · {t('Миротворец', 'Peacekeeper')}</span> : null}
        {rates['€'] ? <span>1 € = {format(rates['€'], '₽')} · {t('Лыжник', 'Skier')}</span> : null}
      </small>}
    </div>}
  </div>
}
