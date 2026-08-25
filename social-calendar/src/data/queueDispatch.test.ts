import { describe, it, expect, vi, beforeEach } from 'vitest'

const actions = {
  updateTask: vi.fn(async () => ({ ok: true }) as const),
  updateEvent: vi.fn(async () => ({ ok: true }) as const),
  updateSection: vi.fn(async () => ({ ok: true }) as const),
  updateGift: vi.fn(async () => ({ ok: true }) as const),
  renameCircleAction: vi.fn(async () => ({ ok: true }) as const),
  renameTaskList: vi.fn(async () => ({ ok: true }) as const),
  setCaptureNoteState: vi.fn(async () => ({ ok: true }) as const),
  assignCaptureNote: vi.fn(async () => ({ ok: true }) as const),
}
vi.mock('@/app/(app)/actions', () => actions)

const { queueDispatch } = await import('./queueDispatch')

beforeEach(() => { for (const fn of Object.values(actions)) fn.mockClear() })

const record = (over: Record<string, unknown>) => ({
  action: 'updateTask', docId: 'd1', arg: { done: true },
  authoredAt: '2026-08-20T10:00:00.000Z', attempts: 0, id: 1, ...over,
}) as Parameters<typeof queueDispatch>[0]

describe('queueDispatch', () => {
  it('routes a patch-shaped write to its action with the document id and the patch', async () => {
    await queueDispatch(record({ action: 'updateTask', docId: 't7', arg: { done: true } }))
    expect(actions.updateTask).toHaveBeenCalledWith('t7', { done: true })
  })

  it('routes each of the four patch-shaped actions', async () => {
    await queueDispatch(record({ action: 'updateEvent', docId: 'e1', arg: { title: 'x' } }))
    await queueDispatch(record({ action: 'updateSection', docId: 's1', arg: { inputs: [] } }))
    await queueDispatch(record({ action: 'updateGift', docId: 'g1', arg: { sorted: true } }))
    expect(actions.updateEvent).toHaveBeenCalledWith('e1', { title: 'x' })
    expect(actions.updateSection).toHaveBeenCalledWith('s1', { inputs: [] })
    expect(actions.updateGift).toHaveBeenCalledWith('g1', { sorted: true })
  })

  it('routes each of the four scalar actions with its single argument', async () => {
    await queueDispatch(record({ action: 'renameCircleAction', docId: 'c1', arg: 'Family' }))
    await queueDispatch(record({ action: 'renameTaskList', docId: 'l1', arg: 'Errands' }))
    await queueDispatch(record({ action: 'setCaptureNoteState', docId: 'n1', arg: 'processed' }))
    await queueDispatch(record({ action: 'assignCaptureNote', docId: 'n2', arg: 'p9' }))
    expect(actions.renameCircleAction).toHaveBeenCalledWith('c1', 'Family')
    expect(actions.renameTaskList).toHaveBeenCalledWith('l1', 'Errands')
    expect(actions.setCaptureNoteState).toHaveBeenCalledWith('n1', 'processed')
    expect(actions.assignCaptureNote).toHaveBeenCalledWith('n2', 'p9')
  })

  it('returns whatever the action returned', async () => {
    actions.updateTask.mockResolvedValueOnce({ error: 'nope' } as never)
    expect(await queueDispatch(record({}))).toEqual({ error: 'nope' })
  })
})
