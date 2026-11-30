import { useEffect, useState } from 'react'
import { Snowflake } from 'lucide-react'
import { uiText } from '../i18n/renderText'
import { WINTER_SNOW_EVENT, toggleWinterSnow, winterSnowMode } from './winter'

/**
 * «Снег» on or off, left of «Обычный / Стекло» in the scheme menu (owner, 26.11.2026: «У нас должна появиться кнопка
 * "Включить-выключить снег"… снег можно включить и в обычных режимах, которые оливы, мультикам, металл, тельняшка… А в
 * зимних режимах тоже можно включить-выключить»). Each scheme keeps its own (winter.ts): the winter ones snow from the
 * start, the others once it is on. Mounted with the scheme as its key, so another scheme starts from its own.
 */
export function WinterSnowToggle({ theme }: { theme: string }) {
  const [on, setOn] = useState(() => winterSnowMode(theme) !== 'off')
  useEffect(() => {
    const update = () => setOn(winterSnowMode(theme) !== 'off')
    window.addEventListener(WINTER_SNOW_EVENT, update)
    return () => window.removeEventListener(WINTER_SNOW_EVENT, update)
  }, [theme])
  return <button type="button" className={`winter-snow-toggle${on ? ' is-on' : ''}`} aria-pressed={on} title={uiText(on ? 'Выключить снег' : 'Включить снег')} onClick={() => toggleWinterSnow(theme)}>
    <Snowflake size={13} aria-hidden="true" />{uiText('Снег')}
  </button>
}
