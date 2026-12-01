/**
 * The mouse's side buttons never page the app back or forward (report 277: «при использовании кнопки… Alt + боковая кнопка мыши…
 * помимо фокуса происходит смена вкладки»). Chromium takes the side buttons for the history's «back» and «forward», so a player
 * who binds «Переход в приложение» (or the item key) to one of them got the page before. The buttons stay free for the app's own
 * keys: only the page change is stopped.
 */
const SIDE_BUTTONS = new Set([3, 4])

export function installNoMouseHistory(target: Pick<Window, 'addEventListener' | 'removeEventListener'> = window) {
  const stop = (event: MouseEvent) => { if (SIDE_BUTTONS.has(event.button)) event.preventDefault() }
  for (const type of ['mousedown', 'mouseup', 'auxclick'] as const) target.addEventListener(type, stop as EventListener, { capture: true })
  return () => { for (const type of ['mousedown', 'mouseup', 'auxclick'] as const) target.removeEventListener(type, stop as EventListener, { capture: true }) }
}
