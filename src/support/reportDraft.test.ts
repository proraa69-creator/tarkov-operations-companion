import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// IndexedDB is not in jsdom: idb-keyval over a map stands for it.
const idb = new Map<string, unknown>()
vi.mock('idb-keyval', () => ({
  createStore: () => 'store',
  get: async (key: string) => idb.get(key),
  set: async (key: string, value: unknown) => { idb.set(key, value) },
  del: async (key: string) => { idb.delete(key) },
}))

const { clearReportDraft, DRAFT_TTL_MS, draftHasContent, loadDraftShots, loadReportDraft, resetDraftStoreForTests, saveDraftShots, saveReportDraft } = await import('./reportDraft')
type Draft = NonNullable<ReturnType<typeof loadReportDraft>>

const empty: Draft = { category: '', group: '', questIssue: '', quest: null, item: null, point: null, topic: '', autoTopic: '', description: '' }
const shot = { name: '2026-12-01[12-05]_-181.42, 3.27, -77.07_0.02063, -0.84017, 0.03179, 0.54108_11.02 (0).png', type: 'image/png', size: 70, dataUrl: 'data:image/png;base64,AAAA' }

beforeEach(() => {
  idb.clear()
  localStorage.clear()
  Object.assign(globalThis, { indexedDB: {} })
  resetDraftStoreForTests()
})
afterEach(() => { Reflect.deleteProperty(globalThis, 'indexedDB') })

// Report 281 (owner, 01.12.2026): «если он заново зайдёт в этот раздел, у него сохранится уже черновик заявки».
describe('the report window\'s draft', () => {
  it('keeps what was typed and chosen, one draft for bugs and one for ideas', () => {
    const bug: Draft = { ...empty, category: 'quest', group: 'quests-map', questIssue: 'raid-items', topic: 'Квест «Посылка»', description: 'Нужна аптечка',
      quest: { questId: 'q1', issue: 'raid-items', goal: '', pointNote: '', questNote: '', itemId: '544fb45d4bdc2dee738b4568', itemKind: 'bring', itemCount: 2 } }
    saveReportDraft('bug', bug)
    saveReportDraft('idea', { ...empty, topic: 'Тёмная тема' })
    expect(loadReportDraft('bug')).toEqual(bug)
    expect(loadReportDraft('idea')?.topic).toBe('Тёмная тема')
  })

  it('an empty window deletes the draft; a month-old draft or a broken one is dropped', () => {
    saveReportDraft('bug', { ...empty, topic: 'Тема' }, 1_000)
    expect(loadReportDraft('bug', 2_000)?.topic).toBe('Тема')
    expect(loadReportDraft('bug', 1_000 + DRAFT_TTL_MS + 1)).toBeNull()
    saveReportDraft('bug', { ...empty, topic: 'Тема' })
    saveReportDraft('bug', empty)
    expect(loadReportDraft('bug')).toBeNull()
    localStorage.setItem('raidos-report-draft-v1:bug', '{не JSON')
    expect(loadReportDraft('bug')).toBeNull()
    expect(draftHasContent(empty)).toBe(false)
    expect(draftHasContent(empty, 1)).toBe(true)
  })

  it('keeps the screenshots under their own names (the coordinates stay in them) and clears everything after sending', async () => {
    saveReportDraft('bug', { ...empty, topic: 'Тема' })
    await saveDraftShots('bug', [{ ...shot, id: 7 } as typeof shot])
    expect(await loadDraftShots('bug')).toEqual([shot])
    expect(await loadDraftShots('idea')).toEqual([])
    clearReportDraft('bug')
    await Promise.resolve()
    expect(loadReportDraft('bug')).toBeNull()
    expect(await loadDraftShots('bug')).toEqual([])
  })

  it('without IndexedDB the text is still kept, the pictures are not', async () => {
    Reflect.deleteProperty(globalThis, 'indexedDB')
    resetDraftStoreForTests()
    await saveDraftShots('bug', [shot])
    expect(await loadDraftShots('bug')).toEqual([])
    saveReportDraft('bug', { ...empty, description: 'Текст' })
    expect(loadReportDraft('bug')?.description).toBe('Текст')
  })
})
