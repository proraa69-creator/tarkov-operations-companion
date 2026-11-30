import { useEffect, useState } from 'react'

/**
 * What winter lays on the blocks or hangs over them — the snow on their tops and in their gaps, the icicles, the ice falling and
 * its water, the ice axe — is in the page's own layer (.content, isolated on the computer): over its blocks, under what the page
 * opens over them, a list, a menu, a card (owner, 27.11.2026: «если открывается окно, оно должно быть поверх всего. Но
 * единственное, если летит снег, то снег должен быть в приоритете поверх. Но не весь. Снег какой-то летит сзади и летит
 * спереди»). The near falling snow stays over the whole page, the far one under it (WinterLayer.tsx).
 */
export const PAGE_LAYER_CLASS = 'winter-on-page'

/** The box for them at the end of .content (it makes no box of its own); null until the page is there. */
export function usePageLayer() {
  const [layer, setLayer] = useState<HTMLElement | null>(null)
  useEffect(() => {
    let frame = 0
    let made: HTMLElement | null = null
    const find = () => {
      const page = document.querySelector('main.content')
      if (!page) { frame = requestAnimationFrame(find); return }
      made = document.createElement('div')
      made.className = PAGE_LAYER_CLASS
      // its crumbs and sprays move no blocks: the page's own motion (app/softMotion.ts, richMotion.ts) leaves them be
      made.setAttribute('data-motion-ignore', '')
      page.appendChild(made)
      setLayer(made)
    }
    find()
    return () => { cancelAnimationFrame(frame); made?.remove(); setLayer(null) }
  }, [])
  return layer
}

/** Whether changes seen in .content are the page's own, not only winter's things in its layer (a crumb, a spray). */
export function pageChanged(records: readonly MutationRecord[]) {
  return records.some((record) => {
    const at = record.target instanceof Element ? record.target : record.target.parentElement
    return !at?.closest(`.${PAGE_LAYER_CLASS}`)
  })
}
