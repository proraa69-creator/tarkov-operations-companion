import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { ProgressStore } from './progressStore.js'
import { mirrorLayer, sharedProgress } from './sharedProgress.js'

const A = '6a0000000000000000000001'
const B = '6a0000000000000000000002'
const C = '6a0000000000000000000003'

// A player's chat (30.11.2026): his quests read off the game's Tasks screen and marked by hand were on his PC and in the copy
// it sends (PUT /v1/me/quest-mirror), but not in the logs: the squad showed 0 quests for him.
test('the squad sees the quests of the PC\'s copy that the logs do not have; the logs win where they speak', () => {
  const progress = new ProgressStore(new DatabaseSync(':memory:'))
  progress.syncUser('user:acc', 'pve', { accountId: 1, characterId: 'char', events: [{ taskId: A, status: 'completed', timestamp: '2026-11-20T10:00:00.000Z' }] })
  assert.deepEqual(sharedProgress(progress, 'acc', 'pve').activeQuestIds, [], 'the logs alone: nothing active')
  const mirror = {
    [A]: { taskId: A, status: 'active', source: 'screen-scan', updatedAt: '2026-11-10T10:00:00.000Z' },
    [B]: { taskId: B, status: 'active', source: 'screen-scan', updatedAt: '2026-11-29T10:00:00.000Z' },
    [C]: { taskId: C, status: 'active', source: 'manual-fix', updatedAt: '2026-11-30T10:00:00.000Z' },
  }
  const shared = sharedProgress(progress, 'acc', 'pve', mirror)
  assert.deepEqual([...shared.activeQuestIds].sort(), [B, C])
  assert.equal(shared.completedCount, 1, 'the logs\' handing-in stands over the copy\'s older «active»')
})

test('only well-formed records of the copy count', () => {
  assert.deepEqual(Object.keys(mirrorLayer({
    [A]: { status: 'active', updatedAt: '2026-11-29T10:00:00.000Z' },
    'bad id!': { status: 'active', updatedAt: '2026-11-29T10:00:00.000Z' },
    [B]: { status: 'started', updatedAt: '2026-11-29T10:00:00.000Z' },
    [C]: { status: 'completed', updatedAt: 'yesterday' },
  })), [A])
  assert.deepEqual(mirrorLayer(undefined), {})
})
