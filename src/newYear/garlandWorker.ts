import { createGarlandRunner, type GarlandToRunner } from './garlandRunner'

/**
 * The garlands' own thread (owner, 26.11.2026: «Сделай, чтобы все было плавно»): the top bar's, the menu's and the hovered
 * buttons' canvases handed over by the page (OffscreenCanvas), drawn at their own frames, so nothing the page does holds the
 * bulbs up and they cost the page nothing.
 */
interface GarlandThread {
  onmessage: ((event: MessageEvent<GarlandToRunner>) => void) | null
  requestAnimationFrame: (callback: (now: number) => void) => number
  cancelAnimationFrame: (handle: number) => void
  close: () => void
}
const thread = self as unknown as GarlandThread

const run = createGarlandRunner({
  now: () => performance.now(),
  timeOrigin: performance.timeOrigin,
  frame: (callback) => thread.requestAnimationFrame(callback),
  cancel: (handle) => thread.cancelAnimationFrame(handle),
})

thread.onmessage = (event) => {
  run(event.data)
  if (event.data.type === 'dispose') thread.close()
}
