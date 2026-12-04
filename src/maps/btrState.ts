import { useEffect, useState, useSyncExternalStore } from 'react'
import { raidRunning, useRaidState } from '../app/useRaidState'
import { canonicalMapId } from '../data/mapIds'
import { btrMapData, btrNow, type BtrMark, type BtrNow } from './btrTracker'

/**
 * The player's marks of the BTR in the current raid («БТР здесь», «БТР рядом со мной»): kept for that raid only (its start time),
 * in memory — a new raid starts without them.
 */
let marks: { raid: number; list: BtrMark[] } = { raid: 0, list: [] }
const listeners = new Set<() => void>()
const notify = () => { for (const listener of listeners) listener() }

export function addBtrMark(raid: number, mark: BtrMark) {
  marks = { raid, list: [...(marks.raid === raid ? marks.list : []), mark] }
  notify()
}

export function clearBtrMarks() {
  marks = { raid: 0, list: [] }
  notify()
}

function useMarks(raid: number | undefined): BtrMark[] {
  const value = useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener) } }, () => marks)
  return raid !== undefined && value.raid === raid ? value.list : NONE
}
const NONE: BtrMark[] = []

function useNow(interval = 1000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), interval)
    return () => window.clearInterval(timer)
  }, [interval])
  return now
}

export interface BtrLive {
  /** The raid's map when it has a BTR and a raid runs on it. */
  mapId?: string
  /** The raid's key for the marks (its start). */
  raid?: number
  now: number
  state: BtrNow
}

/** The BTR of the current raid (desktop app: the game's logs), once a second. */
export function useBtrLive(): BtrLive {
  const now = useNow(1000)
  const raidState = useRaidState()
  const running = raidState ? raidRunning(raidState, now) : false
  const mapId = running && raidState?.location ? canonicalMapId(raidState.location) : undefined
  const withBtr = mapId && btrMapData(mapId) ? mapId : undefined
  const raid = running ? raidState?.since : undefined
  const list = useMarks(raid)
  if (!withBtr || !raidState) return { now, state: { kind: 'none' } }
  // a Scav joins a raid already running: the BTR's time from the raid's start is not the player's
  const state = btrNow({ mapId: withBtr, begun: raidState.begun ?? raidState.since, departures: raidState.btrDepartures, marks: list, lateJoin: raidState.side === 'savage', now })
  return { mapId: withBtr, raid, now, state }
}
