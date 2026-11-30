import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, Clock3, FileText, History, Hourglass, Minus, Moon, Plus, RefreshCw, Settings2, Sun } from 'lucide-react'
import { startActivePolling } from '../app/activePolling'
import { raidRunning, useRaidState } from '../app/useRaidState'
import { useTarkovData } from '../data/DataProvider'
import { canonicalMapId } from '../data/mapIds'
import type { GameMap } from '../domain/types'
import { useLocale } from '../i18n/LocaleProvider'
import { uiText } from '../i18n/renderText'
import { formatCountdown, msUntilRestock } from '../restock/restock'
import { useTraderResets } from '../restock/restockSource'
import { useRestockSettings } from '../restock/restockSettings'
import { ScreenStatCard } from '../screen/ScreenStatCard'
import { useRemoteScreen } from '../screen/screenRemote'
import { useAppState } from '../state/AppState'
import { addDocumentsFound, DOCUMENT_DAILY_LIMIT, DOCUMENT_DAY_MS, takeBackDocument, useDocumentDay } from '../progression/documentDailyLimit'
import {
  formatClock, formatRaidDate, formatSpan, lastRaidFromEarlierRun, raidTimer, setInfoCardDocuments, setInfoCardLine, setInfoCardView, tarkovClocks,
  useInfoCardDocuments, useInfoCardLines, useInfoCardView, useLastRaid, type InfoCardView,
} from './infoCardClock'
import './infoCard.css'

/** Re-renders every `interval` ms while the window is in use (src/app/activePolling.ts). */
function useNow(interval = 1000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => startActivePolling(() => setNow(Date.now()), { activeEveryMs: interval, followFocus: Boolean(window.tarkovDesktop) }), [interval])
  return now
}

/** The traders picked in Settings («Уведомления о рестоке»): «Сброс торговцев» shows when never chosen in the gear. */
function useShownLines() {
  const lines = useInfoCardLines()
  const picked = useRestockSettings().traderIds
  return { restock: lines.restock ?? picked.length > 0, raid: lines.raid, picked }
}

/**
 * The small square gear (owner, 15.11.2026: «кнопка маленькая, квадратная, настроек»): one list of ticks, each adding its lines under
 * the time (owner, 30.11.2026: «Добавь только те пункты, которые можно добавить или убрать… все должно быть вот одним списком»). The
 * time in Tarkov is always there and has no tick. The phone also offers its «Пресеты экрана», shown instead of the time.
 */
function ViewChooser({ phone, view }: { phone: boolean; view: InfoCardView }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false) }
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', key) }
  }, [open])
  const documents = useInfoCardDocuments()
  const { restock, raid } = useShownLines()
  const label = uiText('Что показывать')
  const ticks: Array<{ key: string; name: string; on: boolean; toggle: () => void }> = [
    ...(phone ? [{ key: 'screen', name: 'Пресеты экрана', on: view === 'screen', toggle: () => setInfoCardView(view === 'screen' ? 'tarkov-time' : 'screen') }] : []),
    { key: 'restock', name: 'Сброс торговцев', on: restock, toggle: () => setInfoCardLine('restock', !restock) },
    { key: 'raid', name: 'Таймер рейда', on: raid, toggle: () => setInfoCardLine('raid', !raid) },
    { key: 'documents', name: 'Документы боевого пропуска', on: documents, toggle: () => setInfoCardDocuments(!documents) },
  ]
  return (
    <div className="info-card-chooser" ref={root}>
      <button type="button" className="icon-button info-card-gear" aria-haspopup="menu" aria-expanded={open} aria-label={label} title={label} onClick={() => setOpen((state) => !state)}>
        <Settings2 size={14} aria-hidden="true" />
      </button>
      {open && (
        <div className="info-card-menu" role="menu" aria-label={label}>
          {ticks.map((tick) => (
            <button key={tick.key} type="button" role="menuitemcheckbox" aria-checked={tick.on} className={tick.on ? 'is-active' : ''} onClick={tick.toggle}>
              <span>{uiText(tick.name)}</span>
              <span className={`info-card-tick${tick.on ? ' is-on' : ''}`} aria-hidden="true">{tick.on && <Check size={11} />}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/**
 * «Боевой пропуск» (owner, 27.11.2026: «Нажимаешь боевой пропуск, и вылезает собранные документы, и ставишь плюсик или минус, и
 * добавляешь, сколько собрано. Там 1 из 40, 10 из 40»): today's battle pass documents against the daily limit of the mode played
 * (progression/documentDailyLimit.ts: Season 40, PvP 25, PvE 15, all modes together — the game's wiki, 27.11.2026), the same count
 * «Нашёл» on the map and the window after a raid add to. No reset time is published: the day ends 24 hours after its first
 * document (players' reports), which the tooltip tells.
 */
function DocumentsLine() {
  const { activeProfile, raidMode } = useAppState()
  const { locale } = useLocale()
  const now = useNow(60_000)
  const day = useDocumentDay(activeProfile.id)
  const limit = DOCUMENT_DAILY_LIMIT[raidMode]
  const full = day.count >= limit
  const left = day.count > 0 ? day.since + DOCUMENT_DAY_MS - now : 0
  const title = [uiText(full ? 'Дневной лимит документов исчерпан' : 'Документы боевого пропуска'), left > 0 ? `${uiText('Лимит обновится через')} ${formatSpan(left, locale === 'en' ? 'en' : 'ru')}` : ''].filter(Boolean).join(' · ')
  return (
    <div className={`info-line is-documents${full ? ' is-full' : ''}`} title={title}>
      <FileText size={13} aria-hidden="true" />
      <span className="info-documents-name">{uiText('Документы')}</span>
      <span className="info-documents">
        <button type="button" className="icon-button info-documents-step" aria-label={uiText('Документом меньше')} disabled={day.count <= 0} onClick={() => takeBackDocument(activeProfile.id)}><Minus size={12} aria-hidden="true" /></button>
        <strong className="mono">{Math.min(day.count, limit)} {uiText('из')} {limit}</strong>
        <button type="button" className="icon-button info-documents-step" aria-label={uiText('Документом больше')} disabled={full} onClick={() => addDocumentsFound(activeProfile.id, 1)}><Plus size={12} aria-hidden="true" /></button>
      </span>
    </div>
  )
}

/**
 * «Сброс торговцев»: the resets of the traders picked in Settings, the nearest first (none picked: the three nearest of all). Many
 * picked (owner, 30.11.2026: «если у человека выделено много торговцев, как они там все разместятся. Скомпонуй… чтобы оно все ровно,
 * четко вылезало») stand in two even columns, one in a narrow card (infoCard.css).
 */
function ResetLines({ phone, picked, now }: { phone: boolean; picked: string[]; now: number }) {
  const { raidMode } = useAppState()
  const { locale } = useLocale()
  const navigate = useNavigate()
  const resetsQuery = useTraderResets(raidMode, locale, true)
  const traders = (resetsQuery.data ?? [])
    .filter((trader) => !picked.length || picked.includes(trader.id))
    .map((trader) => ({ trader, left: msUntilRestock(trader, now) }))
    .filter((entry): entry is { trader: typeof entry.trader; left: number } => entry.left !== undefined && entry.left > -60_000)
    .sort((a, b) => a.left - b.left)
    .slice(0, picked.length ? undefined : 3)
  // The resets come from the network after the first frame; on the phone a cold load keeps a row for each (defensive, phone
  // «Обзор» jitter), so their arrival fills the reserved place instead of pushing the blocks below down.
  const reserved = phone && traders.length === 0 && resetsQuery.isLoading ? Math.min(picked.length || 3, 3) : 0
  if (!traders.length && !reserved) return null
  return (
    <div className={`info-resets${traders.length > 3 ? ' is-many' : ''}`}>
      {Array.from({ length: reserved }, (_, index) => (
        <span key={`reset-reserve-${index}`} className="info-line is-skeleton" aria-hidden="true">
          <RefreshCw size={13} aria-hidden="true" /><span>&nbsp;</span><strong className="mono">&nbsp;</strong>
        </span>
      ))}
      {traders.map(({ trader, left }) => (
        <button key={trader.id} type="button" className="info-line is-reset" onClick={() => navigate('/traders')} title={uiText('Сброс торговцев')}>
          <RefreshCw size={13} aria-hidden="true" /><span>{uiText(trader.name)}</span><strong className="mono">{left <= 0 ? uiText('сейчас') : formatCountdown(left)}</strong>
        </button>
      ))}
    </div>
  )
}

function useMapOf() {
  const { data } = useTarkovData()
  return (location?: string): GameMap | undefined => {
    const id = location ? canonicalMapId(location) : undefined
    return id ? data.maps.find((map) => map.id === id) : undefined
  }
}

/**
 * The raid running: what is left of the map's time once it has begun (owner, 25.11.2026: «между временем в Таркове и прошлым рейдом
 * появляется надпись „Сколько осталось времени до конца текущего рейда“»); while it loads, or on a map whose time is not known, the
 * time since it began.
 */
function RaidLine({ began, map, loading, now }: { began: number; map?: GameMap; loading: boolean; now: number }) {
  const timer = raidTimer(began, map?.raidTime, now)
  const countsDown = timer.left !== undefined && !loading
  return (
    <div className={`info-line is-raid${countsDown && timer.left! < 5 * 60_000 ? ' is-late' : ''}`}
      title={`${uiText('Сколько осталось времени до конца текущего рейда')}${map ? ` · ${uiText(map.name)}` : ''}`}>
      <Hourglass size={13} aria-hidden="true" />
      <span>{uiText(loading ? 'Загрузка рейда' : countsDown ? 'До конца рейда' : 'Идёт рейд')}</span>
      <strong className="mono">{countsDown ? (timer.left! > 0 ? formatCountdown(timer.left!) : uiText('время вышло')) : formatCountdown(timer.elapsed)}</strong>
    </div>
  )
}

/**
 * «Таймер рейда» on the PC: the raid running, and a line below the raid before with how long it lasted — or, when it was in an
 * earlier run of the app, its date (owner, 30.11.2026: «Вдруг он там заходил неделю назад, чтобы он знал, что он неделю назад был в
 * рейде. Там такого-то, такого-то числа»).
 */
function RaidLines({ now }: { now: number }) {
  const { locale } = useLocale()
  const local = useRaidState()
  const last = useLastRaid()
  const mapOf = useMapOf()
  const lang = locale === 'en' ? 'en' : 'ru'
  const began = local && raidRunning(local, now) ? local.begun ?? local.since : undefined
  const lastMap = last ? mapOf(last.location) : undefined
  const dated = last ? lastRaidFromEarlierRun(last) : false
  return <>
    {local && began && <RaidLine began={began} map={mapOf(local.location)} loading={!local.begun} now={now} />}
    {last && (
      <div className="info-line is-last" title={`${uiText('Прошлый рейд')} · ${formatRaidDate(last.began, lang, now)} · ${formatSpan(last.ended - last.began, lang)}`}>
        <History size={13} aria-hidden="true" />
        <span>{uiText('Прошлый рейд')} · {lastMap ? uiText(lastMap.name) : '—'}</span>
        <strong className="mono">{dated ? formatRaidDate(last.ended, lang, now) : formatSpan(last.ended - last.began, lang)}</strong>
      </div>
    )}
  </>
}

/** «Таймер рейда» on the phone: the raid the PC said last (its screen relay, src/screen/screenRemote.ts). */
function PhoneRaidLines({ now }: { now: number }) {
  const { pc } = useRemoteScreen()
  const mapOf = useMapOf()
  const began = pc?.state.inRaid ? pc.state.raidBegun : undefined
  return began ? <RaidLine began={began} map={mapOf(pc?.state.raidLocation)} loading={false} now={now} /> : null
}

/**
 * «Время в Таркове», one block for all (owner, 19.11.2026: «цифры маленькие, сделай их больше… объединить все в одно»): the two clocks
 * large, always; under them what the gear has ticked — the documents of today, the traders' resets, the raid timer.
 */
function TarkovTime({ chooser, phone }: { chooser: ReactNode; phone: boolean }) {
  const now = useNow(1000)
  const clocks = tarkovClocks(now)
  const documents = useInfoCardDocuments()
  const { restock, raid, picked } = useShownLines()
  return (
    <div className="stat-card info-stat-card info-tarkov-time is-combined">
      <div className="info-card-head">
        <div className="stat-label"><Clock3 size={12} aria-hidden="true" /> {uiText('Время в Таркове')}</div>
        {chooser}
      </div>
      <div className="info-clocks">
        {clocks.map((clock, index) => (
          <div key={index} className={`info-clock${clock.night ? ' is-night' : ''}`}>
            {clock.night ? <Moon size={16} aria-hidden="true" /> : <Sun size={16} aria-hidden="true" />}
            <strong className="mono">{formatClock(clock)}</strong>
          </div>
        ))}
      </div>
      <div className="info-lines">
        {/* «Боевой пропуск» right under the time (owner, 27.11.2026: «У нас будет время в Таркове, потом счетчик») */}
        {documents && <DocumentsLine />}
        {restock && <ResetLines phone={phone} picked={picked} now={now} />}
        {raid && (phone ? <PhoneRaidLines now={now} /> : <RaidLines now={now} />)}
      </div>
    </div>
  )
}

/**
 * The Overview's first small block: the time in Tarkov with the lines ticked in its gear, and on the phone its «Пресеты экрана»
 * instead when ticked (owner, 15.11.2026). The choice stays on this device.
 */
export function InfoStatCard({ phone }: { phone: boolean }) {
  const view = useInfoCardView(phone)
  const documents = useInfoCardDocuments()
  const chooser = <ViewChooser phone={phone} view={view} />
  if (view === 'screen') return <ScreenStatCard chooser={chooser} footer={documents ? <div className="info-lines"><DocumentsLine /></div> : undefined} />
  return <TarkovTime chooser={chooser} phone={phone} />
}
