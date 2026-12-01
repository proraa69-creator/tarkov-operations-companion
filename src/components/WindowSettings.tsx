import { useEffect, useState } from 'react'
import { uiText } from '../i18n/renderText'
import { applyMotionPreference } from '../app/motionPreference'
import { SettingHelp } from './SettingHelp'

type CloseAction = 'ask' | 'tray' | 'quit'
interface Prefs { close: CloseAction; autostart: boolean; motion: boolean; autostartAvailable: boolean }

const CLOSE_CHOICES: ReadonlyArray<[CloseAction, string]> = [['ask', 'Спрашивать'], ['tray', 'В трей'], ['quit', 'Закрывать']]

/**
 * Settings → Данные (report 261, owner 30.11.2026): «Автозапуск» — Raid OS starts with Windows, and turned off it is taken out of
 * Windows' start list again; «При закрытии окна» — what the cross does, where «Больше не спрашивать» can be undone.
 */
export function WindowSettings() {
  const api = window.tarkovDesktop
  const [prefs, setPrefs] = useState<Prefs | null>(null)
  useEffect(() => {
    if (!api?.windowPrefs) return
    let alive = true
    void api.windowPrefs().then((value) => { if (alive) setPrefs(value) }).catch(() => {})
    return () => { alive = false }
  }, [api])
  if (!api?.setWindowPrefs || !prefs) return null
  const change = (patch: Partial<Pick<Prefs, 'close' | 'autostart' | 'motion'>>) => {
    setPrefs({ ...prefs, ...patch })
    if (patch.motion !== undefined) applyMotionPreference(patch.motion)
    void api.setWindowPrefs!(patch).then(setPrefs).catch(() => {})
  }
  return (
    <>
      <div className="setting-row">
        <span><strong>{uiText('Автозапуск')}</strong><small>{uiText('Запускать Raid OS вместе с Windows')}</small></span>
        <button type="button" role="switch" aria-checked={prefs.autostart} aria-label={uiText('Автозапуск')} className={`toggle ${prefs.autostart ? 'on' : ''}`} disabled={!prefs.autostartAvailable} onClick={() => change({ autostart: !prefs.autostart })}>
          <span />
        </button>
      </div>
      {/* Report 273: «сделать функцию там включения выключения анимаций» (src/app/motionPreference.ts) */}
      <div className="setting-row">
        <span><strong>{uiText('Анимации')}<SettingHelp id="motion" /></strong><small>{uiText('Плавное появление блоков и окон')}</small></span>
        <button type="button" role="switch" aria-checked={prefs.motion !== false} aria-label={uiText('Анимации')} className={`toggle ${prefs.motion !== false ? 'on' : ''}`} onClick={() => change({ motion: prefs.motion === false })}>
          <span />
        </button>
      </div>
      <div className="setting-row">
        <span><strong>{uiText('При закрытии окна')}</strong></span>
        <div className="locale-switch" role="radiogroup" aria-label={uiText('При закрытии окна')}>
          {CLOSE_CHOICES.map(([value, label]) => (
            <button key={value} type="button" role="radio" aria-checked={prefs.close === value} className={prefs.close === value ? 'active' : ''} onClick={() => change({ close: value })}>{uiText(label)}</button>
          ))}
        </div>
      </div>
    </>
  )
}
