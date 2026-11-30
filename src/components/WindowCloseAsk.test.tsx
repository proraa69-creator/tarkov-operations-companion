import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LocaleProvider } from '../i18n/LocaleProvider'
import { WindowCloseAsk } from './WindowCloseAsk'

afterEach(() => { delete (window as { tarkovDesktop?: unknown }).tarkovDesktop })

function desktop() {
  let ask: (() => void) | null = null
  const api = {
    onCloseAsk: vi.fn((callback: () => void) => { ask = callback; return () => { ask = null } }),
    closeAsked: vi.fn(),
    answerClose: vi.fn(async () => true),
    setTrayLabels: vi.fn(),
  }
  ;(window as { tarkovDesktop?: unknown }).tarkovDesktop = api
  return { api, ask: () => act(() => { ask?.() }) }
}

describe('report 261: «Свернуть или закрыть?»', () => {
  it('shows on the cross, says it is shown, and answers with the box', () => {
    const { api, ask } = desktop()
    render(<LocaleProvider><WindowCloseAsk /></LocaleProvider>)
    expect(api.setTrayLabels).toHaveBeenCalledWith({ open: 'Открыть Raid OS', quit: 'Закрыть' })
    expect(screen.queryByRole('dialog')).toBeNull()
    ask()
    expect(api.closeAsked).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Больше не спрашивать' }))
    fireEvent.click(screen.getByRole('button', { name: /Свернуть в трей/ }))
    expect(api.answerClose).toHaveBeenCalledWith('tray', true)
    expect(screen.queryByRole('dialog')).toBeNull()
    ask()
    fireEvent.click(screen.getByRole('button', { name: /Закрыть приложение/ }))
    expect(api.answerClose).toHaveBeenLastCalledWith('quit', false)
  })

  it('Esc leaves the window open and answers nothing', () => {
    const { api, ask } = desktop()
    render(<LocaleProvider><WindowCloseAsk /></LocaleProvider>)
    ask()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(api.answerClose).not.toHaveBeenCalled()
  })
})
