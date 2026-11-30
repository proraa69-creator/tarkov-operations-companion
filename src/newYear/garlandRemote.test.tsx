import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The remote on the garland's wire (owner, 26.11.2026: «Верхняя вкл-выкл, а нижняя… смена режима… Кнопки должны
 * нажиматься… Должна нажиматься плавно с таким небольшим щелчком. Чик-чик»): down under the pointer with one click, up
 * with the other, and the act on letting go.
 */
const mocks = vi.hoisted(() => ({ click: vi.fn() }))
vi.mock('./switchClick', () => ({ playSwitchClick: mocks.click }))

const { GarlandRemote } = await import('./GarlandOverlay')
const { garlandState, GARLAND_MODES, setGarland } = await import('./newYear')
const { LocaleProvider } = await import('../i18n/LocaleProvider')

describe('new year: the garland remote', () => {
  beforeEach(() => { localStorage.clear(); setGarland({ on: true, mode: 0 }) })
  afterEach(() => { cleanup(); mocks.click.mockReset() })

  it('the upper button goes down with a click, comes up with another and switches the garland off, then on', () => {
    render(<LocaleProvider><GarlandRemote /></LocaleProvider>)
    const power = screen.getByRole('button', { name: 'Выключить гирлянду' })
    fireEvent.pointerDown(power, { button: 0, pointerId: 1 })
    expect(power).toHaveClass('is-down')
    expect(mocks.click).toHaveBeenLastCalledWith('down')
    expect(garlandState().on).toBe(true)
    act(() => { fireEvent.pointerUp(power, { button: 0, pointerId: 1 }) })
    expect(power).not.toHaveClass('is-down')
    expect(mocks.click).toHaveBeenLastCalledWith('up')
    expect(garlandState().on).toBe(false)
    expect(screen.getByRole('status')).toHaveTextContent('Выключено')
    const again = screen.getByRole('button', { name: 'Включить гирлянду' })
    fireEvent.pointerDown(again, { button: 0, pointerId: 1 })
    act(() => { fireEvent.pointerUp(again, { button: 0, pointerId: 1 }) })
    expect(garlandState().on).toBe(true)
  })

  it('the lower button steps to the next mode and says which', () => {
    render(<LocaleProvider><GarlandRemote /></LocaleProvider>)
    const mode = screen.getByRole('button', { name: /Следующий режим/ })
    fireEvent.pointerDown(mode, { button: 0, pointerId: 2 })
    act(() => { fireEvent.pointerUp(mode, { button: 0, pointerId: 2 }) })
    expect(garlandState().mode).toBe(1)
    expect(screen.getByRole('status')).toHaveTextContent(GARLAND_MODES[1].ru)
    expect(mocks.click.mock.calls.map(([kind]) => kind)).toEqual(['down', 'up'])
  })

  it('a press let go in the wide margin round a button counts; over the other button it does not (owner, 28.11.2026: «чтобы попадал курсор легче»)', () => {
    render(<LocaleProvider><GarlandRemote /></LocaleProvider>)
    const power = screen.getByRole('button', { name: 'Выключить гирлянду' })
    const mode = screen.getByRole('button', { name: /Следующий режим/ })
    const hit = vi.fn<(x: number, y: number) => Element | null>(() => power)
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: hit })
    try {
      // the page says the margin round the button is the button: a release there switches it
      fireEvent.pointerDown(power, { button: 0, pointerId: 4 })
      act(() => { fireEvent.pointerUp(power, { button: 0, pointerId: 4, clientX: 40, clientY: 30 }) })
      expect(garlandState().on).toBe(false)
      // let go over the other button: nothing
      hit.mockReturnValue(mode)
      fireEvent.pointerDown(power, { button: 0, pointerId: 5 })
      act(() => { fireEvent.pointerUp(power, { button: 0, pointerId: 5, clientX: 40, clientY: 60 }) })
      expect(garlandState().on).toBe(false)
    } finally {
      Reflect.deleteProperty(document, 'elementFromPoint')
    }
  })

  it('a pointer that slid off the button lets it up without acting', () => {
    render(<LocaleProvider><GarlandRemote /></LocaleProvider>)
    const power = screen.getByRole('button', { name: 'Выключить гирлянду' })
    fireEvent.pointerDown(power, { button: 0, pointerId: 3 })
    act(() => { fireEvent.pointerUp(power, { button: 0, pointerId: 3, clientX: 500, clientY: 500 }) })
    expect(power).not.toHaveClass('is-down')
    expect(garlandState().on).toBe(true)
  })
})
