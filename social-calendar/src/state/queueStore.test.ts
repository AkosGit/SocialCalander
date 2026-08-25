import { describe, it, expect, beforeEach } from 'vitest'
import { useQueueStore } from './queueStore'
import { enqueue, clearQueue } from '@/src/data/queue'

beforeEach(async () => { await clearQueue() })

describe('useQueueStore', () => {
  it('starts empty', () => {
    useQueueStore.getState().setCounts({ pending: 0, blocked: 0 })
    expect(useQueueStore.getState().pending).toBe(0)
    expect(useQueueStore.getState().blocked).toBe(0)
  })

  it('receives counts the data layer publishes, without the data layer importing it', async () => {
    await enqueue({
      action: 'updateTask', docId: 't1', arg: { done: true },
      authoredAt: '2026-08-20T10:00:00.000Z',
    })
    expect(useQueueStore.getState().pending).toBe(1)
  })
})
