import { describe, expect, it } from 'vitest'
import { btrDeparturesFromText, distinctDepartures } from '../import/btrLog'
import { btrMapData, btrNow, btrRoad, markFromPosition } from './btrTracker'

const BEGUN = Date.UTC(2026, 11, 2, 16, 48, 25)
const at = (minutes: number, seconds: number) => BEGUN + (minutes * 60 + seconds) * 1000

describe('the BTR from the game\'s output log (owner, 05.12.2026, report 298)', () => {
  it('reads each departure as the time of its warning; the stack lines have none', () => {
    const text = [
      '2026-12-02 23:54:26.742|1.3.5.1.48982|Warn|output|Can not play a disabled audio source',
      'Audio.ReverbSubsystem.ReverbSimpleSource:StartScheduledPlayback(Double, AudioClip, AudioClip)',
      'BetterSource:PlayScheduled(Double, AudioClip, AudioClip, Single, Boolean)',
      'Audio.Vehicles.BTR.BtrSoundController:OnReadyToDeparture(BtrReadyToDepartureEvent)',
      'EFT.GlobalEvents.GlobalEventsController:OnBaseEventInvoked(Type, BaseEvent)',
      '',
      '2026-12-02 23:55:00.000|1.3.5.1.48982|Warn|output|Can not play a disabled audio source',
      'Audio.Vehicles.SomethingElse:OnSound()',
    ].join('\n')
    const times = btrDeparturesFromText(text)
    expect(times).toHaveLength(1)
    expect(new Date(times[0]!).getSeconds()).toBe(26)
    expect(distinctDepartures([5000, 1000, 2000, 400_000])).toEqual([1000, 400_000])
  })
})

describe('where the BTR is', () => {
  it('waits out its spawn window first (Woods: 3–6 minutes after the raid begins)', () => {
    const state = btrNow({ mapId: 'woods', begun: BEGUN, now: at(1, 0) })
    expect(state).toEqual({ kind: 'waiting', from: at(3, 0), to: at(6, 0) })
    expect(btrNow({ mapId: 'customs', begun: BEGUN, now: at(1, 0) }).kind).toBe('none')
  })

  it('the owner\'s live Woods raid of 02.12.2026: its eight departures are RouteSeven, the last from the Emercom base', () => {
    const departures = [at(6, 0), at(8, 53), at(12, 23), at(15, 8), at(19, 18), at(22, 22), at(26, 37), at(29, 55)]
    const state = btrNow({ mapId: 'woods', begun: BEGUN, departures, now: at(30, 30) })
    expect(state).toMatchObject({ kind: 'road', from: 'p6', to: 'p5', route: 'RouteSeven', sure: true })
    // two departures only: the stop is not known yet unless every fitting route agrees
    const early = btrNow({ mapId: 'woods', begun: BEGUN, departures: departures.slice(0, 1), now: at(6, 30) })
    expect(early.kind === 'unknown' || (early.kind === 'road' && !early.sure)).toBe(true)
  })

  it('the SPT raid of 05.12.2026: KPP USEC, sawmill, bunker, village, depot — the depot\'s next road is to the old sawmill', () => {
    // where it started to move (s), minus the 15 s the game warns before
    const moved = [553.6, 725.3, 933.6, 1133.8, 1402.9]
    const departures = moved.map((s) => BEGUN + (s - 15) * 1000)
    const state = btrNow({ mapId: 'woods', begun: BEGUN, departures, now: BEGUN + 1420 * 1000 })
    expect(state).toMatchObject({ kind: 'road', from: 'p8', to: 'p7', route: 'RouteSeven' })
  })

  it('a mark pins the stop: «БТР здесь» at the sawmill, then its departure', () => {
    const departures = [at(10, 0)]
    const state = btrNow({ mapId: 'woods', begun: BEGUN, departures, marks: [{ at: at(9, 0), stop: 'p4' }], lateJoin: true, now: at(10, 20) })
    expect(state).toMatchObject({ kind: 'road', from: 'p4', sure: true })
    // standing there now, no departure yet
    const standing = btrNow({ mapId: 'woods', begun: BEGUN, marks: [{ at: at(9, 0), stop: 'p4' }], lateJoin: true, now: at(9, 5) })
    expect(standing).toMatchObject({ kind: 'stop', stop: 'p4' })
  })

  it('a screenshot by the road: the nearest stop, or the road and the way the camera looks', () => {
    const woods = btrMapData('woods')!
    const stop = woods.stops.p4!
    expect(markFromPosition('woods', stop.x + 5, stop.z - 5, 1)).toEqual({ at: 1, stop: 'p4' })
    const road = btrRoad(woods, 'p4', 'p1')!
    const middle = road.points[Math.floor(road.points.length / 2)]!
    const next = road.points[Math.floor(road.points.length / 2) + 1]!
    const yaw = (Math.atan2(next[0] - middle[0], next[1] - middle[1]) * 180) / Math.PI
    const forward = markFromPosition('woods', middle[0], middle[1], 2, yaw)
    expect(forward).toMatchObject({ from: 'p4', to: 'p1' })
    const back = markFromPosition('woods', middle[0], middle[1], 2, yaw + 180)
    expect(back).toMatchObject({ from: 'p1', to: 'p4' })
    expect(markFromPosition('woods', 5000, 5000, 3)).toBeUndefined()
  })
})
