import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { OwnerPayoutSummary } from './adminApi'

/** «Учёт выплат» (owner, 05.12.2026): what the services still owe after their fee and the payouts entered. */
const mocks = vi.hoisted(() => ({ ownerPayouts: vi.fn(), addOwnerPayout: vi.fn(), removeOwnerPayout: vi.fn() }))
vi.mock('./adminApi', async (original) => {
  const actual = await original<typeof import('./adminApi')>()
  return { ...actual, adminApi: { ...actual.adminApi, ...mocks } }
})

const { AdminPayoutsSection } = await import('./AdminPayoutsSection')

const summary = (received: number): OwnerPayoutSummary => ({
  generatedAt: '2026-12-05T12:00:00.000Z',
  sources: [{ source: 'yookassa', label: 'ЮKassa', gross: 2000, fees: 77.7, net: 1922.3, received, owed: 1922.3 - received, payments: 2, months: [{ month: '2026-12', gross: 2000, fees: 77.7, net: 1922.3, payments: 2 }] }],
  total: { gross: 2000, fees: 77.7, net: 1922.3, received, owed: 1922.3 - received, payments: 2 },
  entries: received ? [{ id: 1, date: '2026-12-05', amount: received, source: 'yookassa', createdAt: '2026-12-05T12:00:00.000Z' }] : [],
})

describe('«Учёт выплат» in the admin app', () => {
  afterEach(() => { cleanup(); for (const mock of Object.values(mocks)) mock.mockReset() })

  it('shows what is still owed and adds a payout that reached the card', async () => {
    mocks.ownerPayouts.mockResolvedValue(summary(0))
    mocks.addOwnerPayout.mockResolvedValue(summary(1000.5))
    render(<AdminPayoutsSection refreshKey={0} />)
    expect((await screen.findAllByText(/1\s922,30 ₽/)).length).toBeGreaterThan(0)
    expect(screen.getByText('ЮKassa должна')).toBeTruthy()
    expect(screen.getByText('декабрь 2026 г.')).toBeTruthy()
    expect(screen.getByText('Выплат пока не записано')).toBeTruthy()

    fireEvent.change(screen.getByLabelText('Сумма, ₽'), { target: { value: '1 000,50' } })
    fireEvent.click(screen.getByRole('button', { name: 'Добавить' }))
    await waitFor(() => expect(mocks.addOwnerPayout).toHaveBeenCalledWith(expect.objectContaining({ amount: 1000.5, source: 'yookassa' })))
    expect((await screen.findAllByText(/921,80 ₽/)).length).toBeGreaterThan(0)
  })
})
