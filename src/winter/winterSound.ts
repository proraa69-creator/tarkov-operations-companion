import { uiSoundVolume } from '../shared/uiSound'

/**
 * «Звуки темы» (owner, 26.11.2026: «добавь кнопку "Включить-выключить звуки тем". Именно в зимней теме… где у нас надпись "Зима"…
 * По умолчанию он будет включен»): one switch for the winter's own sounds, the icicles' (icicles/sound.ts), on until switched
 * off; the level is Settings → «Громкость щелчков» (0: silence). No wind: the gusts are seen, not heard (owner, 27.11.2026:
 * «звук мы убираем. Он сильно мешает»).
 */
const KEY = 'raidos-winter-sounds'
export const WINTER_SOUNDS_EVENT = 'raidos-winter-sounds'

export function themeSoundsOn() {
  try { return localStorage.getItem(KEY) !== 'off' } catch { return true }
}

export function setThemeSounds(on: boolean) {
  try { localStorage.setItem(KEY, on ? 'on' : 'off') } catch { /* storage unavailable */ }
  window.dispatchEvent(new Event(WINTER_SOUNDS_EVENT))
}

let context: AudioContext | null = null

/** The winter's sound, when it may sound: the switch on, a level set, a browser that plays; null otherwise. */
export function winterAudio() {
  const volume = uiSoundVolume()
  if (!themeSoundsOn() || volume <= 0 || typeof window === 'undefined' || typeof window.AudioContext !== 'function') return null
  try {
    context ??= new AudioContext()
    if (context.state === 'suspended') void context.resume()
    return { ctx: context, volume }
  } catch {
    return null
  }
}
