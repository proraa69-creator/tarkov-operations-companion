import { ChevronRight, Zap } from 'lucide-react'
import type { MapMarker } from '../domain/types'
import { uiText } from '../i18n/renderText'

/**
 * Report 296 (a player: «при нажатии на выходе… нужный переключатель подсвечивался»; owner, 04.12.2026: «при нажатии на выход
 * будет подсвечиваться, где рубильник. Нажимаешь на него, он переносит и подписывает, что выход включается на таком-то этаже…
 * покажи, что этажи разные… и на остальных картах также все»). An exit's card names the levers that turn it on, with their floor
 * and «Где включить»; a lever's card names the exits it turns on, with theirs and «К выходу». The button selects that point and
 * switches the map to its floor.
 */
export function PowerLink({ marker, markers, floorOf, onShow }: {
  marker: MapMarker
  /** The map's points: the levers and the exits are found among them. */
  markers: readonly MapMarker[]
  /** A point's floor as the card's eyebrow names it. */
  floorOf: (marker: MapMarker) => string
  onShow: (marker: MapMarker) => void
}) {
  const levers = (marker.powerSwitchIds ?? []).flatMap((id) => markers.filter((entry) => entry.id === id).slice(0, 1))
  if (levers.length) {
    const here = floorOf(marker)
    const apart = levers.some((lever) => floorOf(lever) !== here)
    return (
      <div className="map-power-link">
        <p className="map-power-link-head"><Zap size={14} aria-hidden="true" />{uiText('Включается рубильником')}</p>
        {levers.map((lever) => (
          <div className="map-power-link-row" key={lever.id}>
            <span>{uiText(lever.title)} · <b>{floorOf(lever)}</b></span>
            <button type="button" className="button map-power-link-go" onClick={() => onShow(lever)}>{uiText('Где включить')}<ChevronRight size={14} /></button>
          </div>
        ))}
        {apart && <p className="map-power-link-floors">{uiText('Выход и рубильник на разных этажах')}</p>}
      </div>
    )
  }
  if (marker.layerId !== 'switch') return null
  // one row per exit: the Scavs' twin of a PMC exit and the same exit listed twice are one place
  const seen = new Set<string>()
  const exits = markers.filter((entry) => {
    if (entry.type !== 'extract' || !entry.powerSwitchIds?.includes(marker.id)) return false
    const key = entry.extractId ?? entry.id
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  if (!exits.length) return null
  const here = floorOf(marker)
  const apart = exits.some((exit) => floorOf(exit) !== here)
  return (
    <div className="map-power-link">
      <p className="map-power-link-head"><Zap size={14} aria-hidden="true" />{uiText(exits.length > 1 ? 'Включает выходы' : 'Включает выход')}</p>
      {/* each exit is its own button to it, in a few columns: Lab's lever turns on seven (the card must not cover the map) */}
      <div className="map-power-link-exits">
        {exits.map((exit) => (
          <button type="button" className="button map-power-link-exit" key={exit.id} onClick={() => onShow(exit)} title={uiText('К выходу')}>
            <span>{uiText(exit.title)}</span><small>{floorOf(exit)}</small><ChevronRight size={14} />
          </button>
        ))}
      </div>
      {apart && <p className="map-power-link-floors">{uiText('Выход и рубильник на разных этажах')}</p>}
    </div>
  )
}
