// First: the desktop app's Content-Security-Policy is in place before any other module of the app runs.
import './app/contentSecurityPolicy'
import React from 'react'
import ReactDOM from 'react-dom/client'
import { unstable_HistoryRouter as HistoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import 'leaflet/dist/leaflet.css'
import './styles/global.css'
import './styles/pages.css'
import './styles/theme-gear.css'
import './styles/theme-bloodmoon.css'
import './styles/theme-winter.css'
import './styles/style-glass.css'
import './styles/style-glass-cloth.css'
import './styles/mobile.css'
import './styles/themeMotion.css'
import './styles/theme-daynight.css'
import { App } from './app/App'
import { createPageTransitionHistory, markViewTransitions } from './app/pageTransitionHistory'
import { AppStateProvider } from './state/AppState'
import { DataProvider } from './data/DataProvider'
import { LocaleProvider, savedLanguage } from './i18n/LocaleProvider'
import { setRenderLanguage, uiText } from './i18n/renderText'
import { isTargetLanguage } from './i18n/languages'
import { loadTargetTable } from './i18n/targetText'
import { STYLE_CHANGED_EVENT, applyAppearance, clearRemovedAppearanceSettings, currentStyle } from './theme/theme'
import { installLayoutAttributes, isNative } from './platform'
import { installSoftMotion } from './app/softMotion'
import { installRichMotion } from './app/richMotion'
import { loadMotionPreference } from './app/motionPreference'
import { installNoMouseHistory } from './app/noMouseHistory'
import { installNoPageZoom } from './mobile/noPageZoom'
import { installTarkovFetchGuard } from './data/tarkovApi'
import { purgeLegacyPlaintextCaches } from './data/gameDataCache'
import { appSessionStarted } from './overview/infoCardClock'
import { isBenignWindowError } from './app/windowErrors'
import { installNativeConfirm } from './app/nativeConfirm'
import { removeStartupIntro } from './startup/startupIntro'
import { applyFontSize } from './theme/fontSize'
import './styles/windowActions.css'

// The app's code runs: from here on its own errors show its own screen (below), not the one of public/startup-intro.js.
;(window as Window & { __raidosAppStarted?: boolean }).__raidosAppStarted = true

/**
 * The texts of the screen below, in the language saved on this device: English at once for every language but Russian, then
 * the language's own once its phrase file is there (src/i18n/targetText.ts).
 */
const STARTUP_ERROR_TEXT = {
  title: 'Приложение не смогло запуститься',
  body: 'Мы поймали ошибку вместо пустого экрана. Нажмите восстановление запуска: приложение очистит повреждённый интерфейсный кэш и перезагрузится.',
  recover: 'Восстановить запуск',
  reload: 'Перезагрузить',
}

function showStartupError(error: unknown) {
  removeStartupIntro()
  const root = document.getElementById('root')
  if (!root) return
  const language = savedLanguage()
  setRenderLanguage(language)
  const message = error instanceof Error ? error.message : String(error ?? uiText('Неизвестная ошибка'))
  root.innerHTML = `
    <div class="startup-recovery">
      <section class="startup-recovery-card">
        <div class="eyebrow">RAID OS</div>
        <h1></h1>
        <p></p>
        <pre></pre>
        <div class="startup-recovery-actions">
          <button type="button" data-action="recover"></button>
          <button type="button" data-action="reload"></button>
        </div>
      </section>
    </div>`
  const fill = () => {
    root.querySelector('h1')!.textContent = uiText(STARTUP_ERROR_TEXT.title)
    root.querySelector('p')!.textContent = uiText(STARTUP_ERROR_TEXT.body)
    root.querySelector('[data-action="recover"]')!.textContent = uiText(STARTUP_ERROR_TEXT.recover)
    root.querySelector('[data-action="reload"]')!.textContent = uiText(STARTUP_ERROR_TEXT.reload)
  }
  fill()
  if (isTargetLanguage(language)) void loadTargetTable(language).then(fill).catch(() => { /* stays English */ })
  root.querySelector('pre')!.textContent = message
  root.querySelector('[data-action="recover"]')?.addEventListener('click', () => {
    try {
      localStorage.removeItem('tarkov-operations-ui-v2')
      sessionStorage.clear()
    } catch { /* storage unavailable: reload anyway */ }
    location.reload()
  })
  root.querySelector('[data-action="reload"]')?.addEventListener('click', () => location.reload())
}

/**
 * The recovery screen is for a start that failed: nothing of the app drawn yet. Once the app is on screen, a stray error
 * of a script or a promise never replaces it (React's errors go to the app's error boundary); it is only logged.
 */
function onWindowError(error: unknown) {
  if (isBenignWindowError(error)) return
  const root = document.getElementById('root')
  if (root && root.childElementCount > 0) {
    console.error('[raidos] uncaught error after start', error)
    return
  }
  showStartupError(error)
}

window.addEventListener('error', (event) => {
  if (isBenignWindowError(event.error ?? event.message)) { event.preventDefault(); return }
  onWindowError(event.error ?? event.message)
})
window.addEventListener('unhandledrejection', (event) => onWindowError(event.reason))

// Players' app: tarkov.dev only through our server with a subscription; no plaintext game data left from older versions
// (docs/subscription-protection.md). Both are no-ops in the owner's app and in development.
installTarkovFetchGuard()
// this run of the app begins now: a raid that ended before it shows its date in «Время в Таркове» (overview/infoCardClock.ts)
appSessionStarted()
void purgeLegacyPlaintextCaches()
installLayoutAttributes()
// Soft presses and gliding blocks on the phone; off with SOFT_MOTION = false in src/app/softMotion.ts (owner, 12.11.2026).
installSoftMotion()
// The PC app in motion: pages, numbers, charts, the menu's highlight; off with RICH_MOTION = false in src/app/richMotion.ts
// (owner, 18.11.2026).
installRichMotion()
// «Анимации» in the settings (report 273): the PC app's saved choice; off stops every animation at once.
loadMotionPreference()
// The mouse's side buttons do not page the app back (report 277: a key bound to one switched the tab).
installNoMouseHistory()
// Desktop app: confirm() through the main process, so the window still takes typed keys after it (src/app/nativeConfirm.ts).
installNativeConfirm()
// Android / iPhone app: an accidental double tap or pinch never zooms the whole interface out of the screen.
if (isNative()) installNoPageZoom()
applyAppearance()
clearRemovedAppearanceSettings()
// «Размер шрифта» before the first paint (src/theme/fontSize.ts)
applyFontSize()
// a style picked on another device arrives as a stored value and this event: shown here too
window.addEventListener(STYLE_CHANGED_EVENT, () => {
  if ((document.documentElement.getAttribute('data-style') ?? 'plain') !== (currentStyle() === 'glass' ? 'glass' : 'plain')) applyAppearance()
})

const queryClient = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false } } })
// Page changes crossfade (owner, 12.10.2026: «сделай нам так же плавно все приложение»).
const pageHistory = createPageTransitionHistory()
markViewTransitions()

try {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <QueryClientProvider client={queryClient}>
        <LocaleProvider><AppStateProvider><DataProvider><HistoryRouter history={pageHistory} useTransitions={false}><App /></HistoryRouter></DataProvider></AppStateProvider></LocaleProvider>
      </QueryClientProvider>
    </React.StrictMode>,
  )
} catch (error) {
  showStartupError(error)
}
