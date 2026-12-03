import { parentPort } from 'node:worker_threads'
import { analyzeFrame, GRID_ROWS, INVENTORY_ROWS, inventoryFrom, inventoryOpen, type FrameStats, type SceneZone } from '../../src/screen/sceneAdapt.js'
import { captureScreenSample } from '../experimental/win32.js'
import { DxgiSampler } from './dxgiCapture.js'

/**
 * «Подстройка под сцену»: the game's frame and its measuring, off the main process' thread. Through DXGI duplication
 * (dxgiCapture.ts: a fraction of a millisecond, nothing waits for the compositor); GDI only where duplication does not
 * work (a turned monitor, a remote session), as before.
 *
 * It runs in a process of its own (Electron's utility process, owner 03.12.2026: the app crashed while a preset was
 * switched): the copy goes through the graphics driver, and a failure there must never take the app, and the screen it
 * changed, down with it. A worker thread where no utility process exists.
 */

export interface SceneJob { rect: { x: number; y: number; width: number; height: number }; zone: SceneZone; pauseInventory: boolean }
/** `same`: the screen did not change since the last look (the previous answer stands). */
export interface SceneResult { stats: FrameStats | null; inventory: boolean; ms: number; same?: boolean; via?: 'dxgi' | 'gdi' }

const COLUMNS = 480
const ROWS = [...GRID_ROWS, ...INVENTORY_ROWS]
const sampler = new DxgiSampler()
let idle: NodeJS.Timeout | null = null

function viaDxgi(job: SceneJob, started: number): SceneResult | null {
  const answer = sampler.sample(job.rect, ROWS, COLUMNS)
  const ms = Math.round((performance.now() - started) * 100) / 100
  if (answer === 'same') return { stats: null, inventory: false, ms, same: true, via: 'dxgi' }
  if (!answer) return null
  const grid = answer.data.subarray(0, COLUMNS * GRID_ROWS.length * 4)
  const inventory = job.pauseInventory && inventoryFrom((x, y) => {
    // the nearest of the inventory's rows
    let best = 0
    INVENTORY_ROWS.forEach((row, index) => { if (Math.abs(row - y) < Math.abs(INVENTORY_ROWS[best]! - y)) best = index })
    const at = ((GRID_ROWS.length + best) * COLUMNS + Math.min(COLUMNS - 1, Math.max(0, Math.floor(x * COLUMNS)))) * 4
    return [answer.data[at + 2]! / 255, answer.data[at + 1]! / 255, answer.data[at]! / 255]
  })
  return { stats: inventory ? null : analyzeFrame(grid, COLUMNS, GRID_ROWS.length, job.zone), inventory, ms, via: 'dxgi' }
}

function viaGdi(job: SceneJob, started: number): SceneResult {
  const { rect } = job
  const width = 480, height = Math.max(180, Math.round(width * rect.height / Math.max(1, rect.width)))
  const shot = captureScreenSample(rect.x, rect.y, rect.width, rect.height, width, height)
  const ms = Math.round((performance.now() - started) * 10) / 10
  if (!shot) return { stats: null, inventory: false, ms, via: 'gdi' }
  const inventory = job.pauseInventory && inventoryOpen(shot.data, shot.width, shot.height)
  return { stats: inventory ? null : analyzeFrame(shot.data, shot.width, shot.height, job.zone), inventory, ms, via: 'gdi' }
}

export function measure(job: SceneJob): SceneResult {
  const started = performance.now()
  // the duplication is let go when nobody asks for a while (out of a raid, the preset off)
  if (idle) clearTimeout(idle)
  idle = setTimeout(() => sampler.close(), 5000)
  idle.unref?.()
  return viaDxgi(job, started) ?? viaGdi(job, started)
}

function answer(job: SceneJob): SceneResult {
  try { return measure(job) } catch { return { stats: null, inventory: false, ms: 0 } }
}

/** Electron's utility process: its port to the app. */
const utility = (process as unknown as { parentPort?: { on: (event: 'message', listener: (message: { data: SceneJob }) => void) => void; postMessage: (value: unknown) => void } }).parentPort
if (utility) utility.on('message', (message) => utility.postMessage(answer(message.data)))
else parentPort?.on('message', (job: SceneJob) => parentPort?.postMessage(answer(job)))
