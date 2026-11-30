import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { Check, Copy } from 'lucide-react'
import { uiText } from '../i18n/renderText'
import { copyText } from '../reports/reportClipboard'
import { useOptionalTarkovData } from '../data/DataProvider'
import type { Item } from '../domain/types'
import '../styles/copyName.css'

/**
 * An item's name to the clipboard, to paste into the game's flea market search (report 263, player 30.11.2026: «название этого
 * товара копировалось, чтобы на барахолке сразу прожать ctrl+v»; owner 30.11.2026: «при двойном нажатии на название… копируется
 * название… чтобы вставить в игре, чтобы быстро», and «кнопку скопировать, квадратненькую»).
 *
 * Any element with `data-copy-name` (copyNameProps) copies that name on a double click anywhere in the app (CopiedNotice
 * listens once for the whole page); CopyNameButton is the small square button of a table row. Either way «Скопировано» shows
 * by the pointer for a moment.
 */
export const COPIED_EVENT = 'raidos-name-copied'

interface CopiedAt { x: number; y: number }

/**
 * How long a name the game's flea market search takes (owner, 30.11.2026: «в самой игре при вводе есть ограничения на количество
 * символов… у всех длинных предметов копируй основное название»). Not published anywhere: change it here if the game takes more.
 */
export const SEARCH_NAME_LIMIT = 30

/**
 * The name to paste into the game's search: a short one whole, a long one by its end — the model, the part that tells the
 * item («Оптический прицел Schmidt & Bender PM II 1-8x24» → «Schmidt & Bender PM II 1-8x24»), whole words only.
 */
export function searchName(name: string, limit = SEARCH_NAME_LIMIT): string {
  const text = name.replace(/\s+/g, ' ').trim()
  if (text.length <= limit) return text
  const words = text.split(' ')
  for (let start = 1; start < words.length; start += 1) {
    const tail = words.slice(start).join(' ')
    if (tail.length <= limit) return tail
  }
  return text.slice(-limit).trim()
}

export async function copyName(name: string, at: CopiedAt): Promise<boolean> {
  const text = searchName(name)
  if (!text) return false
  const done = await copyText(text)
  if (done) window.dispatchEvent(new CustomEvent<CopiedAt>(COPIED_EVENT, { detail: at }))
  return done
}

/** On a name element: a double click copies `name` (the name as shown, in the app's language). */
export const copyNameProps = (name: string) => ({ 'data-copy-name': name })

export function CopyNameButton({ name }: { name: string }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 1400)
    return () => window.clearTimeout(timer)
  }, [copied])
  const label = uiText('Скопировать название')
  const click = (event: ReactMouseEvent<HTMLButtonElement>) => {
    event.stopPropagation()
    void copyName(name, { x: event.clientX, y: event.clientY }).then((done) => { if (done) setCopied(true) })
  }
  return (
    <button type="button" className={`copy-name-button${copied ? ' is-copied' : ''}`} aria-label={label} title={label} onClick={click} onDoubleClick={(event) => event.stopPropagation()}>
      {copied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
    </button>
  )
}

/** A shown text without its count («Жгут Эсмарха ×2», «LEDX 2 шт.») and spaces, lower case: the key it is looked up by. */
const textKey = (text: string) => text.replace(/\s*[×x]\s*\d+\s*$/i, '').replace(/\s+\d+\s*шт\.?$/i, '').replace(/\s+/g, ' ').trim().toLowerCase()

/** Every item's full and short name, as shown in the app's language and as the catalog has them, to its full name shown. */
export function itemNameIndex(items: readonly Pick<Item, 'name' | 'shortName'>[], show: (text: string) => string = uiText): Map<string, string> {
  const index = new Map<string, string>()
  for (const item of items) {
    const full = show(item.name)
    for (const text of [full, item.name]) if (text) index.set(textKey(text), full)
    // a short name only when no item has it as its full name, and long enough not to be a common word
    for (const text of [item.shortName ? show(item.shortName) : '', item.shortName ?? '']) {
      const key = textKey(text)
      if (key.length >= 3 && !index.has(key)) index.set(key, full)
    }
  }
  return index
}

/** The item a double-clicked text names: the element itself, or one of the next two around it (a name split by a tag). */
export function namedItem(target: Element | null, index: ReadonlyMap<string, string>): string | undefined {
  let element: Element | null = target
  for (let depth = 0; element && depth < 3; depth += 1, element = element.parentElement) {
    const text = (element as HTMLElement).innerText ?? element.textContent ?? ''
    if (text.length > 160) return undefined
    const found = index.get(textKey(text))
    if (found) return found
  }
  return undefined
}

/**
 * Once in the app: the double click on any `data-copy-name`, or on any text that is an item's name (owner, 30.11.2026: «сделай
 * это вообще на всех предметах… любой предмет»), and «Скопировано» by the pointer after any copy.
 */
export function CopiedNotice() {
  const [shown, setShown] = useState<(CopiedAt & { key: number }) | null>(null)
  const items = useOptionalTarkovData()?.data.items
  const index = useMemo(() => itemNameIndex(items ?? []), [items])
  const indexRef = useRef(index)
  useEffect(() => { indexRef.current = index }, [index])
  useEffect(() => {
    const onDouble = (event: MouseEvent) => {
      const element = event.target as Element | null
      if (element?.closest?.('input, textarea, [contenteditable="true"]')) return
      const tagged = element?.closest?.('[data-copy-name]')?.getAttribute('data-copy-name')
      const name = tagged || namedItem(element, indexRef.current)
      if (name) void copyName(name, { x: event.clientX, y: event.clientY })
    }
    const onCopied = (event: Event) => {
      const at = (event as CustomEvent<CopiedAt>).detail
      if (at) setShown({ ...at, key: Date.now() })
    }
    document.addEventListener('dblclick', onDouble)
    window.addEventListener(COPIED_EVENT, onCopied)
    return () => { document.removeEventListener('dblclick', onDouble); window.removeEventListener(COPIED_EVENT, onCopied) }
  }, [])
  useEffect(() => {
    if (!shown) return
    const timer = window.setTimeout(() => setShown(null), 1200)
    return () => window.clearTimeout(timer)
  }, [shown])
  if (!shown) return null
  const left = Math.min(Math.max(8, shown.x + 12), window.innerWidth - 140)
  const top = Math.max(8, shown.y - 34)
  return createPortal(<div key={shown.key} className="copied-notice" role="status" style={{ left, top }}><Check size={12} aria-hidden="true" />{uiText('Скопировано')}</div>, document.body)
}
