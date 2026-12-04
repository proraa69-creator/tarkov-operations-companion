import { parseLogTime } from './eftLogTimeline.js'

/**
 * The BTR leaving a stop, as the game's output log tells it (owner, 05.12.2026, report 298: where the BTR is). The game logs no
 * line of its own for the BTR; but each time the BTR gets ready to leave a stop (its BtrReadyToDepartureEvent, sent to every
 * player of the raid) the sound of it is asked of a source the game has switched off, and the game warns:
 *
 *   2026-12-02 23:54:26.742|1.3.5.1.48982|Warn|output|Can not play a disabled audio source
 *   …
 *   Audio.Vehicles.BTR.BtrSoundController:OnReadyToDeparture(BtrReadyToDepartureEvent)
 *
 * Seen in every Woods and Streets raid of the owner's logs (1.3.5), 2.5–4 minutes apart. Near the BTR the source may be on and
 * nothing is logged: a departure may be missing, never one too many. No stop is named.
 */
const RECORD_START = /^\d{4}-\d\d-\d\d /
const DEPARTURE = /BtrSoundController:OnReadyToDeparture/

/** The times (ms) of the BTR's departures in a piece of an output log, in order. */
export function btrDeparturesFromText(text: string): number[] {
  const times: number[] = []
  let at: number | undefined
  for (const line of text.split(/\r?\n/)) {
    if (RECORD_START.test(line)) { at = parseLogTime(line); continue }
    if (at !== undefined && DEPARTURE.test(line)) {
      times.push(at)
      at = undefined
    }
  }
  return times
}

/** One departure per event: the same event's warnings come within a second or two of each other. */
export function distinctDepartures(times: readonly number[], gapMs = 5000): number[] {
  const sorted = [...times].sort((a, b) => a - b)
  return sorted.filter((time, index) => index === 0 || time - sorted[index - 1]! > gapMs)
}
