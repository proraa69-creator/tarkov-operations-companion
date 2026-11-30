import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DataProvider } from '../data/DataProvider'
import { demoDataset } from '../data/demo'
import { LocaleProvider } from '../i18n/LocaleProvider'
import type { RaidState } from '../import/raidState'
import { setRenderLanguage } from '../i18n/renderText'
import { AppStateProvider } from '../state/AppState'
import { InfoStatCard } from './InfoStatCard'
import { writeRestockSettings } from '../restock/restockSettings'
import type { TraderReset } from '../restock/restock'
import { appSessionStarted, formatClock, formatRaidDate, raidTimer, readInfoCardDocuments, readInfoCardLines, readInfoCardView, rememberLastRaid, resetAppSessionForTests, setInfoCardDocuments, setInfoCardView, tarkovClocks } from './infoCardClock'

const HOUR = 60 * 60 * 1000
const listeners = new Set<(state: RaidState) => void>()

function renderCard(phone = false, resets?: TraderReset[]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  client.setQueryData(['tarkov-companion-data', 'pvp'], demoDataset)
  if (resets) client.setQueryData(['tarkov-trader-resets', 'regular', 'ru'], resets)
  return render(
    <LocaleProvider><QueryClientProvider client={client}><AppStateProvider><DataProvider>
      <MemoryRouter><InfoStatCard phone={phone} /></MemoryRouter>
    </DataProvider></AppStateProvider></QueryClientProvider></LocaleProvider>,
  )
}
const gear = () => screen.getByRole('button', { name: 'Что показывать' })

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  resetAppSessionForTests()
  listeners.clear()
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))))
})
afterEach(() => { delete window.tarkovDesktop; vi.restoreAllMocks(); vi.unstubAllGlobals(); localStorage.clear() })

// Owner, 15.11.2026: «кнопка маленькая, квадратная, настроек. И там можно выбрать время в Таркове, сбросов торговцев, таймер рейда…
// А пресеты оттуда убери… на телефоне оставь еще на выбор пресетов».
describe('the Overview\'s first block', () => {
  it('time in Tarkov: seven times as fast, the second clock twelve hours on, night from 22:00 to 5:00', () => {
    const [left, right] = tarkovClocks(0)
    expect(formatClock(left)).toBe('03:00')
    expect(formatClock(right)).toBe('15:00')
    expect(left.night).toBe(true)
    expect(right.night).toBe(false)
    // 2 tarkov hours to 05:00 = 2/7 of a real hour
    expect(left.untilChange).toBe(Math.ceil(2 * HOUR / 7))
    expect(formatClock(tarkovClocks(HOUR)[0])).toBe('10:00')
  })

  it('the raid timer: since it began and what is left of the map time', () => {
    expect(raidTimer(1000, 40, 1000 + 10 * 60_000)).toEqual({ elapsed: 10 * 60_000, left: 30 * 60_000 })
    expect(raidTimer(1000, undefined, 61_000)).toEqual({ elapsed: 60_000 })
  })

  // Owner, 30.11.2026: «время в Таркове… оно не убирается… галочку убери… Добавь только те пункты, которые можно добавить или убрать…
  // все должно быть вот одним списком».
  it('the time in Tarkov is always there; the gear is one list of ticks, the phone keeps its presets', () => {
    expect(readInfoCardView(false)).toBe('tarkov-time')
    expect(readInfoCardView(true)).toBe('screen')
    setInfoCardView('screen')
    expect(readInfoCardView(false)).toBe('tarkov-time')
    // the old views are the time now
    setInfoCardView('raid-timer')
    expect(readInfoCardView(true)).toBe('tarkov-time')
    renderCard()
    expect(screen.getByText('Время в Таркове')).toBeInTheDocument()
    fireEvent.click(gear())
    expect(screen.queryAllByRole('menuitemradio')).toEqual([])
    expect(document.querySelector('.info-card-menu-sep')).toBeNull()
    const items = screen.getAllByRole('menuitemcheckbox').map((item) => item.textContent)
    expect(items).toEqual(['Сброс торговцев', 'Таймер рейда', 'Документы боевого пропуска'])
  })

  it('a tick adds its lines under the time and stays; the menu stays open for the next', () => {
    expect(readInfoCardLines()).toEqual({ raid: true })
    renderCard()
    fireEvent.click(gear())
    const raid = screen.getByRole('menuitemcheckbox', { name: 'Таймер рейда' })
    expect(raid).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(raid)
    expect(readInfoCardLines().raid).toBe(false)
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Сброс торговцев' }))
    expect(readInfoCardLines().restock).toBe(true)
    expect(screen.getByRole('menuitemcheckbox', { name: 'Сброс торговцев' })).toHaveAttribute('aria-checked', 'true')
    // the old «Сброс торговцев» view ticks its lines
    localStorage.clear()
    setInfoCardView('restock')
    expect(readInfoCardLines()).toEqual({ restock: true, raid: true })
  })

  it('the raid timer on the PC: the raid running on its map, the raid before a line below', async () => {
    rememberLastRaid({ location: 'bigmap', began: Date.now() - 2 * HOUR, ended: Date.now() - 2 * HOUR + 34 * 60_000 })
    sessionStorage.setItem('raidos-app-session-started', String(Date.now() - 3 * HOUR))
    resetAppSessionForTests()
    window.tarkovDesktop = {
      getRaidState: async () => ({ inRaid: false, tracked: true }),
      onRaidStateChanged: (callback: (state: RaidState) => void) => { listeners.add(callback); return () => { listeners.delete(callback) } },
    } as unknown as NonNullable<Window['tarkovDesktop']>
    renderCard()
    const lines = () => [...document.querySelectorAll('.info-tarkov-time .info-line')]
    expect(await screen.findByText(/Прошлый рейд/)).toHaveTextContent('Прошлый рейд · Таможня')
    expect(lines().map((line) => line.className)).toEqual(['info-line is-last'])
    // in this run of the app: how long it lasted, no date
    expect(lines()[0]!.querySelector('strong')?.textContent).toBe('34 мин')
    await waitFor(() => expect(listeners.size).toBeGreaterThan(0))
    await act(async () => { for (const listener of listeners) listener({ inRaid: true, since: Date.now() - 3 * 60_000, begun: Date.now() - 2 * 60_000, location: 'bigmap', tracked: true }) })
    expect(lines().map((line) => line.className)).toEqual(['info-line is-raid', 'info-line is-last'])
    const [running, before] = lines()
    expect(running).toHaveTextContent('До конца рейда')
    expect(running).toHaveAttribute('title', 'Сколько осталось времени до конца текущего рейда · Таможня')
    // Customs is 35 minutes: about 33 left (the card's clock ticks once a second)
    expect(running!.querySelector('strong')?.textContent).toMatch(/^(32:5\d|33:0\d)$/)
    expect(before).toHaveTextContent('Прошлый рейд · Таможня')
    // Still loading: the time since it began, not a countdown
    await act(async () => { for (const listener of listeners) listener({ inRaid: true, since: Date.now() - 60_000, location: 'bigmap', tracked: true }) })
    expect(lines()[0]).toHaveTextContent('Загрузка рейда')
  })

  // Owner, 30.11.2026: «Пиши число только тогда, когда приложение выключено, а потом запущено заново».
  it('the raid before an earlier run of the app shows its date', () => {
    const ended = Date.now() - 7 * 24 * HOUR
    rememberLastRaid({ location: 'factory4_day', began: ended - 10 * 60_000, ended })
    sessionStorage.setItem('raidos-app-session-started', String(Date.now() - 60_000))
    resetAppSessionForTests()
    expect(appSessionStarted()).toBeLessThanOrEqual(Date.now() - 60_000)
    renderCard()
    const before = document.querySelector('.info-line.is-last') as HTMLElement
    expect(before).toHaveTextContent('Прошлый рейд · Завод')
    expect(before.querySelector('strong')?.textContent).toBe(formatRaidDate(ended, 'ru'))
    expect(before.getAttribute('title')).toMatch(/10 мин$/)
  })

  it('dates: «23 нояб.», the year only when it is not this one', () => {
    const now = new Date(2026, 10, 30).getTime()
    expect(formatRaidDate(new Date(2026, 10, 23, 18).getTime(), 'ru', now)).toBe('23 нояб.')
    expect(formatRaidDate(new Date(2026, 10, 23, 18).getTime(), 'en', now)).toBe('Nov 23')
    expect(formatRaidDate(new Date(2025, 11, 2).getTime(), 'ru', now)).toMatch(/^2 дек\. 2025/)
  })

  // Owner, 30.11.2026: «если у человека выделено много торговцев, как они там все разместятся… чтобы оно все ровно, четко вылезало».
  it('many traders picked stand in two columns, the nearest first', () => {
    const traders = ['prapor', 'therapist', 'skier', 'peacekeeper', 'mechanic'].map((id, index) => ({ id, name: id, resetTime: new Date(Date.now() + 600_000 * (5 - index)).toISOString() }))
    writeRestockSettings({ traderIds: traders.map((trader) => trader.id) })
    renderCard(false, traders)
    const shown = [...document.querySelectorAll('.info-line.is-reset')].map((line) => line.querySelector('span')?.textContent)
    expect(shown).toEqual(['mechanic', 'peacekeeper', 'skier', 'therapist', 'prapor'])
    expect(document.querySelector('.info-resets')).toHaveClass('is-many')
  })

  it('speaks English: the ticks, and the raid before by its date', () => {
    setRenderLanguage('en')
    localStorage.setItem('tarkov-operations-locale-v1', 'en')
    try {
      const ended = Date.now() - 7 * 24 * HOUR
      rememberLastRaid({ location: 'factory4_day', began: ended - 10 * 60_000, ended })
      renderCard()
      expect(screen.getByText('Time in Tarkov')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'What to show' }))
      expect(screen.getAllByRole('menuitemcheckbox').map((item) => item.textContent)).toEqual(['Trader resets', 'Raid timer', 'Battle pass documents'])
      expect(document.querySelector('.info-line.is-last')).toHaveTextContent(/^Last raid · Factory/)
    } finally {
      setRenderLanguage('ru')
    }
  })

  it('the phone ticks its presets in the same list', () => {
    setInfoCardView('tarkov-time')
    renderCard(true)
    fireEvent.click(gear())
    const presets = screen.getByRole('menuitemcheckbox', { name: 'Пресеты экрана' })
    expect(presets).toHaveAttribute('aria-checked', 'false')
    fireEvent.click(presets)
    expect(readInfoCardView(true)).toBe('screen')
  })
})

// Owner, 27.11.2026: «сделай нам такой счетчик в блоке «Время в Таркове». У нас будет время в Таркове, потом счетчик. Вернее, это будет
// добавляться в настройках, что показывать. И можно ставить несколько предметов… Нажимаешь боевой пропуск, и вылезает собранные
// документы, и ставишь плюсик или минус, и добавляешь, сколько собрано. Там 1 из 40, 10 из 40».
describe('«Боевой пропуск» in the first block of the Overview', () => {
  const line = () => document.querySelector('.info-line.is-documents') as HTMLElement | null
  const shown = () => line()?.querySelector('strong')?.textContent
  const less = () => screen.getByRole('button', { name: 'Документом меньше' })
  const more = () => screen.getByRole('button', { name: 'Документом больше' })

  it('ticked in the gear, the documents of today come right under the time, «+» and «−» counting them', () => {
    renderCard()
    expect(line()).toBeNull()
    fireEvent.click(gear())
    const item = screen.getByRole('menuitemcheckbox', { name: 'Документы боевого пропуска' })
    expect(item).toHaveAttribute('aria-checked', 'false')
    fireEvent.click(item)
    expect(readInfoCardDocuments()).toBe(true)
    expect(document.querySelector('.info-tarkov-time .info-lines')?.firstElementChild).toBe(line())
    expect(line()).toHaveTextContent('Документы')
    // PvP: 25 a day (Season 40, PvE 15)
    expect(shown()).toBe('0 из 25')
    expect(less()).toBeDisabled()
    fireEvent.click(more())
    fireEvent.click(more())
    expect(shown()).toBe('2 из 25')
    expect(line()?.getAttribute('title')).toMatch(/^Документы боевого пропуска · Лимит обновится через (23|24) ч/)
    fireEvent.click(less())
    expect(shown()).toBe('1 из 25')
    // the menu stays open: the tick is on, and off again
    expect(screen.getByRole('menuitemcheckbox', { name: 'Документы боевого пропуска' })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Документы боевого пропуска' }))
    expect(line()).toBeNull()
  })

  it('at the limit of the mode «+» stops and the count turns red', () => {
    setInfoCardDocuments(true)
    renderCard()
    for (let index = 0; index < 25; index++) fireEvent.click(more())
    expect(shown()).toBe('25 из 25')
    expect(more()).toBeDisabled()
    expect(line()).toHaveClass('is-full')
    expect(line()?.getAttribute('title')).toMatch(/^Дневной лимит документов исчерпан · /)
  })
})
