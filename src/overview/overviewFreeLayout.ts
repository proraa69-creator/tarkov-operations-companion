/**
 * The PC Overview laid out freely (owner, 20.11.2026: «Сделай на пк свободную секцию обзора, все блоки можно перемешать и
 * передвигать как нужно… остальные блоки сдвинутся вниз, которые мешают»). A grid of 24 columns: the blocks are laid from the top in
 * their order, each one as high as it goes without touching a block laid before it, into a gap above them too
 * («Остальные просто сдвигаются выше»).
 *
 * The small cards stand in rows: cards next to each other in the order and of one group are one row; a row moves down or up as one
 * and its cards are as tall as the tallest («кочевники оставались такого же размера, как и остальные блоки. И вставали они рядом»).
 * A row fills its lane: four cards the whole width, three the width of the map's block («крайний блок должен быть по линии вот этого
 * блока»), one or two at the right the right column («чуть-чуть растянуться… выставиться посередине… поджаться, чтобы два блока встало
 * рядом. Как у нас на телефоне»); a single card at the left keeps its own width (nothing stretches far: «Не нужно их растягивать»).
 * A card carried onto a row joins it; carried elsewhere, it is a row of its own. A card taken off leaves the rest of its row to the
 * left, its place empty.
 *
 * Blocks have no size of their own: each takes the room where it stands (owner, 20.11.2026: «ручное изменение блоков убери… блоки
 * сами будут адаптироваться под размер»). The order, the columns and the rows are kept on this computer. A player who
 * never moved a block follows the zones' layout (overviewLayout.ts: their own old order, or the owner's default for everybody).
 *
 * A pinned block stays where it stands (owner, 27.11.2026: «поставил замочек, и этот блок не двигается. Я могу передвигать другие
 * блоки… а именно этот будет стоять на месте»): laid first at its own top, the others laid around it. A card pins its whole row
 * (the cards of a row are one height and share its width). Kept with the layout; «Сбросить» takes the pins off.
 */
import { OVERVIEW_ZONES, type OverviewLayout } from './overviewLayout'

export const GRID = 24
/** Columns a block may start at: every third, so blocks line up. */
export const SNAP = 3
/** Below this width (px) the blocks stand in one column, in their order. */
export const SINGLE_BELOW = 820
/** The map's column and the right one (1.42 to .88, as the Overview always was). */
export const WIDE = 15
export const NARROW = GRID - WIDE
const CARD = 6
/** A card of a row stretched further than this stays its own width (a single card at the left). */
const MAX_STRETCH = 1.6
export const MIN_W = 4
/** A saved pin lower than this (px) is not one. */
const MAX_PIN_TOP = 20_000

export interface FreeLayout {
  /** Every block shown, first laid first. */
  order: string[]
  /** The column a block starts at; a card: its row's column (the first card's). */
  x: Record<string, number>
  /** The row of each card: cards next to each other in the order with one group stand side by side. Absent: 0. */
  group?: Record<string, number>
  /** Taken off with the cross (owner, 17.11.2026), until it is added back or «Сбросить». */
  removed?: string[]
  /** Pinned blocks (owner, 27.11.2026): the top (px) each one keeps while the others move. A card: every card of its row. */
  pinned?: Record<string, number>
}

export const FREE_LAYOUT_KEY = 'raidos-overview-free-v2'

/** All the blocks that can stand on the PC Overview. */
const FREE_BLOCKS: readonly string[] = [...OVERVIEW_ZONES.stats, ...OVERVIEW_ZONES.left, ...OVERVIEW_ZONES.right]

export const isCard = (id: string) => OVERVIEW_ZONES.stats.includes(id)
export const groupOf = (layout: Pick<FreeLayout, 'group'>, id: string) => layout.group?.[id] ?? 0
export const rowKey = (group: number) => `row:${group}`

/** A block's own width in columns: a card a quarter of the row, the left column's blocks 15, the right column's 9. */
export function widthOf(id: string): number {
  if (isCard(id)) return CARD
  return OVERVIEW_ZONES.right.includes(id) ? NARROW : WIDE
}

export const snapX = (x: number, w: number) => Math.max(0, Math.min(GRID - w, Math.round(x / SNAP) * SNAP))

/** What is laid as one: a block, or a row of cards. */
export interface FreeUnit { key: string; ids: string[]; row: boolean }

export function unitsOf(layout: Pick<FreeLayout, 'order' | 'group'>): FreeUnit[] {
  const units: FreeUnit[] = []
  for (const id of layout.order) {
    const last = units[units.length - 1]
    if (isCard(id) && last?.row && groupOf(layout, last.ids[0]!) === groupOf(layout, id)) { last.ids.push(id); continue }
    units.push(isCard(id) ? { key: rowKey(groupOf(layout, id)), ids: [id], row: true } : { key: id, ids: [id], row: false })
  }
  return units
}

/** The top a unit is pinned at (the highest of its blocks' pins), or undefined when it is free. */
export function pinnedTop(layout: Pick<FreeLayout, 'pinned'>, unit: FreeUnit): number | undefined {
  const tops = unit.ids.map((id) => layout.pinned?.[id]).filter((top): top is number => typeof top === 'number')
  return tops.length ? Math.min(...tops) : undefined
}

/** Whether `id` stands pinned: it, or the row of cards it is in. */
export function isPinned(layout: FreeLayout, id: string): boolean {
  if (!layout.pinned || !layout.order.includes(id)) return false
  const unit = unitsOf(layout).find((each) => each.ids.includes(id))
  return Boolean(unit && pinnedTop(layout, unit) !== undefined)
}

/** Where a unit stands across: its column and width (a row of cards fills its lane). */
export function unitSpan(layout: FreeLayout, unit: FreeUnit, single = false): { x: number; w: number } {
  if (single) return { x: 0, w: GRID }
  const at = layout.x[unit.ids[0]!] ?? 0
  if (!unit.row) {
    // the block takes the column it stands in (owner, 20.11.2026: «оно по стандарту адаптируется под свободное место»)
    return at >= WIDE - 1 ? { x: WIDE, w: NARROW } : { x: 0, w: WIDE }
  }
  const count = unit.ids.length
  if (count >= 4) return { x: 0, w: GRID }
  const right = at >= WIDE - 1
  const lane = right ? (count <= 2 ? { x: WIDE, w: NARROW } : { x: 0, w: GRID }) : { x: 0, w: WIDE }
  // a single card at the left would stretch too far: its own width where it was put
  if (lane.w / count > CARD * MAX_STRETCH) return { x: snapX(at, CARD * count), w: CARD * count }
  return lane
}

/** The cards' rows stay as they were: the zones' layout as it always looked, the cards in a row, then the two columns side by side. */
export function freeFromZones(zones: OverviewLayout): FreeLayout {
  const order: string[] = []
  const x: Record<string, number> = {}
  zones.stats.forEach((id, at) => { order.push(id); x[id] = at * CARD })
  for (let at = 0; at < Math.max(zones.left.length, zones.right.length); at += 1) {
    const wide = zones.left[at]
    const narrow = zones.right[at]
    if (wide) { order.push(wide); x[wide] = 0 }
    if (narrow) { order.push(narrow); x[narrow] = WIDE }
  }
  return { order, x, ...(zones.removed?.length ? { removed: [...zones.removed] } : {}) }
}

/** A saved layout made safe: known blocks once each, columns on the grid; null when it is not one. */
export function sanitizeFreeLayout(raw: unknown, base: FreeLayout): FreeLayout | null {
  if (!raw || typeof raw !== 'object') return null
  const saved = raw as { order?: unknown; x?: unknown; group?: unknown; removed?: unknown; pinned?: unknown }
  if (!Array.isArray(saved.order)) return null
  const known = new Set(FREE_BLOCKS)
  const ids = (list: unknown[]) => [...new Set(list.filter((id): id is string => typeof id === 'string' && known.has(id)))]
  const removed = Array.isArray(saved.removed) ? ids(saved.removed) : []
  const order = ids(saved.order).filter((id) => !removed.includes(id))
  const columns = saved.x && typeof saved.x === 'object' ? saved.x as Record<string, unknown> : {}
  const groups = saved.group && typeof saved.group === 'object' ? saved.group as Record<string, unknown> : {}
  const pins = saved.pinned && typeof saved.pinned === 'object' ? saved.pinned as Record<string, unknown> : {}
  const x: Record<string, number> = {}
  const group: Record<string, number> = {}
  const pinned: Record<string, number> = {}
  for (const id of order) {
    const value = columns[id]
    x[id] = Math.max(0, Math.min(GRID - MIN_W, typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : base.x[id] ?? 0))
    const row = groups[id]
    if (isCard(id) && typeof row === 'number' && Number.isInteger(row) && row > 0) group[id] = row
    const top = pins[id]
    if (typeof top === 'number' && Number.isFinite(top) && top >= 0 && top < MAX_PIN_TOP) pinned[id] = Math.round(top)
  }
  return tidy({ order, x, ...(Object.keys(group).length ? { group } : {}), ...(removed.length ? { removed } : {}), ...(Object.keys(pinned).length ? { pinned } : {}) })
}

/**
 * The layout with every block it should show: the owner's hidden ones and those taken off left out, a block it does not have yet
 * (new, or shown again by the owner) joining after the block that comes before it in `base`.
 */
export function completeFree(layout: FreeLayout, hidden: readonly string[], base: FreeLayout): FreeLayout {
  const shown = FREE_BLOCKS.filter((id) => !hidden.includes(id) && !layout.removed?.includes(id))
  const order = layout.order.filter((id) => shown.includes(id))
  const x = { ...layout.x }
  for (const id of [...base.order, ...shown]) {
    if (!shown.includes(id) || order.includes(id)) continue
    const before = base.order.slice(0, Math.max(0, base.order.indexOf(id))).reverse().find((other) => order.includes(other))
    order.splice(before ? order.indexOf(before) + 1 : 0, 0, id)
    x[id] = base.x[id] ?? 0
  }
  return tidy({ ...layout, order, x })
}

/**
 * Only what the order holds: columns and groups of the blocks there; nothing empty. A pinned row of cards is pinned as a whole
 * (a card that joined it, shown again by the owner, stands with it).
 */
function tidy(layout: FreeLayout): FreeLayout {
  const order = layout.order
  const x = Object.fromEntries(order.map((id) => [id, layout.x[id] ?? 0]))
  const group = Object.fromEntries(order.filter((id) => isCard(id) && groupOf(layout, id) !== 0).map((id) => [id, groupOf(layout, id)]))
  const removed = layout.removed?.filter((id) => !order.includes(id)) ?? []
  const pinned: Record<string, number> = {}
  if (layout.pinned) {
    for (const unit of unitsOf({ order, group })) {
      const top = pinnedTop(layout, unit)
      if (top !== undefined) for (const id of unit.ids) pinned[id] = top
    }
  }
  return { order, x, ...(Object.keys(group).length ? { group } : {}), ...(removed.length ? { removed } : {}), ...(Object.keys(pinned).length ? { pinned } : {}) }
}

export interface FreePlace { id: string; x: number; w: number; y: number; h: number }

/**
 * Where each block stands: laid unit by unit in order, each at its columns as high as it goes without touching a unit laid before it.
 * A row's cards share its width and are as tall as the tallest. `single`: one column, in order.
 * A block that shows nothing now (no squad) takes no room.
 *
 * Pinned units are laid first, each at its own top (under another pinned one only where they would overlap: a block above it
 * grew). The others go round them: a unit before a pinned one in the order stands above it where it fits, under it where it does
 * not; a unit after it in the order stands under it (a block carried below a pinned one stays there, it does not jump into a gap
 * above it).
 */
export function packFree(layout: FreeLayout, heightOf: (id: string) => number, gap: number, single = false): FreePlace[] {
  const units = unitsOf(layout)
  const spans = units.map((unit) => unitSpan(layout, unit, single))
  const heights = units.map((unit) => Math.max(0, ...unit.ids.map((id) => Math.max(0, heightOf(id)))))
  const pins = units.map((unit) => pinnedTop(layout, unit))
  const tops: number[] = new Array<number>(units.length).fill(0)
  const placed: Array<{ x: number; w: number; y: number; h: number }> = []
  const across = (a: { x: number; w: number }, b: { x: number; w: number }) => a.x < b.x + b.w && b.x < a.x + a.w
  const clear = (top: number, h: number, others: readonly { y: number; h: number }[]) => others.every((other) => !(top < other.y + other.h + gap && other.y < top + h + gap))
  const pinnedFirst = units.map((_, at) => at).filter((at) => pins[at] !== undefined).sort((a, b) => pins[a]! - pins[b]! || a - b)
  for (const at of pinnedFirst) {
    const span = spans[at]!
    const h = heights[at]!
    let y = pins[at]!
    if (h > 0) {
      const others = placed.filter((other) => other.h > 0 && across(other, span))
      // under the pinned ones it would overlap, nearest first, until it overlaps none
      for (const top of [y, ...others.map((other) => other.y + other.h + gap)].filter((top) => top >= y).sort((a, b) => a - b)) {
        if (clear(top, h, others)) { y = top; break }
      }
    }
    tops[at] = y
    placed.push({ ...span, y, h })
  }
  units.forEach((_, at) => {
    if (pins[at] !== undefined) return
    const span = spans[at]!
    const h = heights[at]!
    const below = placed.filter((other) => other.h > 0 && across(other, span))
    // never above a pinned unit that comes before it in the order
    let floor = 0
    for (let before = 0; before < at; before += 1) {
      if (pins[before] !== undefined && heights[before]! > 0 && across(spans[before]!, span)) floor = Math.max(floor, tops[before]! + heights[before]! + gap)
    }
    const y = [floor, ...below.map((other) => other.y + other.h + gap)].filter((top) => top >= floor).sort((a, b) => a - b).find((top) => clear(top, h, below)) ?? floor
    tops[at] = y
    placed.push({ ...span, y, h })
  })
  const out: FreePlace[] = []
  units.forEach((unit, at) => {
    const { x, w } = spans[at]!
    unit.ids.forEach((id, index) => out.push({ id, x: x + (w / unit.ids.length) * index, w: w / unit.ids.length, y: tops[at]!, h: heights[at]! }))
  })
  return out
}

/** The height of the whole Overview. */
export const packedHeight = (places: readonly FreePlace[]) => places.reduce((most, place) => Math.max(most, place.y + place.h), 0)

const nextGroup = (layout: FreeLayout) => Math.max(0, ...Object.values(layout.group ?? {})) + 1

/**
 * `id` laid at `index` of the order (counted without it) and at column `x`. A card: into the row of `join` (a group), else into a row
 * of its own. The same object when nothing changes, `id` is pinned, or the move would break up or join a pinned row.
 */
export function moveFree(layout: FreeLayout, id: string, index: number, x: number, join?: number): FreeLayout {
  const from = layout.order.indexOf(id)
  if (from < 0 || isPinned(layout, id)) return layout
  const next = movedFree(layout, id, index, x, join)
  return pinsKept(layout, next) ? next : layout
}

/** Every pinned unit of `before` still there in `after`, with the same blocks. */
function pinsKept(before: FreeLayout, after: FreeLayout): boolean {
  if (!before.pinned) return true
  const rows = new Map(unitsOf(after).map((unit) => [unit.ids.join(), unit]))
  return unitsOf(before).every((unit) => pinnedTop(before, unit) === undefined || rows.has(unit.ids.join()))
}

function movedFree(layout: FreeLayout, id: string, index: number, x: number, join?: number): FreeLayout {
  const order = layout.order.filter((other) => other !== id)
  const to = Math.max(0, Math.min(order.length, index))
  order.splice(to, 0, id)
  const next: FreeLayout = { ...layout, order, x: { ...layout.x } }
  if (isCard(id)) {
    const group = { ...(layout.group ?? {}) }
    if (join !== undefined) {
      if (join === 0) delete group[id]
      else group[id] = join
    } else {
      // a row of its own: its own group unless it stands alone in its row already
      const mates = unitsOf(layout).find((unit) => unit.ids.includes(id))!.ids
      if (mates.length > 1 || unitsOf({ order, group }).find((unit) => unit.ids.includes(id))!.ids.length > 1) group[id] = nextGroup(layout)
    }
    next.group = group
  }
  // the column it was put at: the lane is chosen by it
  const unit = unitsOf(next).find((each) => each.ids.includes(id))!
  if (unit.ids[0] === id) next.x[id] = Math.max(0, Math.min(GRID - MIN_W, Math.round(x)))
  const clean = tidy(next)
  return sameFree(clean, layout) ? layout : clean
}


/**
 * The layout without `id`, off the Overview until it is added back or «Сбросить». A card leaves its row (the rest stays together,
 * at the left); a block's place is left empty and the blocks of its row to its right move left into it (`places`: where the blocks
 * stand now, on the full grid), the ones under it come up by themselves. A pinned block stays: its pin goes with it.
 */
export function removeFree(layout: FreeLayout, id: string, places: readonly FreePlace[] = []): FreeLayout {
  if (!layout.order.includes(id)) return layout
  const order = layout.order.filter((other) => other !== id)
  const x = { ...layout.x }
  const gone = places.find((place) => place.id === id)
  if (gone && !isCard(id)) {
    for (const place of places) {
      if (place.id === id || isCard(place.id) || isPinned(layout, place.id) || Math.abs(place.y - gone.y) >= 1 || place.x < gone.x + gone.w) continue
      x[place.id] = place.x - gone.w
    }
  }
  const pinned = layout.pinned && Object.fromEntries(Object.entries(layout.pinned).filter(([other]) => other !== id))
  // the next card of the row takes the row's column
  if (isCard(id)) {
    const row = unitsOf(layout).find((unit) => unit.ids.includes(id))!
    const heir = row.ids.find((other) => other !== id)
    if (heir && row.ids[0] === id) x[heir] = x[id] ?? 0
  }
  return tidy({ ...layout, order, x, pinned, removed: [...new Set([...(layout.removed ?? []), id])] })
}

/**
 * `id` pinned where it stands now (`places`: the layout's places): its unit keeps its top while the others move. It goes in the order
 * after the blocks above it, so that nothing moves when it is pinned (a block after it in the order stands under it).
 */
export function pinFree(layout: FreeLayout, id: string, places: readonly FreePlace[]): FreeLayout {
  const units = unitsOf(layout)
  const unit = units.find((each) => each.ids.includes(id))
  const place = places.find((each) => each.id === id)
  if (!unit || !place || pinnedTop(layout, unit) !== undefined) return layout
  const top = Math.max(0, Math.round(place.y))
  const pinned = { ...(layout.pinned ?? {}), ...Object.fromEntries(unit.ids.map((each) => [each, top])) }
  const spanOf = (each: string) => places.find((other) => other.id === each)
  const own = unit.ids.map(spanOf).filter((each): each is FreePlace => Boolean(each))
  const from = Math.min(...own.map((each) => each.x))
  const to = Math.max(...own.map((each) => each.x + each.w))
  // the last unit above it in its columns: it goes after that one
  let after = -1
  units.forEach((other, at) => {
    if (other === unit) return
    const parts = other.ids.map(spanOf).filter((each): each is FreePlace => Boolean(each))
    if (!parts.length || parts[0]!.h <= 0) return
    const across = parts.some((each) => each.x < to && from < each.x + each.w)
    if (across && parts[0]!.y < place.y) after = Math.max(after, at)
  })
  const at = units.indexOf(unit)
  if (after < at) return tidy({ ...layout, pinned })
  const rest = units.filter((other) => other !== unit)
  const index = rest.indexOf(units[after]!) + 1
  const order = [...rest.slice(0, index), unit, ...rest.slice(index)].flatMap((each) => each.ids)
  const moved = tidy({ ...layout, order, pinned })
  // moved next to another row of the same group the cards would join it: then it stays where it was in the order
  return unitsOf(moved).length === units.length ? moved : tidy({ ...layout, pinned })
}

/** `id` (its row of cards) free again. */
export function unpinFree(layout: FreeLayout, id: string): FreeLayout {
  const unit = unitsOf(layout).find((each) => each.ids.includes(id))
  if (!unit || !layout.pinned || pinnedTop(layout, unit) === undefined) return layout
  const pinned = Object.fromEntries(Object.entries(layout.pinned).filter(([other]) => !unit.ids.includes(other)))
  return tidy({ ...layout, pinned })
}

/** Blocks that can be added: taken off, and not hidden by the owner (owner, 20.11.2026: «добавь функцию добавить блоки»). */
export function addableBlocks(layout: FreeLayout, hidden: readonly string[]): string[] {
  return FREE_BLOCKS.filter((id) => !layout.order.includes(id) && !hidden.includes(id))
}

/**
 * `id` back on the Overview: a card into the first row of cards with room for it (fewer than four); otherwise laid last, at the column
 * where it stands highest, so that it moves none of the others.
 */
export function addFree(layout: FreeLayout, id: string, heightOf: (id: string) => number, gap: number, base: FreeLayout): FreeLayout {
  if (layout.order.includes(id)) return layout
  const removed = (layout.removed ?? []).filter((other) => other !== id)
  const without = { ...layout, ...(removed.length ? { removed } : { removed: undefined }) }
  if (isCard(id)) {
    // never into a pinned row: its cards would move to make room
    const row = unitsOf(layout).find((unit) => unit.row && unit.ids.length < 4 && pinnedTop(layout, unit) === undefined)
    if (row) {
      const order = [...layout.order]
      order.splice(order.indexOf(row.ids[row.ids.length - 1]!) + 1, 0, id)
      const group = groupOf(layout, row.ids[0]!)
      return tidy({ ...without, order, x: { ...layout.x, [id]: 0 }, group: { ...(layout.group ?? {}), ...(group ? { [id]: group } : {}) } })
    }
  }
  const order = [...layout.order, id]
  const group = isCard(id) ? { ...(layout.group ?? {}), [id]: nextGroup(layout) } : layout.group
  let best: { x: number; y: number } | null = null
  for (let x = 0; x + MIN_W <= GRID; x += SNAP) {
    const trial: FreeLayout = { ...without, order, group, x: { ...layout.x, [id]: x } }
    const place = packFree(trial, heightOf, gap).find((each) => each.id === id)!
    if (Math.abs(place.x - x) > 0.5 && !isCard(id)) continue
    if (!best || place.y < best.y - 0.5) best = { x, y: place.y }
  }
  return tidy({ ...without, order, group, x: { ...layout.x, [id]: best?.x ?? base.x[id] ?? 0 } })
}

export const sameFree = (a: FreeLayout, b: FreeLayout) => JSON.stringify(tidyKeyed(a)) === JSON.stringify(tidyKeyed(b))
const tidyKeyed = (layout: FreeLayout) => {
  const sorted = (record: Record<string, unknown> | undefined) => Object.fromEntries(Object.entries(record ?? {}).sort(([a], [b]) => a.localeCompare(b)))
  return [layout.order, sorted(layout.x), sorted(layout.group), [...(layout.removed ?? [])].sort(), sorted(layout.pinned)]
}

/** The player's own free layout, or null when they never moved a block since the free Overview came. */
export function loadFreeLayout(base: FreeLayout, storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): FreeLayout | null {
  try {
    const raw = storage?.getItem(FREE_LAYOUT_KEY)
    return raw ? sanitizeFreeLayout(JSON.parse(raw), base) : null
  } catch {
    return null
  }
}

export function saveFreeLayout(layout: FreeLayout | null, storage: Pick<Storage, 'setItem' | 'removeItem'> | undefined = globalThis.localStorage) {
  try {
    if (layout) storage?.setItem(FREE_LAYOUT_KEY, JSON.stringify(layout))
    else storage?.removeItem(FREE_LAYOUT_KEY)
  } catch { /* private mode or a full disk: the layout lives for this session only */ }
}
