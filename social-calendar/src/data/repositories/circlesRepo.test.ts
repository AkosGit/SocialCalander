import { describe, it, expect, vi } from 'vitest'
import { Query, type Databases } from 'node-appwrite'
import { circlesRepo } from './circlesRepo'
import { DB_ID, COLLECTIONS } from '../schema'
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

function rawCircle(overrides: Record<string, unknown> = {}) {
  return { $id: 'c1', name: 'Family', order: 0, updatedAt: '2026-01-01T00:00:00.000Z', ...overrides }
}

describe('circlesRepo.create', () => {
  it('sets owner permissions from ownerPermissions(userId) and writes updatedAt', async () => {
    const createDocument = vi.fn<CreateDocument>(async () => rawCircle())
    const databases = { createDocument } as unknown as Databases

    await circlesRepo.create(databases, 'u42', 'Family', 0, () => '2026-07-24T00:00:00.000Z')

    expect(createDocument.mock.calls[0][0]).toBe(DB_ID)
    expect(createDocument.mock.calls[0][1]).toBe(COLLECTIONS.circles)
    expect(createDocument.mock.calls[0][4]).toEqual(ownerPermissions('u42'))
    const data = createDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data).toMatchObject({ name: 'Family', order: 0, updatedAt: '2026-07-24T00:00:00.000Z' })
  })

  it('maps the created row back to CircleDoc', async () => {
    const createDocument = vi.fn<CreateDocument>(async () => rawCircle({ $id: 'c9' }))
    const databases = { createDocument } as unknown as Databases

    const result = await circlesRepo.create(databases, 'u42', 'Family', 0)

    expect(result.$id).toBe('c9')
    expect(result.name).toBe('Family')
  })
})

describe('circlesRepo.list', () => {
  it('orders by `order` ascending and requests page-limit 100, making exactly one call for a single short page', async () => {
    const listDocuments = vi.fn<ListDocuments>(async () => ({ documents: [rawCircle()] }))
    const databases = { listDocuments } as unknown as Databases

    await circlesRepo.list(databases)

    expect(listDocuments).toHaveBeenCalledTimes(1)
    expect(listDocuments.mock.calls[0][0]).toBe(DB_ID)
    expect(listDocuments.mock.calls[0][1]).toBe(COLLECTIONS.circles)
    expect(listDocuments.mock.calls[0][2]).toEqual([Query.orderAsc('order'), Query.limit(100)])
  })

  // T3.5 review: the zero-row path through the cursor loop was only exercised transitively.
  it('returns [] after a single call when the collection is empty', async () => {
    const listDocuments = vi.fn<ListDocuments>(async () => ({ documents: [] }))
    const databases = { listDocuments } as unknown as Databases

    expect(await circlesRepo.list(databases)).toEqual([])
    expect(listDocuments).toHaveBeenCalledTimes(1)
  })

  it('paginates a full first page of 100 rows to exhaustion via cursorAfter, carrying the order filter on the second page', async () => {
    const page1 = Array.from({ length: 100 }, (_, i) => rawCircle({ $id: `c${i}`, order: i }))
    const page2 = [rawCircle({ $id: 'c100', order: 100 })]
    const listDocuments = vi
      .fn<ListDocuments>()
      .mockResolvedValueOnce({ documents: page1 })
      .mockResolvedValueOnce({ documents: page2 })
    const databases = { listDocuments } as unknown as Databases

    const result = await circlesRepo.list(databases)

    expect(listDocuments).toHaveBeenCalledTimes(2)
    expect(listDocuments.mock.calls[0][2]).toEqual([Query.orderAsc('order'), Query.limit(100)])
    expect(listDocuments.mock.calls[1][2]).toEqual([
      Query.orderAsc('order'), Query.limit(100), Query.cursorAfter('c99'),
    ])
    expect(result).toHaveLength(101)
    expect(result[result.length - 1].$id).toBe('c100')
  })

  it('terminates after a full page followed by an empty page (no third call)', async () => {
    const page1 = Array.from({ length: 100 }, (_, i) => rawCircle({ $id: `c${i}` }))
    const listDocuments = vi
      .fn<ListDocuments>()
      .mockResolvedValueOnce({ documents: page1 })
      .mockResolvedValueOnce({ documents: [] })
    const databases = { listDocuments } as unknown as Databases

    const result = await circlesRepo.list(databases)

    expect(listDocuments).toHaveBeenCalledTimes(2)
    expect(result).toHaveLength(100)
  })

  it('maps rows to CircleDoc', async () => {
    const listDocuments = vi.fn<ListDocuments>(async () => ({
      documents: [rawCircle({ $id: 'c1', name: 'Family', order: 0 }), rawCircle({ $id: 'c2', name: 'Work', order: 1 })],
    }))
    const databases = { listDocuments } as unknown as Databases

    const result = await circlesRepo.list(databases)

    expect(result).toEqual([
      { $id: 'c1', name: 'Family', order: 0, updatedAt: '2026-01-01T00:00:00.000Z' },
      { $id: 'c2', name: 'Work', order: 1, updatedAt: '2026-01-01T00:00:00.000Z' },
    ])
  })
})

describe('circlesRepo.rename', () => {
  it('bumps updatedAt to the injected clock value (a mutation dropping the write fails this)', async () => {
    const updateDocument = vi.fn<UpdateDocument>(async () => rawCircle({ name: 'Familia', updatedAt: '2026-07-24T00:00:00.000Z' }))
    const databases = { updateDocument } as unknown as Databases

    await circlesRepo.rename(databases, 'c1', 'Familia', () => '2026-07-24T00:00:00.000Z')

    expect(updateDocument.mock.calls[0][0]).toBe(DB_ID)
    expect(updateDocument.mock.calls[0][1]).toBe(COLLECTIONS.circles)
    expect(updateDocument.mock.calls[0][2]).toBe('c1')
    const data = updateDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data).toEqual({ name: 'Familia', updatedAt: '2026-07-24T00:00:00.000Z' })
  })

  it('maps the renamed row back to CircleDoc', async () => {
    const updateDocument = vi.fn<UpdateDocument>(async () => rawCircle({ name: 'Familia' }))
    const databases = { updateDocument } as unknown as Databases

    const result = await circlesRepo.rename(databases, 'c1', 'Familia')

    expect(result.name).toBe('Familia')
  })
})

describe('circlesRepo.remove', () => {
  it('calls deleteDocument with the given id', async () => {
    const deleteDocument = vi.fn<DeleteDocument>(async () => ({}))
    const databases = { deleteDocument } as unknown as Databases

    await circlesRepo.remove(databases, 'c1')

    expect(deleteDocument.mock.calls[0]).toEqual([DB_ID, COLLECTIONS.circles, 'c1'])
  })
})
