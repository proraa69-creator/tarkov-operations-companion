/* eslint-disable react-refresh/only-export-components */
import { useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, ImagePlus, Package, Search, X } from 'lucide-react'
import { uiText } from '../i18n/renderText'
import { markerImages } from '../assets/markerImages'
import { itemPointIcon } from '../data/itemPointIcon'
import { pointSuggestionLabel } from '../shared/pointSuggestion'
import type { ReportMode } from '../shared/reportCategories'
import type { GameMap, Item, MapMarker } from '../domain/types'
import { searchCatalogItems } from './QuestRequirementsEditor'
import { pointDraftState, PointPreview } from './SuggestPointSection'

/** What the player chose in «Информация о предмете в рейде». */
export interface ItemReportDraft {
  itemId?: string
  mapId: string
}

type Data = { maps: GameMap[]; markers: MapMarker[]; items: Item[] }

/**
 * Where the item report stands: the item, its map category, the place read from a game screenshot and, when there is one,
 * the point that goes with the report (`suggest` of POST /v1/bug-reports, as «Добавить точку» sends it). Without a
 * screenshot with coordinates the report is a text about the item.
 */
export function itemReportState(draft: ItemReportDraft, shots: ReadonlyArray<{ name: string }>, data: Data, mode: ReportMode) {
  const item = draft.itemId ? data.items.find((entry) => entry.id === draft.itemId) : undefined
  const icon = item ? itemPointIcon(item) : undefined
  const point = item && icon ? pointDraftState({ icon, name: item.name, itemId: item.id, mapId: draft.mapId }, shots, data, mode) : undefined
  return { item, icon, point, payload: point?.payload }
}

/**
 * «Информация о предмете в рейде» (owner, 01.12.2026: «тот же поиск предмета с картинкой… скриншот из игры с координатами в
 * имени файла, из которого берётся точка»): find the item, pick the map, attach the game screenshot taken where it lies. The
 * category of the point is the item's own (src/data/itemPointIcon.ts). The owner's «Добавить» puts it on the map.
 */
export function ItemReportSection({ value, onChange, shots, data, mode, disabled, onPickFiles }: {
  value: ItemReportDraft; onChange: (draft: ItemReportDraft) => void; shots: ReadonlyArray<{ name: string }>; data: Data; mode: ReportMode
  disabled?: boolean; onPickFiles?: () => void
}) {
  const [query, setQuery] = useState('')
  const found = useMemo(() => searchCatalogItems(data.items, query, 'all', 8), [data.items, query])
  const state = useMemo(() => itemReportState(value, shots, data, mode), [value, shots, data, mode])
  const { item, icon, point } = state
  return (
    <div className="suggest-point item-report">
      {item && icon ? (
        <div className="suggest-point-picked">
          {item.iconUrl ? <img src={item.iconUrl} alt="" /> : <span className="quest-req-icon"><Package size={16} /></span>}
          <span><strong>{uiText(item.name)}</strong><small className="dim">{uiText('На карте')}: {uiText(pointSuggestionLabel(icon))}</small></span>
          <img className={`item-report-layer layer-${icon.replace('.', '-')}`} src={markerImages[icon]} alt="" />
          <button type="button" className="icon-button" disabled={disabled} onClick={() => onChange({ mapId: value.mapId })} aria-label={uiText('Выбрать другой предмет')} title={uiText('Выбрать другой предмет')}><X size={14} /></button>
        </div>
      ) : <>
        <label className="quest-point-search">
          <Search size={13} />
          <input className="input" value={query} disabled={disabled} onChange={(event) => setQuery(event.target.value)} placeholder={uiText('Найдите предмет по названию…')} aria-label={uiText('Найти предмет')} />
        </label>
        {query.trim().length >= 2 && !found.length && <small className="dim">{uiText('Предмет не найден')}</small>}
        {found.length > 0 && <ul className="suggest-point-results" aria-label={uiText('Найдено')}>
          {found.map((entry) => (
            <li key={entry.id}>
              <button type="button" disabled={disabled} onClick={() => { setQuery(''); onChange({ ...value, itemId: entry.id }) }}>
                {entry.iconUrl ? <img src={entry.iconUrl} alt="" loading="lazy" /> : <span className="quest-req-icon"><Package size={16} /></span>}
                <span><strong>{uiText(entry.name)}</strong><small>{uiText(entry.category)}</small></span>
              </button>
            </li>
          ))}
        </ul>}
      </>}
      {item && <>
        <label className="field-label suggest-point-map-pick">{uiText('Карта')}
          <select className="input" value={value.mapId} disabled={disabled} onChange={(event) => onChange({ ...value, mapId: event.target.value })}>
            {data.maps.map((map) => <option key={map.id} value={map.id}>{uiText(map.name)}</option>)}
          </select>
        </label>
        {point?.at ? (
          <div className={`suggest-point-place${point.outside || point.duplicate ? ' is-problem' : ''}`} role="status">
            {point.outside || point.duplicate ? <AlertTriangle size={15} /> : <CheckCircle2 size={15} />}
            <span>{uiText(point.outside ? 'Координаты скриншота не с этой карты. Выберите другую карту.' : point.duplicate ? 'Такая точка уже есть на карте.' : 'Место взято со скриншота')}{point.outside || point.duplicate ? '' : `: x ${Math.round(point.at.x)}, z ${Math.round(point.at.z)}${point.floor ? ` · ${uiText(point.floor)}` : ''}`}</span>
          </div>
        ) : (
          <div className="suggest-point-place is-waiting">
            <ImagePlus size={15} />
            <span>{uiText(shots.length ? 'В имени файла нет координат. Нужен скриншот из игры, файл не переименовывать.' : 'Приложите скриншот из игры, сделанный там, где лежит предмет: по его координатам встанет точка.')}</span>
            {onPickFiles && <button type="button" className="button small ghost" disabled={disabled} onClick={onPickFiles}>{uiText('Выбрать скриншот')}</button>}
          </div>
        )}
        {point?.at && point.map && !point.outside && <PointPreview map={point.map} floor={point.floor} at={point.at} />}
      </>}
    </div>
  )
}
