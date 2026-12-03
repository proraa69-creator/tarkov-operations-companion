import { parentPort } from 'node:worker_threads'
import { analyzeFrame, inventoryOpen, type FrameStats, type SceneZone } from '../../src/screen/sceneAdapt.js'
import { captureScreenSample } from '../experimental/win32.js'

/**
 * «Подстройка под сцену»: the small copy of the game's screen and its measuring, off the main process' thread. The copy
 * takes ~20 ms (Windows reads the screen back for it); on this thread the app's windows and keys do not wait for it.
 */

export interface SceneJob { rect: { x: number; y: number; width: number; height: number }; zone: SceneZone; pauseInventory: boolean }
export interface SceneResult { stats: FrameStats | null; inventory: boolean; ms: number }

export function measure(job: SceneJob): SceneResult {
  const { rect } = job
  const width = 480, height = Math.max(180, Math.round(width * rect.height / Math.max(1, rect.width)))
  const started = performance.now()
  const shot = captureScreenSample(rect.x, rect.y, rect.width, rect.height, width, height)
  const ms = Math.round((performance.now() - started) * 10) / 10
  if (!shot) return { stats: null, inventory: false, ms }
  const inventory = job.pauseInventory && inventoryOpen(shot.data, shot.width, shot.height)
  return { stats: inventory ? null : analyzeFrame(shot.data, shot.width, shot.height, job.zone), inventory, ms }
}

parentPort?.on('message', (job: SceneJob) => {
  let result: SceneResult
  try { result = measure(job) } catch { result = { stats: null, inventory: false, ms: 0 } }
  parentPort?.postMessage(result)
})
