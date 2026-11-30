import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { buyCurrency } from './currency'

vi.mock('../data/screenFleaPrices', () => ({ fleaRatesOf: vi.fn(async () => ({ '$': 140, '€': 160 })) }))
const { CurrencyConverter } = await import('./CurrencyConverter')

// Report 266; owner, 30.11.2026: «можно менять только те валюты, которые можно поменять… в самой игре».
describe('«Обмен валют» in «Торговля»', () => {
  const rates = { '$': 140, '€': 160 }

  it('roubles to dollars or euros, whole units as the traders sell them, and the roubles left', () => {
    expect(buyCurrency(14_000, '$', rates)).toEqual({ units: 100, spent: 14_000, left: 0 })
    expect(buyCurrency(1_000, '€', rates)).toEqual({ units: 6, spent: 960, left: 40 })
    expect(buyCurrency(1_000, '$', {})).toBeUndefined()
  })

  it('only the game\'s exchanges: from roubles, to $ or €', async () => {
    render(<CurrencyConverter mode="pvp" locale="ru" />)
    fireEvent.click(screen.getByRole('button', { name: /Обмен валют/ }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Рубли' }), { target: { value: '14000' } })
    expect(await screen.findByText('100 $')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '€' }))
    expect(await screen.findByText('87 €')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Поменять местами' })).toBeNull()
    expect(screen.getByText(/1 € = 160 ₽ · Лыжник/)).toBeInTheDocument()
  })
})
