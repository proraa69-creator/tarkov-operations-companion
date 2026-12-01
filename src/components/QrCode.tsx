import { useEffect, useId, useMemo, useState } from 'react'
import iconUrl from '../assets/brand-icon.webp'
import itemsSprite from '../assets/qr-items.webp'
import { DOT_RADIUS, eyeShapes, QR_COLORS, qrGeometry } from './qrShape'
import './qrCode.css'

/** Items in src/assets/qr-items.webp (scripts/textures/qr_items.py), one 64 px cell each. */
const SPRITE_ITEMS = 36
/** The side of the code while its link is still coming (a usual link's code), in modules. */
const WAITING_SIDE = 35
/** An item's side in modules, and the rain's shortest show before the code appears, ms. */
const ITEM_SIDE = 2.6
const RAIN_MS = 1300

/**
 * A QR code in the app's style (qrShape.ts): round dark dots on a warm light plate, brass-brown corner eyes and the
 * emblem in the middle. Dark on light with error correction H, so phone cameras read it in every colour theme.
 *
 * While it loads, and for a moment before it shows (owner, 02.12.2026, after the QR sign-in of Telegram: «вместо цифр и букв у нас
 * будут предметы из Таркова… биткоины, лидиксы, тушенки, самогонки… рандом, прогрузка и появляется QR-код»): the plate with its eyes
 * and emblem, and the game's dear things raining down it in columns, a new mix each time; then the code's dots come in, top first.
 */
export function QrCode({ value, size = 216, label }: { value?: string; size?: number; label: string }) {
  const g = useMemo(() => (value ? qrGeometry(value) : null), [value])
  const side = g?.size ?? WAITING_SIDE
  const eyes = g?.eyes ?? [{ x: 3, y: 3 }, { x: side - 10, y: 3 }, { x: 3, y: side - 10 }]
  const logo = g ? g.logo : (() => { const logoSide = 5; const at = (side - logoSide) / 2; return { x: at, y: at, side: logoSide } })()
  const quiet = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  // the rain plays a moment at least, then gives way to the code as soon as there is one
  const [rainDone, setRainDone] = useState(Boolean(quiet))
  useEffect(() => {
    if (quiet) return
    const timer = window.setTimeout(() => setRainDone(true), RAIN_MS)
    return () => window.clearTimeout(timer)
  }, [quiet])
  const shown = Boolean(g) && rainDone
  const rain = useMemo(() => makeRain(side), [side])
  const clipId = `qr-rain-${useId().replace(/:/g, '')}`
  const c = QR_COLORS
  return (
    <svg className={`qr-code${shown ? ' is-shown' : ' is-raining'}`} width={size} height={size} viewBox={`0 0 ${side} ${side}`} role="img" aria-label={label} aria-busy={!shown}>
      <rect width={side} height={side} rx={2} fill={c.plate} />
      {!quiet && (
        <g className="qr-rain" clipPath={`url(#${clipId})`}>
          <clipPath id={clipId}><rect x={0.8} y={0.8} width={side - 1.6} height={side - 1.6} rx={1.4} /></clipPath>
          {rain.map((column) => (
            <g key={column.x} className="qr-rain-column" style={{ animationDuration: `${column.ms}ms`, animationDelay: `${column.delay}ms`, ['--qr-fall' as string]: `${side + column.items.length * ITEM_SIDE * 1.12}px` }}>
              {column.items.map((item, index) => (
                <svg key={index} x={column.x} y={-(index + 1) * ITEM_SIDE * 1.12} width={ITEM_SIDE} height={ITEM_SIDE} viewBox={`${item * 64} 0 64 64`} style={{ opacity: item % 3 === 0 ? 0.55 : 0.9 }}>
                  <image href={itemsSprite} width={SPRITE_ITEMS * 64} height={64} />
                </svg>
              ))}
            </g>
          ))}
        </g>
      )}
      {g && (
        <g className="qr-dots" fill={c.dot}>
          {g.dots.map((d) => <circle key={`${d.x}-${d.y}`} cx={d.x + 0.5} cy={d.y + 0.5} r={DOT_RADIUS} style={{ animationDelay: `${Math.round(d.y * 14 + (d.x % 5) * 9)}ms` }} />)}
        </g>
      )}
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
  )
}

/** Columns of falling items across the plate: each its own pace and start, its items picked at random. */
function makeRain(side: number) {
  const columns: Array<{ x: number; ms: number; delay: number; items: number[] }> = []
  const step = ITEM_SIDE + 0.35
  for (let x = 1.2; x + ITEM_SIDE <= side - 1; x += step) {
    const count = 7 + Math.floor(Math.random() * 6)
    columns.push({
      x: +x.toFixed(2),
      ms: 1700 + Math.round(Math.random() * 1500),
      delay: -Math.round(Math.random() * 3200),
      items: Array.from({ length: count }, () => Math.floor(Math.random() * SPRITE_ITEMS)),
    })
  }
  return columns
}
