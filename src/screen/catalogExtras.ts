import { useEffect, useState } from 'react'
import { gearStatsIndex } from '../data/gearStats'
import { tarkovJson } from '../data/tarkovApi'
import { mirrorMode } from '../data/tarkovDataset'
import type { GearStats, RaidMode } from '../domain/types'
import { foodStatsIndex, type FoodStats } from './tierLists'

/**
 * Gear stats when the catalog came without them (a server that does not send `Item.gear`, or not yet the plates and the
 * helmets' visors): the mode's items file through the data gateway, shared with the other pages that read it.
 */
export function useCatalogExtras(mode: RaidMode, needed: boolean) {
  const [extras, setExtras] = useState<{ mode: RaidMode; gear: Map<string, GearStats>; food: Map<string, FoodStats> } | null>(null)
  // The mode whose items file did not load (another mode's failure says nothing about this one).
  const [failedMode, setFailedMode] = useState<RaidMode | null>(null)
  useEffect(() => {
    if (!needed || extras?.mode === mode) return
    let alive = true
    void tarkovJson(`${mirrorMode(mode)}/items`)
      .then((root) => {
        const data = (root as { data?: unknown })?.data ?? root
        if (alive) setExtras({ mode, gear: gearStatsIndex(data), food: foodStatsIndex(data) })
      })
      .catch(() => { if (alive) setFailedMode(mode) })
    return () => { alive = false }
  }, [mode, needed, extras?.mode])
  return { extras: extras?.mode === mode ? extras : null, failed: failedMode === mode }
}
