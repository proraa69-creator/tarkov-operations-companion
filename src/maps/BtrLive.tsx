import { useMemo, useState } from 'react'
import { divIcon } from 'leaflet'
import { Marker, Polyline, Tooltip } from 'react-leaflet'
import { renderToStaticMarkup } from 'react-dom/server'
import { BtrGlyph } from '../components/BtrGlyph'
import { useLocale } from '../i18n/LocaleProvider'
import { uiText } from '../i18n/renderText'
import type { PlayerPosition } from '../overlay/screenshotPosition'
import { addBtrMark, type BtrLive } from './btrState'
import { btrMapData, btrRoad, markFromPosition } from './btrTracker'
import { btrLineText } from './btrText'
import './btrLive.css'

/**
 * «БТР» in the raid's clock (report 298, owner 05.12.2026: «время на картах когда он приезжает… сверху, где время рейда»): when it
 * comes out, where it stands or drives; «Рядом со мной» marks it by the player's last screenshot (its place and where it looks).
 */
export function BtrClockLine({ live, player }: { live: BtrLive; player?: PlayerPosition | null }) {
  const { locale } = useLocale()
  const [note, setNote] = useState('')
  const text = btrLineText(live.state, live.mapId, live.now, locale)
  if (!text || live.raid === undefined) return null
  const markNear = () => {
    if (!player) { setNote(uiText('Сделайте скриншот рядом с БТР')); return }
    const mark = markFromPosition(live.mapId, player.x, player.z, player.at || Date.now(), player.yaw)
    if (!mark) { setNote(uiText('Рядом нет дороги БТР')); return }
    addBtrMark(live.raid!, mark)
    setNote('')
  }
  const guess = (live.state.kind === 'stop' || live.state.kind === 'road') && !live.state.sure
  return (
    <div className={`map-raid-clock-line is-btr${guess ? ' is-guess' : ''}`} title={uiText('По времени отъездов БТР из логов игры и вашим отметкам')}>
      <BtrGlyph size={14} />
      <span>{note || text}</span>
      <button type="button" className="btr-mark-near" onClick={markNear} title={uiText('Сделайте скриншот, когда БТР рядом и смотрите туда, куда он едет')}>{uiText('БТР рядом')}</button>
    </div>
  )
}

/** «БТР здесь» on a BTR stop's card: it stands at this stop now. */
export function BtrStopMarkButton({ live, position }: { live: BtrLive; position: [number, number] }) {
  const map = btrMapData(live.mapId)
  if (!map || live.raid === undefined) return null
  const [z, x] = position
  const nearest = Object.entries(map.stops).map(([id, stop]) => ({ id, distance: Math.hypot(stop.x - x, stop.z - z) })).sort((a, b) => a.distance - b.distance)[0]
  if (!nearest || nearest.distance > 60) return null
  return <button type="button" className="button btr-stop-mark" onClick={() => addBtrMark(live.raid!, { at: Date.now(), stop: nearest.id })}><BtrGlyph size={15} />{uiText('БТР здесь')}</button>
}

/** The BTR on the map: where it stands or drives now, its road to the next stop; a guess drawn paler. */
export function BtrMapMarker({ live, mapId }: { live: BtrLive; mapId: string }) {
  const { locale } = useLocale()
  const state = live.state
  const icon = useMemo(() => divIcon({
    className: `btr-live-marker${state.kind === 'stop' || state.kind === 'road' ? (state.sure ? '' : ' is-guess') : ''}`,
    html: renderToStaticMarkup(<span className="btr-live-dot"><BtrGlyph size={18} strokeWidth={2.2} /></span>),
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  }), [state])
  if (live.mapId !== mapId || (state.kind !== 'stop' && state.kind !== 'road')) return null
  const map = btrMapData(mapId)
  const road = state.kind === 'road' && map ? btrRoad(map, state.from, state.to) : undefined
  return (
    <>
      {road && <Polyline positions={road.points.map(([x, z]) => [z, x] as [number, number])} pathOptions={{ color: '#d6c27a', weight: 4, opacity: state.sure ? 0.75 : 0.4, dashArray: '6 8' }} interactive={false} />}
      <Marker position={[state.z, state.x]} icon={icon} zIndexOffset={1100}>
        <Tooltip direction="top" offset={[0, -14]}>{btrLineText(state, mapId, live.now, locale)}</Tooltip>
      </Marker>
    </>
  )
}
