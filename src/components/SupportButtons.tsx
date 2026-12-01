import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, ArrowLeft, Backpack, Bug, Eraser, ChevronRight, CheckCircle2, CircleHelp, CreditCard, Crosshair, Download, FileText, Gauge, Gift, House, ImagePlus, Info, Languages, Lightbulb, LoaderCircle, LogIn, Map as MapIcon, MapPin, MapPinned, MapPinPlus, MessageCircle, MessagesSquare, Move, Package, RefreshCw, ScrollText, Send, ShoppingCart, Skull, Store, User, Users, Wrench, X, type LucideIcon } from 'lucide-react'
import { uiText } from '../i18n/renderText'
import { useOptionalAppState } from '../state/AppState'
import { useOptionalTarkovData } from '../data/DataProvider'
import { QUEST_ISSUE_LABELS, QUEST_ISSUES_OFFERED, REPORT_CATEGORY_GROUPS, REPORT_CATEGORY_LABELS, type QuestIssue, type ReportCategory, type ReportCategoryGroupId } from '../shared/reportCategories'
import { QuestReportSection, questReportHasContent, questReportPayload, type QuestReportDraft } from './QuestReportSection'
import { ItemReportSection, itemReportState, type ItemReportDraft } from './ItemReportSection'
import { canLoadGameData, useDataAccess } from '../account/dataAccess'
import { useAppVersion } from '../app/appVersion'
import { appEdition } from '../app/buildEdition'
import { isDesktopShell, hidesPayments, isNative, nativePlatform } from '../platform'
import { useTarkovEdition, type TarkovEdition } from '../import/logStatus'
import { LOG_FOLDER_STORAGE_KEY } from '../import/logApply'
import { BUG_REPORT_LIMITS, describePlatform, IMAGE_TYPES, SUPPORT_TELEGRAM_HANDLE, SUPPORT_TELEGRAM_URL, withSystemBrief } from '../app/support'
import { useFileSink } from '../app/fileSink'
import { cleanIpcError, useServerAccount } from '../sync/serverSync'
import { serviceClient } from '../account/nicknameBinding'
import { openAccountSignIn } from '../account/accountEvents'
import { SupportChatDialog } from '../support/SupportChat'
import { SUPPORT_CHAT_OPEN_EVENT, useSupportUnread } from '../support/supportChatClient'
import { OwnerOnlineLine } from './OwnerOnlineLine'
import { emptyPointDraft, pointDraftState, SuggestPointSection, type PointDraft } from './SuggestPointSection'
import { shrinkScreenshot } from './shrinkScreenshot'
import { clearReportDraft, draftHasContent, loadDraftShots, loadReportDraft, saveDraftShots, saveReportDraft, type ReportDraft } from '../support/reportDraft'
import '../styles/support.css'

interface Shot { id: number; name: string; type: string; size: number; dataUrl: string }

const readDataUrl = (file: File) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(String(reader.result))
  reader.onerror = () => reject(reader.error ?? new Error('read failed'))
  reader.readAsDataURL(file)
})

const sizeText = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`)

let nextShotId = 1

/** The reward the owner grants by hand after checking a report (website «Админ-панель» → «Отчёты»; owner, 11.10.2026). */
// 2 days for a confirmed bug (owner, 24.11.2026: «делаем бонус за ошибку плюс 2 дня… Везде добавим, что у нас теперь 2 дня»)
export const REWARD_NOTE = 'Если ошибка подтвердится, к подписке добавится 2 дня.'
/** The same for a report from the map's quest window (owner, 04.11.2026: «если отчет подтвердится, то ему добавят +1 день»). */
const QUEST_REWARD_NOTE = 'Если отчёт подтвердится, к подписке добавится 2 дня.'

/** 'bug': «Сообщить об ошибке»; 'idea': «Ваши предложения» (owner, 13.10.2026). Both go to POST /v1/bug-reports. */
export type ReportKind = 'bug' | 'idea'

/** The dialog's words for each kind (Russian keys of uiText, English in src/i18n/uiEnglishSupport.ts). */
const WORDS: Record<ReportKind, Record<'title' | 'topic' | 'description' | 'drop' | 'files' | 'remove' | 'tooBig' | 'tooMany' | 'meta' | 'send' | 'sent' | 'sentNote' | 'signIn' | 'signInFirst' | 'appOnly', string>> = {
  bug: {
    title: 'Сообщить об ошибке',
    topic: 'Коротко: что сломалось',
    description: 'Что вы делали, что ожидали и что произошло',
    drop: 'Перетащите скриншоты сюда, вставьте из буфера (Ctrl+V) или',
    files: 'Скриншоты',
    remove: 'Убрать скриншот',
    tooBig: 'Каждый скриншот — не больше 5 МБ.',
    tooMany: 'Не больше 5 скриншотов.',
    meta: 'К отчёту автоматически добавятся:',
    send: 'Отправить отчёт',
    sent: 'Спасибо! Отчёт отправлен',
    sentNote: 'Мы посмотрим его и постараемся исправить. Если нужно что-то уточнить — пишите в Telegram.',
    signIn: 'Отчёт об ошибке можно отправить после входа в аккаунт: так мы сможем ответить вам. Без входа напишите нам в Telegram.',
    signInFirst: 'Войдите в аккаунт, чтобы отправить отчёт об ошибке.',
    appOnly: 'Отправка отчётов работает в приложении. Напишите нам в Telegram.',
  },
  idea: {
    title: 'Ваши предложения',
    topic: 'Коротко: ваша идея',
    description: 'Что добавить или изменить в приложении и чем это поможет',
    drop: 'Перетащите фото сюда, вставьте из буфера (Ctrl+V) или',
    files: 'Фото',
    remove: 'Убрать фото',
    tooBig: 'Каждое фото — не больше 5 МБ.',
    tooMany: 'Не больше 5 фото.',
    meta: 'К предложению автоматически добавятся:',
    send: 'Отправить предложение',
    sent: 'Спасибо! Предложение отправлено',
    sentNote: 'Мы обязательно его прочитаем. Если захотите что-то добавить — пишите в Telegram.',
    signIn: 'Предложение можно отправить после входа в аккаунт: так мы сможем ответить вам. Без входа напишите нам в Telegram.',
    signInFirst: 'Войдите в аккаунт, чтобы отправить предложение.',
    appOnly: 'Отправка предложений работает в приложении. Напишите нам в Telegram.',
  },
}

/** «Версия Таркова» in the report (owner, 13.10.2026: «какая версия таркова, стим или не стим»). */
const TARKOV_EDITION_LABELS: Record<TarkovEdition, string> = {
  steam: 'Steam',
  launcher: 'не Steam (лаунчер BSG)',
  'not-found': 'не определена — журналы игры не найдены',
}
const TARKOV_EDITION_SHORT: Record<TarkovEdition, string> = { steam: 'Steam', launcher: 'BSG launcher', 'not-found': 'logs not found' }
const savedLogsFolder = () => { try { return localStorage.getItem(LOG_FOLDER_STORAGE_KEY) } catch { return null } }

/** The phone app names its system, the desktop app its build («client» / «owner»). */
function editionLabel() {
  if (!isNative()) return appEdition()
  return nativePlatform() === 'ios' ? 'iPhone' : nativePlatform() === 'android' ? 'Android' : 'phone'
}

const GROUP_ICONS: Record<ReportCategoryGroupId, LucideIcon> = {
  'quests-map': MapIcon, 'items-trade': ShoppingCart, weapons: Crosshair, 'progress-squad': Users, account: User, app: Gauge, other: CircleHelp,
}

/** «Квест» shows as its problems among the topics of «Квесты и карта» (owner, 01.12.2026). */
const QUEST_ISSUE_ICONS: Partial<Record<QuestIssue, LucideIcon>> = { 'wrong-point': Move, 'missing-point': MapPinPlus, 'wrong-text': FileText, 'raid-items': Backpack }

const CATEGORY_ICONS: Record<ReportCategory, LucideIcon> = {
  quest: ScrollText, map: MapIcon, minimap: MapPinned, progress: RefreshCw, kappa: Package, 'item-info': Info, bosses: Skull,
  traders: Store, flea: ShoppingCart, hideout: House, gunsmith: Wrench, ballistics: Crosshair, squad: Users, account: User,
  subscription: CreditCard, update: Download, performance: Gauge, interface: Languages, other: CircleHelp,
}

/**
 * «Сообщить об ошибке» and «Ваши предложения» (owner, 13.10.2026: «там люди могут предложить свои идеи для приложения и
 * отправить фото»): topic, description, up to five images (file picker, drag & drop, Ctrl+V). On top of a bug report:
 * «Нашёл баг или ошибку? +1 день» (owner, 11.10.2026); of an idea, what to write. The server forwards every one to the
 * owner as a PDF.
 *
 * A bug report starts with its category (owner, 13.10.2026: «сделай окно, которое раскладывается и прокручивается вверх
 * низ, там должна быть категория бага, типо квест, функция итд»): the form unfolds under the chosen one, and «Квест»
 * adds the quest search, what is wrong, the quest's map to mark the wrong point and the right place, and notes
 * (components/QuestReportSection.tsx).
 *
 * `quest` (owner, 04.11.2026, «Чего-то не хватает» on the map's quest window: «открывается именно этот квест и открывается
 * карта с возможностью поставить точку и написать описание»): the report opens on that quest, without the categories, the
 * topic (it writes itself) and the separate description: what the point means, the map and one description.
 */
export function ReportDialog({ kind, onClose, quest: startQuest }: { kind: ReportKind; onClose: () => void; quest?: QuestReportDraft }) {
  const words = WORDS[kind]
  const { status, checking } = useServerAccount()
  const appState = useOptionalAppState()
  const raidMode = appState?.raidMode ?? 'pvp'
  const gameData = useOptionalTarkovData()?.data
  const quests = gameData?.quests
  // The draft (report 281): what the player left in this window last time, on this device. The report from the map's quest
  // window opens on its own quest and keeps none.
  const keepsDraft = !startQuest
  const [saved] = useState(() => (keepsDraft ? loadReportDraft(kind) : null))
  const [category, setCategory] = useState<ReportCategory | ''>(startQuest ? 'quest' : saved?.category ?? '')
  // «Где проблема?» in two steps: the group, then its topic; «Назад» goes back to the groups.
  const [group, setGroup] = useState<ReportCategoryGroupId | ''>(startQuest ? 'quests-map' : saved?.group ?? '')
  const openGroup = group ? REPORT_CATEGORY_GROUPS.find((entry) => entry.id === group) : undefined
  const [questDraft, setQuestDraft] = useState<QuestReportDraft | null>(startQuest ?? saved?.quest ?? null)
  // The quest's problem chosen as the topic («Изменилось местоположение квеста», «Не хватает точки», …).
  const [questIssue, setQuestIssue] = useState<QuestIssue | ''>(startQuest?.issue ?? saved?.questIssue ?? '')
  // Without the quest search (no subscription) the window asks in words, as from anywhere else.
  const questsOpen = canLoadGameData(useDataAccess())
  const compact = Boolean(startQuest) && questsOpen
  // «Ваши предложения» → «Добавить точку» (owner, 10.11.2026). Needs the game data: the emblems' items, quests and maps.
  const pointsOpen = kind === 'idea' && questsOpen && Boolean(gameData?.maps.length)
  const [point, setPoint] = useState<PointDraft | null>(saved?.point ?? null)
  // «Информация о предмете в рейде» (owner, 01.12.2026): the item, its map and the place from a game screenshot.
  const itemsOpen = questsOpen && Boolean(gameData?.items?.length && gameData.maps?.length)
  const freshItem = (): ItemReportDraft => ({ mapId: appState?.selectedMapId ?? gameData?.maps[0]?.id ?? 'customs' })
  const [itemDraft, setItemDraft] = useState<ItemReportDraft>(() => saved?.item ?? freshItem())
  const questTopic = (draft: QuestReportDraft) => {
    const quest = quests?.find((entry) => entry.id === draft.questId)
    const item = draft.issue === 'raid-items' && draft.itemId ? gameData?.items.find((entry) => entry.id === draft.itemId) : undefined
    return quest ? `${uiText('Квест')} «${uiText(quest.name)}»: ${uiText(QUEST_ISSUE_LABELS[draft.issue]).toLowerCase()}${item ? ` — ${uiText(item.name)}` : ''}`.slice(0, BUG_REPORT_LIMITS.topic) : ''
  }
  /** The topic the window wrote itself for the chosen quest (a topic the player typed is never replaced). */
  const [autoTopic, setAutoTopic] = useState(() => (startQuest ? questTopic(startQuest) : saved?.autoTopic ?? ''))
  const version = useAppVersion()
  const signedIn = Boolean(status?.signedIn)
  const [topic, setTopic] = useState(() => saved?.topic ?? autoTopic)
  const [description, setDescription] = useState(saved?.description ?? '')
  const [shots, setShots] = useState<Shot[]>([])
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [chat, setChat] = useState(false)
  const closeChat = useCallback(() => setChat(false), [])
  const fileInput = useRef<HTMLInputElement>(null)
  const shotsRef = useRef(shots)
  useEffect(() => { shotsRef.current = shots }, [shots])
  // The draft's pictures come back from IndexedDB a moment after the window opens; until then nothing is written over them.
  const [shotsRestored, setShotsRestored] = useState(!keepsDraft)
  useEffect(() => {
    if (!keepsDraft) return
    let alive = true
    void loadDraftShots(kind).then((stored) => {
      if (!alive) return
      // A picture already in the window (added meanwhile, or the same window drawn again) is not added twice.
      if (stored.length) setShots((current) => [...stored.filter((shot) => !current.some((entry) => entry.dataUrl === shot.dataUrl && entry.name === shot.name)).map((shot) => ({ ...shot, id: nextShotId++ })), ...current].slice(0, BUG_REPORT_LIMITS.files))
      setShotsRestored(true)
    })
    return () => { alive = false }
  }, [keepsDraft, kind])
  const draft: ReportDraft = { category, group, questIssue, quest: questDraft, item: itemDraft.itemId ? itemDraft : null, point, topic, autoTopic, description }
  const draftText = JSON.stringify(draft)
  // Every change is kept at once: the window may be closed by the cross at any moment. A sent report keeps nothing.
  useEffect(() => {
    if (!keepsDraft || sent) return
    saveReportDraft(kind, JSON.parse(draftText) as ReportDraft)
  }, [keepsDraft, sent, kind, draftText])
  useEffect(() => {
    if (!keepsDraft || sent || !shotsRestored) return
    void saveDraftShots(kind, shots)
  }, [keepsDraft, sent, shotsRestored, kind, shots])
  const hasDraft = keepsDraft && draftHasContent(draft, shots.length)
  /** «Очистить»: the window as it opens the first time, and no draft left. */
  const clearDraft = () => {
    clearReportDraft(kind)
    setCategory(''); setGroup(''); setQuestIssue(''); setQuestDraft(null); setPoint(null); setItemDraft(freshItem())
    setTopic(''); setAutoTopic(''); setDescription(''); setShots([]); setError('')
  }
  const appVersion = `${version} · ${editionLabel()}`
  // The game runs on the PC only: the phone has no Tarkov to tell.
  const edition = useTarkovEdition(savedLogsFolder)
  const gameEdition = isDesktopShell() ? edition : null
  // «Скорость и зависания» from the PC: the cards, memory and battery go along (report 227, electron/systemBrief.ts).
  const [systemBrief, setSystemBrief] = useState('')
  const performance = kind === 'bug' && category === 'performance'
  useEffect(() => {
    if (!performance || !isDesktopShell() || systemBrief) return
    void window.tarkovDesktop?.systemBrief?.().then((text) => setSystemBrief(typeof text === 'string' ? text : '')).catch(() => {})
  }, [performance, systemBrief])
  const basePlatform = gameEdition ? `${describePlatform()} · EFT: ${TARKOV_EDITION_SHORT[gameEdition]}` : describePlatform()
  const platform = performance ? withSystemBrief(basePlatform, systemBrief) : basePlatform

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && !sending) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, sending])

  const addFiles = useCallback(async (files: File[]) => {
    if (!files.length) return
    const problems = new Set<string>()
    const accepted: Shot[] = []
    let room = BUG_REPORT_LIMITS.files - shotsRef.current.length
    for (const original of files) {
      if (!IMAGE_TYPES.includes(original.type)) { problems.add('Можно прикрепить только PNG, JPEG или WEBP.'); continue }
      if (room <= 0) { problems.add(words.tooMany); continue }
      // A game screenshot in 4K is often over 5 MB: it goes as a smaller JPEG under its own name (the name holds the
      // coordinates «Добавить точку» reads).
      const file = original.size > BUG_REPORT_LIMITS.fileBytes ? await shrinkScreenshot(original, BUG_REPORT_LIMITS.fileBytes) : original
      if (!file) { problems.add(words.tooBig); continue }
      try {
        accepted.push({ id: nextShotId++, name: file.name || (kind === 'idea' ? 'photo.png' : 'screenshot.png'), type: file.type, size: file.size, dataUrl: await readDataUrl(file) })
        room -= 1
      } catch {
        problems.add('Не удалось прочитать файл.')
      }
    }
    if (accepted.length) setShots((current) => [...current, ...accepted].slice(0, BUG_REPORT_LIMITS.files))
    setError([...problems].map((text) => uiText(text)).join(' '))
  }, [kind, words])

  // A paste or a drop anywhere in the window, not just on the box for pictures (app/fileSink.ts).
  const dialogBox = useRef<HTMLElement>(null)
  useFileSink(!sent, {
    take: (files) => void addFiles(files),
    area: () => dialogBox.current,
    focus: () => dialogBox.current?.querySelector<HTMLElement>('textarea, input:not([type=file], [type=checkbox], [type=radio])')?.focus(),
    dragging: setDragging,
  })

  const isBug = kind === 'bug'
  const questReport = isBug && category === 'quest' && questDraft ? questDraft : null
  const pointState = point && gameData ? pointDraftState(point, shots, gameData, raidMode) : null
  const itemReport = isBug && category === 'item-info' && itemsOpen && gameData ? itemReportState(itemDraft, shots, gameData, raidMode) : null
  // A quest correction (a place, a wrong point or a note) is a report on its own; anything else needs a description.
  // A proposed point is one too: its topic writes itself. So is an item's place read from a screenshot.
  const needsDescription = !point && !questReportHasContent(questReport) && !itemReport?.payload
  const ready = point ? Boolean(pointState?.payload) : Boolean(topic.trim()) && (!needsDescription || Boolean(description.trim())) && (!isBug || Boolean(category))
  const title = compact ? 'Отправить отчёт об ошибке' : point ? 'Добавить точку' : words.title
  /** The topic the window writes itself; one the player typed is never replaced. */
  const autoTitle = (next: string) => {
    if (!next || (topic.trim() && topic !== autoTopic)) return
    setTopic(next)
    setAutoTopic(next)
  }
  const changeQuest = (draft: QuestReportDraft | null) => {
    setQuestDraft(draft)
    autoTitle(draft ? questTopic(draft) : '')
  }
  const changeItem = (draft: ItemReportDraft) => {
    setItemDraft(draft)
    const item = draft.itemId ? gameData?.items.find((entry) => entry.id === draft.itemId) : undefined
    autoTitle(item ? `${uiText('Предмет')}: ${uiText(item.name)}`.slice(0, BUG_REPORT_LIMITS.topic) : '')
  }
  /** One of the quest's problems as the topic: the form below is that problem's. */
  const pickQuestIssue = (issue: QuestIssue) => {
    setCategory('quest')
    setQuestIssue(issue)
    setError('')
    if (questDraft && questDraft.issue !== issue) changeQuest({ ...questDraft, issue, markerId: undefined, point: undefined, itemId: undefined, itemKind: undefined, itemCount: undefined, text: undefined })
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (isBug && !category) { setError(uiText('Выберите, где проблема.')); return }
    if (point && !pointState?.payload) { setError(uiText(pointState?.problem || 'Приложите скриншот из игры.')); return }
    if (!point && (!topic.trim() || (needsDescription && !description.trim()))) { setError(uiText('Заполните тему и описание.')); return }
    const request = serviceClient()
    if (!request) { setError(uiText(words.appOnly)); return }
    setSending(true)
    setError('')
    try {
      const answer = await request('POST', '/v1/bug-reports', {
        kind, ...(isBug && category ? { category } : {}), ...(questReport ? { quest: questReportPayload(questReport, raidMode) } : {}),
        ...(point && pointState?.payload ? { suggest: pointState.payload } : itemReport?.payload ? { suggest: itemReport.payload } : {}),
        topic: point && pointState ? pointState.topic : topic.trim(), description: description.trim(), appVersion, platform, screenshots: shots.map((shot) => ({ data: shot.dataUrl })),
      })
      if (!answer) { setError(uiText(words.signInFirst)); return }
      setSent(true)
      if (keepsDraft) clearReportDraft(kind)
    } catch (reason) {
      setError(uiText(cleanIpcError(reason)))
    } finally {
      setSending(false)
    }
  }

  // Rendered into <body>: the sidebar it is opened from clips and positions fixed children (it was drawn inside it).
  return createPortal(<div className="registration-overlay support-overlay" role="dialog" aria-modal="true" aria-label={uiText(title)} onMouseDown={(event) => { if (event.target === event.currentTarget && !sending) onClose() }}>
    <section className={`panel registration-dialog bug-report-dialog${(category === 'quest' || (category === 'item-info' && itemsOpen) || point) && !sent ? ' is-wide' : ''}${compact ? ' is-compact' : ''}`} ref={dialogBox} onMouseDown={(event) => event.stopPropagation()}>
      <button type="button" className="registration-close" onClick={onClose} disabled={sending} aria-label={uiText('Закрыть')}><X size={18} /></button>
      {!compact && <div className={`registration-icon${kind === 'idea' ? ' idea-icon' : ''}`}>{kind === 'idea' ? <Lightbulb size={26} /> : <Bug size={26} />}</div>}
      <h2>{uiText(title)}</h2>
      {!sent && (kind === 'idea' ? !point && <div className="bug-report-reward idea-intro">
        <Lightbulb size={20} aria-hidden="true" />
        <div><strong>{uiText('Есть идея для Raid OS?')}</strong><span>{uiText('Расскажите, что добавить или изменить. Можно приложить фото или скриншоты.')}</span></div>
        {pointsOpen && signedIn && <button type="button" className="button small primary idea-add-point" onClick={() => { setPoint(emptyPointDraft(appState?.selectedMapId ?? gameData?.maps[0]?.id ?? 'customs')); setError('') }}><MapPin size={14} />{uiText('Добавить точку')}</button>}
      </div> : <div className="bug-report-reward">
        <Gift size={20} aria-hidden="true" />
        {/* No access days as a reward in the App Store build (src/account/IosAccount.tsx). */}
        <div><strong>{uiText(compact ? 'Нашли неточность в квесте?' : 'Нашёл баг или ошибку?')} {!hidesPayments() && <b>{uiText('+2 дня')}</b>}</strong><span>{uiText(hidesPayments() ? 'Опишите, что случилось. Можно приложить скриншоты.' : compact ? QUEST_REWARD_NOTE : REWARD_NOTE)}</span></div>
      </div>)}
      {sent ? <div className="bug-report-done" role="status">
        <CheckCircle2 size={34} />
        <strong>{uiText(point ? 'Спасибо! Точка отправлена' : words.sent)}</strong>
        <p className="muted">{uiText(point ? 'Мы проверим её по скриншоту и добавим на карту.' : words.sentNote)}</p>
        {kind === 'bug' && !hidesPayments() && <p className="bug-report-reward-note"><Gift size={14} aria-hidden="true" />{uiText(REWARD_NOTE)}</p>}
        <div className="bug-report-actions">
          <a className="button ghost" href={SUPPORT_TELEGRAM_URL} target="_blank" rel="noopener noreferrer"><MessageCircle size={15} />{SUPPORT_TELEGRAM_HANDLE}</a>
          <button type="button" className="button primary" onClick={onClose}>{uiText('Готово')}</button>
        </div>
      </div> : !signedIn ? <div className="bug-report-signin">
        <p className="muted">{uiText(checking && !status ? 'Проверяем аккаунт…' : words.signIn)}</p>
        <div className="bug-report-actions">
          <a className="button ghost" href={SUPPORT_TELEGRAM_URL} target="_blank" rel="noopener noreferrer"><MessageCircle size={15} />{uiText('Написать в Telegram')}</a>
          <button type="button" className="button primary" onClick={() => { onClose(); openAccountSignIn('login') }}><LogIn size={15} />{uiText('Войти')}</button>
        </div>
      </div> : <form className="bug-report-form" onSubmit={(event) => void submit(event)}>
        {isBug && !compact && (
          <fieldset className="bug-report-categories" disabled={sending}>
            <legend>{uiText(openGroup ? openGroup.title : 'Где проблема?')}</legend>
            {!openGroup ? (
              <div className="bug-report-group-grid">
                {REPORT_CATEGORY_GROUPS.map((entry) => {
                  const Icon = GROUP_ICONS[entry.id]
                  const only = entry.categories.length === 1 ? entry.categories[0] : undefined
                  return (
                    <button key={entry.id} type="button" className="bug-report-group" onClick={() => { setGroup(entry.id); if (only) setCategory(only); setError('') }}>
                      <Icon size={18} aria-hidden="true" />
                      <span>{uiText(entry.title)}</span>
                      {!only && <ChevronRight size={15} aria-hidden="true" className="bug-report-group-arrow" />}
                    </button>
                  )
                })}
              </div>
            ) : (
              <div className="bug-report-topics">
                <button type="button" className="button small ghost bug-report-back" onClick={() => { setGroup(''); setCategory(''); setQuestIssue(''); setError('') }}><ArrowLeft size={14} />{uiText('Назад')}</button>
                {openGroup.categories.length > 1 && <div className="bug-report-category-grid" role="radiogroup" aria-label={uiText(openGroup.title)}>
                  {openGroup.categories.flatMap((entry) => {
                    if (entry === 'quest') {
                      return QUEST_ISSUES_OFFERED.map((issue) => {
                        const Icon = QUEST_ISSUE_ICONS[issue] ?? ScrollText
                        const active = category === 'quest' && questIssue === issue
                        return (
                          <button key={issue} type="button" role="radio" aria-checked={active} className={`bug-report-chip${active ? ' active' : ''}`} onClick={() => pickQuestIssue(issue)}>
                            <Icon size={14} aria-hidden="true" />{uiText(QUEST_ISSUE_LABELS[issue])}
                          </button>
                        )
                      })
                    }
                    const Icon = CATEGORY_ICONS[entry]
                    return [
                      <button key={entry} type="button" role="radio" aria-checked={category === entry} className={`bug-report-chip${category === entry ? ' active' : ''}`} onClick={() => { setCategory(entry); setQuestIssue(''); setError('') }}>
                        <Icon size={14} aria-hidden="true" />{uiText(REPORT_CATEGORY_LABELS[entry])}
                      </button>,
                    ]
                  })}
                </div>}
              </div>
            )}
          </fieldset>
        )}
        <div className={`bug-report-expand${!isBug || category ? ' is-open' : ''}`} inert={isBug && !category}>
        <div className="bug-report-expand-body">
        {category === 'quest' && <QuestReportSection value={questDraft} onChange={changeQuest} disabled={sending} compact={compact} issue={compact ? undefined : questIssue || undefined} shots={shots} />}
        {category === 'item-info' && itemsOpen && gameData && <ItemReportSection value={itemDraft} onChange={changeItem} shots={shots} data={gameData} mode={raidMode} disabled={sending} onPickFiles={() => fileInput.current?.click()} />}
        {point && gameData && <>
          <button type="button" className="button small ghost suggest-point-back" disabled={sending} onClick={() => { setPoint(null); setError('') }}><ArrowLeft size={14} />{uiText('К предложению')}</button>
          <SuggestPointSection value={point} onChange={(next) => { setPoint(next); setError('') }} shots={shots} data={gameData} mode={raidMode} disabled={sending} onPickFiles={() => fileInput.current?.click()} />
        </>}
        {!compact && !point && <label className="field-label">{uiText('Тема')}
          <input className="input" value={topic} maxLength={BUG_REPORT_LIMITS.topic} required disabled={sending} onChange={(event) => setTopic(event.target.value)} placeholder={uiText(words.topic)} />
        </label>}
        {!compact && <label className="field-label">{uiText('Описание')}
          <textarea className="input bug-report-text" value={description} maxLength={BUG_REPORT_LIMITS.description} required={needsDescription} disabled={sending} rows={category === 'quest' || category === 'item-info' || point ? 3 : 6} onChange={(event) => setDescription(event.target.value)} placeholder={uiText((category === 'quest' || category === 'item-info' || point) && !needsDescription ? 'Можно добавить подробности (необязательно)' : words.description)} />
          <small className="bug-report-count">{description.length} / {BUG_REPORT_LIMITS.description}</small>
        </label>}
        <div
          className={`bug-report-drop${dragging ? ' dragging' : ''}`}
        >
          <ImagePlus size={18} />
          <span>{uiText(words.drop)}</span>
          <button type="button" className="button small ghost" disabled={sending || shots.length >= BUG_REPORT_LIMITS.files} onClick={() => fileInput.current?.click()}>{uiText('выберите файлы')}</button>
          <input ref={fileInput} type="file" hidden multiple accept="image/png,image/jpeg,image/webp" aria-label={uiText(words.files)} onChange={(event) => { void addFiles(Array.from(event.target.files ?? [])); event.target.value = '' }} />
          <small>{uiText('До 5 изображений PNG, JPEG или WEBP, каждое до 5 МБ.')}</small>
        </div>
        {shots.length > 0 && <ul className="bug-report-shots">
          {shots.map((shot) => <li key={shot.id}>
            <img src={shot.dataUrl} alt={shot.name} />
            <small title={shot.name}>{sizeText(shot.size)}</small>
            <button type="button" disabled={sending} onClick={() => setShots((current) => current.filter((entry) => entry.id !== shot.id))} aria-label={`${uiText(words.remove)} ${shot.name}`}><X size={13} /></button>
          </li>)}
        </ul>}
        <div className="bug-report-meta">
          <strong>{uiText(words.meta)}</strong>
          <span>{uiText('Версия приложения')}: {appVersion}</span>
          <span>{uiText('Система')}: {performance ? withSystemBrief(describePlatform(), systemBrief) : describePlatform()}</span>
          {gameEdition && <span>{uiText('Версия Таркова')}: {uiText(TARKOV_EDITION_LABELS[gameEdition])}</span>}
          {status?.email && <span>{uiText('Аккаунт')}: {status.email}</span>}
        </div>
        </div>
        </div>
        {point && !error && pointState?.problem && <small className="dim suggest-point-todo">{uiText(pointState.problem)}</small>}
        {error && <div className="import-warning" role="alert"><AlertTriangle size={17} /><span>{error}</span></div>}
        {hasDraft && <div className="bug-report-draft">
          <small className="dim">{uiText('Черновик сохранён')}</small>
          <button type="button" className="button small ghost bug-report-clear" disabled={sending} onClick={clearDraft} title={uiText('Стереть черновик и начать заново')}><Eraser size={14} />{uiText('Очистить')}</button>
        </div>}
        <div className="bug-report-actions">
          <button type="button" className="button ghost" onClick={() => setChat(true)}><MessagesSquare size={15} />{uiText('Чат с поддержкой')}</button>
          <button type="submit" className="button primary" disabled={sending || !ready}>
            {sending ? <LoaderCircle className="spin" size={16} /> : <Send size={15} />}{uiText(sending ? 'Отправляем…' : point ? 'Отправить точку' : words.send)}
          </button>
        </div>
      </form>}
      {chat && <SupportChatDialog onClose={closeChat} />}
    </section>
  </div>, document.body)
}

/**
 * «Сообщить об ошибке», «Чат с поддержкой» right under it (owner, 14.10.2026: «а в клиенской версии, добавь кнопку под
 * сообщить об ошибке, чат с поддержкой») and «Ваши предложения» (owner, 13.10.2026): in the sidebar's «Система» group
 * (`variant="nav"`) and in Settings → «Поддержка» (`variant="panel"`, also on the phone, which has no sidebar).
 * «Чат с поддержкой» counts the answers not read yet.
 *
 * One entry for the chat (owner, 15.10.2026: «у нас дублируется связаться и чат с поддержкой, сделай одну кнопку чат с
 * поддержкой, но что бы там можно было написать в чат и кнопка на телеграм»): «Связаться» is gone; Telegram is a button
 * inside the chat (support/SupportChat.tsx). «Открыть» on the toast «Новое сообщение от поддержки» opens the window here
 * (the phone: mobile/MobileNav.tsx).
 */
export function SupportButtons({ variant }: { variant: 'nav' | 'panel' }) {
  const [open, setOpen] = useState<'' | 'chat' | ReportKind>('')
  const close = useCallback(() => setOpen(''), [])
  const unread = useSupportUnread()
  const className = variant === 'nav' ? 'nav-link support-nav-link' : 'button ghost'
  const icon = variant === 'nav' ? undefined : 15
  useEffect(() => {
    if (variant !== 'nav') return
    // A report being written stays: the chat opens when nothing else is open here.
    const show = () => setOpen((current) => (current === 'bug' || current === 'idea' ? current : 'chat'))
    window.addEventListener(SUPPORT_CHAT_OPEN_EVENT, show)
    return () => window.removeEventListener(SUPPORT_CHAT_OPEN_EVENT, show)
  }, [variant])
  const badge = unread > 0 && <span className="nav-badge" aria-label={uiText(`Новых сообщений: ${unread}`)}>{unread > 99 ? '99+' : unread}</span>
  return <>
    <button type="button" className={className} onClick={() => setOpen('bug')}><Bug size={icon} /><span>{uiText('Сообщить об ошибке')}</span></button>
    <button type="button" className={className} onClick={() => setOpen('chat')}><MessagesSquare size={icon} /><span>{uiText('Чат с поддержкой')}</span>{badge}</button>
    <button type="button" className={className} onClick={() => setOpen('idea')}><Lightbulb size={icon} /><span>{uiText('Ваши предложения')}</span></button>
    {/* «Онлайн сейчас: N» under «Ваши предложения», in the owner app only (owner, 14.10.2026). */}
    {variant === 'nav' && <OwnerOnlineLine />}
    {open === 'chat' && <SupportChatDialog onClose={close} />}
    {(open === 'bug' || open === 'idea') && <ReportDialog key={open} kind={open} onClose={close} />}
  </>
}
