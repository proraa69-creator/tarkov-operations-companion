/* eslint-disable react-refresh/only-export-components */
import { useMemo } from 'react'
import { divIcon, type LeafletMouseEvent } from 'leaflet'
import { CircleMarker, MapContainer, Marker, Tooltip, useMapEvents } from 'react-leaflet'
import { uiText } from '../i18n/renderText'
import { useOptionalTarkovData } from '../data/DataProvider'
import { mainFloor } from '../data/mapProjection'
import { planMapLayers } from '../data/mapView'
import type { Item, Quest } from '../domain/types'
import type { FixItem, FixPoint, ReportFixTools } from '../reports/ReportFixDialog'
import { createMapCrs, toLeafletBounds } from './mapCrs'
import { MapFloorLayers } from './MapFloorLayers'
import { searchCatalogItems } from './QuestRequirementsEditor'

const pinIcon = divIcon({ className: 'marker-icon', html: '<div class="quest-report-pin"><span></span></div>', iconSize: [24, 24], iconAnchor: [12, 12] })

/**
 * «Скорректировать» in the owner app (src/reports/ReportFixDialog.tsx): the report's map with the proposed point to drag
 * or to put elsewhere by a click, on the floor chosen; the quest's point the player marked as wrong shows in red.
 */
export function ReportFixMap({ mapId, point, markerId, onChange }: { mapId: string; point: FixPoint; markerId?: string; onChange: (point: FixPoint) => void }) {
  const data = useOptionalTarkovData()?.data
  const map = data?.maps.find((entry) => entry.id === mapId)
  const crs = useMemo(() => (map ? createMapCrs(map) : undefined), [map])
  const level = point.floor || (map ? mainFloor(map) : '')
  const plan = useMemo(() => (map ? planMapLayers(map, 'satellite', level) : undefined), [map, level])
  const wrong = markerId ? data?.markers.find((marker) => marker.id === markerId) : undefined
  if (!map || !crs || !plan) return <small className="dim">{uiText('Карта')}: {mapId}</small>
  const place = (x: number, z: number) => onChange({ x, z, ...(point.floor ? { floor: point.floor } : {}) })
  return (
    <div className="report-fix-map">
      {map.layers && map.layers.length > 1 && (
        <select className="input" value={point.floor ?? ''} onChange={(event) => onChange({ x: point.x, z: point.z, ...(event.target.value ? { floor: event.target.value } : {}) })} aria-label={uiText('Этаж')}>
          <option value="">{uiText(mainFloor(map))}</option>
          {map.layers.filter((layer) => layer.name !== mainFloor(map)).map((layer) => <option key={layer.name} value={layer.name}>{uiText(layer.name)}</option>)}
        </select>
      )}
      <div className="quest-report-map" aria-label={uiText('Точка на карте')}>
        <MapContainer key={`${map.id}:${level}`} crs={crs} bounds={toLeafletBounds(map)} zoomSnap={0.25} minZoom={Math.min(-5, map.minZoom ?? -1)} maxZoom={Math.max(7, map.maxZoom ?? 3)} attributionControl={false}>
          <MapFloorLayers map={map} plan={plan} floor={level} />
          <PlaceOnClick onPlace={place} />
          {wrong && <CircleMarker center={wrong.position} radius={9} bubblingMouseEvents={false} pathOptions={{ color: '#e05a47', weight: 3, fillOpacity: 0.4 }}>
            <Tooltip direction="top">{uiText('Точка сейчас')}</Tooltip>
          </CircleMarker>}
          <Marker position={[point.z, point.x]} icon={pinIcon} draggable
            eventHandlers={{ dragend: (event) => { const at = (event.target as { getLatLng: () => { lat: number; lng: number } }).getLatLng(); place(at.lng, at.lat) } }} />
        </MapContainer>
      </div>
    </div>
  )
}

function PlaceOnClick({ onPlace }: { onPlace: (x: number, z: number) => void }) {
  useMapEvents({ click: (event: LeafletMouseEvent) => onPlace(event.latlng.lng, event.latlng.lat) })
  return null
}

const fixItem = (item: Item): FixItem => ({ id: item.id, name: item.name, ...(item.iconUrl ? { picture: item.iconUrl } : {}) })

/** What the owner app gives «Скорректировать»: this map, and the catalog to find another item and to name the quests. */
export function reportFixTools(data: { items?: Item[]; quests?: Quest[] } | undefined): ReportFixTools {
  if (!data) return { MapPicker: ReportFixMap }
  const catalog = data.items ?? []
  const items = new Map(catalog.map((item) => [item.id, item]))
  const quests = new Map((data.quests ?? []).map((quest) => [quest.id, quest.name]))
  return {
    MapPicker: ReportFixMap,
    searchItems: (query) => searchCatalogItems(catalog, query, 'all', 8).map(fixItem),
    item: (id) => { const item = items.get(id); return item ? fixItem(item) : undefined },
    quest: (id) => quests.get(id),
  }
}
