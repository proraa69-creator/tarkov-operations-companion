import type { CSSProperties } from 'react'
import { Polygon, Tooltip } from 'react-leaflet'
import { uiText } from '../i18n/renderText'
import type { SignalZone } from '../maps/signalZones'

/**
 * Where a flare counts (report 267; src/maps/signalZones.ts): the zone of each current quest's flare objective on this map,
 * dashed in brass, brighter for the quest in focus; its tooltip says to fire from inside. Owner, 02.12.2026: no white frame around
 * the zone once it is pressed, the tooltip in the app's own card (as a point's), and a press opens the zone's quest (`onOpen`).
 */
export function MapSignalZones({ zones, focusedQuestId, onOpen }: { zones: readonly SignalZone[]; focusedQuestId?: string | null; onOpen?: (questId: string) => void }) {
  return <>
    {zones.map((zone) => {
      const focused = Boolean(focusedQuestId && zone.questId === focusedQuestId)
      return <Polygon key={zone.key} positions={zone.positions}
        pathOptions={{ color: '#e0b64f', weight: focused ? 3 : 2, opacity: focused ? 1 : 0.85, dashArray: focused ? undefined : '4 6', fillColor: '#e0b64f', fillOpacity: focused ? 0.22 : 0.1, className: 'map-signal-zone', bubblingMouseEvents: false }}
        eventHandlers={onOpen ? { click: () => onOpen(zone.questId) } : undefined}>
        <Tooltip sticky direction="top" opacity={1} className="map-marker-tooltip">
          <div className="mmt" style={{ '--marker-color': '#e0b64f' } as CSSProperties}>
            <div className="mmt-head"><span className="mmt-type"><span className="mmt-dot" />{uiText('Зона сигнала')}</span></div>
            <strong className="mmt-title">{uiText(zone.questName)}</strong>
            <p className="mmt-signal-text">{uiText('Ракета засчитывается, только если стрелять, стоя внутри этой зоны.')}</p>
          </div>
        </Tooltip>
      </Polygon>
    })}
  </>
}
