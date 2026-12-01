import { LoaderCircle, LogIn, Mail, QrCode, RefreshCw } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { ApiError, errorMessage, type PendingSecondFactor } from '../api'
import { useAuth } from '../auth'
import { Notice } from '../components/Notice'
// the app's own QR code (owner, 02.12.2026: «не забудь везде обновить QR-коды»): black, the game's items orbiting while it loads
import { QrCode as RaidQrCode } from '../../../src/components/QrCode'
import { useAuthConfig } from '../components/authConfig'
import { EmailSignIn, SignInCodeStep } from '../components/EmailAuth'
import { GoogleSignIn } from '../components/GoogleSignIn'
import { tr } from '../i18n'
import { qrLogin, type QrLoginRequest } from '../qrLogin'
import '../qrLogin.css'

export function LoginPage() {
  const auth = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [method, setMethod] = useState<'password' | 'qr' | 'email'>('password')
  // The owner's account: after the right password the code from the e-mail (owner, 27.11.2026).
  const [secondFactor, setSecondFactor] = useState<PendingSecondFactor | null>(null)
  const config = useAuthConfig()

  if (auth.status === 'ready') return <Navigate to="/cabinet" replace />

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const result = await auth.login(email, password)
      if (result.secondFactor) { setSecondFactor(result.secondFactor); setPassword(''); return }
      navigate('/cabinet', { replace: true })
    } catch (reason) {
      setError(reason)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="container auth-wrap page-in">
      <div className="panel auth-card">
        <div className="eyebrow">{tr('Аккаунт')}</div>
        <h1>{tr('Вход')}</h1>
        {method === 'qr' && <QrSignIn onBack={() => setMethod('password')} />}
        {method === 'email' && <EmailSignIn purpose="login" onDone={() => navigate('/cabinet', { replace: true })} onBack={() => setMethod('password')} />}
        {method === 'password' && secondFactor && <SignInCodeStep email={email.trim()} pending={secondFactor} onDone={() => navigate('/cabinet', { replace: true })} onBack={() => setSecondFactor(null)} />}
        {method === 'password' && !secondFactor && <>
          <p className="lead">{tr('Войдите, чтобы открыть личный кабинет.')}</p>
          <form className="form" onSubmit={submit} noValidate={false}>
            {error !== null && (
              <Notice tone={error instanceof ApiError && error.network ? 'offline' : 'error'}>{errorMessage(error)}</Notice>
            )}
            <label className="field">
              <span className="field-label">E-mail</span>
              <input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
            </label>
            <label className="field">
              <span className="field-label">{tr('Пароль')}</span>
              <input className="input" type="password" autoComplete="current-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
              <span className="field-hint"><Link to="/reset">{tr('Забыли пароль?')}</Link></span>
            </label>
            <button type="submit" className="button primary large block" disabled={busy}>
              {busy ? <LoaderCircle className="spinner" aria-hidden="true" /> : <LogIn aria-hidden="true" />}
              {busy ? tr('Входим…') : tr('Войти')}
            </button>
          </form>
          <div className="auth-divider">{tr('или')}</div>
          <GoogleSignIn clientId={config?.googleClientId} />
          <button type="button" className="button large block" onClick={() => setMethod('qr')}><QrCode aria-hidden="true" />{tr('Войти по QR-коду')}</button>
          {config?.emailEnabled && <button type="button" className="button large block" style={{ marginTop: 10 }} onClick={() => setMethod('email')}><Mail aria-hidden="true" />{tr('Войти по коду из письма')}</button>}
        </>}
        <p className="auth-switch">{tr('Нет аккаунта?')} <Link to="/register">{tr('Зарегистрироваться')}</Link></p>
      </div>
    </div>
  )
}

const POLL_MS = 2000

/**
 * «Войти по QR-коду»: the site shows a one-time code (2 minutes) as a QR code and as text. A signed-in phone app
 * scans it, or the desktop app takes the typed code (Профиль → «Подтвердить вход на сайте»); this page then gets a
 * session for this browser only. No password and no session token ever travel in the code.
 */
function QrSignIn({ onBack }: { onBack: () => void }) {
  const auth = useAuth()
  const navigate = useNavigate()
  const [request, setRequest] = useState<QrLoginRequest | null>(null)
  const [expired, setExpired] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [attempt, setAttempt] = useState(0)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    let active = true
    qrLogin.start().then((value) => { if (active) { setRequest(value); setExpired(false); setError(null) } }, (reason: unknown) => { if (active) setError(reason) })
    return () => { active = false }
  }, [attempt])

  useEffect(() => {
    if (!request || expired) return
    let active = true
    const tick = async () => {
      if (!active) return
      setNow(Date.now())
      try {
        const answer = await qrLogin.poll(request)
        if (!active) return
        if (answer.status === 'done') { auth.adopt(answer.token, answer.account); navigate('/cabinet', { replace: true }); return }
        if (answer.status === 'expired' || Date.parse(request.expiresAt) <= Date.now()) { setExpired(true); return }
      } catch (reason) {
        if (!active) return
        if (!(reason instanceof ApiError && (reason.network || reason.status === 429))) { setError(reason); return }
      }
      timer = window.setTimeout(() => void tick(), POLL_MS)
    }
    let timer = window.setTimeout(() => void tick(), POLL_MS)
    return () => { active = false; window.clearTimeout(timer) }
  }, [request, expired, auth, navigate])

  const left = request ? Math.max(0, Math.round((Date.parse(request.expiresAt) - now) / 1000)) : 0
  const approveUrl = request ? `${window.location.origin}/app-login#${new URLSearchParams({ approve: request.code }).toString()}` : ''
  const renew = () => { setRequest(null); setError(null); setAttempt((value) => value + 1) }

  return (
    <div className="qr-login">
      <p className="lead" style={{ margin: 0 }}>{tr('Отсканируйте QR-код телефоном, на котором открыто приложение Raid OS с вашим аккаунтом, или введите код в приложении для Windows.')}</p>
      {error !== null && <Notice tone={error instanceof ApiError && error.network ? 'offline' : 'error'}>{errorMessage(error)}</Notice>}
      {request || error === null ? <div className={`qr-login-frame${expired ? ' is-expired' : ''}`}><RaidQrCode value={request ? approveUrl : undefined} size={220} label={tr('QR-код для входа')} /></div> : null}
      {request ? (
        <>
          <div className="qr-login-code" aria-label={tr('Код для приложения')}>{request.code}</div>
          <div className="qr-login-timer">{expired ? tr('Код истёк') : tr('Код действует {time} · ждём подтверждения…', { time: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` })}</div>
        </>
      ) : null}
      {(expired || error !== null) && <button type="button" className="button primary block" onClick={renew}><RefreshCw aria-hidden="true" />{tr('Новый QR-код')}</button>}
      <ol className="qr-login-steps">
        <li>{tr('Телефон: наведите камеру на QR-код. В приложении нажмите «Разрешить вход»; на сайте введите код с этого экрана и нажмите «Подтвердить».')}</li>
        <li>{tr('Компьютер: приложение Raid OS → Профиль оператора → «Подтвердить вход на сайте» → введите код.')}</li>
      </ol>
      <button type="button" className="button ghost block" onClick={onBack}><LogIn aria-hidden="true" />{tr('Войти по e-mail и паролю')}</button>
    </div>
  )
}
