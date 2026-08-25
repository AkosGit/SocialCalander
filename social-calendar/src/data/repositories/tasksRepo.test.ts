import { describe, it, expect, vi } from 'vitest'
import { Query, type Databases } from 'node-appwrite'
import { tasksRepo } from './tasksRepo'
import type { TaskPatch } from './tasksRepo'
import { DB_ID, COLLECTIONS } from '../schema'
import type { TaskCreate, TaskDoc } from '../schema'
import { ownerPermissions } from '../seed'

type CreateDocument = (
  databaseId: string, collectionId: string, documentId: string, data: object, permissions?: string[],
) => Promise<object>
type ListDocuments = (
  databaseId: string, collectionId: string, queries?: string[],
) => Promise<{ documents: object[] }>
type UpdateDocument = (
  databaseId: string, collectionId: string, documentId: string, data?: object,
) => Promise<object>
type DeleteDocument = (databaseId: string, collectionId: string, documentId: string) => Promise<object>

const baseTaskCreate: TaskCreate = {
  personId: 'p1',
  listId: 'l1',
  title: 'Send birthday card',
  desc: '',
  date: '',
  looseEnd: false,
  done: false,
  order: 0,
}

function rawTask(overrides: Record<string, unknown> = {}) {
  return {
    $id: 't1',
    personId: 'p1',
    listId: 'l1',
    title: 'Send birthday card',
    desc: '',
    date: '',
    looseEnd: false,
    done: false,
    order: 0,
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

describe('tasksRepo.create', () => {
  it('sets owner permissions from ownerPermissions(userId)', async () => {
    const createDocument = vi.fn<CreateDocument>(async () => rawTask())
    const databases = { createDocument } as unknown as Databases

    await tasksRepo.create(databases, 'u42', baseTaskCreate)

    expect(createDocument.mock.calls[0][4]).toEqual(ownerPermissions('u42'))
  })

  it('targets DB_ID + COLLECTIONS.tasks with a generated id and writes the full row, stamping updatedAt from the clock', async () => {
    const createDocument = vi.fn<CreateDocument>(async () => rawTask())
    const databases = { createDocument } as unknown as Databases

    const result = await tasksRepo.create(databases, 'u42', baseTaskCreate, () => '2026-07-24T00:00:00.000Z')

    expect(createDocument.mock.calls[0][0]).toBe(DB_ID)
    expect(createDocument.mock.calls[0][1]).toBe(COLLECTIONS.tasks)
    expect(typeof createDocument.mock.calls[0][2]).toBe('string')
    const data = createDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data).toEqual({
      personId: 'p1', listId: 'l1', title: 'Send birthday card', desc: '', date: '',
      looseEnd: false, done: false, order: 0, updatedAt: '2026-07-24T00:00:00.000Z',
    })
    expect(result).toEqual<TaskDoc>({
      $id: 't1', personId: 'p1', listId: 'l1', title: 'Send birthday card', desc: '', date: '',
      looseEnd: false, done: false, order: 0, updatedAt: '2026-01-01T00:00:00.000Z',
    })
  })
})

describe('tasksRepo.listAll', () => {
  it('queries with only Query.limit(100) — no order query — targets the tasks collection, and maps rows field-by-field', async () => {
    const listDocuments = vi.fn<ListDocuments>(async () => ({ documents: [rawTask()] }))
    const databases = { listDocuments } as unknown as Databases

    const result = await tasksRepo.listAll(databases)

    expect(listDocuments.mock.calls[0][0]).toBe(DB_ID)
    expect(listDocuments.mock.calls[0][1]).toBe(COLLECTIONS.tasks)
    expect(listDocuments.mock.calls[0][2]).toEqual([Query.limit(100)])
    expect(result).toEqual<TaskDoc[]>([
      {
        $id: 't1', personId: 'p1', listId: 'l1', title: 'Send birthday card', desc: '', date: '',
        looseEnd: false, done: false, order: 0, updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ])
  })

  it('paginates a full first page to exhaustion via cursorAfter', async () => {
    const page1 = Array.from({ length: 100 }, (_, i) => rawTask({ $id: `t${i}` }))
    const page2 = [rawTask({ $id: 't100' })]
    const listDocuments = vi
      .fn<ListDocuments>()
      .mockResolvedValueOnce({ documents: page1 })
      .mockResolvedValueOnce({ documents: page2 })
    const databases = { listDocuments } as unknown as Databases

    const result = await tasksRepo.listAll(databases)

    expect(listDocuments).toHaveBeenCalledTimes(2)
    expect(listDocuments.mock.calls[0][2]).toEqual([Query.limit(100)])
    expect(listDocuments.mock.calls[1][2]).toEqual([Query.limit(100), Query.cursorAfter('t99')])
    expect(result).toHaveLength(101)
    expect(result[result.length - 1].$id).toBe('t100')
  })

  it('stops after a single short page (no second request)', async () => {
    const listDocuments = vi.fn<ListDocuments>(async () => ({ documents: [rawTask()] }))
    const databases = { listDocuments } as unknown as Databases

    await tasksRepo.listAll(databases)

    expect(listDocuments).toHaveBeenCalledTimes(1)
  })

  it('returns [] on an empty collection', async () => {
    const listDocuments = vi.fn<ListDocuments>(async () => ({ documents: [] }))
    const databases = { listDocuments } as unknown as Databases

    const result = await tasksRepo.listAll(databases)

    expect(result).toEqual([])
  })
})

describe('tasksRepo.listByPerson', () => {
  it('passes Query.equal("personId", …), targets the tasks collection, and maps rows', async () => {
    const listDocuments = vi.fn<ListDocuments>(async () => ({ documents: [rawTask()] }))
    const databases = { listDocuments } as unknown as Databases

    const result = await tasksRepo.listByPerson(databases, 'p1')

    expect(listDocuments.mock.calls[0][0]).toBe(DB_ID)
    expect(listDocuments.mock.calls[0][1]).toBe(COLLECTIONS.tasks)
    expect(listDocuments.mock.calls[0][2]).toEqual([Query.equal('personId', 'p1'), Query.limit(100)])
    expect(result).toEqual<TaskDoc[]>([
      {
        $id: 't1', personId: 'p1', listId: 'l1', title: 'Send birthday card', desc: '', date: '',
        looseEnd: false, done: false, order: 0, updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ])
  })

  it('carries the personId equality filter on the second (cursor) page too', async () => {
    const page1 = Array.from({ length: 100 }, (_, i) => rawTask({ $id: `t${i}` }))
    const page2 = [rawTask({ $id: 't100' })]
    const listDocuments = vi
      .fn<ListDocuments>()
      .mockResolvedValueOnce({ documents: page1 })
      .mockResolvedValueOnce({ documents: page2 })
    const databases = { listDocuments } as unknown as Databases

    const result = await tasksRepo.listByPerson(databases, 'p1')

    expect(listDocuments).toHaveBeenCalledTimes(2)
    expect(listDocuments.mock.calls[1][2]).toEqual([
      Query.equal('personId', 'p1'), Query.limit(100), Query.cursorAfter('t99'),
    ])
    expect(result).toHaveLength(101)
    expect(result[result.length - 1].$id).toBe('t100')
  })

  it('returns [] for a person with no tasks', async () => {
    const listDocuments = vi.fn<ListDocuments>(async () => ({ documents: [] }))
    const databases = { listDocuments } as unknown as Databases

    const result = await tasksRepo.listByPerson(databases, 'nobody')

    expect(result).toEqual([])
  })
})

describe('tasksRepo.update', () => {
  it('merges the patch and stamps a fresh updatedAt from the clock', async () => {
    const updateDocument = vi.fn<UpdateDocument>(async () => rawTask({ title: 'Renamed' }))
    const databases = { updateDocument } as unknown as Databases

    const patch: TaskPatch = { title: 'Renamed' }
    const result = await tasksRepo.update(databases, 't1', patch, () => '2026-07-24T00:00:00.000Z')

    expect(updateDocument.mock.calls[0][0]).toBe(DB_ID)
    expect(updateDocument.mock.calls[0][1]).toBe(COLLECTIONS.tasks)
    expect(updateDocument.mock.calls[0][2]).toBe('t1')
    const data = updateDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data).toEqual({ title: 'Renamed', updatedAt: '2026-07-24T00:00:00.000Z' })
    expect(result.title).toBe('Renamed')
  })

  it('stamps updatedAt even with an empty patch', async () => {
    const updateDocument = vi.fn<UpdateDocument>(async () => rawTask())
    const databases = { updateDocument } as unknown as Databases

    await tasksRepo.update(databases, 't1', {}, () => '2026-07-24T00:00:00.000Z')

    const data = updateDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data).toEqual({ updatedAt: '2026-07-24T00:00:00.000Z' })
  })

  it('can set listId and order together (the list-move write)', async () => {
    const updateDocument = vi.fn<UpdateDocument>(async () => rawTask({ listId: 'l2', order: 3 }))
    const databases = { updateDocument } as unknown as Databases

    await tasksRepo.update(databases, 't1', { listId: 'l2', order: 3 }, () => '2026-07-24T00:00:00.000Z')

    const data = updateDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data).toEqual({ listId: 'l2', order: 3, updatedAt: '2026-07-24T00:00:00.000Z' })
  })

  it('can set done (the thread toggle)', async () => {
    const updateDocument = vi.fn<UpdateDocument>(async () => rawTask({ done: true }))
    const databases = { updateDocument } as unknown as Databases

    await tasksRepo.update(databases, 't1', { done: true }, () => '2026-07-24T00:00:00.000Z')

    const data = updateDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data).toEqual({ done: true, updatedAt: '2026-07-24T00:00:00.000Z' })
  })
})

describe('tasksRepo.remove', () => {
  it('calls deleteDocument with (DB_ID, COLLECTIONS.tasks, id)', async () => {
    const deleteDocument = vi.fn<DeleteDocument>(async () => ({}))
    const databases = { deleteDocument } as unknown as Databases

    await tasksRepo.remove(databases, 't1')

    expect(deleteDocument.mock.calls[0]).toEqual([DB_ID, COLLECTIONS.tasks, 't1'])
  })
})
