/**
 * Between the falling snow (SnowFall.tsx and its thread, snowWorker.ts) and the snow lying on the blocks (SnowDrifts.tsx): the
 * blocks' tops a near flake can land on, and the flakes that landed (owner, 26.11.2026: «хлопья… которые летят за блоком… не
 * попадают на блок… А те, которые летят по переднему плану, они попадают»).
 */

/** A block's top that catches near flakes: its flat stretch and its line, in window CSS px. */
export interface Catcher { id: number; left: number; right: number; top: number }
/** A flake landed on block `id`, `at` 0–1 along its flat stretch, of `size` px. */
export type Landing = [id: number, at: number, size: number]

let catchers: Catcher[] = []
let toSnow: ((catchers: Catcher[]) => void) | null = null
let onLanding: ((landings: Landing[]) => void) | null = null

/** The falling snow listens for the tops (and gets the latest at once). */
export function connectSnow(post: (catchers: Catcher[]) => void) {
  toSnow = post
  post(catchers)
  return () => { if (toSnow === post) toSnow = null }
}

/** The lying snow tells where the tops are now (after a layout change or a scroll). */
export function publishCatchers(next: Catcher[]) {
  catchers = next
  toSnow?.(next)
}

export function currentCatchers() { return catchers }

/** The lying snow hears of the flakes that landed. */
export function listenLandings(handler: (landings: Landing[]) => void) {
  onLanding = handler
  return () => { if (onLanding === handler) onLanding = null }
}

export function landed(landings: Landing[]) {
  if (landings.length) onLanding?.(landings)
}

/* ---------- the thaw's drops and the lying snow (icicles/engine.ts → SnowDrifts.tsx; owner, 26.11.2026: «Эта вода должна
   растворять снег. Типа, если под сосулькой есть снег, то вода капает, и снег тает») ---------- */

let depthOf: ((x: number, top: number) => number) | null = null
let onMelt: ((x: number, top: number) => void) | null = null
let onDent: ((x: number, top: number, size: number) => void) | null = null

/**
 * The lying snow tells how deep it lies at a point of a block's top, and hears of the drops that fell on it and of the ice that
 * struck it.
 */
export function connectThaw(depth: (x: number, top: number) => number, melt: (x: number, top: number) => void, dent?: (x: number, top: number, size: number) => void) {
  depthOf = depth
  onMelt = melt
  onDent = dent ?? null
  return () => { if (depthOf === depth) { depthOf = null; onMelt = null; onDent = null } }
}

/** px of snow lying at `x` on the block whose top line is at `top` (window CSS px); 0 where none lies. */
export function snowDepth(x: number, top: number) { return depthOf?.(x, top) ?? 0 }

/** A drop fell at `x` on the block whose top line is at `top`: the snow lying there melts a little. */
export function meltSnow(x: number, top: number) { onMelt?.(x, top) }

/** Ice struck the block whose top line is at `top`, at `x`, as hard as `size` (0–1.6): the snow there is pressed in a little. */
export function dentSnow(x: number, top: number, size: number) { onDent?.(x, top, size) }

/** For the tests. */
export function resetSnowLink() { catchers = []; toSnow = null; onLanding = null; depthOf = null; onMelt = null; onDent = null }
