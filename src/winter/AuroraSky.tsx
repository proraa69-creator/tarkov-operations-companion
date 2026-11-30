import { useEffect, useRef } from 'react'
import { isAppActive, onAppActivityChange } from '../app/appActivity'
import { AuroraRenderer } from './aurora'
import { backCovered, effectsLevel, glassStyle, noteFrame } from './effectsBudget'

/**
 * The resolution (a share of the window's CSS pixels) and the frames a second at each quality level (effectsBudget.ts). The
 * lights are soft and slow: a third of the resolution looks the same as half, at half the work.
 */
const LEVELS = [{ scale: 0.36, fps: 30 }, { scale: 0.3, fps: 20 }, { scale: 0.25, fps: 14 }] as const
/** In the glass style each frame makes the panes blur what is behind them again: fewer frames. */
const GLASS_FPS_CUT = 6

/**
 * The northern lights behind the page (aurora.ts): a canvas under everything, its light added to the sky («screen»), so the
 * page's own colours stay and the lights show between and through the blocks. `strength` 0–1 fades them (the hour of
 * «Смена дня и ночи»). Nothing is drawn while a map covers it.
 */
export function AuroraSky({ strength }: { strength: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const strengthRef = useRef(strength)
  useEffect(() => { strengthRef.current = strength }, [strength])

  useEffect(() => {
    const element = canvas.current
    if (!element) return
    const renderer = new AuroraRenderer(element)
    // the graphics context is let go only once the canvas has left the page (a remount keeps using it)
    const release = () => window.setTimeout(() => { if (!element.isConnected) renderer.dispose() }, 0)
    if (!renderer.ok) return release
    let frame = 0
    let last = 0
    let previous = 0
    let scale: number = LEVELS[0].scale
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const size = () => renderer.resize(window.innerWidth, window.innerHeight, scale)
    // the near curtain's bright lower border in the band of the page's heading, the lights rising from it over the top bar
    const base = () => 1 - Math.min(0.42, 150 / Math.max(400, window.innerHeight))
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw)
      if (previous) noteFrame(now - previous, now)
      previous = now
      const level = LEVELS[effectsLevel()]
      const fps = Math.max(8, level.fps - (glassStyle() ? GLASS_FPS_CUT : 0))
      if (last && now - last < 1000 / fps - 2) return
      // behind a map the lights are not seen; a scroll does not stop them (owner: «фризы… анимаций всех»)
      if (backCovered(now)) return
      const dt = last ? Math.min(0.15, (now - last) / 1000) : 0
      last = now
      if (level.scale !== scale) { scale = level.scale; size() }
      renderer.render(dt, base())
    }
    const sync = () => {
      const run = isAppActive() && strengthRef.current > 0.001 && !reduced?.matches
      if (run && !frame) { last = 0; previous = 0; frame = requestAnimationFrame(draw) }
      else if (!run && frame) { cancelAnimationFrame(frame); frame = 0 }
      if (!run && reduced?.matches) renderer.render(0, base(), 0.3)
    }
    size()
    renderer.render(0, base())
    sync()
    const off = onAppActivityChange(sync)
    const onResize = () => { size(); renderer.render(0, base()) }
    window.addEventListener('resize', onResize)
    const timer = window.setInterval(sync, 1000)
    return () => {
      off()
      window.clearInterval(timer)
      window.removeEventListener('resize', onResize)
      if (frame) cancelAnimationFrame(frame)
      release()
    }
  }, [])

  return <canvas ref={canvas} className="winter-aurora" style={{ opacity: Math.min(1, strength) }} aria-hidden="true" />
}
