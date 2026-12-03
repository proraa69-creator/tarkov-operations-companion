import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { uiText } from '../i18n/renderText'
import { useLocale } from '../i18n/LocaleProvider'
import { applyTables, byteTables, screenTables, type ScreenProfile } from './screenCurve'
import { analyzeFrame, DEFAULT_ZONE, type SceneZone } from './sceneAdapt'


/** A dark scale for when there is no picture of the game yet: the shadows' steps show what a preset does to them. */
function testPattern(): ImageData | null {
  const width = 1280, height = 720
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) return null
  context.fillStyle = '#000'
  context.fillRect(0, 0, width, height)
  // Steps 0…64 of 255: the tones of a dark corridor.
  const steps = 17
  for (let step = 0; step < steps; step += 1) {
    const value = step * 4
    context.fillStyle = `rgb(${value},${value},${value})`
    context.fillRect(step * width / steps, 0, width / steps + 1, height * 0.55)
  }
  const gradient = context.createLinearGradient(0, 0, width, 0)
  gradient.addColorStop(0, '#000')
  gradient.addColorStop(1, '#fff')
  context.fillStyle = gradient
  context.fillRect(0, height * 0.6, width, height * 0.18)
  // A dim figure in a dark doorway.
  context.fillStyle = 'rgb(9,10,8)'
  context.fillRect(width * 0.38, height * 0.08, width * 0.24, height * 0.42)
  context.fillStyle = 'rgb(16,17,14)'
  context.beginPath()
  context.arc(width * 0.5, height * 0.17, 26, 0, Math.PI * 2)
  context.fill()
  context.fillRect(width * 0.47, height * 0.2, width * 0.06, height * 0.24)
  const colors = ['#5a1c14', '#1c4a24', '#1a2d5a', '#6b5a20']
  colors.forEach((color, index) => { context.fillStyle = color; context.fillRect(index * width / 4, height * 0.82, width / 4, height * 0.18) })
  return context.getImageData(0, 0, width, height)
}

/** Where the picture lies in the 16:9 box (contain): a wide monitor's picture has bands above and below. */
function pictureBox(picture: ImageData | null) {
  const box = 16 / 9, aspect = picture ? picture.width / Math.max(1, picture.height) : box
  if (aspect >= box) { const height = box / aspect * 100; return { left: 0, right: 0, top: `${(100 - height) / 2}%`, height: `${height}%` } }
  const width = aspect / box * 100
  return { top: 0, bottom: 0, left: `${(100 - width) / 2}%`, width: `${width}%` }
}

/**
 * The game's picture cut in two: «До» on the left, «После» (the profile's tables, exactly what the monitor would show)
 * on the right. The line between them can be dragged. An «Авто» preset shows what it would do to this very picture.
 * `zone`: the part «Подстройка под сцену» measures, the rest shaded.
 */
export function BeforeAfter({ src, profile, onPixels, zone, sceneZone }: { src: string | null; profile: Omit<ScreenProfile, 'id' | 'name'>; onPixels?: (pixels: Uint8ClampedArray) => void; zone?: SceneZone | null; sceneZone?: SceneZone }) {
  const beforeRef = useRef<HTMLCanvasElement>(null)
  const afterRef = useRef<HTMLCanvasElement>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  const [loaded, setLoaded] = useState<{ src: string; data: ImageData | null } | null>(null)
  const pattern = useMemo(() => src ? null : testPattern(), [src])
  const original = src ? (loaded?.src === src ? loaded.data : null) : pattern
  const [split, setSplit] = useState(50)
  // Two short words, not dictionary phrases («До» starts many Russian sentences elsewhere).
  const en = useLocale().locale === 'en'
  const beforeLabel = en ? 'Before' : 'До', afterLabel = en ? 'After' : 'После'

  useEffect(() => {
    let cancelled = false
    if (!src) return
    const image = new Image()
    image.onload = () => {
      if (cancelled) return
      const canvas = document.createElement('canvas')
      // Full size: the preview shows the game's picture as it is (owner, 27.10.2026: «не ухудшай качество»).
      canvas.width = Math.max(1, image.naturalWidth)
      canvas.height = Math.max(1, image.naturalHeight)
      const context = canvas.getContext('2d', { willReadFrequently: true })!
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      setLoaded({ src, data: context.getImageData(0, 0, canvas.width, canvas.height) })
    }
    image.onerror = () => { if (!cancelled) setLoaded({ src, data: testPattern() }) }
    image.src = src
    return () => { cancelled = true }
  }, [src])

  useEffect(() => {
    if (!original) return
    onPixels?.(original.data)
    const before = beforeRef.current
    if (!before) return
    before.width = original.width
    before.height = original.height
    before.getContext('2d')?.putImageData(original, 0, 0)
  }, [original, onPixels])

  useEffect(() => {
    const after = afterRef.current
    if (!original || !after) return
    const frame = requestAnimationFrame(() => {
      const copy = new ImageData(new Uint8ClampedArray(original.data), original.width, original.height)
      const stats = profile.auto ? analyzeFrame(original.data, original.width, original.height, sceneZone ?? DEFAULT_ZONE, false) : null
      applyTables(copy.data, byteTables(screenTables(profile, stats)))
      after.width = original.width
      after.height = original.height
      after.getContext('2d')?.putImageData(copy, 0, 0)
    })
    return () => cancelAnimationFrame(frame)
  }, [original, profile, sceneZone])

  const drag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const box = frameRef.current?.getBoundingClientRect()
    if (!box || !(event.buttons & 1)) return
    setSplit(Math.min(98, Math.max(2, (event.clientX - box.left) / box.width * 100)))
  }

  return (
    <div className="screen-compare" ref={frameRef} onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); drag(event) }} onPointerMove={drag}>
      <canvas ref={beforeRef} className="screen-compare-layer" aria-label={beforeLabel} />
      <canvas ref={afterRef} className="screen-compare-layer is-after" style={{ clipPath: `inset(0 0 0 ${split}%)` }} aria-label={afterLabel} />
      <div className="screen-compare-line" style={{ left: `${split}%` }} aria-hidden="true"><span /></div>
      <span className="screen-compare-tag is-before">{beforeLabel}</span>
      <span className="screen-compare-tag is-after">{afterLabel}</span>
      {zone && (
        <div className="screen-zone" aria-hidden="true" style={pictureBox(original)}>
          <i style={{ left: 0, right: 0, top: 0, height: `${zone.top * 100}%` }} />
          <i style={{ left: 0, right: 0, bottom: 0, height: `${zone.bottom * 100}%` }} />
          <i style={{ left: 0, width: `${zone.left * 100}%`, top: `${zone.top * 100}%`, bottom: `${zone.bottom * 100}%` }} />
          <i style={{ right: 0, width: `${zone.right * 100}%`, top: `${zone.top * 100}%`, bottom: `${zone.bottom * 100}%` }} />
          {/* the game's HUD corners are never measured */}
          <i className="is-hud" style={{ left: 0, top: 0, width: '14%', height: '28%' }} />
          <i className="is-hud" style={{ left: 0, bottom: 0, width: '24%', height: '32%' }} />
        </div>
      )}
      {!src && <span className="screen-compare-note">{uiText('Шкала тёмных тонов — кадра из игры пока нет')}</span>}
    </div>
  )
}
