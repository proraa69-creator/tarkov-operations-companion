/**
 * The snow in a thread of its own (owner, 26.11.2026: «как будто снег тормозит фризы снега и анимаций всех. Сделай, чтобы все
 * было работало плавно»): the flakes of snow.ts fall and are drawn here, on the two canvases the page handed over
 * (OffscreenCanvas), at 60 frames a second, whatever the page's own thread is busy with — a long render, a scroll, a big
 * list. The page (SnowFall.tsx) only tells it what falls, how hard, and when to rest.
 */
import { framePacer } from '../newYear/lights'
import { Snowfall, type Ctx2D } from './snow'
import type { Catcher, Landing } from './snowLink'
import type { SnowKind } from './winter'

export interface SnowInit { type: 'init'; back: OffscreenCanvas; front: OffscreenCanvas; width: number; height: number; kind: SnowKind; target: number }
/** `run`: the window is in use; `drawBack`: no map covers the page; `glass`: the far layer every other frame; `share`: of the flakes. */
export interface SnowState { type: 'state'; kind: SnowKind; target: number; run: boolean; drawBack: boolean; glass: boolean; share: number }
export interface SnowResize { type: 'resize'; width: number; height: number }
/** The blocks' tops a near flake lands on (SnowDrifts.tsx, through snowLink.ts). */
export interface SnowCatchers { type: 'catchers'; catchers: Catcher[] }
export type SnowMessage = SnowInit | SnowState | SnowResize | SnowCatchers
/** From the thread: the flakes that landed since the last word. */
export interface SnowLanded { type: 'landed'; landings: Landing[] }

/**
 * Even frames on any screen (newYear/lights.ts framePacer): every refresh at 60 Hz, every second one at 120–144 Hz (72 a
 * second on the owner's 144 Hz screen), every third at 165 Hz — never by the clock alone, which on a 144 Hz screen puts
 * frames now two, now three refreshes apart and the snow stutters. The dust glitters at half that.
 */
const evenSnow = framePacer(60)
const evenDust = framePacer(30)

interface Scope {
  onmessage: ((event: MessageEvent<SnowMessage>) => void) | null
  postMessage: (message: SnowLanded) => void
  requestAnimationFrame: (callback: (now: number) => void) => number
  cancelAnimationFrame: (id: number) => void
}
const scope = self as unknown as Scope

let snow: Snowfall | null = null
let back: Ctx2D | null = null
let front: Ctx2D | null = null
let state: SnowState = { type: 'state', kind: 'none', target: 0, run: false, drawBack: true, glass: false, share: 1 }
let amount = 0
let frame = 0
let last = 0
let backTurn = false
let backShown = true
let catchers: Catcher[] = []
let landings: Landing[] = []
let toldAt = 0

/** A near flake that crossed a block's top line over its flat stretch lands there. */
function land(x: number, fromY: number, toY: number, size: number) {
  for (const catcher of catchers) {
    if (x < catcher.left || x > catcher.right || fromY >= catcher.top || toY < catcher.top) continue
    landings.push([catcher.id, (x - catcher.left) / Math.max(1, catcher.right - catcher.left), size])
    return true
  }
  return false
}

const clear = (ctx: Ctx2D) => {
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
}

function paint(drawBack: boolean) {
  if (!snow || !back || !front) return
  if (drawBack) {
    clear(back)
    snow.draw(back, 'back', state.kind)
    backShown = true
  } else if (backShown && !state.drawBack) {
    // behind a map the far flakes are not seen: the canvas is left empty
    clear(back)
    backShown = false
  }
  clear(front)
  snow.draw(front, 'front', state.kind)
}

function stop() {
  if (frame) scope.cancelAnimationFrame(frame)
  frame = 0
}

function tick(now: number) {
  frame = scope.requestAnimationFrame(tick)
  if (!snow) return
  // both pacers see every refresh, so each knows the screen's rate
  const snowFrame = evenSnow(now)
  const dustFrame = evenDust(now)
  if (!(state.kind === 'dust' ? dustFrame : snowFrame)) return
  const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60
  last = now
  // the amount slides, so a spell starts and stops over half a minute
  amount += (state.target - amount) * Math.min(1, dt / 6)
  snow.step(dt, amount < 0.01 && state.target === 0 ? 0 : amount * state.share, state.kind, catchers.length ? land : undefined)
  // the landed flakes go to the page five times a second
  if (landings.length && now - toldAt > 200) { scope.postMessage({ type: 'landed', landings }); landings = []; toldAt = now }
  backTurn = !backTurn
  paint(state.drawBack && (!state.glass || backTurn))
  if (snow.empty && state.target === 0) { stop(); paint(true) }
}

function sync() {
  const run = state.run && Boolean(snow) && (state.target > 0 || !snow!.empty)
  if (run && !frame) { last = 0; frame = scope.requestAnimationFrame(tick) }
  else if (!run && frame) stop()
}

function resize(width: number, height: number) {
  if (!snow || !back || !front) return
  for (const ctx of [back, front]) {
    ctx.canvas.width = Math.max(1, Math.ceil(width))
    ctx.canvas.height = Math.max(1, Math.ceil(height))
  }
  snow.resize(width, height)
}

scope.onmessage = (event) => {
  const message = event.data
  if (message.type === 'init') {
    snow = new Snowfall(1)
    back = message.back.getContext('2d') as unknown as Ctx2D
    front = message.front.getContext('2d') as unknown as Ctx2D
    resize(message.width, message.height)
    state = { ...state, kind: message.kind, target: message.target }
    // it has been snowing before the scheme came on: start at the amount of now
    amount = message.target
  } else if (message.type === 'state') {
    state = message
  } else if (message.type === 'resize') {
    resize(message.width, message.height)
  } else if (message.type === 'catchers') {
    catchers = message.catchers
  }
  sync()
}
