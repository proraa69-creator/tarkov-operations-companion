import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Minimize2, Power } from 'lucide-react'
import { useLocale } from '../i18n/LocaleProvider'
import { uiText } from '../i18n/renderText'
import '../styles/updateOverlay.css'

/**
 * Report 261 (owner, 30.11.2026: «При нажатии крестика он предложит свернуть в панель задач, либо закрыть приложение. И галочка
 * больше не спрашивает»): the window's cross asks here, in the app's own window (electron/windowClose.ts); Esc or a click beside
 * it leaves the window as it is. The tray menu's two lines follow the app's language.
 */
export function WindowCloseAsk() {
  const api = window.tarkovDesktop
  const { locale } = useLocale()
  const [asked, setAsked] = useState(false)
  const [remember, setRemember] = useState(false)

  useEffect(() => {
    if (!api?.onCloseAsk) return
    return api.onCloseAsk(() => {
      api.closeAsked?.()
      setRemember(false)
      setAsked(true)
    })
  }, [api])
  useEffect(() => { api?.setTrayLabels?.({ open: uiText('Открыть Raid OS'), quit: uiText('Закрыть') }) }, [api, locale])
  useEffect(() => {
    if (!asked) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setAsked(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [asked])

  if (!asked || !api?.answerClose) return null
  const answer = (action: 'tray' | 'quit') => { setAsked(false); void api.answerClose!(action, remember) }
  return createPortal(
    <div className="update-overlay window-close-ask" role="dialog" aria-modal="true" aria-labelledby="window-close-title" onClick={(event) => { if (event.target === event.currentTarget) setAsked(false) }}>
      <div className="update-overlay-card">
        <div className="update-overlay-eyebrow">Raid OS</div>
        <h2 id="window-close-title" className="update-overlay-title">{uiText('Свернуть или закрыть?')}</h2>
        <div className="update-overlay-actions">
          <button type="button" className="button primary" autoFocus onClick={() => answer('tray')}><Minimize2 size={15} />{uiText('Свернуть в трей')}</button>
          <button type="button" className="button ghost" onClick={() => answer('quit')}><Power size={15} />{uiText('Закрыть приложение')}</button>
        </div>
        <label className="window-close-remember">
          <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
          {uiText('Больше не спрашивать')}
        </label>
      </div>
    </div>,
    document.body,
  )
}
