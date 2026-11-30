import { useEffect, useRef } from 'react'
import { isAppActive, onAppActivityChange } from '../../app/appActivity'
import type { IcicleLook } from '../winter'
import { IcicleEngine } from './engine'

/** The icicles' two canvases (engine.ts): the hanging ones under the top bar, the falling ice over the window. */
export function IcicleLayer({ look, drips, glow, thaw }: { look: IcicleLook; drips: boolean; glow?: readonly [number, number, number]; thaw?: boolean }) {
  const still = useRef<HTMLCanvasElement>(null)
  const moving = useRef<HTMLCanvasElement>(null)
  const engine = useRef<IcicleEngine | null>(null)
  const glowKey = glow?.join() ?? ''

  useEffect(() => {
    if (!still.current || !moving.current) return
    const made = new IcicleEngine(still.current, moving.current, { look, drips, glow, thaw })
    engine.current = made
    // the dev server: the engine at hand in the console
    if (import.meta.env.DEV) (window as Window & { __raidosIcicles?: IcicleEngine }).__raidosIcicles = made
    made.setActive(isAppActive())
    const off = onAppActivityChange((active) => made.setActive(active))
    return () => { off(); made.dispose(); engine.current = null }
    // the engine is made once; later changes go through update()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    engine.current?.update({ look, drips, glow, thaw })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [look, drips, glowKey, thaw])

  return <>
    <canvas ref={still} className="winter-icicles" aria-hidden="true" />
    <canvas ref={moving} className="winter-ice-fall" aria-hidden="true" />
  </>
}
