/**
 * Power switches (рубильники) on the maps: the levers that turn on an exit or the power, from tarkov.dev `<mode>/maps`
 * `switches` (owner, 02.11.2026: «рубильник включения выхода Д-2 на Резерве… и гермозатвор… на всех картах добавь эти
 * обозначения»). tarkov.dev lists every interactive switch there (lift call buttons, alarm consoles, a urinal on
 * Interchange); only the levers below are drawn, by their tarkov.dev id, each with what it turns on.
 *
 * Reserve: the D-2 lever (switch_autoId_00000_D2_LEVER) unlocks the gate button by the D-2 exit; the other lever
 * (switch_autoId_00632_EXFIL) is the hermetic door's, the only other Reserve exit that needs switching on.
 * Interchange: the power station lever and the lever by the «Saferoom» exit door. The Lab: each exit's own lever, console or
 * pump (LAB_EXIT_LEVERS). The Labyrinth: what turns off each trap.
 */
export interface PowerSwitch {
  title: string
  description: string
  /**
   * The exits it turns on that the feed does not link to it (tarkov.dev lists an exit's `switches` on Customs and The Lab only):
   * their tarkov.dev extract ids (report 296, owner 04.12.2026: «где сам выход, а где именно рубильник включается… и на
   * остальных картах также все»).
   */
  exitIds?: readonly string[]
}

const D2 = { title: 'Рубильник выхода D-2', description: 'Опустите рубильник в бункере: откроется выход D-2. Затем нажмите кнопку у ворот выхода.' }

export const POWER_SWITCHES: Record<string, PowerSwitch> = {
  // Reserve
  // EXFIL_Bunker_D2
  '9cad024bc31223f02f7296c3cb1834c5f6fa2fe2': { ...D2, exitIds: ['b166214093a289801ff6e25389caabe8c83792a5'] },
  // EXFIL_Bunker
  '2c4a9ff1d031afefbd0965b189f58e3834cdb367': { title: 'Рубильник гермозатвора', description: 'Опустите рубильник: откроется выход «Гермозатвор бункера».', exitIds: ['819ea4a9c6d61f208739c3cf866c6a17c79b4707'] },
  // Customs
  ae4bdfc1fc5b30100701158b56ae4d20840e0550: { title: 'Рубильник электричества', description: 'Включает электричество на Таможне.' },
  // Interchange
  // ex_interchange_pmc_saferoom: the power station first, then the lever by its door
  b6ebc39ee29cb6659334df309194b696bbfef555: { title: 'Рубильник электричества', description: 'Включает электричество в торговом центре: без него не открыть выход «Безопасная комната».', exitIds: ['7bdf4ff52b59f4bb8d60cc0ec90a932596b0f6ac'] },
  a91897cf1f9ab86c1376fec5fdf8a921e491a1a4: { title: 'Рубильник безопасной комнаты', description: 'Открывает дверь выхода «Безопасная комната». Сначала включите электричество на электростанции.', exitIds: ['7bdf4ff52b59f4bb8d60cc0ec90a932596b0f6ac'] },
  // The Lab: each exit its own lever (report 301, owner 05.12.2026: «для каждого выхода свой рубильник… отдельно»), see LAB_EXIT_LEVERS
  // switch_00409_power → the call button by the medical block lift
  '014e9122e0fad99bcff6f93161712c3c6e1a2a75': { title: 'Рубильник лифта медблока', description: 'Включает лифт медблока. Затем вызовите лифт кнопкой у его дверей.' },
  // switch_00404_Power → the call button by the main lift
  '911ef57b76415c1d42fdba3b5c8fdb587dd229a7': { title: 'Рубильник центрального лифта', description: 'Включает центральный лифт. Затем вызовите лифт кнопкой у его дверей.' },
  // switch_autoId_00007_EXFIL_Power (ground floor) → the call button by the cargo lift (first floor)
  c39cf1e7caac3b830c00b539ee12dfddeb061e2b: { title: 'Рубильник грузового лифта', description: 'Включает грузовой лифт. Затем вызовите лифт кнопкой у его дверей этажом выше.' },
  // switch_autoId_00632_EXFIL_Console
  '40ec0101fbf68e6d1b762a72080b9b9b9c91f6f1': { title: 'Пульт ворот ангара', description: 'Открывает выход «Ангар».' },
  // switch_autoId_00014_EXFIL_Console_trigger
  '07fe694c3915c1363b5fa1faa604c68fe5849aba': { title: 'Пульт ворот парковки', description: 'Открывает выход «Парковка».' },
  // switch_00415_Pump_button → switch_00414_Water_plane
  a948c3ba250ffcaaa508230d0b3392bf09cb6964: { title: 'Кнопка насоса', description: 'Откачивает воду: откроется выход «Накопительный коллектор».' },
  // The Labyrinth: what turns off each spawn room's trap, and the doors the gas torch opens (owner, 06.11.2026).
  '826f3ecfc95273700aec28b1a61eaa470a6ebc90': { title: 'Кнопка ловушки. Комната 1', description: 'Отключает токсичный бассейн.' },
  '0f6a9ab8c77afe7609feaec4e2053c9e709a632f': { title: 'Вентиль ловушки. Комната 2', description: 'Нужен штурвал вентиля. Отключает пар.' },
  '8f955feb9400b5a67957b76d5c853b5431517b0d': { title: 'Кнопка ловушки. Комната 3', description: 'Отключает огонь.' },
  a8cb8a737ec186cd836b43128170e854b8bab750: { title: 'Дверь под резак. Комната 3', description: 'Нужен газовый резак.' },
  bcfc84e5f79404bd840676050525ec5e44cfbb76: { title: 'Рычаг ловушки. Комната 4', description: 'Отключает обрезы.' },
  a0296ed1d29971b48190ab776b8940c57a56d4cd: { title: 'Рычаг ловушки. Комната 5', description: 'Отключает токсичную лужу.' },
  '6bfdec06869b8a511144243c319bbe63d18cb888': { title: 'Дверь под резак. Комната 5', description: 'Нужен газовый резак.' },
}

/**
 * The Lab's exits and the one lever or console each needs. tarkov.dev lists the same chain for all seven (the medical block
 * lift's power lever, call and floor buttons), so one lever seemed to turn on every exit (report 301). The pairs are read off
 * the switches' own chains and places in the same file: each lift's power lever unlocks the call button by that lift, the
 * consoles stand by their gates, the pump drains the water by the sewage conduit. The ventilation shaft needs nothing.
 */
const LAB_EXIT_LEVERS: Readonly<Record<string, readonly string[]>> = {
  // lab_Elevator_Med
  '9f0ea7a638bbcc3e2d855a66ef7a9f643cc06265': ['014e9122e0fad99bcff6f93161712c3c6e1a2a75'],
  // lab_Elevator_Main
  '718b3e098cf256525a98ad84c481876082391b18': ['911ef57b76415c1d42fdba3b5c8fdb587dd229a7'],
  // lab_Elevator_Cargo
  aecf93f8def45d42877594c4170f5a71b5b41b39: ['c39cf1e7caac3b830c00b539ee12dfddeb061e2b'],
  // lab_Hangar_Gate
  e4449767a7b69f57de8efbd2cf7dd5ee11a8468d: ['40ec0101fbf68e6d1b762a72080b9b9b9c91f6f1'],
  // lab_Parking_Gate
  '99477cb352520521b92ba91a2c1cfd7fc219ad26': ['07fe694c3915c1363b5fa1faa604c68fe5849aba'],
  // lab_Under_Storage_Collector
  '70e59e240344a72e8dbb151c370f32851997fd50': ['a948c3ba250ffcaaa508230d0b3392bf09cb6964'],
  // lab_Vent
  bb32a5dbbe8116e0765ed80a5ec7980e47676dc6: [],
}

/** Whether the feed's own list of an exit's switches is set aside (LAB_EXIT_LEVERS). */
export const exitLeversOverridden = (exitId: string) => Object.hasOwn(LAB_EXIT_LEVERS, exitId)

/** The drawn levers (POWER_SWITCHES) an exit needs: those the feed lists for it (`listed`) and those that name it in `exitIds`. */
export function powerSwitchesOfExit(exitId: string, listed: readonly string[]): string[] {
  if (exitLeversOverridden(exitId)) return LAB_EXIT_LEVERS[exitId].filter((id) => POWER_SWITCHES[id])
  const ids = new Set(listed.filter((id) => POWER_SWITCHES[id]))
  for (const [id, lever] of Object.entries(POWER_SWITCHES)) if (exitId && lever.exitIds?.includes(exitId)) ids.add(id)
  return [...ids]
}
