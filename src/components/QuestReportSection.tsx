/* eslint-disable react-refresh/only-export-components */
import { useMemo, useState } from 'react'
import { divIcon, type LeafletMouseEvent } from 'leaflet'
import { CircleMarker, MapContainer, Marker, Tooltip, useMapEvents } from 'react-leaflet'
import { Camera, MapPin, Package, Search, X } from 'lucide-react'
import { renderLanguage, uiText } from '../i18n/renderText'
import { useOptionalTarkovData } from '../data/DataProvider'
import { canLoadGameData, useDataAccess } from '../account/dataAccess'
import { mainFloor, markerFloor } from '../data/mapProjection'
import { planMapLayers } from '../data/mapView'
import { isKeyItem } from '../data/keyDoors'
import { withinBounds } from '../overlay/positionMap'
import { parseScreenshotPosition } from '../overlay/screenshotPosition'
import { QUEST_ISSUE_LABELS, QUEST_ISSUES_OFFERED, type QuestIssue, type ReportMode } from '../shared/reportCategories'
import { REPORT_FIX_TEXT_MAX, REPORT_ITEM_COUNT_MAX, type ReportItemKind } from '../shared/reportFix'
import type { GameMap, Item, MapMarker, Quest } from '../domain/types'
import { createMapCrs, toLeafletBounds } from './mapCrs'
import { MapFloorLayers } from './MapFloorLayers'
import { questGoals, searchQuests } from './QuestPointEditor'
import { searchCatalogItems } from './QuestRequirementsEditor'
import { hidesPayments } from '../platform'

/** What the player proposes for a quest (the «Квест» category of «Сообщить об ошибке»). */
export interface QuestReportDraft {
  questId: string
  issue: QuestIssue
  mapId?: string
  /** The point on the map the player says is wrong. */
  markerId?: string
  /** `o:<objective id>` / `s:<stage index>` / '' — which objective or stage it is about. */
  goal: string
  /** Where it really is (game metres) and on which floor. */
  point?: { x: number; z: number; floor?: string }
  /** The floor the report's map opens on, when not the main one (the floor the player was looking at). */
  floor?: string
  pointNote: string
  questNote: string
  /** «Изменились требования рейда»: the item missing from the raid's requirements, as a key or to bring, and how many. */
  itemId?: string
  itemKind?: ReportItemKind
  itemCount?: number
  /** «Неверное описание»: how the objective (or the quest) should read. */
  text?: string
}

/** Issues that are about a place on the map: the map picker is shown for them. */
export const POINT_ISSUES: readonly QuestIssue[] = ['extra-point', 'wrong-point', 'missing-point']
/** The two kinds of point the report from the map offers (owner, 04.11.2026: «И все, два пункта будет»). */
export const MAP_REPORT_ISSUES: readonly QuestIssue[] = ['wrong-point', 'missing-point']
const QUEST_SOURCES_EXCLUDED = new Set(['quest-fallback', 'quest-any-map', 'quest-info'])
const isQuestPoint = (marker: MapMarker) => (marker.type === 'quest' || marker.layerId === 'quest.zone' || marker.layerId === 'quest.item') && !QUEST_SOURCES_EXCLUDED.has(marker.source ?? '')
const round = (value: number) => Math.round(value * 10) / 10

/** The `quest` field of POST /v1/bug-reports (server/src/routes/bugReports.ts). */
export function questReportPayload(draft: QuestReportDraft, mode: ReportMode) {
  const pointIssue = POINT_ISSUES.includes(draft.issue)
  const goal = draft.goal.startsWith('o:') ? { objectiveId: draft.goal.slice(2) } : draft.goal.startsWith('s:') ? { stageIndex: Number(draft.goal.slice(2)) } : {}
  return {
    questId: draft.questId,
    issue: draft.issue,
    mode,
    ...(pointIssue && draft.mapId ? { mapId: draft.mapId } : {}),
    ...(pointIssue && draft.markerId ? { markerId: draft.markerId } : {}),
    ...goal,
    ...(pointIssue && draft.point && draft.mapId ? { point: { x: round(draft.point.x), z: round(draft.point.z), ...(draft.point.floor ? { floor: draft.point.floor } : {}) } } : {}),
    ...(pointIssue && draft.pointNote.trim() ? { pointNote: draft.pointNote.trim().slice(0, 300) } : {}),
    ...(draft.questNote.trim() ? { questNote: draft.questNote.trim().slice(0, 1000) } : {}),
    ...(draft.issue === 'raid-items' && draft.itemId ? { itemId: draft.itemId, itemKind: draft.itemKind ?? 'bring', itemCount: draft.itemCount ?? 1 } : {}),
    ...(draft.issue === 'wrong-text' && draft.text?.trim() ? { text: draft.text.trim().slice(0, REPORT_FIX_TEXT_MAX), textLang: renderLanguage() } : {}),
  }
}

/** Whether the draft says enough to be sent without a description: a place, a wrong point or a note. */
export function questReportHasContent(draft: QuestReportDraft | null) {
  if (!draft) return false
  return Boolean(draft.questNote.trim() || (POINT_ISSUES.includes(draft.issue) && (draft.point || draft.markerId || draft.pointNote.trim()))
    || (draft.issue === 'raid-items' && draft.itemId) || (draft.issue === 'wrong-text' && draft.text?.trim()))
}

/** The place the game wrote into the name of an attached screenshot, on this map (and its floor), or undefined. */
export function screenshotPlace(shots: ReadonlyArray<{ name: string }>, map: GameMap | undefined) {
  if (!map) return undefined
  for (const shot of shots) {
    const at = parseScreenshotPosition(shot.name, 0)
    if (!at || (map.bounds && !withinBounds(at, map.bounds))) continue
    const level = markerFloor(map, undefined, [at.z, at.x], at.y)
    return { x: Math.round(at.x * 10) / 10, z: Math.round(at.z * 10) / 10, ...(level && level !== mainFloor(map) ? { floor: level } : {}) }
  }
  return undefined
}

/**
 * The report «Нашли неточность?» opens with, from the quest window on the map (owner, 04.11.2026): that quest on the map
 * being viewed, about the objective of the point that was open, with a point to place.
 */
export function questReportFromMap(questId: string, mapId: string, options: { floor?: string; objectiveId?: string; stageIndex?: number } = {}): QuestReportDraft {
  const goal = options.objectiveId ? `o:${options.objectiveId}` : options.stageIndex != null ? `s:${options.stageIndex}` : ''
  return { questId, issue: 'missing-point', mapId, goal, pointNote: '', questNote: '', ...(options.floor ? { floor: options.floor } : {}) }
}

/**
 * The «Квест» category (owner, 13.10.2026: «если это не правильный или не актуальный квест, то человек может предложить
 * свою точку на карте этого квеста который он выберет в поиске. и может написать заметку к квесту или точке»): find the
 * quest, say what is wrong, on the map click the wrong point and the place where it really is, add notes. Nothing is
 * changed by it — the owner sees it in «Заявки» together with the players who agree.
 *
 * `compact` (owner, 04.11.2026, «Нашли неточность?» on the map's quest window): what the point means, the map, and one
 * description, kept as the note to the quest, which is what «Заявки» shows of it.
 */
export function QuestReportSection({ value, onChange, disabled, compact, issue, shots = [] }: {
  value: QuestReportDraft | null; onChange: (draft: QuestReportDraft | null) => void; disabled?: boolean; compact?: boolean
  /** The problem chosen among the topics of «Квесты и карта» (owner, 01.12.2026): the form is that problem's alone. */
  issue?: QuestIssue
  /** The pictures attached to the report: a game screenshot's name gives the place of the point. */
  shots?: ReadonlyArray<{ name: string }>
}) {
  const data = useOptionalTarkovData()?.data
  const access = canLoadGameData(useDataAccess())
  const available = Boolean(data) && access
  const [query, setQuery] = useState('')
  const counts = useMemo(() => {
    const result = new Map<string, Map<string, number>>()
    for (const marker of data?.markers ?? []) {
      if (!marker.questId || !isQuestPoint(marker)) continue
      const perMap = result.get(marker.questId) ?? new Map<string, number>()
      perMap.set(marker.mapId, (perMap.get(marker.mapId) ?? 0) + 1)
      result.set(marker.questId, perMap)
    }
    return result
  }, [data?.markers])
  const results = useMemo(() => (available && data && !value ? searchQuests(data.quests, query, '', counts, 8) : []), [available, data, value, query, counts])
  const quest = value ? data?.quests.find((entry) => entry.id === value.questId) : undefined

  if (!available || !data) return <p className="muted quest-report-locked">{uiText(hidesPayments() ? 'Поиск квестов сейчас недоступен. Опишите квест и что не так словами ниже.' : 'Поиск квестов доступен с подпиской. Опишите квест и что не так словами ниже.')}</p>
  if (!value || !quest) {
    return (
      <div className="quest-report">
        <label className="quest-point-search">
          <Search size={13} />
          <input className="input" value={query} disabled={disabled} onChange={(event) => setQuery(event.target.value)} placeholder={uiText('Найдите квест по названию…')} aria-label={uiText('Найти квест')} />
        </label>
        {query.trim().length >= 2 && !results.length && <small className="dim">{uiText('Квест не найден')}</small>}
        {!results.length && query.trim().length < 2 && <small className="dim">{uiText(issue === 'raid-items' ? 'Выберите квест — затем найдите предмет, которого не хватает.' : issue === 'wrong-text' ? 'Выберите квест — затем цель и как она должна звучать.' : 'Выберите квест — затем можно выбрать карту и отметить точку.')}</small>}
        <ul className="quest-point-results">
          {results.map((entry) => (
            <li key={entry.id}>
              <button type="button" disabled={disabled} onClick={() => { setQuery(''); onChange(startDraft(entry, counts, issue)) }}>
                <strong>{uiText(entry.name)}</strong>
                <small className="dim">{uiText(entry.trader)}</small>
              </button>
            </li>
          ))}
        </ul>
      </div>
    )
  }
  return <QuestReportForm quest={quest} value={value} onChange={onChange} counts={counts} maps={data.maps} markers={data.markers} items={data.items} disabled={disabled} compact={compact} fixed={Boolean(issue)} shots={shots} />
}

function startDraft(quest: Quest, counts: Map<string, Map<string, number>>, issue: QuestIssue = 'wrong-point'): QuestReportDraft {
  const plotted = [...(counts.get(quest.id) ?? new Map<string, number>())].sort((a, b) => b[1] - a[1])[0]?.[0]
  return { questId: quest.id, issue, mapId: plotted ?? quest.mapId ?? quest.mapIds?.[0], goal: '', pointNote: '', questNote: '' }
}

function QuestReportForm({ quest, value, onChange, counts, maps, markers, items, disabled, compact, fixed, shots }: {
  quest: Quest; value: QuestReportDraft; onChange: (draft: QuestReportDraft | null) => void
  counts: Map<string, Map<string, number>>; maps: GameMap[]; markers: MapMarker[]; items: Item[]; disabled?: boolean; compact?: boolean
  /** The problem was chosen as the report's topic: no choice of it here, and the dialog's own description stands for the note. */
  fixed?: boolean
  shots: ReadonlyArray<{ name: string }>
}) {
  const set = (patch: Partial<QuestReportDraft>) => onChange({ ...value, ...patch })
  const pointIssue = POINT_ISSUES.includes(value.issue)
  const goals = useMemo(() => questGoals(quest, markers), [quest, markers])
  // The map's points name an objective by the game's id, the list by the catalog's: either finds its line.
  const goalValue = goals.find((entry) => entry.key === value.goal || entry.gameKey === value.goal)?.key ?? ''
  // Every map can be chosen (owner, 15.10.2026: «нужно добавить выбор карты и возможность поставить точку»): the quest's
  // own maps first, then the others — a point may belong on a map the catalog does not list for the quest.
  const questMaps = useMemo(() => {
    const ids = new Set([...(counts.get(quest.id)?.keys() ?? []), ...(quest.mapIds ?? []), ...(quest.mapId ? [quest.mapId] : [])])
    return maps.filter((map) => ids.has(map.id))
  }, [counts, quest, maps])
  const otherMaps = useMemo(() => maps.filter((map) => !questMaps.includes(map)), [maps, questMaps])
  const map = maps.find((entry) => entry.id === value.mapId) ?? questMaps[0] ?? maps[0]
  // The floor shown on the report map; a placed point takes it.
  const [floor, setFloor] = useState(value.point?.floor ?? value.floor ?? '')
  const points = useMemo(() => (map ? markers.filter((marker) => marker.questId === quest.id && marker.mapId === map.id && isQuestPoint(marker)) : []), [markers, quest.id, map])
  const wrong = points.find((marker) => marker.id === value.markerId)
  const placeFromShot = useMemo(() => (pointIssue ? screenshotPlace(shots, map) : undefined), [pointIssue, shots, map])
  // «Неверное описание»: what the chosen objective (stage, or the quest) reads now.
  const currentText = value.issue !== 'wrong-text' ? ''
    : goalValue.startsWith('s:') ? quest.stages?.[Number(goalValue.slice(2))]?.description ?? ''
      : goalValue.startsWith('o:') ? quest.objectiveDetails?.find((objective) => `o:${objective.id}` === goalValue)?.description ?? goals.find((entry) => entry.key === goalValue)?.label ?? ''
        : quest.description
  return (
    <div className="quest-report">
      <div className="quest-point-head">
        <span><small className="dim">{uiText('Квест')}:</small> <strong>{uiText(quest.name)}</strong> <small className="dim">{uiText(quest.trader)}</small></span>
        <button type="button" className="icon-button" disabled={disabled} onClick={() => onChange(null)} aria-label={uiText('Другой квест')} title={uiText('Другой квест')}><X size={14} /></button>
      </div>
      {!fixed && <div className="quest-report-issues" role="radiogroup" aria-label={uiText(compact ? 'Что с точкой' : 'Что не так')}>
        {(compact ? MAP_REPORT_ISSUES : QUEST_ISSUES_OFFERED).map((issue) => (
          // Only «Точка изменилась» is about a point already on the map.
          <button key={issue} type="button" role="radio" aria-checked={value.issue === issue} className={`bug-report-chip${value.issue === issue ? ' active' : ''}`} disabled={disabled} onClick={() => set({ issue, ...(issue === 'wrong-point' ? {} : { markerId: undefined }) })}>
            {uiText(QUEST_ISSUE_LABELS[issue])}
          </button>
        ))}
      </div>}
      {value.issue === 'raid-items' && <RaidItemPicker value={value} onChange={onChange} items={items} quest={quest} disabled={disabled} />}
      {goals.length > 0 && value.issue !== 'raid-items' && (
        <select className="input" value={goalValue} disabled={disabled} onChange={(event) => set({ goal: event.target.value })} aria-label={uiText('Цель / этап')}>
          <option value="">{uiText(value.issue === 'wrong-text' ? 'Описание квеста' : 'Все цели и этапы')}</option>
          {goals.map((entry) => <option key={entry.key} value={entry.key}>{uiText(entry.label)}</option>)}
        </select>
      )}
      {pointIssue && map && (
        <>
          <div className="quest-report-map-head">
            <select className="input" value={map.id} disabled={disabled} onChange={(event) => { setFloor(''); set({ mapId: event.target.value, markerId: undefined, point: undefined }) }} aria-label={uiText('Карта')}>
              {questMaps.length > 0 && <optgroup label={uiText('Карты квеста')}>
                {questMaps.map((entry) => <option key={entry.id} value={entry.id}>{uiText(entry.name)}</option>)}
              </optgroup>}
              {otherMaps.length > 0 && <optgroup label={uiText('Другие карты')}>
                {otherMaps.map((entry) => <option key={entry.id} value={entry.id}>{uiText(entry.name)}</option>)}
              </optgroup>}
            </select>
            {map.layers && map.layers.length > 1 && (
              <select className="input" value={floor} disabled={disabled} onChange={(event) => { const next = event.target.value; setFloor(next); if (value.point) set({ point: { x: value.point.x, z: value.point.z, ...(next ? { floor: next } : {}) } }) }} aria-label={uiText('Этаж')}>
                <option value="">{uiText(mainFloor(map))}</option>
                {map.layers.filter((layer) => layer.name !== mainFloor(map)).map((layer) => <option key={layer.name} value={layer.name}>{uiText(layer.name)}</option>)}
              </select>
            )}
          </div>
          {!value.point && placeFromShot && <button type="button" className="button small ghost quest-report-from-shot" disabled={disabled} onClick={() => set({ point: placeFromShot })}>
            <Camera size={13} />{uiText('Поставить по скриншоту')}: x {Math.round(placeFromShot.x)}, z {Math.round(placeFromShot.z)}
          </button>}
          <small className="dim">{uiText(value.issue === 'wrong-point'
            ? 'Нажмите на точку квеста, которая изменилась (жёлтые кружки), затем на место, где она теперь. Метку можно перетащить.'
            : 'Нажмите на карте место, где должна быть точка. Метку можно перетащить.')}</small>
          <QuestPointPicker
            map={map}
            floor={floor}
            points={points}
            wrongId={value.markerId}
            proposal={value.point}
            onPickWrong={(marker) => { if (value.issue === 'wrong-point') set({ markerId: marker.id === value.markerId ? undefined : marker.id, ...(marker.objectiveId ? { goal: `o:${marker.objectiveId}` } : marker.stageIndex != null ? { goal: `s:${marker.stageIndex}` } : {}) }) }}
            onPlace={(x, z) => set({ point: { x, z, ...(floor ? { floor } : {}) } })}
          />
          <div className="quest-report-picked">
            <span><MapPin size={12} />{wrong ? uiText('Изменившаяся точка выбрана') : uiText(value.issue === 'wrong-point' ? 'Изменившаяся точка не выбрана' : 'Точек квеста на этой карте: ') + (value.issue === 'wrong-point' ? '' : String(points.length))}</span>
            <span>{value.point ? `${uiText('Ваше место')}: x ${Math.round(value.point.x)}, z ${Math.round(value.point.z)}` : uiText('Место ещё не отмечено')}</span>
            {value.point && <button type="button" className="button small ghost" disabled={disabled} onClick={() => set({ point: undefined })}>{uiText('Убрать метку')}</button>}
          </div>
          {!compact && <input className="input" value={value.pointNote} maxLength={300} disabled={disabled} onChange={(event) => set({ pointNote: event.target.value })} placeholder={uiText('Заметка к точке: например, «в подвале за красной дверью»')} aria-label={uiText('Заметка к точке')} />}
        </>
      )}
      {value.issue === 'wrong-text' && <>
        {currentText && <blockquote className="quest-report-current"><small className="dim">{uiText('Сейчас')}:</small> {uiText(currentText)}</blockquote>}
        <textarea className="input" rows={3} value={value.text ?? ''} maxLength={REPORT_FIX_TEXT_MAX} disabled={disabled} onChange={(event) => set({ text: event.target.value })}
          placeholder={uiText('Как должно быть: текст из игры')} aria-label={uiText('Как должно быть')} />
      </>}
      {!fixed && <textarea className="input" rows={3} value={value.questNote} maxLength={1000} disabled={disabled} onChange={(event) => set({ questNote: event.target.value })}
        placeholder={uiText(compact ? 'Например: не хватает точки у двери на втором этаже' : 'Заметка к квесту: что изменилось или что написано неверно')} aria-label={uiText(compact ? 'Описание' : 'Заметка к квесту')} />}
    </div>
  )
}

/**
 * «Изменились требования рейда» (owner, 01.12.2026: «есть строка поиска предмета… выходят предметы с картинкой и названием,
 * и он выбирает и добавляет недостающий предмет»): the catalog search with pictures, the picked item and how many.
 */
function RaidItemPicker({ value, onChange, items, quest, disabled }: { value: QuestReportDraft; onChange: (draft: QuestReportDraft) => void; items: Item[]; quest: Quest; disabled?: boolean }) {
  const [query, setQuery] = useState('')
  const found = useMemo(() => searchCatalogItems(items, query, 'all', 8), [items, query])
  const picked = value.itemId ? items.find((item) => item.id === value.itemId) : undefined
  const needed = useMemo(() => new Set((quest.raidRequirements ?? []).map((entry) => entry.itemId)), [quest])
  if (picked) {
    return (
      <div className="suggest-point-picked quest-report-item">
        {picked.iconUrl ? <img src={picked.iconUrl} alt="" /> : <span className="quest-req-icon"><Package size={16} /></span>}
        <span><strong>{uiText(picked.name)}</strong><small className="dim">{uiText(isKeyItem(picked) ? 'Нужен ключ' : 'Взять в рейд')}</small></span>
        <label className="quest-report-count">{uiText('Сколько')}
          <input className="input" inputMode="numeric" value={value.itemCount ?? 1} disabled={disabled} aria-label={uiText('Сколько')}
            onChange={(event) => { const count = Number(event.target.value.replace(/\D/g, '').slice(0, 2)); onChange({ ...value, itemCount: Math.min(REPORT_ITEM_COUNT_MAX, Math.max(1, count || 1)) }) }} />
        </label>
        <button type="button" className="icon-button" disabled={disabled} onClick={() => onChange({ ...value, itemId: undefined, itemKind: undefined, itemCount: undefined })} aria-label={uiText('Выбрать другой предмет')} title={uiText('Выбрать другой предмет')}><X size={14} /></button>
      </div>
    )
  }
  return (
    <div className="quest-report-items">
      <label className="quest-point-search">
        <Search size={13} />
        <input className="input" value={query} disabled={disabled} onChange={(event) => setQuery(event.target.value)} placeholder={uiText('Найдите предмет по названию…')} aria-label={uiText('Найти предмет')} />
      </label>
      {query.trim().length >= 2 && !found.length && <small className="dim">{uiText('Предмет не найден')}</small>}
      {found.length > 0 && <ul className="suggest-point-results" aria-label={uiText('Найдено')}>
        {found.map((item) => (
          <li key={item.id}>
            <button type="button" disabled={disabled} onClick={() => { setQuery(''); onChange({ ...value, itemId: item.id, itemKind: isKeyItem(item) ? 'key' : 'bring', itemCount: 1 }) }}>
              {item.iconUrl ? <img src={item.iconUrl} alt="" loading="lazy" /> : <span className="quest-req-icon"><Package size={16} /></span>}
              <span><strong>{uiText(item.name)}</strong><small>{uiText(needed.has(item.id) ? 'Уже в требованиях' : item.category)}</small></span>
            </button>
          </li>
        ))}
      </ul>}
    </div>
  )
}

const proposalIcon = divIcon({ className: 'marker-icon', html: '<div class="quest-report-pin"><span></span></div>', iconSize: [24, 24], iconAnchor: [12, 12] })

/** The map of the report: the quest's points (a click marks the wrong one), a click elsewhere places the proposed spot. */
function QuestPointPicker({ map, floor, points, wrongId, proposal, onPickWrong, onPlace }: {
  map: GameMap; floor?: string; points: MapMarker[]; wrongId?: string; proposal?: { x: number; z: number }
  onPickWrong: (marker: MapMarker) => void; onPlace: (x: number, z: number) => void
}) {
  const crs = useMemo(() => createMapCrs(map), [map])
  const level = floor || mainFloor(map)
  const plan = useMemo(() => planMapLayers(map, 'satellite', level), [map, level])
  return (
    <div className="quest-report-map" aria-label={uiText('Карта квеста')}>
      <MapContainer key={map.id} crs={crs} bounds={toLeafletBounds(map)} zoomSnap={0.25} minZoom={Math.min(-5, map.minZoom ?? -1)} maxZoom={Math.max(7, map.maxZoom ?? 3)} attributionControl={false}>
        <MapFloorLayers map={map} plan={plan} floor={level} />
        <PlaceOnClick onPlace={onPlace} />
        {points.map((marker) => (
          <CircleMarker key={marker.id} center={marker.position} radius={marker.id === wrongId ? 10 : 7} bubblingMouseEvents={false}
            pathOptions={marker.id === wrongId ? { color: '#e05a47', weight: 3, fillOpacity: 0.5 } : { color: '#e8c35a', weight: 2, fillOpacity: 0.35 }}
            eventHandlers={{ click: () => onPickWrong(marker) }}>
            <Tooltip direction="top">{uiText(marker.id === wrongId ? 'Изменившаяся точка' : marker.description || marker.title || 'Точка квеста')}</Tooltip>
          </CircleMarker>
        ))}
        {proposal && (
          <Marker position={[proposal.z, proposal.x]} icon={proposalIcon} draggable
            eventHandlers={{ dragend: (event) => { const at = (event.target as { getLatLng: () => { lat: number; lng: number } }).getLatLng(); onPlace(at.lng, at.lat) } }} />
        )}
      </MapContainer>
    </div>
  )
}

function PlaceOnClick({ onPlace }: { onPlace: (x: number, z: number) => void }) {
  useMapEvents({ click: (event: LeafletMouseEvent) => onPlace(event.latlng.lng, event.latlng.lat) })
  return null
}
