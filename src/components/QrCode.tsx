import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import iconUrl from '../assets/brand-icon.webp'
import itemsSprite from '../assets/qr-items.webp'
import { DOT_RADIUS, eyeShapes, QR_PALETTES, qrGeometry, type QrPaletteId } from './qrShape'
import './qrCode.css'

/** Items in src/assets/qr-items.webp (scripts/textures/qr_items.py), one 64 px cell each. */
const SPRITE_ITEMS = 36
/** The side of the code while its link is still coming (a usual link's code), in modules. */
const WAITING_SIDE = 35
/** An item's side in modules (the rain's and the orbits'); the loading's shortest show before the code, ms. */
const ITEM_SIDE = 2.6
const LOADING_MS = 1300

/**
 * How the code loads and comes in (owner, 02.12.2026):
 * - `rain`: the game's items fall down the plate in columns; a wave from the emblem turns an item into each dot;
 * - `orbit`: «крутятся все хаотично… вокруг эмблемы… с разной скоростью… с разным радиусом… как космический мусор», then each flies
 *   to its place and becomes a dot;
 * - `vortex`: the items spiral into the emblem; then it bursts them out, each to its dot;
 * - `radar`: a beam sweeps round the plate, items blip where it passed; the code comes in behind the beam;
 * - `galaxy`: the items on the arms of a slowly turning spiral round the emblem, then spread to their places;
 * - `inflow`: items keep flying in from every side to the emblem; then they come in from the rim, each to its place;
 * - `bounce`: items bouncing about the plate like billiard balls, then each goes to its place.
 */
export type QrMotion = 'rain' | 'orbit' | 'vortex' | 'radar' | 'galaxy' | 'inflow' | 'bounce'

const pct = (value: number, side: number) => `${+(value / side * 100).toFixed(3)}%`
/** One item of the sprite as a box's background. */
const itemLook = (item: number): CSSProperties => ({ backgroundImage: `url(${itemsSprite})`, backgroundSize: `${SPRITE_ITEMS * 100}% 100%`, backgroundPosition: `${item / (SPRITE_ITEMS - 1) * 100}% 0` })
/** A fixed random number for an index and a seed (the same on every render of one code). */
const chance = (index: number, seed: number, salt = 0) => (Math.abs(Math.imul(index + 1 + salt * 7919, 2654435761) ^ seed) % 10007) / 10007

/**
 * A QR code in the app's style (qrShape.ts): round dark dots on a light plate, rounded corner eyes and the emblem in the middle.
 * Dark on light, so phone cameras read it in every colour theme.
 *
 * While it loads, and for a moment before it shows (owner, 02.12.2026, after the QR sign-in of Telegram: «вместо цифр и букв у нас
 * будут предметы из Таркова… рандом, прогрузка и появляется QR-код»; «максимально плавные… переход с картинок… на точки»): the
 * plate with its eyes and emblem, the game's dear things moving over it (`motion`), a new mix each time; then each dot of the code
 * comes from an item that shrinks into it. Everything that moves is an HTML box moved by transform and opacity, which the screen's
 * compositor runs by itself, so nothing stutters while the page is busy.
 */
export function QrCode({ value, size = 216, label, palette = 'sand', motion = 'rain' }: { value?: string; size?: number; label: string; palette?: QrPaletteId; motion?: QrMotion }) {
  const g = useMemo(() => (value ? qrGeometry(value) : null), [value])
  const side = g?.size ?? WAITING_SIDE
  const eyes = g?.eyes ?? [{ x: 3, y: 3 }, { x: side - 10, y: 3 }, { x: 3, y: side - 10 }]
  const logo = g ? g.logo : (() => { const logoSide = 5; const at = (side - logoSide) / 2; return { x: at, y: at, side: logoSide } })()
  const quiet = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  // the loading plays a moment at least, then gives way to the code as soon as there is one
  const [loadingDone, setLoadingDone] = useState(Boolean(quiet))
  useEffect(() => {
    if (quiet) return
    const timer = window.setTimeout(() => setLoadingDone(true), LOADING_MS)
    return () => window.clearTimeout(timer)
  }, [quiet])
  const shown = Boolean(g) && loadingDone
  // a new mix of items and paths each time the code is shown
  const [seed] = useState(() => Math.floor(Math.random() * 1e9))
  const centre = side / 2
  const unit = size / side
  /** Each dot's arrival: when its item starts, where it comes from (in its own sizes) and turns. */
  const arrivals = useMemo(() => (g?.dots ?? []).map((d, index) => {
    const dx = d.x + 0.5 - centre, dy = d.y + 0.5 - centre
    const distance = Math.hypot(dx, dy)
    const item = Math.floor(chance(index, seed) * SPRITE_ITEMS)
    if (motion === 'orbit') {
      // from somewhere on the debris' orbits round the emblem
      const angle = chance(index, seed, 1) * Math.PI * 2, radius = 4 + chance(index, seed, 2) * 10
      return { item, delay: Math.round(chance(index, seed, 3) * 420 + distance * 9), from: [(centre + Math.cos(angle) * radius - d.x - 0.5) / 1.7, (centre + Math.sin(angle) * radius - d.y - 0.5) / 1.7], spin: Math.round((chance(index, seed, 4) - 0.5) * 540) }
    }
    if (motion === 'vortex') return { item, delay: Math.round(distance * 16), from: [-dx / 1.7, -dy / 1.7], spin: 360 }
    if (motion === 'galaxy') {
      // from a point of a spiral arm
      const arm = Math.floor(chance(index, seed, 5) * 3), along = chance(index, seed, 6)
      const angle = arm * (Math.PI * 2 / 3) + along * 4.2, radius = 3.5 + along * (centre - 4)
      return { item, delay: Math.round(along * 520), from: [(centre + Math.cos(angle) * radius - d.x - 0.5) / 1.7, (centre + Math.sin(angle) * radius - d.y - 0.5) / 1.7], spin: Math.round(along * 360) }
    }
    if (motion === 'inflow') {
      // from beyond the rim, straight in
      const far = centre * 1.5 / (distance || 1)
      return { item, delay: Math.round(chance(index, seed, 7) * 380), from: [dx * far / 1.7, dy * far / 1.7], spin: Math.round((chance(index, seed, 8) - 0.5) * 300) }
    }
    if (motion === 'bounce') {
      // from anywhere on the plate
      return { item, delay: Math.round(chance(index, seed, 9) * 450), from: [(chance(index, seed, 10) * side - d.x - 0.5) / 1.7, (chance(index, seed, 11) * side - d.y - 0.5) / 1.7], spin: Math.round((chance(index, seed, 12) - 0.5) * 720) }
    }
    if (motion === 'radar') {
      const turn = (Math.atan2(dy, dx) / (Math.PI * 2) + 1.25) % 1
      return { item, delay: Math.round(turn * 900), from: [0, 0], spin: 0 }
    }
    return { item, delay: Math.round(distance * 30), from: [0, 0], spin: -12 }
  }), [g, seed, motion, centre, side])
  const arrivalEnd = Math.max(0, ...arrivals.map((arrival) => arrival.delay)) + 1100
  const [arrived, setArrived] = useState(false)
  useEffect(() => {
    if (!shown || quiet) return
    const timer = window.setTimeout(() => setArrived(true), arrivalEnd)
    return () => window.clearTimeout(timer)
  }, [shown, quiet, arrivalEnd])
  const c = QR_PALETTES[palette]
  const dot = DOT_RADIUS * 2
  const flies = motion !== 'rain' && motion !== 'radar'
  return (
    <div className={`qr-code is-${motion}${shown ? ' is-shown' : ' is-loading'}${quiet ? ' is-quiet' : ''}${palette === 'black' || palette === 'night' ? ' is-dark' : ''}`} style={{ width: size, height: size, ['--qr-plate' as string]: c.plate, ['--qr-dot' as string]: c.dot }}
      role="img" aria-label={label} aria-busy={!shown}>
      <div className="qr-plate" />
      {!quiet && <Loading motion={motion} side={side} unit={unit} seed={seed} />}
      {g && (
        <div className="qr-dots" aria-hidden="true">
          {g.dots.map((d, index) => (
            <i key={`${d.x}-${d.y}`} style={{ left: pct(d.x + 0.5 - DOT_RADIUS, side), top: pct(d.y + 0.5 - DOT_RADIUS, side), width: pct(dot, side), height: pct(dot, side), animationDelay: `${(arrivals[index]?.delay ?? 0) + (flies ? 560 : 170)}ms` }} />
          ))}
        </div>
      )}
      {g && shown && !quiet && !arrived && (
        <div className={`qr-morph${flies ? ' is-flying' : ''}`} aria-hidden="true">
          {g.dots.map((d, index) => {
            const arrival = arrivals[index]!
            return <i key={`${d.x}-${d.y}`} style={{ ...itemLook(arrival.item), left: pct(d.x - 0.35, side), top: pct(d.y - 0.35, side), width: pct(1.7, side), height: pct(1.7, side), animationDelay: `${arrival.delay}ms`, ['--fx' as string]: `${(arrival.from[0] * 100).toFixed(1)}%`, ['--fy' as string]: `${(arrival.from[1] * 100).toFixed(1)}%`, ['--spin' as string]: `${arrival.spin}deg` }} />
          })}
        </div>
      )}
      <svg className="qr-marks" viewBox={`0 0 ${side} ${side}`} aria-hidden="true">
        {eyes.map((e) => {
          const { ring, pupil } = eyeShapes(e.x, e.y)
          return (
            <g key={`${e.x}-${e.y}`}>
              <rect x={ring.x - 0.6} y={ring.y - 0.6} width={ring.side + 1.2} height={ring.side + 1.2} rx={ring.radius} fill={c.plate} />
              <rect x={ring.x} y={ring.y} width={ring.side} height={ring.side} rx={ring.radius} fill="none" stroke={c.eye} strokeWidth={ring.stroke} />
              <rect x={pupil.x} y={pupil.y} width={pupil.side} height={pupil.side} rx={pupil.radius} fill={c.pupil} />
            </g>
          )
        })}
        {logo && <>
          <rect x={logo.x - 0.5} y={logo.y - 0.5} width={logo.side + 1} height={logo.side + 1} rx={1.4} fill={c.badge} stroke={c.eye} strokeWidth={0.35} />
          <image href={iconUrl} x={logo.x + 0.4} y={logo.y + 0.4} width={logo.side - 0.8} height={logo.side - 0.8} />
        </>}
      </svg>
    </div>
  )
}

/** What moves over the plate while the code loads. `unit`: pixels in a module. */
function Loading({ motion, side, unit, seed }: { motion: QrMotion; side: number; unit: number; seed: number }) {
  const centre = side / 2
  const box = (item: number, opacity = 0.92): CSSProperties => ({ ...itemLook(item), opacity, width: ITEM_SIDE * unit, height: ITEM_SIDE * unit, marginLeft: -ITEM_SIDE * unit / 2, marginTop: -ITEM_SIDE * unit / 2 })
  if (motion === 'orbit') {
    // debris round the emblem: two turning arms each (an orbit and a wobble on it), every one its own speed, size and way round
    return (
      <div className="qr-loading qr-orbits" aria-hidden="true">
        {Array.from({ length: 30 }, (_, index) => {
          const r1 = (5.2 + chance(index, seed, 11) * 9) * unit, r2 = (0.6 + chance(index, seed, 12) * 2.4) * unit
          const t1 = 2600 + chance(index, seed, 13) * 5200, t2 = 900 + chance(index, seed, 14) * 1800
          const way = chance(index, seed, 15) < 0.5 ? 'normal' : 'reverse'
          return (
            <div key={index} className="qr-orb" style={{ left: pct(centre, side), top: pct(centre, side), animationDuration: `${t1}ms`, animationDelay: `${-chance(index, seed, 16) * t1}ms`, animationDirection: way }}>
              <div style={{ transform: `translateX(${r1}px)` }}>
                <div className="qr-orb" style={{ animationDuration: `${t2}ms`, animationDirection: way === 'normal' ? 'reverse' : 'normal' }}>
                  <b style={{ ...box(Math.floor(chance(index, seed, 17) * SPRITE_ITEMS)), transform: `translateX(${r2}px) scale(${0.7 + chance(index, seed, 18) * 0.5})` }} />
                </div>
              </div>
            </div>
          )
        })}
      </div>
    )
  }
  if (motion === 'vortex') {
    // drawn in: each item turns round the emblem and sinks into it, again and again
    return (
      <div className="qr-loading qr-vortex" aria-hidden="true">
        {Array.from({ length: 34 }, (_, index) => {
          const t = 1700 + chance(index, seed, 21) * 1300
          return (
            <div key={index} className="qr-orb" style={{ left: pct(centre, side), top: pct(centre, side), animationDuration: `${t * 0.8}ms`, animationDelay: `${-chance(index, seed, 22) * t}ms` }}>
              <div className="qr-sink" style={{ animationDuration: `${t}ms`, animationDelay: `${-chance(index, seed, 23) * t}ms`, ['--r' as string]: `${(9 + chance(index, seed, 24) * 8) * unit}px` }}>
                <b style={box(Math.floor(chance(index, seed, 25) * SPRITE_ITEMS))} />
              </div>
            </div>
          )
        })}
      </div>
    )
  }
  if (motion === 'galaxy') {
    // three spiral arms of items, the whole disc slowly turning; each item twinkles on its own
    return (
      <div className="qr-loading qr-galaxy" aria-hidden="true">
        <div className="qr-orb qr-disc" style={{ left: pct(centre, side), top: pct(centre, side) }}>
          {Array.from({ length: 42 }, (_, index) => {
            const arm = index % 3, along = chance(index, seed, 51)
            const angle = arm * (Math.PI * 2 / 3) + along * 4.2, radius = (3.5 + along * (centre - 4)) * unit
            return <b key={index} className="qr-star" style={{ ...box(Math.floor(chance(index, seed, 52) * SPRITE_ITEMS)), left: Math.cos(angle) * radius, top: Math.sin(angle) * radius, scale: `${0.55 + along * 0.6}`, animationDelay: `${-Math.round(chance(index, seed, 53) * 2000)}ms` }} />
          })}
        </div>
      </div>
    )
  }
  if (motion === 'inflow') {
    // from beyond the rim straight to the emblem, again and again, from every side
    return (
      <div className="qr-loading qr-inflow" aria-hidden="true">
        {Array.from({ length: 36 }, (_, index) => {
          const t = 1300 + chance(index, seed, 61) * 1100
          return (
            <div key={index} className="qr-orb qr-still" style={{ left: pct(centre, side), top: pct(centre, side), rotate: `${Math.round(chance(index, seed, 62) * 360)}deg` }}>
              <div className="qr-sink qr-pull" style={{ animationDuration: `${t}ms`, animationDelay: `${-chance(index, seed, 63) * t}ms`, ['--r' as string]: `${centre * 1.45 * unit}px` }}>
                <b style={box(Math.floor(chance(index, seed, 64) * SPRITE_ITEMS))} />
              </div>
            </div>
          )
        })}
      </div>
    )
  }
  if (motion === 'bounce') {
    // billiards: across and up-and-down at their own paces, so each one zigzags off the sides
    const span = (side - 3.6 - ITEM_SIDE) * unit
    return (
      <div className="qr-loading qr-bounce" aria-hidden="true">
        {Array.from({ length: 26 }, (_, index) => (
          <div key={index} className="qr-across" style={{ ['--span' as string]: `${span}px`, animationDuration: `${1700 + chance(index, seed, 71) * 2200}ms`, animationDelay: `${-chance(index, seed, 72) * 4000}ms` }}>
            <div className="qr-updown" style={{ ['--span' as string]: `${span}px`, animationDuration: `${1500 + chance(index, seed, 73) * 2300}ms`, animationDelay: `${-chance(index, seed, 74) * 4000}ms` }}>
              <b style={{ ...box(Math.floor(chance(index, seed, 75) * SPRITE_ITEMS)), margin: 0 }} />
            </div>
          </div>
        ))}
      </div>
    )
  }
  if (motion === 'radar') {
    // a beam sweeping round; the items blip as it passes them
    return (
      <div className="qr-loading qr-radar" aria-hidden="true">
        <div className="qr-beam" />
        {Array.from({ length: 34 }, (_, index) => {
          const angle = chance(index, seed, 31) * Math.PI * 2, radius = 3.5 + chance(index, seed, 32) * (centre - 5)
          const turn = (angle / (Math.PI * 2) + 0.25) % 1
          return <b key={index} className="qr-blip" style={{ ...box(Math.floor(chance(index, seed, 33) * SPRITE_ITEMS)), left: pct(centre + Math.cos(angle) * radius, side), top: pct(centre + Math.sin(angle) * radius, side), animationDelay: `${Math.round(turn * 2400 - 2400)}ms` }} />
        })}
      </div>
    )
  }
  // rain: each column a strip of slots as tall as the plate, some empty so it falls in streaks, drawn twice and sliding by one
  const slots = Math.max(6, Math.round((side - 1.6) / (ITEM_SIDE * 1.15)))
  const columns: Array<{ x: number; ms: number; delay: number; items: number[] }> = []
  for (let x = 1.2, index = 0; x + ITEM_SIDE <= side - 1; x += ITEM_SIDE + 0.35, index += 1) {
    columns.push({
      x: +x.toFixed(2),
      ms: 2400 + Math.round(chance(index, seed, 41) * 1800),
      delay: -Math.round(chance(index, seed, 42) * 4200),
      items: Array.from({ length: slots }, (_, slot) => (chance(index * 50 + slot, seed, 43) < 0.42 ? -1 : Math.floor(chance(index * 50 + slot, seed, 44) * SPRITE_ITEMS))),
    })
  }
  return (
    <div className="qr-loading qr-rain" aria-hidden="true">
      {columns.map((column) => (
        <div key={column.x} className="qr-rain-column" style={{ left: pct(column.x, side), width: pct(ITEM_SIDE, side), animationDuration: `${column.ms}ms`, animationDelay: `${column.delay}ms` }}>
          {[...column.items, ...column.items].map((item, index) => <i key={index}>{item >= 0 && <b style={{ ...itemLook(item), opacity: item % 3 === 0 ? 0.6 : 0.92 }} />}</i>)}
        </div>
      ))}
    </div>
  )
}
