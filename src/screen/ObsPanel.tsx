import { useEffect, useId, useState } from 'react'
import { Radio, RefreshCw } from 'lucide-react'
import { SettingHelp } from '../components/SettingHelp'
import { uiText } from '../i18n/renderText'
import type { ObsView, ScreenTuningApi } from './screenApi'

/**
 * «Стрим (OBS)» (owner, 03.12.2026): the preset on the game's screen also goes to the stream, as a colour
 * table on an OBS source (electron/screenTuning/obsSync.ts). OBS' own WebSocket server, on this computer only.
 */
export function ObsPanel({ api }: { api: ScreenTuningApi }) {
  const portId = useId(), passwordId = useId(), sourceId = useId()
  const [view, setView] = useState<ObsView | null>(null)
  const [sources, setSources] = useState<string[]>([])
  const [password, setPassword] = useState('')
  const [port, setPort] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!api.obsState) return
    void api.obsState().then((found) => { setView(found); setPort(String(found.port)) }).catch(() => {})
    const timer = setInterval(() => { void api.obsState?.().then(setView).catch(() => {}) }, 3000)
    return () => clearInterval(timer)
  }, [api])

  if (!api.obsState || !api.obsUpdate || !api.obsSources) return <div className="panel empty-state">{uiText('Обновите приложение, чтобы связать его с OBS.')}</div>

  const update = async (patch: Parameters<NonNullable<ScreenTuningApi['obsUpdate']>>[0]) => setView(await api.obsUpdate!(patch))
  const find = async () => {
    setBusy(true)
    try {
      if (password) { await update({ password }); setPassword('') }
      const found = await api.obsSources!()
      setSources(found.sources)
      setView(found.settings)
    } finally { setBusy(false) }
  }
  const choices = view?.source && !sources.includes(view.source) ? [view.source, ...sources] : sources

  return (
    <section className="panel screen-obs">
      <div className="panel-header">
        <h2><Radio aria-hidden="true" />{uiText('Пресет на стриме')}<SettingHelp id="screenObs" /></h2>
        {view?.status && <span className="screen-scene-live">{uiText(view.status)}</span>}
      </div>
      <p className="screen-hint">{uiText('В OBS: Инструменты → Настройки сервера WebSocket → Включить. Порт и пароль — оттуда.')}</p>
      <div className="screen-obs-grid">
        <label htmlFor={portId}>{uiText('Порт')}</label>
        <input id={portId} className="input" inputMode="numeric" value={port} onChange={(event) => setPort(event.target.value.replace(/\D/g, '').slice(0, 5))} onBlur={() => { if (Number(port) > 0 && Number(port) !== view?.port) void update({ port: Number(port) }) }} />
        <label htmlFor={passwordId}>{uiText('Пароль')}</label>
        <input id={passwordId} className="input" type="password" autoComplete="off" value={password} placeholder={view?.hasPassword ? uiText('Сохранён') : ''} onChange={(event) => setPassword(event.target.value)} />
        <label htmlFor={sourceId}>{uiText('Источник с игрой')}</label>
        <span className="screen-obs-source">
          <select id={sourceId} className="select" value={view?.source ?? ''} onChange={(event) => void update({ source: event.target.value })}>
            <option value="">{uiText('Не выбран')}</option>
            {choices.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
          <button type="button" className="button small" disabled={busy} onClick={() => void find()}><RefreshCw aria-hidden="true" />{uiText('Найти источники')}</button>
        </span>
      </div>
      <label className="screen-switch">
        <input type="checkbox" checked={Boolean(view?.enabled)} disabled={!view?.source} onChange={(event) => void update({ enabled: event.target.checked })} />
        <span>{uiText('Показывать пресет на стриме')}</span>
      </label>
    </section>
  )
}
