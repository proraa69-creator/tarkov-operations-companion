/**
 * A block's top corners' radii (px), as drawn. Reading them (getComputedStyle) makes the browser work out the styles again, so
 * they are kept per block a few seconds: the snow and the ice look at the blocks often, the corners hardly ever change.
 */
const kept = new WeakMap<Element, { left: number; right: number; at: number }>()
const KEEP_MS = 5000

export function cornersOf(block: Element, now = performance.now()) {
  const was = kept.get(block)
  if (was && now - was.at < KEEP_MS) return was
  const look = getComputedStyle(block)
  const next = { left: parseFloat(look.borderTopLeftRadius) || 0, right: parseFloat(look.borderTopRightRadius) || 0, at: now }
  kept.set(block, next)
  return next
}
