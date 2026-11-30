/**
 * The wind's gusts (owner, 26.11.2026: «периодически там раз 5 минут порывы ветра, типа там подуло, снег такой усиленный идет»):
 * one in every five minutes, at a moment of its own — the date and the slot decide it, so the snow's thread (snow.ts), the page and
 * every window agree, and after a restart too — 20–35 s long, rising over 5 s, dying over 8 s, blowing in waves meanwhile.
 * No imports: the snow's thread takes it.
 */
export const GUST_SLOT_MS = 5 * 60_000
const RISE_MS = 5000
const FALL_MS = 8000

function slotHash(slot: number) {
  let h = Math.imul(slot ^ 0x5bd1e995, 0x85ebca6b)
  h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

const smooth = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x) }

/** When the gust of a slot starts and how long it blows (ms). */
export function gustOf(slot: number) {
  const length = 20_000 + slotHash(slot * 7 + 3) * 15_000
  return { start: slot * GUST_SLOT_MS + slotHash(slot) * (GUST_SLOT_MS - length), length }
}

/** How hard the wind gusts now, 0–1 (0 between the gusts). */
export function windGust(now: number) {
  const slot = Math.floor(now / GUST_SLOT_MS)
  for (const one of [slot, slot - 1]) {
    const { start, length } = gustOf(one)
    const t = now - start
    if (t < 0 || t > length) continue
    const shape = smooth(Math.min(t / RISE_MS, (length - t) / FALL_MS))
    return shape * (0.78 + 0.22 * Math.sin(t / 1300 + one))
  }
  return 0
}

/* ---------- the snow's own unevenness (owner, 27.11.2026: «иногда рандомно делаю, чтобы где-то снег интенсивнее шел, где-то
   меньше его было. Где-то порыв ветра») ---------- */

/** A slot of the snow's spells: some bring a heavy fall for a minute or so, some a lull, most nothing of their own. */
const SPELL_MS = 3 * 60_000

/**
 * How hard the snow comes now against its usual (0.3–1.9, about 1 on the whole): it thickens and thins in slow waves of a few
 * minutes, now and then a heavy spell or a lull of a minute or so. The date decides, so the snow's thread and the page agree.
 */
export function snowSwell(now: number) {
  const t = now / 1000
  const waves = 0.5 * Math.sin(t / 47 + 1.1) + 0.3 * Math.sin(t / 113 + 2.4) + 0.2 * Math.sin(t / 29 + 0.3)
  let level = 1 + 0.4 * waves
  const slot = Math.floor(now / SPELL_MS)
  for (const one of [slot, slot - 1]) {
    const roll = slotHash(one * 13 + 5)
    if (roll >= 0.38 && roll < 0.72) continue
    const length = 50_000 + slotHash(one * 29 + 11) * 50_000
    const start = one * SPELL_MS + slotHash(one * 17 + 3) * (SPELL_MS - length)
    const into = now - start
    if (into < 0 || into > length) continue
    const shape = smooth(Math.min(into / 15_000, (length - into) / 15_000))
    level *= roll >= 0.72 ? 1 + 0.8 * shape : 1 - 0.55 * shape
  }
  return Math.max(0.3, Math.min(1.9, level))
}

/**
 * How thick the snow comes down at `at` (0–1 across the window) now, 0.35–1: wide bands of it, thicker and thinner, drifting
 * slowly across, so it never falls quite evenly.
 */
export function snowBand(at: number, now: number) {
  const t = now / 1000
  const v = 0.55 * Math.sin((at * 1.7 + t / 160) * Math.PI * 2 + 0.7) + 0.45 * Math.sin((at * 3.1 - t / 97) * Math.PI * 2 + 2.1)
  return 0.35 + 0.65 * (0.5 + 0.5 * v)
}
