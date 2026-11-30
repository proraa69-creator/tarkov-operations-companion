import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { clampSpot, storedSpot, useCarry, type Spot } from './movableSpot'
import { useState } from 'react'

afterEach(() => { localStorage.clear(); document.documentElement.classList.remove('is-carrying-window') })

describe('report 258: windows carried with the mouse', () => {
  it('keeps a carried block whole inside its area', () => {
    const area = { width: 800, height: 600 }
    expect(clampSpot({ x: 790, y: 590 }, 300, 200, area)).toEqual({ x: 500, y: 400 })
    expect(clampSpot({ x: -40, y: -10 }, 300, 200, area)).toEqual({ x: 0, y: 0 })
    expect(clampSpot({ x: 120, y: 80 }, 300, 200, area)).toEqual({ x: 120, y: 80 })
    // a block taller than the map keeps its top in sight
    expect(clampSpot({ x: 10, y: 300 }, 100, 900, area)).toEqual({ x: 10, y: 0 })
  })

  it('remembers the place across restarts and forgets a broken one', () => {
    const spot = storedSpot('test-spot')
    expect(spot.read()).toBeNull()
    spot.set({ x: 12.4, y: 40.6 })
    expect(JSON.parse(localStorage.getItem('test-spot')!)).toEqual({ x: 12, y: 41 })
    expect(storedSpot('test-spot').read()).toEqual({ x: 12, y: 41 })
    localStorage.setItem('test-spot', '{"x":"a"}')
    expect(storedSpot('test-spot').read()).toBeNull()
  })

  it('a carry moves the block and swallows the click that ends it; a short press stays a click', () => {
    const clicks: string[] = []
    function Box() {
      const [spot, setSpot] = useState<Spot>({ x: 10, y: 20 })
      const carry = useCarry({ origin: () => spot, onMove: setSpot, onDrop: setSpot })
      return <button type="button" onPointerDown={carry} onClick={() => clicks.push('click')}>{`${spot.x},${spot.y}`}</button>
    }
    render(<Box />)
    const button = screen.getByRole('button')
    fireEvent.pointerDown(button, { button: 0, clientX: 100, clientY: 100, pointerType: 'mouse' })
    act(() => { window.dispatchEvent(new MouseEvent('pointermove', { clientX: 140, clientY: 130 })) })
    expect(button.textContent).toBe('50,50')
    act(() => { window.dispatchEvent(new MouseEvent('pointerup', { clientX: 140, clientY: 130 })) })
    fireEvent.click(button)
    expect(clicks).toEqual([])

    fireEvent.pointerDown(button, { button: 0, clientX: 100, clientY: 100, pointerType: 'mouse' })
    act(() => { window.dispatchEvent(new MouseEvent('pointermove', { clientX: 102, clientY: 101 })) })
    act(() => { window.dispatchEvent(new MouseEvent('pointerup', { clientX: 102, clientY: 101 })) })
    fireEvent.click(button)
    expect(clicks).toEqual(['click'])
    expect(button.textContent).toBe('50,50')
  })
})
