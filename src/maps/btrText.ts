import { uiText } from '../i18n/renderText'
import { formatCountdown } from '../restock/restock'
import { btrMapData, type BtrNow } from './btrTracker'

/** A stop's name in the app's language. */
function stopName(mapId: string | undefined, id: string, locale: string) {
  const stop = btrMapData(mapId)?.stops[id]
  return stop ? (locale === 'en' ? stop.en : stop.ru) : id
}

/** The line's words for the BTR now. */
export function btrLineText(state: BtrNow, mapId: string | undefined, now: number, locale: string): string | null {
  const name = (id: string) => stopName(mapId, id, locale)
  const span = (from: number, to: number) => from <= now ? `${uiText('до')} ${formatCountdown(to - now)}` : `${formatCountdown(from - now)}–${formatCountdown(to - now)}`
  switch (state.kind) {
    case 'none': return null
    case 'waiting': return now < state.from ? `${uiText('БТР выедет через')} ${span(state.from, state.to)}` : `${uiText('БТР выезжает')} · ${span(state.from, state.to)}`
    case 'unknown': return state.last ? `${uiText('С отъезда БТР')}: ${formatCountdown(now - state.last)}` : uiText('БТР на карте')
    case 'stop': return `${state.sure ? '' : '≈ '}${uiText('БТР стоит')}: ${name(state.stop)} · ${uiText('отъезд')} ${span(state.departFrom, state.departTo)}`
    case 'road': return `${state.sure ? '' : '≈ '}${uiText('БТР едет к')} ${name(state.to)} · ${formatCountdown(state.arrive - now)}`
  }
}

