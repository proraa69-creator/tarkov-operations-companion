import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LocaleProvider } from '../i18n/LocaleProvider'
import { NewsButton } from './NewsButton'
import { markAllNewsRead, NEWS, NEWS_LANGUAGES, readNews, rememberFirstLook, unreadNews, type NewsEntry, installedNews } from './newsState'

// every release's day has come (a release may keep its lines until a day of the player's own calendar, newsState.ts `from`)
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2027, 0, 10, 12, 0)) })
afterEach(() => { vi.useRealTimers() })

const entries = (...versions: string[]): NewsEntry[] => versions.map((version) => ({ version, date: '2026-11-05', items: [{ kind: 'added', ru: 'Новое', en: 'New' }] }))

describe('news only after the update is installed (owner, 06.11.2026)', () => {
  const list = entries('0.6.0.270', '0.6.0.269', '0.6.0.268')

  it('a release newer than the running one is not listed', () => {
    expect(installedNews(list, '0.6.0.269').map((entry) => entry.version)).toEqual(['0.6.0.269', '0.6.0.268'])
  })

  it('the running version counts, however package.json writes it', () => {
    expect(installedNews(list, '0.6.0-270')).toHaveLength(3)
    expect(installedNews(list, '0.6.0-268').map((entry) => entry.version)).toEqual(['0.6.0.268'])
  })

  it('by number, not by letters: 0.6.0.99 is older than 0.6.0.100', () => {
    expect(installedNews(entries('0.6.0.100', '0.6.0.99'), '0.6.0.99').map((entry) => entry.version)).toEqual(['0.6.0.99'])
  })

  it('what was hidden stays unread and shows on the badge once that version runs', () => {
    localStorage.setItem('raidos-news-read-v1', JSON.stringify(['0.6.0.268']))
    const read = readNews(list)
    expect(unreadNews(read, installedNews(list, '0.6.0.268'))).toEqual([])
    expect(unreadNews(read, installedNews(list, '0.6.0.269')).map((entry) => entry.version)).toEqual(['0.6.0.269'])
  })
})

describe('what has been read', () => {
  beforeEach(() => localStorage.clear())

  it('asked twice, it gives the same answer object, even before the first look is kept', () => {
    const list = entries('2', '1')
    expect(readNews(list)).toBe(readNews(list))
  })

  it('the first look counts only the newest entry as unread', () => {
    const list = entries('3', '2', '1')
    expect(unreadNews(readNews(list), list).map((entry) => entry.version)).toEqual(['3'])
  })

  it('an entry left unread stays unread when the next version comes, and all leave once the window is opened', () => {
    rememberFirstLook(entries('2', '1'))
    const next = entries('3', '2', '1')
    expect(unreadNews(readNews(next), next).map((entry) => entry.version)).toEqual(['3', '2'])
    markAllNewsRead(next)
    expect(unreadNews(readNews(next), next)).toEqual([])
  })

  it('a damaged value reads as the first look', () => {
    localStorage.setItem('raidos-news-read-v1', '{oops')
    const list = entries('2', '1')
    expect(unreadNews(readNews(list), list).map((entry) => entry.version)).toEqual(['2'])
  })
})

describe('the button on top', () => {
  beforeEach(() => localStorage.clear())
  const newest = NEWS[0]!

  it('shows the red count; opening the window lists every update and reads them, with no button, and it stays read (owner, 06.11.2026)', () => {
    const { container, unmount } = render(<LocaleProvider><NewsButton /></LocaleProvider>)
    expect(container.querySelector('.nav-badge')).toHaveTextContent('1')
    fireEvent.click(screen.getByRole('button', { name: 'Обновление: 1' }))
    const dialog = screen.getByRole('dialog', { name: 'Обновление' })
    expect(dialog.querySelectorAll('.news-entry')).toHaveLength(NEWS.length)
    const first = dialog.querySelector('.news-entry') as HTMLElement
    expect(first).toHaveTextContent(newest.version)
    expect(first).toHaveClass('is-new')
    expect(within(first).getByText({ added: 'Добавили', changed: 'Изменили', improved: 'Улучшили' }[newest.items[0]!.kind])).toBeInTheDocument()
    expect(dialog.querySelectorAll('.news-entry.is-new')).toHaveLength(1)
    expect(within(dialog).queryByRole('button', { name: /Прочитан|Прочитать/ })).toBeNull()
    expect(dialog).not.toHaveTextContent('рочитано')
    expect(container.querySelector('.nav-badge')).toBeNull()
    unmount()
    const again = render(<LocaleProvider><NewsButton /></LocaleProvider>)
    expect(again.container.querySelector('.nav-badge')).toBeNull()
  })
})

describe('the list itself', () => {
  it('is short, in every language of the app, the newest first, of versions that exist', () => {
    const versions = new Set((JSON.parse(readFileSync('src/data/updateHistory.json', 'utf8')) as Array<{ version: string }>).map((row) => row.version))
    const number = (version: string) => Number(version.split('.').at(-1))
    NEWS.forEach((entry, index) => {
      expect(entry.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(entry.items.length).toBeGreaterThan(0)
      if (index) expect(number(entry.version)).toBeLessThan(number(NEWS[index - 1]!.version))
      for (const item of entry.items) {
        expect(['added', 'changed', 'improved']).toContain(item.kind)
        // One function is one line, its tip included (owner, 01.12.2026: «соедини… в одну новость… это все одна функция»)
        expect(item.ru.length, item.ru).toBeLessThanOrEqual(240)
        expect(item.en.length, item.en).toBeLessThanOrEqual(240)
        expect(item.ru).toMatch(/[а-яё]/i)
        expect(item.en).not.toMatch(/[а-яё]/i)
        // Owner, 25.11.2026: «все новости, которые выходят, должны переводиться на все языки… под каждый язык должны быть новости»:
        // a new release's lines need every language (src/i18n/languages.ts TARGET_LANGUAGES) before it goes out.
        for (const language of NEWS_LANGUAGES) {
          const text = item[language]
          expect(text, `${entry.version} «${item.en}»: no ${language}`).toBeTruthy()
          expect(text!.length, text).toBeLessThanOrEqual(320)
          expect(text, `${language}: ${text}`).not.toMatch(/[а-яё]/i)
          expect(text, `${language}: ${text}`).not.toMatch(/tarkov[\s-]*market|tarkov\.dev/i)
        }
        // Owner, 06.11.2026: «не пиши, что мы у них берем данные. Про это вообще никогда ничего не пиши».
        expect(`${item.ru} ${item.en}`).not.toMatch(/tarkov[\s-]*market|tarkov\.dev|маркет|источник|\bsources?\b|сотруднич|partner/i)
      }
    })
    const current = (JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }).version.replace('-', '.')
    expect(number(NEWS[0]!.version)).toBeLessThanOrEqual(number(current) + 1)
    expect(NEWS.slice(1).every((entry) => versions.has(entry.version))).toBe(true)
  })
})
