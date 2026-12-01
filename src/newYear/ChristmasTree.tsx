import { useEffect, useRef, useState } from 'react'
import { isAppActive, onAppActivityChange } from '../app/appActivity'
import { garlandState, onGarlandChange } from './newYear'
import type { TreeFromRunner, TreeToRunner } from './treeRunner'
import type { TreeGift } from './treeScene'

export type { TreeGift } from './treeScene'

/**
 * The fir tree between the bosses (treeScene.ts: the owner's fir, Tarkov's one-cell things on strings, the ration under it and
 * from 15 December the moonshine). Drawn in its own thread (treeWorker.ts) on a canvas handed over to it, so its frames
 * come evenly at about 60 a second whatever the page is busy with (owner, 26.11.2026: «как будто снег тормозит, фризы снега
 * и анимаций всех. Сделай, чтобы все было плавно»); on the page itself where a canvas cannot be handed over. The page only
 * tells it the slot's size, the pointer, the gifts taken and the garland's state, and hears which gift is under the pointer.
 */
export interface ChristmasTreeProps {
  /** The gifts already taken: they are not there any more. */
  taken: ReadonlySet<TreeGift>
  /** A gift clicked, with where on the screen. */
  onPick: (gift: TreeGift, at: { x: number; y: number }) => void
}

export function ChristmasTree({ taken, onPick }: ChristmasTreeProps) {
  // the canvas is made by the effect (a canvas handed to a thread is handed once; StrictMode mounts twice): it goes in here
  const markerRef = useRef<HTMLSpanElement>(null)
  const takenRef = useRef(taken)
  const pickRef = useRef(onPick)
  const sendRef = useRef<(message: TreeToRunner) => void>(() => {})
  // why there is no tree: never silent (the exe's tree once failed unseen while the dev page had one); the test build shows it
  const [failure, setFailure] = useState<string | null>(null)
  useEffect(() => {
    takenRef.current = taken
    pickRef.current = onPick
  })

  useEffect(() => {
    const slot = markerRef.current?.parentElement
    if (!slot) return
    const canvas = document.createElement('canvas')
    canvas.className = 'boss-tree-canvas'
    canvas.setAttribute('aria-hidden', 'true')
    slot.prepend(canvas)
    let disposed = false
    const fail = (what: string, message: string) => {
      if (disposed) return
      const text = `${what}: ${message}`
      console.error(`New Year tree: ${text}`)
      canvas.dataset.treeError = text
      setFailure(text)
    }
    let hovered: TreeGift | null = null
    const hover = (gift: TreeGift | null) => {
      hovered = gift
      canvas.style.pointerEvents = gift ? 'auto' : ''
      canvas.style.cursor = gift ? 'pointer' : ''
    }
    const heard = (message: TreeFromRunner) => {
      if (disposed) return
      if (message.type === 'hover') hover(message.gift)
      else fail(message.what, message.message)
    }
    const measure = () => {
      const box = slot.getBoundingClientRect()
      // the screen's own density up to 2: the coin and the LEDX sharp on a high-density screen (owner, 30.11.2026: «четкий»)
      return { width: box.width, height: box.height, pixelRatio: Math.min(2, window.devicePixelRatio || 1) }
    }
    const still = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let seen = true
    let active = isAppActive()

    // the drawing: in its own thread when a canvas can be handed over, on the page otherwise
    let send: (message: TreeToRunner) => void
    let stop: () => void
    const init = (surface: OffscreenCanvas | HTMLCanvasElement): TreeToRunner => ({
      type: 'init', canvas: surface, ...measure(), still, garland: garlandState(), taken: [...takenRef.current], running: seen && active,
      timeOrigin: performance.timeOrigin,
    })
    if (typeof canvas.transferControlToOffscreen === 'function' && typeof Worker === 'function') {
      const worker = new Worker(new URL('./treeWorker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = (event: MessageEvent<TreeFromRunner>) => heard(event.data)
      worker.onerror = (event) => { event.preventDefault(); fail('поток ёлки', event.message || 'не запустился') }
      const offscreen = canvas.transferControlToOffscreen()
      worker.postMessage(init(offscreen), [offscreen])
      send = (message) => worker.postMessage(message)
      stop = () => worker.terminate()
    } else {
      let run: ((message: TreeToRunner) => void) | null = null
      const waiting: TreeToRunner[] = [init(canvas)]
      send = (message) => { if (run) run(message); else waiting.push(message) }
      stop = () => { if (run) run({ type: 'dispose' }); run = null }
      void import('./treeRunner').then(({ createTreeRunner }) => {
        if (disposed) return
        run = createTreeRunner(heard, {
          now: () => performance.now(),
          timeOrigin: performance.timeOrigin,
          frame: (callback) => requestAnimationFrame(callback),
          cancel: (handle) => cancelAnimationFrame(handle),
        })
        for (const message of waiting.splice(0)) run(message)
      }, (error: unknown) => fail('ёлка', error instanceof Error ? error.message : String(error)))
    }
    sendRef.current = send

    // the pointer over the slot, once a frame at most: the thread says which gift is under it; the canvas takes the pointer
    // only over a gift, the rest of the card works as before
    let pending: { x: number; y: number } | null = null
    let pointerFrame = 0
    const move = (event: PointerEvent) => {
      const box = canvas.getBoundingClientRect()
      const inside = event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom
      if (!inside && !hovered && !pending) return
      pending = inside ? { x: event.clientX - box.left, y: event.clientY - box.top } : { x: -1, y: -1 }
      if (!pointerFrame) pointerFrame = requestAnimationFrame(() => {
        pointerFrame = 0
        if (pending) send({ type: 'pointer', ...pending })
        pending = null
      })
    }
    const click = (event: MouseEvent) => {
      if (!hovered) return
      event.stopPropagation()
      event.preventDefault()
      pickRef.current(hovered, { x: event.clientX, y: event.clientY })
    }
    window.addEventListener('pointermove', move, { passive: true })
    canvas.addEventListener('click', click)

    const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(() => send({ type: 'size', ...measure() })) : null
    resize?.observe(slot)
    const tell = () => send({ type: 'running', running: seen && active })
    const view = typeof IntersectionObserver === 'function' ? new IntersectionObserver(([entry]) => { seen = entry?.isIntersecting ?? true; tell() }) : null
    view?.observe(slot)
    const stopActivity = onAppActivityChange((now) => { active = now; tell() })
    const stopGarland = onGarlandChange(() => send({ type: 'garland', garland: garlandState() }))
    return () => {
      disposed = true
      sendRef.current = () => {}
      if (pointerFrame) cancelAnimationFrame(pointerFrame)
      window.removeEventListener('pointermove', move)
      canvas.removeEventListener('click', click)
      resize?.disconnect()
      view?.disconnect()
      stopActivity()
      stopGarland()
      stop()
      canvas.remove()
    }
  }, [])

  // the gifts taken, as they change
  useEffect(() => { sendRef.current({ type: 'taken', taken: [...taken] }) }, [taken])

  return (
    <>
      <span ref={markerRef} hidden />
      {failure && __RAIDOS_TEST_BUILD__ && <p className="boss-tree-failure">Ёлка не загрузилась — {failure}</p>}
    </>
  )
}
