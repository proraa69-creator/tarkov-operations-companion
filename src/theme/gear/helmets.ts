import tagillaUrl from '../../assets/gear/helmet-tagilla.glb?url'
import killaUrl from '../../assets/gear/helmet-killa.glb?url'
import killaNewYearUrl from '../../assets/gear/helmet-killa-ng.glb?url'
import knightUrl from '../../assets/gear/helmet-knight.glb?url'
import pumpkinUrl from '../../assets/gear/helmet-pumpkin.glb?url'
import { isHalloween } from '../halloween'
import { NEW_YEAR_PREVIEW } from '../../newYear/newYear'

/** One helmet the player can pick for the Gear theme badge. `glass`: the model's roughness/metal texture carries a visor mask in its red channel. */
export interface HelmetVariant {
  id: string; label: string; url: string
  glass?: boolean
  /** Polished metal: render with reflections and the low sun (like glass variants) so it doesn't turn black. */
  shine?: boolean
  /** The mesh has a _SWAY attribute (scripts/gear/rig-knight.mjs): hair and strings swing as the mask turns. */
  sway?: boolean
  /**
   * Turn of this export, in degrees, so every mask faces the way the first one does at the same pose settings: the
   * GLBs come from different tools and face different ways (owner, 09.10: «все маски в одном положении»).
   */
  facing?: { yaw?: number; pitch?: number; roll?: number }
  /** In the list from this day of the player's own calendar on (YYYY-MM-DD); before it the mask is not offered. */
  from?: string
}

/**
 * Add new helmets here (GLB in src/assets/gear/); the first one is the default. «Маска Тагиллы 2» and «Сталь, царапины»
 * were removed (owner, 09.10): a saved choice of them falls back to the first mask.
 */
export const HELMETS: HelmetVariant[] = [
  // the owner's Tagilla welding mask, updated version (Tripo export, packed by scripts/gear/pack-helmet.mjs);
  // the id stays 'original' so a saved choice keeps pointing at it
  { id: 'original', label: 'Маска Тагиллы', url: tagillaUrl },
  // the owner's Killa helmet (packed by scripts/gear/pack-helmet.mjs)
  { id: 'killa', label: 'Шлем Киллы', url: killaUrl, shine: true },
  // the owner's New Year Killa helmet (13.11.2026; Tripo export, packed by pack-helmet.mjs, 157k → 42k vertices by simplify-helmet.mjs)
  // in the list from 1 December (owner, 13.11.2026: «добавим маску 1 декабря»)
  { id: 'killa-ng', label: 'Килла НГ', url: killaNewYearUrl, shine: true, from: '2026-12-01' },
  // the owner's skull mask with dreadlocks (Tripo export, packed by scripts/gear/pack-helmet.mjs, swing weights by rig-knight.mjs)
  { id: 'knight', label: 'Рыцарь', url: knightUrl, sway: true, facing: { yaw: -20 } },
  // the owner's pumpkin (Tripo export, packed by scripts/gear/pack-helmet.mjs, 157k → 36k vertices by simplify-helmet.mjs)
  { id: 'pumpkin', label: 'Тыква', url: pumpkinUrl },
]

/** Halloween (owner, 31.10.2026: «при запуске по умолчанию включается эта маска пока идет хэллоуин»): the days in ../halloween.ts. */
export const HALLOWEEN_HELMET = 'pumpkin'

/**
 * The masks offered now: a mask with `from` only from that day of the player's own calendar on (owner, 30.11.2026: «как у человека
 * наступает 1 декабря, то есть по таймеру компьютера»); the New Year test build offers them at once.
 */
export function availableHelmets(now = Date.now(), preview = NEW_YEAR_PREVIEW) {
  const at = new Date(now)
  const day = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`
  return HELMETS.filter((helmet) => !helmet.from || preview || day >= helmet.from)
}

export function seasonalHelmet(now = Date.now()) {
  return isHalloween(now) ? HELMETS.find((helmet) => helmet.id === HALLOWEEN_HELMET) : undefined
}
