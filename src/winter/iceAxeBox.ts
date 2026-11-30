/** Where the ice axe of «Лёд» hangs in «Текущие задания» (IceAxe.tsx). */
export interface AxeBox { left: number; top: number; width: number; height: number }
/** The column it hangs in (`left`–`right`), where its head goes and where the end of its grip goes (window CSS px). */
export interface Hang { left: number; right: number; head: number; end: number }

/**
 * The picture's width to its height (ice-axe.webp, 372 × 780: the game's Red Rebel driven into the ice, seen by the one who swung
 * it, turned about its handle as by a wrist turned to the left; round its head the crater of crushed ice, the plates spalled off
 * and the sharp star of cracks, its pick seen dulled through the ice (30.11.2026); scripts/textures/ice_axe_front.py prints its
 * numbers).
 */
const RATIO = 372 / 780
/** Where in the picture its head starts and its grip ends (0–1 of its height, from the top): rows 97 and 774 of 780. */
const HEAD = 97 / 780
const END = 774 / 780
/** px: the picture at its largest (it is 780 tall), and the least it is worth showing at. */
const MAX_HEIGHT = 460
const MIN_HEIGHT = 120

/**
 * The axe hanging in its column (owner, 26.11.2026, his picture: «в таком положении он должен быть всегда»): its head at `head`,
 * the end of its grip at `end`, as large as that takes; narrower than that (or larger than the picture), it is smaller and keeps
 * the end of its grip where it is. In the column's middle; null when it would be too small.
 */
export function hangingAxe(hang: Hang): AxeBox | null {
  const width = hang.right - hang.left
  const h = Math.min(MAX_HEIGHT, (hang.end - hang.head) / (END - HEAD), width / RATIO)
  if (!(h >= MIN_HEIGHT)) return null
  const w = h * RATIO
  return { left: hang.left + (width - w) / 2, top: hang.end - END * h, width: w, height: h }
}

/** Where its head and the end of its grip are in a box `hangingAxe` gave (for the tests and the checks). */
export const headOf = (box: AxeBox) => box.top + HEAD * box.height
export const endOf = (box: AxeBox) => box.top + END * box.height
