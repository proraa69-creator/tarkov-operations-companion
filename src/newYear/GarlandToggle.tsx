import { Lightbulb } from 'lucide-react'
import { uiText } from '../i18n/renderText'
import { toggleGarlandShown, useGarlandShown, useNewYearSeason } from './newYear'

/**
 * «Гирлянда» on or off, beside «Снег» in the scheme menu (owner, 01.12.2026: «в настройках выбора цветовой схемы, там где
 * кнопка снег, добавь кнопку включить выключить герлянду, если выключить то она исчезает»). Off: the garland and its remote
 * are gone from the window, not only dark (the remote's own button only puts the lights out). Kept on this PC; only in the
 * New Year season, when there is a garland.
 */
export function GarlandToggle() {
  const season = useNewYearSeason()
  const on = useGarlandShown()
  if (!season) return null
  return <button type="button" className={`winter-snow-toggle garland-toggle${on ? ' is-on' : ''}`} aria-pressed={on} title={uiText(on ? 'Выключить гирлянду' : 'Включить гирлянду')} onClick={toggleGarlandShown}>
    <Lightbulb size={13} aria-hidden="true" />{uiText('Гирлянда')}
  </button>
}
