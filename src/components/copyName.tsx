import { useEffect, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { Check, Copy } from 'lucide-react'
import { uiText } from '../i18n/renderText'
import { copyText } from '../reports/reportClipboard'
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

export async function copyName(name: string, at: CopiedAt): Promise<boolean> {
  const text = name.trim()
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

/** Once in the app: the double click on any `data-copy-name`, and «Скопировано» by the pointer after any copy. */
export function CopiedNotice() {
  const [shown, setShown] = useState<(CopiedAt & { key: number }) | null>(null)
  useEffect(() => {
    const onDouble = (event: MouseEvent) => {
      const target = (event.target as Element | null)?.closest?.('[data-copy-name]')
      const name = target?.getAttribute('data-copy-name')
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
