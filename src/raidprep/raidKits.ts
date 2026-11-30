/**
 * «Требования рейда»: «Взять медицину», «Взять патроны», «Взять гранаты» (owner, 30.11.2026: «блок взять медицину взять патроны
 * взять гранаты отдельно каждый… человек посмотрел, что взять, взял и пошел в рейд»). Pure parts; components/RaidKitBlocks.tsx
 * draws them.
 */

/** What a piece of a medical kit is for; the analogues of a piece are the others of its role. */
export type MedRole = 'bleeding' | 'medkit' | 'splint' | 'surgery'

export interface MedPiece {
  itemId: string
  role: MedRole
  /** How many to take (owner: «2 жгута»). */
  count?: number
  /** «Положить в спец. слот» under it (the surgical kit). */
  specialSlot?: boolean
}

export interface MedKit {
  id: string
  name: string
  pieces: readonly MedPiece[]
}

export const MED = {
  calok: '5e8488fa988a8701445df1e4',
  cat: '60098af40accd37ef2175f27',
  esmarch: '5e831507ea0a7c419c2f9bd9',
  ifak: '590c678286f77426c9660122',
  afak: '60098ad7c2240c0fe85c570a',
  salewa: '544fb45d4bdc2dee738b4568',
  grizzly: '590c657e86f77412b013051d',
  carKit: '590c661e86f7741e566b646a',
  ai2: '5755356824597772cb798962',
  aluSplint: '5af0454c86f7746bf20992e8',
  splint: '544fb3364bdc2d34748b456a',
  surv12: '5d02797c86f774203f38e30a',
  cms: '5d02778e86f774203e7dedbe',
} as const

/** The analogues of each role, best first (the hover card of a piece in the kit window shows its role's others). */
export const MED_ANALOGUES: Record<MedRole, readonly string[]> = {
  bleeding: [MED.calok, MED.cat, MED.esmarch],
  medkit: [MED.grizzly, MED.afak, MED.salewa, MED.ifak, MED.carKit, MED.ai2],
  splint: [MED.aluSplint, MED.splint],
  surgery: [MED.surv12, MED.cms],
}

/**
 * The kits to choose from, the first the recommended one (owner, 30.11.2026: «В рекомендуемом гемостатик, аптечка афак… шину на 3
 * использования и хирургический набор, который на 9 использований. Легкий комплект… 2 жгута, автомобильная аптечка и хирургический
 * набор ЦМС… одну одноразовую шину. Усиленный… на все случаи жизни… аптечка грызли и хирургический набор. Все»).
 */
export const MED_KITS: readonly MedKit[] = [
  { id: 'recommended', name: 'Рекомендуемый', pieces: [
    { itemId: MED.calok, role: 'bleeding' }, { itemId: MED.afak, role: 'medkit' }, { itemId: MED.aluSplint, role: 'splint' },
    { itemId: MED.surv12, role: 'surgery', specialSlot: true },
  ] },
  { id: 'light', name: 'Лёгкий', pieces: [
    { itemId: MED.esmarch, role: 'bleeding', count: 2 }, { itemId: MED.carKit, role: 'medkit' }, { itemId: MED.splint, role: 'splint' },
    { itemId: MED.cms, role: 'surgery', specialSlot: true },
  ] },
  { id: 'everything', name: 'На все случаи жизни', pieces: [
    { itemId: MED.grizzly, role: 'medkit' }, { itemId: MED.surv12, role: 'surgery', specialSlot: true },
  ] },
]

export const medKitById = (id: string | null | undefined) => MED_KITS.find((kit) => kit.id === id) ?? MED_KITS[0]!

/** A medical item's resource as the game gives it: a medkit's hit points, an item's uses (the items file's properties). */
export interface MedResource { hitpoints?: number; uses?: number }

export function medResourceIndex(itemsRoot: unknown): Map<string, MedResource> {
  const index = new Map<string, MedResource>()
  const items = (itemsRoot as { items?: Record<string, { id?: unknown; properties?: { hitpoints?: unknown; uses?: unknown } }> } | null)?.items ?? {}
  for (const entry of Object.values(items)) {
    const { hitpoints, uses } = entry?.properties ?? {}
    if (typeof entry?.id !== 'string') continue
    if (typeof hitpoints === 'number' && hitpoints > 0) index.set(entry.id, { hitpoints })
    else if (typeof uses === 'number' && uses > 0) index.set(entry.id, { uses })
  }
  return index
}

/** «400 ед.», «9 исп.» — the resource line of a medical item. */
export function resourceText(resource: MedResource | undefined, english = false) {
  if (resource?.hitpoints) return english ? `${resource.hitpoints} HP` : `${resource.hitpoints} ед.`
  if (resource?.uses) return english ? `${resource.uses} uses` : `${resource.uses} исп.`
  return ''
}

/**
 * «Взять патроны»: only the words and a round's picture (owner, 30.11.2026: «не пиши, какие патроны, потому что мы не знаем, какое
 * у человека оружие… картинку… М993»).
 */
export const AMMO_PICTURE_ID = '5efb0c1bd79ff02a1f5e68d9'

/** «Взять гранаты»: one each (owner, 30.11.2026: «дым 1, F1, РГД-5… Зарю одну. 4 гранаты»). */
export const GRENADES: readonly string[] = [
  '5a2a57cfc4a2826c6e06d44a', // RDG-2B smoke
  '5710c24ad2720bc3458b45a3', // F-1
  '5448be9a4bdc2dfd2f8b456a', // RGD-5
  '5a0c27731526d80618476ac4', // Zarya flashbang
]
