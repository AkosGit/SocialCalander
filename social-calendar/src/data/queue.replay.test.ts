import { describe, it, expect, beforeEach, vi } from 'vitest'
import { enqueue, listQueued, clearQueue, replayQueue, bumpAttempts } from './queue'
import type { QueuedOp } from '@/src/domain/queuePolicy'

const op = (over: Partial<QueuedOp> = {}): QueuedOp => ({
  action: 'updateTask', docId: 't1', arg: { done: true }, authoredAt: '2026-08-20T10:00:00.000Z',
  ...over,
})

beforeEach(async () => { await clearQueue() })

describe('replayQueue (spec D-Q-5)', () => {
  it('dispatches every queued write in FIFO order and empties the queue', async () => {
    await enqueue(op({ docId: 'a' }))
    await enqueue(op({ docId: 'b' }))
    await enqueue(op({ docId: 'c' }))
    const seen: string[] = []
    const result = await replayQueue(async (record) => { seen.push(record.docId); return { ok: true } })
    expect(seen).toEqual(['a', 'b', 'c'])
    expect(result).toEqual({ replayed: 3, blocked: 0 })
    expect(await listQueued()).toEqual([])
  })

  it('stops at a REJECTED dispatch and leaves that write and every later one queued', async () => {
    await enqueue(op({ docId: 'a' }))
    await enqueue(op({ docId: 'b' }))
    await enqueue(op({ docId: 'c' }))
    const result = await replayQueue(async (record) => {
      if (record.docId === 'b') throw new TypeError('Failed to fetch')
      return { ok: true }
    })
    expect(result).toEqual({ replayed: 1, blocked: 0 })
    expect((await listQueued()).map((r) => r.docId)).toEqual(['b', 'c'])
  })

  it('counts a RESOLVED error without deleting the write, and stops the drain', async () => {
    await enqueue(op({ docId: 'a' }))
    await enqueue(op({ docId: 'b' }))
    const result = await replayQueue(async () => ({ error: 'Could not update this task.' }))
    expect(result).toEqual({ replayed: 0, blocked: 0 })
    const queued = await listQueued()
    expect(queued.map((r) => r.docId)).toEqual(['a', 'b'])
    expect(queued[0].attempts).toBe(1)
    expect(queued[1].attempts).toBe(0)
  })

  it('reports a write blocked once it has been refused MAX_ATTEMPTS times', async () => {
    await enqueue(op({ docId: 'a' }))
    const [record] = await listQueued()
    await bumpAttempts(record)
    await bumpAttempts({ ...record, attempts: 1 })
    // attempts is now 2; one more refusal reaches MAX_ATTEMPTS.
    const result = await replayQueue(async () => ({ error: 'refused' }))
    expect(result).toEqual({ replayed: 0, blocked: 1 })
    expect((await listQueued())[0].attempts).toBe(3)
  })

  it('does not dispatch a write already at MAX_ATTEMPTS', async () => {
    await enqueue(op({ docId: 'a' }))
    const [record] = await listQueued()
    await bumpAttempts(record)
    await bumpAttempts({ ...record, attempts: 1 })
    await bumpAttempts({ ...record, attempts: 2 })
    const dispatch = vi.fn(async () => ({ ok: true }) as { ok: true })
    const result = await replayQueue(dispatch)
    expect(dispatch).not.toHaveBeenCalled()
    expect(result).toEqual({ replayed: 0, blocked: 1 })
  })

  it('is single-flight — a second drain during one in progress dispatches nothing', async () => {
    await enqueue(op({ docId: 'a' }))
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => { release = resolve })
    const dispatch = vi.fn(async () => { await gate; return { ok: true } as { ok: true } })

    const first = replayQueue(dispatch)
    const second = await replayQueue(dispatch)
    expect(second).toEqual({ replayed: 0, blocked: 0 })
    release()
    expect(await first).toEqual({ replayed: 1, blocked: 0 })
    expect(dispatch).toHaveBeenCalledTimes(1)
  })

  it('releases the single-flight guard even when a dispatch rejects', async () => {
    await enqueue(op({ docId: 'a' }))
    await replayQueue(async () => { throw new TypeError('Failed to fetch') })
    const seen: string[] = []
    await replayQueue(async (r) => { seen.push(r.docId); return { ok: true } })
    expect(seen).toEqual(['a'])
  })
})
