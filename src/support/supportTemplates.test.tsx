import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { SupportComposer } from './SupportChat'
import { SUPPORT_TEMPLATES } from './supportTemplates'

// Owner, 30.11.2026: «кнопка „Отправить шаблон“, нажимаешь, и там шаблон. Скриншот, как настроить местоположение на
// карте… Сообщение и скриншот с подробным описанием».
describe('«Отправить шаблон» in the owner\'s chats', () => {
  it('sends the map location answer at once: the words and its picture in one message', async () => {
    const user = userEvent.setup()
    const onSend = vi.fn(async () => {})
    render(<SupportComposer onSend={onSend} placeholder="Ответ игроку…" allowTemplates />)

    await user.click(screen.getByRole('button', { name: 'Отправить шаблон' }))
    await user.click(screen.getByRole('button', { name: /Местоположение на карте/ }))

    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1))
    const [text, images, extra] = onSend.mock.calls[0] as unknown as [string, Array<{ data: string }>, unknown]
    expect(text).toContain('«Настройки» → «Управление»')
    expect(text).toContain('«Сделать скриншот»')
    expect(text).toContain('кроме Print Screen (PrtSc) и F12')
    // the picture ships inside the app as a JPEG: nothing is fetched (the PC app's page is a file:// one)
    expect(images).toHaveLength(1)
    expect(images[0].data.startsWith('/9j/')).toBe(true)
    expect(images[0].data.length).toBeGreaterThan(100_000)
    expect(extra).toEqual({})
    // the list closes; the box stays empty for the next message
    expect(screen.queryByRole('group', { name: 'Шаблоны' })).toBeNull()
    expect(screen.getByRole('textbox', { name: 'Сообщение' })).toHaveValue('')
  })

  it('is only where the owner answers: a player\'s chat has no such button', () => {
    render(<SupportComposer onSend={async () => {}} placeholder="Сообщение…" allowImages allowEmoji allowStickers />)
    expect(screen.queryByRole('button', { name: 'Отправить шаблон' })).toBeNull()
  })

  it('every template has words within a message and a picture', () => {
    for (const template of SUPPORT_TEMPLATES) {
      expect(template.text.length).toBeGreaterThan(0)
      expect(template.text.length).toBeLessThanOrEqual(2000)
      expect(template.images.length).toBeGreaterThan(0)
    }
  })
})
