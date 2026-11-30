import { Polygon, Tooltip } from 'react-leaflet'
import { uiText } from '../i18n/renderText'
import type { SignalZone } from '../maps/signalZones'

/**
 * Where a flare counts (report 267; src/maps/signalZones.ts): the zone of each current quest's flare objective on this map,
 * dashed in brass, brighter for the quest in focus; its tooltip says to fire from inside.
 */
export function MapSignalZones({ zones, focusedQuestId }: { zones: readonly SignalZone[]; focusedQuestId?: string | null }) {
  return <>
    {zones.map((zone) => {
      const focused = Boolean(focusedQuestId && zone.questId === focusedQuestId)
      return <Polygon key={zone.key} positions={zone.positions}
        pathOptions={{ color: '#e0b64f', weight: focused ? 3 : 2, opacity: focused ? 1 : 0.85, dashArray: focused ? undefined : '4 6', fillColor: '#e0b64f', fillOpacity: focused ? 0.22 : 0.1, className: 'map-signal-zone', bubblingMouseEvents: false }}>
        <Tooltip sticky direction="top">
          <strong>{uiText('Зона сигнала')}</strong> · {uiText(zone.questName)}<br />
          {uiText('Ракета засчитывается, только если стрелять, стоя внутри этой зоны.')}
        </Tooltip>
      </Polygon>
    })}
  </>
}
