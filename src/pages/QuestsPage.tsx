import { uiText } from '../i18n/renderText'
import { isUnloggedQuest, UNLOGGED_QUEST_NOTE } from '../quests/unloggedQuests'
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Check, ListTree, MapPin, RefreshCw, ScanSearch, Search, Trophy, X } from 'lucide-react'
import { useTarkovData } from '../data/DataProvider'
import { useAppState } from '../state/AppState'
import { collectorKeyTasks } from '../components/collectorKeyTasks'
import { currentStoryStageIndex, isCurrentTrackedQuest, isLiveGameQuest, isStoryQuest } from '../progression/requirementEngine'
import { ofFaction, playerFaction } from '../progression/questBasics'
import { questAvailabilityOf } from '../quests/questReadModel'
import { questMapsLabel } from '../progression/questLocation'
import type { Quest, TaskProgressStatus } from '../domain/types'
import { isMobileLayout, useMobileLayout } from '../platform'
import { useFitBelow } from '../app/useFitBelow'
import { QuestObjectivesPanel } from '../components/QuestObjectivesPanel'
import { QuestGuidePhotos } from '../components/QuestGuidePhotos'
import { belongsInQuestSection } from '../progression/questSections'
import { visibleStoryObjectives } from '../progression/storyObjectives'
import { StoryChapterPanel } from '../components/StoryChapterPanel'
import { QuestChronologyPanel } from '../components/QuestChronologyPanel'
import { chronologyNote } from '../progression/chronologyText'
import '../components/traderQuests.css'
import { QuestCuratedRequirements, QuestGuideImages, QuestPointHints } from '../components/QuestCuratedInfo'
import { gunsmithHref, isGunsmithQuest, weaponBuildsOf } from '../gunsmith/gunsmith'
import { WeaponBuildDetails } from '../gunsmith/WeaponBuildDetails'
import { featureEnabled } from '../app/archivedFeatures'
import { StoryEndingsView } from '../endings/StoryEndingsView'
import { StoryDecisionNotes } from '../endings/StoryDecisionNotes'
import { StoryChaptersAll } from '../components/StoryChaptersAll'
import { StoryChapterColumns } from '../quests/StoryChapterColumns'
import './storyObjectives.css'
import { useLocale } from '../i18n/LocaleProvider'
import { ManualMarkActions, ManualTag } from '../quests/ManualMarks'
import { ManualAddButton } from '../quests/ManualAdd'
import { QuestsHelpButton } from '../quests/QuestsHelp'
import { logWatchLine, useLogStatus } from '../import/logStatus'
import { startPlayerQuestScan, stopPlayerQuestScan, usePlayerQuestScanUntil, useQuestTableScanUntil } from '../account/trialFeatures'
import '../components/storyChaptersAll.css'
import { deferredQuestRows, restoreDeferredQuests, useDeferredQuests } from '../progression/deferredQuests'
import { useTraderLoyalty } from '../gunsmith/useGunsmithAccess'
import { QuestDeferDialog, type DeferRequest } from '../components/QuestDeferDialog'
import { DeferredQuestsButton, DeferredQuestsDialog, QuestDeferMenu, type QuestDeferMenuState } from '../components/DeferredQuests'
import { QuestTreeView, QuestViewSwitch } from '../quests/tree/QuestTreeView'
import { openRequiredItems, requiredItemCount } from '../raidprep/objectives'
import { questItemRows } from '../quests/questItemRows'
import { QuestOfferUnlocks } from '../quests/QuestOfferUnlocks'
import { QuestTraderGroups } from '../quests/QuestTraderGroups'

const filterLabels: Record<string, string> = {
  active: 'Текущие',
  story: 'Сюжетные',
  completed: 'Выполненные',
  all: 'Все',
  chronology: 'Хронология',
  // the four endings and the choices that lead there (src/endings/, switched off with `storyEndings`)
  ...(featureEnabled('storyEndings') ? { endings: 'Концовки' } : {}),
}

const pageTitles: Record<string, string> = {
  active: 'Текущие задания',
  story: 'Сюжетные квесты',
  completed: 'Выполненные задания',
  all: 'Все задания',
  chronology: 'Хронология заданий',
  endings: 'Концовки игры',
}

export function QuestsPage() {
  const { data } = useTarkovData()
  const state = useAppState()
  const [params, setParams] = useSearchParams()
  const [query, setQuery] = useState('')
  const [trader, setTrader] = useState('Все торговцы')
  // The «Капа» tab is gone (owner, 05.11.2026: its four quests are on the Overview): an old link opens «Все», where its quests are.
  const initialFilter = params.get('filter') === 'kappa' ? 'all' : params.get('filter')
  const statusFilter = initialFilter && initialFilter in filterLabels ? initialFilter : 'active'
  // «Дерево квестов», the second button of «Хронология» (src/quests/tree/QuestTreeView.tsx)
  const treeView = statusFilter === 'chronology' && params.get('view') === 'tree'
  const progress = state.activeProfile.modes[state.raidMode]
  const { locale } = useLocale()
  const kappaBadge = statusFilter !== 'story' && statusFilter !== 'endings'
  // «Журналы: отслеживаются · последнее событие HH:MM» (the desktop's constant log tracking, electron/logWatcher.ts).
  const logLine = logWatchLine(useLogStatus(), locale)
  const availability = useMemo(() => questAvailabilityOf(data.quests, progress), [data.quests, progress])
  // The other faction's own quests stay out once the faction is known (report №191: «Обновка», «Текстиль» shown twice).
  const faction = useMemo(() => playerFaction(progress, data.quests), [progress, data.quests])
  const factionQuests = useMemo(() => ofFaction(data.quests, faction), [data.quests, faction])
  const traders = ['Все торговцы', ...new Set(data.quests.filter((quest) => statusFilter === 'story' ? isStoryQuest(quest) : isLiveGameQuest(quest)).map((quest) => quest.trader))]
  // the same count as the Overview Kappa card: the four key tasks for «Коллекционер»
  const kappaKeys = useMemo(() => collectorKeyTasks(data.quests, availability), [data.quests, availability])
  const storyQuests = data.quests.filter((quest) => belongsInQuestSection(quest, progress, 'story'))
  // «Отложенные квесты» (progression/deferredQuests.ts): only the current quests listed in that window leave «Текущие».
  const traderLoyalty = useTraderLoyalty()
  const deferred = useDeferredQuests(state.activeProfile.id, state.raidMode, progress.playerLevel, traderLoyalty)
  // Put aside with its keys and items into «Избранное», unless that is switched off (progression/questDeferral.ts).
  const [deferRequest, setDeferRequest] = useState<DeferRequest | null>(null)
  const itemsById = useMemo(() => new Map([...data.items, ...(data.questItems ?? [])].map((item) => [item.id, item])), [data.items, data.questItems])
  const currentQuests = useMemo(() => data.quests.filter((quest) => isCurrentTrackedQuest(quest, progress)), [data.quests, progress])
  const deferredRows = useMemo(() => deferredQuestRows(currentQuests, deferred, { maps: data.maps, itemsById, progress }), [currentQuests, deferred, data.maps, itemsById, progress])
  const deferredIds = useMemo(() => new Set(deferredRows.map(({ quest }) => quest.id)), [deferredRows])
  const [deferredOpen, setDeferredOpen] = useState(false)
  const closeDeferred = useCallback(() => setDeferredOpen(false), [setDeferredOpen])
  const [questMenu, setQuestMenu] = useState<QuestDeferMenuState | null>(null)
  const closeQuestMenu = useCallback(() => setQuestMenu(null), [setQuestMenu])

  const filtered = useMemo(() => factionQuests.filter((quest) => {
    const status = availability.get(quest.id)?.status ?? 'unknown'
    const matchesQuery = `${quest.name} ${quest.trader} ${quest.description} ${uiText(quest.name)} ${uiText(quest.trader)}`.toLowerCase().includes(query.toLowerCase())
    const matchesTrader = trader === 'Все торговцы' || quest.trader === trader
    if (statusFilter === 'active' && deferredIds.has(quest.id)) return false
    // «Хронология» lays out every quest (src/components/QuestChronologyPanel.tsx)
    // Every chapter stands in «Сюжетные» (owner, 05.11.2026): one not started waits for «Начать главу».
    if (statusFilter === 'story') return matchesQuery && isStoryQuest(quest)
    return matchesQuery && matchesTrader && belongsInQuestSection(quest, progress, statusFilter === 'chronology' ? 'all' : statusFilter, status)
  }).sort((left, right) => (left.storyOrder ?? 99) - (right.storyOrder ?? 99) || left.name.localeCompare(right.name, 'ru')), [availability, factionQuests, deferredIds, progress, query, trader, statusFilter])
  const mobile = useMobileLayout()
  // PC: the quest's card ends at the bottom of the window and scrolls inside (src/app/useFitBelow.ts).
  const detail = useRef<HTMLElement>(null)
  useFitBelow(detail, !mobile)
  const tableScanUntil = useQuestTableScanUntil()
  // «Найти квесты по экрану» (owner, 01.11.2026): the player starts the Tasks-table reading himself, in any mode, when the
  // logs miss his quests; what it finds is added and the logs go on deciding (src/account/trialFeatures.ts).
  const playerScanUntil = usePlayerQuestScanUntil()
  const canScan = !mobile && Boolean(window.tarkovDesktop) && statusFilter !== 'story' && statusFilter !== 'endings'
  // «Главы истории»: the taken chapters on the left, the ones still to start on the right (src/quests/StoryChapterColumns.tsx).
  const storyCurrent = statusFilter === 'story' ? filtered.filter((quest) => progress.taskProgress[quest.id]?.status === 'active') : []
  const storyRemaining = statusFilter === 'story' ? filtered.filter((quest) => { const status = progress.taskProgress[quest.id]?.status; return status !== 'active' && status !== 'completed' }) : []
  // «Хронология» opens on a quest taken now rather than the first one by name; «Сюжетные» on a taken chapter.
  const fallback = statusFilter === 'chronology' ? filtered.find((quest) => availability.get(quest.id)?.status === 'active') ?? filtered[0] : statusFilter === 'story' ? storyCurrent[0] ?? storyRemaining[0] ?? filtered[0] : filtered[0]
  // The phone opens a quest's card only on a tap (owner, 13.10.2026: «при нажатии на квест не открывается данные о
  // квесте» — the card stood far below the list); the desktop shows the fallback quest until one is chosen.
  const selectedId = params.get('selected') ?? (mobile || treeView ? undefined : fallback?.id)
  const selected = mobile || treeView
    ? (selectedId ? data.quests.find((quest) => quest.id === selectedId) : undefined)
    : filtered.find((quest) => quest.id === selectedId) ?? fallback
  const closeSelected = () => setParams((current) => { const next = new URLSearchParams(current); next.delete('selected'); return next }, { replace: true })
  // A quest opened from an item's card (`find`, src/quests/QuestOfferUnlocks.tsx): «Текущие» when it is there, else «Все».
  const findId = params.get('find') === '1' ? params.get('selected') : null
  const findInAll = Boolean(findId) && statusFilter !== 'all' && !filtered.some((quest) => quest.id === findId)
  const scrollToFound = useRef(false)
  useEffect(() => {
    if (!findId) return
    scrollToFound.current = true
    setParams((current) => { const next = new URLSearchParams(current); next.delete('find'); if (findInAll) { next.set('filter', 'all'); next.delete('all') } return next }, { replace: true })
  }, [findId, findInAll, setParams])
  // …and the list comes to it.
  useEffect(() => {
    if (!scrollToFound.current || findId) return
    scrollToFound.current = false
    const row = document.querySelector<HTMLElement>('.catalog-list .quest-map-row.selected')
    if (typeof row?.scrollIntoView === 'function') row.scrollIntoView({ block: 'center' })
  }, [findId, statusFilter, selected?.id])
  const deferCatalogQuest = (questId: string) => {
    const quest = data.quests.find((entry) => entry.id === questId)
    if (quest) setDeferRequest({ quests: [{ id: quest.id, name: quest.name }], chosen: [quest.id] })
  }
  const dismissQuest = (questId: string) => {
    state.setManualQuestMark(state.raidMode, questId, 'absent')
    if (params.get('selected') === questId) closeSelected()
  }
  const addQuest = (questId: string) => state.addManualQuests(state.raidMode, [questId])
  // «Я уже выполнил» (owner, 13.11.2026): the player's own «Выполнено»; a newer event of the game still decides over it.
  const doneQuest = (questId: string) => state.setManualQuestMark(state.raidMode, questId, 'completed')
  const questMenuOf = (quest: Quest) => {
    const held = isCurrentTrackedQuest(quest, progress)
    const story = isStoryQuest(quest)
    if (mobile || (deferred.has(quest.id) && !story)) return undefined
    return (event: ReactMouseEvent) => {
      event.preventDefault()
      const finished = progress.taskProgress[quest.id]?.status === 'completed'
      // shown done, by the game's word or the app's guess: «У меня ещё нет этого квеста» (owner, 01.12.2026)
      const done = finished || availability.get(quest.id)?.status === 'completed'
      setQuestMenu({ questId: quest.id, title: quest.name, x: event.clientX, y: event.clientY, canDefer: held && !deferred.has(quest.id), ...(story ? { chapter: held || finished ? 'change' as const : 'start' as const } : { held, done }) })
    }
  }
  // «Текущие» empty because of them: where they are (a search finds the one put aside too).
  const deferredEmpty = statusFilter === 'active' && deferredRows.length > 0 && trader === 'Все торговцы'
    && (!query || deferredRows.some(({ quest }) => `${quest.name} ${uiText(quest.name)}`.toLowerCase().includes(query.toLowerCase())))
  const selectedAvailability = selected ? availability.get(selected.id) : undefined
  // Variant 1 of four (owner, 30.11.2026: «Вот такой у нас теперь будет блок квесты»): on the PC's catalog tabs a narrow
  // list by trader and a wide quest card in two columns (src/quests/QuestTraderGroups.tsx).
  const wide = !mobile && !treeView && statusFilter !== 'story' && statusFilter !== 'chronology'
  const [taskOpenId, setTaskOpenId] = useState<string | null>(null)
  const selectQuest = (questId: string) => setParams((current) => { const next = new URLSearchParams(current); next.set('selected', questId); return next })
  const questsById = useMemo(() => new Map(data.quests.map((quest) => [quest.id, quest])), [data.quests])
  // what dates the selected quest's status: the logs, a chain, the chronology (src/progression/chronology.ts)
  const datedNote = selected && !isStoryQuest(selected) ? chronologyNote(selected, selectedAvailability, progress, questsById) : undefined
  // Lightkeeper's quests: the game writes nothing about them in its logs (report 300)
  const selectedNote = [selected && isUnloggedQuest(selected) ? UNLOGGED_QUEST_NOTE : undefined, datedNote].filter(Boolean).join(' ') || undefined
  const selectedStageIndex = selected ? currentStoryStageIndex(selected, progress) : 0
  const selectedStage = selected?.stages?.[selectedStageIndex]
  const mapTarget = selectedStage?.mapIds[0] ?? selected?.mapId ?? selected?.mapIds?.[0] ?? 'customs'
  const selectedBuilds = selected ? weaponBuildsOf(selected) : []
  const selectedGunsmith = selected ? isGunsmithQuest(selected) : false
  // «Оружейник» parts taken in the game live in their own block: a link instead of rows here.
  const gunsmithActive = statusFilter === 'active' ? data.quests.filter((quest) => isGunsmithQuest(quest) && availability.get(quest.id)?.status === 'active') : []
  // «Показать все» at the end of «Главы истории»: every chapter of the base, reached or not (owner, 14.10.2026)
  const showAllStory = statusFilter === 'story' && params.get('all') === '1'
  const setShowAllStory = (on: boolean) => setParams((current) => { const next = new URLSearchParams(current); if (on) { next.set('all', '1'); next.delete('selected') } else next.delete('all'); return next })

  const requiredBlock = selected && ((openRequiredItems(selected, progress).length || questItemRows(selected, data.questItems).length) ? <div className="detail-section"><h4>{uiText("Требуемые предметы")}</h4>
          {questItemRows(selected, data.questItems).map(({ item, action }) => <div className="item-row" key={`quest-item-${item.id}`}>{item.iconUrl ? <img className="item-thumb" src={item.iconUrl} alt="" /> : <span className="item-thumb" />}<span><strong>{uiText(item.name)}</strong><small className="dim">{uiText(action)}</small></span></div>)}
          {openRequiredItems(selected, progress).slice(0, 12).map((id) => { const item = data.items.find((entry) => entry.id === id); return item ? <Link className="item-row" key={id} to={`/flea?selected=${id}`}><img className="item-thumb" src={item.iconUrl} alt={uiText("")} /><span><strong>{uiText(item.name)}{requiredItemCount(selected.raidRequirements ?? [], id) > 1 ? <span className="mono"> ×{requiredItemCount(selected.raidRequirements ?? [], id)}</span> : null}</strong></span></Link> : null })}</div> : null)
  const rewardsBlock = selected && <div className="detail-section"><h4>{uiText("Награды")}</h4>{selected.rewards.map((reward) => <div className="quest-objective" key={reward}><Trophy size={15} color="var(--brass)" /><span>{uiText(reward)}</span></div>)}<QuestOfferUnlocks quest={selected} />{!selected.rewards.length && !selected.offerUnlocks?.length && <p className="dim">{uiText("Награды не указаны.")}</p>}</div>
  return <div className="page">
    <header className="page-header"><div><div className="eyebrow">{uiText("Прогресс операции · ")}{uiText(state.activeProfile.displayName)}</div><h1 className="page-title">{uiText(pageTitles[statusFilter] ?? 'Текущие задания')}</h1>{statusFilter === 'endings' && <p className="page-subtitle">{uiText('Четыре концовки, решающие выборы на пути к ним и что из каждого выбора выходит.')}</p>}{statusFilter !== 'story' && statusFilter !== 'endings' && <p className="page-subtitle">{uiText(!mobile ? 'Принятые в игре задания этого режима по журналам EFT.' : 'Принятые в игре задания этого режима приходят с сервера от приложения для ПК.')}{!mobile && logLine && <small className="log-watch-line" data-testid="log-watch-line">{logLine}</small>}</p>}</div>{statusFilter !== 'endings' && <div className="quest-header-side"><span className="tag brass"><Trophy size={12} /> {uiText(statusFilter === 'story' ? `Текущих: ${storyQuests.length}` : `Капа: выполнено ${kappaKeys.filter((row) => row.state === 'completed').length} из ${kappaKeys.length}`)}</span>{canScan && <div className="quest-header-actions"><QuestsHelpButton locale={locale} /><button type="button" className={`button small ${playerScanUntil ? 'primary' : ''}`} data-testid="quest-screen-scan" onClick={() => (playerScanUntil ? stopPlayerQuestScan() : startPlayerQuestScan())}>{playerScanUntil ? <Check size={14} aria-hidden="true" /> : <ScanSearch size={14} aria-hidden="true" />}{uiText(playerScanUntil ? ' Готово' : ' Найти квесты по экрану')}</button></div>}{kappaBadge && <ManualAddButton quests={data.quests} availability={availability} mode={state.raidMode} locale={locale} />}</div>}</header>
    {!mobile && tableScanUntil && statusFilter !== 'endings' && <div className="panel import-warning" data-testid="quest-table-scan"><RefreshCw size={17} />{uiText('Синхронизация по экрану включена. Откройте в игре «Персонаж» → «Задания» и медленно пролистайте весь список: текущие задания добавятся сами. Сюжетные главы добавляйте вручную.')}</div>}
    <div className="filter-row quest-filter-bar">
      {statusFilter !== 'endings' && !showAllStory && <>
      <div style={{ position: 'relative' }}><Search size={14} style={{ position: 'absolute', left: 12, top: 13, color: 'var(--text-dim)' }} /><input className="input" style={{ paddingLeft: 34 }} value={query} onChange={(event) => setQuery(event.target.value)} placeholder={uiText("Поиск задания…")} /></div>
      {!treeView && <select className="select" value={trader} onChange={(event) => setTrader(event.target.value)}>{uiText(traders.map((entry) => <option key={entry}>{uiText(entry)}</option>))}</select>}
      </>}
      <div className="segmented-filter">{uiText(Object.entries(filterLabels).map(([value, label]) => <button key={value} className={statusFilter === value ? 'active' : ''} data-guide={value === 'story' ? 'story-tab' : undefined} onClick={() => { setParams((current) => { const next = new URLSearchParams(current); if (value === 'active') next.delete('filter'); else next.set('filter', value); next.delete('all'); if (mobile) next.delete('selected'); return next }) }}>{uiText(label)}</button>))}</div>
      {!mobile && <DeferredQuestsButton className="button quest-deferred-button" count={deferredRows.length} onOpen={() => setDeferredOpen(true)} />}
    </div>

    {statusFilter === 'endings' && featureEnabled('storyEndings') ? <StoryEndingsView mode={state.raidMode} /> : showAllStory ? <StoryChaptersAll availability={availability} progress={progress} onBack={() => setShowAllStory(false)} /> : <div className={`split-page${treeView ? ` quest-tree-page${selected ? ' has-card' : ''}` : ''}${wide ? ' quest-wide' : ''}`}>
      <section className="panel">
        <div className="panel-header">{statusFilter === 'chronology' ? <QuestViewSwitch /> : <div className="panel-title">{uiText(statusFilter === 'story' ? 'Главы истории' : 'Каталог заданий')}</div>}</div>
        {treeView && <QuestTreeView quests={factionQuests} traders={data.traders} availability={availability} query={query} />}
        {statusFilter === 'chronology' && !treeView && <div className="panel-body" style={{ maxHeight: 'calc(100vh - 250px)', overflow: 'auto' }}>
          <QuestChronologyPanel quests={data.quests} shown={filtered} availability={availability} progress={progress} selectedId={selected?.id} onOpen={(questId) => setParams((current) => { const next = new URLSearchParams(current); next.set('selected', questId); return next })} />
        </div>}
        {statusFilter === 'story' && <div className="panel-body" style={{ maxHeight: 'calc(100vh - 250px)', overflow: 'auto' }}>
          <StoryChapterColumns current={storyCurrent} remaining={storyRemaining} progress={progress} selectedId={selected?.id} menuOf={questMenuOf}
            onOpen={(questId) => setParams((current) => { const next = new URLSearchParams(current); next.set('selected', questId); next.delete('change'); return next })}
            onStart={(questId) => setParams((current) => { const next = new URLSearchParams(current); next.set('selected', questId); next.set('change', '1'); return next })} />
        </div>}
        {statusFilter !== 'chronology' && statusFilter !== 'story' && <div className="panel-body catalog-list" style={{ maxHeight: 'calc(100vh - 250px)', overflow: 'auto' }}>
          {gunsmithActive.map((quest) => <Link key={quest.id} className="catalog-card quest-catalog-card gunsmith-link-card" to={gunsmithHref(quest)}>
            <span className="quest-card-copy"><h3>{uiText(quest.name)}</h3><p>{uiText('В блоке «Оружейник»: оружие, модули и пример сборки')}</p></span>
            <span className="tag brass">{uiText('Оружейник')}</span>
          </Link>)}
          {wide ? <QuestTraderGroups quests={filtered} traders={data.traders} maps={data.maps} progress={progress} statusOf={(quest) => availability.get(quest.id)?.status ?? 'unknown'}
            selectedId={selected?.id} onSelect={selectQuest} menuOf={questMenuOf} tagsOf={(quest) => <ManualTag progress={progress} questId={quest.id} locale={locale} />} />
          : uiText(filtered.map((quest) => {
            const info = availability.get(quest.id)
            const stageIndex = currentStoryStageIndex(quest, progress)
            const stage = quest.stages?.[stageIndex]
            const currentObjectives = isStoryQuest(quest) ? visibleStoryObjectives(quest, progress).filter(objective => !objective.completed) : []
            return <div key={quest.id} className={`catalog-card quest-catalog-card quest-map-row ${quest.id === selected?.id ? 'selected' : ''}`} onContextMenu={questMenuOf(quest)}>
              <button type="button" className="quest-map-row-main" onClick={() => setParams((current) => { const next = new URLSearchParams(current); next.set('selected', quest.id); return next })}>
              <span className="quest-card-copy">
                <h3>{uiText(quest.name)}</h3>
                <p>{uiText(isStoryQuest(quest)
                  ? progress.taskProgress[quest.id]?.status === 'completed' ? 'Глава выполнена'
                    : progress.taskProgress[quest.id]?.status === 'active' ? currentObjectives.map(objective => objective.text).join(' · ') || stage?.title || ''
                      : 'Глава не начата'
                  : `${quest.trader} · ур. ${quest.level} · ${quest.anyMap ? 'Любая карта' : questMapsLabel(quest, data.maps) || 'У торговца'}`)}</p>
              </span>
              </button>
              {uiText(!isStoryQuest(quest) && (quest.anyMap || quest.mapId || quest.mapIds?.length || stage?.mapIds.length) && <Link className="quest-map-pin" to={mapLink(quest, stageIndex)} title={uiText("Показать на карте")} aria-label={uiText(`Показать ${quest.name} на карте`)} onClick={(event) => event.stopPropagation()}><MapPin size={15} /></Link>)}
              {/* the tags side by side in one cell: a second one («капа») no longer drops to a line of its own and makes the
                  row taller (owner, 19.11.2026: «из-за значка каппа блок с квестом растянут… блоки одного размера») */}
              <span className="quest-row-tags">
                <QuestStatusTag status={info?.status ?? 'unknown'} kappa={quest.kappa} story={isStoryQuest(quest)} />
                <ManualTag progress={progress} questId={quest.id} locale={locale} />
              </span>
            </div>
          }))}
          {uiText(!filtered.length && <div className="empty-state"><div><Search size={26} /><p>{uiText(deferredEmpty ? 'Это в «Отложенных квестах»: вернуть задания можно кнопкой «Отложенные квесты».' : emptyCopy(statusFilter))}</p></div></div>)}
        </div>}
        {statusFilter === 'story' && <div className="story-all-footer"><button type="button" className="button small" data-testid="story-show-all" onClick={() => setShowAllStory(true)}><ListTree size={14} /> {uiText('Показать все')}</button></div>}
      </section>

      {mobile && selected && <div className="quest-sheet-backdrop" onClick={closeSelected} aria-hidden />}
      <aside ref={detail} className={`panel detail-panel quest-detail${mobile && selected ? ' is-sheet' : ''}`} {...(mobile && selected ? { role: 'dialog', 'aria-modal': true, 'aria-label': uiText(selected.name) } : {})}>
        {(mobile || treeView) && selected && <button type="button" className="registration-close quest-sheet-close" onClick={closeSelected} aria-label={uiText('Закрыть карточку')}><X size={16} /></button>}
        {uiText(!selected && <div className="map-detail-empty"><div><Search size={30} /><h3>{uiText("Нет выбранного задания")}</h3><p>{uiText(emptyCopy(statusFilter))}</p></div></div>)}
        {uiText(selected && <div>
        {wide && !isStoryQuest(selected) ? <div className="detail-hero quest-hero-wide">
          {(() => { const picture = data.traders.find((entry) => entry.name === selected.trader)?.imageUrl; return picture ? <img className="quest-hero-portrait" src={picture} alt="" /> : <span /> })()}
          <div>
            <div className="eyebrow">{uiText(selected.trader)}{uiText(` · уровень ${selected.level}`)}</div>
            <h2 style={{ fontSize: 'calc(28px * var(--font-scale, 1))' }}>{uiText(selected.name)}</h2>
            <div className="filter-row" style={{ margin: 0 }}><QuestStatusTag status={selectedAvailability?.status ?? 'unknown'} kappa={selected.kappa} /><ManualTag progress={progress} questId={selected.id} locale={locale} />{uiText(selected.anyMap ? <span className="tag"><MapPin size={11} />{uiText(' Любая карта')}</span> : questMapsLabel(selected, data.maps, 6) && <span className="tag"><MapPin size={11} /> {uiText(questMapsLabel(selected, data.maps, 6))}</span>)}</div>
          </div>
          <div className="quest-hero-actions">
            {(selected.anyMap || selected.mapId || selected.mapIds?.length) ? <Link className="button small" to={`/maps/${mapTarget}?quest=${selected.id}`}><MapPin size={13} />{uiText(' Показать на карте')}</Link> : null}
            <ManualMarkActions questId={selected.id} mode={state.raidMode} progress={progress} locale={locale} />
            {isCurrentTrackedQuest(selected, progress) && !deferred.has(selected.id) && <button type="button" className="button small ghost" onClick={() => deferCatalogQuest(selected.id)}>{uiText('Отложить')}</button>}
          </div>
          {selectedNote && <p className="quest-full-note quest-hero-note">{uiText(selectedNote)}</p>}
        </div> : <div className="detail-hero"><div className="eyebrow">{uiText(selected.trader)}{uiText(!isStoryQuest(selected) ? ` · уровень ${selected.level}` : '')}</div><h2 style={{ margin: '10px 0 9px', fontSize: 'calc(28px * var(--font-scale, 1))' }}>{uiText(selected.name)}</h2><div className="filter-row" style={{ margin: 0 }}><QuestStatusTag status={selectedAvailability?.status ?? 'unknown'} kappa={selected.kappa} story={isStoryQuest(selected)} /><ManualTag progress={progress} questId={selected.id} locale={locale} />{uiText(!isStoryQuest(selected) && (selected.anyMap ? <span className="tag"><MapPin size={11} />{uiText(" Любая карта")}</span> : questMapsLabel(selected, data.maps, 6) && <span className="tag"><MapPin size={11} /> {uiText(questMapsLabel(selected, data.maps, 6))}</span>))}</div>{selectedNote && <p className="quest-full-note">{uiText(selectedNote)}</p>}{!isStoryQuest(selected) && <ManualMarkActions questId={selected.id} mode={state.raidMode} progress={progress} locale={locale} />}</div>}
        {isStoryQuest(selected) ? <><StoryChapterPanel key={selected.id} quest={selected} progress={progress} maps={data.maps} quests={data.quests} changing={params.get('change') === '1'} onChangingDone={() => setParams((current) => { const next = new URLSearchParams(current); next.delete('change'); return next }, { replace: true })} onOpenChapter={(questId) => setParams((current) => { const next = new URLSearchParams(current); next.set('selected', questId); return next })} onDone={mobile ? closeSelected : undefined} /><StoryDecisionNotes quest={selected} /><QuestCuratedRequirements quest={selected} items={data.items} />{selected.pointHints?.length ? <div className="detail-section"><h4>{uiText('Где искать')}</h4><QuestPointHints quest={selected} /></div> : null}</> : <>
        {wide ? <div className="quest-detail-columns"><div>
          <QuestObjectivesPanel quest={selected} />
          <div className="detail-section"><h4>{uiText("Задача")}</h4><p className={`quest-task-text${taskOpenId === selected.id ? '' : ' is-short'}`}>{uiText(selected.description)}</p>{taskOpenId !== selected.id && selected.description.length > 220 && <button type="button" className="quest-task-more" onClick={() => setTaskOpenId(selected.id)}>{uiText('Читать полностью')}</button>}</div>
          <StoryDecisionNotes quest={selected} />
          {selectedBuilds.length > 0 && <div className="detail-section"><h4>{uiText('Сборка оружия')}</h4>{selectedBuilds.map((entry, index) => <WeaponBuildDetails key={`${entry.weaponId}-${index}`} build={entry} questId={selected?.id} />)}{selected && selectedGunsmith && <Link className="button small gunsmith-how" to={gunsmithHref(selected)}>{uiText('Как собрать')}</Link>}</div>}
          {requiredBlock}
          <QuestCuratedRequirements quest={selected} items={data.items} progress={progress} />
        </div><div>
          <QuestGuidePhotos quest={selected} />
          {selected.pointHints?.length ? <div className="detail-section"><h4>{uiText('Где искать')}</h4><QuestPointHints quest={selected} /></div> : null}
          {selected.guideImages?.length ? <div className="detail-section"><h4>{uiText('Где искать')}</h4><QuestGuideImages quest={selected} /></div> : null}
          {rewardsBlock}
        </div></div> : <>
        <div className="detail-section"><h4>{uiText("Задача")}</h4><p>{uiText(selected.description)}</p></div>
        <QuestObjectivesPanel quest={selected} />
        <QuestGuidePhotos quest={selected} />
        <StoryDecisionNotes quest={selected} />
        {selectedBuilds.length > 0 && <div className="detail-section"><h4>{uiText('Сборка оружия')}</h4>{selectedBuilds.map((entry, index) => <WeaponBuildDetails key={`${entry.weaponId}-${index}`} build={entry} questId={selected?.id} />)}{selected && selectedGunsmith && <Link className="button small gunsmith-how" to={gunsmithHref(selected)}>{uiText('Как собрать')}</Link>}</div>}
        {/* the quest's quest items too, with their pictures and what to do with them (report 162): not sold, no flea link */}
        {requiredBlock}
        <QuestCuratedRequirements quest={selected} items={data.items} progress={progress} />
        {selected.pointHints?.length ? <div className="detail-section"><h4>{uiText('Где искать')}</h4><QuestPointHints quest={selected} /></div> : null}
        {selected.guideImages?.length ? <div className="detail-section"><h4>{uiText('Где искать')}</h4><QuestGuideImages quest={selected} /></div> : null}
        {rewardsBlock}
        {!wide && <div className="detail-section stack">{uiText((selected.anyMap || selected.mapId || selected.mapIds?.length || selectedStage?.mapIds.length) && <Link className="button ghost" to={`/maps/${mapTarget}?quest=${selected.id}${isStoryQuest(selected) ? `&stage=${selectedStageIndex}` : ''}`}><MapPin size={15} />{uiText(" Показать на карте")}</Link>)}</div>}
        </>}
        </>}
        </div>)}
      </aside>
    </div>}
    <QuestDeferMenu menu={questMenu} onDefer={deferCatalogQuest} onAdd={addQuest} onDismiss={dismissQuest} onDone={doneQuest} onChapter={(questId) => setParams((current) => { const next = new URLSearchParams(current); next.set('selected', questId); next.set('change', '1'); return next })} onClose={closeQuestMenu} />
    {deferRequest && <QuestDeferDialog request={deferRequest} onClose={() => setDeferRequest(null)} onDeferred={(questIds) => { if (questIds.includes(params.get('selected') ?? '')) closeSelected() }} />}
    {deferredOpen && <DeferredQuestsDialog rows={deferredRows} onRestore={(questIds) => { restoreDeferredQuests(state.activeProfile.id, state.raidMode, questIds); setDeferredOpen(false) }} onClose={closeDeferred} />}
  </div>
}

function mapLink(quest: Quest, stageIndex: number) {
  const stageMap = quest.stages?.[stageIndex]?.mapIds[0]
  const mapId = stageMap ?? quest.mapId ?? quest.mapIds?.[0] ?? 'customs'
  const stage = quest.kind === 'story' ? `&stage=${stageIndex}` : ''
  return `/maps/${mapId}?quest=${quest.id}${stage}`
}

function emptyCopy(filter: string) {
  if (filter === 'active') return !isMobileLayout()
    ? 'В журналах этого режима нет принятых заданий. Примите задание у торговца в игре — оно появится здесь само.'
    : 'Принятых заданий этого режима пока нет. Их присылает приложение для ПК через сервер: войдите в тот же аккаунт в настройках.'
  if (filter === 'story') return 'Сюжетные главы не найдены.'
  return 'Нет заданий с такими фильтрами.'
}

function QuestStatusTag({ status, kappa, story }: { status: TaskProgressStatus; kappa: boolean; story?: boolean }) {
  if (status === 'completed') return <span className="tag green">{uiText("Выполнено")}</span>
  if (status === 'failed') return <span className="tag danger">{uiText("Провалено")}</span>
  if (status === 'active') {
    return <>
      <span className="tag brass">{uiText(story ? 'Текущая глава' : 'Текущее')}</span>
      {uiText(kappa && <span className="tag brass">{uiText("капа")}</span>)}
    </>
  }
  // Owner, 05.11.2026: «начать главу, если она не начата, она будет светиться».
  if (story) return <span className="tag brass story-chapter-glow">{uiText('Начать главу')}</span>
  return <span className={`tag ${kappa ? 'brass' : ''}`}>{uiText(kappa ? 'капа' : 'Каталог')}</span>
}
