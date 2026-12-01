import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { closeAnswer, closeDecision, DEFAULT_TRAY_LABELS, mergeWindowPrefs, readWindowPrefs, trayLabels, writeWindowPrefs } from './windowClose'

describe('report 261: the cross, the tray and «Автозапуск»', () => {
  it('asks by default, and closes when the app is already ending or the page cannot ask', () => {
    const ask = { close: 'ask', autostart: false } as const
    expect(closeDecision(ask, false, true)).toBe('ask')
    expect(closeDecision(ask, true, true)).toBe('close')
    expect(closeDecision(ask, false, false)).toBe('close')
    expect(closeDecision({ ...ask, close: 'tray' }, false, false)).toBe('tray')
    expect(closeDecision({ ...ask, close: 'tray' }, true, true)).toBe('close')
    expect(closeDecision({ ...ask, close: 'quit' }, false, true)).toBe('close')
  })

  it('keeps the choice on disk and takes only known values from the page', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'raidos-window-')), 'window-prefs.json')
    expect(readWindowPrefs(file)).toEqual({ close: 'ask', autostart: false, motion: true })
    const next = mergeWindowPrefs(readWindowPrefs(file), { close: 'tray', autostart: true, extra: 1 })
    writeWindowPrefs(file, next)
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ close: 'tray', autostart: true, motion: true })
    expect(readWindowPrefs(file)).toEqual({ close: 'tray', autostart: true, motion: true })
    expect(mergeWindowPrefs(next, { close: 'explode', autostart: 'yes', motion: 'no' })).toEqual(next)
    // «Анимации» off (report 273) is kept; a file saved before the switch existed has them on
    writeWindowPrefs(file, mergeWindowPrefs(next, { motion: false }))
    expect(readWindowPrefs(file).motion).toBe(false)
    writeFileSync(file, JSON.stringify({ close: 'tray', autostart: true }))
    expect(readWindowPrefs(file).motion).toBe(true)
    writeFileSync(file, '{broken')
    expect(readWindowPrefs(file)).toEqual({ close: 'ask', autostart: false, motion: true })
  })

  it('reads the page\'s answer and the tray menu\'s words', () => {
    expect(closeAnswer({ action: 'tray', remember: true })).toEqual({ action: 'tray', remember: true })
    expect(closeAnswer({ action: 'quit' })).toEqual({ action: 'quit', remember: false })
    expect(closeAnswer({ action: 'ask' })).toBeNull()
    expect(closeAnswer(null)).toBeNull()
    expect(trayLabels({ open: 'Open Raid OS', quit: 'Quit' })).toEqual({ open: 'Open Raid OS', quit: 'Quit' })
    expect(trayLabels({ open: '', quit: 5 })).toEqual(DEFAULT_TRAY_LABELS)
  })
})
