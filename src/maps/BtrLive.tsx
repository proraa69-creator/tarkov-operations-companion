import { useMemo, useState } from 'react'
import { divIcon, latLng } from 'leaflet'
import { Marker, Polyline, Tooltip, useMap } from 'react-leaflet'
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

/**
 * The BTR seen from above (owner, 05.12.2026: «переделай значок… круг вокруг значка не нужно»): eight wheels, the hull, the turret
 * and its gun, the nose along the road it drives.
 */
const BTR_TOP_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="48" viewBox="0 0 22 38">
  <g fill="#1c1d15">
    <rect x="0" y="7" width="3.2" height="5" rx="1.2"/><rect x="0" y="13.5" width="3.2" height="5" rx="1.2"/>
    <rect x="0" y="22.5" width="3.2" height="5" rx="1.2"/><rect x="0" y="29" width="3.2" height="5" rx="1.2"/>
    <rect x="18.8" y="7" width="3.2" height="5" rx="1.2"/><rect x="18.8" y="13.5" width="3.2" height="5" rx="1.2"/>
    <rect x="18.8" y="22.5" width="3.2" height="5" rx="1.2"/><rect x="18.8" y="29" width="3.2" height="5" rx="1.2"/>
  </g>
  <path d="M6.2 3 H15.8 L19.4 9 V35.2 Q19.4 37 17.6 37 H4.4 Q2.6 37 2.6 35.2 V9 Z" fill="#c9b76e" stroke="#2a2a1b" stroke-width="1.1" stroke-linejoin="round"/>
  <path d="M5 9.5 H17 M5 30 H17" stroke="#8f8148" stroke-width="0.9"/>
  <rect x="6.4" y="31.4" width="9.2" height="3.6" rx="0.8" fill="#a89a58" stroke="#2a2a1b" stroke-width="0.7"/>
  <rect x="10.25" y="0.4" width="1.5" height="15" rx="0.6" fill="#2a2a1b"/>
  <circle cx="11" cy="17.5" r="5" fill="#b4a35f" stroke="#2a2a1b" stroke-width="1.1"/>
  <circle cx="11" cy="17.5" r="1.6" fill="#2a2a1b"/>
</svg>`

/** The BTR on the map: where it stands or drives now, its nose along the road, its road to the next stop; a guess drawn paler. */
export function BtrMapMarker({ live, mapId }: { live: BtrLive; mapId: string }) {
  const { locale } = useLocale()
  const leaflet = useMap()
  const state = live.state
  const placed = state.kind === 'stop' || state.kind === 'road' ? state : null
  const x = placed?.x, z = placed?.z, heading = placed?.heading
  const angle = useMemo(() => {
    if (x === undefined || z === undefined || heading === undefined) return 0
    const from = leaflet.options.crs!.latLngToPoint(latLng(z, x), 0)
    const to = leaflet.options.crs!.latLngToPoint(latLng(z + Math.cos(heading) * 10, x + Math.sin(heading) * 10), 0)
    return (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI + 90
  }, [leaflet, x, z, heading])
  const guess = Boolean(placed && !placed.sure)
  const icon = useMemo(() => divIcon({
    className: `btr-live-marker${guess ? ' is-guess' : ''}`,
    html: `<div class="btr-live-body" style="transform: rotate(${angle.toFixed(1)}deg)">${BTR_TOP_SVG}</div>`,
    iconSize: [48, 48],
    iconAnchor: [24, 24],
  }), [angle, guess])
  if (live.mapId !== mapId || !placed) return null
  const map = btrMapData(mapId)
  const road = placed.kind === 'road' && map ? btrRoad(map, placed.from, placed.to) : undefined
  return (
    <>
      {road && <Polyline positions={road.points.map(([px, pz]) => [pz, px] as [number, number])} pathOptions={{ color: '#d6c27a', weight: 4, opacity: placed.sure ? 0.75 : 0.4, dashArray: '6 8' }} interactive={false} />}
      <Marker position={[placed.z, placed.x]} icon={icon} zIndexOffset={1100}>
        <Tooltip direction="top" offset={[0, -20]}>{btrLineText(state, mapId, live.now, locale)}</Tooltip>
      </Marker>
    </>
  )
}
