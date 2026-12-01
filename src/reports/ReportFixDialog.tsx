/* eslint-disable react-refresh/only-export-components */
import { useEffect, useMemo, useState, type ComponentType } from 'react'
import { createPortal } from 'react-dom'
import { Check, MapPin, Package, Search, X } from 'lucide-react'
import { POINT_SUGGESTION_ICONS, pointSuggestionLabel } from '../shared/pointSuggestion'
import { isQuestPointIcon, type QuestPointIcon } from '../shared/questPointConstructor'
import { REPORT_FIX_LABELS, REPORT_FIX_TEXT_MAX, REPORT_ITEM_COUNT_MAX, REPORT_ITEM_POINT_ICONS, type ReportFixAdjust, type ReportFixKind } from '../shared/reportFix'

type Translate = (text: string) => string
export interface FixPoint { x: number; z: number; floor?: string }

/** A catalog item as the owner's tools show it. */
export interface FixItem { id: string; name: string; picture?: string }

/**
 * What the host can give «Скорректировать» (the owner app has the game data; the site and the phone have not): the map to
 * move the point on, and the catalog to find another item in. Without them the point is moved by its numbers and the item
 * stays the player's.
 */
export interface ReportFixTools {
  /** The report's map with the point to drag; `original`: the quest's point the player marked as wrong. */
  MapPicker?: ComponentType<{ mapId: string; point: FixPoint; markerId?: string; onChange: (point: FixPoint) => void }>
  searchItems?: (query: string) => FixItem[]
  item?: (id: string) => FixItem | undefined
  quest?: (id: string) => string | undefined
}

/** What a report carries that «Добавить» puts in (src/shared/reportFix.ts), as the table reads it. */
export interface FixSource {
  id: number
  kind: 'bug' | 'idea'
  quest?: { questId?: string; issue?: string; mapId?: string; markerId?: string; point?: FixPoint; itemId?: string; itemCount?: number; text?: string }
  suggest?: { icon: string; name: string; mapId: string; x: number; z: number; floor?: string; itemId?: string }
}

/** The place, the item, the count, the text and the emblem «Добавить» would put in, before any correction. */
export function fixDraft(row: FixSource, kind: ReportFixKind) {
  const suggest = row.suggest
  const quest = row.quest
  const point: FixPoint | undefined = kind === 'map-point' && suggest ? { x: suggest.x, z: suggest.z, ...(suggest.floor ? { floor: suggest.floor } : {}) } : quest?.point
  return {
    mapId: kind === 'map-point' ? suggest?.mapId : quest?.mapId,
    point,
    itemId: kind === 'map-point' ? suggest?.itemId : quest?.itemId,
    count: quest?.itemCount ?? 1,
    text: quest?.text ?? '',
    icon: suggest && isQuestPointIcon(suggest.icon) ? suggest.icon : undefined,
  }
}

const round = (value: number) => Math.round(value * 100) / 100
const tenth = (value: number) => Math.round(value * 10) / 10
const samePoint = (a?: FixPoint, b?: FixPoint) => Boolean(a && b && a.x === b.x && a.z === b.z && (a.floor ?? '') === (b.floor ?? ''))

/**
 * «Скорректировать» (owner, 01.12.2026: «я могу сдвинуть точку или заменить предмет и потом его добавить»): the correction
 * as the player sent it, to change before «Добавить». Only what was changed goes to the server.
 */
export function ReportFixDialog({ row, kind, tools, t, busy, onApply, onClose }: {
  row: FixSource; kind: ReportFixKind; tools?: ReportFixTools; t: Translate; busy?: boolean
  onApply: (adjust: ReportFixAdjust) => void; onClose: () => void
}) {
  const start = useMemo(() => fixDraft(row, kind), [row, kind])
  const [point, setPoint] = useState<FixPoint | undefined>(start.point)
  const [itemId, setItemId] = useState(start.itemId)
  const [count, setCount] = useState(String(start.count))
  const [text, setText] = useState(start.text)
  const [icon, setIcon] = useState<QuestPointIcon | undefined>(start.icon)
  const [query, setQuery] = useState('')
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && !busy) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, busy])

  const pointKind = kind === 'map-point' || kind === 'quest-point' || kind === 'quest-move'
  const icons: readonly QuestPointIcon[] = row.kind === 'bug' ? REPORT_ITEM_POINT_ICONS : POINT_SUGGESTION_ICONS
  const found = useMemo(() => (tools?.searchItems && query.trim().length >= 2 ? tools.searchItems(query).slice(0, 8) : []), [tools, query])
  const item = itemId ? tools?.item?.(itemId) : undefined
  const countValue = Number(count)
  const countOk = Number.isInteger(countValue) && countValue >= 1 && countValue <= REPORT_ITEM_COUNT_MAX
  const MapPicker = tools?.MapPicker

  const adjust: ReportFixAdjust = {
    ...(pointKind && point && !samePoint(point, start.point) ? { point: { x: round(point.x), z: round(point.z), ...(point.floor ? { floor: point.floor } : {}) } } : {}),
    ...(itemId && itemId !== start.itemId ? { itemId } : {}),
    ...(kind === 'raid-item' && countOk && (countValue !== start.count || itemId !== start.itemId) ? { count: countValue } : {}),
    ...(kind === 'quest-text' && text.trim() && text.trim() !== start.text ? { text: text.trim() } : {}),
    ...(kind === 'map-point' && icon && icon !== start.icon ? { icon } : {}),
  }
  const ready = !busy && (kind !== 'raid-item' || countOk) && (kind !== 'quest-text' || Boolean(text.trim()))

  return createPortal(<div className="registration-overlay rt-reward-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose() }}>
    <section className="panel registration-dialog rt-fix-dialog" role="dialog" aria-modal="true" aria-labelledby={`rt-fix-${row.id}`} onMouseDown={(event) => event.stopPropagation()}>
      <button type="button" className="registration-close" onClick={onClose} disabled={busy} aria-label={t('Закрыть')}><X size={18} /></button>
      <h2 id={`rt-fix-${row.id}`}>{t('Скорректировать')}</h2>
      <p className="rt-reward-what">№{row.id} · {t(REPORT_FIX_LABELS[kind])}</p>
      {pointKind && start.mapId && point && <div className="rt-fix-field">
        {MapPicker
          ? <MapPicker mapId={start.mapId} point={point} markerId={kind === 'quest-move' ? row.quest?.markerId : undefined} onChange={(next) => setPoint({ ...next, x: tenth(next.x), z: tenth(next.z) })} />
          : <small className="rt-dim">{t('Карта')}: {start.mapId}</small>}
        <div className="rt-fix-numbers">
          <label>x <input className="input" type="number" step="0.1" value={point.x} disabled={busy} onChange={(event) => { const x = Number(event.target.value); if (Number.isFinite(x)) setPoint({ ...point, x }) }} /></label>
          <label>z <input className="input" type="number" step="0.1" value={point.z} disabled={busy} onChange={(event) => { const z = Number(event.target.value); if (Number.isFinite(z)) setPoint({ ...point, z }) }} /></label>
          {!samePoint(point, start.point) && <button type="button" className="button small ghost" disabled={busy} onClick={() => setPoint(start.point)}>{t('Как прислал игрок')}</button>}
        </div>
      </div>}
      {kind === 'map-point' && <label className="rt-fix-field">{t('Категория на карте')}
        <select className="input" value={icon ?? ''} disabled={busy} onChange={(event) => { if (isQuestPointIcon(event.target.value)) setIcon(event.target.value) }}>
          {icons.map((entry) => <option key={entry} value={entry}>{t(pointSuggestionLabel(entry))}</option>)}
        </select>
      </label>}
      {(kind === 'raid-item' || (kind === 'map-point' && start.itemId)) && <div className="rt-fix-field">
        <span>{t('Предмет')}</span>
        <div className="rt-fix-item">
          {item?.picture ? <img src={item.picture} alt="" /> : <Package size={18} aria-hidden="true" />}
          <strong>{item ? t(item.name) : itemId}</strong>
          {itemId !== start.itemId && <button type="button" className="button small ghost" disabled={busy} onClick={() => setItemId(start.itemId)}>{t('Как прислал игрок')}</button>}
        </div>
        {tools?.searchItems && <>
          <label className="quest-point-search">
            <Search size={13} />
            <input className="input" value={query} disabled={busy} onChange={(event) => setQuery(event.target.value)} placeholder={t('Заменить предмет: название…')} aria-label={t('Заменить предмет')} />
          </label>
          {found.length > 0 && <ul className="suggest-point-results rt-fix-results">
            {found.map((entry) => <li key={entry.id}>
              <button type="button" disabled={busy} onClick={() => { setItemId(entry.id); setQuery('') }}>
                {entry.picture ? <img src={entry.picture} alt="" loading="lazy" /> : <Package size={16} aria-hidden="true" />}
                <span><strong>{t(entry.name)}</strong></span>
              </button>
            </li>)}
          </ul>}
        </>}
      </div>}
      {kind === 'raid-item' && <label className="rt-fix-field rt-fix-count">{t('Количество')}
        <input className="input" inputMode="numeric" value={count} disabled={busy} onChange={(event) => setCount(event.target.value.replace(/\D/g, '').slice(0, 2))} />
      </label>}
      {kind === 'quest-text' && <label className="rt-fix-field">{t('Как должно быть')}
        <textarea className="input" rows={5} value={text} maxLength={REPORT_FIX_TEXT_MAX} disabled={busy} onChange={(event) => setText(event.target.value)} />
      </label>}
      <div className="rt-reward-buttons">
        <button type="button" className="button primary" disabled={!ready} onClick={() => onApply(adjust)}>{pointKind ? <MapPin size={14} aria-hidden="true" /> : <Check size={14} aria-hidden="true" />}{t('Добавить')}</button>
        <button type="button" className="button ghost" disabled={busy} onClick={onClose}>{t('Назад')}</button>
      </div>
    </section>
  </div>, document.body)
}
