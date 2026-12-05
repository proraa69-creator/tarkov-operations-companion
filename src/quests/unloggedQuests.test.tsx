import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createModeProgress } from '../domain/progress'
import type { Quest, TaskProgressRecord } from '../domain/types'
import { isCurrentTrackedQuest, LIGHTKEEPER_ID } from '../progression/requirementEngine'
import { isUnloggedQuest, readAskedQuests, shownByConditionsOnly } from './unloggedQuests'
import { UnloggedQuestPrompt } from './UnloggedQuestPrompt'

/** Report 300 (owner, 06.12.2026): Lightkeeper's quests are not in the game's logs. */
const MECHANIC = '5a7c2eca46aef81a7ca2145d'
const NETWORK_PROVIDER_2 = '625d700cc48e6c62a440fab5'
const INFORMATION_SOURCE = '63966faeea19ac7ed845db2c'
const MISSING_INFORMANT = '63966fbeea19ac7ed845db2e'

const quest = (id: string, traderId: string, extra: Partial<Quest> = {}): Quest => ({
  id, name: id, trader: traderId === LIGHTKEEPER_ID ? 'Смотритель' : 'Механик', traderId, level: 1, kappa: false, description: '', objectives: [], rewards: [], mapId: 'lighthouse', ...extra,
})
const record = (taskId: string, status: TaskProgressRecord['status'], source: TaskProgressRecord['source'] = 'manual'): TaskProgressRecord => ({ taskId, status, source, updatedAt: '2026-12-06T00:00:00.000Z' })
const source = quest(INFORMATION_SOURCE, LIGHTKEEPER_ID, { name: 'Источник информации', requirements: [{ taskId: NETWORK_PROVIDER_2, allowedStatuses: ['complete'] }] })
const informant = quest(MISSING_INFORMANT, LIGHTKEEPER_ID, { requirements: [{ taskId: INFORMATION_SOURCE, allowedStatuses: ['complete'] }] })
const progressWith = (records: Record<string, TaskProgressRecord>) => ({ ...createModeProgress(), playerLevel: 30, taskProgress: records })

describe('Lightkeeper\'s quests (report 300)', () => {
  afterEach(() => { cleanup(); localStorage.clear() })

  it('shows up as current by itself once «Сетевой провайдер. Часть 2» is done, not before', () => {
    expect(isCurrentTrackedQuest(source, progressWith({}))).toBe(false)
    const done = progressWith({ [NETWORK_PROVIDER_2]: record(NETWORK_PROVIDER_2, 'completed') })
    expect(isCurrentTrackedQuest(source, done)).toBe(true)
    expect(shownByConditionsOnly(source, done)).toBe(true)
    // the next one waits for this one handed in
    expect(isCurrentTrackedQuest(informant, done)).toBe(false)
    // marked «Выполнено» by hand: no longer current, and the next one shows up
    const handedIn = progressWith({ [NETWORK_PROVIDER_2]: record(NETWORK_PROVIDER_2, 'completed'), [INFORMATION_SOURCE]: record(INFORMATION_SOURCE, 'completed') })
    expect(isCurrentTrackedQuest(source, handedIn)).toBe(false)
    expect(isCurrentTrackedQuest(informant, handedIn)).toBe(true)
    // another trader's open quest is not current by itself
    expect(isCurrentTrackedQuest(quest('x', MECHANIC), done)).toBe(false)
    expect(isUnloggedQuest(source)).toBe(true)
    expect(isUnloggedQuest(quest('x', MECHANIC))).toBe(false)
  })

  it('the map asks once, in a raid on the quest\'s map; «Я его взял» marks it taken', () => {
    const progress = progressWith({ [NETWORK_PROVIDER_2]: record(NETWORK_PROVIDER_2, 'completed') })
    const onTake = vi.fn()
    const view = render(<UnloggedQuestPrompt quests={[source]} progress={progress} raidMapId="customs" profileId="p" mode="pvp" onTake={onTake} />)
    expect(screen.queryByRole('dialog')).toBeNull()
    view.rerender(<UnloggedQuestPrompt quests={[source]} progress={progress} raidMapId="lighthouse" profileId="p" mode="pvp" onTake={onTake} />)
    expect(screen.getByRole('dialog', { name: 'Этот квест отмечается вручную' })).toBeTruthy()
    expect(screen.getByText('Источник информации')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Я его взял' }))
    expect(onTake).toHaveBeenCalledWith([INFORMATION_SOURCE])
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(readAskedQuests('p', 'pvp').has(INFORMATION_SOURCE)).toBe(true)
    cleanup()
    render(<UnloggedQuestPrompt quests={[source]} progress={progress} raidMapId="lighthouse" profileId="p" mode="pvp" onTake={onTake} />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
