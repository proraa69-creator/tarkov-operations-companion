/**
 * «Анимации» in Settings → Данные (report 273, a player: «у меня все анимации дерганные… у друга плавно… сделать функцию
 * включения выключения анимаций»). The app's motion no longer follows Windows' «Эффекты анимации» (the PC optimizer's
 * «Визуальные эффекты Windows — на быстродействие» turns those off, and Chromium then asked every page to cut its motion: the
 * blocks popped in instead of gliding). On by default; off is the player's own choice, kept on this PC (window-prefs.json):
 * - at a start the main process tells Chromium (electron/main.ts: force-prefers-no-reduced-motion / force-prefers-reduced-motion);
 * - in the open window `data-motion-off` on the root stops every CSS animation and transition at once (styles/motionOff.css)
 *   and the app's own motion (shared/motion.ts canAnimate).
 */
import '../styles/motionOff.css'

export const MOTION_OFF_ATTRIBUTE = 'data-motion-off'

export function applyMotionPreference(on: boolean) {
  if (typeof document === 'undefined') return
  document.documentElement.toggleAttribute(MOTION_OFF_ATTRIBUTE, !on)
}

/** The saved choice, on the PC app; the phone and the site keep their motion. */
export function loadMotionPreference() {
  const api = typeof window === 'undefined' ? undefined : window.tarkovDesktop
  if (!api?.windowPrefs) return
  void api.windowPrefs().then((prefs) => applyMotionPreference(prefs.motion !== false)).catch(() => {})
}
