import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reloadBossBackdrop, setBossSmoke, setBossTree, useBossSmoke, useBossTree, useTreeOffered } from './bossBackdrop'

/**
 * Settings «Ёлка» and «Дым за боссами» (owner, 27.11.2026: «Если нажимаешь «Включить дым за боссами» и включена елка, то елка
 * исчезает. Если выключаешь дым за боссами, елка не появляется, просто дым исчезает. Нажимаешь «Елка», она появляется. Если
 * включен дым за боссами и нажимаешь «Включить елку», дым исчезает, появляется елка»).
 */
const both = () => renderHook(() => ({ tree: useBossTree(), smoke: useBossSmoke(), offered: useTreeOffered() }))
const at = (when: Date, width = 1280) => {
  vi.setSystemTime(when)
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width })
}

describe('new year: the tree or the smoke behind the bosses', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    localStorage.clear()
    reloadBossBackdrop()
  })
  afterEach(() => {
    vi.useRealTimers()
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 })
  })

  it('in the season the tree stands there by default, the smoke off whatever it was', () => {
    at(new Date(2026, 11, 5, 12))
    localStorage.setItem('tarkov-raid-smoke', '1')
    expect(both().result.current).toEqual({ tree: true, smoke: false, offered: true })
  })

  it('never both: one switched on switches the other off, one switched off brings nothing back', () => {
    at(new Date(2026, 11, 5, 12))
    const shown = both()
    act(() => setBossSmoke(true))
    expect(shown.result.current).toMatchObject({ tree: false, smoke: true })
    act(() => setBossSmoke(false))
    expect(shown.result.current).toMatchObject({ tree: false, smoke: false })
    act(() => setBossTree(true))
    expect(shown.result.current).toMatchObject({ tree: true, smoke: false })
    act(() => setBossSmoke(true))
    expect(shown.result.current).toMatchObject({ tree: false, smoke: true })
    act(() => setBossTree(true))
    expect(shown.result.current).toMatchObject({ tree: true, smoke: false })
    act(() => setBossTree(false))
    expect(shown.result.current).toMatchObject({ tree: false, smoke: false })
    // kept on this PC
    reloadBossBackdrop()
    expect(both().result.current).toMatchObject({ tree: false, smoke: false })
  })

  it('out of the season and on the phone: no tree, «Дым за боссами» as it always was', () => {
    at(new Date(2027, 0, 20, 12))
    expect(both().result.current).toEqual({ tree: false, smoke: true, offered: false })
    act(() => setBossSmoke(false))
    expect(both().result.current).toEqual({ tree: false, smoke: false, offered: false })
    expect(localStorage.getItem('tarkov-raid-smoke')).toBe('0')

    at(new Date(2026, 11, 5, 12), 390)
    localStorage.setItem('tarkov-raid-smoke', '1')
    expect(both().result.current).toEqual({ tree: false, smoke: true, offered: false })
  })

  it('the smoke chosen in the season stays the smoke setting after it; the tree leaves that setting alone', () => {
    at(new Date(2026, 11, 5, 12))
    act(() => setBossSmoke(false))
    expect(localStorage.getItem('tarkov-raid-smoke')).toBe('0')
    act(() => setBossTree(true))
    expect(localStorage.getItem('tarkov-raid-smoke')).toBe('0')
    act(() => setBossSmoke(true))
    expect(localStorage.getItem('tarkov-raid-smoke')).toBe('1')
  })
})
