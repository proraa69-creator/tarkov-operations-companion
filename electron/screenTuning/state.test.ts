import { describe, expect, it } from 'vitest'
import { gammaRamp, NEUTRAL, screenTables } from '../../src/screen/screenCurve'
import { activePreset, allPresets, bindKey, cleanSettings, composeRamp, DEFAULT_SETTINGS, deletePreset, hotkeyKeys, MAX_PRESETS, nextPresetId, noteRaidResult, renamePreset, reorderPresets, restoreBuiltIns, revertBuiltIn, savePreset, writeStrongest, backgroundFrameDue, FRAME_IN_USE_MS, FRAME_IDLE_MS, sameRamp, plausibleOriginal, straightRamp } from './state'
import { BUILT_IN_PRESETS } from '../../src/screen/screenCurve'

const BUILT_IN_DAYLIGHT = () => ({ ...BUILT_IN_PRESETS.find((preset) => preset.id === 'builtin-night-2')!, builtIn: undefined })

let counter = 0
const newId = () => `own-${++counter}`

describe('«Настройка экрана»: the keys as Windows reads them', () => {
  it('turns a recorded key into its virtual-key code and modifiers', () => {
    expect(hotkeyKeys('F8')).toEqual({ vk: 0x77, ctrl: false, alt: false, shift: false })
    expect(hotkeyKeys('Ctrl+Shift+L')).toEqual({ vk: 0x4c, ctrl: true, alt: false, shift: true })
    expect(hotkeyKeys('Alt+num5')).toEqual({ vk: 0x65, ctrl: false, alt: true, shift: false })
    expect(hotkeyKeys('7')?.vk).toBe(0x37)
    expect(hotkeyKeys('F24')?.vk).toBe(0x87)
    expect(hotkeyKeys('PageDown')?.vk).toBe(0x22)
    expect(hotkeyKeys('')).toBeNull()
    expect(hotkeyKeys('Win+F1')).toBeNull()
  })
})

describe('«Настройка экрана»: what is kept', () => {
  it('drops broken presets, ours by id and repeats; an unknown chosen preset falls back', () => {
    const settings = cleanSettings({
      presets: [{ id: 'builtin-day-1', name: 'Подмена' }, { id: 'a', name: 'Мой' }, { id: 'a', name: 'Повтор' }, { id: 'b' }],
      activeId: 'missing', enabled: true, display: String.raw`C:\Windows`, builtIns: { 'builtin-day-1': { name: '  Мой день  ' }, unknown: { hidden: true } },
    })
    expect(settings.presets.map((preset) => preset.id)).toEqual(['a'])
    expect(settings.activeId).toBe(DEFAULT_SETTINGS.activeId)
    expect(settings.enabled).toBe(true)
    expect(settings.display).toBe('')
    expect(settings.builtIns).toEqual({ 'builtin-day-1': { name: 'Мой день' } })
    expect(cleanSettings({ display: String.raw`\\.\DISPLAY2` }).display).toBe(String.raw`\\.\DISPLAY2`)
    expect(cleanSettings(null)).toEqual(DEFAULT_SETTINGS)
    // the key: an accelerator Electron takes, nothing else
    expect(cleanSettings({ hotkey: 'Ctrl+Shift+F8', cycleKey: 'F9' })).toMatchObject({ hotkey: 'Ctrl+Shift+F8', cycleKey: 'F9' })
    expect(cleanSettings({ hotkey: 'F8', cycleKey: 'F8' }).cycleKey).toBe('')
    expect(cleanSettings({ hotkey: 'num5' }).hotkey).toBe('num5')
    expect(cleanSettings({ hotkey: 'CommandOrControl+Q; rm' }).hotkey).toBe('')
  })

  it('a new preset gets an id, the player\'s own is replaced; deleting the chosen one falls back', () => {
    const copied = savePreset(DEFAULT_SETTINGS, { id: 'new', name: 'Ночь (моя)', gamma: 1.7 }, newId)
    expect(copied.preset.id).toMatch(/^own-/)
    expect(copied.settings.presets).toHaveLength(1)
    const replaced = savePreset(copied.settings, { ...copied.preset, name: 'Ночь на Таможне' }, newId)
    expect(replaced.settings.presets.map((preset) => preset.name)).toEqual(['Ночь на Таможне'])
    const chosen = { ...replaced.settings, activeId: copied.preset.id }
    expect(activePreset(chosen).name).toBe('Ночь на Таможне')
    expect(deletePreset(chosen, copied.preset.id)).toMatchObject({ presets: [], activeId: 'builtin-off' })
    expect(() => savePreset(DEFAULT_SETTINGS, { name: '' }, newId)).toThrow(/название/)
  })

  it('ours are edited in place and come back as they were (owner, 28.10.2026)', () => {
    const tuned = savePreset(DEFAULT_SETTINGS, { id: 'builtin-night-2', name: 'Мой день', gamma: 1.4, haze: 3 }, newId)
    expect(tuned.settings.presets).toEqual([])
    const list = allPresets(cleanSettings(JSON.parse(JSON.stringify(tuned.settings))))
    const day = list.find((preset) => preset.id === 'builtin-night-2')!
    expect(day).toMatchObject({ name: 'Мой день', gamma: 1.4, haze: 3, builtIn: true, edited: true })
    expect(list.findIndex((preset) => preset.id === 'builtin-night-2')).toBe(2)
    const back = allPresets(revertBuiltIn(tuned.settings, 'builtin-night-2')).find((preset) => preset.id === 'builtin-night-2')!
    expect(back.name).toBe('Ночь 2')
    expect(back.gamma).toBe(1)
    expect(back.edited).toBeUndefined()
  })

  it('ours can be renamed and taken off the list, and come back (owner, 27.10.2026)', () => {
    const renamed = renamePreset(DEFAULT_SETTINGS, 'builtin-night-1', 'Кромешная ночь')
    const night = allPresets(renamed).find((preset) => preset.id === 'builtin-night-1')!
    expect(night.name).toBe('Кромешная ночь')
    expect(night.curve.length).toBeGreaterThan(2)
    const hidden = deletePreset({ ...renamed, activeId: 'builtin-day-1' }, 'builtin-day-1')
    expect(allPresets(hidden).some((preset) => preset.id === 'builtin-day-1')).toBe(false)
    expect(hidden.activeId).toBe('builtin-off')
    expect(cleanSettings(hidden).builtIns).toEqual({ 'builtin-night-1': { name: 'Кромешная ночь' }, 'builtin-day-1': { hidden: true } })
    const back = restoreBuiltIns(hidden)
    expect(allPresets(back).find((preset) => preset.id === 'builtin-night-1')!.name).toBe('Ночь 1')
    expect(allPresets(back).some((preset) => preset.id === 'builtin-day-1')).toBe(true)
    expect(() => renamePreset(DEFAULT_SETTINGS, 'builtin-day-1', '  ')).toThrow(/название/)
  })

  it(`keeps at most ${MAX_PRESETS} presets of the player`, () => {
    let settings = DEFAULT_SETTINGS
    for (let index = 0; index < MAX_PRESETS; index += 1) settings = savePreset(settings, { name: `P${index}` }, newId).settings
    expect(() => savePreset(settings, { name: 'one more' }, newId)).toThrow(/100/)
  })
})

describe('«Настройка экрана»: the ramp written to the monitor', () => {
  it('keeps a calibrated monitor\'s own ramp under ours', () => {
    const neutral = screenTables(NEUTRAL)
    const calibrated = gammaRamp(screenTables({ ...NEUTRAL, temperature: 0.5 }))
    expect(Array.from(composeRamp(neutral, calibrated))).toEqual(Array.from(calibrated))
    expect(Array.from(composeRamp(neutral, null))).toEqual(Array.from(gammaRamp(neutral)))
  })

  it('goes weaker step by step while Windows refuses, and reports 0 when it refuses every one', () => {
    const tables = screenTables({ ...NEUTRAL, gamma: 2.5 })
    const tried: number[] = []
    const strength = writeStrongest(tables, null, (ramp) => { tried.push(ramp[64]!); return tried.length === 3 })
    expect(strength).toBe(0.7)
    expect(tried[0]!).toBeGreaterThan(tried[2]!)
    expect(writeStrongest(tables, null, () => false)).toBe(0)
  })
})

describe('the result of the last raid is kept for the page (report 223: one monitor)', () => {
  it('a refusal is kept once the game is covered; the next preset written replaces it', () => {
    const refused = noteRaidResult(null, { name: 'Пресет 2', strength: 0 }, 1000)
    expect(refused).toEqual({ name: 'Пресет 2', strength: 0, at: 1000 })
    // the app in front: nothing written, the raid's result stays
    expect(noteRaidResult(refused, null, 5000)).toBe(refused)
    expect(noteRaidResult(refused, { name: 'Пресет 2', strength: 0.55 }, 9000)).toEqual({ name: 'Пресет 2', strength: 0.55, at: 9000 })
    expect(noteRaidResult(null, null, 9000)).toBeNull()
  })
})

describe('a preset turned on by hand is on the screen at once (owner, 11.11.2026)', () => {
  it('before the logs see the raid, for up to 10 minutes; in a raid always; turned off never', async () => {
    const { presetShown, MANUAL_ON_MS } = await import('./state')
    const now = 1_000_000
    expect(presetShown({ enabled: true, raid: false, manualOnAt: now - 1000, now })).toBe(true)
    expect(presetShown({ enabled: true, raid: false, manualOnAt: now - MANUAL_ON_MS - 1, now })).toBe(false)
    expect(presetShown({ enabled: true, raid: false, manualOnAt: 0, now })).toBe(false)
    expect(presetShown({ enabled: true, raid: true, manualOnAt: 0, now })).toBe(true)
    expect(presetShown({ enabled: false, raid: true, manualOnAt: now, now })).toBe(false)
  })
})

// Owner, 04.12.2026: «пресет 1, 2, 3, 4, 5… их удали. Оставь только пресеты ночь и пресеты день… автомягко удали».
describe('our presets: night, day and the two «Авто»', () => {
  it('the list', () => {
    expect(allPresets(cleanSettings({})).map((preset) => preset.name)).toEqual(['Без изменений', 'Ночь 1', 'Ночь 2', 'Ночь 3', 'Ночь 4', 'День 1', 'День 2', 'День 3', 'Авто'])
  })

  it('the old ones are gone with what was kept of them; one that was on gives way to «Авто»', () => {
    const stored = cleanSettings({
      activeId: 'builtin-bright-clean', presetKeys: { 'builtin-bright-clean': 'F6', 'builtin-night-2': 'F7' }, order: ['builtin-owner-bright', 'builtin-night-3'],
      builtIns: {
        'builtin-night-1': { name: 'Таможня ночь', profile: { ...NEUTRAL, name: 'Таможня ночь', gamma: 1.3 } },
        'builtin-bright-clean': { name: 'Ярко и чисто1' }, 'builtin-auto-soft': { hidden: true }, 'builtin-night-1': { name: 'Моя ночь' },
      },
    })
    expect(stored.activeId).toBe('builtin-auto-balanced')
    expect(stored.builtIns).toEqual({ 'builtin-night-1': { name: 'Моя ночь' } })
    expect(stored.presetKeys).toEqual({ 'builtin-night-2': 'F7' })
    expect(stored.order).toEqual(['builtin-night-3'])
  })

  it('a name the player gave stays, and tuning one under our name later does not keep that name', () => {
    const pick = (settings: ReturnType<typeof cleanSettings>, id: string) => allPresets(settings).find((preset) => preset.id === id)!
    const renamed = cleanSettings({ builtIns: { 'builtin-day-2': { name: 'Мой вечер' } } })
    expect(pick(renamed, 'builtin-day-2').name).toBe('Мой вечер')
    const tuned = savePreset(cleanSettings({}), { ...NEUTRAL, id: 'builtin-day-3', name: 'День 3', gamma: 1.5 }, () => 'own').settings
    expect(tuned.builtIns['builtin-day-3']).not.toHaveProperty('name')
    expect(pick(tuned, 'builtin-day-3')).toMatchObject({ name: 'День 3', gamma: 1.5 })
  })
})

describe('«Настройка экрана»: the player\'s order of the presets (report 179)', () => {
  const ids = (settings: ReturnType<typeof cleanSettings>) => allPresets(settings).map((preset) => preset.id)

  it('a preset moved up stays there; the next-preset key follows the new order; the file keeps it', () => {
    const own = savePreset(DEFAULT_SETTINGS, { ...BUILT_IN_DAYLIGHT(), id: '', name: 'Легкий' }, newId)
    const before = ids(own.settings)
    expect(before.at(-1)).toBe(own.preset.id)
    const moved = reorderPresets(own.settings, [own.preset.id, ...before.slice(0, -1)])
    expect(ids(moved)[0]).toBe(own.preset.id)
    expect(nextPresetId({ ...moved, activeId: own.preset.id })).toBe(before[0])
    // saved and read back
    expect(ids(cleanSettings(JSON.parse(JSON.stringify(moved))))).toEqual(ids(moved))
  })

  it('a new preset goes at the end; a deleted one leaves the order; ids that are not presets are dropped', () => {
    const first = savePreset(DEFAULT_SETTINGS, { ...BUILT_IN_DAYLIGHT(), id: '', name: 'A' }, newId)
    const moved = reorderPresets(first.settings, [first.preset.id, 'nothing', first.preset.id])
    expect(ids(moved)[0]).toBe(first.preset.id)
    const second = savePreset(moved, { ...BUILT_IN_DAYLIGHT(), id: '', name: 'B' }, newId)
    expect(ids(second.settings).at(-1)).toBe(second.preset.id)
    const gone = deletePreset(second.settings, first.preset.id)
    expect(gone.order).not.toContain(first.preset.id)
    expect(cleanSettings({ order: ['nothing', 42, 'builtin-night-2'] }).order).toEqual(['builtin-night-2'])
  })

  it('one of ours taken off and put back comes at the end; «Вернуть стандартные» keeps the order', () => {
    const list = ids(DEFAULT_SETTINGS)
    const reversed = reorderPresets(DEFAULT_SETTINGS, [...list].reverse())
    expect(ids(reversed)).toEqual([...list].reverse())
    expect(ids(restoreBuiltIns(reversed))).toEqual([...list].reverse())
    const hidden = deletePreset(reversed, list[0]!)
    expect(ids(hidden)).not.toContain(list[0])
    expect(ids(restoreBuiltIns(hidden))).toEqual([...list].reverse())
  })
})

describe('report 227: the game is copied and the gamma written only when it is needed', () => {
  const now = 1_000_000_000
  it('a player using «Настройка экрана» gets a fresh picture every 2 minutes, raids included', () => {
    expect(backgroundFrameDue({ inUse: true, raid: true, lastAt: null, now })).toBe(true)
    expect(backgroundFrameDue({ inUse: true, raid: true, lastAt: now - FRAME_IN_USE_MS + 1, now })).toBe(false)
    expect(backgroundFrameDue({ inUse: true, raid: true, lastAt: now - FRAME_IN_USE_MS, now })).toBe(true)
  })
  it('anyone else: never in a raid, outside one every 10 minutes', () => {
    expect(backgroundFrameDue({ inUse: false, raid: true, lastAt: null, now })).toBe(false)
    expect(backgroundFrameDue({ inUse: false, raid: false, lastAt: null, now })).toBe(true)
    expect(backgroundFrameDue({ inUse: false, raid: false, lastAt: now - FRAME_IDLE_MS + 1, now })).toBe(false)
    expect(backgroundFrameDue({ inUse: false, raid: false, lastAt: now - FRAME_IDLE_MS, now })).toBe(true)
  })
  it('the ramp on the monitor is ours while every value is within one step', () => {
    const ours = Uint16Array.from({ length: 768 }, (_, index) => (index % 256) * 200)
    const rounded = ours.map((value, index) => (index % 3 ? value + 1 : value))
    const linear = Uint16Array.from({ length: 768 }, (_, index) => (index % 256) * 257)
    expect(sameRamp(ours, Uint16Array.from(ours))).toBe(true)
    expect(sameRamp(ours, rounded)).toBe(true)
    expect(sameRamp(ours, linear)).toBe(false)
    expect(sameRamp(ours, null)).toBe(false)
    expect(sameRamp(ours, ours.subarray(0, 256))).toBe(false)
  })
})

describe('«Включать при запуске» (owner, 02.12.2026: the preset does not come on by itself unless asked)', () => {
  it('is off by default and kept only when the player sets it', () => {
    expect(DEFAULT_SETTINGS.autoOn).toBe(false)
    expect(cleanSettings({ enabled: true }).autoOn).toBe(false)
    expect(cleanSettings({ enabled: true, autoOn: true }).autoOn).toBe(true)
    expect(cleanSettings({ autoOn: 'yes' }).autoOn).toBe(false)
  })
})

describe('the monitor\'s own ramp (owner, 03.12.2026)', () => {
  it('a preset left on the screen is not kept as the monitor\'s own: a straight ramp instead', () => {
    const left = straightRamp()
    for (let index = 0; index < 256; index += 1) left[index] = left[index + 256] = left[index + 512] = Math.min(65535, 5614 + index * 240)
    expect(plausibleOriginal(left)).toEqual(straightRamp())
  })

  it('a straight or calibrated ramp stays as it is', () => {
    const calibrated = straightRamp()
    for (let index = 0; index < 256; index += 1) calibrated[index] = Math.round(index * 257 * 0.97)
    expect(plausibleOriginal(calibrated)).toBe(calibrated)
    expect(plausibleOriginal(null)).toBeNull()
  })
})

describe('a key of its own for each preset (owner, 03.12.2026)', () => {
  it('a key goes to one job only: taken from the toggle, the switch and another preset', () => {
    let settings = cleanSettings({ hotkey: 'F8', cycleKey: 'F9' })
    settings = bindKey(settings, 'builtin-night-1', 'F1')
    settings = bindKey(settings, 'builtin-night-2', 'F1')
    expect(settings.presetKeys).toEqual({ 'builtin-night-2': 'F1' })
    settings = bindKey(settings, 'builtin-day-1', 'F8')
    expect(settings.hotkey).toBe('')
    expect(settings.presetKeys['builtin-day-1']).toBe('F8')
    settings = bindKey(settings, 'cycleKey', 'F1')
    expect(settings.cycleKey).toBe('F1')
    expect(settings.presetKeys['builtin-night-2']).toBeUndefined()
    settings = bindKey(settings, 'builtin-day-1', '')
    expect(settings.presetKeys).toEqual({})
  })

  it('a preset the player made keeps its key; deleted, the key goes', () => {
    const saved = savePreset(DEFAULT_SETTINGS, { ...BUILT_IN_PRESETS[0]!, id: '', name: 'Мой' }, () => 'own-1')
    const bound = cleanSettings(bindKey(saved.settings, saved.preset.id, 'F6'))
    expect(bound.presetKeys).toEqual({ [saved.preset.id]: 'F6' })
    expect(cleanSettings(deletePreset(bound, saved.preset.id)).presetKeys).toEqual({})
  })

  it('kept for presets on the list, valid keys, each once', () => {
    const settings = cleanSettings({ hotkey: 'F8', presetKeys: { 'builtin-night-1': 'Alt+N', 'builtin-night-2': 'Alt+N', 'builtin-day-1': 'F8', 'no-such': 'F2', 'builtin-day-2': 'Escape' } })
    expect(settings.presetKeys).toEqual({ 'builtin-night-1': 'Alt+N' })
  })
})

describe('«Выключать пресет в инвентаре» (owner, 05.12.2026)', () => {
  it('is on by default and the player\'s «off» is kept; the scene\'s other settings stay the app\'s own', () => {
    expect(cleanSettings({}).scene.pauseInventory).toBe(true)
    const off = cleanSettings({ scene: { pauseInventory: false, rate: 30 } })
    expect(off.scene.pauseInventory).toBe(false)
    expect(off.scene.rate).toBe(DEFAULT_SETTINGS.scene.rate)
  })
})
