import { describe, expect, it } from 'vitest'
import { POWER_SWITCHES, powerSwitchesOfExit } from './powerSwitches'

describe('the levers of an exit (report 296)', () => {
  it('the feed\'s levers that are drawn, and those that name the exit themselves', () => {
    // Reserve D-2 and the hermetic door: the feed links none
    expect(powerSwitchesOfExit('b166214093a289801ff6e25389caabe8c83792a5', [])).toEqual(['9cad024bc31223f02f7296c3cb1834c5f6fa2fe2'])
    expect(powerSwitchesOfExit('819ea4a9c6d61f208739c3cf866c6a17c79b4707', [])).toEqual(['2c4a9ff1d031afefbd0965b189f58e3834cdb367'])
    // Interchange's saferoom: the power station, then the lever by the door
    expect(powerSwitchesOfExit('7bdf4ff52b59f4bb8d60cc0ec90a932596b0f6ac', [])).toEqual(['b6ebc39ee29cb6659334df309194b696bbfef555', 'a91897cf1f9ab86c1376fec5fdf8a921e491a1a4'])
    expect(powerSwitchesOfExit('some-exit', [])).toEqual([])
  })
  it('each Lab exit has its own lever, not the one chain the feed lists for all seven (report 301)', () => {
    const feed = ['5077fd224eb1bb588b65e4d3c0b4b5719bdebb66', 'd1d16f043cea7be35b2729c5e1e1dd648c6dee13', '014e9122e0fad99bcff6f93161712c3c6e1a2a75']
    const exits = {
      med: '9f0ea7a638bbcc3e2d855a66ef7a9f643cc06265',
      main: '718b3e098cf256525a98ad84c481876082391b18',
      cargo: 'aecf93f8def45d42877594c4170f5a71b5b41b39',
      hangar: 'e4449767a7b69f57de8efbd2cf7dd5ee11a8468d',
      parking: '99477cb352520521b92ba91a2c1cfd7fc219ad26',
      sewage: '70e59e240344a72e8dbb151c370f32851997fd50',
      vent: 'bb32a5dbbe8116e0765ed80a5ec7980e47676dc6',
    }
    const levers = Object.fromEntries(Object.entries(exits).map(([name, id]) => [name, powerSwitchesOfExit(id, feed)]))
    expect(levers.vent).toEqual([])
    const used = Object.entries(levers).filter(([name]) => name !== 'vent').map(([, list]) => list)
    for (const list of used) expect(list).toHaveLength(1)
    expect(new Set(used.flat()).size).toBe(6)
    expect(POWER_SWITCHES[levers.med[0]].title).toBe('Рубильник лифта медблока')
    expect(POWER_SWITCHES[levers.hangar[0]].title).toBe('Пульт ворот ангара')
    expect(POWER_SWITCHES[levers.sewage[0]].title).toBe('Кнопка насоса')
  })
  it('every lever that names exits is a drawn one', () => {
    for (const lever of Object.values(POWER_SWITCHES)) for (const id of lever.exitIds ?? []) expect(id).toMatch(/^[0-9a-f]{40}$/)
  })
})
