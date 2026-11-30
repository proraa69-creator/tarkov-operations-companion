import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { useAdminTextSelection } from './adminTextSelection'

function Screen() { useAdminTextSelection(); return <p>admin</p> }

describe('owner 30.11.2026: text selects on the admin screens only', () => {
  it('marks the page while an admin screen is open, also with two at once', () => {
    const root = document.documentElement
    const first = render(<Screen />)
    const second = render(<Screen />)
    expect(root.hasAttribute('data-admin-select')).toBe(true)
    first.unmount()
    expect(root.hasAttribute('data-admin-select')).toBe(true)
    second.unmount()
    expect(root.hasAttribute('data-admin-select')).toBe(false)
  })

  it('the stylesheet lets the marked page select, the players\' page stays unselectable', () => {
    const css = readFileSync(join(__dirname, '../styles/global.css'), 'utf8')
    expect(css).toMatch(/body \{ -webkit-user-select: none; user-select: none; \}/)
    expect(css).toMatch(/:root\[data-admin-select\] :is\(body, body \*\) \{ -webkit-user-select: text; user-select: text;/)
  })
})
