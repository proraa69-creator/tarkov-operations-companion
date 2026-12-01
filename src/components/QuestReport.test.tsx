import '@testing-library/jest-dom/vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AppDataset, Quest } from '../domain/types'

/** «Сообщить об ошибке» → «Квест» (owner, 13.10.2026): the quest found by search, what is wrong, notes, sent as `quest`. */
const quest: Quest = {
  id: 'q-parcel', name: 'Посылка из прошлого', trader: 'Прапор', description: '', level: 5, kappa: false, rewards: [],
  objectives: ['Найти посылку'], objectiveIds: ['o1'], objectiveDetails: [{ id: 'o1', type: 'visit', description: 'Найти посылку', count: 1 }],
}
const SALEWA = { id: '5c0e530286f7747fa1419862', name: 'Аптечка «Салева»', shortName: 'Салева', category: 'Медицина', iconUrl: 'salewa.webp', description: '', prices: [] }
const KEY = { id: '5913915886f774123603c392', name: 'Ключ от комнаты 303', shortName: '303', category: 'Ключ', description: '', prices: [] }
const data = { quests: [quest], markers: [], maps: [], items: [SALEWA, KEY] } as unknown as AppDataset
vi.mock('../data/DataProvider', () => ({ useOptionalTarkovData: () => ({ data }) }))
vi.mock('../account/dataAccess', () => ({ canLoadGameData: () => true, useDataAccess: () => ({ state: 'open' }) }))

const { ReportDialog, SupportButtons } = await import('./SupportButtons')
const { questReportFromMap, questReportHasContent, questReportPayload } = await import('./QuestReportSection')

const signedIn = { signedIn: true, email: 'player@example.com', kind: 'user', online: true, serverUrl: 'https://raidos.app', persistent: true }

afterEach(() => { Reflect.deleteProperty(window, 'tarkovDesktop'); localStorage.clear() })

// Owner, 04.11.2026: «по нажатию у него в этом окне открывается именно этот квест и открывается карта с возможностью поставить
// точку и написать описание … либо это дополнительная точка, либо точка изменилась, либо не хватает точки».
describe('«Нашли неточность?» from the map\'s quest window', () => {
  const open = () => {
    const serviceRequest = vi.fn().mockResolvedValue({ id: 9, createdAt: '2026-11-04T12:00:00.000Z' })
    Object.assign(window, { tarkovDesktop: { isDesktop: true, serviceRequest, account: { status: vi.fn().mockResolvedValue(signedIn), login: vi.fn(), logout: vi.fn() } } })
    render(<ReportDialog kind="bug" quest={questReportFromMap('q-parcel', 'customs', { objectiveId: 'o1' })} onClose={() => {}} />)
    return serviceRequest
  }

  it('opens on that quest: no categories, no topic to write; what the point means; +2 дня if confirmed (owner, 24.11.2026)', async () => {
    open()
    const dialog = await screen.findByRole('dialog', { name: 'Отправить отчёт об ошибке' })
    expect(dialog).toHaveTextContent('Посылка из прошлого')
    expect(dialog).toHaveTextContent('+2 дня')
    expect(dialog).toHaveTextContent('Если отчёт подтвердится, к подписке добавится 2 дня.')
    expect(screen.queryByRole('radio', { name: 'Квест: точка, описание, условия' })).toBeNull()
    expect(screen.queryByLabelText('Тема')).toBeNull()
    const kinds = screen.getByRole('radiogroup', { name: 'Что с точкой' })
    expect(within(kinds).getAllByRole('radio').map((entry) => entry.textContent)).toEqual(['Изменилось местоположение квеста', 'Не хватает точки'])
    expect(within(kinds).getByRole('radio', { name: 'Не хватает точки' })).toHaveAttribute('aria-checked', 'true')
  })

  it('sends nothing until it says something; then the kind, the description and the topic that wrote itself', async () => {
    const serviceRequest = open()
    const user = userEvent.setup()
    await screen.findByRole('dialog', { name: 'Отправить отчёт об ошибке' })
    const send = screen.getByRole('button', { name: 'Отправить отчёт' })
    expect(send).toBeDisabled()
    // Owner, 04.11.2026: «точка изменилась, не хватает точки. И все, два пункта будет».
    expect(screen.getAllByRole('radio').map((chip) => chip.textContent)).toEqual(['Изменилось местоположение квеста', 'Не хватает точки'])
    await user.click(screen.getByRole('radio', { name: 'Не хватает точки' }))
    await user.type(screen.getByRole('textbox', { name: 'Описание' }), 'Вторая посылка в подвале')
    expect(send).toBeEnabled()
    await user.click(send)
    expect(await screen.findByText('Спасибо! Отчёт отправлен')).toBeInTheDocument()
    const body = serviceRequest.mock.calls.find(([, path]) => path === '/v1/bug-reports')![2] as Record<string, unknown>
    expect(body).toMatchObject({ category: 'quest', description: '', topic: 'Квест «Посылка из прошлого»: не хватает точки' })
    expect(body.quest).toEqual({ questId: 'q-parcel', issue: 'missing-point', mode: 'pvp', mapId: 'customs', objectiveId: 'o1', questNote: 'Вторая посылка в подвале' })
  })

  it('another quest can be chosen in the same window', async () => {
    open()
    const user = userEvent.setup()
    await screen.findByRole('dialog', { name: 'Отправить отчёт об ошибке' })
    await user.click(screen.getByRole('button', { name: 'Другой квест' }))
    expect(screen.getByRole('textbox', { name: 'Найти квест' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Отправить отчёт' })).toBeDisabled()
  })

  it('a place goes with each meaning, the old «extra-point» of an app not updated yet too; only «Точка изменилась» points at a point on the map', () => {
    const start = { ...questReportFromMap('q', 'customs', { floor: '2 этаж' }), point: { x: 1, z: 2, floor: '2 этаж' } }
    expect(start.floor).toBe('2 этаж')
    for (const issue of ['extra-point', 'missing-point', 'wrong-point'] as const) {
      expect(questReportPayload({ ...start, issue }, 'pve')).toEqual({ questId: 'q', issue, mode: 'pve', mapId: 'customs', point: { x: 1, z: 2, floor: '2 этаж' } })
    }
    expect(questReportHasContent(questReportFromMap('q', 'customs'))).toBe(false)
    expect(questReportFromMap('q', 'customs', { stageIndex: 2 }).goal).toBe('s:2')
  })
})

// Owner, 01.12.2026: the quest's problems are the topics of «Квесты и карта», each with its own form.
describe('«Сообщить об ошибке» → «Квесты и карта»', () => {
  const start = async (topic: string) => {
    const serviceRequest = vi.fn().mockResolvedValue({ id: 9, createdAt: '2026-12-01T12:00:00.000Z' })
    Object.assign(window, { tarkovDesktop: { isDesktop: true, serviceRequest, account: { status: vi.fn().mockResolvedValue(signedIn), login: vi.fn(), logout: vi.fn() } } })
    const user = userEvent.setup()
    render(<SupportButtons variant="panel" />)
    await user.click(screen.getByRole('button', { name: 'Сообщить об ошибке' }))
    // the group first, then the topic (owner, 11.11.2026)
    await user.click(await screen.findByRole('button', { name: 'Квесты и карта' }))
    await user.click(await screen.findByRole('radio', { name: topic }))
    await user.type(screen.getByRole('textbox', { name: 'Найти квест' }), 'посыл')
    await user.click(screen.getByRole('button', { name: /Посылка из прошлого/ }))
    const sent = async () => {
      await user.click(screen.getByRole('button', { name: 'Отправить отчёт' }))
      expect(await screen.findByText('Спасибо! Отчёт отправлен')).toBeInTheDocument()
      // The other calls are the support chat's (the badge on «Чат с поддержкой»).
      return serviceRequest.mock.calls.find(([, path]) => path === '/v1/bug-reports')![2] as Record<string, unknown>
    }
    return { user, sent }
  }

  it('«Неверное описание»: the objective, what it reads now and how it should; no description needed; the topic writes itself', async () => {
    const { user, sent } = await start('Неверное описание')
    // The problem is the topic: no second choice of it in the form.
    expect(screen.queryByRole('radiogroup', { name: 'Что не так' })).toBeNull()
    expect(screen.getByLabelText('Тема')).toHaveValue('Квест «Посылка из прошлого»: неверное описание')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Цель / этап' }), 'o:o1')
    expect(screen.getByText('Найти посылку', { selector: 'blockquote' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Отправить отчёт' })).toBeDisabled()
    await user.type(screen.getByRole('textbox', { name: 'Как должно быть' }), 'Найти две посылки')
    const body = await sent()
    expect(body.category).toBe('quest')
    expect(body.description).toBe('')
    expect(body.quest).toEqual({ questId: 'q-parcel', issue: 'wrong-text', mode: 'pvp', objectiveId: 'o1', text: 'Найти две посылки', textLang: 'ru' })
  })

  it('«Изменились требования рейда»: the item found with its picture, picked with its count; a key goes as a key', async () => {
    const { user, sent } = await start('Изменились требования рейда')
    await user.type(screen.getByRole('textbox', { name: 'Найти предмет' }), 'салев')
    const found = screen.getByRole('button', { name: /Аптечка «Салева»/ })
    expect(found.querySelector('img')).toHaveAttribute('src', 'salewa.webp')
    await user.click(found)
    expect(screen.getByLabelText('Тема')).toHaveValue('Квест «Посылка из прошлого»: изменились требования рейда — Аптечка «Салева»')
    await user.type(screen.getByRole('textbox', { name: 'Сколько' }), '2', { initialSelectionStart: 0, initialSelectionEnd: 1 })
    const body = await sent()
    expect(body.quest).toEqual({ questId: 'q-parcel', issue: 'raid-items', mode: 'pvp', itemId: SALEWA.id, itemKind: 'bring', itemCount: 2 })
    expect(questReportPayload({ questId: 'q', issue: 'raid-items', goal: '', pointNote: '', questNote: '', itemId: KEY.id, itemKind: 'key' }, 'pve'))
      .toEqual({ questId: 'q', issue: 'raid-items', mode: 'pve', itemId: KEY.id, itemKind: 'key', itemCount: 1 })
  })

  it('a proposed place goes with its map; notes are trimmed; a point issue without anything to say is not content', () => {
    const draft = { questId: 'q', issue: 'wrong-point' as const, mapId: 'customs', markerId: 'customs-quest-zone-q-z1', goal: 'o:o1', point: { x: 100.04, z: -40.06, floor: '2 этаж' }, pointNote: '  за гаражами ', questNote: '' }
    expect(questReportPayload(draft, 'pve')).toEqual({
      questId: 'q', issue: 'wrong-point', mode: 'pve', mapId: 'customs', markerId: 'customs-quest-zone-q-z1', objectiveId: 'o1',
      point: { x: 100, z: -40.1, floor: '2 этаж' }, pointNote: 'за гаражами',
    })
    // A text issue never sends the map part, even if a place was marked before switching.
    expect(questReportPayload({ ...draft, issue: 'changed', questNote: 'Теперь на Развязке' }, 'pvp')).toEqual({ questId: 'q', issue: 'changed', mode: 'pvp', objectiveId: 'o1', questNote: 'Теперь на Развязке' })
    expect(questReportHasContent({ ...draft, markerId: undefined, point: undefined, pointNote: '' })).toBe(false)
    expect(questReportHasContent(draft)).toBe(true)
    expect(questReportHasContent(null)).toBe(false)
  })
})
