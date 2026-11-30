import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { Lock, LockOpen, X } from 'lucide-react'
import { uiText } from '../i18n/renderText'
import type { OverviewEditor } from './useOverviewEditor'

/**
 * One block of the PC Overview, at its place on the free grid (`style`). In the editing mode a dashed frame covers it: the whole block
 * is the handle (owner, 27.11.2026: «посередине вот эти точки убери… а крестик оставь… Нажимаешь и переносишь блоки»), the content
 * underneath stays visible but does not react (inert), and a block that is empty right now (no squad) shows a small placeholder so it
 * can still be placed. At the top right: the cross and, right of it, the lock that pins the block where it stands.
 */
export function OverviewBlock({ editor, id, label, className, style, children }: {
  editor: OverviewEditor
  id: string
  label: string
  className?: string
  style?: CSSProperties
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const { register } = editor
  useLayoutEffect(() => {
    register(id, ref.current)
    return () => register(id, null)
  }, [id, register])

  const editing = editor.editing
  const pinned = editing && editor.isPinned(id)
  const classes = ['overview-block', editing && 'is-editing', pinned && 'is-pinned', className].filter(Boolean).join(' ')
  const pinText = uiText(pinned ? 'Открепить блок' : 'Закрепить блок')
  return <div ref={ref} className={classes} data-block={id} style={style}>
    <div className="overview-block-content" inert={editing}>{children}</div>
    {editing && <div
      className="overview-veil"
      role="button"
      tabIndex={0}
      aria-roledescription={uiText('перемещаемый блок')}
      aria-label={pinned ? uiText(label) : `${uiText(label)}. ${uiText('Перетащите мышью или двигайте стрелками.')}`}
      aria-disabled={pinned || undefined}
      title={uiText(label)}
      data-label={uiText(label)}
      data-empty={uiText('сейчас скрыт')}
      {...editor.handlers(id)}
    />}
    {/* Off the Overview until «Сбросить» (owner, 17.11.2026). Not inside the veil: a press on it must not pick the block up. */}
    {editing && <button type="button" className="overview-remove" aria-label={`${uiText('Удалить блок')}: ${uiText(label)}`} title={uiText('Удалить блок')}
      onPointerDown={(event) => event.stopPropagation()} onClick={() => editor.remove(id)}><X size={13} aria-hidden="true" /></button>}
    {/* The lock, right of the cross (owner, 27.11.2026: «справа от крестика замочек… поставил замочек, и этот блок не двигается»). */}
    {editing && <button type="button" className="overview-pin" aria-pressed={pinned} aria-label={`${pinText}: ${uiText(label)}`} title={pinText}
      onPointerDown={(event) => event.stopPropagation()} onClick={() => editor.togglePin(id)}>
      {pinned ? <Lock size={12} aria-hidden="true" /> : <LockOpen size={12} aria-hidden="true" />}
    </button>}
  </div>
}
