import { render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { IcePatterns } from './BlockPatterns'

function page() {
  document.body.innerHTML = `<main class="content">
    <section class="panel" id="a"><div class="panel stat-card" id="inner"></div></section>
    <div class="stat-card" id="b"></div>
  </main>`
  return (id: string) => document.getElementById(id)!
}

describe('each block its own look', () => {
  afterEach(() => { document.body.innerHTML = ''; vi.useRealTimers() })

  it('«Лёд»: every outer block its own piece of the ice, the blocks inside them none, gone with the scheme', () => {
    const block = page()
    const view = render(<IcePatterns />)
    for (const id of ['a', 'b']) {
      expect(block(id).style.getPropertyValue('--ice-at')).toMatch(/^-?\d+px -?\d+px$/)
      expect(block(id).dataset.ice).toBe('1')
    }
    expect(block('inner').style.getPropertyValue('--ice-at')).toBe('')
    view.unmount()
    expect(block('a').style.getPropertyValue('--ice-at')).toBe('')
    expect(block('a').dataset.ice).toBeUndefined()
  })

  it('a block that comes later gets its own, the others keep theirs', async () => {
    vi.useFakeTimers()
    const block = page()
    render(<IcePatterns />)
    const before = block('a').style.getPropertyValue('--ice-at')
    expect(before).toMatch(/^-?\d+px -?\d+px$/)
    const later = document.createElement('section')
    later.className = 'panel'
    document.querySelector('.content')!.appendChild(later)
    await Promise.resolve()
    vi.advanceTimersByTime(400)
    expect(later.style.getPropertyValue('--ice-at')).toMatch(/^-?\d+px -?\d+px$/)
    expect(block('a').style.getPropertyValue('--ice-at')).toBe(before)
  })
})
