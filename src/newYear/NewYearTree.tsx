import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { claimNewYearGift, NEW_YEAR_GIFTS, newYearGiftWindow, useNewYearGiftsTaken, type NewYearGift } from '../account/newYearGifts'
import { useLocale } from '../i18n/LocaleProvider'
import { noticeImage } from '../notices/noticeInbox'
import { NoticeToast } from '../notices/NoticeToast'
import { ToastDock } from '../notifications/ToastDock'
import type { PlayerNotice } from '../shared/notices'
import type { TreeGift } from './ChristmasTree'
import { playEatSound } from './eatSound'
import { NEW_YEAR_PREVIEW } from './newYear'
import { daysRu, wordFor } from './treeWords'
// the tree's slot and words come with the tree itself, not only with the garland's chunk
import './newYear.css'

const ChristmasTree = lazy(() => import('./ChristmasTree').then((module) => ({ default: module.ChristmasTree })))

/**
 * The tree with its gifts (owner, 26.11.2026: «при нажатии LEDX вылезало сразу же уведомление… биткоин тоже… сухпайок… звук,
 * как будто едят»; 27.11.2026: «За каждый давай по одному дню»): a click claims the gift on the server (src/account/newYearGifts.ts:
 * the popup «Вам зачислен 1 день» comes from there at once); here a short word rises where the click was — «+1 день», «Уже
 * получено», «Откроется 15 декабря»… A taken gift is gone from the tree for good (the server keeps what the account took); the
 * ration is eaten with a crunch. The gifts are the LEDX and the bitcoin on the tree, the ration under it (owner, 30.11.2026).
 */
interface Word { id: number; x: number; y: number; text: string; good: boolean }

/**
 * The test build against a server that has no gifts yet (raidos.app until the update): the gift as it will be — its word, gone
 * from the tree, the window «Вам зачислено N дней» the server will send — with a word that no day was given (owner,
 * 27.11.2026: «когда я нажимаю на елку… пишет «не вышло», попробуйте позже»). The texts are the server's
 * (server/src/services/grantNotice.ts newYearGiftNoticeTexts).
 */
function previewNotice(gift: NewYearGift): PlayerNotice {
  const days = NEW_YEAR_GIFTS[gift].days
  const text = gift === 'ration' ? { ru: 'Пасхалка под ёлкой найдена!', en: 'You found the easter egg under the tree!' }
    : { ru: 'Пасхалка на ёлке найдена!', en: "You found the tree's easter egg!" }
  return {
    id: -2026_11_27, kind: 'announcement', images: 0, createdAt: '2026-11-27T00:00:00.000Z',
    title: `Вам зачислено ${daysRu(days)}`, text: `${text.ru} (Тестовая версия: дни начислит сервер после обновления.)`,
    titleEn: `${days} ${days === 1 ? 'day' : 'days'} added`, textEn: `${text.en} (Test build: the server grants the days after the update.)`,
  }
}

/**
 * The test build's gifts taken while the server it talks to has none yet: kept for the run of the app, so switching «Ёлка» off and
 * on in Settings does not bring them back (owner, 30.11.2026: «чтобы через настройки нельзя было, чтобы оно снова появилось»); a
 * server with the gifts keeps them for good (src/account/newYearGifts.ts).
 */
const previewTaken = new Set<TreeGift>()

export function NewYearTree() {
  const { locale } = useLocale()
  const fromServer = useNewYearGiftsTaken()
  const [mine, setMine] = useState<ReadonlySet<TreeGift>>(() => new Set(previewTaken))
  const [words, setWords] = useState<Word[]>([])
  const [preview, setPreview] = useState<PlayerNotice | null>(null)
  const busy = useRef(new Set<TreeGift>())
  const counter = useRef(0)
  const timers = useRef<Array<ReturnType<typeof setTimeout>>>([])
  useEffect(() => () => { for (const timer of timers.current) clearTimeout(timer) }, [])
  const taken = useMemo(() => new Set<TreeGift>([...(fromServer ?? []), ...mine]), [fromServer, mine])

  const say = useCallback((at: { x: number; y: number }, word: { text: string; good: boolean }) => {
    counter.current += 1
    const id = counter.current
    setWords((list) => [...list.slice(-2), { id, x: at.x, y: at.y, ...word }])
    timers.current.push(setTimeout(() => setWords((list) => list.filter((item) => item.id !== id)), 1900))
  }, [])

  const pick = useCallback((gift: TreeGift, at: { x: number; y: number }) => {
    if (busy.current.has(gift)) return
    busy.current.add(gift)
    if (gift === 'ration' && (NEW_YEAR_PREVIEW || newYearGiftWindow(gift, Date.now()) === 'open')) playEatSound()
    void claimNewYearGift(gift).then((result) => {
      busy.current.delete(gift)
      if (result.status === 'failed' && NEW_YEAR_PREVIEW) {
        previewTaken.add(gift)
        setMine((set) => new Set([...set, gift]))
        say(at, wordFor(gift, { status: 'granted', days: NEW_YEAR_GIFTS[gift].days }, locale))
        setPreview(previewNotice(gift))
        return
      }
      if (result.status === 'granted' || result.status === 'already') setMine((set) => new Set([...set, gift]))
      say(at, wordFor(gift, result, locale))
    })
  }, [locale, say])

  return (
    <>
      <Suspense fallback={null}><ChristmasTree taken={taken} onPick={pick} /></Suspense>
      {words.length > 0 && createPortal(
        <div className="ny-tree-words" aria-live="polite">
          {words.map((word) => <span key={word.id} className={`ny-tree-word${word.good ? ' is-good' : ''}`} style={{ left: word.x, top: word.y }}>{word.text}</span>)}
        </div>,
        document.body,
      )}
      {preview && <ToastDock><NoticeToast notice={preview} locale={locale === 'ru' ? 'ru' : 'en'} loadImage={noticeImage} onSeen={() => {}} onClose={() => setPreview(null)} /></ToastDock>}
    </>
  )
}
