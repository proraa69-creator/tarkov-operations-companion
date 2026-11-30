import { createTreeRunner, type TreeFromRunner, type TreeToRunner } from './treeRunner'

/**
 * The tree's own thread (owner, 26.11.2026: «Сделай, чтобы все было плавно»): three.js draws on the canvas the page handed
 * over (OffscreenCanvas), at its own frames, so nothing the page does holds them up and the tree costs the page nothing.
 * Works in the packaged app under its strict policy (worker-src 'self'; checked from an asar in Electron 44).
 */
interface TreeThread {
  onmessage: ((event: MessageEvent<TreeToRunner>) => void) | null
  postMessage: (message: TreeFromRunner) => void
  requestAnimationFrame: (callback: (now: number) => void) => number
  cancelAnimationFrame: (handle: number) => void
  close: () => void
}
const thread = self as unknown as TreeThread

const run = createTreeRunner((message) => thread.postMessage(message), {
  now: () => performance.now(),
  timeOrigin: performance.timeOrigin,
  frame: (callback) => thread.requestAnimationFrame(callback),
  cancel: (handle) => thread.cancelAnimationFrame(handle),
})

thread.onmessage = (event) => {
  run(event.data)
  if (event.data.type === 'dispose') thread.close()
}
