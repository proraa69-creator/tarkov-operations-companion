import { Power, Sparkles } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { isAppActive, onAppActivityChange } from '../app/appActivity'
import { useLocale } from '../i18n/LocaleProvider'
import { ABOVE, bulbSprite, drawBulb, LIFT, measureHeader, menuKey, paintLead, paintTangle, REMOTE_DROP, resample, type GarlandSurface, type MenuRects, type Point } from './garlandPaint'
import { createGarlandRunner, type GarlandToRunner } from './garlandRunner'
import { BULB_COLORS, garlandState, GARLAND_MODES, nextGarlandMode, onGarlandChange, setGarlandWirePoints, toggleGarland, useGarland } from './newYear'
import { playSwitchClick } from './switchClick'
import './newYear.css'

/**
 * The garlands of the window (garlandPaint.ts draws them):
 * - along the top bar's grey lower edge, on every page, fixed with the bar (its own canvas inside it): three loose green wires
 *   straying round each other, held to the bar by small clear clips, glass bulbs in bunches of one to three; the remote hangs
 *   on its cord and swings when it is pressed, brushed past or pulled (GarlandRemote);
 * - in the menu (its own canvas inside it): the same wires from the bar's end down to the chosen button, laid round it;
 * - a hovered menu button: lights blinking here and there behind real-looking glass (newYear.css).
 * Drawn in the garlands' own thread (garlandWorker.ts) on canvases handed over to it, about 60 frames a second evenly
 * spaced (owner, 26.11.2026: «как будто снег тормозит, фризы снега и анимаций всех. Сделай, чтобы все было плавно»); the
 * page only measures (the bar when it changes size, the menu when the page or its scroll changes, once a second besides)
 * and swings the remote. On the page itself where canvases cannot be handed over.
 */

/** Where the menu's chosen button is, in the menu's own coordinates; null: no button chosen. */
function menuRects(sidebar: HTMLElement, leadY: number | null): MenuRects | null {
  const active = sidebar.querySelector<HTMLElement>('.nav-link.active')
  if (!active) return null
  const box = sidebar.getBoundingClientRect()
  const own = active.getBoundingClientRect()
  return {
    width: sidebar.clientWidth, height: sidebar.scrollHeight,
    left: own.left - box.left + sidebar.scrollLeft, top: own.top - box.top + sidebar.scrollTop,
    right: own.right - box.left + sidebar.scrollLeft, bottom: own.bottom - box.top + sidebar.scrollTop,
    leadY, scrollTop: sidebar.scrollTop,
  }
}

/**
 * The garland's wires for the winter layer (src/winter hangs icicles on them; agreed 26.11.2026 so the two branches build
 * apart): window.__raidosGarlandWire and the window event «raidos-garland-wire», detail { wires } — the points of each row in
 * the window's CSS pixels, every 8 px, the top wire first; { wires: [] } only while there is no garland on the page (switched
 * off at the remote, its wire still hangs).
 */
function publishWires(runs: readonly Point[][]) {
  const wires = runs.map((run) => resample(run, 8).map(({ x, y }) => ({ x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 })))
  ;(window as unknown as { __raidosGarlandWire?: { wires: typeof wires } }).__raidosGarlandWire = { wires }
  window.dispatchEvent(new CustomEvent('raidos-garland-wire', { detail: { wires } }))
  setGarlandWirePoints(wires.flat())
}

/** Something under the remote that takes a click (a button, a link, a field): it should not hang over it. */
function takesClick(x: number, y: number) {
  if (typeof document.elementsFromPoint !== 'function') return false
  for (const element of document.elementsFromPoint(x, y)) {
    if (element.closest('.ny-remote-anchor, .ny-topbar-garland')) continue
    return Boolean(element.closest('a, button, input, select, textarea, [role="button"], [role="tab"], [tabindex]:not([tabindex="-1"])'))
  }
  return false
}

/** Where along the bar the remote hangs: right of the middle, or the nearest place with nothing to click under it. */
function remotePlace(topbar: HTMLElement) {
  const box = topbar.getBoundingClientRect()
  for (const share of [0.58, 0.5, 0.66, 0.42, 0.74, 0.34, 0.82]) {
    const x = box.left + box.width * share
    const free = [10, 36, 62].every((dy) => [-14, 0, 14].every((dx) => !takesClick(x + dx, box.bottom + REMOTE_DROP - 20 + dy)))
    if (free) return box.width * share
  }
  return box.width * 0.58
}

interface Swing { angle: number; velocity: number; push: number; pushVelocity: number; dragging: boolean; last: number }
/** The remote's swing dies down this fast (per second): about two seconds to rest. */
const SWING_DAMPING = 3.6
/** How far it can be pulled aside (radians, about 20°). */
const SWING_PULL = 0.35

const findTopbar = () => (typeof document === 'undefined' ? null : document.querySelector<HTMLElement>('header.topbar:not(.mobile-topbar)'))

export function GarlandOverlay() {
  const [topbar, setTopbar] = useState<HTMLElement | null>(findTopbar)
  const anchorRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const kickRef = useRef<() => void>(() => {})

  useEffect(() => {
    document.documentElement.dataset.newYear = ''
    return () => { delete document.documentElement.dataset.newYear }
  }, [])
  // the bar is there before the garland as a rule; if not yet, it is looked for again
  useEffect(() => {
    if (topbar) return
    const timer = setTimeout(() => setTopbar(findTopbar()), 250)
    return () => clearTimeout(timer)
  }, [topbar])

  useEffect(() => {
    const anchor = anchorRef.current
    const body = bodyRef.current
    if (!topbar || !anchor || !body) return
    // the canvases are made here (a canvas handed to a thread is handed once; StrictMode mounts twice)
    const headerCanvas = document.createElement('canvas')
    headerCanvas.className = 'ny-topbar-garland'
    headerCanvas.setAttribute('aria-hidden', 'true')
    // at the bar's end, where the portal used to put it (the bar's own first child stays first)
    topbar.append(headerCanvas)
    const menuCanvas = document.createElement('canvas')
    menuCanvas.className = 'ny-menu-garland'
    menuCanvas.setAttribute('aria-hidden', 'true')
    menuCanvas.style.display = 'none'
    const dprOf = () => Math.min(1.5, window.devicePixelRatio || 1)

    // the drawing: in the garlands' own thread when canvases can be handed over, on the page otherwise
    const threaded = typeof headerCanvas.transferControlToOffscreen === 'function' && typeof Worker === 'function'
    const surface = (canvas: HTMLCanvasElement): GarlandSurface => (threaded ? canvas.transferControlToOffscreen() : canvas)
    const handed = (target: GarlandSurface): Transferable[] => (threaded ? [target as OffscreenCanvas] : [])
    let send: (message: GarlandToRunner, transfer?: Transferable[]) => void
    let stop: () => void
    if (threaded) {
      const worker = new Worker(new URL('./garlandWorker.ts', import.meta.url), { type: 'module' })
      worker.onerror = (event) => { event.preventDefault(); console.error(`New Year garland: ${event.message || 'its thread did not start'}`) }
      send = (message, transfer = []) => worker.postMessage(message, transfer)
      stop = () => { worker.postMessage({ type: 'dispose' } satisfies GarlandToRunner); worker.terminate() }
    } else {
      const run = createGarlandRunner({
        now: () => performance.now(),
        timeOrigin: performance.timeOrigin,
        frame: (callback) => requestAnimationFrame(callback),
        cancel: (handle) => cancelAnimationFrame(handle),
      })
      send = (message) => run(message)
      stop = () => run({ type: 'dispose' })
    }
    const header = surface(headerCanvas)
    const menuSurface = surface(menuCanvas)
    send({ type: 'init', header, menu: menuSurface, dpr: dprOf(), state: garlandState(), running: isAppActive(), timeOrigin: performance.timeOrigin }, [...handed(header), ...handed(menuSurface)])

    // the bar measured when it changes, not every frame
    let remoteX = remotePlace(topbar)
    let bar = { width: 0, left: 0, canvasTop: 0 }
    let published = ''
    const measureBar = () => {
      const box = topbar.getBoundingClientRect()
      bar = { width: topbar.clientWidth, left: box.left, canvasTop: box.top + topbar.clientTop + topbar.clientHeight - ABOVE }
    }
    const tellHeader = () => {
      send({ type: 'header', width: bar.width, remoteX })
      // the winter layer hangs icicles on the wire: told whenever it moves (window event, no import)
      const signature = `${bar.width}|${Math.round(bar.left)}|${Math.round(bar.canvasTop)}`
      if (signature === published) return
      published = signature
      const y = ABOVE - LIFT
      publishWires([resample([{ x: -6, y }, { x: bar.width + 6, y }], 8).map((point) => ({ x: point.x + bar.left, y: point.y + bar.canvasTop }))])
    }
    // the menu measured when the page or its scroll changes, and once a second besides (a change nothing announces)
    let menuSent = ''
    const tellMenu = () => {
      const sidebar = document.querySelector<HTMLElement>('.sidebar')
      const rects = sidebar ? menuRects(sidebar, bar.canvasTop + ABOVE - LIFT - sidebar.getBoundingClientRect().top + sidebar.scrollTop) : null
      if (sidebar && menuCanvas.parentElement !== sidebar) { sidebar.prepend(menuCanvas); menuSent = '' }
      const key = rects ? menuKey(rects) : 'none'
      if (key === menuSent) return
      menuSent = key
      if (rects) {
        menuCanvas.style.display = ''
        menuCanvas.style.width = `${rects.width}px`
        menuCanvas.style.height = `${rects.height}px`
      } else {
        menuCanvas.style.display = 'none'
      }
      send({ type: 'menu', rects })
    }
    measureBar()
    tellHeader()
    tellMenu()

    /**
     * The remote on its cord (owner: «Физики у пульта я так и не увидел»; then «не была такой активной… чуть-чуть прям
     * шататься… чтобы комфортно было нажимать»): a pendulum that sways a little when a button is pressed (and goes back a
     * little from the finger), barely when the pointer brushes past it, and when it is pulled aside and let go; it comes to
     * rest within about two seconds and then costs nothing.
     */
    const swing: Swing = { angle: 0, velocity: 0, push: 0, pushVelocity: 0, dragging: false, last: 0 }
    const settled = () => !swing.dragging && Math.abs(swing.angle) < 0.002 && Math.abs(swing.velocity) < 0.01 && Math.abs(swing.push) < 0.002 && Math.abs(swing.pushVelocity) < 0.01
    const place = () => {
      anchor.style.display = ''
      anchor.style.transform = `translateX(${remoteX.toFixed(1)}px) rotate(${swing.angle.toFixed(4)}rad)`
      body.style.transform = swing.push ? `translateY(${(swing.push * 2.4).toFixed(2)}px) scale(${(1 + swing.push * 0.05).toFixed(4)})` : ''
    }
    const stepSwing = (now: number) => {
      const dt = swing.last ? Math.min(0.05, (now - swing.last) / 1000) : 0
      swing.last = now
      if (!swing.dragging) {
        // damped quickly: it comes to rest within about two seconds
        swing.velocity += (-46 * Math.sin(swing.angle) - SWING_DAMPING * swing.velocity) * dt
        swing.angle += swing.velocity * dt
      }
      swing.pushVelocity += (-340 * swing.push - 16 * swing.pushVelocity) * dt
      swing.push += swing.pushVelocity * dt
      if (settled()) {
        swing.angle = swing.velocity = swing.push = swing.pushVelocity = 0
        swing.last = 0
      }
      place()
    }
    // the page's frames only while the remote swings
    let swingFrame = 0
    const swingLoop = (now: number) => {
      swingFrame = 0
      stepSwing(now)
      if (!settled()) swingFrame = requestAnimationFrame(swingLoop)
    }
    const startSwing = () => { if (!swingFrame) swingFrame = requestAnimationFrame(swingLoop) }
    kickRef.current = () => {
      // a press: two or three degrees, no more (owner, 26.11.2026: «чтобы кнопка… не была такой активной… чуть-чуть
      // шататься… чтобы комфортно было нажимать»; before, up to 15° for 9 s)
      swing.velocity += (Math.random() < 0.5 ? -1 : 1) * (0.32 + Math.random() * 0.16)
      swing.pushVelocity -= 1.2
      startSwing()
    }
    const brush = (event: PointerEvent) => {
      if (swing.dragging) {
        const pivot = anchor.getBoundingClientRect()
        // pulled aside by hand: twenty degrees at most
        const target = Math.max(-SWING_PULL, Math.min(SWING_PULL, -Math.atan2(event.clientX - pivot.left, Math.max(8, event.clientY - pivot.top))))
        const now = performance.now()
        const dt = Math.max(0.008, (now - (swing.last || now - 16)) / 1000)
        swing.velocity = (target - swing.angle) / dt
        swing.angle = target
        swing.last = now
        place()
        return
      }
      if (!event.movementX) return
      const box = body.getBoundingClientRect()
      if (event.clientX > box.left - 4 && event.clientX < box.right + 4 && event.clientY > box.top - 4 && event.clientY < box.bottom + 4) {
        // the pointer passing by: a degree or so, so it stays under the finger going to press
        swing.velocity -= Math.max(-0.3, Math.min(0.3, event.movementX * 0.008))
        startSwing()
      }
    }
    const grab = (event: PointerEvent) => {
      if (event.button !== 0 || (event.target as HTMLElement | null)?.closest('button')) return
      swing.dragging = true
      body.setPointerCapture?.(event.pointerId)
      event.preventDefault()
      startSwing()
    }
    const letGo = () => { swing.dragging = false; startSwing() }

    // the hovered menu buttons: a canvas of lights under the glass of each, handed to the drawing
    let glassCount = 0
    const glass = new Map<HTMLElement, { id: number; canvas: HTMLCanvasElement; leaving: ReturnType<typeof setTimeout> | undefined }>()
    const enter = (event: PointerEvent) => {
      const link = (event.target as HTMLElement | null)?.closest?.<HTMLElement>('.sidebar .nav-link')
      if (!link) return
      const known = glass.get(link)
      if (known) {
        if (known.leaving) { clearTimeout(known.leaving); known.leaving = undefined; send({ type: 'glass-enter', id: known.id }) }
        return
      }
      const lights = document.createElement('canvas')
      lights.className = 'ny-glass-lights'
      lights.setAttribute('aria-hidden', 'true')
      link.prepend(lights)
      glassCount += 1
      const id = glassCount
      glass.set(link, { id, canvas: lights, leaving: undefined })
      const links = [...document.querySelectorAll('.sidebar .nav-link')]
      const target = surface(lights)
      send({ type: 'glass-add', id, surface: target, width: link.clientWidth, height: link.clientHeight, seed: Math.max(0, links.indexOf(link)) * 13 + 5 }, handed(target))
    }
    const leave = (event: PointerEvent) => {
      const link = (event.target as HTMLElement | null)?.closest?.<HTMLElement>('.sidebar .nav-link')
      const related = event.relatedTarget as Node | null
      if (!link || (related && link.contains(related))) return
      const lights = glass.get(link)
      if (!lights || lights.leaving) return
      send({ type: 'glass-leave', id: lights.id })
      // gone once its lights have faded
      lights.leaving = setTimeout(() => {
        lights.canvas.remove()
        glass.delete(link)
        send({ type: 'glass-drop', id: lights.id })
      }, 320)
    }

    // the menu's own scroll moves its garland's lead: measured again once the scroll stops
    let menuTimer: ReturnType<typeof setTimeout> | undefined
    const scrolled = (event: Event) => {
      if (!(event.target as Element | null)?.classList?.contains('sidebar')) return
      clearTimeout(menuTimer)
      menuTimer = setTimeout(tellMenu, 120)
    }
    // the remote finds its place again when the page changes or the window does (nothing to click under it); the menu's
    // chosen button changes with the page
    let replace: ReturnType<typeof setTimeout> | undefined
    const reconsider = () => {
      clearTimeout(replace)
      replace = setTimeout(() => { remoteX = remotePlace(topbar); place(); tellHeader(); tellMenu() }, 900)
    }
    const routed = () => {
      clearTimeout(menuTimer)
      menuTimer = setTimeout(tellMenu, 120)
      reconsider()
    }
    const resized = () => {
      measureBar()
      send({ type: 'dpr', dpr: dprOf() })
      tellHeader()
      tellMenu()
      reconsider()
    }
    const everySecond = setInterval(tellMenu, 1000)
    document.addEventListener('pointerover', enter)
    document.addEventListener('pointerout', leave)
    document.addEventListener('scroll', scrolled, { capture: true, passive: true })
    window.addEventListener('pointermove', brush, { passive: true })
    body.addEventListener('pointerdown', grab)
    body.addEventListener('pointerup', letGo)
    body.addEventListener('pointercancel', letGo)
    window.addEventListener('hashchange', routed)
    window.addEventListener('resize', resized)
    // Not in every page engine (jsdom of the tests: from 1 December the garland is on the overview there too)
    const barSize = typeof ResizeObserver === 'function' ? new ResizeObserver(resized) : null
    barSize?.observe(topbar)
    const stopGarland = onGarlandChange(() => send({ type: 'state', state: garlandState() }))
    const stopActivity = onAppActivityChange((active) => send({ type: 'running', running: active }))
    place()
    reconsider()
    return () => {
      stopActivity()
      stopGarland()
      clearTimeout(replace)
      clearTimeout(menuTimer)
      clearInterval(everySecond)
      if (swingFrame) cancelAnimationFrame(swingFrame)
      barSize?.disconnect()
      window.removeEventListener('resize', resized)
      window.removeEventListener('hashchange', routed)
      window.removeEventListener('pointermove', brush)
      document.removeEventListener('scroll', scrolled, { capture: true })
      body.removeEventListener('pointerdown', grab)
      body.removeEventListener('pointerup', letGo)
      body.removeEventListener('pointercancel', letGo)
      document.removeEventListener('pointerover', enter)
      document.removeEventListener('pointerout', leave)
      stop()
      headerCanvas.remove()
      menuCanvas.remove()
      for (const lights of glass.values()) { clearTimeout(lights.leaving); lights.canvas.remove() }
      publishWires([])
    }
  }, [topbar])

  if (!topbar) return null
  return createPortal(
    <div ref={anchorRef} className="ny-remote-anchor" style={{ display: 'none' }}>
      <span className="ny-remote-cord" aria-hidden="true" style={{ height: REMOTE_DROP }} />
      <div ref={bodyRef} className="ny-remote-body" style={{ top: REMOTE_DROP }}><GarlandRemote onPress={() => kickRef.current()} /></div>
    </div>,
    topbar,
  )
}

/**
 * The remote on the wire (owner: «посередине круглая кнопка… сделай там две кнопки… сверху и снизу. Верхняя вкл-выкл, а
 * нижняя… смена режима»; then «чуть поменьше… чуть-чуть правее»): a plastic box with a round pad, two raised buttons that go
 * down under the finger and come back up with a click each way; a press swings it on its cord (onPress). A little larger again
 * and each button easy to hit (owner, 28.11.2026: «чуть-чуть побольше… очень маленький радиус действия… не всегда попадаешь на
 * кнопку, на белую и на красную»): each takes the pointer in a wide margin round it, to the middle between the two (newYear.css
 * .ny-remote-button::before), and a press let go anywhere in that margin counts (`over`).
 */
/** px round a button a release still counts in, where the page cannot say what is under the pointer (the tests). */
const REACH = 9

/** The release is over this button: on it or on the margin round it that takes the pointer (its ::before). */
function over(button: HTMLElement, x: number, y: number) {
  const under = typeof document.elementFromPoint === 'function' ? document.elementFromPoint(x, y) : null
  if (under) return under === button || button.contains(under)
  const box = button.getBoundingClientRect()
  return x >= box.left - REACH && x <= box.right + REACH && y >= box.top - REACH && y <= box.bottom + REACH
}

export function GarlandRemote({ onPress }: { onPress?: () => void } = {}) {
  const { locale } = useLocale()
  const { on, mode } = useGarland()
  const [shown, setShown] = useState<string | null>(null)
  const hideRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(hideRef.current), [])
  const say = (text: string) => {
    setShown(text)
    clearTimeout(hideRef.current)
    hideRef.current = setTimeout(() => setShown(null), 1600)
  }
  const press = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture?.(event.pointerId)
    event.currentTarget.classList.add('is-down')
    playSwitchClick('down')
    onPress?.()
  }
  const release = (event: ReactPointerEvent<HTMLButtonElement>, act: () => void) => {
    const button = event.currentTarget
    if (!button.classList.contains('is-down')) return
    button.classList.remove('is-down')
    playSwitchClick('up')
    if (over(button, event.clientX, event.clientY)) act()
  }
  const cancel = (event: ReactPointerEvent<HTMLButtonElement>) => { event.currentTarget.classList.remove('is-down') }
  const modeName = (index: number) => (locale === 'en' ? GARLAND_MODES[index].en : GARLAND_MODES[index].ru)
  const keyed = (act: () => void) => (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    playSwitchClick('down')
    playSwitchClick('up')
    onPress?.()
    act()
  }
  return (
    <div className={`ny-remote${on ? ' is-on' : ''}`}>
      <span className="ny-remote-led" aria-hidden="true" />
      <div className="ny-remote-pad">
        <button type="button" className="ny-remote-button is-power" aria-pressed={on} aria-label={locale === 'en' ? (on ? 'Garland off' : 'Garland on') : (on ? 'Выключить гирлянду' : 'Включить гирлянду')}
          onPointerDown={press} onPointerUp={(event) => release(event, () => { toggleGarland(); say(locale === 'en' ? (garlandState().on ? 'On' : 'Off') : (garlandState().on ? 'Включено' : 'Выключено')) })} onPointerCancel={cancel}
          onKeyDown={keyed(toggleGarland)}>
          <Power aria-hidden="true" />
        </button>
        <button type="button" className="ny-remote-button is-mode" aria-label={locale === 'en' ? `Next mode (now ${modeName(mode)})` : `Следующий режим (сейчас «${modeName(mode)}»)`}
          onPointerDown={press} onPointerUp={(event) => release(event, () => { nextGarlandMode(); say(modeName(garlandState().mode)) })} onPointerCancel={cancel}
          onKeyDown={keyed(nextGarlandMode)}>
          <Sparkles aria-hidden="true" />
        </button>
      </div>
      {shown && <span className="ny-remote-say" role="status">{shown}</span>}
    </div>
  )
}

// the dev server only: the drawing pieces, for a close look from the console
if (import.meta.env.DEV && typeof window !== 'undefined') (window as unknown as { __garlandDebug?: unknown }).__garlandDebug = { bulbSprite, measureHeader, paintTangle, paintLead, drawBulb, BULB_COLORS }
