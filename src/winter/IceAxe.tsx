import { useEffect, useRef, useState, type CSSProperties } from 'react'
import axeUrl from '../assets/textures/winter/ice-axe.webp'
import { hangingAxe, type AxeBox, type Hang } from './iceAxeBox'
import { pageChanged } from './pageLayer'

/**
 * «Лёд»: an ice axe driven into the ice of «Текущие задания», in the room to the right of the tasks (owner, 26.11.2026: «где у
 * нас текущие задания. И справа есть пространство. Вот там у нас лед. И сделай, как будто ледоруб воткнут в лед… Он там
 * торчит, там куски вокруг, ну, область обломанная от удара», then «ледоруб сделай из игры», then «вертикально он должен быть
 * вколочен…», then 27.11.2026: «повернуть со стороны игрока… будто он замахивается… зубилом, который вгрызается вперед, только
 * чуть-чуть под наклоном влево… сделай какие-то трещины»; 28.11.2026: «надо его развернуть… как в руке держишь и… заворачиваешь
 * кисть влево… чтобы ее левую сторону ледоруба было видно под углом… как будто ударили не прямо, а под углом влево»). The picture
 * (scripts/textures/ice_axe_front.py) is the game's Red Rebel seen by the one who swung it, turned about its handle (its side and
 * the bend of its handle seen, the pick gone into the ice to the left), its own maps making it metal (28.11.2026: «реалистичные
 * текстуры должны быть»): its pick in the ice, its head at the ice with the cracks of the blow round it, its grip coming
 * down towards the eye a little to the left, its shadow on the ice; nothing else by it (the ice screw and its carabiner
 * gone, owner 30.11.2026: «убрать страховку рядом»). It stands where the block has room beside the tasks'
 * names and arrows, as large as fits, and fades away while there is none (a task's card opened across the block, a narrow block, long names). It lies over the
 * block (it stands out of the ice), never over its text, and lets every click through.
 *
 * Tied to the block (owner, 26.11.2026: «я перенес приложение с одного экрана на другой, и у меня ледоруб сместился в сторону…
 * При переносе, при складывании, раскладывании он должен оставаться на одном и том же месте»): its place is kept from the block's
 * corner and the browser holds it there (CSS anchor positioning, winterEffects.css) in every frame, whatever moves the block.
 * Kept in page coordinates before, it stayed behind when the page went on moving after the last look: on the other monitor's zoom
 * (uiScale.ts) the blocks slide to their places for a second or two after the window's last resize.
 *
 * Where it hangs (owner, 26.11.2026: «сделай его чуть ниже, чтобы он был поверх следующего окна, то есть поверх оружейника. Ручка
 * торчала», then his picture: «в таком положении он должен быть всегда»): its head at the first task's first line (as if the list
 * were not scrolled), its grip down past the block's lower edge, its end a little onto the top of the block under it.
 */
const PANEL = '.content .panel.current-tasks'
/** The block the axe is tied to (winterEffects.css gives it the anchor's name). */
const ANCHOR = 'data-winter-ice-axe'
/** px kept clear of the tasks' text, and of the block's edges and buttons. */
const GAP = 18
const EDGE = 10
/**
 * px the grip's end hangs past the block's lower edge: across the gap between the blocks (14–16 px) and a little onto the top of
 * the one under it, as in the owner's picture. From this block alone, so nothing else moving (the blocks under it slide to their
 * places after a change) can shift it.
 */
const OVERHANG = 28

/** The browser can tie a picture to a block (Chromium 125+: the app's Electron); otherwise it keeps page coordinates. */
const tiesToBlock = () => typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('anchor-name', '--winter-ice-axe')

/** The lines of text under `root` (their boxes on screen, the text they are in), but those inside `skip`. */
function textLines(root: Element, range: Range, skip?: string) {
  const lines: Array<{ rect: DOMRect; node: Node }> = []
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent?.trim() || (skip && node.parentElement?.closest(skip))) continue
    range.selectNodeContents(node)
    for (const rect of range.getClientRects()) if (rect.width > 0) lines.push({ rect, node })
  }
  return lines
}

/** px the elements between `from` and `root` are scrolled by: where a line would be were the list not scrolled. */
function scrolledBy(from: Element | null, root: Element) {
  let by = 0
  for (let el = from; el && el !== root; el = el.parentElement) by += el.scrollTop
  return by
}

/**
 * Where the axe hangs in the tasks' block: the column right of every line of the tasks' text and left of their rows' arrows, its
 * head at the first task's first line, the end of its grip past the block's lower edge, a little onto the block under it.
 */
function hangIn(panel: HTMLElement): Hang | null {
  const body = panel.querySelector<HTMLElement>('.panel-body')
  const range = document.createRange()
  if (!body || typeof range.getClientRects !== 'function') return null
  const box = panel.getBoundingClientRect()
  const bodyBox = body.getBoundingClientRect()
  // the «Ещё N заданий» button is across the block: the axe's grip goes over it
  const lines = textLines(body, range, '.current-tasks-toggle')
  if (!lines.length) return null
  const left = Math.max(bodyBox.left, ...lines.map(({ rect }) => rect.right)) + GAP
  let right = box.right - EDGE
  for (const icon of body.querySelectorAll('svg')) {
    const rect = icon.getBoundingClientRect()
    if (rect.width > 0 && rect.left >= left - GAP && !icon.closest('.current-tasks-toggle')) right = Math.min(right, rect.left - GAP / 2)
  }
  const first = lines.reduce((top, line) => (line.rect.top < top.rect.top ? line : top))
  const head = first.rect.top + scrolledBy(first.node.parentElement, body)
  return { left, right, head, end: box.bottom + OVERHANG }
}

interface Shown extends AxeBox { shown: boolean }

export function IceAxe() {
  const layer = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState<Shown | null>(null)

  useEffect(() => {
    const host = layer.current
    if (!host) return
    const tied = tiesToBlock()
    let watched: HTMLElement | null = null
    let pending = 0
    const soon = () => { if (!pending) pending = window.setTimeout(() => { pending = 0; place() }, 250) }
    const sizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(soon)
    const place = () => {
      const panel = document.querySelector<HTMLElement>(PANEL)
      if (panel !== watched) {
        if (watched) { sizes?.unobserve(watched); watched.removeAttribute(ANCHOR) }
        if (panel) { sizes?.observe(panel); panel.setAttribute(ANCHOR, '') }
        watched = panel
      }
      const hang = panel ? hangIn(panel) : null
      const fit = hang ? hangingAxe(hang) : null
      if (!fit) {
        setBox((current) => current?.shown ? { ...current, shown: false } : current)
        return
      }
      // from the block's corner, the browser keeping it there as the block moves; or in the layer's own coordinates (it scrolls
      // with the page, the picture with it)
      const origin = (tied ? panel! : host).getBoundingClientRect()
      const axe = { left: Math.round(fit.left - origin.left), top: Math.round(fit.top - origin.top), width: Math.round(fit.width), height: Math.round(fit.height) }
      const next: Shown = { ...axe, shown: true }
      setBox((current) => current && current.shown && current.left === next.left && current.top === next.top && current.width === next.width && current.height === next.height ? current : next)
    }
    const first = requestAnimationFrame(place)
    // the page changed (tasks, a card opened, the layout, another page), the block resized, the window resized
    // only what changes in the tasks' block, or the block itself coming or going (a clock ticking elsewhere is nothing to it)
    const observer = new MutationObserver((records) => {
      if (!watched || !watched.isConnected || records.some((record) => watched!.contains(record.target))) soon()
      else if (pageChanged(records) && records.some((record) => record.type === 'childList' && [...record.addedNodes].some((node) => node instanceof Element && (node.matches(PANEL) || !!node.querySelector(PANEL))))) soon()
    })
    observer.observe(document.querySelector('.content') ?? document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] })
    window.addEventListener('resize', soon)
    void document.fonts?.ready.then(soon)
    return () => {
      cancelAnimationFrame(first)
      window.clearTimeout(pending)
      observer.disconnect()
      sizes?.disconnect()
      window.removeEventListener('resize', soon)
      watched?.removeAttribute(ANCHOR)
    }
  }, [])

  const place = (one: AxeBox) => ({ '--axe-x': `${one.left}px`, '--axe-y': `${one.top}px`, width: one.width, height: one.height } as CSSProperties)
  const shown = box?.shown ? ' is-shown' : ''
  return <div ref={layer} className="winter-ice-axe-layer" aria-hidden="true">
    {box && <img className={`winter-ice-axe${shown}`} src={axeUrl} alt="" draggable={false} decoding="async" style={place(box)} />}
  </div>
}
