import { useId, useState } from 'react'
import { MonitorUp, ScanEye, Trash2 } from 'lucide-react'
import { SettingHelp } from '../components/SettingHelp'
import { uiText } from '../i18n/renderText'
import { useLocale } from '../i18n/LocaleProvider'
import type { ScreenTuningApi, ScreenTuningView } from './screenApi'

/**
 * «Подстройка под сцену» and HDR (owner, 03.12.2026): the switches of the scene loop (the measured part is the app's own)
 * and the one-time setup of Windows colour profiles for HDR.
 */
export function ScenePanel({ api, view, onView, perform }: {
  api: ScreenTuningApi
  view: ScreenTuningView | null
  onView: (view: ScreenTuningView) => void
  perform: (action: () => Promise<unknown>) => Promise<void>
}) {
  const en = useLocale().locale === 'en'
  const say = (ru: string, english: string) => en ? english : ru
  const rateId = useId()
  const [busy, setBusy] = useState(false)
  const scene = view?.settings.scene
  const status = view?.status
  const live = status?.scene
  const hdr = status?.hdr
  const update = (patch: Parameters<ScreenTuningApi['update']>[0]) => perform(async () => onView(await api.update(patch)))

  const setupHdr = (remove = false) => perform(async () => {
    const run = remove ? api.hdrRemove : api.hdrSetup
    if (!run) return
    setBusy(true)
    try { onView(await run()) } finally { setBusy(false) }
  })

  const liveLine = !live ? uiText('Работает в рейде с пресетом «Авто» или с «Не менять днём»')
    : live.inventory ? uiText('Инвентарь открыт: картинка стоит')
      : live.daylight ? uiText('День: картинка как в игре')
        : say(`Тени ${live.shadow}%, середина ${live.median}%, сила ${live.strength}%`, `Shadows ${live.shadow}%, middle ${live.median}%, strength ${live.strength}%`)

  return (
    <section className="panel screen-scene">
      <div className="panel-header">
        <h2><ScanEye aria-hidden="true" />{uiText('Подстройка под сцену')}<SettingHelp id="screenScene" /></h2>
        <span className="screen-scene-live">{liveLine}</span>
      </div>
      <div className="screen-scene-body">
        <span className="setting-help-with">
          <label className="screen-switch">
            <input type="checkbox" checked={Boolean(scene?.daylightOff)} disabled={!scene} onChange={(event) => void update({ scene: { daylightOff: event.target.checked } })} />
            <span>{uiText('Не менять днём')}</span>
          </label>
          <SettingHelp id="screenDaylight" />
        </span>
        <span className="setting-help-with">
          <label className="screen-switch">
            <input type="checkbox" checked={scene?.pauseInventory !== false} disabled={!scene} onChange={(event) => void update({ scene: { pauseInventory: event.target.checked } })} />
            <span>{uiText('Пауза в инвентаре')}</span>
          </label>
          <SettingHelp id="screenInventory" />
        </span>
        <span className="screen-monitor">
          <label htmlFor={rateId}>{uiText('Замеров в секунду')}</label>
          <SettingHelp id="screenRate" />
          <select id={rateId} className="select" value={scene?.rate ?? 4} disabled={!scene} onChange={(event) => void update({ scene: { rate: Number(event.target.value) } })}>
            {[1, 2, 3, 4, 6, 8].map((rate) => <option key={rate} value={rate}>{rate}</option>)}
          </select>
        </span>
      </div>

      {/* HDR: Windows refuses the gamma ramp, its own colour profiles still work (report 223) */}
      {hdr && hdr.mode !== 'sdr' && (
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
      )}
    </section>
  )
}
