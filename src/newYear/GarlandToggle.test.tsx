import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GarlandToggle } from './GarlandToggle'
import { setGarlandShown, useGarlandShown } from './newYear'

function Shown() {
  return <span data-testid="shown">{useGarlandShown() ? 'on' : 'off'}</span>
}

// Owner, 01.12.2026: «там где кнопка снег, добавь кнопку включить выключить герлянду, если выключить то она исчезает»
describe('«Гирлянда» in the scheme menu', () => {
  afterEach(() => { vi.useRealTimers(); act(() => setGarlandShown(true)) })

  it('turns the garland off and on, kept on this PC, in the New Year season only', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-05T12:00:00'))
    render(<><GarlandToggle /><Shown /></>)
    const button = screen.getByRole('button', { name: 'Гирлянда' })
    expect(button).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(button)
    expect(screen.getByTestId('shown')).toHaveTextContent('off')
    expect(button).toHaveAttribute('aria-pressed', 'false')
    expect(localStorage.getItem('raidos-new-year-garland-shown-v1')).toBe('0')
    fireEvent.click(button)
    expect(screen.getByTestId('shown')).toHaveTextContent('on')
  })

  it('no button out of the season', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-03-05T12:00:00'))
    render(<GarlandToggle />)
    expect(screen.queryByRole('button', { name: 'Гирлянда' })).toBeNull()
  })
})
