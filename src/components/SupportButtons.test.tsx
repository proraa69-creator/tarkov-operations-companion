import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SupportButtons } from './SupportButtons'
import { describePlatform, SUPPORT_TELEGRAM_URL } from '../app/support'
import { resetSupportChat } from '../support/supportChatClient'
import { refreshServerStatus } from '../sync/serverSync'

const signedIn = { signedIn: true, email: 'player@example.com', kind: 'user', online: true, serverUrl: 'https://raidos.app', persistent: true }
const signedOut = { signedIn: false, online: true, serverUrl: 'https://raidos.app', persistent: true }
const PNG_BYTES = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13])

function mockDesktop(status: unknown, answer: unknown = { id: 7, createdAt: '2026-10-06T10:00:00.000Z' }) {
  const serviceRequest = vi.fn().mockResolvedValue(answer)
  Object.assign(window, { tarkovDesktop: { isDesktop: true, serviceRequest, account: { status: vi.fn().mockResolvedValue(status), login: vi.fn(), logout: vi.fn() } } })
  return serviceRequest
}

describe('SupportButtons', () => {
  // The account status and the support chat are one copy for the whole app: every test starts signed out and empty.
  afterEach(async () => {
    cleanup()
    mockDesktop(signedOut)
    await refreshServerStatus()
    Reflect.deleteProperty(window, 'tarkovDesktop')
    resetSupportChat()
    // The report window's draft lives in localStorage (support/reportDraft.ts): no test leaves one to the next.
    localStorage.clear()
  })

  // Report 281 (owner, 01.12.2026): «Он может на крестик закрыть, и если он заново зайдёт в этот раздел, у него сохранится уже
  // черновик заявки».
  it('a report closed by the cross opens again as it was left; «Очистить» starts it anew; a sent report leaves no draft', async () => {
    const serviceRequest = mockDesktop(signedIn)
    const user = userEvent.setup()
    render(<SupportButtons variant="panel" />)
    await user.click(screen.getByRole('button', { name: 'Сообщить об ошибке' }))
    await user.click(await screen.findByRole('button', { name: 'Аккаунт и оплата' }))
    await user.click(screen.getByRole('radio', { name: 'Подписка и оплата' }))
    expect(screen.queryByRole('button', { name: 'Очистить' })).not.toBeNull()
    await user.type(await screen.findByLabelText('Тема'), 'Не продлилась подписка')
    await user.type(screen.getByLabelText(/Описание/), 'Оплатил вчера')
    await user.click(within(screen.getByRole('dialog', { name: 'Сообщить об ошибке' })).getAllByRole('button', { name: 'Закрыть' })[0]!)
    expect(screen.queryByRole('dialog')).toBeNull()

    // Opened again: the topic, the text and the chosen topic of the problem are there.
    await user.click(screen.getByRole('button', { name: 'Сообщить об ошибке' }))
    expect(await screen.findByLabelText('Тема')).toHaveValue('Не продлилась подписка')
    expect(screen.getByLabelText(/Описание/)).toHaveValue('Оплатил вчера')
    expect(screen.getByRole('radio', { name: 'Подписка и оплата' })).toHaveAttribute('aria-checked', 'true')
    // An idea keeps a draft of its own.
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: 'Ваши предложения' }))
    expect(await screen.findByLabelText('Тема')).toHaveValue('')
    await user.keyboard('{Escape}')

    // «Очистить»: the window as the first time, and nothing comes back.
    await user.click(screen.getByRole('button', { name: 'Сообщить об ошибке' }))
    await user.click(await screen.findByRole('button', { name: 'Очистить' }))
    expect(screen.getByRole('button', { name: 'Квесты и карта' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Очистить' })).toBeNull()
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: 'Сообщить об ошибке' }))
    expect(await screen.findByRole('button', { name: 'Квесты и карта' })).toBeInTheDocument()

    // Written again and sent: the next window is empty.
    await user.click(screen.getByRole('button', { name: 'Аккаунт и оплата' }))
    await user.click(screen.getByRole('radio', { name: 'Подписка и оплата' }))
    await user.type(await screen.findByLabelText('Тема'), 'Подписка')
    await user.type(screen.getByLabelText(/Описание/), 'Не продлилась')
    await user.click(screen.getByRole('button', { name: 'Отправить отчёт' }))
    expect(await screen.findByText('Спасибо! Отчёт отправлен')).toBeInTheDocument()
    expect(serviceRequest.mock.calls.filter(([, path]) => path === '/v1/bug-reports')).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Готово' }))
    await user.click(screen.getByRole('button', { name: 'Сообщить об ошибке' }))
    expect(await screen.findByRole('button', { name: 'Квесты и карта' })).toBeInTheDocument()
    expect(localStorage.getItem('raidos-report-draft-v1:bug')).toBeNull()
  })

  it('Settings: «Чат с поддержкой» opens the chat (owner, 15.10.2026: one button); signed out it asks to sign in and «Написать в Telegram» is there; Escape and × close it', async () => {
    mockDesktop(signedOut)
    const user = userEvent.setup()
    render(<SupportButtons variant="panel" />)
    expect(screen.queryByRole('button', { name: 'Связаться' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Чат с поддержкой' }))
    const dialog = await screen.findByRole('dialog', { name: 'Чат с поддержкой' })
    expect(await within(dialog).findByText('Войдите в аккаунт, чтобы написать нам')).toBeInTheDocument()
    const telegram = within(dialog).getByRole('link', { name: 'Написать в Telegram' })
    expect(telegram).toHaveAttribute('href', SUPPORT_TELEGRAM_URL)
    expect(SUPPORT_TELEGRAM_URL).toBe('https://t.me/raidosapp')
    expect(telegram).toHaveAttribute('target', '_blank')
    expect(telegram).toHaveAttribute('rel', 'noopener noreferrer')
    expect(telegram).toHaveClass('button')
    expect(dialog).not.toHaveTextContent('Или напишите нам в Telegram')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Чат с поддержкой' }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Чат с поддержкой' })).getByRole('button', { name: 'Закрыть' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('over the bug report, «Чат с поддержкой» opens the chat (signed in: the box and «Написать в Telegram») and Escape closes only the chat', async () => {
    mockDesktop(signedIn, { messages: [], unread: 0 })
    const user = userEvent.setup()
    render(<SupportButtons variant="nav" />)
    await user.click(screen.getByRole('button', { name: 'Сообщить об ошибке' }))
    await screen.findByLabelText('Тема')
    const report = screen.getByRole('dialog', { name: 'Сообщить об ошибке' })
    expect(within(report).queryByRole('button', { name: 'Связаться' })).toBeNull()
    await user.click(within(report).getByRole('button', { name: 'Чат с поддержкой' }))
    const chat = await screen.findByRole('dialog', { name: 'Чат с поддержкой' })
    expect(await within(chat).findByRole('textbox', { name: 'Сообщение' })).toBeInTheDocument()
    expect(within(chat).getByRole('link', { name: 'Написать в Telegram' })).toHaveAttribute('href', SUPPORT_TELEGRAM_URL)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Чат с поддержкой' })).toBeNull()
    expect(screen.getByRole('dialog', { name: 'Сообщить об ошибке' })).toBeInTheDocument()
  })

  it('sends a signed-in report with a screenshot and shows the thank-you state', async () => {
    const serviceRequest = mockDesktop(signedIn)
    const user = userEvent.setup({ applyAccept: false })
    render(<SupportButtons variant="nav" />)
    await user.click(screen.getByRole('button', { name: 'Сообщить об ошибке' }))
    // A bug report starts with its category; until then the form stays folded and nothing can be sent.
    expect(await screen.findByRole('button', { name: 'Отправить отчёт' })).toBeDisabled()
    // The groups first, then the topic; «Назад» goes back to the groups (owner, 11.11.2026).
    expect(screen.queryByRole('radio', { name: 'Карта и метки' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Аккаунт и оплата' }))
    expect(screen.getByRole('radio', { name: 'Подписка и оплата' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Назад' }))
    await user.click(screen.getByRole('button', { name: 'Квесты и карта' }))
    // Owner, 01.12.2026: «Карты и метки убрать»; the quest's problems are the topics instead.
    expect(screen.queryByRole('radio', { name: 'Карта и метки' })).toBeNull()
    expect(screen.getAllByRole('radio').map((chip) => chip.textContent)).toEqual([
      'Изменилось местоположение квеста', 'Не хватает точки', 'Неверное описание', 'Изменились требования рейда',
      'Местоположение на карте', 'Каппа и сбор предметов', 'Боссы',
    ])
    await user.click(screen.getByRole('radio', { name: 'Местоположение на карте' }))
    const topic = await screen.findByLabelText('Тема')
    await user.type(topic, 'Карта не открывается')
    await user.type(screen.getByLabelText(/Описание/), 'Чёрный экран на Таможне')
    await user.upload(screen.getByLabelText('Скриншоты'), new File([PNG_BYTES], 'shot.png', { type: 'image/png' }))
    expect(await screen.findByRole('img', { name: 'shot.png' })).toBeInTheDocument()
    expect(screen.getByText(/player@example.com/)).toBeInTheDocument()
    // Not an allowed type: refused with a message, the PNG stays.
    await user.upload(screen.getByLabelText('Скриншоты'), new File(['GIF89a'], 'anim.gif', { type: 'image/gif' }))
    expect(await screen.findByText('Можно прикрепить только PNG, JPEG или WEBP.')).toBeInTheDocument()
    expect(screen.getAllByRole('img')).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: 'Отправить отчёт' }))
    expect(await screen.findByText('Спасибо! Отчёт отправлен')).toBeInTheDocument()
    // The other calls are the support chat's (the badge on «Чат с поддержкой»).
    const reports = serviceRequest.mock.calls.filter(([, path]) => path === '/v1/bug-reports')
    expect(reports).toHaveLength(1)
    const [method, path, body] = reports[0] as [string, string, { kind: string; topic: string; description: string; appVersion: string; platform: string; screenshots: Array<{ data: string }> }]
    expect([method, path]).toEqual(['POST', '/v1/bug-reports'])
    expect(body.kind).toBe('bug')
    expect((body as unknown as { category: string }).category).toBe('minimap')
    expect(body.topic).toBe('Карта не открывается')
    expect(body.description).toBe('Чёрный экран на Таможне')
    expect(body.appVersion).toMatch(/^\d+\.\d+\.\d+(?:\.\d+)? · client$/)
    expect(body.platform).toMatch(/desktop app$/)
    expect(body.screenshots).toHaveLength(1)
    expect(body.screenshots[0]!.data).toMatch(/^data:image\/png;base64,/)
  })

  it('removes a screenshot before sending', async () => {
    mockDesktop(signedIn)
    const user = userEvent.setup()
    render(<SupportButtons variant="panel" />)
    await user.click(screen.getByRole('button', { name: 'Сообщить об ошибке' }))
    await user.click(await screen.findByRole('button', { name: 'Другое' }))
    await user.upload(await screen.findByLabelText('Скриншоты'), new File([PNG_BYTES], 'a.png', { type: 'image/png' }))
    await user.click(await screen.findByRole('button', { name: 'Убрать скриншот a.png' }))
    await waitFor(() => expect(screen.queryByRole('img')).toBeNull())
  })

  it('asks to sign in first and keeps Telegram available', async () => {
    const serviceRequest = mockDesktop(signedOut)
    const user = userEvent.setup()
    const { container } = render(<SupportButtons variant="panel" />)
    await user.click(screen.getByRole('button', { name: 'Сообщить об ошибке' }))
    const dialog = await screen.findByRole('dialog', { name: 'Сообщить об ошибке' })
    // over the whole window, not inside the sidebar the button lives in
    expect(dialog.parentElement).toBe(document.body)
    expect(container.contains(dialog)).toBe(false)
    expect(await screen.findByText(/можно отправить после входа в аккаунт/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Написать в Telegram' })).toHaveAttribute('href', SUPPORT_TELEGRAM_URL)
    expect(dialog.querySelector('form')).toBeNull()
    expect(serviceRequest).not.toHaveBeenCalled()
  })

  it('«Ваши предложения» under «Сообщить об ошибке»: the same dialog sends an idea with a photo, without the bug reward (owner, 13.10.2026)', async () => {
    const serviceRequest = mockDesktop(signedIn)
    const user = userEvent.setup({ applyAccept: false })
    render(<SupportButtons variant="nav" />)
    // The sidebar names the chat right under «Сообщить об ошибке» (owner, 14.10.2026), «Ваши предложения» comes after it.
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['Сообщить об ошибке', 'Чат с поддержкой', 'Ваши предложения'])
    await user.click(screen.getByRole('button', { name: 'Ваши предложения' }))
    const dialog = await screen.findByRole('dialog', { name: 'Ваши предложения' })
    expect(dialog).toHaveTextContent('Есть идея для Raid OS?')
    expect(dialog).not.toHaveTextContent('+1 день')
    await user.type(await screen.findByLabelText('Тема'), 'Таймер рейда')
    expect(screen.getByLabelText('Тема')).toHaveAttribute('placeholder', 'Коротко: ваша идея')
    await user.type(screen.getByLabelText(/Описание/), 'Показывать, сколько осталось до конца рейда')
    await user.upload(screen.getByLabelText('Фото'), new File([PNG_BYTES], 'idea.png', { type: 'image/png' }))
    expect(await screen.findByRole('img', { name: 'idea.png' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Убрать фото idea.png' })).toBeInTheDocument()
    expect(screen.getByText('К предложению автоматически добавятся:')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Отправить предложение' }))
    expect(await screen.findByText('Спасибо! Предложение отправлено')).toBeInTheDocument()
    expect(dialog).not.toHaveTextContent('Если ошибка подтвердится')
    const [method, path, body] = serviceRequest.mock.calls.find(([, called]) => called === '/v1/bug-reports') as [string, string, { kind: string; topic: string; description: string; screenshots: Array<{ data: string }> }]
    expect([method, path]).toEqual(['POST', '/v1/bug-reports'])
    expect(body.kind).toBe('idea')
    expect(body.topic).toBe('Таймер рейда')
    expect(body.description).toBe('Показывать, сколько осталось до конца рейда')
    expect(body.screenshots).toHaveLength(1)
    expect(body.screenshots[0]!.data).toMatch(/^data:image\/png;base64,/)
  })

  it('asks to sign in before sending an idea', async () => {
    const serviceRequest = mockDesktop(signedOut)
    const user = userEvent.setup()
    render(<SupportButtons variant="panel" />)
    await user.click(screen.getByRole('button', { name: 'Ваши предложения' }))
    const dialog = await screen.findByRole('dialog', { name: 'Ваши предложения' })
    expect(await screen.findByText(/Предложение можно отправить после входа в аккаунт/)).toBeInTheDocument()
    expect(dialog.querySelector('form')).toBeNull()
    expect(serviceRequest).not.toHaveBeenCalled()
  })

  it('describes the system from the user agent', () => {
    expect(describePlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Electron/33')).toBe('Windows 10/11 x64 · browser')
    expect(describePlatform('Mozilla/5.0 (Linux; Android 14; Pixel 8)')).toBe('Android 14 · browser')
  })

  it('has English for every new phrase', async () => {
    const { setRenderLanguage, uiText } = await import('../i18n/renderText')
    setRenderLanguage('en')
    try {
      expect(uiText('Чат с поддержкой')).toBe('Support chat')
      expect(uiText('Написать в Telegram')).toBe('Message on Telegram')
      expect(uiText('Сообщить об ошибке')).toBe('Report a bug')
      expect(uiText('Спасибо! Отчёт отправлен')).toBe('Thank you! The report has been sent')
      expect(uiText('Скриншоты принимаются только в PNG, JPEG или WEBP')).toBe('Screenshots are accepted only as PNG, JPEG or WEBP')
      expect(uiText('Ваши предложения')).toBe('Your suggestions')
      expect(uiText('Отправить предложение')).toBe('Send suggestion')
      expect(uiText('Фото')).toBe('Photos')
      expect(uiText('Спасибо! Предложение отправлено')).toBe('Thank you! The suggestion has been sent')
    } finally {
      setRenderLanguage('ru')
    }
  })
})
