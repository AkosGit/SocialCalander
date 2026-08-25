import { describe, it, expect, vi } from 'vitest'
import { Query, type Databases } from 'node-appwrite'
import { interactionsRepo } from './interactionsRepo'
import type { InteractionCreate } from './interactionsRepo'
import { DB_ID, COLLECTIONS } from '../schema'
import type { InteractionDoc } from '../schema'
import { ownerPermissions } from '../seed'

type CreateDocument = (
  databaseId: string, collectionId: string, documentId: string, data: object, permissions?: string[],
) => Promise<object>
type ListDocuments = (
  databaseId: string, collectionId: string, queries?: string[],
) => Promise<{ documents: object[] }>
type DeleteDocument = (databaseId: string, collectionId: string, documentId: string) => Promise<object>

const baseInteractionCreate: InteractionCreate = {
  personId: 'p1',
  type: 'Call',
  note: 'Caught up about the move',
  at: '2026-07-20T10:00:00.000Z',
}

function rawInteraction(overrides: Record<string, unknown> = {}) {
  return {
    $id: 'i1',
    personId: 'p1',
    type: 'Call',
    note: 'Caught up about the move',
    at: '2026-07-20T10:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

describe('interactionsRepo.create', () => {
  it('sets owner permissions from ownerPermissions(userId)', async () => {
    const createDocument = vi.fn<CreateDocument>(async () => rawInteraction())
    const databases = { createDocument } as unknown as Databases

    await interactionsRepo.create(databases, 'u42', baseInteractionCreate)

    expect(createDocument.mock.calls[0][4]).toEqual(ownerPermissions('u42'))
  })

  it('writes updatedAt using the injected clock while writing the caller-supplied at verbatim', async () => {
    const createDocument = vi.fn<CreateDocument>(async () => rawInteraction())
    const databases = { createDocument } as unknown as Databases

    await interactionsRepo.create(databases, 'u42', baseInteractionCreate, () => '2026-07-24T00:00:00.000Z')

    const data = createDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data.updatedAt).toBe('2026-07-24T00:00:00.000Z')
    expect(data.at).toBe('2026-07-20T10:00:00.000Z')
  })

  it('targets the interactions collection in DB_ID with ID.unique() and writes the full row', async () => {
    const createDocument = vi.fn<CreateDocument>(async () => rawInteraction())
    const databases = { createDocument } as unknown as Databases

    const result = await interactionsRepo.create(databases, 'u42', baseInteractionCreate, () => '2026-07-24T00:00:00.000Z')

    expect(createDocument.mock.calls[0][0]).toBe(DB_ID)
    expect(createDocument.mock.calls[0][1]).toBe(COLLECTIONS.interactions)
    expect(typeof createDocument.mock.calls[0][2]).toBe('string')
    const data = createDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data).toEqual({
      personId: 'p1', type: 'Call', note: 'Caught up about the move',
      at: '2026-07-20T10:00:00.000Z', updatedAt: '2026-07-24T00:00:00.000Z',
    })
    expect(result).toEqual<InteractionDoc>({
      $id: 'i1', personId: 'p1', type: 'Call', note: 'Caught up about the move',
      at: '2026-07-20T10:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    })
  })
})

describe('interactionsRepo.listByPerson', () => {
  it('queries by personId ordered by at descending, targets the interactions collection, and maps rows', async () => {
    const listDocuments = vi.fn<ListDocuments>(async () => ({ documents: [rawInteraction()] }))
    const databases = { listDocuments } as unknown as Databases

    const result = await interactionsRepo.listByPerson(databases, 'p1')

    expect(listDocuments.mock.calls[0][0]).toBe(DB_ID)
    expect(listDocuments.mock.calls[0][1]).toBe(COLLECTIONS.interactions)
    expect(listDocuments.mock.calls[0][2]).toEqual([
      Query.equal('personId', 'p1'), Query.orderDesc('at'), Query.limit(100),
    ])
    expect(result).toEqual<InteractionDoc[]>([
      {
        $id: 'i1', personId: 'p1', type: 'Call', note: 'Caught up about the move',
        at: '2026-07-20T10:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ])
  })

  it('paginates a full page to exhaustion, threading cursorAfter while keeping the personId filter', async () => {
    const page1 = Array.from({ length: 100 }, (_, i) => rawInteraction({ $id: `i${i}` }))
    const page2 = [rawInteraction({ $id: 'i100' })]
    const listDocuments = vi
      .fn<ListDocuments>()
      .mockResolvedValueOnce({ documents: page1 })
      .mockResolvedValueOnce({ documents: page2 })
    const databases = { listDocuments } as unknown as Databases

    const result = await interactionsRepo.listByPerson(databases, 'p1')

    expect(listDocuments).toHaveBeenCalledTimes(2)
    expect(listDocuments.mock.calls[1][2]).toEqual([
      Query.equal('personId', 'p1'), Query.orderDesc('at'), Query.limit(100), Query.cursorAfter('i99'),
    ])
    expect(result).toHaveLength(101)
    expect(result[result.length - 1].$id).toBe('i100')
  })
})

describe('interactionsRepo.listAll', () => {
  it('queries ordered by at descending, targets the interactions collection, and maps rows', async () => {
    const listDocuments = vi.fn<ListDocuments>(async () => ({
      documents: [rawInteraction({ $id: 'i2', personId: 'p2' }), rawInteraction({ $id: 'i1' })],
    }))
    const databases = { listDocuments } as unknown as Databases

    const result = await interactionsRepo.listAll(databases)

    expect(listDocuments.mock.calls[0][0]).toBe(DB_ID)
    expect(listDocuments.mock.calls[0][1]).toBe(COLLECTIONS.interactions)
    expect(listDocuments.mock.calls[0][2]).toEqual([Query.orderDesc('at'), Query.limit(100)])
    expect(result.map((r) => r.$id)).toEqual(['i2', 'i1'])
  })

  it('paginates to exhaustion so a full first page is not silently truncated', async () => {
    const page1 = Array.from({ length: 100 }, (_, i) => rawInteraction({ $id: `i${i}` }))
    const page2 = [rawInteraction({ $id: 'i100' })]
    const listDocuments = vi
      .fn<ListDocuments>()
      .mockResolvedValueOnce({ documents: page1 })
      .mockResolvedValueOnce({ documents: page2 })
    const databases = { listDocuments } as unknown as Databases

    const result = await interactionsRepo.listAll(databases)

    expect(listDocuments).toHaveBeenCalledTimes(2)
    expect(listDocuments.mock.calls[0][2]).toEqual([Query.orderDesc('at'), Query.limit(100)])
    expect(listDocuments.mock.calls[1][2]).toEqual([
      Query.orderDesc('at'), Query.limit(100), Query.cursorAfter('i99'),
    ])
    expect(result).toHaveLength(101)
    expect(result[result.length - 1].$id).toBe('i100')
  })
})

// M14 T5 (D-M14-16): hardDeletePerson's per-child cascade step. Mirrors sectionsRepo.remove/
// eventsRepo.remove exactly — a bare deleteDocument call, no read-back.
describe('interactionsRepo.remove', () => {
  it('calls deleteDocument with (DB_ID, COLLECTIONS.interactions, id)', async () => {
    const deleteDocument = vi.fn<DeleteDocument>(async () => ({}))
    const databases = { deleteDocument } as unknown as Databases

    await interactionsRepo.remove(databases, 'i1')

    expect(deleteDocument.mock.calls[0]).toEqual([DB_ID, COLLECTIONS.interactions, 'i1'])
  })
})
