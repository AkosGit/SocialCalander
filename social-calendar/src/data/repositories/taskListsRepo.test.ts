import { describe, it, expect, vi } from 'vitest'
import { Query, type Databases } from 'node-appwrite'
import { taskListsRepo } from './taskListsRepo'
import type { TaskListPatch } from './taskListsRepo'
import { DB_ID, COLLECTIONS } from '../schema'
import type { TaskListCreate, TaskListDoc } from '../schema'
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

const baseTaskListCreate: TaskListCreate = {
  name: 'To do',
  order: 0,
}

function rawTaskList(overrides: Record<string, unknown> = {}) {
  return {
    $id: 'l1',
    name: 'To do',
    order: 0,
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

describe('taskListsRepo.create', () => {
  it('sets owner permissions from ownerPermissions(userId)', async () => {
    const createDocument = vi.fn<CreateDocument>(async () => rawTaskList())
    const databases = { createDocument } as unknown as Databases

    await taskListsRepo.create(databases, 'u42', baseTaskListCreate)

    expect(createDocument.mock.calls[0][4]).toEqual(ownerPermissions('u42'))
  })

  it('targets DB_ID + COLLECTIONS.taskLists with a generated id and writes the full row, stamping updatedAt from the clock', async () => {
    const createDocument = vi.fn<CreateDocument>(async () => rawTaskList())
    const databases = { createDocument } as unknown as Databases

    const result = await taskListsRepo.create(databases, 'u42', baseTaskListCreate, () => '2026-07-24T00:00:00.000Z')

    expect(createDocument.mock.calls[0][0]).toBe(DB_ID)
    expect(createDocument.mock.calls[0][1]).toBe(COLLECTIONS.taskLists)
    expect(typeof createDocument.mock.calls[0][2]).toBe('string')
    const data = createDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data).toEqual({ name: 'To do', order: 0, updatedAt: '2026-07-24T00:00:00.000Z' })
    expect(result).toEqual<TaskListDoc>({
      $id: 'l1', name: 'To do', order: 0, updatedAt: '2026-01-01T00:00:00.000Z',
    })
  })
})

describe('taskListsRepo.listAll', () => {
  it('queries with only Query.limit(100) — no order query — targets the taskLists collection, and maps rows field-by-field', async () => {
    const listDocuments = vi.fn<ListDocuments>(async () => ({ documents: [rawTaskList()] }))
    const databases = { listDocuments } as unknown as Databases

    const result = await taskListsRepo.listAll(databases)

    expect(listDocuments.mock.calls[0][0]).toBe(DB_ID)
    expect(listDocuments.mock.calls[0][1]).toBe(COLLECTIONS.taskLists)
    expect(listDocuments.mock.calls[0][2]).toEqual([Query.limit(100)])
    expect(result).toEqual<TaskListDoc[]>([
      { $id: 'l1', name: 'To do', order: 0, updatedAt: '2026-01-01T00:00:00.000Z' },
    ])
  })

  it('paginates a full first page to exhaustion via cursorAfter', async () => {
    const page1 = Array.from({ length: 100 }, (_, i) => rawTaskList({ $id: `l${i}` }))
    const page2 = [rawTaskList({ $id: 'l100' })]
    const listDocuments = vi
      .fn<ListDocuments>()
      .mockResolvedValueOnce({ documents: page1 })
      .mockResolvedValueOnce({ documents: page2 })
    const databases = { listDocuments } as unknown as Databases

    const result = await taskListsRepo.listAll(databases)

    expect(listDocuments).toHaveBeenCalledTimes(2)
    expect(listDocuments.mock.calls[0][2]).toEqual([Query.limit(100)])
    expect(listDocuments.mock.calls[1][2]).toEqual([Query.limit(100), Query.cursorAfter('l99')])
    expect(result).toHaveLength(101)
    expect(result[result.length - 1].$id).toBe('l100')
  })

  it('stops after a single short page (no second request)', async () => {
    const listDocuments = vi.fn<ListDocuments>(async () => ({ documents: [rawTaskList()] }))
    const databases = { listDocuments } as unknown as Databases

    await taskListsRepo.listAll(databases)

    expect(listDocuments).toHaveBeenCalledTimes(1)
  })

  it('returns [] on an empty collection', async () => {
    const listDocuments = vi.fn<ListDocuments>(async () => ({ documents: [] }))
    const databases = { listDocuments } as unknown as Databases

    const result = await taskListsRepo.listAll(databases)

    expect(result).toEqual([])
  })
})

describe('taskListsRepo.update', () => {
  it('merges the patch and stamps a fresh updatedAt from the clock', async () => {
    const updateDocument = vi.fn<UpdateDocument>(async () => rawTaskList({ name: 'Doing' }))
    const databases = { updateDocument } as unknown as Databases

    const patch: TaskListPatch = { name: 'Doing' }
    const result = await taskListsRepo.update(databases, 'l1', patch, () => '2026-07-24T00:00:00.000Z')

    expect(updateDocument.mock.calls[0][0]).toBe(DB_ID)
    expect(updateDocument.mock.calls[0][1]).toBe(COLLECTIONS.taskLists)
    expect(updateDocument.mock.calls[0][2]).toBe('l1')
    const data = updateDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data).toEqual({ name: 'Doing', updatedAt: '2026-07-24T00:00:00.000Z' })
    expect(result.name).toBe('Doing')
  })

  it('stamps updatedAt even with an empty patch', async () => {
    const updateDocument = vi.fn<UpdateDocument>(async () => rawTaskList())
    const databases = { updateDocument } as unknown as Databases

    await taskListsRepo.update(databases, 'l1', {}, () => '2026-07-24T00:00:00.000Z')

    const data = updateDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data).toEqual({ updatedAt: '2026-07-24T00:00:00.000Z' })
  })
})

describe('taskListsRepo.remove', () => {
  it('calls deleteDocument with (DB_ID, COLLECTIONS.taskLists, id)', async () => {
    const deleteDocument = vi.fn<DeleteDocument>(async () => ({}))
    const databases = { deleteDocument } as unknown as Databases

    await taskListsRepo.remove(databases, 'l1')

    expect(deleteDocument.mock.calls[0]).toEqual([DB_ID, COLLECTIONS.taskLists, 'l1'])
  })
})
