import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type RefObject, type TouchEvent as ReactTouchEvent } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, Check, CheckCheck, Clock3, Copy, FileText, ImageOff, LoaderCircle, LogIn, MessagesSquare, Paperclip, Pencil, RefreshCw, Reply, Send, Smile, Sticker, Trash2, X } from 'lucide-react'
import { uiText } from '../i18n/renderText'
import { useLocale } from '../i18n/LocaleProvider'
import { useMobileLayout } from '../platform'
import { openAccountSignIn } from '../account/accountEvents'
import { SUPPORT_TELEGRAM_HANDLE, SUPPORT_TELEGRAM_URL } from '../app/support'
import { useFileSink } from '../app/fileSink'
import { cleanSupportText, SUPPORT_IMAGE_LIMITS, SUPPORT_IMAGE_PLACEHOLDER, SUPPORT_IMAGE_TYPES, SUPPORT_MESSAGE_MAX, SUPPORT_STICKER_PLACEHOLDER, type SupportAttachment, type SupportReaction, type SupportReplyQuote, type SupportReportRef } from '../shared/supportChat'
import { SUPPORT_REACTIONS, SUPPORT_STICKERS } from '../shared/supportStickers'
import { prepareNoticeImage } from '../notices/imageResize'
import { cleanIpcError } from '../sync/serverSync'
import { ImageViewer, imageViewerOpen } from '../components/ImageViewer'
import { ToastDock, useToastTimer } from '../notifications/ToastDock'
import { openSupportChat, supportAttachmentImage, supportTime, useSupportChat, useSupportNotice, type SupportImageUpload, type SupportMessage, type SupportSendExtra } from './supportChatClient'
import type { SupportReportAnswer } from './supportChatTools'
import { emojiOnly, quoteBody, replyQuoteOf, stickerCaption, SUPPORT_EMOJI, supportChatLayerOpen, supportEditable, supportOwnWords, toggledReactions, useEscapeLayer, useSupportOutbox, useSupportReply, type SupportEditTarget, type SupportReplyTarget } from './supportChatTools'
import { stickerPictureSrc, useStickerCatalog } from './stickerCatalog'
import { SUPPORT_TEMPLATES, templateMessage, type SupportTemplate } from './supportTemplates'
import './supportChat.css'
import { useNotificationKinds } from '../notifications/notificationKinds'

/**
 * «Чат с поддержкой» (owner, 13.10.2026: «сделай обратную связь в приложении, чат с пользователем»): the player's
 * conversation with the owner (support/supportChatClient.ts) — a window over the app on the PC, a sheet over the page
 * above the tab bar on the phone. One entry everywhere (owner, 15.10.2026: «у нас дублируется связаться и чат с
 * поддержкой, сделай одну кнопку чат с поддержкой, но что бы там можно было написать в чат и кнопка на телеграм»):
 * «Чат с поддержкой» in the sidebar, Settings → «Поддержка», the bug report and the phone's «Ещё».
 *
 * The player writes here, with screenshots (owner, 15.10.2026: «еще связаться с поддержкой, добавь что бы можно было
 * добавить скриншот»: the paperclip, Ctrl+V, or dropped anywhere on the window), and «Написать в Telegram» under it
 * opens the owner's Telegram — signed in or not. Without an account there is no chat: it asks to sign in.
 *
 * Reactions, «Ответить», emoji and stickers (owner, 07.11.2026): a right click (a long press on the phone) on a message
 * opens its menu; the composer has the emoji and the stickers. The same on the owner's side.
 */
export function SupportChatDialog({ onClose }: { onClose: () => void }) {
  const chat = useSupportChat(true)
  const mobile = useMobileLayout()
  const dialog = useRef<HTMLElement>(null)
  // Sent at once, the box free for the next one (owner, 15.11.2026).
  const [messages, send] = useSupportOutbox(chat.messages, 'user', chat.send)
  const [reply, setReply] = useSupportReply(messages)
  useEffect(() => {
    // Captured on the window: over the bug report dialog, Escape closes only the chat; over a screenshot, a message's
    // menu, a grid or a reply being written, only it.
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || imageViewerOpen() || supportChatLayerOpen()) return
      event.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])
  const title = uiText('Чат с поддержкой')
  // Rendered into <body>: the sidebar it is opened from clips and positions fixed children.
  return createPortal(<div className="registration-overlay support-overlay support-chat-overlay" role="dialog" aria-modal="true" aria-label={title} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section ref={dialog} className="panel registration-dialog support-chat-dialog" onMouseDown={(event) => event.stopPropagation()}>
      <header className="support-chat-head">
        <div className="registration-icon"><MessagesSquare size={22} /></div>
        <h2>{title}</h2>
        <button type="button" className="registration-close" onClick={onClose} aria-label={uiText('Закрыть')}><X size={18} /></button>
      </header>
      {chat.signedIn ? <>
        <SupportMessageList messages={messages} viewer="user" otherName="Raid OS" loading={chat.loading && !chat.loaded} error={chat.loaded ? '' : chat.error} onRetry={() => void chat.reload()} emptyText="Напишите нам — ответим здесь же"
          onReact={(message, emoji, on) => chat.react(message.id, emoji, on)} onReply={setReply} />
        {/* No keyboard popping up on the phone the moment the sheet opens. */}
        <SupportComposer onSend={send} placeholder="Ваше сообщение…" autoFocus={!mobile} allowImages allowEmoji allowStickers dropZone={dialog} replyTo={reply} onCancelReply={() => setReply(null)} />
      </> : <div className="support-chat-signin">
        <p className="muted">{uiText(chat.checking ? 'Проверяем аккаунт…' : 'Войдите в аккаунт, чтобы написать нам')}</p>
        {!chat.checking && <button type="button" className="button primary" onClick={() => { onClose(); openAccountSignIn('login') }}><LogIn size={15} />{uiText('Войти')}</button>}
      </div>}
      <div className="support-chat-telegram">
        <span>{uiText('Удобнее в Telegram?')}</span>
        <a className="button ghost small" href={SUPPORT_TELEGRAM_URL} target="_blank" rel="noopener noreferrer" title={SUPPORT_TELEGRAM_HANDLE}><Send size={14} aria-hidden="true" />{uiText('Написать в Telegram')}</a>
      </div>
    </section>
  </div>, document.body)
}

/**
 * «Новое сообщение от поддержки» (owner, 14.10.2026: «так же должно появляться уведомление о том что у человека новое
 * сообщение»): a small note over the app when an answer arrives and no chat window is open — top right under the top bar
 * on the PC, across the top on the phone. It stays until «Открыть» opens the chat (support/supportChatClient.ts
 * openSupportChat) or «×» closes it; either way it comes back only for a newer answer. An answer read on another device,
 * or a conversation the owner deleted, takes it away too. One note at a time, inside the app only: no system
 * notification, no sound. Under the dialogs, so it never covers one.
 */
export function SupportNotice() {
  const { message, dismiss } = useSupportNotice()
  const kinds = useNotificationKinds()
  // switched off in «Уведомления» → «Настроить»: the unread answer still counts on «Чат с поддержкой»
  if (!message || !kinds.support) return null
  return <SupportNoticeToast key={message.id} onClose={() => dismiss(message.id)} />
}

/** It goes by itself; the unread answer still counts on «Чат с поддержкой». */
function SupportNoticeToast({ onClose }: { onClose: () => void }) {
  useToastTimer(onClose)
  const open = () => {
    onClose()
    openSupportChat()
  }
  return <ToastDock><div className="support-notice" role="status" aria-live="polite">
    <MessagesSquare size={18} aria-hidden="true" />
    <strong>{uiText('Новое сообщение от поддержки')}</strong>
    <button type="button" className="button small primary" onClick={open}>{uiText('Открыть')}</button>
    <button type="button" className="icon-button support-notice-close" onClick={onClose} aria-label={uiText('Закрыть')} title={uiText('Закрыть')}><X size={15} /></button>
  </div></ToastDock>
}

/**
 * «Ответ на заявку №37» with the report's title (owner, 04.11.2026: «Чтобы люди понимали, на какой их заявку или сообщение
 * я отвечаю»): above the owner's words in the chat, on both sides, and above the answer box on a report's card in «Заявки».
 * The title is the player's own words: never passed through uiText.
 */
export function SupportReportCard({ report }: { report: Pick<SupportReportRef, 'id' | 'title'> }) {
  return <div className="support-chat-report">
    <span>{uiText('Ответ на заявку')} №{report.id}</span>
    <strong>{report.title}</strong>
  </div>
}

/** The plate above the answer box while it answers a report. The title is the player's own words: never passed through uiText. */
export function SupportReportAnswerPlate({ report, onCancel }: { report: SupportReportAnswer; onCancel: () => void }) {
  return <div className="support-chat-replying support-chat-answering" role="group" aria-label={uiText('Ответ на заявку')}>
    <Reply size={15} aria-hidden="true" />
    <div className="support-chat-quote">
      <strong>{uiText('Ответ на заявку')} №{report.id}</strong>
      <span>{report.title}</span>
    </div>
    <button type="button" className="icon-button" onClick={onCancel} aria-label={uiText('Не отвечать на заявку')} title={uiText('Не отвечать на заявку')}><X size={14} /></button>
  </div>
}

/** Held this long on the phone, a message offers «Копировать». */
const LONG_PRESS_MS = 450
/** A finger moved this far: it scrolls or swipes, no menu. */
const LONG_PRESS_SLOP = 10
/** A finger this far to the right, more sideways than down: the message follows it (a swipe, not a scroll). */
const SWIPE_DECIDE = 10
/** Let go this far to the right (before the pull's give): the reactions and «Ответить» open. */
const SWIPE_OPEN = 56

/** How far the bubble goes for a finger `dx` to the right: with it at first, then heavier, never past 96 px. */
function swipePull(dx: number) {
  if (dx <= 0) return 0
  return Math.min(96, dx <= 60 ? dx : 60 + (dx - 60) * 0.3)
}
/** The original of a quote stays marked this long after a click on the quote brought it into view. */
const FLASH_MS = 1600

/**
 * A message's open menu: where it opened, whether by a finger (it then opens above it), and what it offers — `all` on the PC's
 * right click (reactions, «Ответить», «Копировать»), `copy` on the phone's long press, `actions` after a swipe to the right
 * (reactions and «Ответить»; owner, 08.11.2026: «реакция ставится по свайп… появляется кнопка выбора смайликов… И кнопка
 * «Ответить»… А реакции по зажатию сообщения отмени»).
 */
interface MenuAt { id: number; x: number; y: number; touch: boolean; kind: 'all' | 'copy' | 'actions' }

/**
 * The conversation, oldest first: the reader's own messages on the right with «отправлено» / «прочитано», the other
 * side's on the left under `otherName`, with their screenshots (MessageImages). Shared with the owner app's «Чаты»
 * (support/OwnerChats.tsx; `viewer` 'owner' reads the screenshots from the owner's route). The texts are the people's
 * own words: never passed through uiText (only «[скриншот]», the text of a message whose screenshots are gone).
 *
 * Reactions and replies (owner, 07.11.2026): with `onReact` / `onReply`, a right click on a message opens its menu — the
 * reactions (SUPPORT_REACTIONS), «Ответить» and «Копировать». On the phone (owner, 08.11.2026: «при долгом зажатии… лупа
 * появляется. Нужно, чтобы этого не появлялось… Нажимаешь на сообщение и свайпаешь его вправо… плавненькое, мягкое, с
 * отпружиниванием»): a long press offers «Копировать» only and selects nothing; a swipe to the right moves the bubble with the
 * finger, springs it back and opens the reactions and «Ответить». Its reactions show as chips
 * under the words, the reader's own marked; a click on a chip sets or takes back the reader's own. A message that answers
 * another shows it quoted above its words; a click on the quote brings the original into view if it is loaded. A sticker
 * shows as its picture, a built-in one with the caption in the reader's language; one the owner deleted since reads
 * «[стикер]». `peerName`: who the other side is in quotes and in the chips' titles (default `otherName`).
 */
export function SupportMessageList({ messages, viewer, otherName, peerName, loading, error, onRetry, emptyText, onReact, onReply, onEdit, onDelete }: {
  messages: SupportMessage[]
  viewer: SupportMessage['author']
  otherName?: string
  peerName?: string
  loading: boolean
  error: string
  onRetry: () => void
  emptyText: string
  onReact?: (message: SupportMessage, emoji: string, on: boolean) => Promise<unknown>
  onReply?: (target: SupportReplyTarget) => void
  /** «Редактировать» on the owner's own messages (owner, 15.11.2026): the composer takes the message's words. */
  onEdit?: (message: SupportMessage) => void
  /** «Удалить» on any message of the owner's conversation (owner, 26.11.2026), after «Точно удалить?». */
  onDelete?: (message: SupportMessage) => Promise<unknown>
}) {
  const { locale } = useLocale()
  const log = useRef<HTMLDivElement>(null)
  const last = messages.at(-1)?.id
  const [menu, setMenu] = useState<MenuAt | null>(null)
  // The reactions as the reader just set them, until the server's answer is in `messages`.
  const [pending, setPending] = useState<Record<number, SupportReaction[]>>({})
  const [actionError, setActionError] = useState('')
  const [flash, setFlash] = useState<{ id: number; n: number } | null>(null)
  const press = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null)
  // A finger on a message: where it went down and whether it scrolls or swipes; the bubble's pull while it swipes.
  const gesture = useRef<{ id: number; x: number; y: number; mode: 'wait' | 'swipe' | 'scroll'; dx: number } | null>(null)
  const [swipe, setSwipe] = useState<{ id: number; dx: number; back: boolean } | null>(null)
  const interactive = Boolean(onReact || onReply || onEdit || onDelete)
  const editable = (message: SupportMessage) => Boolean(onEdit) && supportEditable(message, viewer)
  // The newest message in view: on opening and whenever one arrives or is sent.
  useEffect(() => {
    const node = log.current
    if (node) node.scrollTop = node.scrollHeight
  }, [last])
  useEffect(() => {
    if (!flash) return
    const timer = setTimeout(() => setFlash(null), FLASH_MS)
    return () => clearTimeout(timer)
  }, [flash])
  useEffect(() => () => { if (press.current) clearTimeout(press.current.timer) }, [])
  const peer = peerName || otherName || (viewer === 'user' ? 'Raid OS' : uiText('Игрок'))
  const nameOf = (author: SupportMessage['author']) => (author === viewer ? uiText('Вы') : peer)
  const reactionsOf = (message: SupportMessage) => pending[message.id] ?? message.reactions ?? []
  const closeMenu = useCallback(() => setMenu(null), [])

  const toggle = (message: SupportMessage, emoji: string) => {
    if (!onReact) return
    const current = reactionsOf(message)
    const on = !current.some((reaction) => reaction.emoji === emoji && reaction.authors.includes(viewer))
    const next = toggledReactions(current, emoji, viewer, on)
    setPending((all) => ({ ...all, [message.id]: next }))
    setActionError('')
    onReact(message, emoji, on)
      .catch((reason: unknown) => setActionError(cleanIpcError(reason) || 'Не удалось поставить реакцию'))
      .finally(() => setPending((all) => {
        if (all[message.id] !== next) return all
        const rest = { ...all }
        delete rest[message.id]
        return rest
      }))
  }
  const jump = (id: number) => {
    const node = log.current?.querySelector<HTMLElement>(`[data-message-id="${id}"]`)
    if (!node) return
    node.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
    setFlash((current) => ({ id, n: (current?.n ?? 0) + 1 }))
  }
  const copyable = (message: SupportMessage) => !message.sticker && words(message) !== SUPPORT_IMAGE_PLACEHOLDER && words(message) !== SUPPORT_STICKER_PLACEHOLDER && Boolean(navigator.clipboard)
  const openMenu = (message: SupportMessage, x: number, y: number, touch: boolean, kind: MenuAt['kind']) => {
    // A message still on its way has no menu yet.
    if (!interactive || message.sending || (kind === 'copy' && !copyable(message) && !editable(message) && !onDelete)) return
    // A long press may have started selecting the words: the menu takes their place.
    if (touch) window.getSelection?.()?.removeAllRanges()
    setMenu((current) => (current?.id === message.id && current.kind === kind ? current : { id: message.id, x, y, touch, kind }))
  }
  const cancelPress = () => {
    if (!press.current) return
    clearTimeout(press.current.timer)
    press.current = null
  }
  const open = menu ? messages.find((message) => message.id === menu.id) : undefined
  const words = (message: SupportMessage) => message.report?.text ?? message.text
  const startTouch = (message: SupportMessage, event: ReactTouchEvent) => {
    const touch = event.touches[0]
    cancelPress()
    gesture.current = null
    if (event.touches.length !== 1 || !touch || message.sending) return
    const { clientX: x, clientY: y } = touch
    gesture.current = { id: message.id, x, y, mode: 'wait', dx: 0 }
    press.current = { x, y, timer: setTimeout(() => { press.current = null; if (gesture.current?.mode === 'wait') openMenu(message, x, y, true, 'copy') }, LONG_PRESS_MS) }
  }
  const moveTouch = (message: SupportMessage, event: ReactTouchEvent) => {
    const touch = event.touches[0]
    const finger = gesture.current
    if (!touch || !finger || finger.id !== message.id) return
    const dx = touch.clientX - finger.x, dy = touch.clientY - finger.y
    if (press.current && Math.hypot(dx, dy) > LONG_PRESS_SLOP) cancelPress()
    if (finger.mode === 'wait') {
      if (dx > SWIPE_DECIDE && dx > Math.abs(dy) * 1.3) finger.mode = 'swipe'
      else if (Math.abs(dy) > SWIPE_DECIDE || dx < -SWIPE_DECIDE) finger.mode = 'scroll'
    }
    if (finger.mode !== 'swipe') return
    // a light tick on the phones that have it, once the pull is enough
    if (finger.dx < SWIPE_OPEN && dx >= SWIPE_OPEN) navigator.vibrate?.(8)
    finger.dx = Math.max(0, dx)
    setSwipe({ id: message.id, dx: swipePull(finger.dx), back: false })
  }
  const endTouch = (message: SupportMessage, event: ReactTouchEvent) => {
    cancelPress()
    const finger = gesture.current
    gesture.current = null
    if (!finger || finger.mode !== 'swipe' || finger.id !== message.id) return
    setSwipe({ id: message.id, dx: 0, back: true })
    if (finger.dx < SWIPE_OPEN) return
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect()
    openMenu(message, box.left + 12, box.top, true, 'actions')
  }

  return (
    <div className="support-chat-log" ref={log} role="log" aria-live="polite" aria-label={uiText('Сообщения')}>
      {messages.length === 0 ? (
        loading ? <p className="support-chat-empty" role="status"><LoaderCircle className="spin" size={18} />{uiText('Загружаем сообщения…')}</p>
          : error ? <div className="support-chat-empty" role="alert"><AlertTriangle size={18} /><span>{uiText(error)}</span><button type="button" className="button small ghost" onClick={onRetry}><RefreshCw size={13} />{uiText('Повторить')}</button></div>
            : <p className="support-chat-empty">{uiText(emptyText)}</p>
      ) : messages.map((message) => {
        const own = message.author === viewer
        const status = message.sending ? 'Отправляется' : message.read ? 'Прочитано' : 'Отправлено'
        const attachments = message.attachments ?? []
        // An answer about a report: its card and the owner's own words (`text` repeats the report for older apps).
        const text = words(message)
        const placeholder = text === SUPPORT_IMAGE_PLACEHOLDER
        // A sticker the owner deleted since: the placeholder, in the reader's language.
        const stickerGone = !message.sticker && text === SUPPORT_STICKER_PLACEHOLDER
        const caption = stickerCaption(message.sticker, locale)
        const reactions = reactionsOf(message)
        const quote = message.replyTo
        const pulled = swipe?.id === message.id ? swipe : null
        const classes = ['support-chat-message', own && 'is-own', message.sending && 'is-sending', attachments.length && 'has-images', message.sticker && 'is-sticker', interactive && 'has-menu', flash?.id === message.id && 'is-flash', menu?.id === message.id && 'is-menu', pulled && (pulled.back ? 'is-springing' : 'is-swiping')]
        return (
          <div key={message.id} data-message-id={message.id} className={classes.filter(Boolean).join(' ')}
            style={pulled ? { transform: `translateX(${pulled.dx}px)` } : undefined}
            onTransitionEnd={pulled?.back ? (event) => { if (event.propertyName === 'transform') setSwipe((current) => (current?.id === message.id && current.back ? null : current)) } : undefined}
            onContextMenu={interactive ? (event) => {
              event.preventDefault()
              // Android opens it on a long press too: then it is a finger's, and a finger's long press only copies.
              const touch = press.current !== null || gesture.current !== null || (event.nativeEvent as PointerEvent).pointerType === 'touch'
              cancelPress()
              if (touch && gesture.current?.mode === 'swipe') return
              openMenu(message, event.clientX, event.clientY, touch, touch ? 'copy' : 'all')
            } : undefined}
            onTouchStart={interactive ? (event) => startTouch(message, event) : undefined}
            onTouchMove={interactive ? (event) => moveTouch(message, event) : undefined}
            onTouchEnd={interactive ? (event) => endTouch(message, event) : undefined}
            onTouchCancel={interactive ? (event) => endTouch(message, event) : undefined}>
            {pulled && !pulled.back && <span className="support-chat-swipe-hint" aria-hidden="true" style={{ opacity: Math.min(1, pulled.dx / SWIPE_OPEN), transform: `translateY(-50%) scale(${0.6 + 0.4 * Math.min(1, pulled.dx / SWIPE_OPEN)})` }}><Reply size={16} /></span>}
            {!own && otherName && <span className="support-chat-author">{otherName}</span>}
            {quote && <MessageQuote quote={quote} name={nameOf(quote.author)} locale={locale} onJump={messages.some((known) => known.id === quote.id) ? () => jump(quote.id) : undefined} />}
            {message.report && <SupportReportCard report={message.report} />}
            {attachments.length > 0 && <MessageImages attachments={attachments} viewer={viewer} />}
            {message.sticker ? <figure className="support-chat-sticker">
              <StickerImage id={message.sticker} label={caption ? undefined : uiText('Стикер')} />
              {caption && <figcaption>{caption}</figcaption>}
            </figure>
              // Images only: the placeholder is for apps that cannot show them.
              : !(placeholder && attachments.length) && <p className={`support-chat-text${stickerGone ? ' is-placeholder' : !placeholder && emojiOnly(text) ? ' is-emoji' : ''}`}>{placeholder || stickerGone ? uiText(text) : text}</p>}
            {reactions.length > 0 && <div className="support-chat-reactions">
              {reactions.map((reaction) => {
                const mine = reaction.authors.includes(viewer)
                // The reader first, then the other side.
                const who = [...reaction.authors].sort((x, y) => Number(y === viewer) - Number(x === viewer)).map(nameOf).join(', ')
                const label = `${reaction.emoji} ${reaction.authors.length}`
                return onReact
                  ? <button key={reaction.emoji} type="button" className={`support-chat-reaction${mine ? ' is-mine' : ''}`} aria-pressed={mine} aria-label={label} title={who} onClick={() => toggle(message, reaction.emoji)}>
                    <span aria-hidden="true">{reaction.emoji}</span><span aria-hidden="true">{reaction.authors.length}</span>
                  </button>
                  : <span key={reaction.emoji} className={`support-chat-reaction${mine ? ' is-mine' : ''}`} role="img" aria-label={label} title={who}>
                    <span aria-hidden="true">{reaction.emoji}</span><span aria-hidden="true">{reaction.authors.length}</span>
                  </span>
              })}
            </div>}
            <span className="support-chat-meta">
              <time dateTime={message.createdAt}>{supportTime(message.createdAt, locale)}</time>
              {own && <span className={`support-chat-status${message.read ? ' is-read' : ''}`} role="img" aria-label={uiText(status)} title={uiText(status)}>{message.sending ? <Clock3 size={12} /> : message.read ? <CheckCheck size={13} /> : <Check size={13} />}</span>}
            </span>
          </div>
        )
      })}
      {actionError && <p className="support-chat-error support-chat-action-error" role="alert"><AlertTriangle size={15} /><span>{uiText(actionError)}</span></p>}
      {menu && open && <MessageMenu at={menu} onClose={closeMenu}
        mine={new Set(reactionsOf(open).filter((reaction) => reaction.authors.includes(viewer)).map((reaction) => reaction.emoji))}
        onReact={onReact && menu.kind !== 'copy' ? (emoji) => toggle(open, emoji) : undefined}
        onReply={onReply && menu.kind !== 'copy' ? () => onReply({ message: open, name: nameOf(open.author) }) : undefined}
        onCopy={menu.kind !== 'actions' && copyable(open) ? () => void navigator.clipboard.writeText(words(open)).catch(() => {}) : undefined}
        onEdit={onEdit && editable(open) ? () => onEdit(open) : undefined}
        onDelete={onDelete ? () => {
          setActionError('')
          void onDelete(open).catch((reason: unknown) => setActionError(cleanIpcError(reason) || 'Не удалось удалить сообщение'))
        } : undefined} />}
    </div>
  )
}

/** The message a message answers, above its words: who wrote it and a short excerpt; a click shows the original. */
function MessageQuote({ quote, name, locale, onJump }: { quote: SupportReplyQuote; name: string; locale: 'ru' | 'en'; onJump?: () => void }) {
  const body = <><strong>{name}</strong><span>{quoteBody(quote, locale)}</span></>
  return onJump
    ? <button type="button" className="support-chat-quote" onClick={onJump} title={uiText('Показать сообщение')}>{body}</button>
    : <div className="support-chat-quote">{body}</div>
}

/**
 * A sticker's picture: a built-in one from the app (support/stickers.ts), an owner's from the server
 * (support/stickerCatalog.ts); a plain tag while it has none or it does not load. `label`: its alternative text (a built-in
 * one has its caption beside it).
 */
function StickerImage({ id, label }: { id: string; label?: string }) {
  const url = stickerPictureSrc(id)
  const [failed, setFailed] = useState('')
  return url && failed !== url
    ? <img src={url} alt={label ?? ''} draggable={false} decoding="async" onError={() => setFailed(url)} />
    : <span className="support-chat-sticker-blank" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>🏷️</span>
}

/** The tab of the built-in pack; the others are the owner's packs by their id. */
const BUILT_IN_TAB = 'built-in'
/** The pack chosen last: the picker opens on it again (while the app runs). */
let lastStickerTab = BUILT_IN_TAB
const rememberStickerTab = (id: string) => { lastStickerTab = id }

/**
 * The sticker picker (owner, 07.11.2026: «И там я буду делать паки стикеров. Которые по нажатию кнопки добавить будут
 * добавляться в приложение на ПК и телефон»): a tab per pack — the built-in one first («Raid OS»), then the owner's
 * published packs under their own names (never passed through uiText), read from the server as it opens
 * (support/stickerCatalog.ts) — and the pack's stickers; a click sends one at once.
 */
function StickerPicker({ locale, disabled, onPick }: { locale: 'ru' | 'en'; disabled: boolean; onPick: (id: string) => void }) {
  const catalog = useStickerCatalog(true)
  const [tab, setTab] = useState(lastStickerTab)
  const pack = catalog.packs.find((entry) => entry.id === tab)
  // A pack that is gone (taken back by the owner) leaves the built-in one.
  const current = pack ? pack.id : BUILT_IN_TAB
  const choose = (id: string) => { rememberStickerTab(id); setTab(id) }
  const tabs = [{ id: BUILT_IN_TAB, name: 'Raid OS' }, ...catalog.packs.map((entry) => ({ id: entry.id, name: entry.name }))]
  const name = tabs.find((entry) => entry.id === current)!.name
  return <div className="support-chat-picker is-stickers" role="group" aria-label={uiText('Стикеры')}>
    {tabs.length > 1 && <div className="support-chat-sticker-tabs" role="tablist" aria-label={uiText('Паки стикеров')}>
      {tabs.map((entry) => <button key={entry.id} type="button" role="tab" aria-selected={entry.id === current} title={entry.name} onClick={() => choose(entry.id)}>{entry.name}</button>)}
    </div>}
    <div className={`support-chat-sticker-grid${pack ? ' is-owner' : ''}`} role={tabs.length > 1 ? 'tabpanel' : undefined} aria-label={tabs.length > 1 ? name : undefined}>
      {pack
        ? pack.stickers.map((sticker, index) => {
          const label = `${uiText('Стикер')} ${index + 1}`
          return <button key={sticker.id} type="button" disabled={disabled} aria-label={label} title={`${pack.name} · ${index + 1}`} onClick={() => onPick(sticker.id)}>
            <StickerImage id={sticker.id} />
          </button>
        })
        : SUPPORT_STICKERS.map((sticker) => {
          const caption = locale === 'en' ? sticker.en : sticker.ru
          return <button key={sticker.id} type="button" disabled={disabled} aria-label={caption} title={caption} onClick={() => onPick(sticker.id)}>
            <StickerImage id={sticker.id} />
            <span>{caption}</span>
          </button>
        })}
    </div>
    {catalog.loading && !catalog.packs.length && <p className="support-chat-sticker-note" role="status"><LoaderCircle className="spin" size={13} />{uiText('Загружаем стикеры…')}</p>}
  </div>
}

/** A finger lifted this soon after the menu opened under it is the long press ending, not a choice. */
const TOUCH_SETTLE_MS = 400

/**
 * A message's menu at the pointer (above the finger on the phone), kept inside the window: the reactions, «Ответить» and
 * «Копировать». A click outside, Escape, scrolling or the window losing focus closes it. Rendered into <body>: the
 * conversation scrolls and clips.
 */
function MessageMenu({ at, mine, onReact, onReply, onCopy, onEdit, onDelete, onClose }: {
  at: MenuAt
  mine: Set<string>
  onReact?: (emoji: string) => void
  onReply?: () => void
  onCopy?: () => void
  onEdit?: () => void
  onDelete?: () => void
  onClose: () => void
}) {
  const box = useRef<HTMLDivElement>(null)
  /** «Удалить» was pressed once: the second press deletes. */
  const [sure, setSure] = useState(false)
  const settled = useRef(!at.touch)
  useEscapeLayer(true, onClose)
  useEffect(() => {
    if (!at.touch) return
    settled.current = false
    const timer = setTimeout(() => { settled.current = true }, TOUCH_SETTLE_MS)
    return () => clearTimeout(timer)
  }, [at])
  useLayoutEffect(() => {
    const node = box.current
    if (!node) return
    const { width, height } = node.getBoundingClientRect()
    const above = at.y - height - 14
    const top = at.touch && above >= 8 ? above : Math.min(at.y, window.innerHeight - height - 8)
    node.style.left = `${Math.max(8, Math.min(at.x, window.innerWidth - width - 8))}px`
    node.style.top = `${Math.max(8, top)}px`
    node.style.visibility = 'visible'
  }, [at])
  useEffect(() => {
    const away = (event: Event) => { if (!(event.target instanceof Node && box.current?.contains(event.target))) onClose() }
    document.addEventListener('pointerdown', away, true)
    document.addEventListener('scroll', onClose, true)
    window.addEventListener('resize', onClose)
    window.addEventListener('blur', onClose)
    return () => {
      document.removeEventListener('pointerdown', away, true)
      document.removeEventListener('scroll', onClose, true)
      window.removeEventListener('resize', onClose)
      window.removeEventListener('blur', onClose)
    }
  }, [onClose])
  const choose = (action: () => void) => {
    if (!settled.current) return
    onClose()
    action()
  }
  return createPortal(<div ref={box} className="support-chat-menu" role="menu" aria-label={uiText('Действия с сообщением')} style={{ visibility: 'hidden' }}
    onMouseDown={(event) => event.stopPropagation()} onContextMenu={(event) => event.preventDefault()}>
    {onReact && <div className="support-chat-menu-reactions" role="group" aria-label={uiText('Реакции')}>
      {SUPPORT_REACTIONS.map((emoji) => <button key={emoji} type="button" role="menuitemcheckbox" aria-checked={mine.has(emoji)} aria-label={emoji}
        className={mine.has(emoji) ? 'is-mine' : undefined} onClick={() => choose(() => onReact(emoji))}>{emoji}</button>)}
    </div>}
    {onReply && <button type="button" role="menuitem" className="support-chat-menu-item" onClick={() => choose(onReply)}><Reply size={15} aria-hidden="true" />{uiText('Ответить')}</button>}
    {onCopy && <button type="button" role="menuitem" className="support-chat-menu-item" onClick={() => choose(onCopy)}><Copy size={15} aria-hidden="true" />{uiText('Копировать')}</button>}
    {onEdit && <button type="button" role="menuitem" className="support-chat-menu-item" onClick={() => choose(onEdit)}><Pencil size={15} aria-hidden="true" />{uiText('Редактировать')}</button>}
    {onDelete && <button type="button" role="menuitem" className={`support-chat-menu-item is-danger${sure ? ' is-sure' : ''}`}
      onClick={() => { if (!settled.current) return; if (sure) choose(onDelete); else setSure(true) }}><Trash2 size={15} aria-hidden="true" />{uiText(sure ? 'Точно удалить?' : 'Удалить')}</button>}
  </div>, document.body)
}

/** A thumbnail's size: the image's own proportions within a box (smaller when there are several). */
function thumbSize(attachment: SupportAttachment, count: number) {
  const [maxWidth, maxHeight] = count === 1 ? [240, 200] : [150, 120]
  const scale = Math.min(1, maxWidth / attachment.width, maxHeight / attachment.height)
  return { width: Math.max(48, Math.round(attachment.width * scale)), height: Math.max(40, Math.round(attachment.height * scale)) }
}

/**
 * A message's screenshots as thumbnails, sized before they arrive (the conversation does not jump); a click opens them
 * full size (components/ImageViewer.tsx, the viewer of the reports' screenshots in «Заявки»).
 */
function MessageImages({ attachments, viewer }: { attachments: SupportAttachment[]; viewer: SupportMessage['author'] }) {
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [failed, setFailed] = useState<Record<string, boolean>>({})
  const [viewing, setViewing] = useState<number | null>(null)
  const ids = attachments.map((attachment) => attachment.id).join(',')
  useEffect(() => {
    let alive = true
    for (const id of ids.split(',')) {
      supportAttachmentImage(id, viewer).then(
        (url) => { if (alive) setUrls((current) => ({ ...current, [id]: url })) },
        () => { if (alive) setFailed((current) => ({ ...current, [id]: true })) },
      )
    }
    return () => { alive = false }
  }, [ids, viewer])
  const shown = attachments.filter((attachment) => urls[attachment.id])
  return (
    <div className="support-chat-images">
      {attachments.map((attachment, index) => {
        const url = urls[attachment.id]
        const label = `${uiText('Скриншот')} ${index + 1}`
        return (
          <button key={attachment.id} type="button" className="support-chat-image" style={thumbSize(attachment, attachments.length)} disabled={!url}
            onClick={() => setViewing(shown.indexOf(attachment))} aria-label={`${uiText('Открыть скриншот')} ${index + 1}`} title={uiText(url ? 'Открыть во весь размер' : failed[attachment.id] ? 'Скриншот недоступен' : 'Загружаем скриншот…')}>
            {url ? <img src={url} alt={label} /> : failed[attachment.id] ? <ImageOff size={18} aria-hidden="true" /> : <LoaderCircle className="spin" size={16} aria-hidden="true" />}
          </button>
        )
      })}
      {viewing !== null && viewing >= 0 && viewing < shown.length && <ImageViewer images={shown.map((attachment) => urls[attachment.id]!)} index={viewing} onIndex={setViewing} onClose={() => setViewing(null)} />}
    </div>
  )
}

/** A screenshot waiting in the box: scaled down already (src/notices/imageResize.ts), sent with the next message. */
interface PendingShot { key: number; name: string; preview: string; data: string }
let nextShotKey = 1
/**
 * The box under the conversation: Enter sends, Shift+Enter starts a new line, up to 2000 characters.
 *
 * Without waiting (owner, 15.11.2026: «после отправки сообщения нельзя сразу отправить второе: клавиатура больше не
 * открывается. Отправка долго думает»): the box empties the moment a message is handed to `onSend` and stays ready, the
 * cursor and the phone's keyboard stay in it (the send button never takes the focus); the conversation shows the message on
 * its way (supportChatTools.ts useSupportOutbox). When sending fails, the words and screenshots come back into the box with
 * the reason above it.
 *
 * With `allowImages`, screenshots too (owner, 15.10.2026): the paperclip, a paste (Ctrl+V) or a drop anywhere (app/fileSink.ts;
 * `dropZone`, else the box, lights up) adds up to four PNG / JPEG / WEBP, each at most 5 MB, scaled down to 1920 px like the photos
 * of the owner's announcements. A message may be screenshots only. They are not passed on to a dialog under the chat
 * (the bug report takes pastes too).
 *
 * Emoji and stickers (owner, 07.11.2026: «И просто отправлять смайлики. Добавь смайлики всякие… стикеры в стиле Таркова»):
 * with `allowEmoji`, the smile opens a grid of emoji put in at the cursor; with `allowStickers`, the sticker button opens the packs
 * (StickerPicker: the built-in one and the owner's published ones), and a sticker is sent at once as a message of its own. `replyTo` (from «Ответить» in the conversation): shown above the box
 * with «×» (`onCancelReply`, also Escape), sent with the next message or sticker and then gone.
 *
 * `editing` (the owner's «Редактировать», owner 15.11.2026): the box takes the message's words, «Сохранить» hands the new
 * ones to `onEdit`; «×» or Escape (`onCancelEdit`) leaves them. What was in the box before comes back afterwards.
 */
export function SupportComposer({ onSend, placeholder, autoFocus = false, allowImages = false, allowEmoji = false, allowStickers = false, allowTemplates = false, dropZone, replyTo, onCancelReply, editing, onEdit, onCancelEdit }: {
  onSend: (text: string, images: SupportImageUpload[], extra: SupportSendExtra) => Promise<unknown>
  placeholder: string
  autoFocus?: boolean
  allowImages?: boolean
  allowEmoji?: boolean
  allowStickers?: boolean
  /** «Отправить шаблон»: the owner's ready answers (supportTemplates.ts), the owner's chats only. */
  allowTemplates?: boolean
  dropZone?: RefObject<HTMLElement | null>
  replyTo?: SupportReplyTarget | null
  onCancelReply?: () => void
  editing?: SupportEditTarget | null
  onEdit?: (message: SupportMessage, text: string) => unknown
  onCancelEdit?: () => void
}) {
  const { locale } = useLocale()
  const mobile = useMobileLayout()
  const [text, setText] = useState('')
  const [shots, setShots] = useState<PendingShot[]>([])
  const [preparing, setPreparing] = useState(0)
  const [error, setError] = useState('')
  const [picker, setPicker] = useState<'emoji' | 'sticker' | 'template' | null>(null)
  // A template's picture being read before it goes.
  const [templating, setTemplating] = useState(false)
  const input = useRef<HTMLTextAreaElement>(null)
  const form = useRef<HTMLFormElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  // Where the cursor goes after an emoji was put in (or the words of a message to edit).
  const caret = useRef<number | null>(null)
  // Screenshots taken and being scaled down: what is left of the four.
  const taken = useRef(0)
  const edited = editing && onEdit ? editing : null
  const empty = edited
    ? !cleanSupportText(text) && !edited.message.attachments?.length
    : !cleanSupportText(text) && !shots.length
  const full = shots.length + preparing >= SUPPORT_IMAGE_LIMITS.files
  const replyId = edited ? undefined : replyTo?.message.id
  const closePicker = useCallback(() => setPicker(null), [])
  const cancelReply = useCallback(() => onCancelReply?.(), [onCancelReply])
  const cancelEdit = useCallback(() => onCancelEdit?.(), [onCancelEdit])
  useEscapeLayer(picker !== null, closePicker)
  useEscapeLayer(replyId !== undefined, cancelReply)
  useEscapeLayer(edited !== null, cancelEdit)
  // «Ответить»: the cursor goes to the box.
  useEffect(() => { if (replyId !== undefined) input.current?.focus() }, [replyId])
  // «Редактировать»: the message's words (or the ones a failed save gave back) in the box, the cursor after them; when the
  // edit ends, what was in the box before. Only a new edit or its end changes the box, never the words typed meanwhile.
  const [shownEdit, setShownEdit] = useState<SupportEditTarget | null>(null)
  // The words in the box before «Редактировать»: back once the edit is saved or left.
  const [aside, setAside] = useState<string | null>(null)
  if (shownEdit !== edited) {
    setShownEdit(edited)
    if (edited) {
      if (aside === null) setAside(text)
      setText(edited.draft ?? supportOwnWords(edited.message))
      setError(edited.error ? uiText(edited.error) : '')
      setPicker(null)
    } else if (aside !== null) {
      setText(aside)
      setAside(null)
    }
  }
  useEffect(() => {
    const box = input.current
    if (!edited || !box) return
    box.focus()
    box.setSelectionRange(box.value.length, box.value.length)
  }, [edited])
  useLayoutEffect(() => {
    const at = caret.current
    const box = input.current
    if (at === null || !box) return
    caret.current = null
    // No keyboard popping up on the phone for every emoji.
    if (!mobile) box.focus()
    box.setSelectionRange(at, at)
  }, [text, mobile])

  const addFiles = useCallback(async (files: File[]) => {
    if (!allowImages || !files.length) return
    const problems = new Set<string>()
    const accepted: File[] = []
    for (const file of files) {
      if (!SUPPORT_IMAGE_TYPES.includes(file.type)) { problems.add('Можно прикрепить только PNG, JPEG или WEBP.'); continue }
      if (file.size > SUPPORT_IMAGE_LIMITS.fileBytes) { problems.add('Каждый скриншот — не больше 5 МБ.'); continue }
      if (taken.current + accepted.length >= SUPPORT_IMAGE_LIMITS.files) { problems.add(`Не больше ${SUPPORT_IMAGE_LIMITS.files} скриншотов.`); continue }
      accepted.push(file)
    }
    const say = () => setError([...problems].map((problem) => uiText(problem)).join(' '))
    say()
    if (!accepted.length) return
    taken.current += accepted.length
    setPreparing((count) => count + accepted.length)
    const prepared = await Promise.all(accepted.map(async (file): Promise<PendingShot | null> => {
      try {
        const image = await prepareNoticeImage(file)
        return { key: nextShotKey++, name: file.name || 'screenshot.png', preview: image.preview, data: image.data }
      } catch {
        problems.add('Не удалось прочитать файл.')
        return null
      }
    }))
    const ready = prepared.filter((shot): shot is PendingShot => shot !== null)
    taken.current -= accepted.length - ready.length
    setPreparing((count) => count - accepted.length)
    if (ready.length) setShots((current) => [...current, ...ready])
    say()
  }, [allowImages])
  // Taken here wherever they land, never opened by the app nor passed to a dialog under it.
  useFileSink(allowImages, {
    take: (files) => void addFiles(files),
    area: () => dropZone?.current ?? form.current,
    focus: () => input.current?.focus(),
    dragging: (on) => (dropZone?.current ?? form.current)?.classList.toggle('is-dropping', on),
  })
  const extra = (): SupportSendExtra => (replyId !== undefined ? { replyTo: replyId } : {})
  /** Sending failed: the words and screenshots back in the box (before anything typed since), with the reason. */
  const giveBack = (words: string, sent: PendingShot[], reason: unknown) => {
    setText((current) => {
      if (!words) return current
      const joined = current.trim() ? `${words}\n${current}` : words
      return joined.length <= SUPPORT_MESSAGE_MAX ? joined : current
    })
    const back = sent.slice(0, Math.max(0, SUPPORT_IMAGE_LIMITS.files - taken.current))
    if (back.length) {
      taken.current += back.length
      setShots((current) => [...back, ...current])
    }
    setError(uiText(cleanIpcError(reason)))
  }
  const submit = () => {
    if (empty || preparing) return
    // The keyboard stays: the focus never left the box, and it comes back in the same tap.
    input.current?.focus()
    setError('')
    setPicker(null)
    if (edited) {
      // What was in the box before comes back when the edit ends.
      void onEdit!(edited.message, text)
      return
    }
    const words = text
    const sent = shots
    setText('')
    setShots([])
    taken.current = 0
    onCancelReply?.()
    onSend(words, sent.map((shot) => ({ data: shot.data })), extra()).catch((reason: unknown) => giveBack(words, sent, reason))
  }
  /** A sticker goes at once, as a message of its own; the words and screenshots in the box stay for the next one. */
  const sendSticker = (id: string) => {
    setError('')
    setPicker(null)
    onCancelReply?.()
    onSend('', [], { ...extra(), sticker: id }).catch((reason: unknown) => setError(uiText(cleanIpcError(reason))))
  }
  /** A template goes at once with its picture, as a message of its own; what is in the box stays for the next one. */
  const sendTemplate = (template: SupportTemplate) => {
    setError('')
    setPicker(null)
    setTemplating(true)
    const reply = extra()
    onCancelReply?.()
    templateMessage(template)
      .then(({ text: words, images }) => onSend(words, images, reply))
      .catch((reason: unknown) => setError(uiText(cleanIpcError(reason))))
      .finally(() => setTemplating(false))
  }
  /** Puts an emoji in at the cursor (in place of what is selected), within the 2000 characters. */
  const insert = (emoji: string) => {
    const box = input.current
    const start = box?.selectionStart ?? text.length
    const end = box?.selectionEnd ?? text.length
    const next = `${text.slice(0, start)}${emoji}${text.slice(end)}`
    if (next.length > SUPPORT_MESSAGE_MAX) return
    caret.current = start + emoji.length
    setText(next)
    if (error) setError('')
  }
  const remove = (key: number) => {
    taken.current -= 1
    setShots((current) => current.filter((shot) => shot.key !== key))
  }
  const onKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
    event.preventDefault()
    submit()
  }
  const togglePicker = (kind: 'emoji' | 'sticker' | 'template') => setPicker((current) => (current === kind ? null : kind))
  return (
    <form ref={form} className={`support-chat-compose${edited ? ' is-editing' : ''}`} onSubmit={(event) => { event.preventDefault(); submit() }}>
      {error && <div className="support-chat-error" role="alert"><AlertTriangle size={15} /><span>{error}</span></div>}
      {edited ? <div className="support-chat-replying is-editing" role="group" aria-label={uiText('Редактирование')}>
        <Pencil size={15} aria-hidden="true" />
        <div className="support-chat-quote">
          <strong>{uiText('Редактирование')}</strong>
          <span>{quoteBody(replyQuoteOf(edited.message), locale)}</span>
        </div>
        <button type="button" className="icon-button" onClick={cancelEdit} aria-label={uiText('Отменить редактирование')} title={uiText('Отменить редактирование')}><X size={14} /></button>
      </div> : replyTo && <div className="support-chat-replying" role="group" aria-label={uiText('Ответ на сообщение')}>
        <Reply size={15} aria-hidden="true" />
        <div className="support-chat-quote">
          <strong>{replyTo.name}</strong>
          <span>{quoteBody(replyQuoteOf(replyTo.message), locale)}</span>
        </div>
        <button type="button" className="icon-button" onClick={cancelReply} aria-label={uiText('Отменить ответ')} title={uiText('Отменить ответ')}><X size={14} /></button>
      </div>}
      {!edited && (shots.length > 0 || preparing > 0) && <ul className="support-chat-shots" aria-label={uiText('Скриншоты к сообщению')}>
        {shots.map((shot) => <li key={shot.key}>
          <img src={shot.preview} alt={shot.name} />
          <button type="button" onClick={() => remove(shot.key)} aria-label={`${uiText('Убрать скриншот')} ${shot.name}`} title={uiText('Убрать скриншот')}><X size={13} /></button>
        </li>)}
        {preparing > 0 && <li className="is-preparing" role="status" aria-label={uiText('Готовим скриншот…')}><LoaderCircle className="spin" size={16} /></li>}
      </ul>}
      {picker === 'emoji' && <div className="support-chat-picker is-emoji" role="group" aria-label={uiText('Смайлики')}>
        {SUPPORT_EMOJI.map((emoji) => <button key={emoji} type="button" aria-label={emoji} onClick={() => insert(emoji)}>{emoji}</button>)}
      </div>}
      {picker === 'sticker' && !edited && <StickerPicker locale={locale} disabled={false} onPick={sendSticker} />}
      {picker === 'template' && !edited && <div className="support-chat-picker is-templates" role="group" aria-label={uiText('Шаблоны')}>
        {SUPPORT_TEMPLATES.map((template) => <button key={template.id} type="button" onClick={() => sendTemplate(template)}>
          {template.images[0] && <img src={template.images[0]} alt="" />}
          <span><strong>{uiText(template.title)}</strong><small>{uiText('Сообщение и скриншот — отправится сразу')}</small></span>
          <Send size={15} aria-hidden="true" />
        </button>)}
      </div>}
      <div className="support-chat-compose-row">
        {allowImages && <>
          <button type="button" className="button ghost support-chat-attach" disabled={full || Boolean(edited)} onClick={() => fileInput.current?.click()}
            aria-label={uiText('Прикрепить скриншот')} title={uiText('Прикрепить скриншот: до 4 изображений PNG, JPEG или WEBP, каждое до 5 МБ. Можно вставить из буфера (Ctrl+V) или перетащить в окно.')}>
            <Paperclip size={17} />
          </button>
          <input ref={fileInput} type="file" hidden multiple accept="image/png,image/jpeg,image/webp" aria-label={uiText('Скриншоты')} onChange={(event) => { void addFiles(Array.from(event.target.files ?? [])); event.target.value = '' }} />
        </>}
        {allowEmoji && <button type="button" className={`button ghost support-chat-attach support-chat-tool${picker === 'emoji' ? ' is-active' : ''}`} aria-expanded={picker === 'emoji'}
          onClick={() => togglePicker('emoji')} aria-label={uiText('Смайлики')} title={uiText('Смайлики')}>
          <Smile size={17} />
        </button>}
        {allowStickers && <button type="button" className={`button ghost support-chat-attach support-chat-tool${picker === 'sticker' ? ' is-active' : ''}`} aria-expanded={picker === 'sticker'} disabled={Boolean(edited)}
          onClick={() => togglePicker('sticker')} aria-label={uiText('Стикеры')} title={uiText('Стикеры')}>
          <Sticker size={17} />
        </button>}
        {allowTemplates && <button type="button" className={`button ghost support-chat-attach support-chat-tool${picker === 'template' ? ' is-active' : ''}`} aria-expanded={picker === 'template'} disabled={Boolean(edited) || templating}
          onClick={() => togglePicker('template')} aria-label={uiText('Отправить шаблон')} title={uiText('Отправить шаблон')}>
          {templating ? <LoaderCircle size={17} className="spin" /> : <FileText size={17} />}
        </button>}
        <textarea
          ref={input}
          className="input support-chat-input"
          value={text}
          rows={2}
          maxLength={SUPPORT_MESSAGE_MAX}
          autoFocus={autoFocus}
          enterKeyHint={edited ? 'done' : 'send'}
          placeholder={uiText(placeholder)}
          aria-label={uiText('Сообщение')}
          onChange={(event) => { setText(event.target.value); if (error) setError('') }}
          onKeyDown={onKeyDown}
        />
        {/* A press here never takes the focus from the box: the phone's keyboard stays open for the next message. */}
        <button type="submit" className="button primary" disabled={empty || preparing > 0} onMouseDown={(event) => event.preventDefault()}>
          {edited ? <Check size={15} /> : <Send size={15} />}<span>{uiText(edited ? 'Сохранить' : 'Отправить')}</span>
        </button>
      </div>
      <div className="support-chat-foot">
        <small className="support-chat-hint">{uiText(allowImages ? 'Enter — отправить, Shift+Enter — новая строка, Ctrl+V — вставить скриншот' : 'Enter — отправить, Shift+Enter — новая строка')}</small>
        {text.length > SUPPORT_MESSAGE_MAX - 200 && <small className="support-chat-count">{text.length} / {SUPPORT_MESSAGE_MAX}</small>}
      </div>
    </form>
  )
}
