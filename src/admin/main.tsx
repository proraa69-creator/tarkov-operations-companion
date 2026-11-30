import React from 'react'
import ReactDOM from 'react-dom/client'
import { LocaleProvider } from '../i18n/LocaleProvider'
import { AdminStandaloneApp } from './AdminStandaloneApp'
import { installNoPageZoom } from '../mobile/noPageZoom'
import { alwaysUseWebAccount } from '../sync/serverSync'
import './adminBase.css'

document.documentElement.setAttribute('data-layout', 'mobile')
// The server over fetch at any width: the Mac app's window is wide and not a phone (the chat's screenshots, stickers).
alwaysUseWebAccount()
// The Mac app (admin-app/mac/main.cjs opens the page with «?mac»): room for the window buttons on the left and a bar to
// drag the window by (adminStandalone.css).
if (new URLSearchParams(window.location.search).has('mac')) document.documentElement.setAttribute('data-admin-mac', '')
// The Windows app (admin-app/win/main.cjs, «?win»): room for the window buttons on the right.
if (new URLSearchParams(window.location.search).has('win')) document.documentElement.setAttribute('data-admin-win', '')
// The owner's phone app: no page zoom on an accidental double tap or pinch either.
installNoPageZoom()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode><LocaleProvider><AdminStandaloneApp /></LocaleProvider></React.StrictMode>,
)
