import { useEffect } from 'react'
import { pageChanged } from './pageLayer'

/**
 * Each block of the page its own look, given once per block as CSS variables styles/theme-winter.css reads; blocks that come
 * later (another layout, another page) get theirs, and another scheme takes them away again.
 * - «Лёд»: its own piece of the thick ice (scripts/textures/ice_fracture.py): each block shows the ice from another place, so the
 *   cracks and chips fall differently on every block and no two start alike in their corner.
 */
const BLOCKS = '.content .panel, .content .stat-card'

const between = (from: number, to: number) => Math.round(from + Math.random() * (to - from))

function useEachBlock(mark: string, give: (block: HTMLElement) => void, names: readonly string[]) {
  useEffect(() => {
    const each = () => {
      for (const block of document.querySelectorAll<HTMLElement>(BLOCKS)) {
        // the blocks themselves, not the ones inside them
        if (block.dataset[mark] || block.parentElement?.closest('.panel, .stat-card')) continue
        give(block)
        block.dataset[mark] = '1'
      }
    }
    each()
    let pending = 0
    const observer = new MutationObserver((records) => { if (!pending && pageChanged(records)) pending = window.setTimeout(() => { pending = 0; each() }, 300) })
    observer.observe(document.querySelector('.content') ?? document.body, { childList: true, subtree: true })
    return () => {
      observer.disconnect()
      window.clearTimeout(pending)
      for (const block of document.querySelectorAll<HTMLElement>(`[data-${mark}]`)) {
        delete block.dataset[mark]
        for (const name of names) block.style.removeProperty(name)
      }
    }
  }, [mark, give, names])
}

/* --------------------------------------------------------------------------------------------------------------- «Лёд» */
const ICE = ['--ice-at'] as const
/** px: the side of the ice picture as the blocks show it (styles/theme-winter.css). */
const ICE_TILE = 1024

function ice(block: HTMLElement) {
  block.style.setProperty('--ice-at', `${-between(0, ICE_TILE - 1)}px ${-between(0, ICE_TILE - 1)}px`)
}

export function IcePatterns() {
  useEachBlock('ice', ice, ICE)
  return null
}
