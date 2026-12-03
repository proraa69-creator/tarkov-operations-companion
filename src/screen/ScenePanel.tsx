import { useState } from 'react'
import { MonitorUp, Trash2 } from 'lucide-react'
import { SettingHelp } from '../components/SettingHelp'
import { uiText } from '../i18n/renderText'
import type { ScreenTuningApi, ScreenTuningView } from './screenApi'

/**
 * HDR (owner, 03.12.2026): the one-time setup of Windows colour profiles, shown only while Windows has HDR or automatic
 * colour management on. «Подстройка под сцену» itself has no settings on the page since 04.12.2026.
 */
export function ScenePanel({ api, view, onView, perform }: {
  api: ScreenTuningApi
  view: ScreenTuningView | null
  onView: (view: ScreenTuningView) => void
  perform: (action: () => Promise<unknown>) => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const hdr = view?.status?.hdr
  const update = (patch: Parameters<ScreenTuningApi['update']>[0]) => perform(async () => onView(await api.update(patch)))

  const setupHdr = (remove = false) => perform(async () => {
    const run = remove ? api.hdrRemove : api.hdrSetup
    if (!run) return
    setBusy(true)
    try { onView(await run()) } finally { setBusy(false) }
  })

  // Only the HDR setup is left here: «Подстройка под сцену» has no settings of its own now (owner, 04.12.2026: «этот блок
  // убери… параметры оставь»), 4 looks a second, the inventory pauses the preset, daylight as the preset says.
  if (!hdr || hdr.mode === 'sdr') return null
  return (
    <section className="panel screen-scene">
      {/* HDR: Windows refuses the gamma ramp, its own colour profiles still work (report 223) */}
      <div className="screen-hdr">
          <strong><MonitorUp aria-hidden="true" />{hdr.mode === 'hdr' ? uiText('HDR включён в Windows') : uiText('Автоуправление цветом включено в Windows')}<SettingHelp id="screenHdr" /></strong>
          {!hdr.available ? <span>{uiText('Нужна Windows 10 2004 или новее')}</span>
            : hdr.ready ? (
              <span className="screen-hdr-row">
                <label className="screen-switch">
                  <input type="checkbox" checked={view?.settings.hdr !== false} onChange={(event) => void update({ hdr: event.target.checked })} />
                  <span>{uiText('Пресеты через профили HDR')}</span>
                </label>
                <button type="button" className="icon-button" title={uiText('Убрать профили HDR')} disabled={busy} onClick={() => void setupHdr(true)}><Trash2 size={15} /></button>
              </span>
            ) : (
              <span className="screen-hdr-row">
                <button type="button" className="button small primary" disabled={busy || !api.hdrSetup} onClick={() => void setupHdr()}>{uiText(busy ? 'Настраиваю…' : 'Настроить HDR')}</button>
                <small>{uiText('Один раз, Windows спросит права администратора')}</small>
              </span>
            )}
      </div>
    </section>
  )
}
