import { loadFir } from './firModel'
import { framePacer, type GarlandState } from './lights'
import { TreeView, type TreeGift, type TreeSurface } from './treeScene'

/**
 * What runs the tree, told by messages (ChristmasTree.tsx on the page): in its own thread (treeWorker.ts) wherever the
 * browser can hand a canvas over, so its frames come on time whatever the page is busy with; on the page itself otherwise.
 * About 60 frames a second, evenly spaced on any screen (lights.ts framePacer), while it is on screen and the app in front;
 * a frame only on a change for «reduce motion».
 */
export type TreeToRunner =
  | {
    type: 'init'; canvas: TreeSurface; width: number; height: number; pixelRatio: number; still: boolean
    garland: GarlandState; taken: TreeGift[]; running: boolean
    /** The page's performance.timeOrigin: the tree's bulbs blink with the garlands drawn by the page's other threads. */
    timeOrigin: number
  }
  | { type: 'size'; width: number; height: number; pixelRatio: number }
  | { type: 'garland'; garland: GarlandState }
  | { type: 'taken'; taken: TreeGift[] }
  /** On screen and the app in front. */
  | { type: 'running'; running: boolean }
  /** The pointer in the slot, CSS pixels from its corner (-1: gone from it). */
  | { type: 'pointer'; x: number; y: number }
  | { type: 'dispose' }

export type TreeFromRunner =
  | { type: 'hover'; gift: TreeGift | null }
  | { type: 'failed'; what: string; message: string }

export interface RunnerClock {
  now: () => number
  timeOrigin: number
  frame: (callback: (now: number) => void) => number
  cancel: (handle: number) => void
}

export function createTreeRunner(post: (message: TreeFromRunner) => void, clock: RunnerClock) {
  let view: TreeView | null = null
  let running = false
  let still = false
  let frame = 0
  let offset = 0
  let hovered: TreeGift | null = null
  const pace = framePacer(60)
  const pageNow = (now = clock.now()) => now + offset
  const fail = (what: string, error: unknown) => post({ type: 'failed', what, message: error instanceof Error ? error.message : String(error) })
  const redraw = () => { view?.draw(pageNow()) }
  const loop = (now: number) => {
    frame = 0
    if (!view || !running || still) return
    if (pace(now)) view.draw(pageNow(now))
    frame = clock.frame(loop)
  }
  const start = () => { if (!frame && view && running && !still) frame = clock.frame(loop) }
  /** Something changed while no frames run: one frame to show it. */
  const changed = () => { if (still || !running) redraw() }

  return (message: TreeToRunner) => {
    switch (message.type) {
      case 'init': {
        // the page's clock: a thread's own performance.now() starts later
        offset = clock.timeOrigin - message.timeOrigin
        still = message.still
        running = message.running
        try {
          view = new TreeView(message.canvas, { still, onPicture: changed })
        } catch (error) {
          fail('WebGL', error)
          return
        }
        view.setSize(message.width, message.height, message.pixelRatio)
        view.setGarland(message.garland)
        view.setTaken(message.taken)
        loadFir().then((fir) => {
          if (!view) return
          view.show(fir)
          redraw()
          start()
        }, (error: unknown) => fail('fir.bin', error))
        break
      }
      case 'size':
        view?.setSize(message.width, message.height, message.pixelRatio)
        redraw()
        break
      case 'garland':
        view?.setGarland(message.garland)
        changed()
        break
      case 'taken':
        view?.setTaken(message.taken)
        changed()
        break
      case 'running':
        running = message.running
        if (!running && frame) { clock.cancel(frame); frame = 0 }
        start()
        break
      case 'pointer': {
        const gift = view ? view.pick(message.x, message.y) : null
        if (gift !== hovered) {
          hovered = gift
          post({ type: 'hover', gift })
          changed()
        }
        break
      }
      case 'dispose':
        if (frame) clock.cancel(frame)
        frame = 0
        view?.dispose()
        view = null
        break
    }
  }
}
