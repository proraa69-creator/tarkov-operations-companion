import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { setMedKit, setRaidBlockShown, useMedKitId, useRaidBlocksOff } from './raidBlocksSetting'

afterEach(() => localStorage.clear())

describe('«Требования рейда»\'s own switches', () => {
  it('every block is on until turned off, and the chosen kit is kept', () => {
    const off = renderHook(() => useRaidBlocksOff())
    const kit = renderHook(() => useMedKitId())
    expect(off.result.current.size).toBe(0)
    act(() => setRaidBlockShown('ammo', false))
    expect([...off.result.current]).toEqual(['ammo'])
    act(() => setRaidBlockShown('ammo', true))
    expect(off.result.current.size).toBe(0)
    act(() => setMedKit('heavy'))
    expect(kit.result.current).toBe('heavy')
  })
})
