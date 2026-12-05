import { useEffect, useId, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import type { ModeProgress, Quest } from '../domain/types'
import { uiText } from '../i18n/renderText'
import { questAppliesToMap } from '../progression/questLocation'
import { currentStoryStageIndex } from '../progression/requirementEngine'
import { markQuestsAsked, readAskedQuests, shownByConditionsOnly } from './unloggedQuests'

/**
 * The map in a raid (owner, 06.12.2026, report 300: «если входят в рейд с этим квестом, то должно появиться окно на карте один
 * раз при появлении этого квеста, с уведомлением о том, что этот квест не записывается игрой в логи и его нужно отметить
 * вручную»). Lightkeeper's and the BTR driver's quests current by their conditions only, on the raid's map, each asked about once.
 */
export function UnloggedQuestPrompt({ quests, progress, raidMapId, profileId, mode, onTake }: {
  quests: Quest[]
  progress: ModeProgress
  raidMapId: string | null
  profileId: string
  mode: string
  onTake: (questIds: string[]) => void
}) {
  const [closed, setClosed] = useState('')
  const asking = useMemo(() => {
    if (!raidMapId) return []
    const asked = readAskedQuests(profileId, mode)
    return quests.filter((quest) => shownByConditionsOnly(quest, progress) && !asked.has(quest.id)
      && questAppliesToMap(quest, raidMapId, currentStoryStageIndex(quest, progress)))
  }, [quests, progress, raidMapId, profileId, mode])
  const key = asking.map((quest) => quest.id).join(',')
  if (!key || closed === key) return null
  const close = (take: boolean) => {
    const ids = asking.map((quest) => quest.id)
    markQuestsAsked(profileId, mode, ids)
    if (take) onTake(ids)
    setClosed(key)
  }
  return <UnloggedQuestDialog quests={asking} onTake={() => close(true)} onClose={() => close(false)} />
}

function UnloggedQuestDialog({ quests, onTake, onClose }: { quests: Quest[]; onTake: () => void; onClose: () => void }) {
  const titleId = useId()
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return createPortal(
    <div className="registration-overlay raid-documents-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="panel registration-dialog raid-documents-dialog unlogged-quest-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <button type="button" className="registration-close" onClick={onClose} aria-label={uiText('Закрыть')}><X size={18} /></button>
        <h2 id={titleId}>{uiText(quests.length > 1 ? 'Эти квесты отмечаются вручную' : 'Этот квест отмечается вручную')}</h2>
        <ul className="unlogged-quest-list">{quests.map((quest) => <li key={quest.id}><strong>{uiText(quest.name)}</strong> · {uiText(quest.trader)}</li>)}</ul>
        <p className="raid-documents-lead">{uiText('Игра не записывает этот квест в логи, поэтому приложение не видит, взяли вы его или нет. Отметьте его вручную: «В текущие», когда взяли, и «Выполнено», когда сдали.')}</p>
        <div className="raid-documents-actions">
          <button type="button" className="button ghost" onClick={onClose}>{uiText('Понятно')}</button>
          <button type="button" className="button primary" autoFocus onClick={onTake}>{uiText('Я его взял')}</button>
        </div>
      </section>
    </div>,
    document.body,
  )
}
