import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Coins } from 'lucide-react'
import type { RaidMode } from '../domain/types'
import { fleaRatesOf } from '../data/screenFleaPrices'
import type { FleaRates } from '../import/fleaScreen'
import { BOUGHT_CURRENCIES, buyCurrency, CURRENCY_SELLER, type BoughtCurrency } from './currency'
import './currencyConverter.css'

/**
 * «Обмен валют» in «Торговля», left of «Купленные» (report 266): roubles to dollars at Peacekeeper's or to euros at Skier's,
 * the game's only exchanges (src/trading/currency.ts), at the rates of the mode played; whole units and the roubles left.
 */
export function CurrencyConverter({ mode, locale }: { mode: RaidMode; locale: string }) {
  const t = (ru: string, en: string) => locale === 'en' ? en : ru
  const [open, setOpen] = useState(false)
  const [amount, setAmount] = useState('100000')
  const [to, setTo] = useState<BoughtCurrency>('$')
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
  const roubles = Number(amount.replace(/\s/g, ''))
  const bought = rates ? buyCurrency(roubles, to, rates) : undefined
  const number = (value: number) => value.toLocaleString(locale === 'en' ? 'en-US' : 'ru-RU')
  const seller = (currency: BoughtCurrency) => locale === 'en' ? CURRENCY_SELLER[currency].en : CURRENCY_SELLER[currency].ru
  const label = t('Обмен валют', 'Currency exchange')
  return <div className="currency-converter" ref={root}>
    <div className="mode-switch">
      <button type="button" className={open ? 'active' : ''} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((state) => !state)}><Coins size={13} aria-hidden="true" /> {label}</button>
    </div>
    {open && <div className="currency-converter-panel" role="dialog" aria-label={label}>
      <div className="currency-converter-row">
        <input className="input" inputMode="numeric" value={amount} aria-label={t('Рубли', 'Roubles')} onChange={(event) => setAmount(event.target.value.replace(/[^\d\s]/g, ''))} />
        <span className="currency-converter-unit">₽</span>
        <ArrowRight size={14} aria-hidden="true" className="currency-converter-arrow" />
        <div className="mode-switch currency-converter-to" role="group" aria-label={t('В валюту', 'To')}>
          {BOUGHT_CURRENCIES.map((currency) => <button key={currency} type="button" className={to === currency ? 'active' : ''} aria-pressed={to === currency} onClick={() => setTo(currency)}>{currency}</button>)}
        </div>
      </div>
      <strong className="currency-converter-result mono">{bought ? `${number(bought.units)} ${to}` : rates ? t('Курс не известен', 'Rate not known') : t('Загрузка курса…', 'Loading the rate…')}</strong>
      {bought && <small className="currency-converter-left">{t('Потратите', 'You spend')} {number(bought.spent)} ₽ · {t('останется', 'left')} {number(bought.left)} ₽</small>}
      {rates && <small className="currency-converter-rates">
        {BOUGHT_CURRENCIES.map((currency) => rates[currency] ? <span key={currency}>1 {currency} = {number(Math.round(rates[currency]!))} ₽ · {seller(currency)}</span> : null)}
        <span>{t('Торговцы валюту не покупают: обмен только за рубли.', 'Traders do not buy money: roubles only.')}</span>
      </small>}
    </div>}
  </div>
}
