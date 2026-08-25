import { describe, it, expect, beforeEach, vi } from 'vitest'
import { cacheWrite, listQueued, clearQueue } from './queue'
import { WRITE_LOST, type QueuedOp } from '@/src/domain/queuePolicy'
import * as idb from './idb'

const op: QueuedOp = {
  action: 'updateTask', docId: 't1', arg: { done: true }, authoredAt: '2026-08-20T10:00:00.000Z',
}

beforeEach(async () => { vi.restoreAllMocks(); await clearQueue() })

describe('cacheWrite (spec D-Q-3)', () => {
  it('returns a successful write unchanged and queues nothing', async () => {
    const result = await cacheWrite(op, async () => ({ ok: true }))
    expect(result).toEqual({ ok: true })
    expect(await listQueued()).toEqual([])
  })

  it('passes a RESOLVED error straight through and queues nothing', async () => {
    // Server actions resolve `{ error }` for "not logged in" and for a refused write. Replaying
    // either is wrong — cacheRead rules identically at src/data/cache.ts's cacheRead docblock.
    const result = await cacheWrite(op, async () => ({ error: 'You need to be logged in.' }))
    expect(result).toEqual({ error: 'You need to be logged in.' })
    expect(await listQueued()).toEqual([])
  })

  it('queues a REJECTED call — a transport failure is what offline looks like', async () => {
    const result = await cacheWrite(op, async () => { throw new TypeError('Failed to fetch') })
    expect(result).toEqual({ queued: true })
    const queued = await listQueued()
    expect(queued).toHaveLength(1)
    expect(queued[0]).toMatchObject({ action: 'updateTask', docId: 't1', arg: { done: true } })
  })

  it('reports an error, never queued, when the device cannot hold the write', async () => {
    vi.spyOn(idb, 'openDb').mockResolvedValue(null)
    const result = await cacheWrite(op, async () => { throw new TypeError('Failed to fetch') })
    expect(result).toEqual({ error: WRITE_LOST })
    expect(result).not.toHaveProperty('queued')
  })
})
