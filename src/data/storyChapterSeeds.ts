/**
 * Story chapters 2–10 of Escape from Tarkov 1.0+ (stages in the in-game order) and map points for Tour.
 * GENERATED from szepiz/tarkov-quest-data `mapdata/story.json` (baked 2026-08-11): the chapter/objective list comes from
 * tarkovtracker-org/tarkov-data-overlay `src/additions/storyChapters.json5` (MIT; captured from the game client + EFT wiki),
 * the map points were placed by hand against the game (CC0, as of 2026-08-16). `synthetic` stages were added by that
 * project from the wiki (not seen in the client capture). The overlay marks every chapter except Tour, Falling Skies and
 * Batya as partial: a missing stage is possible.
 * Russian text is our own translation (not the official client wording). Regenerate with
 * scratchpad research/gen-story.cjs; research notes: scratchpad research/story-quests.md.
 * Point coordinates: game x/z (tarkov.dev space); `outline` is an area [x, z][] and x/z its centre.
 * Batya's BEAR camp on Lighthouse and the cultist circles on Woods and Reserve (22.11.2026, a player's report: «база бир теперь
 * на скале, на против смотрителя маяка», «На резерве не отмечается круг сектантов») are the game's own quest zones, read from
 * the live client's scenes (Lighthouse/Reserve_Base/woods _DesignMain: trigger ids batya_8_visit — the traitors' camps, also on
 * Reserve and Interchange — and batya_9_visit — the cultist circles, also on Customs; Reserve has three rooms with that id, any
 * counts). The outline is the trigger box. Shoreline has no such zone in the client: its point is still the source's.
 */
export interface StoryStagePointSeed {
  mapId: string
  x: number
  z: number
  /** Height, for the floor, where the source has none and the place is known: the first floor needs none. */
  y?: number
  outline?: Array<[number, number]>
  /** What is at this very point, when the stage's own text does not say (Russian; English in src/i18n/uiEnglishMap.ts). */
  note?: string
}
export interface StoryText { ru: string; en: string }
export interface StoryStageSeed extends StoryText {
  mapIds: string[]
  aliases?: string[]
  optional?: boolean
  /** Ending branch the stage belongs to (EN text of the branch header). */
  branch?: string
  /** `aliases`: the game's own wording of the step where the wiki's differs (Russian client locale). */
  /**
   * `shown`: a goal shown under this stage that names another stage on the game's pane (owner, 24.11.2026: «Батя»'s Gnezdo
   * stage shows the Ryabina goal too); it does not identify this stage.
   */
  steps?: Array<StoryText & { optional?: boolean; aliases?: string[]; shown?: boolean }>
  needs?: string
  points?: StoryStagePointSeed[]
  synthetic?: boolean
}
export interface StoryChapterSeed { id: string; order: number; en: string; ru: string; aliases: string[]; requires: string[]; stages: StoryStageSeed[] }

/** Branch headers (RU) of the endgame chapters. */
export const STORY_BRANCHES: Record<string, string> = {
  'If the Armored case was given to Prapor in Falling Skies': 'Если в главе «Небеса в огне» бронированный кейс отдан Прапору',
  'Once you have the case': 'Когда кейс у вас',
  'If you accept Mr. Kerman\'s offer': 'Если вы приняли предложение мистера Кермана',
  'If you accept Mr. Kerman\'s offer and agree to find evidence on TerraGroup': 'Если вы приняли предложение мистера Кермана и согласились искать улики против TerraGroup',
  'If you refuse Mr. Kerman\'s offer': 'Если вы отказались от предложения мистера Кермана',
  'If you gave the Armored case to Prapor in Falling Skies': 'Если в главе «Небеса в огне» вы отдали бронированный кейс Прапору',
  'If you kept the Armored case from Prapor in Falling Skies': 'Если в главе «Небеса в огне» вы оставили бронированный кейс себе',
  'Only if you fail to complete Prapor\'s tasks in time': 'Только если вы не успели выполнить задания Прапора вовремя',
  'If you accept Mr. Kerman\'s offer and refuse to find evidence on TerraGroup': 'Если вы приняли предложение мистера Кермана, но отказались искать улики против TerraGroup',
  'If player failed to obtain the major evidence from They Are Already Here': 'Если в главе «Они уже здесь» главная улика не получена',
  'If player received the major evidence from They Are Already Here': 'Если в главе «Они уже здесь» главная улика получена',
  'If you accept Mr. Kerman\'s offer and agree to find evidence on TerraGroup, but refuse to hand in more than 2 major evidence': 'Если вы приняли предложение мистера Кермана и согласились искать улики, но отказались сдать больше 2 главных улик',
  'After the completion of Prapor\'s tasks OR if you gave the Armored case to Prapor in Falling Skies': 'После выполнения заданий Прапора ИЛИ если в главе «Небеса в огне» вы отдали кейс Прапору',
  'Identical for all endings': 'Одинаково для всех концовок',
  'If you have not completed Falling Skies': 'Если глава «Небеса в огне» не завершена',
  'If you have completed The Price of Independence': 'Если выполнено задание «Цена независимости»',
  'If you have completed Choose Your Friends Wisely': 'Если выполнено задание «Выбирай друзей с умом»',
  'If you have not completed either The Price of Independence or Choose Your Friends Wisely': 'Если не выполнено ни «Цена независимости», ни «Выбирай друзей с умом»',
  'After completing Stick to It': 'После выполнения задания «Держись»',
  'After completing A Bitter Victory': 'После выполнения задания «Горькая победа»',
}

/** Keys / items a stage needs (RU). */
export const STORY_NEEDS: Record<string, string> = {
  'TerraGroup science office key': 'ключ от научного офиса TerraGroup',
  'TerraGroup storage room keycard': 'ключ-карта от склада TerraGroup',
  'TerraGroup corporate apartment key': 'ключ от корпоративной квартиры TerraGroup',
  'Reprogrammed keycard for A.P.\'s apartment lock (Green)': 'перезаписанная ключ-карта для замка в квартире А.П. (Зелёная)',
  'Local network hacking device': 'устройство взлома локальной сети',
  'Cult victim\'s apartment key': 'ключ от квартиры жертвы культа',
  'Cultist priest\'s note, Dorm room 314 marked key / Abandoned factory marked key / RB-BK marked key / RB-PKPM marked key / RB-VO marked key': 'записка Жреца культа; меченый ключ от комнаты 314 общежития / от заброшенной фабрики / РБ-БК / РБ-ПКПМ / РБ-ВО',
  'Toolset': 'набор инструментов',
  'Reshala\'s bunkhouse key': 'ключ от времянки Решалы',
  'Secure Flash drive': 'защищённая флешка',
  'Dorm room 110 key': 'ключ от комнаты 110 общежития',
  'Zmeisky 3 apartment key': 'ключ от квартиры на Змеиском, 3',
  'Knossos LLC facility key': 'ключ от объекта ООО «Кносс»',
  'Compartment C-1 keycard': 'ключ-карта от отсека C-1',
  'BBQ-S43 gas torch': 'газовая горелка BBQ-S43',
  'Complete task: Hangover': 'выполненное задание «Похмелье»',
}

/** Tour stage index (curated Tour in storyChapters.ts, same order) → hand-placed points. */
export const TOUR_STAGE_POINTS: Record<number, StoryStagePointSeed[]> = {
  15: [{ mapId: 'shoreline', x: -916.92, z: 265.62 }],
  16: [{ mapId: 'shoreline', x: -917.03, z: 265.62 }],
  17: [{ mapId: 'shoreline', x: -917.35, z: 265.83 }],
  // A player's report, 06.11.2026: «все точки гласят одно и то же, но они на правильных местах… описание нужно у каждой своё».
  21: [{ mapId: 'factory', x: -26.51, z: -30.02, note: 'Найти вход в секретный объект на локации Завод' }, { mapId: 'streets-of-tarkov', x: 212.02, z: 83.49, note: 'Найти вход в секретный объект на локации Улицы Таркова' }, { mapId: 'the-lab', x: -173.33, z: -363.16, y: 5.2, note: 'Осмотреть офисы топ-менеджеров (O21, 2-й уровень)', outline: [[-181.17, -368.2], [-180.58, -355.16], [-161.96, -355.16], [-161.96, -368.91], [-180.97, -368.38]] }, { mapId: 'the-lab', x: -129.3, z: -313.32, y: 5.2, note: 'Осмотреть серверную (2-й уровень, у ангара)', outline: [[-139.63, -329.71], [-113.9, -329.5], [-114.36, -289.16], [-139.18, -288.95], [-139.41, -329.3]] }, { mapId: 'the-lab', x: -131.08, z: -273.23, y: -3.7, note: 'Найти путь отхода через водосток (подвал, у выхода «Накопительный коллектор»)' }],
}

/**
 * The Unheard: «Узнать больше о деятельности А.П.» and «…о роли А.П.» are done in The Lab, at the same places as «Найти в
 * Лаборатории любые упоминания А.П.» (one of two whiteboards, two audio tapes in the lecture room — the EFT wiki, tarkov-market and
 * tarkov101 agree; a player, 24.11.2026: «почему нельзя посмотреть точки на карте по квесту неизвестные. найти больше информации по
 * АП»; owner: «Да, добавь»). They had no map at all, so the map stayed empty on them.
 */
const AP_LAB_POINTS: StoryStagePointSeed[] = [
  { mapId: 'the-lab', x: -212.46, z: -305.96, y: 5.2, outline: [[-220.56, -311.24], [-220.29, -297.82], [-200.57, -298.29], [-200.3, -311], [-220.56, -311.47]] },
  { mapId: 'the-lab', x: -152.5, z: -403.4, y: 5.2, outline: [[-160.43, -411.25], [-160.05, -391.5], [-140.79, -391.97], [-140.78, -411.02], [-160.44, -411.25]] },
  { mapId: 'the-lab', x: -263.16, z: -366.4, y: 5.2, outline: [[-272.52, -371.35], [-272.43, -358.93], [-249.12, -359.02], [-249.03, -371.18], [-272.71, -371.51]] },
]

/**
 * The Unheard on Shoreline and Streets (a player, 25.11.2026, on «Найти номер А.П. в Санатории»: «маркер показывает не те ключи, не от
 * санатория а от улиц таркова»). The EFT wiki (English and Russian pages) and tarkovforge agree: A.P.'s room is room 305 of the Health
 * Resort's east wing (the flash drive in the laptop, the TerraGroup corporate apartment key on the right nightstand); the optional guard
 * post note is on the west wing's first floor; no source names a key for room 305 and the game has none (the catalog's east wing keys:
 * 306, 308, 310, 313, 314, 316, 322, 328). The east wing is the area of the east wing's room locks (x −286…−357), the west wing that of
 * the west wing's (x −142…−230). The apartment is apartment 1 of the Cardinal complex on Streets (the corporate apartment key's door,
 * the catalog's lock at x 132.02, z −24.66); its hidden room opens with the green reprogrammed keycard and holds the four documents.
 */
const AP_ROOM_305: StoryStagePointSeed = { mapId: 'shoreline', x: -303.89, z: -90.99, outline: [[-268.75, -105.83], [-299.8, -105.49], [-299.97, -92.2], [-306.87, -93.24], [-363.62, -93.41], [-363.62, -72.36], [-299.8, -72.36], [-299.8, -84.27], [-268.41, -84.96], [-268.23, -105.83]] }
const AP_APARTMENT: StoryStagePointSeed = { mapId: 'streets-of-tarkov', x: 132.02, z: -24.66 }
/** The TerraGroup storage room on Factory, in the tunnels by the Camera Bunker Door exit (y: the tunnels' level). */
const TG_STORAGE_ROOM: StoryStagePointSeed = { mapId: 'factory', x: -20.57, z: 47.24, y: -2, outline: [[-17.54, 49.61], [-17.54, 43.77], [-25.14, 43.77], [-25.14, 49.41], [-17.49, 49.66]] }

export const STORY_CHAPTER_SEEDS: StoryChapterSeed[] = [
  {
    id: 'falling-skies', order: 2, en: 'Falling Skies', ru: 'Небеса в огне', aliases: ['Небеса в огне', 'Падающие небеса', 'Falling Skies'], requires: ['tour'],
    stages: [
      { en: 'Ask the traders about the fallen plane', ru: 'Расспросить торговцев об упавшем самолёте', aliases: ['Разузнать у торговцев про упавший самолет'], mapIds: [] },
      { en: 'Reach Loyalty Level 2 with Prapor', ru: 'Достичь 2-го уровня лояльности у Прапора', mapIds: [] },
      { en: 'Ask Prapor about the fallen plane', ru: 'Расспросить Прапора об упавшем самолёте', mapIds: [] },
      { en: 'Hand over the cash to Therapist', ru: 'Передать деньги Терапевту', mapIds: [], steps: [{ en: 'Collect the required amount in USD', ru: 'Собрать нужную сумму в долларах' }, { en: 'Learn details about the SUV from Therapist', ru: 'Узнать у Терапевта подробности о внедорожнике' }] },
      // a player, 20.11.2026: «флешка находится не в доме, а у выхода ЧВК Тоннель, на черном гелентвагене» — the point is on that
      // SUV (tarkov.dev top view; the wiki: the driver side running board); Elektronik's flash drive (stage 15) is the one in a house
      { en: 'Retrieve the flash drive from one of the G-Wagon SUVs', ru: 'Забрать флешку из одного из внедорожников G-Wagon', mapIds: ['shoreline'], steps: [{ en: 'Locate the right G-Wagon SUV', ru: 'Найти нужный внедорожник G-Wagon' }], points: [{ mapId: 'shoreline', x: 336.57, z: 317.87, note: 'Флешка — на подножке чёрного «Гелендвагена» у выхода «Тоннель»' }] },
      { en: 'Hand over the flash drive to Prapor', ru: 'Передать флешку Прапору', mapIds: [] },
      { en: 'Wait for information from Prapor', ru: 'Дождаться информации от Прапора', mapIds: [] },
      { en: 'Retrieve the plane\'s flight recorder', ru: 'Забрать бортовой самописец самолёта', mapIds: ['woods'], points: [{ mapId: 'woods', x: -248.18, z: -21.98 }] },
      // owner, 19.11.2026 (screenshot with the spot marked): inside the long house at its south-west corner, not by its north-east one
      { en: 'Leave the flight recorder in the specified spot', ru: 'Оставить бортовой самописец в указанном месте', mapIds: ['shoreline'], points: [{ mapId: 'shoreline', x: 250.83, z: 440.89 }] },
      { en: 'Visit Prapor', ru: 'Посетить Прапора', mapIds: [] },
      { en: 'Hand over the item to Prapor: Rechargeable battery', ru: 'Передать Прапору предмет: аккумуляторная батарея', mapIds: [], steps: [{ en: 'Find the item in raid: Rechargeable battery', ru: 'Найти в рейде: аккумуляторная батарея' }] },
      { en: 'Hand over the item to Prapor: Printed circuit board', ru: 'Передать Прапору предмет: печатная плата', mapIds: [], steps: [{ en: 'Find the item in raid: Printed circuit board', ru: 'Найти в рейде: печатная плата' }] },
      { en: 'Hand over the item to Prapor: Toolset', ru: 'Передать Прапору предмет: набор инструментов', mapIds: [], steps: [{ en: 'Find the item in raid: Toolset', ru: 'Найти в рейде: набор инструментов' }] },
      { en: 'Wait for the information from Prapor', ru: 'Дождаться информации от Прапора', mapIds: [] },
      { en: 'Hand over the flight crew\'s transcript to Prapor', ru: 'Передать Прапору расшифровку переговоров экипажа', mapIds: ['shoreline'], steps: [{ en: 'Find the pilots\' transcript', ru: 'Найти расшифровку переговоров пилотов' }], points: [{ mapId: 'shoreline', x: 401.74, z: -44.32 }] },
      { en: 'Hand over Elektronik\'s secure flash drive to Prapor', ru: 'Передать Прапору защищённую флешку Электроника', mapIds: ['shoreline'], steps: [{ en: 'Find Elektronik\'s secure flash drive', ru: 'Найти защищённую флешку Электроника' }], points: [{ mapId: 'shoreline', x: 401.76, z: -42.14 }] },
      { en: 'Wait for the information from Prapor', ru: 'Дождаться информации от Прапора', mapIds: [] },
      { en: 'Retrieve the armored case', ru: 'Забрать бронированный кейс', mapIds: ['woods'], steps: [{ en: 'Find any additional clues', ru: 'Найти дополнительные улики', optional: true }], points: [{ mapId: 'woods', x: -247.29, z: -21.26 }] },
      { en: 'Hand over the armored case to Prapor', ru: 'Передать бронированный кейс Прапору', mapIds: [] },
      { en: 'Keep the armored case for yourself', ru: 'Оставить бронированный кейс себе', mapIds: [] },
    ],
  },
  {
    // By hand, 04.11.2026, a player's report: of the first stage's 8 points 4 were the places that start the chapter (the mattress
    // at the Scav base, the radar on Reserve, the bunker on Shoreline, the rock at the USEC camp), called places of the patch.
    // A chapter shows only once the game has it open, so those places say nothing to a player who sees them. Only the patches stay.
    id: 'batya', order: 3, en: 'Batya', ru: 'Батя', aliases: ['Батя', 'Batya'], requires: [],
    stages: [
      { en: 'Locate the traces of the BEAR special squad', ru: 'Найти следы спецотряда BEAR', aliases: ['Найти след спецподразделения BEAR'], mapIds: ['customs', 'woods', 'reserve', 'lighthouse'], steps: [{ en: 'Locate and obtain the Bogatyr squad patch', ru: 'Найти и забрать шеврон отряда «Богатыри»', optional: true, aliases: ['Найти патч Богатырей'] }], points: [{ mapId: 'customs', x: 502.66, z: 94.83, note: 'Шеврон отряда «Богатыри»: на диване в домике на холме к юго-западу от новой заправки.' }, { mapId: 'reserve', x: -5.49, z: 172.1, outline: [[2.93, 163.83], [-17.8, 165.13], [-18.44, 185.26], [3.58, 182.88], [2.28, 163.4]], note: 'Шеврон отряда «Богатыри»: на упаковке на верхней крыше центра управления воздушным пространством (Белый Король).' }, { mapId: 'woods', x: 197.1, z: -603.11, note: 'Шеврон отряда «Богатыри»: на земле у БРДМ из грузового конвоя.' }, { mapId: 'lighthouse', x: -59.09, z: 457.15, note: 'Шеврон отряда «Богатыри»: в лагере BEAR, на спальном мешке или на пне.' }] },
      { en: 'Learn more about the Bogatyr squad from the traders', ru: 'Узнать у торговцев больше об отряде «Богатыри»', aliases: ['Узнать у торговцев больше о Богатырях'], mapIds: [] },
      // Owner, 11.11.2026 (the game's own screen): two main goals here — «Найти позицию «Рябина»» and «Найти форпост «Гнездо»»,
      // two places (Woods and Interchange); the guides list Gnezdo only later (stage «Найти пост «Гнездо»» below).
      { en: 'Locate the Ryabina outpost', ru: 'Найти позицию «Рябина»', aliases: ['Найти пост «Рябина»'], mapIds: ['woods', 'interchange'], steps: [{ en: 'Locate the Gnezdo outpost', ru: 'Найти форпост «Гнездо»', shown: true }], points: [{ mapId: 'woods', x: 37.96, z: -323.49, note: 'Пост «Рябина»' }, { mapId: 'interchange', x: -332.01, z: -53.98, outline: [[-327.09, -71.96], [-320.32, -67.72], [-314.86, -61.06], [-313.12, -53.09], [-315.35, -46.36], [-318.77, -39.95], [-327.16, -31.92], [-335.73, -29.99], [-347.09, -32.1], [-355.42, -43.19], [-356.04, -54.4], [-351.07, -63.37], [-340.57, -70.4], [-330.82, -71.9], [-326.72, -72.33]], note: 'Пост «Гнездо»' }] },
      { en: 'Find more information about the Bogatyr squad', ru: 'Найти больше информации об отряде «Богатыри»', aliases: ['Найти памятный предмет одного из Богатырей', 'Найти информацию о Богатырях'], mapIds: ['woods'], steps: [{ en: 'Locate and obtain a keepsake of one of the Bogatyrs', ru: 'Найти и забрать памятную вещь одного из богатырей', optional: true, aliases: ['Найти памятный предмет одного из Богатырей'] }], points: [{ mapId: 'woods', x: 40.38, z: -319.52 }] },
      { en: 'Locate the Carousel outpost', ru: 'Найти пост «Карусель»', aliases: ['Найти форпост «Карусель»'], mapIds: ['interchange'], points: [{ mapId: 'interchange', x: 74.1, z: -296.34, outline: [[91.53, -304.92], [47.51, -305.22], [48.1, -283.9], [91.82, -283.01], [91.53, -304.63]] }] },
      { en: 'Find the Bogatyr squad\'s personal notes', ru: 'Найти личные записи отряда «Богатыри»', aliases: ['Найти личные записи Богатырей'], mapIds: ['interchange'] },
      { en: 'Learn more about Strelets', ru: 'Узнать больше о Стрельце', mapIds: ['interchange'], points: [{ mapId: 'interchange', x: 74.34, z: -296.45, outline: [[92.12, -304.63], [46.63, -304.63], [47.22, -284.19], [92.71, -283.6], [93, -305.22]] }] },
      { en: 'Learn more about Taran', ru: 'Узнать больше о Таране', aliases: ['Найти личный предмет Богатырей'], mapIds: ['interchange'], steps: [{ en: 'Locate and obtain a personal item of one of the Bogatyrs', ru: 'Найти и забрать личную вещь одного из богатырей', optional: true, aliases: ['Найти личный предмет Богатырей'] }], points: [{ mapId: 'interchange', x: 74.18, z: -292.1, outline: [[92.13, -283.42], [91.81, -304.82], [47.13, -304.82], [47.72, -284.13], [92.1, -283.33]] }, { mapId: 'interchange', x: 74.22, z: -296.4, note: 'Найти и забрать личную вещь одного из богатырей', outline: [[92.15, -304.77], [47.01, -304.9], [47.55, -284.09], [92.27, -283.29], [92.1, -304.94]] }] },
      { en: 'Learn more about Voevoda', ru: 'Узнать больше о Воеводе', mapIds: ['interchange'], points: [{ mapId: 'interchange', x: 74.41, z: -296.64, outline: [[92.31, -305.15], [47.09, -305.24], [47.64, -284.04], [92.61, -283.45], [92.4, -305.32]] }] },
      { en: 'Find Voevoda\'s personal belongings', ru: 'Найти личные вещи Воеводы', aliases: ['Найти личные вещи командира отряда'], mapIds: ['interchange'], steps: [{ en: 'Locate and obtain the squad commander\'s recorder', ru: 'Найти и забрать диктофон командира отряда', optional: true, aliases: ['Найти личные вещи командира отряда'] }], points: [{ mapId: 'interchange', x: 74.42, z: -296.47, outline: [[92.52, -305.14], [46.95, -304.69], [47.64, -284.01], [92.41, -283.36], [92.58, -305.13]] }, { mapId: 'interchange', x: 74.33, z: -296.49, outline: [[92.67, -305.15], [91.94, -283.22], [47.5, -284.1], [46.88, -304.8], [92.68, -305.18]] }] },
      // Owner, 24.11.2026 (the game's screen): this stage's main goals in the game are two, «Найти позицию «Рябина»» and
      // «Найти форпост «Гнездо»»; it listed only Gnezdo.
      { en: 'Locate the Gnezdo outpost', ru: 'Найти форпост «Гнездо»', aliases: ['Найти пост «Гнездо»'], mapIds: ['interchange', 'woods'], steps: [{ en: 'Locate the Ryabina outpost', ru: 'Найти позицию «Рябина»', shown: true }], points: [{ mapId: 'woods', x: 37.96, z: -323.49, note: 'Пост «Рябина»' }, { mapId: 'interchange', x: -332.01, z: -53.98, outline: [[-327.09, -71.96], [-320.32, -67.72], [-314.86, -61.06], [-313.12, -53.09], [-315.35, -46.36], [-318.77, -39.95], [-327.16, -31.92], [-335.73, -29.99], [-347.09, -32.1], [-355.42, -43.19], [-356.04, -54.4], [-351.07, -63.37], [-340.57, -70.4], [-330.82, -71.9], [-326.72, -72.33]], note: 'Пост «Гнездо»' }] },
      { en: 'Search the Gnezdo outpost', ru: 'Обыскать пост «Гнездо»', aliases: ['Обыскать форпост «Гнездо»'], mapIds: ['interchange'] },
      { en: 'Figure out what happened to the Bogatyr squad', ru: 'Выяснить, что случилось с отрядом «Богатыри»', aliases: ['Узнать, что случилось с Богатырями'], mapIds: ['interchange'], points: [{ mapId: 'interchange', x: -331.86, z: -51.39, outline: [[-312.35, -53.15], [-317.11, -65.08], [-323.03, -70.37], [-334, -72.17], [-345.76, -67.98], [-353.85, -59.51], [-356.23, -48.73], [-351.32, -36.51], [-340.86, -30.57], [-330.25, -30.5], [-322.24, -35.42], [-315.09, -45.19], [-312.13, -52.86]] }] },
      { en: 'Figure out where the Bogatyr squad got ambushed', ru: 'Выяснить, где отряд «Богатыри» попал в засаду', aliases: ['Узнать, где Богатыри попали в засаду'], mapIds: [] },
      { en: 'Learn more about the Bogatyr squad\'s activities', ru: 'Узнать больше о деятельности отряда «Богатыри»', aliases: ['Узнать больше о деятельности Богатырей'], mapIds: [] },
      { en: 'Learn more about the Bogatyr squad\'s members', ru: 'Узнать больше о бойцах отряда «Богатыри»', aliases: ['Узнать больше о составе Богатырей'], mapIds: [] },
      { en: 'Locate the ambush spot', ru: 'Найти место засады', mapIds: ['woods'], points: [{ mapId: 'woods', x: -434, z: -36.62, outline: [[-449.55, -64.55], [-417.66, -63.07], [-391.39, -53.63], [-393.75, -30.92], [-402.9, -9.38], [-412.94, -0.24], [-451.61, 4.19], [-462.24, -4.37], [-466.08, -30.92], [-459.58, -54.22], [-451.32, -66.91], [-448.96, -65.43]] }] },
      { en: 'Obtain more information about the Bogatyr squad', ru: 'Добыть больше информации об отряде «Богатыри»', aliases: ['Найти больше информации о Богатырях'], mapIds: [] },
      { en: 'Inspect Moreman\'s body', ru: 'Осмотреть тело Моремана', aliases: ['Найти жетон одного из Богатырей', 'Осмотреть труп Моремана'], mapIds: [], steps: [{ en: 'Locate and obtain Moreman\'s phone', ru: 'Найти и забрать телефон Моремана', optional: true, aliases: ['Найти телефон Моремана'] }, { en: 'Locate and obtain a dogtag of one of the Bogatyrs', ru: 'Найти и забрать жетон одного из богатырей', optional: true, aliases: ['Найти жетон одного из Богатырей'] }] },
      { en: 'Retrieve more information about the ambush from Moreman’s phone', ru: 'Извлечь из телефона Моремана больше информации о засаде', aliases: ['Достать больше информации о засаде из телефона Моремана'], mapIds: [], steps: [{ en: 'Study the data from Moreman\'s phone', ru: 'Изучить данные с телефона Моремана', optional: true, aliases: ['Изучить все данные с телефона Моремана'] }] },
      { en: 'Upgrade the Intelligence Center to Level 3 in the Hideout', ru: 'Улучшить Разведцентр в убежище до 3-го уровня', aliases: ['Построить Разведцентр 3-го уровня с узлом защищённой связи', 'Улучшить Разведцентр до 3 уровня'], mapIds: [] },
      { en: 'Contact the Bogatyr squad', ru: 'Связаться с отрядом «Богатыри»', aliases: ['Выйти на связь с Богатырями'], mapIds: [] },
      { en: 'Gain access to Lightkeeper', ru: 'Получить доступ к Смотрителю', mapIds: ['lighthouse'], points: [{ mapId: 'lighthouse', x: 445.93, z: 462.74 }] },
      { en: 'Stay on good terms with Lightkeeper', ru: 'Сохранять хорошие отношения со Смотрителем', aliases: ['Не терять доступ к Смотрителю'], mapIds: [] },
      { en: 'Bring all the Bogatyr squad\'s items to Lightkeeper', ru: 'Принести Смотрителю все вещи отряда «Богатыри»', aliases: ['Взять все знаки принадлежности Богатырей на Маяк и передать Смотрителю'], mapIds: ['lighthouse'], steps: [{ en: 'Gather all the found items related to the squad', ru: 'Собрать все найденные вещи, связанные с отрядом', aliases: ['Сохранить все найденные знаки принадлежности'] }, { en: 'Hand over the Bogatyr squad patch to Lightkeeper', ru: 'Передать Смотрителю шеврон отряда «Богатыри»', aliases: ['Передать Патч Богатырей Смотрителю'] }, { en: 'Hand over Moreman\'s dogtag to Lightkeeper', ru: 'Передать Смотрителю жетон Моремана', aliases: ['Передать жетон Моремана Смотрителю'] }, { en: 'Hand over Strelets\' amulet to Lightkeeper', ru: 'Передать Смотрителю амулет Стрельца', aliases: ['Передать амулет Стрельца Смотрителю'] }, { en: 'Hand over Taran\'s postcard to Lightkeeper', ru: 'Передать Смотрителю открытку Тарана', aliases: ['Передать открытку Тарана Смотрителю'] }, { en: 'Hand over Voevoda\'s audio recorder to Lightkeeper', ru: 'Передать Смотрителю диктофон Воеводы', aliases: ['Передать диктофон Воеводы Смотрителю'] }], points: [{ mapId: 'lighthouse', x: 444.44, z: 462.95 }] },
      { en: 'Wait for Voevoda to reach out', ru: 'Дождаться, когда Воевода выйдет на связь', mapIds: [] },
      { en: 'Reach the Light Machine Guns skill level 5', ru: 'Достичь 5-го уровня навыка «Ручные пулемёты»', aliases: ['Поднять навык Лёгкие пулемёты до 5 уровня'], mapIds: [] },
      { en: 'Reach the Assault Rifles skill level 10', ru: 'Достичь 10-го уровня навыка «Штурмовые винтовки»', aliases: ['Поднять навык Штурмовые винтовки до 10 уровня'], mapIds: [] },
      { en: 'Reach the Stress Resistance skill level 10', ru: 'Достичь 10-го уровня навыка «Стрессоустойчивость»', aliases: ['Поднять навык Стрессоустойчивость до 10 уровня'], mapIds: [] },
      { en: 'Reach the Strength skill level 15', ru: 'Достичь 15-го уровня навыка «Сила»', aliases: ['Поднять навык Сила до 15 уровня'], mapIds: [] },
      { en: 'Eliminate any target without dying', ru: 'Ликвидировать любые цели, не погибнув', aliases: ['Устранить любые цели, не умерев'], mapIds: [] },
      { en: 'Eliminate PMC operatives without dying', ru: 'Ликвидировать бойцов ЧВК, не погибнув', aliases: ['Устранить ЧВК, не умерев'], mapIds: [] },
      { en: 'Contact Voevoda', ru: 'Связаться с Воеводой', mapIds: [] },
      { en: 'Locate the traces of the traitors', ru: 'Найти следы предателей', aliases: ['Найти след предателей'], mapIds: ['reserve', 'lighthouse', 'interchange'], steps: [{ en: 'Investigate the command bunker on Reserve', ru: 'Осмотреть командный бункер на Резерве', optional: true, aliases: ['Осмотреть командный центр в бункере на локации Резерв'] }, { en: 'Investigate the BEAR camp on Lighthouse', ru: 'Осмотреть лагерь BEAR на Маяке', optional: true, aliases: ['Осмотреть лагерь BEAR на локации Маяк'] }, { en: 'Investigate the BEAR camp east of the Ultra mall on Interchange', ru: 'Осмотреть лагерь BEAR к востоку от ТЦ «Ультра» на Развязке', optional: true, aliases: ['Осмотреть лагерь BEAR на востоке от Ультры на локации Развязка'] }], points: [{ mapId: 'reserve', x: -117.2, z: 35.06, note: 'Осмотреть командный бункер на Резерве', outline: [[-88.35, 45.31], [-101.22, 1.87], [-159.46, 17.14], [-149.3, 62.96], [-87.68, 48.03]] }, { mapId: 'lighthouse', x: -64.79, z: 452.41, note: 'Осмотреть лагерь BEAR на Маяке', outline: [[-67.79, 449.41], [-61.79, 449.41], [-61.79, 455.41], [-67.79, 455.41], [-67.79, 449.41]] }, { mapId: 'interchange', x: -333.97, z: -54.39, note: 'Осмотреть лагерь BEAR к востоку от ТЦ «Ультра» на Развязке', outline: [[-325.38, -71.57], [-348.23, -66.38], [-355.21, -57.57], [-353.38, -39.33], [-333.62, -30.04], [-317.54, -41.09], [-313.4, -57.52], [-325.04, -71.65]] }] },
      { en: 'Interrogate Prapor', ru: 'Допросить Прапора', mapIds: [] },
      { en: 'Figure out how the cultists are connected to the General', ru: 'Выяснить, как культисты связаны с Генералом', aliases: ['Узнать, как сектанты связаны с Генералом'], mapIds: ['shoreline', 'woods', 'reserve', 'customs'], steps: [{ en: 'Investigate the cultist circle on Shoreline', ru: 'Осмотреть круг культистов на Береге', optional: true, aliases: ['Осмотреть круг сектантов на локации Берег'] }, { en: 'Investigate the cultist circle on Woods', ru: 'Осмотреть круг культистов в Лесу', optional: true, aliases: ['Осмотреть круг сектантов на локации Лес'] }, { en: 'Investigate the cultist circle on Reserve', ru: 'Осмотреть круг культистов на Резерве', optional: true, aliases: ['Осмотреть круг сектантов на локации Резерв'] }, { en: 'Investigate the cultist circle on Customs', ru: 'Осмотреть круг культистов на Таможне', optional: true, aliases: ['Осмотреть круг сектантов на локации Таможня'] }], points: [{ mapId: 'shoreline', x: 245.23, z: 428.35, note: 'Осмотреть круг культистов на Береге', outline: [[249.44, 422.08], [241.51, 420.92], [238.42, 437.36], [247.32, 438.71], [249.44, 422.66]] }, { mapId: 'woods', x: -128.64, z: -686.14, note: 'Осмотреть круг культистов в Лесу', outline: [[-133.38, -686.42], [-124.69, -688.77], [-123.9, -685.87], [-132.59, -683.52], [-133.38, -686.42]] }, { mapId: 'reserve', x: -122.53, z: 28, y: -13.07, note: 'Круг культистов (любое из 3 мест): командный бункер, под землёй', outline: [[-124.37, 26.95], [-121.47, 26.16], [-120.69, 29.06], [-123.58, 29.84], [-124.37, 26.95]] }, { mapId: 'reserve', x: -155.46, z: 72.44, y: -8.38, note: 'Круг культистов (любое из 3 мест): подвал «Чёрной пешки»', outline: [[-157.3, 71.38], [-154.41, 70.6], [-153.62, 73.49], [-156.52, 74.28], [-157.3, 71.38]] }, { mapId: 'reserve', x: 191.7, z: -225.99, note: 'Круг культистов (любое из 3 мест): казармы у вокзала', outline: [[190, -226.57], [192.9, -227.34], [193.41, -225.41], [190.51, -224.64], [190, -226.57]] }, { mapId: 'customs', x: 177.29, z: 181.71, note: 'Осмотреть круг культистов на Таможне', outline: [[171.86, 188.76], [187.67, 186.63], [185.3, 171.34], [169.88, 173.47], [171.73, 188.36]] }] },
      { en: 'Talk to Lightkeeper', ru: 'Поговорить со Смотрителем', mapIds: ['lighthouse'], points: [{ mapId: 'lighthouse', x: 445.06, z: 462.9 }] },
      { en: 'Wait for Lightkeeper to prepare the documents on The Unheard', ru: 'Дождаться, пока Смотритель подготовит документы о Неизвестных', aliases: ['Дождаться, когда Смотритель подготовит документы о Неизвестных'], mapIds: [], steps: [{ en: 'Read the agent network deployment report', ru: 'Прочитать отчёт о развёртывании агентурной сети', aliases: ['Прочесть отчет о развёртывании агентурной сети'] }] },
    ],
  },
  {
    id: 'the-unheard', order: 4, en: 'The Unheard', ru: 'Неизвестные', aliases: ['Неизвестные', 'Неуслышанные', 'The Unheard'], requires: [],
    stages: [
      // The note is in one of three places (the wiki): the TerraGroup security post and office on Streets, or office 4 of the TerraGroup
      // building on Ground Zero (level 21+, the science office key) — that point stood on the next stage, which is in The Lab.
      { en: 'Learn more about The Unheard', ru: 'Узнать больше о Неизвестных', mapIds: ['streets-of-tarkov', 'ground-zero'], points: [{ mapId: 'streets-of-tarkov', x: 57.47, z: -64.8, outline: [[69.68, -77.98], [39.92, -78.74], [39.54, -44.46], [68.15, -44.85], [70.06, -77.98]] }, { mapId: 'streets-of-tarkov', x: -34.63, z: -115.54, outline: [[-25.7, -121.02], [-48.21, -120.26], [-48.59, -108.83], [-25.32, -107.31], [-25.32, -120.26]] }, { mapId: 'ground-zero', x: -14.77, z: 50.49, y: 30.7, note: 'Записка (с 21 уровня): офис № 4 на 2-м этаже главного здания TerraGroup, нужен ключ от научного офиса TerraGroup', outline: [[-20.1, 57.77], [-19.19, 38.96], [-9.8, 38.65], [-4.04, 59.28], [-20.7, 57.77]] }] },
      // The document is in The Lab, in the laboratory by the dome (the wiki, tarkovforge); this point stood on the next stage.
      { en: 'Learn more about TerraGroup\'s activities', ru: 'Узнать больше о деятельности TerraGroup', mapIds: ['the-lab'], points: [{ mapId: 'the-lab', x: -161.37, z: -374.86, note: 'Документ — в лаборатории у купола (1-й уровень), рядом с экраном', outline: [[-165.91, -377.17], [-166.11, -371.84], [-154.66, -371.31], [-154.26, -376.63], [-165.91, -377.34]] }] },
      { en: 'Learn more about the "fuel" mentioned in the note', ru: 'Узнать больше о «топливе», упомянутом в записке', mapIds: ['the-lab'], points: [{ mapId: 'the-lab', x: -152.49, z: -403.37, y: 5.2, note: 'Факс — в офисе O23 (2-й уровень), на тумбе рядом с сейфом', outline: [[-160.19, -411.43], [-159.99, -391.9], [-140.84, -392.08], [-140.84, -410.54], [-160.58, -410.9]] }] },
      { en: 'Find more information about the special catalyst shipment', ru: 'Найти больше информации о специальной партии катализатора', mapIds: ['factory'], points: [{ mapId: 'factory', x: -12.71, z: -5.86, note: 'Маршрутный лист — на жёлтой бочке у пролома в полу' }] },
      { en: 'Locate Rzhevsky\'s service vehicle', ru: 'Найти служебную машину Ржевского', mapIds: ['streets-of-tarkov'], steps: [{ en: 'Obtain Rzhevsky\'s personal belongings', ru: 'Забрать личные вещи Ржевского' }], points: [{ mapId: 'streets-of-tarkov', x: 21.33, z: 356.24 }] },
      { en: 'Retrieve the data from the hard drive in Rzhevsky\'s car', ru: 'Извлечь данные с жёсткого диска из машины Ржевского', mapIds: [], steps: [{ en: 'Take the hard drive from Rzhevsky\'s car', ru: 'Забрать жёсткий диск из машины Ржевского' }] },
      { en: 'Read the transcript of Rzhevsky\'s conversation', ru: 'Прочитать расшифровку разговора Ржевского', mapIds: [] },
      { en: 'Locate and obtain the documents on the Blue Ice fuel catalyst research', ru: 'Найти и забрать документы об исследовании катализатора топлива «Голубой лёд»', mapIds: ['factory'], needs: 'TerraGroup storage room keycard', points: [{ ...TG_STORAGE_ROOM, note: 'Склад TerraGroup в тоннелях у выхода «Бункерная дверь с камерой»: отчёт — на книжной полке у двери или на сейфе у стола' }] },
      { en: 'Find as much information as possible about the plans of The Unheard', ru: 'Найти как можно больше информации о планах Неизвестных', mapIds: ['factory'], needs: 'TerraGroup storage room keycard', points: [{ ...TG_STORAGE_ROOM, note: 'Сожжённый документ — на столе или на правой металлической полке склада TerraGroup' }] },
      { en: 'Learn more about The Unheard', ru: 'Узнать больше о Неизвестных', mapIds: [] },
      { en: 'Learn more about A.P.\'s activities', ru: 'Узнать больше о деятельности А.П.', mapIds: ['the-lab'], points: AP_LAB_POINTS },
      { en: 'Learn more about A.P.\'s role', ru: 'Узнать больше о роли А.П.', mapIds: ['the-lab'], points: AP_LAB_POINTS },
      { en: 'Search for any mention of A.P. in The Lab', ru: 'Найти в Лаборатории любые упоминания А.П.', mapIds: ['the-lab'], points: AP_LAB_POINTS },
      { en: 'Locate A.P.\'s room in the Health Resort', ru: 'Найти номер А.П. в Санатории', mapIds: ['shoreline'], steps: [{ en: 'Find out which room A.P. was assigned to', ru: 'Выяснить, в каком номере жил А.П.', optional: true }], points: [{ ...AP_ROOM_305, note: 'Номер А.П. — 305 восточного крыла Санатория (3-й этаж)' }, { mapId: 'shoreline', x: -194.53, z: -84.99, note: 'Записка на посту охраны (опционально): 1-й этаж западного крыла, стол у комнаты охраны у южного входа', outline: [[-188.29, -92.91], [-204.9, -93.17], [-204.52, -72.85], [-187.01, -72.72], [-187.91, -93.29]] }] },
      { en: 'Obtain A.P.\'s personal belongings', ru: 'Забрать личные вещи А.П.', mapIds: ['shoreline'], points: [{ ...AP_ROOM_305, note: 'Ключ от корпоративной квартиры TerraGroup — на правой тумбочке в номере 305 восточного крыла' }] },
      { en: 'Obtain A.P.\'s data storage device', ru: 'Забрать накопитель данных А.П.', mapIds: ['shoreline'], points: [{ ...AP_ROOM_305, note: 'Флешка — в ноутбуке на столе в номере 305 восточного крыла' }], steps: [{ en: 'Take the flash drive from A.P.\'s room', ru: 'Забрать флешку из номера А.П.' }] },
      { en: 'Decrypt the flash drive from A.P.\'s room', ru: 'Расшифровать флешку из номера А.П.', mapIds: [] },
      { en: 'Ask Mechanic for help', ru: 'Попросить помощи у Механика', mapIds: [] },
      { en: 'Hand over the cash to Mechanic', ru: 'Передать деньги Механику', mapIds: [], steps: [{ en: 'Collect the required amount in RUB', ru: 'Собрать нужную сумму в рублях' }] },
      { en: 'Hand over the A.P. flash drive to Mechanic', ru: 'Передать Механику флешку А.П.', mapIds: [] },
      { en: 'Wait for the news from Elektronik', ru: 'Дождаться новостей от Электроника', mapIds: [] },
      { en: 'Integrate the tech files from A.P.\'s flash drive into a TerraGroup keycard', ru: 'Записать технические файлы с флешки А.П. на ключ-карту TerraGroup', mapIds: [] },
      { en: 'Access A.P.\'s corporate apartment', ru: 'Попасть в корпоративную квартиру А.П.', mapIds: ['streets-of-tarkov'], needs: 'TerraGroup corporate apartment key', points: [{ mapId: 'streets-of-tarkov', x: 128.66, z: -43.09, outline: [[133.79, -15.36], [139.92, -41.86], [147.41, -50.69], [147.07, -60.2], [142.64, -69.37], [138.56, -71.07], [123.93, -63.94], [106.57, -45.25], [100.45, -28.27], [101.13, -14], [133.79, -14]] }] },
      { en: 'Investigate A.P.\'s apartment', ru: 'Осмотреть квартиру А.П.', mapIds: ['streets-of-tarkov'], needs: 'TerraGroup corporate apartment key', points: [{ ...AP_APARTMENT, note: 'Квартира 1 на 2-м этаже ЖК «Кардинал»' }] },
      { en: 'Access the hidden room in A.P.\'s apartment', ru: 'Попасть в потайную комнату в квартире А.П.', mapIds: ['streets-of-tarkov'], needs: 'Reprogrammed keycard for A.P.\'s apartment lock (Green)', points: [{ ...AP_APARTMENT, note: 'Потайная комната — в конце коридора квартиры А.П., открывается зелёной ключ-картой' }] },
      { en: 'Study the TerraGroup documentation in A.P.\'s office', ru: 'Изучить документацию TerraGroup в кабинете А.П.', mapIds: ['streets-of-tarkov'], points: [{ ...AP_APARTMENT, note: 'Приказ — на полу рядом с коробками в потайной комнате' }] },
      { en: 'Study the role of the Blue Ice catalyst in The Unheard\'s protocol', ru: 'Изучить роль катализатора «Голубой лёд» в протоколе Неизвестных', mapIds: ['streets-of-tarkov'], points: [{ ...AP_APARTMENT, note: 'Копия отчёта — на левом краю стола в потайной комнате' }] },
      { en: 'Learn more about The Unheard\'s protocol', ru: 'Узнать больше о протоколе Неизвестных', mapIds: ['streets-of-tarkov'], points: [{ ...AP_APARTMENT, note: 'Документ — на стопке документов в потайной комнате' }] },
      { en: 'Learn more about The Unheard', ru: 'Узнать больше о Неизвестных', mapIds: [] },
      { en: 'Figure out how The Unheard are connected to Tarkov', ru: 'Выяснить, как Неизвестные связаны с Тарковом', mapIds: ['streets-of-tarkov'], points: [{ ...AP_APARTMENT, note: 'Документ — на правом краю стола в потайной комнате' }] },
    ],
  },
  {
    id: 'blue-fire', order: 5, en: 'Blue Fire', ru: 'Синий огонь', aliases: ['Синий огонь', 'Синее пламя', 'Blue Fire'], requires: [],
    stages: [
      { en: 'Talk to Mechanic about the EMP blast', ru: 'Поговорить с Механиком об электромагнитном импульсе', mapIds: ['streets-of-tarkov'], steps: [{ en: 'Gain access to Mechanic', ru: 'Получить доступ к Механику', optional: true }], points: [{ mapId: 'streets-of-tarkov', x: 66.49, z: 311.26, outline: [[70.51, 301.77], [60.71, 301.61], [60.55, 325.52], [70.19, 325.52], [70.49, 301.89]] }, { mapId: 'streets-of-tarkov', x: 188.48, z: 226.6, outline: [[190.3, 224.13], [185.59, 224.23], [185.69, 230.27], [190.3, 230.06], [190.51, 224.33]] }] },
      // Owner, 24.11.2026 (the game's screen: «Найти обломок устройства… стоит осмотреть их точки на Улицах Таркова и Эпицентре»):
      // the game's words, and the two places the guides give (tarkovforge, tarkov-market: one of them is enough), both on Streets
      // behind a key — the middle of each room (keyRoomBoxes.json of its door's lock, the door's height for the floor).
      { en: 'Locate and obtain the device fragment', ru: 'Найти обломок устройства', mapIds: ['streets-of-tarkov'], aliases: ['Найти и забрать фрагмент устройства', 'Find the device debris'], points: [
        { mapId: 'streets-of-tarkov', x: 62.7, z: 306.8, y: 7.88, note: 'Закрытая секция автосалона LexOs, 2-й этаж: в контейнере с едой. Ключ от закрытой секции автосалона' },
        { mapId: 'streets-of-tarkov', x: 188.1, z: 227.3, y: 0.85, note: 'Комната сектантов на Чеканной, 13: в цветочном горшке в углу. Ключ от странной комнаты (Меченый)' },
      ] },
      { en: 'Hand over the device fragment to Mechanic', ru: 'Передать Механику обломок устройства', aliases: ['Передать Механику фрагмент устройства'], mapIds: [] },
      { en: 'Plant the hacking device in the server room in The Lab', ru: 'Установить устройство взлома в серверной Лаборатории', mapIds: ['the-lab'], needs: 'Local network hacking device', points: [{ mapId: 'the-lab', x: -121.9, z: -328.97, y: 5.2 }] },
      { en: 'Hand over the fragment of Item 1156 to Mechanic', ru: 'Передать Механику фрагмент Изделия 1156', mapIds: [] },
      { en: 'Keep the fragment of Item 1156 for yourself', ru: 'Оставить фрагмент Изделия 1156 себе', mapIds: [] },
      { en: 'Find a lead on Item 1156', ru: 'Найти зацепку по Изделию 1156', mapIds: ['ground-zero', 'lighthouse', 'the-lab'], points: [{ mapId: 'the-lab', x: -148.52, z: -403.28, y: 5.2, outline: [[-140.61, -410.92], [-160.53, -411.13], [-160.04, -391.47], [-140.79, -391.96], [-140.64, -410.92]] }, { mapId: 'lighthouse', x: -80.17, z: -77.41, outline: [[-73.15, -98.98], [-92.01, -98.1], [-91.57, -44.19], [-72.72, -45.5], [-71.4, -100.29]] }, { mapId: 'ground-zero', x: -14.31, z: 50.92, outline: [[-20.01, 58.72], [-3.13, 58.36], [-8.31, 39.29], [-20.01, 39.6], [-20.1, 58.65]] }] },
      { en: 'Investigate the Rus Post office', ru: 'Осмотреть отделение «Рус Пост»', mapIds: ['streets-of-tarkov'], points: [{ mapId: 'streets-of-tarkov', x: 38.78, z: 118.33, outline: [[42.83, 127.15], [42.95, 105.51], [32.35, 105.16], [32.71, 127.03], [43.07, 126.79]] }] },
      { en: 'Locate the Rus Post car', ru: 'Найти машину «Рус Пост»', mapIds: ['streets-of-tarkov'], points: [{ mapId: 'streets-of-tarkov', x: 25.2, z: 111.22 }] },
      { en: 'Obtain the blueprint for Item 1156', ru: 'Добыть чертёж Изделия 1156', mapIds: [] },
    ],
  },
  {
    id: 'they-are-already-here', order: 6, en: 'They Are Already Here', ru: 'Они уже здесь', aliases: ['Они уже здесь', 'They Are Already Here'], requires: [],
    stages: [
      { en: 'Learn more about the victim', ru: 'Узнать больше о жертве', mapIds: [] },
      { en: 'Locate a place connected to the Eye of the World', ru: 'Найти место, связанное с Оком мира', mapIds: ['lighthouse'], points: [{ mapId: 'lighthouse', x: -303.88, z: -317.04 }] },
      { en: 'Learn more about the cultists\' victim from the torture room', ru: 'Узнать больше о жертве культистов из пыточной', mapIds: [] },
      { en: 'Locate the cult victim\'s apartment', ru: 'Найти квартиру жертвы культа', mapIds: ['streets-of-tarkov', 'lighthouse'], steps: [{ en: 'Obtain the key to the apartment', ru: 'Добыть ключ от квартиры', optional: true }], points: [{ mapId: 'streets-of-tarkov', x: -58.42, z: -146.59 }, { mapId: 'lighthouse', x: -303.76, z: -315.56, note: 'Добыть ключ от квартиры' }] },
      { en: 'Investigate the victim\'s apartment', ru: 'Осмотреть квартиру жертвы', mapIds: ['streets-of-tarkov'], needs: 'Cult victim\'s apartment key', points: [{ mapId: 'streets-of-tarkov', x: -59.22, z: -146.19 }] },
      { en: 'Obtain the victim\'s first audio tape', ru: 'Забрать первую аудиокассету жертвы', mapIds: ['streets-of-tarkov'], points: [{ mapId: 'streets-of-tarkov', x: -57.1, z: -148.19, outline: [[-48.69, -152.73], [-69.55, -152.32], [-69.55, -141.33], [-49, -141.44], [-48.69, -153.15]] }] },
      { en: 'Obtain and read the book that the cultists planted with Igor', ru: 'Забрать и прочитать книгу, которую культисты подбросили Игорю', mapIds: ['streets-of-tarkov'], points: [{ mapId: 'streets-of-tarkov', x: -57.2, z: -145.87, outline: [[-48.99, -141.41], [-48.72, -152.81], [-69.63, -152.55], [-69.65, -141.28], [-49.01, -141.32]] }] },
      { en: 'Ask Mechanic about the Eye of the World', ru: 'Расспросить Механика об Оке мира', mapIds: [], steps: [{ en: 'Gain access to Mechanic', ru: 'Получить доступ к Механику', optional: true }] },
      { en: 'Locate and neutralize Cultist Priest', ru: 'Найти и ликвидировать Жреца культа', mapIds: ['factory', 'customs', 'woods', 'shoreline', 'ground-zero'] },
      { en: 'Obtain more information on the Eye of the World', ru: 'Добыть больше информации об Оке мира', mapIds: ['customs', 'streets-of-tarkov', 'reserve'], needs: 'Cultist priest\'s note, Dorm room 314 marked key / Abandoned factory marked key / RB-BK marked key / RB-PKPM marked key / RB-VO marked key' },
      { en: 'Locate the place marked with the Eye of the World on Lighthouse', ru: 'Найти на Маяке место, отмеченное Оком мира', mapIds: ['lighthouse'], points: [{ mapId: 'lighthouse', x: -79.35, z: -76.58, outline: [[-71.37, -97.93], [-91.33, -98.51], [-91.48, -44.02], [-71.29, -44.46], [-71.29, -98]] }] },
      { en: 'Investigate the ransacked cultist room in the chalet', ru: 'Осмотреть разгромленную комнату культистов в шале', mapIds: ['lighthouse'], steps: [{ en: 'Locate the victim\'s belongings', ru: 'Найти вещи жертвы', optional: true }], points: [{ mapId: 'lighthouse', x: -79.28, z: -76.52, outline: [[-71.2, -97.89], [-91.54, -98.34], [-91.39, -43.95], [-71.15, -44.46], [-71.11, -97.98]] }] },
      { en: 'Locate and obtain the key mentioned in the victim\'s note', ru: 'Найти и забрать ключ, упомянутый в записке жертвы', mapIds: ['lighthouse'], points: [{ mapId: 'lighthouse', x: -93.56, z: -10.54 }] },
      { en: 'Locate the place marked with the Eye of the World on Woods', ru: 'Найти в Лесу место, отмеченное Оком мира', mapIds: ['woods'], points: [{ mapId: 'woods', x: -129.78, z: -688.43 }] },
      { en: 'Investigate the cultists\' house marked with the Eye of the World', ru: 'Осмотреть дом культистов, отмеченный Оком мира', mapIds: [] },
      { en: 'Locate the place marked with the Eye of the World on Shoreline', ru: 'Найти на Береге место, отмеченное Оком мира', mapIds: ['shoreline'], points: [{ mapId: 'shoreline', x: -706.93, z: 98.59 }] },
      { en: 'Investigate the area around the Sordi communications tower', ru: 'Осмотреть территорию вокруг вышки связи «Сорди»', mapIds: ['shoreline'], points: [{ mapId: 'shoreline', x: -709.42, z: 103.66 }] },
      { en: 'Repair the Sordi tower', ru: 'Починить вышку «Сорди»', mapIds: ['shoreline'], needs: 'Toolset', points: [{ mapId: 'shoreline', x: -708.64, z: 99.22 }] },
      { en: 'Restore Arshavin\'s keycard', ru: 'Восстановить ключ-карту Аршавина', mapIds: ['lighthouse'], steps: [{ en: 'Locate and obtain K. Arshavin\'s pass', ru: 'Найти и забрать пропуск К. Аршавина' }], points: [{ mapId: 'lighthouse', x: -93.53, z: -10.16 }] },
      { en: 'Gain access to NGO Cobalt\'s secret facility', ru: 'Попасть на секретный объект НКО «Кобальт»', mapIds: ['interchange'], points: [{ mapId: 'interchange', x: -177.28, z: -353.85, outline: [[-140.08, -363.61], [-233.09, -363.3], [-233.4, -339.37], [-140.39, -338.44], [-139.46, -364.55]] }] },
      { en: 'Restore power at the station', ru: 'Восстановить питание на станции', mapIds: ['interchange'] },
      { en: 'Turn on the cooling system in the server room', ru: 'Включить систему охлаждения в серверной', mapIds: ['interchange'] },
      { en: 'Install a flash drive to download the data', ru: 'Установить флешку для скачивания данных', mapIds: ['interchange'], needs: 'Secure Flash drive', steps: [{ en: 'Bring a flash drive to install in the facility', ru: 'Принести флешку для установки на объекте' }], points: [{ mapId: 'interchange', x: -179.2, z: -356.44, outline: [[-141.09, -365.57], [-235.89, -366.05], [-236.09, -343.19], [-141.89, -341.77], [-141.02, -365.6]] }] },
      { en: 'Investigate ARRS Station 14-4 KORD thoroughly', ru: 'Тщательно осмотреть станцию АРРС 14-4 «КОРД»', mapIds: ['interchange'] },
      { en: 'Survive and extract from Interchange', ru: 'Выжить и выйти с локации Развязка', mapIds: ['interchange'] },
      { en: 'Find a way to disconnect the station from external agents', ru: 'Найти способ отключить станцию от внешних агентов', mapIds: ['interchange'], points: [{ mapId: 'interchange', x: -175.03, z: -347.48, outline: [[-137.62, -337.14], [-137.49, -362.92], [-231.27, -361.65], [-231.27, -338.28], [-137.49, -337.39]] }] },
      { en: 'Restore the ARRS station to backup settings', ru: 'Вернуть станцию АРРС к резервным настройкам', mapIds: ['interchange'], steps: [{ en: 'Check that the station power is turned on', ru: 'Проверить, что питание станции включено', optional: true }] },
      { en: 'Collect the flash drive from the ARRS station', ru: 'Забрать флешку со станции АРРС', mapIds: ['interchange'] },
      { en: 'Collect the flash drive from the ARRS station', ru: 'Забрать флешку со станции АРРС', mapIds: ['interchange'] },
      { en: 'Survive and extract from Interchange', ru: 'Выжить и выйти с локации Развязка', mapIds: ['interchange'] },
      { en: 'Hand over the flash drive with data to Mechanic', ru: 'Передать Механику флешку с данными', mapIds: [] },
      { en: 'Learn more about Station 14-4 KORD from Mechanic', ru: 'Узнать у Механика больше о станции 14-4 «КОРД»', mapIds: [] },
      { en: 'Read the ARRS station specifications', ru: 'Прочитать технические характеристики станции АРРС', mapIds: [] },
    ],
  },
  {
    id: 'accidental-witness', order: 7, en: 'Accidental Witness', ru: 'Случайный свидетель', aliases: ['Случайный свидетель', 'Accidental Witness'], requires: [],
    stages: [
      { en: 'Figure out where Kozlov lived', ru: 'Выяснить, где жил Козлов', mapIds: ['customs'], points: [{ mapId: 'customs', x: 231.93, z: 143.75, outline: [[236.1, 126.27], [220, 128.67], [225.78, 169.98], [241.65, 167.35], [236.1, 126.49]] }] },
      { en: 'Read the note on Kozlov\'s door', ru: 'Прочитать записку на двери Козлова', mapIds: ['customs'] },
      { en: 'Find out what Kozlov was involved in', ru: 'Выяснить, во что ввязался Козлов', mapIds: ['customs'], needs: 'Dorm room 110 key', steps: [{ en: 'Access Kozlov\'s room', ru: 'Попасть в комнату Козлова', optional: true }, { en: 'Figure out where to get Kozlov\'s key', ru: 'Выяснить, где взять ключ Козлова', optional: true }, { en: 'Investigate Kozlov\'s room', ru: 'Осмотреть комнату Козлова', optional: true }] },
      { en: 'Ask the traders about Anastasia', ru: 'Расспросить торговцев об Анастасии', mapIds: [] },
      { en: 'Access Skier\'s accomplice\'s apartment', ru: 'Попасть в квартиру сообщника Лыжника', mapIds: ['streets-of-tarkov'], needs: 'Zmeisky 3 apartment key', steps: [{ en: 'Find the key to the apartment', ru: 'Найти ключ от квартиры', optional: true }], points: [{ mapId: 'streets-of-tarkov', x: 103.13, z: 137.06, outline: [[100.3, 143.63], [95.09, 132.25], [107.46, 126.56], [112.02, 139.08], [100.79, 143.79]] }] },
      { en: 'Learn more about Skier\'s accomplice', ru: 'Узнать больше о сообщнике Лыжника', mapIds: [], steps: [{ en: 'Investigate the apartment', ru: 'Осмотреть квартиру', optional: true }] },
      { en: 'Read the documents in Skier\'s accomplice\'s apartment', ru: 'Прочитать документы в квартире сообщника Лыжника', mapIds: [] },
      { en: 'Survive and extract from Streets of Tarkov', ru: 'Выжить и выйти с локации Улицы Таркова', mapIds: ['streets-of-tarkov'] },
      { en: 'Report to Skier', ru: 'Доложить Лыжнику', mapIds: [] },
      { en: 'Talk to Ragman', ru: 'Поговорить с Барахольщиком', mapIds: [] },
      { en: 'Locate Anastasia\'s apartment', ru: 'Найти квартиру Анастасии', mapIds: ['streets-of-tarkov'], points: [{ mapId: 'streets-of-tarkov', x: 230.09, z: 229.07, outline: [[243.57, 222.49], [208.83, 222.77], [209.53, 239.28], [244.41, 238.86], [244.13, 221.93]] }] },
      { en: 'Learn more about Anastasia', ru: 'Узнать больше об Анастасии', mapIds: [] },
      { en: 'Investigate the entrance to Anastasia\'s building', ru: 'Осмотреть подъезд дома Анастасии', mapIds: [] },
      { en: 'Locate courier Pasha', ru: 'Найти курьера Пашу', mapIds: ['customs'], points: [{ mapId: 'customs', x: 262.58, z: 137.9, outline: [[267.99, 123.26], [245.47, 129.1], [252.91, 160.38], [277.7, 153.29], [268.82, 123.47]] }] },
      { en: 'Search the ambush spot', ru: 'Обыскать место засады', mapIds: [] },
      { en: 'Talk to Skier', ru: 'Поговорить с Лыжником', mapIds: [] },
      { en: 'Locate Reshala\'s stash', ru: 'Найти тайник Решалы', mapIds: ['customs'], steps: [{ en: 'Locate and neutralize Reshala', ru: 'Найти и ликвидировать Решалу', optional: true }, { en: 'Obtain the key to Reshala\'s stash', ru: 'Добыть ключ от тайника Решалы', optional: true }], points: [{ mapId: 'customs', x: 86.94, z: -117.73, outline: [[110.16, -130.85], [64.79, -141.27], [62.39, -110.5], [66.23, -102.5], [88.32, -100.56], [107.52, -107.35], [109.2, -131.09]] }] },
      { en: 'Investigate Reshala\'s bunkhouse', ru: 'Осмотреть бытовку Решалы', mapIds: ['customs'], needs: 'Reshala\'s bunkhouse key', steps: [{ en: 'Obtain Reshala\'s work notes', ru: 'Забрать рабочие записи Решалы', optional: true }, { en: 'Obtain courier Pasha\'s belongings', ru: 'Забрать вещи курьера Паши', optional: true }] },
      { en: 'Locate Kozlov\'s hideout', ru: 'Найти убежище Козлова', mapIds: ['shoreline'], points: [{ mapId: 'shoreline', x: 298.6, z: 119.96 }] },
      { en: 'Locate and obtain Kozlov\'s evidence', ru: 'Найти и забрать улики Козлова', mapIds: ['shoreline'], points: [{ mapId: 'shoreline', x: 291.83, z: 116.65 }, { mapId: 'shoreline', x: 298.93, z: 117.3 }] },
    ],
  },
  {
    id: 'the-labyrinth', order: 8, en: 'The Labyrinth', ru: 'Лабиринт', aliases: ['Лабиринт', 'Лабиринт (глава истории)', 'The Labyrinth'], requires: [],
    stages: [
      { en: 'Ask the traders about the underground facility', ru: 'Расспросить торговцев о подземном комплексе', mapIds: [], steps: [{ en: 'Ask Therapist how to access the underground facility', ru: 'Спросить Терапевта, как попасть в подземный комплекс', optional: true }] },
      { en: 'Wait for Jaeger to gather the keycards', ru: 'Дождаться, пока Егерь соберёт ключ-карты', mapIds: [] },
      { en: 'Figure out what happened to the BEAR squad', ru: 'Выяснить, что случилось с отрядом BEAR', mapIds: ['shoreline', 'the-labyrinth'], needs: 'Knossos LLC facility key', steps: [{ en: 'Locate the entrance to the underground facility beneath the Health Resort', ru: 'Найти вход в подземный комплекс под Санаторием', optional: true }, { en: 'Access the facility', ru: 'Попасть в комплекс', optional: true }, { en: 'Locate the traces of the BEAR squad in The Labyrinth', ru: 'Найти следы отряда BEAR в Лабиринте', optional: true }, { en: 'Investigate the BEAR squad regroup spot at Item 1156', ru: 'Осмотреть место сбора отряда BEAR у Изделия 1156', optional: true }, { en: 'Locate the squad leader', ru: 'Найти командира отряда', optional: true }, { en: 'Gather more information about the squad', ru: 'Собрать больше информации об отряде', optional: true }, { en: 'Investigate the lab staff bodies', ru: 'Осмотреть тела сотрудников лаборатории', optional: true }, { en: 'Access the locked office', ru: 'Попасть в запертый кабинет', optional: true }], points: [{ mapId: 'shoreline', x: -199.98, z: -86.71, note: 'Найти вход в подземный комплекс под Санаторием' }, { mapId: 'the-labyrinth', x: -15.52, z: -21.46, note: 'Найти следы отряда BEAR в Лабиринте' }, { mapId: 'the-labyrinth', x: -8.78, z: 27.22, note: 'Осмотреть место сбора отряда BEAR у Изделия 1156', outline: [[-12.3, 20.88], [-12.3, 37.16], [-3.5, 37.22], [-3.38, 26.41], [-8.97, 20.82], [-12.24, 20.82]] }, { mapId: 'the-labyrinth', x: 20.23, z: 6.04, note: 'Найти командира отряда', outline: [[17.82, 3.87], [17.82, 9.28], [23.8, 9.28], [23.8, 3.91], [17.91, 3.87]] }, { mapId: 'the-labyrinth', x: -7.04, z: 30.91, note: 'Осмотреть тела сотрудников лаборатории' }, { mapId: 'the-labyrinth', x: -13.38, z: 51.56, note: 'Осмотреть тела сотрудников лаборатории' }, { mapId: 'the-labyrinth', x: 12.12, z: 32.89, note: 'Осмотреть тела сотрудников лаборатории' }, { mapId: 'the-labyrinth', x: 9.19, z: 3.96, note: 'Осмотреть тела сотрудников лаборатории', outline: [[6.35, 1.57], [6.35, 7.58], [13.46, 7.64], [13.53, 1.5], [6.28, 1.5]] }, { mapId: 'the-labyrinth', x: -5.69, z: 9.6, note: 'Осмотреть тела сотрудников лаборатории' }, { mapId: 'the-labyrinth', x: 8.91, z: 7.79, note: 'Попасть в запертый кабинет' }] },
      { en: 'Listen to the audio tape from the office', ru: 'Прослушать аудиокассету из кабинета', mapIds: [] },
      { en: 'Hand over the audio tape to Jaeger', ru: 'Передать аудиокассету Егерю', mapIds: [] },
      { en: 'Read the Labyrinth facility research report', ru: 'Прочитать отчёт об исследованиях комплекса «Лабиринт»', mapIds: ['shoreline'], steps: [{ en: 'Locate and obtain the Labyrinth facility research report', ru: 'Найти и забрать отчёт об исследованиях комплекса «Лабиринт»', optional: true }], points: [{ mapId: 'shoreline', x: -275.94, z: 474.2 }] },
    ],
  },
  {
    id: 'the-ticket', order: 9, en: 'The Ticket', ru: 'Билет', aliases: ['Билет', 'The Ticket'], requires: ['falling-skies'],
    stages: [
      { en: 'Obtain Intelligence Center level 1', ru: 'Построить Разведцентр 1-го уровня', mapIds: [] },
      { en: 'Talk to Mr. Kerman', ru: 'Поговорить с мистером Керманом', mapIds: [] },
      { en: 'Wait for Mr. Kerman to reach out', ru: 'Дождаться, когда мистер Керман выйдет на связь', mapIds: [] },
      { en: 'Talk to Prapor', ru: 'Поговорить с Прапором', mapIds: [] },
      { en: 'Talk to Mr. Kerman', ru: 'Поговорить с мистером Керманом', mapIds: [] },
      { en: 'Locate Prapor\'s camp on Lighthouse', ru: 'Найти лагерь Прапора на Маяке', mapIds: ['lighthouse'], optional: true, branch: 'If the Armored case was given to Prapor in Falling Skies', points: [{ mapId: 'lighthouse', x: -55.4, z: 467 }] },
      { en: 'Find clues about their intentions at the camp', ru: 'Найти в лагере улики об их намерениях', mapIds: [], optional: true, branch: 'If the Armored case was given to Prapor in Falling Skies' },
      { en: 'Report to Mr. Kerman', ru: 'Доложить мистеру Керману', mapIds: [], branch: 'If the Armored case was given to Prapor in Falling Skies' },
      { en: 'Talk to Lightkeeper', ru: 'Поговорить со Смотрителем', mapIds: [], optional: true, branch: 'If the Armored case was given to Prapor in Falling Skies' },
      { en: 'Gain access to Lightkeeper', ru: 'Получить доступ к Смотрителю', mapIds: ['lighthouse'], optional: true, branch: 'If the Armored case was given to Prapor in Falling Skies', points: [{ mapId: 'lighthouse', x: 444.33, z: 463.68 }] },
      { en: 'Maintain good standing with Lightkeeper', ru: 'Сохранять хорошую репутацию у Смотрителя', mapIds: [], optional: true, branch: 'If the Armored case was given to Prapor in Falling Skies' },
      { en: 'Obtain 3 TerraGroup "Blue Folders" materials', ru: 'Добыть 3 материала TerraGroup «Синие папки»', mapIds: [], optional: true, branch: 'If the Armored case was given to Prapor in Falling Skies' },
      { en: 'Deliver items to Lightkeeper', ru: 'Доставить предметы Смотрителю', mapIds: ['lighthouse'], branch: 'If the Armored case was given to Prapor in Falling Skies', points: [{ mapId: 'lighthouse', x: 445.45, z: 463.96 }] },
      { en: 'Launch yellow signal flare at ULTRA entrance on Interchange', ru: 'Запустить жёлтую сигнальную ракету у входа в ТЦ «Ультра» на Развязке', mapIds: ['interchange'], optional: true, branch: 'If the Armored case was given to Prapor in Falling Skies', points: [{ mapId: 'interchange', x: 162.03, z: -6.8, outline: [[190.85, 187.6], [120.86, 190.69], [120.86, -297.37], [188.79, -297.37], [188.79, 182.44]] }] },
      { en: 'Eliminate 15 targets in a single Interchange raid', ru: 'Ликвидировать 15 целей за один рейд на Развязке', mapIds: ['interchange'], optional: true, branch: 'If the Armored case was given to Prapor in Falling Skies' },
      { en: 'Deliver materials to Lightkeeper', ru: 'Доставить материалы Смотрителю', mapIds: [], optional: true, branch: 'If the Armored case was given to Prapor in Falling Skies' },
      { en: 'Unlock the armored case', ru: 'Открыть бронированный кейс', mapIds: [], branch: 'Once you have the case' },
      { en: 'Obtain the "Ticket"', ru: 'Получить «Билет»', mapIds: [], branch: 'Once you have the case', synthetic: true },
      { en: 'Ask Mechanic for help with the armored case', ru: 'Попросить Механика помочь с бронированным кейсом', mapIds: [], branch: 'Once you have the case' },
      { en: 'Obtain the experimental signal jammer', ru: 'Добыть экспериментальный глушитель сигнала', mapIds: ['the-lab'], branch: 'Once you have the case', steps: [{ en: 'Gain access to The Lab', ru: 'Получить доступ в Лабораторию', optional: true }, { en: 'Obtain the TerraGroup Labs access keycard', ru: 'Добыть ключ-карту доступа в Лабораторию TerraGroup', optional: true }], points: [{ mapId: 'the-lab', x: -93.4, z: -432.71 }] },
      { en: 'Use the signal jammer to unlock the armored case', ru: 'Открыть бронированный кейс с помощью глушителя сигнала', mapIds: [], branch: 'Once you have the case' },
      { en: 'Retrieve the Ticket document from the case', ru: 'Достать из кейса документ «Билет»', mapIds: [], branch: 'Once you have the case' },
      { en: 'Contact Mr. Kerman about the Ticket', ru: 'Связаться с мистером Керманом насчёт «Билета»', mapIds: [], branch: 'Once you have the case' },
      { en: 'Accept Mr. Kerman\'s cooperation offer', ru: 'Принять предложение мистера Кермана о сотрудничестве', mapIds: [], branch: 'If you accept Mr. Kerman\'s offer' },
      { en: 'Locate the RFID card encryption device', ru: 'Найти устройство шифрования RFID-карт', mapIds: [], branch: 'If you accept Mr. Kerman\'s offer', steps: [{ en: 'Obtain Solar Power level 1', ru: 'Построить Солнечную электростанцию 1-го уровня', optional: true }, { en: 'Obtain a Blank RFID keycard', ru: 'Добыть чистую RFID-карту', optional: true }] },
      { en: 'Obtain the Laboratory master pass', ru: 'Добыть мастер-пропуск Лаборатории', mapIds: [], branch: 'If you accept Mr. Kerman\'s offer' },
      { en: 'Use the RFID device to activate Kruglov\'s keycard', ru: 'Активировать ключ-карту Круглова RFID-устройством', mapIds: ['the-lab'], branch: 'If you accept Mr. Kerman\'s offer', steps: [{ en: 'Gain access to The Lab', ru: 'Получить доступ в Лабораторию', optional: true }] },
      { en: 'Obtain an RFID card encryption device', ru: 'Добыть устройство шифрования RFID-карт', mapIds: [], branch: 'If you accept Mr. Kerman\'s offer', synthetic: true },
      { en: 'Talk to Mr. Kerman about what you found', ru: 'Рассказать мистеру Керману о находках', mapIds: [], branch: 'If you accept Mr. Kerman\'s offer', optional: true },
      { en: 'Talk to Mechanic about the RFID device', ru: 'Поговорить с Механиком об RFID-устройстве', mapIds: [], branch: 'If you accept Mr. Kerman\'s offer' },
      { en: 'Wait for Mechanic', ru: 'Дождаться Механика', mapIds: [], branch: 'If you accept Mr. Kerman\'s offer' },
      { en: 'Hand over 40 Physical Bitcoins to Mechanic', ru: 'Передать Механику 40 физических биткоинов', mapIds: [], branch: 'If you accept Mr. Kerman\'s offer', steps: [{ en: 'Obtain Bitcoin Farm level 1', ru: 'Построить Биткоин-ферму 1-го уровня', optional: true }, { en: 'Obtain 40 Physical Bitcoins to pay for Elektronik\'s services', ru: 'Добыть 40 физических биткоинов для оплаты услуг Электроника', optional: true }] },
      { en: 'Collect the RFID encryption device from Mechanic', ru: 'Забрать у Механика устройство шифрования RFID', mapIds: ['streets-of-tarkov'], branch: 'If you accept Mr. Kerman\'s offer', steps: [{ en: 'Gain access to Streets of Tarkov', ru: 'Получить доступ на Улицы Таркова', optional: true }, { en: 'Access Kruglov\'s apartment on Streets of Tarkov', ru: 'Попасть в квартиру Круглова на Улицах Таркова', optional: true }] },
      { en: 'Arrive at the port Terminal entrance', ru: 'Прибыть ко входу в портовый Терминал', mapIds: ['terminal'], branch: 'If you accept Mr. Kerman\'s offer' },
      { en: 'Swipe the keycard at the intercom reader', ru: 'Приложить ключ-карту к считывателю интеркома', mapIds: [], branch: 'If you accept Mr. Kerman\'s offer', synthetic: true },
      { en: 'Refuse Mr. Kerman\'s cooperation offer', ru: 'Отказаться от предложения мистера Кермана о сотрудничестве', mapIds: [], branch: 'If you refuse Mr. Kerman\'s offer' },
      { en: 'Arrive at the entrance pathway to the port Terminal', ru: 'Прибыть к подходу ко входу в портовый Терминал', mapIds: ['terminal'], branch: 'If you refuse Mr. Kerman\'s offer', synthetic: true },
      { en: 'Swipe the keycard at the intercom reader', ru: 'Приложить ключ-карту к считывателю интеркома', mapIds: [], branch: 'If you refuse Mr. Kerman\'s offer', synthetic: true },
      { en: 'Talk to Prapor', ru: 'Поговорить с Прапором', mapIds: [], branch: 'If you refuse Mr. Kerman\'s offer', synthetic: true },
      { en: 'Pay Prapor to arrange Terminal access', ru: 'Заплатить Прапору за доступ на Терминал', mapIds: ['terminal'], branch: 'If you gave the Armored case to Prapor in Falling Skies' },
      { en: 'Hand over the TerraGroup evidence to Mr. Kerman', ru: 'Передать мистеру Керману улики против TerraGroup', mapIds: [], branch: 'If you gave the Armored case to Prapor in Falling Skies', steps: [{ en: 'Collect the required amount in RUB: 300,000,000', ru: 'Собрать нужную сумму в рублях: 300 000 000', optional: true }] },
      { en: 'Hand over the cash to Prapor', ru: 'Передать деньги Прапору', mapIds: [], branch: 'If you kept the Armored case from Prapor in Falling Skies', synthetic: true, steps: [{ en: 'Collect the required amount in RUB: 500,000,000', ru: 'Собрать нужную сумму в рублях: 500 000 000', optional: true }] },
      { en: 'Complete all Prapor\'s tasks in time', ru: 'Вовремя выполнить все задания Прапора', mapIds: ['streets-of-tarkov'], branch: 'If you kept the Armored case from Prapor in Falling Skies', synthetic: true, steps: [{ en: 'Convert the evidence folders to digital format and save them to an SSD', ru: 'Оцифровать папки с уликами и сохранить их на SSD', optional: true }, { en: 'Obtain the item: Folder with TerraGroup Labs evidence (Reports)', ru: 'Добыть предмет: папка с уликами Лаборатории TerraGroup (отчёты)', optional: true }, { en: 'Obtain the item: Folder with TerraGroup evidence (Staff)', ru: 'Добыть предмет: папка с уликами TerraGroup (персонал)', optional: true }, { en: 'Obtain the item: Folder with TerraGroup Labs evidence (Developments)', ru: 'Добыть предмет: папка с уликами Лаборатории TerraGroup (разработки)', optional: true }, { en: 'Obtain the item: Folder with TerraGroup evidence (Finances)', ru: 'Добыть предмет: папка с уликами TerraGroup (финансы)', optional: true }, { en: 'Eliminate any 50 targets on Streets of Tarkov', ru: 'Ликвидировать 50 любых целей на Улицах Таркова', optional: true }, { en: 'Eliminate 4 PMC operatives in one raid', ru: 'Ликвидировать 4 бойцов ЧВК за один рейд', optional: true }] },
      { en: 'Report to Prapor', ru: 'Доложить Прапору', mapIds: [], branch: 'If you kept the Armored case from Prapor in Falling Skies', synthetic: true },
      { en: 'Hand over Secure container Kappa to Prapor', ru: 'Передать Прапору защищённый контейнер «Каппа»', mapIds: [], branch: 'Only if you fail to complete Prapor\'s tasks in time', synthetic: true },
      { en: 'Talk to Mr. Kerman', ru: 'Поговорить с мистером Керманом', mapIds: [], branch: 'If you accept Mr. Kerman\'s offer and agree to find evidence on TerraGroup', synthetic: true },
      { en: 'Agree to find dirt on TerraGroup for Mr. Kerman', ru: 'Согласиться искать для мистера Кермана компромат на TerraGroup', mapIds: [], branch: 'If you accept Mr. Kerman\'s offer and agree to find evidence on TerraGroup', synthetic: true },
      { en: 'Obtain Intelligence Center level 3', ru: 'Построить Разведцентр 3-го уровня', mapIds: [], branch: 'If you accept Mr. Kerman\'s offer and agree to find evidence on TerraGroup', synthetic: true },
      { en: 'Don\'t waste the second chance from Mr. Kerman', ru: 'Не упустить второй шанс от мистера Кермана', mapIds: [], branch: 'If player failed to obtain the major evidence from They Are Already Here', synthetic: true },
      { en: 'Obtain Batya\'s evidence documents', ru: 'Добыть документы-улики из главы «Батя»', mapIds: [], optional: true, branch: 'If player received the major evidence from They Are Already Here' },
      { en: 'Obtain The Unheard evidence documents', ru: 'Добыть документы-улики из главы «Неизвестные»', mapIds: [], optional: true, branch: 'If player received the major evidence from They Are Already Here' },
      { en: 'Collect all required TerraGroup compromise evidence', ru: 'Собрать весь нужный компромат на TerraGroup', mapIds: [], optional: true, branch: 'If player received the major evidence from They Are Already Here' },
      { en: 'Deliver the 8 major TerraGroup evidence to Mr. Kerman', ru: 'Доставить мистеру Керману 8 главных улик против TerraGroup', mapIds: [], branch: 'If player received the major evidence from They Are Already Here', synthetic: true, steps: [{ en: 'Deliver the 36 minor TerraGroup evidence to Mr. Kerman', ru: 'Доставить мистеру Керману 36 второстепенных улик против TerraGroup', optional: true }] },
      { en: 'Negotiate with Mr. Kerman', ru: 'Провести переговоры с мистером Керманом', mapIds: [], branch: 'If player received the major evidence from They Are Already Here', synthetic: true },
      { en: 'Confirm with Mr. Kerman that all the evidence has been delivered', ru: 'Подтвердить мистеру Керману, что все улики доставлены', mapIds: [], branch: 'If player received the major evidence from They Are Already Here', synthetic: true },
      { en: 'Wait for Mr. Kerman\'s trusted contact to get in touch', ru: 'Дождаться, когда доверенное лицо мистера Кермана выйдет на связь', mapIds: [], branch: 'If player received the major evidence from They Are Already Here', synthetic: true },
      { en: 'Talk to Fence', ru: 'Поговорить со Скупщиком', mapIds: [], branch: 'If player received the major evidence from They Are Already Here', synthetic: true },
      { en: 'Reach 4.0 reputation with Fence', ru: 'Достичь репутации 4.0 у Скупщика', mapIds: [], branch: 'If player received the major evidence from They Are Already Here', synthetic: true },
      { en: 'Complete Fence\'s assignments', ru: 'Выполнить поручения Скупщика', mapIds: [], branch: 'If player received the major evidence from They Are Already Here', synthetic: true },
      { en: 'Keep the standing with Fence above 4.0', ru: 'Удерживать репутацию у Скупщика выше 4.0', mapIds: [], branch: 'If player received the major evidence from They Are Already Here', synthetic: true },
      { en: 'Extract through the Friendship Bridge (Co-Op) on Woods', ru: 'Выйти через «Мост дружбы» (совместный выход) в Лесу', mapIds: ['woods'], branch: 'If player received the major evidence from They Are Already Here', synthetic: true },
      { en: 'Eliminate 5 PMC operatives on Interchange in one raid', ru: 'Ликвидировать 5 бойцов ЧВК на Развязке за один рейд', mapIds: ['interchange'], branch: 'If player received the major evidence from They Are Already Here', synthetic: true },
      { en: 'Extract through the Scav Lands (Co-Op) on Reserve', ru: 'Выйти через «Земли Диких» (совместный выход) на Резерве', mapIds: ['reserve'], branch: 'If player received the major evidence from They Are Already Here', synthetic: true },
      { en: 'Eliminate 5 PMC operatives on Shoreline in one raid', ru: 'Ликвидировать 5 бойцов ЧВК на Береге за один рейд', mapIds: ['shoreline'], branch: 'If player received the major evidence from They Are Already Here', synthetic: true },
      { en: 'Reach 0.4 standing with BTR Driver', ru: 'Достичь репутации 0.4 у Водителя БТР', mapIds: [], branch: 'If player received the major evidence from They Are Already Here', synthetic: true },
      { en: 'Tell Fence that the assignment is complete', ru: 'Сообщить Скупщику, что поручение выполнено', mapIds: [], branch: 'If player received the major evidence from They Are Already Here', synthetic: true },
      { en: 'Obtain Solar Power level 1', ru: 'Построить Солнечную электростанцию 1-го уровня', mapIds: [], branch: 'If player received the major evidence from They Are Already Here', synthetic: true },
      { en: 'Betray Mr. Kerman and keep the evidence', ru: 'Предать мистера Кермана и оставить улики себе', mapIds: [], branch: 'If you accept Mr. Kerman\'s offer and agree to find evidence on TerraGroup, but refuse to hand in more than 2 major evidence' },
      { en: 'Ask the traders how to leave Tarkov', ru: 'Спросить у торговцев, как выбраться из Таркова', mapIds: [], branch: 'If you accept Mr. Kerman\'s offer and agree to find evidence on TerraGroup, but refuse to hand in more than 2 major evidence', synthetic: true },
      { en: 'Seek Lightkeeper for Terminal access', ru: 'Обратиться к Смотрителю за доступом на Терминал', mapIds: ['terminal'], branch: 'If you accept Mr. Kerman\'s offer and agree to find evidence on TerraGroup, but refuse to hand in more than 2 major evidence' },
      { en: 'Complete topographic reconnaissance for Lightkeeper', ru: 'Провести для Смотрителя топографическую разведку', mapIds: [], branch: 'If you accept Mr. Kerman\'s offer and agree to find evidence on TerraGroup, but refuse to hand in more than 2 major evidence' },
      { en: 'Hand over the military flash drive with compiled data to Lightkeeper', ru: 'Передать Смотрителю военную флешку со собранными данными', mapIds: ['lighthouse', 'woods', 'customs', 'ground-zero', 'factory'], branch: 'If you accept Mr. Kerman\'s offer and agree to find evidence on TerraGroup, but refuse to hand in more than 2 major evidence', synthetic: true, steps: [{ en: 'Record the compiled data to a military flash drive', ru: 'Записать собранные данные на военную флешку', optional: true }, { en: 'Obtain the topographic intel documents on Lighthouse', ru: 'Добыть документы топографической разведки на Маяке', optional: true }, { en: 'Obtain the topographic intel documents on Woods', ru: 'Добыть документы топографической разведки в Лесу', optional: true }, { en: 'Obtain the topographic intel documents on Customs', ru: 'Добыть документы топографической разведки на Таможне', optional: true }, { en: 'Obtain the topographic intel documents on Ground Zero', ru: 'Добыть документы топографической разведки на Эпицентре', optional: true }, { en: 'Obtain the topographic intel documents on Factory', ru: 'Добыть документы топографической разведки на Заводе', optional: true }] },
      { en: 'Eliminate 30 PMCs on Woods', ru: 'Ликвидировать 30 бойцов ЧВК в Лесу', mapIds: ['woods'], branch: 'If you accept Mr. Kerman\'s offer and agree to find evidence on TerraGroup, but refuse to hand in more than 2 major evidence', synthetic: true },
      { en: 'Hand over 100 PMC dogtags to Lightkeeper', ru: 'Передать Смотрителю 100 жетонов ЧВК', mapIds: [], branch: 'If you accept Mr. Kerman\'s offer and agree to find evidence on TerraGroup, but refuse to hand in more than 2 major evidence', synthetic: true, steps: [{ en: 'Obtain 100 PMC dogtags', ru: 'Добыть 100 жетонов ЧВК', optional: true }] },
      { en: 'Obtain cultist amulets for Lightkeeper', ru: 'Добыть для Смотрителя амулеты культистов', mapIds: [], branch: 'If you accept Mr. Kerman\'s offer and agree to find evidence on TerraGroup, but refuse to hand in more than 2 major evidence' },
      { en: 'Stash the first amulet in the marked room on Lighthouse', ru: 'Спрятать первый амулет в меченой комнате на Маяке', mapIds: ['lighthouse', 'customs'], branch: 'If you accept Mr. Kerman\'s offer and agree to find evidence on TerraGroup, but refuse to hand in more than 2 major evidence', synthetic: true, steps: [{ en: 'Obtain the amulet from the marked room on Customs', ru: 'Забрать амулет из меченой комнаты на Таможне', optional: true }] },
      { en: 'Stash the second amulet in the marked room on Lighthouse', ru: 'Спрятать второй амулет в меченой комнате на Маяке', mapIds: ['lighthouse', 'streets-of-tarkov'], branch: 'If you accept Mr. Kerman\'s offer and agree to find evidence on TerraGroup, but refuse to hand in more than 2 major evidence', synthetic: true, steps: [{ en: 'Obtain the amulet from the first marked room on Streets of Tarkov', ru: 'Забрать амулет из первой меченой комнаты на Улицах Таркова', optional: true }] },
      { en: 'Stash the third amulet in the marked room on Lighthouse', ru: 'Спрятать третий амулет в меченой комнате на Маяке', mapIds: ['lighthouse', 'streets-of-tarkov'], branch: 'If you accept Mr. Kerman\'s offer and agree to find evidence on TerraGroup, but refuse to hand in more than 2 major evidence', synthetic: true, steps: [{ en: 'Obtain the amulet from the second marked room on Streets of Tarkov', ru: 'Забрать амулет из второй меченой комнаты на Улицах Таркова', optional: true }] },
      { en: 'Stash the fourth amulet in the marked room on Lighthouse', ru: 'Спрятать четвёртый амулет в меченой комнате на Маяке', mapIds: ['lighthouse', 'reserve'], branch: 'If you accept Mr. Kerman\'s offer and agree to find evidence on TerraGroup, but refuse to hand in more than 2 major evidence', synthetic: true, steps: [{ en: 'Obtain the amulet from the first marked room on Reserve', ru: 'Забрать амулет из первой меченой комнаты на Резерве', optional: true }] },
      { en: 'Stash the fifth amulet in the marked room on Lighthouse', ru: 'Спрятать пятый амулет в меченой комнате на Маяке', mapIds: ['lighthouse', 'reserve'], branch: 'If you accept Mr. Kerman\'s offer and agree to find evidence on TerraGroup, but refuse to hand in more than 2 major evidence', synthetic: true, steps: [{ en: 'Obtain the amulet from the second marked room on Reserve', ru: 'Забрать амулет из второй меченой комнаты на Резерве', optional: true }] },
      { en: 'Stash the sixth amulet in the marked room on Lighthouse', ru: 'Спрятать шестой амулет в меченой комнате на Маяке', mapIds: ['lighthouse', 'reserve'], branch: 'If you accept Mr. Kerman\'s offer and agree to find evidence on TerraGroup, but refuse to hand in more than 2 major evidence', synthetic: true, steps: [{ en: 'Obtain the amulet from the third marked room on Reserve', ru: 'Забрать амулет из третьей меченой комнаты на Резерве', optional: true }] },
      { en: 'Report to Lightkeeper', ru: 'Доложить Смотрителю', mapIds: [], branch: 'If you accept Mr. Kerman\'s offer and agree to find evidence on TerraGroup, but refuse to hand in more than 2 major evidence', synthetic: true },
      { en: 'Receive the Lightkeeper keycard', ru: 'Получить ключ-карту Смотрителя', mapIds: [], branch: 'If you accept Mr. Kerman\'s offer and agree to find evidence on TerraGroup, but refuse to hand in more than 2 major evidence' },
      { en: 'Talk to Mr. Kerman', ru: 'Поговорить с мистером Керманом', mapIds: [], branch: 'If you accept Mr. Kerman\'s offer and refuse to find evidence on TerraGroup', synthetic: true },
      { en: 'Ask the traders how to leave Tarkov', ru: 'Спросить у торговцев, как выбраться из Таркова', mapIds: [], branch: 'If you accept Mr. Kerman\'s offer and refuse to find evidence on TerraGroup', synthetic: true },
      { en: 'Complete Prapor\'s tasks', ru: 'Выполнить задания Прапора', mapIds: [], branch: 'If you kept the Armored case from Prapor in Falling Skies', synthetic: true, steps: [{ en: 'Hand over any military or advanced electronics to Prapor', ru: 'Передать Прапору любую военную или продвинутую электронику', optional: true }, { en: 'Obtain any 50 military or advanced electronics', ru: 'Добыть 50 любых предметов военной или продвинутой электроники', optional: true }, { en: 'Hand over Secure container Theta, Epsilon or Kappa to Prapor', ru: 'Передать Прапору защищённый контейнер «Тета», «Эпсилон» или «Каппа»', optional: true }, { en: 'Obtain Secure container Kappa', ru: 'Добыть защищённый контейнер «Каппа»', optional: true }, { en: 'Obtain Secure container Epsilon', ru: 'Добыть защищённый контейнер «Эпсилон»', optional: true }, { en: 'Obtain Secure container Theta', ru: 'Добыть защищённый контейнер «Тета»', optional: true }, { en: 'Hand over 40 weapon and armor repair kits to Prapor', ru: 'Передать Прапору 40 ремкомплектов для оружия и брони', optional: true }, { en: 'Obtain 40 weapon and armor repair kits with full durability', ru: 'Добыть 40 ремкомплектов для оружия и брони с полной прочностью', optional: true }] },
      { en: 'Hand over Case with dangerous cargo to Prapor', ru: 'Передать Прапору кейс с опасным грузом', mapIds: [], branch: 'After the completion of Prapor\'s tasks OR if you gave the Armored case to Prapor in Falling Skies', synthetic: true, steps: [{ en: 'Locate and obtain the Case with dangerous cargo', ru: 'Найти и забрать кейс с опасным грузом', optional: true }] },
      { en: 'Report to Prapor', ru: 'Доложить Прапору', mapIds: [], branch: 'After the completion of Prapor\'s tasks OR if you gave the Armored case to Prapor in Falling Skies', synthetic: true },
      { en: 'Hand over 1,000,000 Dollars to Prapor', ru: 'Передать Прапору 1 000 000 долларов', mapIds: [], branch: 'After the completion of Prapor\'s tasks OR if you gave the Armored case to Prapor in Falling Skies', synthetic: true, steps: [{ en: 'Collect the required amount in USD: 1,000,000', ru: 'Собрать нужную сумму в долларах: 1 000 000', optional: true }] },
      { en: 'Wait for the info from Prapor', ru: 'Дождаться информации от Прапора', mapIds: [], branch: 'After the completion of Prapor\'s tasks OR if you gave the Armored case to Prapor in Falling Skies', synthetic: true },
      { en: 'Collect the updated hash codes from Prapor', ru: 'Забрать у Прапора обновлённые хеш-коды', mapIds: [], branch: 'After the completion of Prapor\'s tasks OR if you gave the Armored case to Prapor in Falling Skies', synthetic: true },
      { en: 'Obtain Solar Power level 1', ru: 'Построить Солнечную электростанцию 1-го уровня', mapIds: [], branch: 'After the completion of Prapor\'s tasks OR if you gave the Armored case to Prapor in Falling Skies', synthetic: true },
      { en: 'Arrive at the entrance pathway to the port Terminal', ru: 'Прибыть к подходу ко входу в портовый Терминал', mapIds: ['terminal'], branch: 'Identical for all endings', synthetic: true, steps: [{ en: 'Bring the Reprogrammed RFID keycard with Mr. Kerman\'s hash codes', ru: 'Принести перепрограммированную RFID-карту с хеш-кодами мистера Кермана', optional: true }, { en: 'Bring the Reprogrammed RFID keycard with Prapor\'s hash codes', ru: 'Принести перепрограммированную RFID-карту с хеш-кодами Прапора', optional: true }, { en: 'Bring the RFID keycard with unknown name', ru: 'Принести RFID-карту на неизвестное имя', optional: true }, { en: 'Bring the Prapor\'s letter for the port checkpoint', ru: 'Принести письмо Прапора для КПП порта', optional: true }] },
      { en: 'Use the RFID card at the Terminal intercom on Shoreline', ru: 'Приложить RFID-карту к интеркому Терминала на Береге', mapIds: ['shoreline', 'terminal'], branch: 'Identical for all endings' },
      { en: 'Access the port Terminal', ru: 'Попасть в портовый Терминал', mapIds: ['terminal'], branch: 'Identical for all endings', synthetic: true, steps: [{ en: 'Bring the Secure container Alpha-1 with TerraGroup evidence', ru: 'Принести защищённый контейнер «Альфа-1» с уликами против TerraGroup', optional: true }] },
      { en: 'Pass the security check', ru: 'Пройти проверку безопасности', mapIds: [], branch: 'Identical for all endings', synthetic: true },
      { en: 'Escape from Tarkov', ru: 'Выбраться из Таркова', mapIds: ['terminal'], branch: 'Identical for all endings', synthetic: true, steps: [{ en: 'Locate the armory with the confiscated equipment', ru: 'Найти оружейную с конфискованным снаряжением', optional: true }, { en: 'Retrieve the Secure container Alpha-1', ru: 'Забрать защищённый контейнер «Альфа-1»', optional: true }, { en: 'Obtain the keycard to unlock the service passage', ru: 'Добыть ключ-карту от служебного прохода', optional: true }, { en: 'Locate the exit leading to the Terminal loading zone', ru: 'Найти выход в погрузочную зону Терминала', optional: true }, { en: 'Unlock the service passage inside the seaport building', ru: 'Открыть служебный проход в здании морского порта', optional: true }, { en: 'Access the Terminal loading zone', ru: 'Попасть в погрузочную зону Терминала', optional: true }, { en: 'Locate the way into the fuel depot', ru: 'Найти путь на топливный склад', optional: true }, { en: 'Figure out how to restore power to the pumping station', ru: 'Выяснить, как восстановить питание насосной станции', optional: true }, { en: 'Obtain the diagram of the electrical panels', ru: 'Добыть схему электрощитов', optional: true }, { en: 'Drain the water in the pumping station', ru: 'Откачать воду в насосной станции', optional: true }, { en: 'Obtain the key to the gate blocking the road to the pier', ru: 'Добыть ключ от ворот, перекрывающих дорогу к причалу', optional: true }, { en: 'Locate the exit leading to the pier', ru: 'Найти выход к причалу', optional: true }, { en: 'Reach the evacuation area at the pier', ru: 'Добраться до зоны эвакуации на причале', optional: true }] },
    ],
  },
  {
    id: 'boreas', order: 10, en: 'Boreas', ru: 'Борей', aliases: ['Борей', 'Boreas'], requires: [],
    stages: [
      { en: 'Find out from traders more about the connection between TerraGroup and Paradigm Shipping', ru: 'Узнать у торговцев больше о связи TerraGroup и Paradigm Shipping', mapIds: [] },
      { en: 'Ask Mechanic where the distress signal came from', ru: 'Спросить Механика, откуда пришёл сигнал бедствия', mapIds: [], synthetic: true },
      // The game shows «Найти» and «Починить» on one pane (PVP_BOREAS, owner 02.12.2026): one stage with both goals.
      // Saved progress of the old two-stage layout is moved by src/data/storyStageRemap.ts.
      { en: 'Locate the equipment under the cellular tower on Woods', ru: 'Найти оборудование под вышкой сотовой связи в Лесу', aliases: ['Найти оборудование под вышкой сотовой связи на локации Лес'], mapIds: ['woods'], needs: 'Toolset', steps: [{ en: 'Repair the equipment under the cellular tower on Woods', ru: 'Починить оборудование под вышкой сотовой связи в Лесу', aliases: ['Починить оборудование под вышкой сотовой связи на локации Лес'] }], points: [{ mapId: 'woods', x: 224.55, z: -703.76 }] },
      { en: 'Report back to Mechanic', ru: 'Отчитаться Механику', mapIds: [] },
      { en: 'Locate and obtain the Paradigm Shipping documentation', ru: 'Найти и забрать документацию Paradigm Shipping', mapIds: ['lighthouse'], points: [{ mapId: 'lighthouse', x: 38.16, z: -855.76, outline: [[24.97, -876.02], [25.29, -825.69], [58.11, -825.69], [58.11, -875.37], [24.32, -876.02]] }] },
      { en: 'Tell Mechanic about "Boreas"', ru: 'Рассказать Механику о «Борее»', mapIds: [] },
      { en: 'Arrange a transport to the icebreaker', ru: 'Организовать транспорт до ледокола', mapIds: [] },
      { en: 'Hand over the AMG-10 fluid to Prapor', ru: 'Передать Прапору жидкость АМГ-10', mapIds: ['reserve'], branch: 'If you gave the Armored case to Prapor in Falling Skies', points: [{ mapId: 'reserve', x: -147.22, z: -10.06, outline: [[-170.72, 6.93], [-105.22, -11.84], [-111.45, -35.29], [-177.22, -16.79], [-171.5, 6.67]] }, { mapId: 'reserve', x: -125.15, z: 36.33 }, { mapId: 'reserve', x: -118.85, z: 49.29 }] },
      { en: 'Hand over 3 found in raid Military power filters to Prapor', ru: 'Передать Прапору 3 найденных в рейде военных фильтра питания', mapIds: [], branch: 'If you kept the Armored case from Prapor in Falling Skies', synthetic: true },
      // The wiki's order after the transport (a player's report, 02.12.2026: «сразу с 8 на 10 перескакивает и уже требует ultralink, цели
      // убить»): the Ultralink modules, the icebreaker's targets and the respirators belong at the chapter's end, where their stages are.
      // The stages here took their places, so the saved stage indices still mean the same stages before and after this part.
      { en: 'Hand over the AMG-10 fluid to Prapor', ru: 'Передать Прапору жидкость АМГ-10', mapIds: ['reserve'], branch: 'If you kept the Armored case from Prapor in Falling Skies', synthetic: true, points: [{ mapId: 'reserve', x: -147.22, z: -10.06, outline: [[-170.72, 6.93], [-105.22, -11.84], [-111.45, -35.29], [-177.22, -16.79], [-171.5, 6.67]] }, { mapId: 'reserve', x: -125.15, z: 36.33 }, { mapId: 'reserve', x: -118.85, z: 49.29 }] },
      { en: 'Eliminate any 30 targets on Reserve', ru: 'Ликвидировать 30 любых целей на Резерве', mapIds: ['reserve'], branch: 'If you have not completed Falling Skies', synthetic: true },
      { en: 'Launch a yellow signal flare at the Woods transit on Reserve', ru: 'Запустить жёлтую сигнальную ракету у перехода в Лес на Резерве', mapIds: ['reserve', 'woods'], branch: 'If you have not completed Falling Skies', synthetic: true },
      { en: 'Hand over the AMG-10 fluid to Prapor', ru: 'Передать Прапору жидкость АМГ-10', mapIds: ['reserve'], branch: 'If you have not completed Falling Skies', synthetic: true, points: [{ mapId: 'reserve', x: -147.22, z: -10.06, outline: [[-170.72, 6.93], [-105.22, -11.84], [-111.45, -35.29], [-177.22, -16.79], [-171.5, 6.67]] }, { mapId: 'reserve', x: -125.15, z: 36.33 }, { mapId: 'reserve', x: -118.85, z: 49.29 }] },
      { en: 'Find an alternative transport to the icebreaker', ru: 'Найти другой транспорт до ледокола', mapIds: [] },
      { en: 'Talk to the BTR driver', ru: 'Поговорить с Водителем БТР', aliases: ['Вернуться к Водителю БТР'], mapIds: [] },
      { en: 'Return to the Hideout', ru: 'Вернуться в убежище', mapIds: [], branch: 'If you have completed The Price of Independence' },
      { en: 'Return to the BTR driver', ru: 'Вернуться к Водителю БТР', mapIds: [], branch: 'If you have completed The Price of Independence' },
      { en: 'Tell Mechanic you found transport to the icebreaker', ru: 'Сообщить Механику, что транспорт до ледокола найден', mapIds: [], branch: 'If you have completed The Price of Independence' },
      { en: 'Hand over 200 7.62x54mm R BT gzh', ru: 'Передать 200 патронов 7,62x54 мм R БТ гж', mapIds: [], branch: 'If you have completed Choose Your Friends Wisely', synthetic: true },
      { en: 'Locate and obtain Skier\'s reports on Customs', ru: 'Найти и забрать отчёты Лыжника на Таможне', mapIds: ['customs'], branch: 'If you have completed Choose Your Friends Wisely', synthetic: true, points: [{ mapId: 'customs', x: 128.97, z: -153.08 }] },
      { en: 'Burn Skier\'s reports on Customs', ru: 'Сжечь отчёты Лыжника на Таможне', mapIds: ['customs'], branch: 'If you have completed Choose Your Friends Wisely', synthetic: true, points: [{ mapId: 'customs', x: 204.87, z: -121.16 }] },
      { en: 'Eliminate any 15 targets at the smugglers\' territories', ru: 'Ликвидировать 15 любых целей на территориях контрабандистов', mapIds: [], branch: 'If you have completed Choose Your Friends Wisely', synthetic: true },
      { en: 'Return to the BTR driver', ru: 'Вернуться к Водителю БТР', mapIds: [], branch: 'If you have completed Choose Your Friends Wisely' },
      { en: 'Tell Mechanic that you found transport to the icebreaker', ru: 'Сообщить Механику, что транспорт до ледокола найден', mapIds: [], branch: 'If you have completed Choose Your Friends Wisely', synthetic: true },
      { en: 'Eliminate any 10 targets at the smugglers\' territories', ru: 'Ликвидировать 10 любых целей на территориях контрабандистов', mapIds: ['shoreline'], branch: 'If you have not completed either The Price of Independence or Choose Your Friends Wisely', synthetic: true, points: [{ mapId: 'shoreline', x: -624.13, z: -218.97, outline: [[-618.4, -261.24], [-585.76, -170.74], [-632.15, -155.28], [-665.36, -244.63], [-618.98, -262.96]] }] },
      { en: 'Return to the BTR driver', ru: 'Вернуться к Водителю БТР', mapIds: [], branch: 'If you have not completed either The Price of Independence or Choose Your Friends Wisely' },
      { en: 'Tell Mechanic that you found transport to the icebreaker', ru: 'Сообщить Механику, что транспорт до ледокола найден', mapIds: [], branch: 'If you have not completed either The Price of Independence or Choose Your Friends Wisely', synthetic: true },
      { en: 'Board the smuggler hovercraft on Shoreline', ru: 'Сесть на судно на воздушной подушке контрабандистов на Береге', mapIds: ['shoreline'], steps: [{ en: 'Bring Roubles to pay for the insertion onto the icebreaker', ru: 'Принести рубли для оплаты высадки на ледокол', optional: true }, { en: 'Bring a green RSP signal flare', ru: 'Принести зелёную сигнальную ракету РСП', optional: true }, { en: 'Bring Euros to pay for the evacuation from the icebreaker', ru: 'Принести евро для оплаты эвакуации с ледокола', optional: true }], points: [{ mapId: 'shoreline', x: -309.83, z: 530.87 }] },
      { en: 'Arrive at the icebreaker', ru: 'Прибыть на ледокол', mapIds: ['icebreaker'], steps: [{ en: 'Bring Roubles to pay for the insertion onto the icebreaker', ru: 'Принести рубли для оплаты высадки на ледокол', optional: true }, { en: 'Bring Euros to pay for the evacuation from the icebreaker', ru: 'Принести евро для оплаты эвакуации с ледокола', optional: true }, { en: 'Bring a green RSP signal flare', ru: 'Принести зелёную сигнальную ракету РСП', optional: true }] },
      { en: 'Check if any crew members survived on the ship', ru: 'Проверить, выжил ли кто-то из экипажа судна', mapIds: ['icebreaker'], points: [{ mapId: 'icebreaker', x: 7.41, z: 32.05 }] },
      { en: 'Access the engine room', ru: 'Попасть в машинное отделение', mapIds: ['icebreaker'], steps: [{ en: 'Locate and obtain the engine room keycard', ru: 'Найти и забрать ключ-карту от машинного отделения', optional: true }, { en: 'Reach the engine room', ru: 'Добраться до машинного отделения', optional: true }], points: [{ mapId: 'icebreaker', x: 4.78, z: 18.35, outline: [[6.26, 15.6], [2.59, 15.58], [2.54, 22.44], [6.21, 22.44], [6.28, 15.71]] }, { mapId: 'icebreaker', x: -2.47, z: 19.24, note: 'Найти и забрать ключ-карту от машинного отделения' }, { mapId: 'icebreaker', x: 6.48, z: 21.02, note: 'Добраться до машинного отделения' }] },
      { en: 'Find a way into the icebreaker superstructure', ru: 'Найти путь в надстройку ледокола', mapIds: ['icebreaker'], points: [{ mapId: 'icebreaker', x: -9.43, z: 15.59 }] },
      { en: 'Ask Mechanic about explosives', ru: 'Спросить Механика о взрывчатке', mapIds: [] },
      { en: 'Ask Prapor about explosives', ru: 'Спросить Прапора о взрывчатке', mapIds: [] },
      { en: 'Arrive at the icebreaker', ru: 'Прибыть на ледокол', mapIds: ['icebreaker'] },
      { en: 'Reach the damaged door on the roof of the engine room', ru: 'Добраться до повреждённой двери на крыше машинного отделения', mapIds: ['icebreaker'], points: [{ mapId: 'icebreaker', x: -9.46, z: 15.57 }] },
      { en: 'Break the chain on the door on the roof of the engine room using the SZ-1 charge', ru: 'Подорвать цепь на двери на крыше машинного отделения зарядом СЗ-1', mapIds: [], steps: [{ en: 'Obtain the SZ-1 explosive charge', ru: 'Добыть подрывной заряд СЗ-1' }] },
      { en: 'Enter the icebreaker superstructure from the roof of the engine room', ru: 'Войти в надстройку ледокола с крыши машинного отделения', mapIds: [], steps: [{ en: 'Inspect the crew living quarters in the icebreaker superstructure', ru: 'Осмотреть жилые каюты экипажа в надстройке ледокола', optional: true }] },
      { en: 'Find a way to the upper decks of the icebreaker superstructure', ru: 'Найти путь на верхние палубы надстройки ледокола', mapIds: [], steps: [{ en: 'Inspect the upper decks of the icebreaker superstructure', ru: 'Осмотреть верхние палубы надстройки ледокола' }] },
      { en: 'Ask the surviving scientist how to open the code-locked door on level 6', ru: 'Спросить выжившего учёного, как открыть кодовую дверь на 6-м уровне', mapIds: ['icebreaker'], points: [{ mapId: 'icebreaker', x: 7.43, z: 32.08 }] },
      { en: 'Ask Mechanic for help with finding the second part of the code for the locked door on level 6', ru: 'Попросить Механика помочь найти вторую часть кода от двери на 6-м уровне', mapIds: [] },
      { en: 'Plant the hacking device in the server room in The Lab', ru: 'Установить устройство взлома в серверной Лаборатории', mapIds: ['the-lab'], points: [{ mapId: 'the-lab', x: -121.89, z: -328.89, y: 5.2 }] },
      { en: 'Return to Mechanic', ru: 'Вернуться к Механику', mapIds: [] },
      { en: 'Arrive at the icebreaker', ru: 'Прибыть на ледокол', mapIds: ['icebreaker'], steps: [{ en: 'Bring Roubles to pay for the insertion onto the icebreaker', ru: 'Принести рубли для оплаты высадки на ледокол', optional: true }, { en: 'Bring Euros to pay for the evacuation from the icebreaker', ru: 'Принести евро для оплаты эвакуации с ледокола', optional: true }, { en: 'Bring a green RSP signal flare', ru: 'Принести зелёную сигнальную ракету РСП', optional: true }] },
      { en: 'Reach the engine room', ru: 'Добраться до машинного отделения', mapIds: ['icebreaker'], optional: true, steps: [{ en: 'Locate and obtain the engine room keycard', ru: 'Найти и забрать ключ-карту от машинного отделения', optional: true }], points: [{ mapId: 'icebreaker', x: 6.43, z: 21 }, { mapId: 'icebreaker', x: -2.46, z: 19.23 }] },
      { en: 'Reach the damaged door on the roof of the engine room', ru: 'Добраться до повреждённой двери на крыше машинного отделения', mapIds: ['icebreaker'], points: [{ mapId: 'icebreaker', x: -9.45, z: 15.58 }] },
      { en: 'Obtain respirators for the BTR driver', ru: 'Добыть респираторы для Водителя БТР', mapIds: [], optional: true },
      { en: 'Ask the BTR driver what to do next', ru: 'Спросить Водителя БТР, что делать дальше', mapIds: [], branch: 'After completing A Bitter Victory' },
      { en: 'Break the chain on the door on the roof of the engine room using the SZ-1 charge', ru: 'Подорвать цепь на двери на крыше машинного отделения зарядом СЗ-1', mapIds: [], steps: [{ en: 'Obtain the SZ-1 explosive charge', ru: 'Добыть подрывной заряд СЗ-1' }] },
      { en: 'Reach the code-locked door', ru: 'Добраться до кодовой двери', mapIds: ['icebreaker'], points: [{ mapId: 'icebreaker', x: -6.37, z: 17.61 }] },
      { en: 'Use the correct access code', ru: 'Ввести правильный код доступа', mapIds: [] },
      { en: 'Locate compartment C-1', ru: 'Найти отсек C-1', mapIds: ['icebreaker'], needs: 'Compartment C-1 keycard', steps: [{ en: 'Locate and obtain the keycard with access to compartment C-1', ru: 'Найти и забрать ключ-карту доступа в отсек C-1', optional: true }, { en: 'Locate the entrance to the bridge', ru: 'Найти вход на мостик', optional: true }, { en: 'Locate an alternative path to the bridge', ru: 'Найти другой путь на мостик', optional: true }], points: [{ mapId: 'icebreaker', x: -5.49, z: 22.93 }, { mapId: 'icebreaker', x: -4.65, z: 30.45, note: 'Найти и забрать ключ-карту доступа в отсек C-1' }] },
      { en: 'Reach the upper decks', ru: 'Добраться до верхних палуб', mapIds: [] },
      { en: 'Access the upper levels of the icebreaker', ru: 'Попасть на верхние уровни ледокола', mapIds: [] },
      { en: 'Thaw the hatch on the roof of the bridge', ru: 'Отогреть люк на крыше мостика', mapIds: ['icebreaker'], needs: 'BBQ-S43 gas torch', steps: [{ en: 'Find something to thaw the hatch on the roof of the bridge', ru: 'Найти, чем отогреть люк на крыше мостика', optional: true }], points: [{ mapId: 'icebreaker', x: -2.62, z: 28.14 }, { mapId: 'icebreaker', x: -0.72, z: 32.97, note: 'Найти, чем отогреть люк на крыше мостика', outline: [[2.41, 31.92], [-5.42, 31.95], [-5.36, 34.42], [2.38, 34.48], [2.41, 32.07]] }] },
      { en: 'Rescue the icebreaker captain', ru: 'Спасти капитана ледокола', mapIds: ['icebreaker'], points: [{ mapId: 'icebreaker', x: -4.32, z: 30.87 }] },
      { en: 'Access compartment C-1', ru: 'Попасть в отсек C-1', mapIds: ['icebreaker'], needs: 'Compartment C-1 keycard', points: [{ mapId: 'icebreaker', x: -5.54, z: 22.94 }] },
      { en: 'Search the shelves in compartment C-1', ru: 'Обыскать стеллажи в отсеке C-1', mapIds: [] },
      { en: 'Search the area near the workstation in compartment C-1', ru: 'Обыскать место у рабочей станции в отсеке C-1', mapIds: [] },
      { en: 'Search the servers in compartment C-1', ru: 'Обыскать серверы в отсеке C-1', mapIds: [] },
      { en: 'Ask Mechanic for help decoding the hard drives from the icebreaker', ru: 'Попросить Механика помочь расшифровать жёсткие диски с ледокола', mapIds: [], steps: [{ en: 'Find the item in raid: Ultralink satellite communication module', ru: 'Найти в рейде: спутниковый модуль связи Ultralink' }] },
      { en: 'Hand over 3 found in raid Ultralink satellite modules to Mechanic', ru: 'Передать Механику 3 найденных в рейде спутниковых модуля Ultralink', aliases: ['Передать Механику спутниковые модули Ultralink'], mapIds: ['reserve'], synthetic: true, steps: [{ en: 'Locate and obtain the AMG-10 fluid on Reserve', ru: 'Найти и забрать жидкость АМГ-10 на Резерве', optional: true }] },
      { en: 'Hand over 4 found in raid server RAM modules to Mechanic', ru: 'Передать Механику 4 найденных в рейде модуля серверной памяти', mapIds: [], synthetic: true, steps: [{ en: 'Locate and obtain the server RAM modules on the icebreaker', ru: 'Найти и забрать модули серверной памяти на ледоколе', optional: true }] },
      { en: 'Hand over 2 found in raid cryptographic processors to Mechanic', ru: 'Передать Механику 2 найденных в рейде криптографических процессора', mapIds: [], synthetic: true, steps: [{ en: 'Locate and obtain the engine room keycard', ru: 'Найти и забрать ключ-карту от машинного отделения', optional: true }] },
      { en: 'Analyse the data from the icebreaker', ru: 'Проанализировать данные с ледокола', mapIds: [], synthetic: true },
      { en: 'Inform the scientist about the captain’s death', ru: 'Сообщить учёному о гибели капитана', mapIds: ['icebreaker'], points: [{ mapId: 'icebreaker', x: 7.43, z: 32.08 }] },
      { en: 'Ask the BTR driver if he can help evacuate the scientist from the icebreaker', ru: 'Спросить Водителя БТР, поможет ли он эвакуировать учёного с ледокола', mapIds: [] },
      { en: 'Assist the smugglers with their conflict against the Rogues', ru: 'Помочь контрабандистам в конфликте с Отступниками', mapIds: [], needs: 'Complete task: Hangover' },
      { en: 'Return to the BTR driver', ru: 'Вернуться к Водителю БТР', mapIds: [], synthetic: true },
      { en: 'Eliminate 20 targets on the icebreaker', ru: 'Ликвидировать 20 целей на ледоколе', aliases: ['Ликвидировать любые цели на ледоколе'], mapIds: [], synthetic: true },
      { en: 'Hand over the Kirasa-N body armor to the BTR driver', ru: 'Передать Водителю БТР бронежилет «Кираса-Н»', mapIds: [], steps: [{ en: 'Obtain respirators for the BTR driver', ru: 'Добыть респираторы для Водителя БТР', optional: true }] },
      { en: 'Hand over class 5 or higher ballistic plates to the BTR driver', ru: 'Передать Водителю БТР бронепластины 5-го класса или выше', mapIds: [], steps: [{ en: 'Obtain class 5+ ballistic plates', ru: 'Добыть бронепластины класса 5+', optional: true }] },
      { en: 'Obtain the Kirasa-N body armor', ru: 'Добыть бронежилет «Кираса-Н»', mapIds: [], optional: true, steps: [{ en: 'Obtain the Kirasa-N body armor for the BTR driver', ru: 'Добыть бронежилет «Кираса-Н» для Водителя БТР', optional: true }] },
      { en: 'Continue exploring the icebreaker', ru: 'Продолжить исследовать ледокол', mapIds: [] },
      { en: 'Inform the scientist that everything is ready for his evacuation', ru: 'Сообщить учёному, что для его эвакуации всё готово', mapIds: ['icebreaker'], synthetic: true, points: [{ mapId: 'icebreaker', x: 7.4, z: 32.07 }] },
      { en: 'Ask the BTR driver how the scientist\'s rescue went', ru: 'Спросить Водителя БТР, как прошло спасение учёного', mapIds: [], synthetic: true },
    ],
  },
]
