import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LocaleProvider } from '../i18n/LocaleProvider'

vi.mock('../data/DataProvider', () => ({
  useTarkovData: () => ({ source: 'live', data: { traders: [], quests: [], maps: [], items: [] } }),
  useTarkovDataStatus: () => ({ updatedAt: '2026-11-04T00:00:00.000Z' }),
  useOptionalTarkovData: () => null,
}))
vi.mock('../restock/RestockWidgets', () => ({ TraderRestockTimer: () => null, RestockSettingsPanel: () => <p>ресток</p> }))
vi.mock('../components/AppUpdateSettings', () => ({ AppUpdateSettings: () => <p>обновление</p> }))
vi.mock('../components/SupportButtons', () => ({ REWARD_NOTE: '', SupportButtons: () => null }))
vi.mock('../components/DonateCard', () => ({ DonateCard: () => null }))
vi.mock('../components/ClickVolumeSetting', () => ({ ClickVolumeSetting: () => null }))
vi.mock('../onboarding/GuideReplaySetting', () => ({ GuideReplaySetting: () => null }))
vi.mock('../announcement/features', () => ({ useRemoteFeatures: () => ({ positionTracking: true }) }))

const { SettingsPage } = await import('./ReferencePages')
const { exitRequirementsShown } = await import('../raidprep/exitRequirementsSetting')
const { RaidBlocksSettings } = await import('../components/RaidKitBlocks')

const renderPage = () => render(<LocaleProvider><MemoryRouter><SettingsPage /></MemoryRouter></LocaleProvider>)
const titles = (column: Element) => [...column.querySelectorAll('.panel-title')].map((title) => title.textContent)

afterEach(() => { Reflect.deleteProperty(window, 'tarkovDesktop') })

describe('«Настройки»: the panels', () => {
  // Owner, 04.11.2026: «Почему этот блок стоит где-то снизу посередине сдвинь его выше… ресток перенеси в правую колонку выше. Под блок данных».
  it('the PC app: two columns of their own, «Поддержка», «Данные», «Ресток торговцев» one under the other on the right', async () => {
    const pending = () => new Promise(() => {})
    Object.assign(window, { tarkovDesktop: { experimental: { getSettings: pending, getStatus: pending } } })
    renderPage()
    expect(await screen.findByText('Ресток торговцев')).toBeInTheDocument()
    const columns = document.querySelectorAll('.raid-tools .settings-grid > .raid-tools-stack')
    expect(columns).toHaveLength(2)
    expect(titles(columns[0]!).at(-1)).toBe('Интерфейс')
    expect(titles(columns[1]!)).toEqual(['Поддержка', 'Данные', 'Ресток торговцев'])
    // Nothing is left for a second grid under them, whose rows made the gap.
    expect(document.querySelectorAll('.settings-grid')).toHaveLength(1)
  })

  it('the site and the phone: one grid of the same panels', () => {
    renderPage()
    const grid = document.querySelector('.settings-grid')!
    expect(titles(grid)).toEqual(['Интерфейс', 'Поддержка', 'Данные', 'Ресток торговцев'])
    expect(document.querySelector('.raid-tools')).toBeNull()
  })
})

// Report 235 (owner, 25.11.2026): «Показывать требования для выхода» was in «Интерфейс»; owner, 30.11.2026: it moved to «Требования
// рейда»'s own settings as «Взять РСП» and left the app's main settings.
describe('the exit flare switch', () => {
  afterEach(() => localStorage.clear())

  it('is no longer in «Настройки»; «Взять РСП» in «Требования рейда» turns it off and it stays off', () => {
    renderPage()
    expect(screen.queryByRole('switch', { name: 'Показывать требования для выхода' })).toBeNull()
    render(<LocaleProvider><RaidBlocksSettings /></LocaleProvider>)
    fireEvent.click(screen.getByRole('button', { name: 'Настройки требований рейда' }))
    const toggle = screen.getByRole('switch', { name: 'Взять РСП' })
    expect(toggle).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-checked', 'false')
    expect(exitRequirementsShown()).toBe(false)
    for (const block of ['Взять медицину', 'Взять патроны', 'Взять гранаты']) expect(screen.getByRole('switch', { name: block })).toHaveAttribute('aria-checked', 'true')
  })
})

// Owner, 27.11.2026: «Кнопка елка и дым. Убери и сделай просто в настройках кнопку елки… А дым уже в настройках у нас будет
// настраиваться отдельно»; never both on (src/newYear/bossBackdrop.ts).
describe('«Интерфейс» → «Ёлка» and «Дым за боссами»', () => {
  afterEach(async () => {
    vi.useRealTimers()
    localStorage.clear()
    const { reloadBossBackdrop } = await import('../newYear/bossBackdrop')
    reloadBossBackdrop()
    const { setRenderLanguage } = await import('../i18n/renderText')
    setRenderLanguage('ru')
  })

  it('in the New Year season: the tree by default, and switching one on switches the other off', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 3, 12))
    const { reloadBossBackdrop } = await import('../newYear/bossBackdrop')
    reloadBossBackdrop()
    renderPage()
    const tree = screen.getByRole('switch', { name: 'Ёлка' })
    const smoke = screen.getByRole('switch', { name: 'Дым за боссами' })
    expect(tree.closest('.panel')?.querySelector('.panel-title')).toHaveTextContent('Интерфейс')
    expect(screen.getByText('Новогодняя ёлка в карточке рейда на обзоре')).toBeInTheDocument()
    expect(tree).toHaveAttribute('aria-checked', 'true')
    expect(smoke).toHaveAttribute('aria-checked', 'false')
    fireEvent.click(smoke)
    expect(smoke).toHaveAttribute('aria-checked', 'true')
    expect(tree).toHaveAttribute('aria-checked', 'false')
    fireEvent.click(smoke)
    expect(smoke).toHaveAttribute('aria-checked', 'false')
    expect(tree).toHaveAttribute('aria-checked', 'false')
    fireEvent.click(tree)
    expect(tree).toHaveAttribute('aria-checked', 'true')
    expect(smoke).toHaveAttribute('aria-checked', 'false')
  })

  it('out of the season: no «Ёлка», «Дым за боссами» as before, in English too', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2027, 1, 3, 12))
    localStorage.setItem('tarkov-operations-locale-v1', 'en')
    renderPage()
    expect(screen.queryByRole('switch', { name: 'Christmas tree' })).toBeNull()
    expect(screen.getByRole('switch', { name: 'Smoke behind the bosses' })).toHaveAttribute('aria-checked', 'true')
  })

  it('the tree’s line in English in the season', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 20, 12))
    localStorage.setItem('tarkov-operations-locale-v1', 'en')
    renderPage()
    expect(screen.getByRole('switch', { name: 'Christmas tree' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByText('A New Year tree on the Overview raid card')).toBeInTheDocument()
  })
})
