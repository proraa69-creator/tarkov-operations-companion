import { useEffect, useRef, useState } from 'react'
import { useLocale } from '../i18n/LocaleProvider'
import { NEW_YEAR_PREVIEW } from '../newYear/newYear'
import { loadInbox, noticeImage } from '../notices/noticeInbox'
import { NoticeToast } from '../notices/NoticeToast'
import { ToastDock } from '../notifications/ToastDock'
import { ICICLE_BONUS_PATH } from '../shared/icicleBonus'
import type { PlayerNotice } from '../shared/notices'
import { refreshServerStatus, useServerAccount } from '../sync/serverSync'
import { ICICLES_CLEARED_EVENT } from './winter'

/** This account was answered already (the day given, or had before): the server keeps the once, this only spares it the asking. */
const ASKED_KEY = 'raidos-icicle-bonus:'
const asked = (account: string) => { try { return localStorage.getItem(ASKED_KEY + account) === '1' } catch { return false } }
const markAsked = (account: string) => { try { localStorage.setItem(ASKED_KEY + account, '1') } catch { /* storage unavailable */ } }

/**
 * The test build against a server that has no bonus yet: the window as it will be, with a word that no day was given — once per
 * account too, as the day itself (owner, 27.11.2026: «чтобы этот бонус за сбитие сосулек давался один раз, единоразово»).
 */
const PREVIEWED_KEY = 'raidos-icicle-bonus-preview:'
const previewed = (account: string) => { try { return localStorage.getItem(PREVIEWED_KEY + account) === '1' } catch { return false } }
const markPreviewed = (account: string) => { try { localStorage.setItem(PREVIEWED_KEY + account, '1') } catch { /* storage unavailable */ } }
const PREVIEW: PlayerNotice = {
  id: -2026_11_26, kind: 'announcement', images: 0, createdAt: '2026-11-26T00:00:00.000Z',
  title: 'Хорошая работа!', text: 'Вот вам бонус: один день. (Тестовая версия: день начислит сервер после обновления.)',
  titleEn: 'Good job!', textEn: 'Here is your bonus: one day. (Test build: the server grants the day after the update.)',
}

/**
 * The winter schemes' Easter egg (owner, 26.11.2026: «Если сбить все сосульки, которые… можно сбить, вылезает уведомление… хорошая
 * работа, вот вам бонус, один день. Это работает только один раз… Один раз на один аккаунт, все»; 27.11.2026: «если они сбивают
 * еще одну сосульку, которая там появилась… еще один день не должен даваться… если они получили раз, все, больше на этот аккаунт не
 * выдается»). When every icicle a click can knock off was (icicles/engine.ts), the signed-in desktop app asks the server for the
 * day, with this PC's device id (electron/serviceGateway.ts); the server alone decides, and grants it once per account for good
 * (server/src/routes/icicleBonus.ts, services/icicleBonus.ts: a row per account, a second ask is refused whatever the app sends),
 * with the window «Хорошая работа! Вот вам бонус: один день.», which comes at once (the inbox and the account are asked again).
 * Icicles grown back and knocked off again ask nothing: the server counts every ask after the first, and past two the owner gets
 * «Попытка обмана» (owner, 30.11.2026). One ask at a time in the whole app; never again by itself after a failure — only the next
 * sweep asks.
 */
/** An ask on its way, wherever the component is mounted: never two at once. */
let asking = false

export function IcicleBonus() {
  const { status } = useServerAccount()
  const account = status?.signedIn && status.online ? status.email : undefined
  const accountRef = useRef(account)
  useEffect(() => { accountRef.current = account }, [account])
  const { locale } = useLocale()
  const [preview, setPreview] = useState(false)

  useEffect(() => {
    const onCleared = () => {
      const email = accountRef.current
      const request = window.tarkovDesktop?.serviceRequest
      if (!email || !request || asking || asked(email)) return
      asking = true
      request('POST', ICICLE_BONUS_PATH)
        .then((answer) => {
          if (!answer) return
          markAsked(email)
          if ((answer as { granted?: unknown }).granted === true) {
            void loadInbox()
            void refreshServerStatus()
          }
        })
        // offline, or a server without the bonus yet: the next sweep asks again
        .catch(() => {
          if (!NEW_YEAR_PREVIEW || previewed(email)) return
          markPreviewed(email)
          setPreview(true)
        })
        .finally(() => { asking = false })
    }
    window.addEventListener(ICICLES_CLEARED_EVENT, onCleared)
    return () => window.removeEventListener(ICICLES_CLEARED_EVENT, onCleared)
  }, [])

  if (!preview) return null
  return <ToastDock><NoticeToast notice={PREVIEW} locale={locale === 'ru' ? 'ru' : 'en'} loadImage={noticeImage} onSeen={() => {}} onClose={() => setPreview(false)} /></ToastDock>
}
