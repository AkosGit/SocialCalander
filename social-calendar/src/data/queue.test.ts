import { describe, it, expect, beforeEach, vi } from 'vitest'
import { enqueue, listQueued, clearQueue, removeQueued, bumpAttempts } from './queue'
import type { QueuedOp } from '@/src/domain/queuePolicy'
import * as idb from './idb'

const op = (over: Partial<QueuedOp> = {}): QueuedOp => ({
  action: 'updateTask', docId: 't1', arg: { done: true }, authoredAt: '2026-08-20T10:00:00.000Z',
  ...over,
})

beforeEach(async () => { vi.restoreAllMocks(); await clearQueue() })

describe('enqueue', () => {
  it('stores one record and reports success', async () => {
    expect(await enqueue(op())).toBe(true)
    const queued = await listQueued()
    expect(queued).toHaveLength(1)
    expect(queued[0]).toMatchObject({ action: 'updateTask', docId: 't1', attempts: 0 })
  })

  it('keeps writes to different documents separate', async () => {
    await enqueue(op({ docId: 't1' }))
    await enqueue(op({ docId: 't2' }))
    expect(await listQueued()).toHaveLength(2)
  })

  it('keeps different actions on one document separate', async () => {
    await enqueue(op({ action: 'updateTask', docId: 'x' }))
    await enqueue(op({ action: 'updateSection', docId: 'x' }))
    expect(await listQueued()).toHaveLength(2)
  })

  it('coalesces a second write to the same action and document, keeping FIFO position', async () => {
    await enqueue(op({ docId: 't1', arg: { title: 'Call Sam' } }))
    await enqueue(op({ docId: 't2', arg: { done: true } }))
    await enqueue(op({ docId: 't1', arg: { done: true }, authoredAt: '2026-08-20T10:30:00.000Z' }))

    const queued = await listQueued()
    expect(queued).toHaveLength(2)
    expect(queued[0]).toMatchObject({
      docId: 't1', arg: { title: 'Call Sam', done: true },
      authoredAt: '2026-08-20T10:30:00.000Z',
    })
    expect(queued[1].docId).toBe('t2')
  })

  it('reports failure when the object store refuses the write', async () => {
    // Mutation evidence (whole-branch pass): without this test, making `enqueue` return `true`
    // unconditionally passed everything — the only failure path covered was openDb resolving
    // null, which returns before the transaction is ever attempted. A quota-refused or aborted
    // transaction is the OTHER way the device fails to hold the write, and reporting it as
    // stored would tell the user their edit is queued when it exists nowhere (spec D-Q-3).
    const refusing = {
      transaction: () => { throw new DOMException('quota exceeded') },
      close: () => {},
    } as unknown as IDBDatabase
    vi.spyOn(idb, 'openDb').mockResolvedValue(refusing)
    expect(await enqueue(op())).toBe(false)
  })

  it('resets attempts when a coalesced write replaces a failed one', async () => {
    await enqueue(op())
    const [record] = await listQueued()
    await bumpAttempts(record)
    await enqueue(op({ arg: { done: false } }))
    expect((await listQueued())[0].attempts).toBe(0)
  })
})

describe('listQueued', () => {
  it('returns records in key order, which is the order they were made', async () => {
    await enqueue(op({ docId: 'a' }))
    await enqueue(op({ docId: 'b' }))
    await enqueue(op({ docId: 'c' }))
    expect((await listQueued()).map((r) => r.docId)).toEqual(['a', 'b', 'c'])
  })

  it('is empty on a fresh queue', async () => {
    expect(await listQueued()).toEqual([])
  })
})

describe('removeQueued / bumpAttempts / clearQueue', () => {
  it('removes exactly the identified record', async () => {
    await enqueue(op({ docId: 'a' }))
    await enqueue(op({ docId: 'b' }))
    const [first] = await listQueued()
    await removeQueued(first.id!)
    expect((await listQueued()).map((r) => r.docId)).toEqual(['b'])
  })

  it('counts a refusal without deleting the write', async () => {
    await enqueue(op())
    const [record] = await listQueued()
    await bumpAttempts(record)
    const [after] = await listQueued()
    expect(after.attempts).toBe(1)
    expect(after.arg).toEqual({ done: true })
  })

  it('empties the queue', async () => {
    await enqueue(op({ docId: 'a' }))
    await enqueue(op({ docId: 'b' }))
    await clearQueue()
    expect(await listQueued()).toEqual([])
  })
})
