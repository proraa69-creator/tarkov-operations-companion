import { Fragment, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Check, ChevronRight, Clock, ExternalLink, MapPin } from 'lucide-react'
import type { Quest } from '../domain/types'
import { uiText } from '../i18n/renderText'
import { useTarkovData } from '../data/DataProvider'
import { questMapsLabel } from '../progression/questLocation'
import type { TaskAvailability } from '../progression/requirementEngine'
import { questCardHref } from '../quests/questCardLink'
import { QuestGuidePhotos } from './QuestGuidePhotos'
import { copyNameProps } from './copyName'
import { firstStepOf, questPath, pathStepState, type PathStepState } from './kappaPath'
import '../styles/kappaPath.css'

const STATE_LABELS: Record<PathStepState, string> = { done: 'Выполнено', active: 'Текущее', open: 'Не выполнено' }

/**
 * «Задания для Каппы» → a key task (owner, 30.11.2026: «появляется дорожка пути сверху… те квесты, которые у меня уже
 * выполнены по базе, они подсвечиваются зеленым. Желтым горит текущий квест… при нажатии на любой… снизу появится
 * информация короткая об этом квесте. Что нужно сделать, фото»): the quests leading to it as a track, and the picked
 * step under it.
 */
export function KappaQuestPath({ target, quests, availability, onBack }: { target: Quest; quests: readonly Quest[]; availability: Map<string, TaskAvailability>; onBack: () => void }) {
  const path = useMemo(() => questPath(target, quests), [target, quests])
  const states = useMemo(() => path.map((quest) => pathStepState(availability.get(quest.id))), [path, availability])
  const [picked, setPicked] = useState(() => firstStepOf(path, states))
  const step = path[Math.min(picked, path.length - 1)]
  const done = states.filter((state) => state === 'done').length
  return <div className="kappa-path">
    <div className="kappa-path-head">
      <button type="button" className="button small kappa-path-back" onClick={onBack}><ArrowLeft size={14} aria-hidden="true" />{uiText('Назад')}</button>
      <div className="kappa-path-title">
        <span className="eyebrow">{uiText('Путь к заданию')}</span>
        <strong>{uiText(target.name)}</strong>
      </div>
      <span className="tag brass">{uiText(`Выполнено ${done} из ${path.length}`)}</span>
    </div>
    <ol className="kappa-path-track" aria-label={uiText('Путь к заданию')}>
      {/* the arrow rides with the step after it, so a wrapped row never ends on an arrow */}
      {path.map((quest, index) => <Fragment key={quest.id}>
        <li className="kappa-path-item">
          {index > 0 && <ChevronRight className="kappa-path-arrow" size={14} aria-hidden="true" />}
          <button type="button" className={`kappa-path-step is-${states[index]}${quest === step ? ' is-picked' : ''}`} aria-current={quest === step ? 'step' : undefined} onClick={() => setPicked(index)} title={uiText(STATE_LABELS[states[index]!])}>
            <span className="kappa-path-mark" aria-hidden="true">{states[index] === 'done' ? <Check size={11} /> : states[index] === 'active' ? <Clock size={10} /> : index + 1}</span>
            <span className="kappa-path-name">{uiText(quest.name)}</span>
          </button>
        </li>
      </Fragment>)}
    </ol>
    {step && <PathStep key={step.id} quest={step} state={states[path.indexOf(step)]!} />}
  </div>
}

/** The picked step: whose it is, where, what to do, the places' photos, and the way to its full card. */
function PathStep({ quest, state }: { quest: Quest; state: PathStepState }) {
  const { data } = useTarkovData()
  const maps = quest.anyMap ? 'Любая карта' : questMapsLabel(quest, data.maps, 6)
  const objectives = quest.objectiveDetails?.length ? quest.objectiveDetails.map((objective) => objective.description) : quest.objectives
  return <section className={`kappa-path-card is-${state}`}>
    <div className="kappa-path-card-head">
      <div>
        <span className="eyebrow">{uiText(quest.trader)}{quest.level > 1 ? ` · ${uiText(`уровень ${quest.level}`)}` : ''}</span>
        <h3 {...copyNameProps(uiText(quest.name))}>{uiText(quest.name)}</h3>
        <div className="kappa-path-tags">
          <span className={`tag${state === 'done' ? ' green' : state === 'active' ? ' brass' : ''}`}>{uiText(STATE_LABELS[state])}</span>
          {quest.kappa && <span className="tag brass">{uiText('капа')}</span>}
          {maps && <span className="tag"><MapPin size={11} aria-hidden="true" /> {uiText(maps)}</span>}
        </div>
      </div>
      <Link className="button small" to={questCardHref(quest)}><ExternalLink size={13} aria-hidden="true" />{uiText('Открыть задание')}</Link>
    </div>
    <div className="kappa-path-card-body">
      <div className="detail-section">
        <h4>{uiText('Что нужно сделать')}</h4>
        {objectives.length
          ? <ol className="kappa-path-objectives">{objectives.map((text, index) => <li key={index}>{uiText(text)}</li>)}</ol>
          : <p className="dim">{uiText(quest.description)}</p>}
      </div>
      <QuestGuidePhotos quest={quest} />
    </div>
  </section>
}
