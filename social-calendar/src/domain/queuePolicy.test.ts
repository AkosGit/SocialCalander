import { describe, it, expect } from 'vitest'
import {
  QUEUEABLE_ACTIONS, EXCLUDED_OK_ACTIONS, coalesce, MAX_ATTEMPTS,
  pendingCopy, blockedCopy, WRITE_LOST, type QueuedOp,
} from './queuePolicy'

const patchOp = (over: Partial<QueuedOp> = {}): QueuedOp => ({
  action: 'updateTask', docId: 't1', arg: { done: true }, authoredAt: '2026-08-20T10:00:00.000Z',
  ...over,
})

describe('the registry (spec D-Q-1)', () => {
  it('lists exactly the eight queueable actions', () => {
    expect([...QUEUEABLE_ACTIONS].sort()).toEqual([
      'assignCaptureNote', 'renameCircleAction', 'renameTaskList', 'setCaptureNoteState',
      'updateEvent', 'updateGift', 'updateSection', 'updateTask',
    ])
  })

  it('excludes the six deletes and hardDeletePerson, each with a stated reason', () => {
    expect(EXCLUDED_OK_ACTIONS.map((e) => e.action).sort()).toEqual([
      'deleteCircleAction', 'deleteEvent', 'deleteGift', 'deleteSection', 'deleteTask',
      'deleteTaskList', 'hardDeletePerson',
    ])
    for (const entry of EXCLUDED_OK_ACTIONS) expect(entry.reason.length).toBeGreaterThan(0)
  })

  it('never lists one action in both', () => {
    const excluded = new Set(EXCLUDED_OK_ACTIONS.map((e) => e.action))
    for (const action of QUEUEABLE_ACTIONS) expect(excluded.has(action)).toBe(false)
  })
})

describe('coalesce (spec D-Q-4)', () => {
  it('merges two patches, incoming over existing', () => {
    const existing = patchOp({ arg: { title: 'Call Sam' }, authoredAt: '2026-08-20T10:00:00.000Z' })
    const incoming = patchOp({ arg: { done: true }, authoredAt: '2026-08-20T10:05:00.000Z' })
    expect(coalesce(existing, incoming)).toEqual({
      action: 'updateTask', docId: 't1',
      arg: { title: 'Call Sam', done: true },
      authoredAt: '2026-08-20T10:05:00.000Z',
    })
  })

  it('lets the incoming value win field-by-field', () => {
    const existing = patchOp({ arg: { title: 'first' } })
    const incoming = patchOp({ arg: { title: 'second' }, authoredAt: '2026-08-20T11:00:00.000Z' })
    expect(coalesce(existing, incoming).arg).toEqual({ title: 'second' })
  })

  it('replaces a scalar argument outright rather than merging it', () => {
    const existing: QueuedOp = {
      action: 'renameTaskList', docId: 'l1', arg: 'Errands',
      authoredAt: '2026-08-20T10:00:00.000Z',
    }
    const incoming: QueuedOp = { ...existing, arg: 'Chores', authoredAt: '2026-08-20T10:09:00.000Z' }
    expect(coalesce(existing, incoming)).toEqual({
      action: 'renameTaskList', docId: 'l1', arg: 'Chores',
      authoredAt: '2026-08-20T10:09:00.000Z',
    })
  })

  it('takes the incoming authoredAt — the later edit is what the user last meant', () => {
    const merged = coalesce(patchOp(), patchOp({ authoredAt: '2026-08-20T23:00:00.000Z' }))
    expect(merged.authoredAt).toBe('2026-08-20T23:00:00.000Z')
  })
})

describe('copy (spec D-Q-7, M16.0 discipline)', () => {
  it('says a pending change exists on this device only, and never says synced or secure', () => {
    expect(pendingCopy(1)).toBe(
      "1 change is saved on this device only — it'll sync when you're back online.",
    )
    expect(pendingCopy(3)).toBe(
      "3 changes are saved on this device only — they'll sync when you're back online.",
    )
    for (const copy of [pendingCopy(1), pendingCopy(2), blockedCopy(1), WRITE_LOST]) {
      expect(copy).not.toMatch(/synced|secure|encrypted|backed up|safe/i)
    }
  })

  it('reports blocked writes as not saved', () => {
    expect(blockedCopy(1)).toBe("1 change couldn't be saved. Reload to see the current data.")
    expect(blockedCopy(2)).toBe("2 changes couldn't be saved. Reload to see the current data.")
  })

  it('gives up after three attempts', () => {
    expect(MAX_ATTEMPTS).toBe(3)
  })
})
