import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { BUILT_IN_PRESETS, screenTables } from '../../src/screen/screenCurve'
import { buildProfile, LUT_SIZE, nitsToPq, pqToNits, profileLut, saturationMatrix } from './mhc2'
import { haldLut, LUT_IMAGE, obsAuthentication } from './obs'
import { bankName, presetBank, setupScript } from './colorProfiles'

const preset = screenTables(BUILT_IN_PRESETS.find((entry) => entry.id === 'builtin-daylight')!)

describe('HDR profiles (owner, 03.12.2026)', () => {
  it('PQ goes there and back', () => {
    for (const nits of [0.1, 80, 203, 1000, 4000]) expect(pqToNits(nitsToPq(nits))).toBeCloseTo(nits, nits < 1 ? 3 : 0)
  })

  it('a valid ICC v4.3 display profile with the MHC2 tag and its MD5 id', () => {
    const file = buildProfile(preset, { hdr: true, sdrWhiteNits: 240, vibrance: 60, description: 'Raid OS HDR #47' })
    expect(file.readUInt32BE(0)).toBe(file.length)
    expect(file.toString('latin1', 36, 40)).toBe('acsp')
    expect(file.toString('latin1', 12, 16)).toBe('mntr')
    const tags = file.readUInt32BE(128)
    const names = Array.from({ length: tags }, (_, index) => file.toString('latin1', 132 + index * 12, 136 + index * 12))
    expect(names).toContain('MHC2')
    const id = Buffer.from(file.subarray(84, 100))
    const zeroed = Buffer.from(file)
    zeroed.fill(0, 84, 100)
    expect(createHash('md5').update(zeroed).digest().equals(id)).toBe(true)
    const at = names.indexOf('MHC2')
    const mhc2 = file.readUInt32BE(136 + at * 12)
    expect(file.toString('latin1', mhc2, mhc2 + 4)).toBe('MHC2')
    expect(file.readUInt32BE(mhc2 + 8)).toBe(LUT_SIZE)
  })

  it('in HDR the SDR range follows the preset and the highlights keep their HDR', () => {
    const lut = profileLut(preset.g, true, 200)
    for (let index = 1; index < LUT_SIZE; index += 1) expect(lut[index]!).toBeGreaterThanOrEqual(lut[index - 1]!)
    // a dark tone (2 nits) is lifted
    const dark = Math.round(nitsToPq(2) * (LUT_SIZE - 1))
    expect(lut[dark]!).toBeGreaterThan(nitsToPq(2))
    // far above SDR white (2000 nits) it is the game's own
    const bright = Math.round(nitsToPq(2000) * (LUT_SIZE - 1))
    expect(lut[bright]!).toBeCloseTo(bright / (LUT_SIZE - 1), 2)
  })

  it('saturation keeps grey grey', () => {
    const m = saturationMatrix(80)
    // D65 white in XYZ stays where it is
    const white = [0.95047, 1, 1.08883]
    const out = m.map((row) => row[0]! * white[0]! + row[1]! * white[1]! + row[2]! * white[2]!)
    out.forEach((value, index) => expect(value).toBeCloseTo(white[index]!, 4))
    expect(saturationMatrix(50)).toEqual([[1, 0, 0], [0, 1, 0], [0, 0, 1]])
  })

  it('the bank: step 0 is the game, the last step the preset, names per monitor', () => {
    const step = presetBank(preset)
    expect(step(0).g[10]).toBeCloseTo(10 / 255, 6)
    expect(step(47).g[10]).toBeCloseTo(preset.g[10]!, 6)
    expect(bankName('\\\\.\\DISPLAY2', 7)).toBe('RaidOS_Bank_DISPLAY2_07.icm')
  })

  it('the setup as administrator copies only our files and gives the player\'s account the right to rewrite them', () => {
    const script = setupScript('C:\\Temp\\x', ['RaidOS_Bank_DISPLAY1_00.icm'], 'S-1-5-21-1-2-3-1001')
    expect(script).toContain("'RaidOS_Bank_DISPLAY1_00.icm'")
    expect(script).toContain("'Modify'")
    expect(script).toContain('S-1-5-21-1-2-3-1001')
    expect(setupScript('', ['a.icm'], '', true)).toContain('Remove-Item')
  })
})

describe('the stream (OBS)', () => {
  it('the 512×512 table: a straight preset gives the colour itself', () => {
    const straight = { r: Float64Array.from({ length: 256 }, (_, i) => i / 255), g: Float64Array.from({ length: 256 }, (_, i) => i / 255), b: Float64Array.from({ length: 256 }, (_, i) => i / 255) }
    const pixels = haldLut(straight)
    expect(pixels.length).toBe(LUT_IMAGE * LUT_IMAGE * 4)
    // blue 63 → the last tile (7, 7); green 63, red 63 → its last pixel: white
    const last = (LUT_IMAGE * LUT_IMAGE - 1) * 4
    expect([...pixels.subarray(last, last + 4)]).toEqual([255, 255, 255, 255])
    // red 63, green 0, blue 0 → pure red (BGRA)
    expect([...pixels.subarray(63 * 4, 63 * 4 + 4)]).toEqual([0, 0, 255, 255])
  })

  it('answers OBS\' password challenge as OBS WebSocket 5 asks', () => {
    // the example of the obs-websocket protocol document
    expect(obsAuthentication('supersecretpassword', 'lM1GncleQOaCu9lT1yeUZhFYnqhsLLP1G5lAGo3ixaI=', '+IxH4CnCiqpX1rM9scsNynZzbOe4KhDeYcTNS3PDaeY=')).toBe('1Ct943GAT+6YQUUX47Ia/ncufilbe6+oD6lY+5kaCu4=')
  })
})

describe('the screen guard (owner, 03.12.2026)', () => {
  it('waits for the app, then puts back the ramps and vibrance the file holds, by the monitor\'s number', async () => {
    const { guardScript } = await import('./guard')
    const script = guardScript(4242, String.raw`C:\Users\Игрок\it's\screen-tuning-restore.json`)
    expect(script).toContain('GetProcessById(4242)')
    expect(script).toContain('WaitForExit()')
    expect(script).toContain(String.raw`'C:\Users\Игрок\it''s\screen-tuning-restore.json'`)
    // Windows PowerShell 5.1 loses the backslashes of «\\.\DISPLAY1» in the file's keys: the name is made again
    expect(script).toContain(String.raw`'\\.\DISPLAY' + $Matches[1]`)
    expect(script).toContain('[RaidOsScreenGuard]::Vibrance')
  })
})
