import { describe, it, expect, vi, beforeEach } from 'vitest'

const updateTask = vi.fn(async () => ({ ok: true }) as { ok: true } | { error: string })
vi.mock('@/app/(app)/actions', () => ({ updateTask }))

const { queuedUpdateTask } = await import('./queuedActions')
const { listQueued, clearQueue } = await import('./queue')

beforeEach(async () => { updateTask.mockReset(); updateTask.mockResolvedValue({ ok: true }); await clearQueue() })

describe('queuedUpdateTask (spec D-Q-7)', () => {
  it('calls the action and reports ok when the network is there', async () => {
    expect(await queuedUpdateTask('t1', { done: true })).toEqual({ ok: true })
    expect(updateTask).toHaveBeenCalledWith('t1', { done: true })
    expect(await listQueued()).toEqual([])
  })

  it('passes a resolved error through so the caller still rolls back', async () => {
    updateTask.mockResolvedValue({ error: 'Could not update this task. Please try again.' })
    expect(await queuedUpdateTask('t1', { done: true })).toEqual({
      error: 'Could not update this task. Please try again.',
    })
    expect(await listQueued()).toEqual([])
  })

  it('queues a rejected call and reports ok, so the caller keeps its optimistic state', async () => {
    updateTask.mockRejectedValue(new TypeError('Failed to fetch'))
    expect(await queuedUpdateTask('t1', { done: true })).toEqual({ ok: true })
    expect((await listQueued()).map((r) => [r.action, r.docId, r.arg])).toEqual([
      ['updateTask', 't1', { done: true }],
    ])
  })

  it('stamps authoredAt from the clock at the moment of the edit', async () => {
    updateTask.mockRejectedValue(new TypeError('Failed to fetch'))
    const before = new Date().toISOString()
    await queuedUpdateTask('t1', { done: true })
    const after = new Date().toISOString()
    const [record] = await listQueued()
    expect(record.authoredAt >= before).toBe(true)
    expect(record.authoredAt <= after).toBe(true)
  })
})
