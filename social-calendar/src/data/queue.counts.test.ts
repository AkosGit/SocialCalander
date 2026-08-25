import { describe, it, expect, beforeEach } from 'vitest'
import {
  enqueue, clearQueue, listQueued, bumpAttempts, replayQueue, setQueueListener,
  type QueueCounts,
} from './queue'
import type { QueuedOp } from '@/src/domain/queuePolicy'

const op = (over: Partial<QueuedOp> = {}): QueuedOp => ({
  action: 'updateTask', docId: 't1', arg: { done: true }, authoredAt: '2026-08-20T10:00:00.000Z',
  ...over,
})

beforeEach(async () => { setQueueListener(() => {}); await clearQueue() })

describe('count publication', () => {
  it('publishes the pending count after an enqueue', async () => {
    const seen: QueueCounts[] = []
    setQueueListener((counts) => seen.push(counts))
    await enqueue(op({ docId: 'a' }))
    await enqueue(op({ docId: 'b' }))
    expect(seen.at(-1)).toEqual({ pending: 2, blocked: 0 })
  })

  it('publishes zero after the queue drains', async () => {
    await enqueue(op({ docId: 'a' }))
    const seen: QueueCounts[] = []
    setQueueListener((counts) => seen.push(counts))
    await replayQueue(async () => ({ ok: true }))
    expect(seen.at(-1)).toEqual({ pending: 0, blocked: 0 })
  })

  it('counts a write at MAX_ATTEMPTS as blocked, not pending', async () => {
    await enqueue(op({ docId: 'a' }))
    const [record] = await listQueued()
    await bumpAttempts(record)
    await bumpAttempts({ ...record, attempts: 1 })
    const seen: QueueCounts[] = []
    setQueueListener((counts) => seen.push(counts))
    await bumpAttempts({ ...record, attempts: 2 })
    expect(seen.at(-1)).toEqual({ pending: 0, blocked: 1 })
  })

  it('publishes zero after clearQueue', async () => {
    await enqueue(op({ docId: 'a' }))
    const seen: QueueCounts[] = []
    setQueueListener((counts) => seen.push(counts))
    await clearQueue()
    expect(seen.at(-1)).toEqual({ pending: 0, blocked: 0 })
  })

  it('a listener that throws does not break the write path', async () => {
    setQueueListener(() => { throw new Error('listener exploded') })
    await expect(enqueue(op())).resolves.toBe(true)
  })
})
