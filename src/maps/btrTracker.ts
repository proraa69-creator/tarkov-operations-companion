import data from '../data/btrRoutes.json'

/**
 * Where the BTR is (owner, 05.12.2026, report 298: «по времени пути от точки до точки мы можем узнать… где сейчас едет БТР или где
 * он стоит»). What is known (scripts/btr-routes-from-spt.py, measured in SPT raids, checked against the owner's live logs):
 *  - the BTR comes in from the map's edge (its route's `enter` point) `spawnSeconds` after the raid begins and drives its route's
 *    stops round and round; it stands at each stop `pauseSeconds` (random), drives at 8 m/s along the game's own roads;
 *  - the game's output log marks each departure (src/import/btrLog.ts), `readySeconds` before it moves; no stop is named, and one
 *    near the player may be missing;
 *  - the player can say where it is: «БТР здесь» at a stop, or on a road by a screenshot (its place and the way the camera looks).
 * The departures' rhythm (each interval is the next road's drive plus a stop) picks the route and the stop; a mark pins them.
 */

export interface BtrStop { ru: string; en: string; x: number; z: number }
interface BtrRoad { length: number; seconds: number; measured: boolean; points: [number, number][] }
export interface BtrRoute { id: string; enter: string; stops: string[]; circles: number }
export interface BtrMapData {
  spawnSeconds: [number, number]
  pauseSeconds: [number, number]
  readySeconds: number
  speed: number
  stops: Record<string, BtrStop>
  routes: BtrRoute[]
  roads: Record<string, BtrRoad>
}

const MAPS = (data as unknown as { maps: Record<string, BtrMapData> }).maps

export const btrMapData = (mapId: string | undefined): BtrMapData | undefined => (mapId ? MAPS[mapId] : undefined)
export const hasBtr = (mapId: string | undefined) => Boolean(btrMapData(mapId))

const order = (a: string, b: string) => Number(a.slice(1)) - Number(b.slice(1))

/** How far a road's drive may be off (s): one measured in SPT raids ±6, one estimated by its length ±12. */
function roadSigma(map: BtrMapData, a: string, b: string) {
  const [lo, hi] = [a, b].sort(order)
  return map.roads[`${lo}-${hi}`]?.measured ? 6 : 12
}

/** The road from `a` to `b`: its drive in seconds and its points in that direction. */
export function btrRoad(map: BtrMapData, a: string, b: string): { seconds: number; points: [number, number][] } | undefined {
  const [lo, hi] = [a, b].sort(order)
  const road = map.roads[`${lo}-${hi}`]
  if (!road) return undefined
  return { seconds: road.seconds, points: lo === a ? road.points : [...road.points].reverse() }
}

/** The point `fraction` (0–1) of the way along a road's points, by distance. */
export function alongRoad(points: readonly [number, number][], fraction: number): { x: number; z: number; heading: number } {
  const lengths = points.slice(1).map((point, index) => Math.hypot(point[0] - points[index]![0], point[1] - points[index]![1]))
  const total = lengths.reduce((sum, length) => sum + length, 0)
  let left = Math.max(0, Math.min(1, fraction)) * total
  for (let index = 0; index < lengths.length; index += 1) {
    const length = lengths[index]!
    const a = points[index]!, b = points[index + 1]!
    if (left <= length || index === lengths.length - 1) {
      const t = length > 0 ? Math.min(1, left / length) : 0
      return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, heading: Math.atan2(b[0] - a[0], b[1] - a[1]) }
    }
    left -= length
  }
  const last = points[points.length - 1]!
  return { x: last[0], z: last[1], heading: 0 }
}

/** What the player said of the BTR: standing at a stop, or on the road from one stop to the next, at a moment (ms). */
export type BtrMark =
  | { at: number; stop: string }
  | { at: number; from: string; to: string; fraction: number }

export type BtrNow =
  | { kind: 'none' }
  /** Not out yet: it comes in between these times (ms). */
  | { kind: 'waiting'; from: number; to: number }
  /** Out (or due), the route not known yet. `last`: the last departure; the next between `nextFrom` and `nextTo`. */
  | { kind: 'unknown'; last?: number; nextFrom?: number; nextTo?: number }
  /** Standing at a stop until between these times (the departure, ms). */
  | { kind: 'stop'; stop: string; departFrom: number; departTo: number; route: string; sure: boolean; x: number; z: number; heading: number }
  /** Driving from a stop to the next, there about `arrive` (ms). */
  | { kind: 'road'; from: string; to: string; arrive: number; route: string; sure: boolean; x: number; z: number; heading: number }

interface Labeled { at: number; stop?: string }

const TOLERANCE = 15
const MISSED_COST = 2.5

/**
 * How far `interval` (s) is from driving roads of `drive` seconds and standing at `stops` stops: 0 when a stop's random length
 * explains it, else the overflow against the roads' own error (`sigma`, s: a measured road ±6 s, one estimated by its length ±12 s).
 */
function legCost(interval: number, drive: number, stops: number, pause: [number, number], sigma: number) {
  const low = drive + stops * pause[0]
  const high = drive + stops * pause[1]
  if (interval >= low && interval <= high) return 0
  const off = interval < low ? low - interval : interval - high
  return (off / sigma) ** 2
}

interface Hypothesis { route: BtrRoute; cost: number; lastIndex: number; lastAt: number }

/**
 * The best routes for the departures seen: each departure given a stop of the route (a stop or two may be skipped when the log
 * missed a departure), the cost of the intervals that do not fit; marks label the departure they belong to.
 */
export function hypotheses(map: BtrMapData, begun: number | undefined, events: readonly Labeled[], lateJoin: boolean): Hypothesis[] {
  const results: Hypothesis[] = []
  for (const route of map.routes) {
    const n = route.stops.length
    const drive = (index: number) => btrRoad(map, route.stops[index % n]!, route.stops[(index + 1) % n]!)?.seconds ?? 60
    const sigma = (index: number) => roadSigma(map, route.stops[index % n]!, route.stops[(index + 1) % n]!)
    const entry = btrRoad(map, route.enter, route.stops[0]!)?.seconds ?? 60
    // cost[j]: the best cost with the latest event at stop index j (the index counts on over the circles: j mod n is the stop)
    let costs = new Map<number, number>()
    const first = events[0]
    for (let start = 0; start < n; start += 1) {
      if (first?.stop && route.stops[start] !== first.stop) continue
      let cost = 0
      if (begun !== undefined && first && !lateJoin) {
        // it cannot have reached this stop yet: the earliest departure from it
        let earliest = begun + (map.spawnSeconds[0] + entry + map.pauseSeconds[0] - map.readySeconds) * 1000
        for (let index = 0; index < start; index += 1) earliest += (drive(index) + map.pauseSeconds[0]) * 1000
        if (first.at < earliest - TOLERANCE * 1000) cost += ((earliest - first.at) / 20000) ** 2
        // a first departure so early that a later stop is impossible favours the first stop
        if (start > 0) cost += 0.5
      }
      costs.set(start, cost)
    }
    for (let m = 1; m < events.length; m += 1) {
      const event = events[m]!
      const interval = (event.at - events[m - 1]!.at) / 1000
      const next = new Map<number, number>()
      for (const [index, cost] of costs) {
        for (let step = 1; step <= 3; step += 1) {
          const target = index + step
          if (event.stop && route.stops[target % n] !== event.stop) continue
          let driveSum = 0, variance = 0
          for (let s = 0; s < step; s += 1) { driveSum += drive(index + s); variance += sigma(index + s) ** 2 }
          const total = cost + legCost(interval, driveSum, step, map.pauseSeconds, Math.sqrt(variance)) + (step - 1) * MISSED_COST
          if (total < (next.get(target) ?? Infinity)) next.set(target, total)
        }
      }
      costs = next
    }
    const last = events[events.length - 1]
    for (const [index, cost] of costs) results.push({ route, cost, lastIndex: index, lastAt: last?.at ?? 0 })
  }
  return results.sort((a, b) => a.cost - b.cost)
}

/** The departures with the marks put in: a mark labels the departure it belongs to, or stands for one. */
export function labeledEvents(map: BtrMapData, departures: readonly number[], marks: readonly BtrMark[], now: number): Labeled[] {
  const events: Labeled[] = departures.map((at) => ({ at }))
  for (const mark of marks) {
    if ('stop' in mark) {
      // standing there: the next departure (within a stop's length) is from it; none yet — one is due within the pause
      const real = events.find((event) => event.at >= mark.at - map.readySeconds * 1000 && event.at <= mark.at + (map.pauseSeconds[1] + TOLERANCE) * 1000)
      if (real) real.stop = mark.stop
      else if (mark.at <= now) events.push({ at: Math.max(mark.at, Math.min(now, mark.at + 60_000)), stop: mark.stop })
    } else {
      const road = btrRoad(map, mark.from, mark.to)
      const left = mark.at - (road?.seconds ?? 60) * mark.fraction * 1000 - map.readySeconds * 1000
      const real = events.find((event) => Math.abs(event.at - left) <= 40_000)
      if (real) real.stop = mark.from
      else events.push({ at: left, stop: mark.from })
    }
  }
  return events.sort((a, b) => a.at - b.at)
}

/** Where the BTR is now, by the raid's beginning, the departures from the log and the player's marks. */
export function btrNow(input: { mapId?: string; begun?: number; departures?: readonly number[]; marks?: readonly BtrMark[]; lateJoin?: boolean; now: number }): BtrNow {
  const map = btrMapData(input.mapId)
  if (!map || input.begun === undefined) return { kind: 'none' }
  const { now, begun } = input
  const events = labeledEvents(map, input.departures ?? [], input.marks ?? [], now)
  if (!events.length) {
    const from = begun + map.spawnSeconds[0] * 1000
    const to = begun + map.spawnSeconds[1] * 1000
    if (!input.lateJoin && now < to) return { kind: 'waiting', from, to }
    return { kind: 'unknown' }
  }
  const ranked = hypotheses(map, begun, events, Boolean(input.lateJoin))
  const best = ranked[0]
  const last = events[events.length - 1]!
  const nextFrom = last.at + (map.pauseSeconds[0] + 20) * 1000
  const nextTo = last.at + (map.pauseSeconds[1] + 180) * 1000
  if (!best) return { kind: 'unknown', last: last.at, nextFrom, nextTo }
  // sure: a mark labelled it, or the other routes and stops fit clearly worse; the same place by every good hypothesis counts too
  const placeOf = (h: Hypothesis) => `${h.route.stops[h.lastIndex % h.route.stops.length]}>${h.route.stops[(h.lastIndex + 1) % h.route.stops.length]}`
  const close = ranked.filter((h) => h.cost <= best.cost + 1.5)
  const agreed = close.every((h) => placeOf(h) === placeOf(best))
  const labeled = events.some((event) => event.stop)
  const sure = labeled || (events.length >= 3 && agreed && best.cost < 3)
  if (!labeled && events.length < 2 && !agreed) return { kind: 'unknown', last: last.at, nextFrom, nextTo }
  return project(map, best, now, sure)
}

/** The best hypothesis carried on to `now`: the road from its last departure, then stops of the mean length. */
function project(map: BtrMapData, h: Hypothesis, now: number, sure: boolean): BtrNow {
  const n = h.route.stops.length
  const meanPause = (map.pauseSeconds[0] + map.pauseSeconds[1]) / 2
  let index = h.lastIndex
  let moving = h.lastAt + map.readySeconds * 1000
  for (let guard = 0; guard < 200; guard += 1) {
    const from = h.route.stops[index % n]!, to = h.route.stops[(index + 1) % n]!
    const road = btrRoad(map, from, to)
    const drive = (road?.seconds ?? 60) * 1000
    const arrive = moving + drive
    const points = road?.points ?? [[map.stops[from]!.x, map.stops[from]!.z], [map.stops[to]!.x, map.stops[to]!.z]] as [number, number][]
    if (now < moving) {
      // about to leave: its nose along the road it takes
      const stop = map.stops[from]!
      return { kind: 'stop', stop: from, departFrom: moving, departTo: moving, route: h.route.id, sure, x: stop.x, z: stop.z, heading: alongRoad(points, 0).heading }
    }
    if (now < arrive) {
      const point = alongRoad(points, (now - moving) / drive)
      return { kind: 'road', from, to, arrive, route: h.route.id, sure, x: point.x, z: point.z, heading: point.heading }
    }
    const departFrom = arrive + map.pauseSeconds[0] * 1000
    const departTo = arrive + map.pauseSeconds[1] * 1000
    // standing at the next stop, its departure not seen yet
    if (now < departTo) {
      const stop = map.stops[to]!
      // come in: its nose the way it came
      return { kind: 'stop', stop: to, departFrom, departTo, route: h.route.id, sure: sure && guard === 0, x: stop.x, z: stop.z, heading: alongRoad(points, 0.999).heading }
    }
    // no departure seen from there: carried on with a stop of the mean length (less sure with each one)
    sure = false
    index += 1
    moving = arrive + meanPause * 1000
  }
  return { kind: 'unknown' }
}

/** The nearest place on the BTR's roads to (x, z): a stop within 25 m, else the road and how far along it, by the camera's way. */
/** `yaw`: degrees, as the screenshot gives the camera (0 = +z, 90 = +x). */
export function markFromPosition(mapId: string | undefined, x: number, z: number, at: number, yaw?: number): BtrMark | undefined {
  const map = btrMapData(mapId)
  if (!map) return undefined
  let bestStop: { id: string; distance: number } | undefined
  for (const [id, stop] of Object.entries(map.stops)) {
    const distance = Math.hypot(stop.x - x, stop.z - z)
    if (!bestStop || distance < bestStop.distance) bestStop = { id, distance }
  }
  if (bestStop && bestStop.distance <= 25) return { at, stop: bestStop.id }
  let best: { a: string; b: string; fraction: number; distance: number; dx: number; dz: number } | undefined
  for (const key of Object.keys(map.roads)) {
    const [a, b] = key.split('-') as [string, string]
    if (!map.stops[a] || !map.stops[b]) continue
    const points = map.roads[key]!.points
    const total = points.slice(1).reduce((sum, point, index) => sum + Math.hypot(point[0] - points[index]![0], point[1] - points[index]![1]), 0)
    let walked = 0
    for (let index = 0; index < points.length - 1; index += 1) {
      const p = points[index]!, q = points[index + 1]!
      const dx = q[0] - p[0], dz = q[1] - p[1]
      const length = Math.hypot(dx, dz)
      const t = length > 0 ? Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[1]) * dz) / (length * length))) : 0
      const distance = Math.hypot(p[0] + dx * t - x, p[1] + dz * t - z)
      if (!best || distance < best.distance) best = { a, b, fraction: total > 0 ? (walked + length * t) / total : 0, distance, dx, dz }
      walked += length
    }
  }
  if (!best || best.distance > 40) return undefined
  // the way it drives: the way the camera looks along the road (the player turns to it as it passes); none — towards the higher stop
  let forward = true
  if (yaw !== undefined) {
    const lx = Math.sin((yaw * Math.PI) / 180), lz = Math.cos((yaw * Math.PI) / 180)
    forward = lx * best.dx + lz * best.dz >= 0
  }
  return forward ? { at, from: best.a, to: best.b, fraction: best.fraction } : { at, from: best.b, to: best.a, fraction: 1 - best.fraction }
}
