import { useEffect, useState } from 'react'
import { Volume2, VolumeX } from 'lucide-react'
import { uiText } from '../i18n/renderText'
import { WINTER_SOUNDS_EVENT, setThemeSounds, themeSoundsOn } from './winterSound'

/**
 * «Звуки темы» on or off: a small switch on the line «Зима» of the scheme menu (owner, 26.11.2026: «где у нас надпись "Зима", и
 * там маленькая кнопочка, такой переключатель, "Включить-выключить звуки темы". Это звуки будут ветра и сосулек. По умолчанию он
 * будет включен»).
 */
export function WinterSoundToggle() {
  const [on, setOn] = useState(themeSoundsOn)
  useEffect(() => {
    const update = () => setOn(themeSoundsOn())
    window.addEventListener(WINTER_SOUNDS_EVENT, update)
    return () => window.removeEventListener(WINTER_SOUNDS_EVENT, update)
  }, [])
  return <button type="button" role="switch" aria-checked={on} className={`winter-sound-toggle${on ? ' is-on' : ''}`}
    title={uiText(on ? 'Выключить звуки темы' : 'Включить звуки темы')} onClick={() => setThemeSounds(!on)}>
    {on ? <Volume2 size={12} aria-hidden="true" /> : <VolumeX size={12} aria-hidden="true" />}<span>{uiText('Звуки')}</span><i aria-hidden="true" />
  </button>
}
