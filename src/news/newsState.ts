import { useSyncExternalStore } from 'react'
import news from '../data/playerNews.json'
import { TARGET_LANGUAGES, type AppLanguage, type TargetLanguage } from '../i18n/languages'

/**
 * «Обновление», named so since 06.11.2026 (owner, 05.11.2026: «Сделать публичный новостной ChangeLog… с метками Прочитано / Не прочитано… если он
 * прочитал, уведомление у него уходит. Если не прочитал, то висит»). Each version players can see has an entry in
 * src/data/playerNews.json: new functions, what changed, what got better, in a line each, nothing about how it was made. What has
 * been read is kept on this device. The first look counts only the newest entry as unread: nobody meets a badge of ten.
 */
export type NewsKind = 'added' | 'changed' | 'improved'
/**
 * A line in every language of the app (owner, 25.11.2026: «все новости, которые выходят, должны переводиться на все языки… если
 * у меня включен испанский язык… новости должны выходить на этом языке»): Russian, English and each language drawn over the English
 * (src/i18n/languages.ts TARGET_LANGUAGES). Every line of src/data/playerNews.json has all of them (src/data/playerNews.test.ts).
 */
export type NewsItem = { kind: NewsKind; ru: string; en: string } & Partial<Record<TargetLanguage, string>>

/** Every language a news line is written in, after Russian and English. */
export const NEWS_LANGUAGES: readonly TargetLanguage[] = TARGET_LANGUAGES

/** The line in the player's language: that language, else English, else Russian (an owner's new line not translated yet). */
export function newsText(item: NewsItem, language: AppLanguage): string {
  if (language === 'ru') return item.ru
  return (language === 'en' ? '' : item[language]) || item.en || item.ru
}
/**
 * `from`: a day of the player's own calendar (YYYY-MM-DD) before which the release's lines are not shown — the update installed
 * earlier, its news comes that day on its own (owner, 30.11.2026: «как у человека наступает 1 декабря, то есть по таймеру
 * компьютера… автоматически у него появляется новость. Добавлены новогодние темы»).
 */
export interface NewsEntry { version: string; date: string; from?: string; items: NewsItem[] }

/** Today in the player's own calendar, YYYY-MM-DD. */
export function localDay(now = Date.now()) {
  const at = new Date(now)
  return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`
}

/** The releases whose day has come (`from` not after `day`). */
export function newsOnDay(list: readonly NewsEntry[], day: string) {
  return list.filter((entry) => !entry.from || entry.from <= day)
}

const dayListeners = new Set<() => void>()
let dayTimer: ReturnType<typeof setInterval> | undefined
function subscribeDay(listener: () => void) {
  dayListeners.add(listener)
  dayTimer ??= setInterval(() => { for (const one of dayListeners) one() }, 60_000)
  return () => {
    dayListeners.delete(listener)
    if (!dayListeners.size && dayTimer) { clearInterval(dayTimer); dayTimer = undefined }
  }
}
const today = () => localDay()

/** Today, again a minute after midnight: what a release keeps for a day comes without a restart. */
export function useLocalDay() {
  return useSyncExternalStore(subscribeDay, today, today)
}

export const NEWS = news as NewsEntry[]

/** The blocks of a release, always in this order. */
export const NEWS_GROUPS: ReadonlyArray<{ kind: NewsKind; title: string }> = [
  { kind: 'added', title: 'Добавили' },
  { kind: 'changed', title: 'Изменили' },
  { kind: 'improved', title: 'Улучшили' },
]

const KEY = 'raidos-news-read-v1'
const EVENT = 'raidos-news-changed'
const NOTHING: ReadonlySet<string> = new Set()
/** The account's other devices keep this too: sync/playerStateStores.ts reads and writes it in this format. */
export const NEWS_SYNC = { key: KEY, event: EVENT } as const

let cached: { raw: string | null; list: readonly NewsEntry[] | null; read: ReadonlySet<string> } = { raw: null, list: null, read: NOTHING }

function parse(raw: string | null, list: readonly NewsEntry[]): ReadonlySet<string> {
  if (raw !== null) {
    try {
      const stored: unknown = JSON.parse(raw)
      if (Array.isArray(stored)) return new Set(stored.filter((entry): entry is string => typeof entry === 'string'))
    } catch { /* a damaged value reads as the first look */ }
  }
  return new Set(list.slice(1).map((entry) => entry.version))
}

/** The versions marked as read; before the first look, every entry but the newest. */
export function readNews(list: readonly NewsEntry[] = NEWS): ReadonlySet<string> {
  let raw: string | null = null
  try { raw = localStorage.getItem(KEY) } catch { /* storage unavailable */ }
  // The same answer object until something changes: React re-renders whenever a store hands it a new one.
  if (raw !== cached.raw || list !== cached.list) cached = { raw, list, read: parse(raw, list) }
  return cached.read
}

function write(read: ReadonlySet<string>) {
  try { localStorage.setItem(KEY, JSON.stringify([...read])) } catch { /* storage unavailable */ }
  window.dispatchEvent(new Event(EVENT))
}

/** Keeps the first look's verdict: an entry left unread stays unread when the next version comes. */
export function rememberFirstLook(list: readonly NewsEntry[] = NEWS) {
  try {
    if (localStorage.getItem(KEY) === null) localStorage.setItem(KEY, JSON.stringify([...readNews(list)]))
  } catch { /* storage unavailable */ }
}

/** 0.6.0.268 against 0.6.0.269, part by part; 0.6.0-268 as package.json writes it reads the same. */
function compareVersions(a: string, b: string) {
  const parts = (version: string) => version.split(/[.-]/).map(Number)
  const [left, right] = [parts(a), parts(b)]
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    const difference = (left[i] ?? 0) - (right[i] ?? 0)
    if (difference) return difference
  }
  return 0
}

/**
 * Only what is installed (owner, 06.11.2026: «Обновление установилось, новость появилась»): a line about a version newer
 * than the one running stays out of the list and out of the count until that version runs here. It stays unread until then.
 */
export function installedNews(list: readonly NewsEntry[], running: string) {
  return list.filter((entry) => compareVersions(entry.version, running) <= 0)
}

export function markAllNewsRead(list: readonly NewsEntry[] = NEWS) {
  write(new Set(list.map((entry) => entry.version)))
}

export function unreadNews(read: ReadonlySet<string>, list: readonly NewsEntry[] = NEWS) {
  return list.filter((entry) => !read.has(entry.version))
}

function subscribe(listener: () => void) {
  const onStorage = (event: StorageEvent) => { if (event.key === null || event.key === KEY) listener() }
  window.addEventListener(EVENT, listener)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener(EVENT, listener)
    window.removeEventListener('storage', onStorage)
  }
}

export function useReadNews() {
  return useSyncExternalStore(subscribe, () => readNews(), () => NOTHING)
}
