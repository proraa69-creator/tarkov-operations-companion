import { useMemo, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react'
import type { GameMap, ModeProgress, Quest, TaskProgressStatus, Trader } from '../domain/types'
import { uiText } from '../i18n/renderText'
import { objectiveViews } from '../progression/objectiveProgress'
import { questMapsLabel } from '../progression/questLocation'
import { copyNameProps } from '../components/copyName'
import './questTraderGroups.css'

/** The trader's quests of the list, in the order the list has its first one. */
function groupByTrader<T extends Pick<Quest, 'trader'>>(quests: readonly T[]): Array<{ trader: string; quests: T[] }> {
  const groups = new Map<string, T[]>()
  for (const quest of quests) {
    const list = groups.get(quest.trader) ?? []
    list.push(quest)
    groups.set(quest.trader, list)
  }
  return [...groups].map(([trader, list]) => ({ trader, quests: list }))
}

/**
 * «Каталог заданий» on the PC (owner, 30.11.2026, variant 1 of four: «Вот такой у нас теперь будет блок квесты»): a narrow
 * list under each trader's portrait; a quest's line names its maps and how many of its objectives are done, the «капа»
 * mark, and a status only where it is not the list's own (done, failed).
 */
export function QuestTraderGroups({ quests, traders, maps, progress, statusOf, selectedId, onSelect, menuOf, tagsOf }: {
  quests: readonly Quest[]
  traders: readonly Trader[]
  maps: GameMap[]
  progress: ModeProgress
  statusOf: (quest: Quest) => TaskProgressStatus | 'unknown'
  selectedId?: string
  onSelect: (questId: string) => void
  menuOf: (quest: Quest) => ((event: ReactMouseEvent) => void) | undefined
  /** The quest's own marks (a manual mark). */
  tagsOf?: (quest: Quest) => ReactNode
}) {
  const groups = useMemo(() => groupByTrader(quests), [quests])
  const portraits = useMemo(() => new Map(traders.map((trader) => [trader.name, trader.imageUrl])), [traders])
  return <div className="quest-trader-groups">
    {groups.map(({ trader, quests: list }) => <section key={trader} className="quest-trader-group">
      <div className="quest-trader-head">
        {portraits.get(trader) ? <img src={portraits.get(trader)} alt="" /> : <span className="quest-trader-blank" aria-hidden="true" />}
        <span>{uiText(trader)}</span><span className="quest-trader-count">· {list.length}</span>
      </div>
      {list.map((quest) => {
        const views = objectiveViews(quest, progress)
        const done = views.filter((view) => view.done).length
        const place = quest.anyMap ? 'Любая карта' : questMapsLabel(quest, maps) || 'У торговца'
        const status = statusOf(quest)
        return <div key={quest.id} className={`catalog-card quest-catalog-card quest-map-row quest-compact-row${quest.id === selectedId ? ' selected' : ''}`} onContextMenu={menuOf(quest)}>
          <button type="button" className="quest-map-row-main" onClick={() => onSelect(quest.id)}>
            <span className="quest-card-copy">
              <h3 {...copyNameProps(uiText(quest.name))}>{uiText(quest.name)}</h3>
              <p>{uiText(place)}{views.length > 0 && <> · {uiText(`${done} из ${views.length} целей`)}</>}</p>
            </span>
          </button>
          <span className="quest-row-tags">
            {status === 'completed' && <span className="tag green">{uiText('Выполнено')}</span>}
            {status === 'failed' && <span className="tag danger">{uiText('Провалено')}</span>}
            {quest.kappa && <span className="tag brass">{uiText('капа')}</span>}
            {tagsOf?.(quest)}
          </span>
        </div>
      })}
    </section>)}
  </div>
}
