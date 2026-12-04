/**
 * A photo of the place where a key lies (the player's own screenshot, the game's interface cut off): a file of
 * src/assets/key-spots, resolved by the app (src/maps/SpotPhotos.tsx) — the server builds the markers too and takes no pictures.
 */
export interface KeySpotPhoto {
  file: string
  ru: string
  en: string
}

/**
 * Loose keys players found, with a photo of the place. Where the feed (tarkov.dev loose loot) lists the same key within
 * EXTRA_KEY_SAME_SPOT_METRES, the photo goes on the feed's point; elsewhere the spot becomes a «Ключи» point of its own.
 */
export interface ExtraKeySpot {
  mapId: string
  itemId: string
  position: { x: number; y: number; z: number }
  photos: readonly KeySpotPhoto[]
}

export const EXTRA_KEY_SAME_SPOT_METRES = 1.5

export const EXTRA_KEY_SPOTS: readonly ExtraKeySpot[] = [
  {
    // Reports of 10.11.2026: «Ключ от комнаты заведующего общежития» on the frying pan in the living container of the Scav Farm —
    // the small room at the building's north-east wall, a spot the feed already lists for this key (the second report circled it).
    mapId: 'shoreline',
    itemId: '664d4b0103ef2c61246afb56',
    position: { x: -653.4, y: -25.0, z: -237.2 },
    photos: [{
      file: 'shoreline-scav-farm-dorm-overseer.webp',
      ru: 'Ферма Диких, жилой контейнер: на сковороде на столе',
      en: 'Scav Farm, the living container: on the frying pan on the table',
    }],
  },
  {
    // Report of 10.11.2026 (owner, 11.11.2026: «добавь фото к спавну»): «Ключ от комнаты для расслаблений» on the table by the cleaver,
    // behind the door «Ключ от комнаты для серьезных переговоров» opens — the one of the key's twelve spots (guaranteedSpawns.ts)
    // that stands in that room.
    mapId: 'streets-of-tarkov',
    itemId: '6582dbf0b8d7830efc45016f',
    position: { x: 166.14, y: 2.12, z: 165.12 },
    photos: [{
      file: 'streets-negotiation-room-relaxation-key.webp',
      ru: 'Комната для серьёзных переговоров: на столе рядом с тесаком',
      en: 'The negotiation room: on the table by the cleaver',
    }],
  },
  {
    // Report of 10.11.2026: «Ключ от военного КПП» in the tent with the dead PMC east of the dorms — the feed's spot of this key there
    // (owner, 11.11.2026: «вставь фото из заявки»).
    mapId: 'customs',
    itemId: '5913915886f774123603c392',
    position: { x: 110.3, y: -2.5, z: 164 },
    photos: [{
      file: 'customs-dorms-tent-military-checkpoint.webp',
      ru: 'Палатка с мёртвым ЧВК к востоку от общежитий: на матрасе',
      en: 'The tent with the dead PMC east of the dorms: on the mattress',
    }],
  },
  {
    // Report 141 (11.11.2026): «Ключ от номера 306 восточного крыла Санатория» on the desk by the safe in the pier office — the
    // feed's spot of this key there (a metre from the safe and the system unit).
    mapId: 'shoreline',
    itemId: '5a145d4786f7744cbb6f4a12',
    position: { x: 478.75, y: -57.12, z: -315.13 },
    photos: [{
      file: 'shoreline-pier-office-east-306.webp',
      ru: 'Пирс, кабинет: на столе рядом с сейфом',
      en: 'The pier office: on the desk by the safe',
    }],
  },
  {
    // Report 221 (24.11.2026, owner 25.11.2026: «добавь эту точку как спаун ключа 110»): «Ключ от комнаты 110 общежития» on the
    // shelf of an open metal locker, ground floor of the building by the tank square (the game's scav zone ZoneTankSquare).
    // The player's screenshot name gives the camera at x 64.71, y 2.61, z -65.70, looking north and down: the key 1.5 m ahead,
    // the feed's spot of this key there (x 64.83, y 1.70, z -64.23). Pinned here, so the point and its photo stay if the feed drops it.
    mapId: 'customs',
    itemId: '59136e1e86f774432f15d133',
    position: { x: 64.83, y: 1.7, z: -64.23 },
    photos: [{
      file: 'customs-locker-dorm-room-110.webp',
      ru: 'Металлический шкафчик на первом этаже: на полке',
      en: 'A metal locker on the ground floor: on the shelf',
    }],
  },
  {
    // Report 275 (01.12.2026, owner: «Возьми координаты и добавь точку спавна ключа»): «Ключ от РБ-ОРБ1» in the open wall tool cabinet
    // by the «Стой! Опасно для жизни» sign, underground. The screenshot's name gives the player at x -56.74, y -14.32, z 160.06,
    // looking along (0.50, -0.07, -0.86): the cabinet about 1.8 m ahead. The photo brightened (the room is dark), the interface cut off.
    mapId: 'reserve',
    itemId: '5d80ccac86f77470841ff452',
    position: { x: -55.85, y: -14.6, z: 158.5 },
    photos: [{
      file: 'reserve-rb-orb1.webp',
      ru: 'Под землёй: настенный шкафчик для инструментов у таблички «Стой! Опасно для жизни»',
      en: 'Underground: the wall tool cabinet by the «Stop! Danger to life» sign',
    }],
  },
  {
    // Report 285 (01.12.2026, owner 04.12.2026: «Добавь точку… и скриншот вставь»): «Ключ от операционной» on the medical cabinet by
    // the test tubes and the IV stand. The screenshot's name gives the player at x 53.37, y 6.37, z -641.53, looking south and down:
    // the key 1.6 m ahead, a loose spot of this key in live raids' statistics (SPT looseLoot.json: x 53.52, y 5.78, z -643.03).
    // The photo brightened (the room is dark), the interface cut off.
    mapId: 'lighthouse',
    itemId: '62987da96188c076bc0d8c51',
    position: { x: 53.52, y: 5.78, z: -643.03 },
    photos: [{
      file: 'lighthouse-operating-room-key.webp',
      ru: 'Медицинская тумба: рядом с пробирками и капельницей',
      en: 'A medical cabinet: by the test tubes and the IV stand',
    }],
  },
]
