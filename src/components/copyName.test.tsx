import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CopiedNotice, CopyNameButton, copyNameProps } from './copyName'

let written: string[] = []
beforeEach(() => {
  written = []
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn(async (text: string) => { written.push(text) }) } })
})
afterEach(() => { Reflect.deleteProperty(navigator, 'clipboard') })

describe('report 263 and the owner\'s double click: an item\'s name to the clipboard', () => {
  it('a double click on a name copies it, and «Скопировано» shows', async () => {
    render(<><CopiedNotice /><h2 {...copyNameProps('Ключ от выхода из Завода')}><span>Ключ от выхода из Завода</span></h2></>)
    await act(async () => { fireEvent.doubleClick(screen.getByText('Ключ от выхода из Завода')) })
    expect(written).toEqual(['Ключ от выхода из Завода'])
    expect(screen.getByRole('status').textContent).toBe('Скопировано')
  })

  it('the square button copies without opening the row under it', async () => {
    const opened = vi.fn()
    render(<><CopiedNotice /><div onClick={opened}><CopyNameButton name="Защищённая кассета с магнитной плёнкой" /></div></>)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Скопировать название' })) })
    expect(written).toEqual(['Защищённая кассета с магнитной плёнкой'])
    expect(opened).not.toHaveBeenCalled()
  })

  it('a double click elsewhere copies nothing', async () => {
    render(<><CopiedNotice /><p>Просто текст</p></>)
    await act(async () => { fireEvent.doubleClick(screen.getByText('Просто текст')) })
    expect(written).toEqual([])
  })
})
