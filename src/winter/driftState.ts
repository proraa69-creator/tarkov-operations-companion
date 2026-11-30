/**
 * How deep the snow on the blocks is in this run of the app (SnowDrifts.tsx), 0–1.6 (a slow block reaches its top at 1.6): kept
 * over the schemes and the pages, so the drifts stay as they were when the page or the scheme changes.
 */
let fill = 0

/** The test build's «Сугробы сразу». */
export const DRIFTS_FULL_EVENT = 'raidos-winter-drifts-full'
export const DRIFTS_MAX = 1.6

export function driftFill() { return fill }

/** `amount` of snow (0–1) fell for `seconds`; `fillSeconds` of the heaviest snow make full drifts. */
export function settleSnow(amount: number, seconds: number, fillSeconds: number) {
  fill = Math.min(DRIFTS_MAX, fill + (amount * seconds) / fillSeconds)
  return fill
}

export function fillDrifts() { fill = DRIFTS_MAX }

/** For the tests. */
export function resetDriftsForTests() { fill = 0 }
