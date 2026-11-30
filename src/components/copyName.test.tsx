import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CopiedNotice, CopyNameButton, copyNameProps, itemNameIndex, namedItem, SEARCH_NAME_LIMIT, searchName } from './copyName'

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
    expect(written).toEqual(['кассета с магнитной плёнкой'])
    expect(opened).not.toHaveBeenCalled()
  })

  it('a double click elsewhere copies nothing', async () => {
    render(<><CopiedNotice /><p>Просто текст</p></>)
    await act(async () => { fireEvent.doubleClick(screen.getByText('Просто текст')) })
    expect(written).toEqual([])
  })
})

// Owner, 30.11.2026: «в самой игре при вводе есть ограничения на количество символов… копируй просто основное название».
describe('a long name is copied by its main part, so the game takes it', () => {
  it('short names whole, long ones by their end in whole words', async () => {
    expect(searchName('Жгут Эсмарха')).toBe('Жгут Эсмарха')
    expect(searchName('Оптический прицел Schmidt & Bender PM II 1-8x24')).toBe('Schmidt & Bender PM II 1-8x24')
    expect(searchName('Модератор звука Гексагон 5.45x39 для АК-74')).toBe('Гексагон 5.45x39 для АК-74')
    expect(searchName('Ременно-плечевая система WARTECH "TV-109 + TV-106"')).toBe('WARTECH "TV-109 + TV-106"')
    expect(searchName('Оптический прицел Schmidt & Bender PM II 1-8x24').length).toBeLessThanOrEqual(SEARCH_NAME_LIMIT)
    render(<CopyNameButton name="Оптический прицел Schmidt & Bender PM II 1-8x24" />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Скопировать название' })) })
    expect(written).toEqual(['Schmidt & Bender PM II 1-8x24'])
  })
})

describe('owner 30.11.2026: «на всех предметах… любой предмет»', () => {
  const index = itemNameIndex([
    { name: 'Гемостатик CALOK-B', shortName: 'CALOK-B' },
    { name: 'Жгут Эсмарха', shortName: 'Эсмарх' },
    { name: 'Ключ от выхода с Завода', shortName: 'Выход' },
  ], (text) => text)

  it('a text that is an item\'s full or short name names it; a count after it does not matter', () => {
    const at = (html: string) => { const box = document.createElement('div'); box.innerHTML = html; document.body.append(box); return box.querySelector('[data-at]') }
    expect(namedItem(at('<span data-at>Гемостатик CALOK-B</span>'), index)).toBe('Гемостатик CALOK-B')
    expect(namedItem(at('<b data-at>CALOK-B</b>'), index)).toBe('Гемостатик CALOK-B')
    expect(namedItem(at('<b data-at>Жгут Эсмарха ×2</b>'), index)).toBe('Жгут Эсмарха')
    expect(namedItem(at('<strong><span data-at>Ключ от выхода</span> с Завода</strong>'), index)).toBe('Ключ от выхода с Завода')
    expect(namedItem(at('<p data-at>Просто текст</p>'), index)).toBeUndefined()
  })
})
