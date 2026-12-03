import { useEffect } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { captureAdVisit } from './adVisit'
import { SiteLayout } from './components/SiteLayout'
import { AboutPage } from './pages/AboutPage'
import { AdminPage } from './pages/AdminPage'
import { AppLoginPage } from './pages/AppLoginPage'
import { CabinetPage } from './pages/CabinetPage'
import { DownloadPage } from './pages/DownloadPage'
import { MapsPage, QuestsPage } from './pages/GuidePages'
import { HomePage } from './pages/HomePage'
import { AppPrivacyPage, LegalPage, PrivacyPage } from './pages/LegalPage'
import { SupportPage } from './pages/SupportPage'
import { LoginPage } from './pages/LoginPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { ReferralLandingPage } from './pages/ReferralLandingPage'
import { RegisterPage } from './pages/RegisterPage'
import { ResetPasswordPage } from './pages/ResetPasswordPage'
import { StreamerInvitePage } from './pages/StreamerInvitePage'
import { SquadLinkPage } from './pages/SquadLinkPage'
import { tr, useSiteLocale } from './i18n'
import { updateSearchTags } from './searchTags'
import { TITLES } from './pageTitles'


export function App() {
  const { pathname } = useLocation()
  const locale = useSiteLocale()
  useEffect(() => {
    document.title = tr(TITLES[pathname] ?? (pathname.startsWith('/streamer/') ? 'Приглашение стримера — Raid OS' : pathname.startsWith('/squad/') ? 'Приглашение в отряд — Raid OS' : pathname.startsWith('/friend/') ? 'Приглашение в друзья — Raid OS' : 'Raid OS'))
    updateSearchTags(pathname)
  }, [pathname, locale])
  useEffect(() => { window.scrollTo({ top: 0, left: 0, behavior: 'instant' }) }, [pathname])
  // «Реклама»: the page an ad's link opened (?utm_source=reddit…) — counted once, the label kept for the registration.
  useEffect(() => { captureAdVisit() }, [])

  // RU / EN: the whole site renders again in the chosen language (src/i18n/index.ts); the account session stays.
  return (
    <Routes key={locale}>
      {/* The privacy policy for the iPhone app and the App Store card: the document alone, no buttons (LegalPage.tsx). */}
      <Route path="app/privacy" element={<AppPrivacyPage />} />
      <Route path="support" element={<SupportPage />} />
      <Route element={<SiteLayout />}>
        <Route index element={<HomePage />} />
        <Route path="quests" element={<QuestsPage />} />
        <Route path="maps" element={<MapsPage />} />
        <Route path="about" element={<AboutPage />} />
        <Route path="download" element={<DownloadPage />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="app-login" element={<AppLoginPage />} />
        <Route path="register" element={<RegisterPage />} />
        <Route path="reset" element={<ResetPasswordPage />} />
        <Route path="cabinet" element={<CabinetPage />} />
        {/* Boosty is gone (owner, 20.10.2026): an old link lands on the cabinet's payment. */}
        <Route path="boosty" element={<Navigate to="/cabinet#subscription" replace />} />
        {/* Owner only (the server checks every request); not linked from the menu. */}
        <Route path="admin" element={<AdminPage />} />
        <Route path="privacy" element={<PrivacyPage />} />
        <Route path="legal" element={<LegalPage />} />
        <Route path="legal/:slug" element={<LegalPage />} />
        <Route path="r/:code" element={<ReferralLandingPage />} />
        {/* Secret one-time streamer invitation; intentionally not linked from any menu. */}
        <Route path="streamer/:token" element={<StreamerInvitePage />} />
        {/* «Отряд» and friend invite links from the app (personal; not linked from any menu). */}
        <Route path="squad/:code" element={<SquadLinkPage kind="squad" />} />
        <Route path="friend/:code" element={<SquadLinkPage kind="friend" />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}
