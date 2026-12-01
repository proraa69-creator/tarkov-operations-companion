/**
 * The draft of «Сообщить об ошибке» / «Ваши предложения» (report 281, owner 01.12.2026: «если человек зашёл, начал создавать
 * отчёт, и ему, например, надо выйти, посмотреть, он забыл. Он может на крестик закрыть, и если он заново зайдёт в этот
 * раздел, у него сохранится уже черновик заявки»), on this device only, one per kind:
 *
 * - what is typed and chosen (topic, text, the topic of the problem, the quest, the point, the item) in localStorage, so the
 *   window opens with it at once;
 * - the pictures in IndexedDB (idb-keyval, a store of its own): five screenshots of 5 MB do not fit in localStorage. Where
 *   IndexedDB is missing or refuses, the text is kept without them.
 *
 * A draft older than DRAFT_TTL_MS is dropped. A sent report and «Очистить» delete it (components/SupportButtons.tsx).
 */
import { createStore, del, get, set, type UseStore } from 'idb-keyval'
import type { QuestIssue, ReportCategory, ReportCategoryGroupId } from '../shared/reportCategories'
import type { QuestReportDraft } from '../components/QuestReportSection'
import type { ItemReportDraft } from '../components/ItemReportSection'
import type { PointDraft } from '../components/SuggestPointSection'

export type DraftKind = 'bug' | 'idea'

export interface ReportDraft {
  category: ReportCategory | ''
  group: ReportCategoryGroupId | ''
  questIssue: QuestIssue | ''
  quest: QuestReportDraft | null
  item: ItemReportDraft | null
  point: PointDraft | null
  topic: string
  autoTopic: string
  description: string
}

/** A picture of the draft as the window holds it (a data: address under the file's own name: the name keeps the coordinates). */
export interface DraftShot { name: string; type: string; size: number; dataUrl: string }

const VERSION = 1
/** A month: a draft left longer is not what the player is writing any more. */
export const DRAFT_TTL_MS = 30 * 24 * 60 * 60 * 1000
const textKey = (kind: DraftKind) => `raidos-report-draft-v${VERSION}:${kind}`
const shotsKey = (kind: DraftKind) => `shots:${kind}`

/** Whether the draft holds anything worth keeping. */
export function draftHasContent(draft: ReportDraft, shots = 0) {
  return Boolean(draft.topic.trim() || draft.description.trim() || draft.category || draft.quest || draft.point || draft.item?.itemId || shots)
}

export function loadReportDraft(kind: DraftKind, now = Date.now()): ReportDraft | null {
  try {
    const raw = localStorage.getItem(textKey(kind))
    if (!raw) return null
    const stored = JSON.parse(raw) as { v?: number; at?: number; draft?: Partial<ReportDraft> }
    if (stored.v !== VERSION || !stored.draft || typeof stored.at !== 'number' || now - stored.at > DRAFT_TTL_MS) {
      localStorage.removeItem(textKey(kind))
      return null
    }
    const draft = stored.draft
    const text = (value: unknown) => (typeof value === 'string' ? value : '')
    return {
      category: text(draft.category) as ReportDraft['category'],
      group: text(draft.group) as ReportDraft['group'],
      questIssue: text(draft.questIssue) as ReportDraft['questIssue'],
      quest: draft.quest && typeof draft.quest === 'object' && typeof draft.quest.questId === 'string' ? draft.quest : null,
      item: draft.item && typeof draft.item === 'object' && typeof draft.item.mapId === 'string' ? draft.item : null,
      point: draft.point && typeof draft.point === 'object' && typeof draft.point.mapId === 'string' ? draft.point : null,
      topic: text(draft.topic),
      autoTopic: text(draft.autoTopic),
      description: text(draft.description),
    }
  } catch {
    return null
  }
}

/** Keeps the draft (an empty one deletes it). Never throws: a full or blocked storage only loses the draft. */
export function saveReportDraft(kind: DraftKind, draft: ReportDraft, now = Date.now()) {
  try {
    if (!draftHasContent(draft)) localStorage.removeItem(textKey(kind))
    else localStorage.setItem(textKey(kind), JSON.stringify({ v: VERSION, at: now, draft }))
  } catch { /* storage full or blocked: the window works without a draft */ }
}

let store: UseStore | null | undefined
function shotStore(): UseStore | null {
  if (store !== undefined) return store
  try {
    store = typeof indexedDB === 'undefined' ? null : createStore('raidos-report-drafts', 'drafts')
  } catch {
    store = null
  }
  return store
}

export async function loadDraftShots(kind: DraftKind): Promise<DraftShot[]> {
  const target = shotStore()
  if (!target) return []
  try {
    const stored = await get<{ at?: number; shots?: DraftShot[] }>(shotsKey(kind), target)
    if (!stored?.shots || typeof stored.at !== 'number' || Date.now() - stored.at > DRAFT_TTL_MS) return []
    return stored.shots.filter((shot) => typeof shot?.dataUrl === 'string' && shot.dataUrl.startsWith('data:image/') && typeof shot.name === 'string')
  } catch {
    return []
  }
}

export async function saveDraftShots(kind: DraftKind, shots: readonly DraftShot[]) {
  const target = shotStore()
  if (!target) return
  try {
    if (!shots.length) await del(shotsKey(kind), target)
    else await set(shotsKey(kind), { at: Date.now(), shots: shots.map(({ name, type, size, dataUrl }) => ({ name, type, size, dataUrl })) }, target)
  } catch { /* the pictures are not kept; the text is */ }
}

/** After a sent report and on «Очистить». */
export function clearReportDraft(kind: DraftKind) {
  try { localStorage.removeItem(textKey(kind)) } catch { /* nothing kept */ }
  void saveDraftShots(kind, [])
}

/** Tests only: forget the opened store. */
export function resetDraftStoreForTests() { store = undefined }
