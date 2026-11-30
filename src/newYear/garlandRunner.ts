import { GarlandPainter, type GarlandSurface, type MenuRects } from './garlandPaint'
import { framePacer, type GarlandState } from './lights'
import type { RunnerClock } from './treeRunner'

/**
 * What runs the garlands, told by messages (GarlandOverlay.tsx measures the page): in their own thread (garlandWorker.ts)
 * wherever the browser can hand canvases over, so the bulbs blink evenly whatever the page is busy with (owner, 26.11.2026:
 * «фризы снега и анимаций всех. Сделай, чтобы все было плавно»); on the page itself otherwise. About 60 frames a second,
 * evenly spaced on any screen, while something moves (lit bulbs, a hovered button's lights); none while the app is behind
 * the game; one frame for a change when nothing moves.
 */
export type GarlandToRunner =
  | { type: 'init'; header: GarlandSurface; menu: GarlandSurface; dpr: number; state: GarlandState; running: boolean; timeOrigin: number }
  /** The top bar's width (CSS px) and where along it the remote hangs. */
  | { type: 'header'; width: number; remoteX: number }
  /** The menu and its chosen button; null: no chosen button (the menu's canvas is hidden). */
  | { type: 'menu'; rects: MenuRects | null }
  | { type: 'dpr'; dpr: number }
  | { type: 'state'; state: GarlandState }
  /** The app in front (not the game). */
  | { type: 'running'; running: boolean }
  | { type: 'glass-add'; id: number; surface: GarlandSurface; width: number; height: number; seed: number }
  | { type: 'glass-enter'; id: number }
  | { type: 'glass-leave'; id: number }
  | { type: 'glass-drop'; id: number }
  | { type: 'dispose' }

export function createGarlandRunner(clock: RunnerClock) {
  const painter = new GarlandPainter()
  let running = false
  let ready = false
  let frame = 0
  let offset = 0
  let pace = framePacer(60)
  let slow = false
  let cost = 0
  const pageNow = (now = clock.now()) => now + offset
  const draw = (now: number) => {
    const started = clock.now()
    painter.draw(now)
    // drawing taking long (a weak PC): half the frames from then on
    cost = cost * 0.9 + (clock.now() - started) * 0.1
    if (cost > 8 && !slow) { slow = true; pace = framePacer(30) }
  }
  const loop = (now: number) => {
    frame = 0
    if (!running) return
    if (pace(now)) draw(pageNow(now))
    if (painter.moving()) frame = clock.frame(loop)
  }
  const start = () => { if (!frame && ready && running && painter.moving()) frame = clock.frame(loop) }
  /** A change: drawn now when no frames run, then frames if something moves. */
  const changed = () => {
    if (!ready) return
    if (!frame) draw(pageNow())
    start()
  }

  return (message: GarlandToRunner) => {
    switch (message.type) {
      case 'init':
        offset = clock.timeOrigin - message.timeOrigin
        painter.setDpr(message.dpr)
        painter.setState(message.state)
        painter.setHeaderSurface(message.header)
        painter.setMenuSurface(message.menu)
        running = message.running
        ready = true
        break
      case 'header':
        // the header's canvas came with init; only its width and the remote's place change
        painter.setHeader(message.width, message.remoteX)
        changed()
        break
      case 'menu':
        painter.setMenu(message.rects)
        changed()
        break
      case 'dpr':
        painter.setDpr(message.dpr)
        changed()
        break
      case 'state':
        painter.setState(message.state)
        changed()
        break
      case 'running':
        running = message.running
        if (!running && frame) { clock.cancel(frame); frame = 0 }
        if (running) changed()
        break
      case 'glass-add':
        painter.addGlass(message.id, message.surface, message.width, message.height, message.seed, pageNow())
        changed()
        break
      case 'glass-enter':
        painter.enterGlass(message.id, pageNow())
        changed()
        break
      case 'glass-leave':
        painter.leaveGlass(message.id, pageNow())
        changed()
        break
      case 'glass-drop':
        painter.dropGlass(message.id)
        break
      case 'dispose':
        if (frame) clock.cancel(frame)
        frame = 0
        ready = false
        break
    }
  }
}
