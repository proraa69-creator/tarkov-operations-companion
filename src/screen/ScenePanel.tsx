import { useId, useState } from 'react'
import { Crop, MonitorUp, ScanEye, Trash2 } from 'lucide-react'
import { SettingHelp } from '../components/SettingHelp'
import { uiText } from '../i18n/renderText'
import { useLocale } from '../i18n/LocaleProvider'
import { DEFAULT_ZONE, type SceneZone } from './sceneAdapt'
import type { ScreenTuningApi, ScreenTuningView } from './screenApi'

const EDGES: Array<{ key: keyof SceneZone; label: string }> = [
  { key: 'top', label: 'Сверху' }, { key: 'bottom', label: 'Снизу' }, { key: 'left', label: 'Слева' }, { key: 'right', label: 'Справа' },
]

/**
 * «Подстройка под сцену» and HDR (owner, 03.12.2026): the switches of the scene loop, the measured
 * zone (shown on the preview while it is open) and the one-time setup of Windows colour profiles for HDR.
 */
export function ScenePanel({ api, view, onView, perform, zoneOpen, onZoneOpen }: {
  api: ScreenTuningApi
  view: ScreenTuningView | null
  onView: (view: ScreenTuningView) => void
  perform: (action: () => Promise<unknown>) => Promise<void>
  zoneOpen: boolean
  onZoneOpen: (open: boolean) => void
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
  const zone = scene?.zone ?? DEFAULT_ZONE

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
        <span className="setting-help-with">
          <button type="button" className={`button small${zoneOpen ? ' primary' : ''}`} aria-pressed={zoneOpen} onClick={() => onZoneOpen(!zoneOpen)}><Crop aria-hidden="true" />{uiText('Зоны замера')}</button>
          <SettingHelp id="screenZone" />
        </span>
      </div>
      {zoneOpen && (
        <div className="screen-zone-edit">
          {EDGES.map((edge) => (
            <label key={edge.key} className="screen-slider">
              <span><span className="screen-slider-name">{uiText(edge.label)}</span><b>{Math.round(zone[edge.key] * 100)}%</b></span>
              <input type="range" min={0} max={0.45} step={0.01} value={zone[edge.key]} onChange={(event) => void update({ scene: { zone: { ...zone, [edge.key]: Number(event.target.value) } } })} />
            </label>
          ))}
          <button type="button" className="button small ghost" onClick={() => void update({ scene: { zone: DEFAULT_ZONE } })}>{uiText('Как было')}</button>
          <p className="screen-hint">{uiText('Затенённое на кадре не замеряется. Углы с HUD игры не замеряются всегда.')}</p>
        </div>
      )}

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
