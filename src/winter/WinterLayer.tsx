import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { AuroraSky } from './AuroraSky'
import { SnowFall } from './SnowFall'
import { IcicleLayer } from './icicles/IcicleLayer'
import { IcicleBonus } from './IcicleBonus'
import { SnowDrifts } from './SnowDrifts'
import { IcePatterns } from './BlockPatterns'
import { IceAxe } from './IceAxe'
import { WINTER_PREVIEW_EVENT, WINTER_SNOW_EVENT, isWinterSeason, nightAmount, winterScene } from './winter'
import { dayNightHour } from '../theme/dayNight'
import { usePageLayer } from './pageLayer'
import '../styles/winterEffects.css'

/** The scheme on screen: the root's `data-theme` (none is the olive «tarkov»), followed as it changes. */
function useShownTheme() {
  const read = () => document.documentElement.getAttribute('data-theme') ?? 'tarkov'
  const [theme, setTheme] = useState(read)
  useEffect(() => {
    const observer = new MutationObserver(() => setTheme(read()))
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => observer.disconnect()
  }, [])
  return theme
}

/** The hour of «Смена дня и ночи» (or the test build's preview of another), looked at every half minute. */
function useHour() {
  const [hour, setHour] = useState(dayNightHour)
  useEffect(() => {
    const update = () => setHour(dayNightHour())
    const timer = window.setInterval(update, 30_000)
    window.addEventListener(WINTER_PREVIEW_EVENT, update)
    return () => { window.clearInterval(timer); window.removeEventListener(WINTER_PREVIEW_EVENT, update) }
  }, [])
  return hour
}

/** A new choice of «Снег всегда / Снег днём / Без снега» (winter.ts) shows at once. */
function useSnowChoice() {
  const [, setTick] = useState(0)
  useEffect(() => {
    const update = () => setTick((tick) => tick + 1)
    window.addEventListener(WINTER_SNOW_EVENT, update)
    return () => window.removeEventListener(WINTER_SNOW_EVENT, update)
  }, [])
}

/**
 * Everything winter puts over and under the page (winter.ts says what, when): the northern lights, the snow, the icicles
 * that break off, the ice axe in the ice. Desktop only: the phone keeps the colours of the schemes.
 */
export function WinterLayer() {
  const theme = useShownTheme()
  const hour = useHour()
  useSnowChoice()
  const page = usePageLayer()
  const scene = winterScene(theme, hour, isWinterSeason())
  // the map stays one piece of the page under the snow and the ice, as before (its own layers, Leaflet's 400 and up, inside it)
  const shown = !!scene
  useEffect(() => {
    if (!shown) return
    document.documentElement.setAttribute('data-winter-page', '')
    return () => document.documentElement.removeAttribute('data-winter-page')
  }, [shown])
  if (!scene) return null
  // the light on the ice: the green of the lights at night, cold white by day; in five steps, as each new light paints every
  // icicle again
  const night = Math.round(nightAmount(hour) * 4) / 4
  const glow = theme === 'daynight'
    ? ([Math.round(220 - 110 * night), Math.round(236 + 19 * night), Math.round(255 - 65 * night)] as const)
    : undefined
  return <>
    {/* the night of «Смена дня и ночи» is the sky of «Северное сияние»: its dark, its horizon, its stars */}
    {(scene.nightSky ?? 0) > 0.01 && <div className="winter-night-sky" style={{ opacity: Math.min(1, scene.nightSky!) }} aria-hidden="true" />}
    {scene.aurora > 0 && <AuroraSky strength={scene.aurora} />}
    {scene.snow !== 'none' && <SnowFall key={scene.snow} kind={scene.snow} />}
    {scene.icicles && <IcicleBonus />}
    {/* «Лёд»: every block its own piece of the thick ice */}
    {scene.ice && <IcePatterns />}
    {/* in the page's own layer, under what it opens (pageLayer.ts): the snow that has fallen on the blocks (it stays while the
        snow pauses), the icicles and their ice, the ice axe driven into «Текущие задания» */}
    {page && createPortal(<>
      {scene.drifts && <SnowDrifts kind={scene.snow} />}
      {scene.icicles && <IcicleLayer look={scene.icicles} drips={scene.drips} glow={glow} thaw={scene.thaw} />}
      {scene.ice && <IceAxe />}
    </>, page)}
  </>
}
