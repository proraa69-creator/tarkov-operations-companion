import { render, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { IceAxe } from './IceAxe'
import { endOf, hangingAxe, headOf } from './iceAxeBox'

describe('the ice axe of «Лёд»', () => {
  it('hangs with its head where asked and the end of its grip where asked, in the column’s middle (the owner’s picture)', () => {
    const box = hangingAxe({ left: 200, right: 500, head: 100, end: 400 })!
    expect(headOf(box)).toBeCloseTo(100)
    expect(endOf(box)).toBeCloseTo(400)
    expect(box.left + box.width / 2).toBeCloseTo(350)
    expect(box.width).toBeLessThan(box.height / 2)
  })

  it('keeps the end of its grip where it is when the column is narrow or the hang longer than the picture', () => {
    const narrow = hangingAxe({ left: 100, right: 160, head: 100, end: 400 })!
    expect(narrow.width).toBeCloseTo(60)
    expect(endOf(narrow)).toBeCloseTo(400)
    expect(headOf(narrow)).toBeGreaterThan(100)
    const long = hangingAxe({ left: 0, right: 2000, head: 0, end: 2000 })!
    expect(long.height).toBe(460)
    expect(endOf(long)).toBeCloseTo(2000)
  })

  it('stays away where it would be too small', () => {
    expect(hangingAxe({ left: 0, right: 30, head: 0, end: 400 })).toBeNull()
    expect(hangingAxe({ left: 0, right: 400, head: 100, end: 180 })).toBeNull()
    expect(hangingAxe({ left: 300, right: 200, head: 0, end: 400 })).toBeNull()
  })

  it('ties itself to «Текущие задания», so the axe goes wherever the block goes, and lets go of it when gone', async () => {
    document.body.innerHTML = '<main class="content"><section class="panel current-tasks"><div class="panel-body"></div></section></main>'
    const panel = document.querySelector('.current-tasks')!
    const view = render(<IceAxe />)
    await waitFor(() => expect(panel.hasAttribute('data-winter-ice-axe')).toBe(true))
    view.unmount()
    expect(panel.hasAttribute('data-winter-ice-axe')).toBe(false)
  })

  it('shows nothing where there is no «Текущие задания»', () => {
    document.body.innerHTML = '<main class="content"></main>'
    const view = render(<IceAxe />)
    expect(view.container.querySelector('img')).toBeNull()
    view.unmount()
  })
})
