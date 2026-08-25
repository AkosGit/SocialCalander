import { describe, it, expect, vi } from 'vitest'
import { Query, type Databases } from 'node-appwrite'
import { giftHistoryRepo } from './giftHistoryRepo'
import { DB_ID, COLLECTIONS } from '../schema'
import type { GiftHistoryCreate, GiftHistoryDoc } from '../schema'
import { ownerPermissions } from '../seed'

type CreateDocument = (
  databaseId: string, collectionId: string, documentId: string, data: object, permissions?: string[],
) => Promise<object>
type ListDocuments = (
  databaseId: string, collectionId: string, queries?: string[],
) => Promise<{ documents: object[] }>
type DeleteDocument = (databaseId: string, collectionId: string, documentId: string) => Promise<object>

const baseGiftHistoryCreate: GiftHistoryCreate = {
  personId: 'p1',
  title: 'Wool scarf',
  givenAt: '2026-07-24',
}

function rawGiftHistory(overrides: Record<string, unknown> = {}) {
  return {
    $id: 'h1',
    personId: 'p1',
    title: 'Wool scarf',
    givenAt: '2026-07-24',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

describe('giftHistoryRepo.create', () => {
  it('sets owner permissions from ownerPermissions(userId)', async () => {
    const createDocument = vi.fn<CreateDocument>(async () => rawGiftHistory())
    const databases = { createDocument } as unknown as Databases

    await giftHistoryRepo.create(databases, 'u42', baseGiftHistoryCreate)

    expect(createDocument.mock.calls[0][4]).toEqual(ownerPermissions('u42'))
  })

  it('targets DB_ID + COLLECTIONS.giftHistory with a generated id and writes the full row, stamping updatedAt from the clock', async () => {
    const createDocument = vi.fn<CreateDocument>(async () => rawGiftHistory())
    const databases = { createDocument } as unknown as Databases

    const result = await giftHistoryRepo.create(
      databases, 'u42', baseGiftHistoryCreate, () => '2026-07-24T00:00:00.000Z',
    )

    expect(createDocument.mock.calls[0][0]).toBe(DB_ID)
    expect(createDocument.mock.calls[0][1]).toBe(COLLECTIONS.giftHistory)
    expect(typeof createDocument.mock.calls[0][2]).toBe('string')
    const data = createDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data).toEqual({
      personId: 'p1', title: 'Wool scarf', givenAt: '2026-07-24',
      updatedAt: '2026-07-24T00:00:00.000Z',
    })
    expect(result).toEqual<GiftHistoryDoc>({
      $id: 'h1', personId: 'p1', title: 'Wool scarf', givenAt: '2026-07-24',
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
  })
})

describe('giftHistoryRepo.listByPerson', () => {
  it('passes Query.equal("personId", …), targets the giftHistory collection, and maps rows field-by-field', async () => {
    const listDocuments = vi.fn<ListDocuments>(async () => ({ documents: [rawGiftHistory()] }))
    const databases = { listDocuments } as unknown as Databases

    const result = await giftHistoryRepo.listByPerson(databases, 'p1')

    expect(listDocuments.mock.calls[0][0]).toBe(DB_ID)
    expect(listDocuments.mock.calls[0][1]).toBe(COLLECTIONS.giftHistory)
    expect(listDocuments.mock.calls[0][2]).toEqual([Query.equal('personId', 'p1'), Query.limit(100)])
    expect(result).toEqual<GiftHistoryDoc[]>([
      {
        $id: 'h1', personId: 'p1', title: 'Wool scarf', givenAt: '2026-07-24',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ])
  })

  it('carries the personId equality filter on the second (cursor) page too', async () => {
    const page1 = Array.from({ length: 100 }, (_, i) => rawGiftHistory({ $id: `h${i}` }))
    const page2 = [rawGiftHistory({ $id: 'h100' })]
    const listDocuments = vi
      .fn<ListDocuments>()
      .mockResolvedValueOnce({ documents: page1 })
      .mockResolvedValueOnce({ documents: page2 })
    const databases = { listDocuments } as unknown as Databases

    const result = await giftHistoryRepo.listByPerson(databases, 'p1')

    expect(listDocuments).toHaveBeenCalledTimes(2)
    expect(listDocuments.mock.calls[0][2]).toEqual([Query.equal('personId', 'p1'), Query.limit(100)])
    expect(listDocuments.mock.calls[1][2]).toEqual([
      Query.equal('personId', 'p1'), Query.limit(100), Query.cursorAfter('h99'),
    ])
    expect(result).toHaveLength(101)
    expect(result[result.length - 1].$id).toBe('h100')
  })

  it('returns [] for a person with no gift history', async () => {
    const listDocuments = vi.fn<ListDocuments>(async () => ({ documents: [] }))
    const databases = { listDocuments } as unknown as Databases

    const result = await giftHistoryRepo.listByPerson(databases, 'nobody')

    expect(result).toEqual([])
  })
})

// M14 T5 (D-M14-16): hardDeletePerson's per-child cascade step. `remove` did not exist before this
// task (the doc comment above `listByPerson` used to say "no update/remove: read-only history" —
// true until the hard-delete cascade needed one). Mirrors sectionsRepo.remove exactly.
describe('giftHistoryRepo.remove', () => {
  it('calls deleteDocument with (DB_ID, COLLECTIONS.giftHistory, id)', async () => {
    const deleteDocument = vi.fn<DeleteDocument>(async () => ({}))
    const databases = { deleteDocument } as unknown as Databases

    await giftHistoryRepo.remove(databases, 'h1')

    expect(deleteDocument.mock.calls[0]).toEqual([DB_ID, COLLECTIONS.giftHistory, 'h1'])
  })
})
