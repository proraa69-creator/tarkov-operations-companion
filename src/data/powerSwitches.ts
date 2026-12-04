/**
 * Power switches (рубильники) on the maps: the levers that turn on an exit or the power, from tarkov.dev `<mode>/maps`
 * `switches` (owner, 02.11.2026: «рубильник включения выхода Д-2 на Резерве… и гермозатвор… на всех картах добавь эти
 * обозначения»). tarkov.dev lists every interactive switch there (lift call buttons, alarm consoles, a urinal on
 * Interchange); only the levers below are drawn, by their tarkov.dev id, each with what it turns on.
 *
 * Reserve: the D-2 lever (switch_autoId_00000_D2_LEVER) unlocks the gate button by the D-2 exit; the other lever
 * (switch_autoId_00632_EXFIL) is the hermetic door's, the only other Reserve exit that needs switching on.
 * Interchange: the power station lever and the lever by the «Saferoom» exit door. The Lab: the power levers the exits
 * and the lifts list. The Labyrinth: what turns off each trap.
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
const LAB_POWER = { title: 'Рубильник питания', description: 'Включает питание лифтов и выходов Лаборатории.' }
const LAB_LIFT = { title: 'Рубильник питания', description: 'Включает кнопку вызова лифта.' }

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
  // The Lab
  '014e9122e0fad99bcff6f93161712c3c6e1a2a75': LAB_POWER,
  '911ef57b76415c1d42fdba3b5c8fdb587dd229a7': LAB_LIFT,
  c39cf1e7caac3b830c00b539ee12dfddeb061e2b: LAB_LIFT,
  // The Labyrinth: what turns off each spawn room's trap, and the doors the gas torch opens (owner, 06.11.2026).
  '826f3ecfc95273700aec28b1a61eaa470a6ebc90': { title: 'Кнопка ловушки. Комната 1', description: 'Отключает токсичный бассейн.' },
  '0f6a9ab8c77afe7609feaec4e2053c9e709a632f': { title: 'Вентиль ловушки. Комната 2', description: 'Нужен штурвал вентиля. Отключает пар.' },
  '8f955feb9400b5a67957b76d5c853b5431517b0d': { title: 'Кнопка ловушки. Комната 3', description: 'Отключает огонь.' },
  a8cb8a737ec186cd836b43128170e854b8bab750: { title: 'Дверь под резак. Комната 3', description: 'Нужен газовый резак.' },
  bcfc84e5f79404bd840676050525ec5e44cfbb76: { title: 'Рычаг ловушки. Комната 4', description: 'Отключает обрезы.' },
  a0296ed1d29971b48190ab776b8940c57a56d4cd: { title: 'Рычаг ловушки. Комната 5', description: 'Отключает токсичную лужу.' },
  '6bfdec06869b8a511144243c319bbe63d18cb888': { title: 'Дверь под резак. Комната 5', description: 'Нужен газовый резак.' },
}

/** The drawn levers (POWER_SWITCHES) an exit needs: those the feed lists for it (`listed`) and those that name it in `exitIds`. */
export function powerSwitchesOfExit(exitId: string, listed: readonly string[]): string[] {
  const ids = new Set(listed.filter((id) => POWER_SWITCHES[id]))
  for (const [id, lever] of Object.entries(POWER_SWITCHES)) if (exitId && lever.exitIds?.includes(exitId)) ids.add(id)
  return [...ids]
}
