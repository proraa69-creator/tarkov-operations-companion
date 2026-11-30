import { useEffect, useRef, type RefObject } from 'react'
import { isAppActive, onAppActivityChange } from '../app/appActivity'
import { framePacer } from '../newYear/lights'
import { backCovered, effectsLevel, glassStyle } from './effectsBudget'
import { Snowfall, type Ctx2D } from './snow'
import type { SnowLanded, SnowMessage } from './snowWorker'
import { connectSnow, currentCatchers, landed, type Landing } from './snowLink'
import { snowAmount, type SnowKind } from './winter'
import { snowSwell } from './wind'

/** The snow falling now: its kind's, thicker and thinner at random as the time goes (wind.ts; owner, 27.11.2026: «где-то снег
 *  интенсивнее шел, где-то меньше его было»). The diamond dust hangs evenly. */
const falling = (kind: SnowKind) => (kind === 'dust' || kind === 'none' ? snowAmount(kind) : snowAmount(kind) * snowSwell(Date.now()))

/** The share of the flakes at each quality level (effectsBudget.ts). */
const LEVEL_SHARE = [1, 0.6, 0.35] as const

/**
 * The snow (snow.ts) on two canvases: the far and middle flakes behind the page, a few near out-of-focus ones over it.
 * The amount follows the kind: steady for «Новогодняя», a few flakes for «Северное сияние», random spells by day in
 * «Смена дня и ночи» (winter.ts snowSpell). Sleeps while the window is not in use and while nothing falls.
 *
 * Smooth (owner, 26.11.2026: «как будто снег тормозит фризы снега и анимаций всех. Сделай, чтобы все было работало плавно»):
 * the flakes fall and are drawn in a thread of their own (snowWorker.ts) at 60 frames a second, so nothing the page does —
 * a scroll, a long list, a render — makes them stop; the page only tells it what falls and when to rest. Where a canvas
 * cannot be handed to a thread, the page draws them itself.
 */
export function SnowFall({ kind }: { kind: SnowKind }) {
  const host = useRef<HTMLDivElement>(null)
  const kindRef = useRef(kind)
  useEffect(() => { kindRef.current = kind }, [kind])

  useEffect(() => {
    const parent = host.current
    if (!parent) return
    // made here, not by React: a canvas handed to a thread is the thread's for good, a remount needs new ones
    const back = canvasOf('winter-snow-back')
    const front = canvasOf('winter-snow-front')
    parent.append(back, front)
    const stop = snowInThread(back, front, kindRef) ?? snowOnPage(back, front, kindRef)
    return () => { stop(); back.remove(); front.remove() }
  }, [])

  return <div ref={host} className="winter-snow" />
}

function canvasOf(className: string) {
  const canvas = document.createElement('canvas')
  canvas.className = className
  canvas.setAttribute('aria-hidden', 'true')
  return canvas
}

/** What the thread needs to know, a second at a time and at once when the window is put aside or taken up again. */
function stateOf(kind: SnowKind): SnowMessage {
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false
  return { type: 'state', kind, target: falling(kind), run: isAppActive() && !reduced, drawBack: !backCovered(), glass: glassStyle(), share: LEVEL_SHARE[effectsLevel()] }
}

function snowInThread(back: HTMLCanvasElement, front: HTMLCanvasElement, kindRef: RefObject<SnowKind>): (() => void) | null {
  if (typeof Worker !== 'function' || typeof back.transferControlToOffscreen !== 'function') return null
  let worker: Worker
  try {
    worker = new Worker(new URL('./snowWorker.ts', import.meta.url), { type: 'module' })
    const offBack = back.transferControlToOffscreen()
    const offFront = front.transferControlToOffscreen()
    const kind = kindRef.current
    const init: SnowMessage = { type: 'init', back: offBack, front: offFront, width: window.innerWidth, height: window.innerHeight, kind, target: falling(kind) }
    worker.postMessage(init, [offBack, offFront])
  } catch {
    return null
  }
  const post = () => worker.postMessage(stateOf(kindRef.current))
  post()
  // the blocks' tops the near flakes land on, and the flakes that landed (SnowDrifts.tsx)
  const disconnect = connectSnow((catchers) => worker.postMessage({ type: 'catchers', catchers } satisfies SnowMessage))
  worker.onmessage = (event: MessageEvent<SnowLanded>) => { if (event.data?.type === 'landed') landed(event.data.landings) }
  // the spells start and stop by the clock, a map may cover the page, the style may change: told every second
  const timer = window.setInterval(post, 1000)
  const off = onAppActivityChange(post)
  const onResize = () => worker.postMessage({ type: 'resize', width: window.innerWidth, height: window.innerHeight } satisfies SnowMessage)
  window.addEventListener('resize', onResize)
  return () => {
    window.clearInterval(timer)
    off()
    disconnect()
    window.removeEventListener('resize', onResize)
    worker.terminate()
  }
}

/** The same snow drawn by the page itself (where a canvas cannot go to a thread). */
function snowOnPage(backCanvas: HTMLCanvasElement, frontCanvas: HTMLCanvasElement, kindRef: RefObject<SnowKind>) {
  const snow = new Snowfall(1)
  const backCtx = backCanvas.getContext('2d') as Ctx2D | null
  const frontCtx = frontCanvas.getContext('2d') as Ctx2D | null
  if (!backCtx || !frontCtx) return () => {}
  let frame = 0
  let last = 0
  let amount = falling(kindRef.current)
  let backTurn = false
  const size = () => {
    for (const canvas of [backCanvas, frontCanvas]) {
      canvas.width = Math.ceil(window.innerWidth)
      canvas.height = Math.ceil(window.innerHeight)
    }
    snow.resize(window.innerWidth, window.innerHeight)
  }
  const clear = (ctx: Ctx2D) => { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height) }
  const paint = (drawBack: boolean) => {
    if (drawBack) { clear(backCtx); snow.draw(backCtx, 'back', kindRef.current) }
    clear(frontCtx)
    snow.draw(frontCtx, 'front', kindRef.current)
  }
  // even frames on any screen, as in the snow's own thread (snowWorker.ts)
  const evenSnow = framePacer(60)
  const evenDust = framePacer(30)
  const tick = (now: number) => {
    frame = requestAnimationFrame(tick)
    const kind = kindRef.current
    const snowFrame = evenSnow(now)
    const dustFrame = evenDust(now)
    if (!(kind === 'dust' ? dustFrame : snowFrame)) return
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60
    last = now
    const target = falling(kind)
    amount += (target - amount) * Math.min(1, dt / 6)
    const caught: Landing[] = []
    const catchers = currentCatchers()
    const land = (x: number, fromY: number, toY: number, size: number) => {
      const top = catchers.find((catcher) => x >= catcher.left && x <= catcher.right && fromY < catcher.top && toY >= catcher.top)
      if (top) caught.push([top.id, (x - top.left) / Math.max(1, top.right - top.left), size])
      return Boolean(top)
    }
    snow.step(dt, amount < 0.01 && target === 0 ? 0 : amount * LEVEL_SHARE[effectsLevel()], kind, catchers.length ? land : undefined)
    landed(caught)
    backTurn = !backTurn
    paint(!backCovered(now) && (!glassStyle() || backTurn))
    if (snow.empty && target === 0) { cancelAnimationFrame(frame); frame = 0; paint(true) }
  }
  const sync = () => {
    const state = stateOf(kindRef.current) as Extract<SnowMessage, { type: 'state' }>
    const run = state.run && (state.target > 0 || !snow.empty)
    if (run && !frame) { last = 0; frame = requestAnimationFrame(tick) }
    else if (!run && frame) { cancelAnimationFrame(frame); frame = 0 }
  }
  size()
  sync()
  const off = onAppActivityChange(sync)
  window.addEventListener('resize', size)
  const timer = window.setInterval(sync, 4000)
  return () => {
    off()
    window.clearInterval(timer)
    window.removeEventListener('resize', size)
    if (frame) cancelAnimationFrame(frame)
  }
}
