import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { convertCurrency, roundCurrency } from './currency'

vi.mock('../data/screenFleaPrices', () => ({ fleaRatesOf: vi.fn(async () => ({ '$': 140, '€': 160 })) }))
const { CurrencyConverter } = await import('./CurrencyConverter')

// Report 266; owner, 30.11.2026: «рубли на доллары… евро на доллары, доллары на евро… Любую валюту на любую».
describe('«Обмен валют» in «Торговля»', () => {
  const rates = { '$': 140, '€': 160 }

  it('any currency to any at the game rates, through roubles', () => {
    expect(convertCurrency(14_000, '₽', '$', rates)).toBe(100)
    expect(convertCurrency(100, '$', '₽', rates)).toBe(14_000)
    expect(convertCurrency(100, '€', '$', rates)).toBeCloseTo(114.2857, 3)
    expect(convertCurrency(100, '$', '€', rates)).toBe(87.5)
    expect(convertCurrency(5, '€', '€', rates)).toBe(5)
    expect(convertCurrency(100, '$', '₽', {})).toBeUndefined()
    expect(roundCurrency('$', 114.2857)).toBe(114.29)
    expect(roundCurrency('₽', 1234.6)).toBe(1235)
  })

  it('the button opens the panel; the arrow swaps the currencies', async () => {
    render(<CurrencyConverter mode="pvp" locale="ru" />)
    fireEvent.click(screen.getByRole('button', { name: /Обмен валют/ }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Сумма' }), { target: { value: '14000' } })
    expect(await screen.findByText('100 $')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Поменять местами' }))
    expect(screen.getByRole('combobox', { name: 'Из валюты' })).toHaveValue('$')
    expect(await screen.findByText(/1\s960\s000\s₽/)).toBeInTheDocument()
  })
})
