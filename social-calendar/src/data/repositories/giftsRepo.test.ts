import { describe, it, expect, vi } from 'vitest'
import { Query, type Databases } from 'node-appwrite'
import { giftsRepo } from './giftsRepo'
import type { GiftPatch } from './giftsRepo'
import { DB_ID, COLLECTIONS } from '../schema'
import type { GiftCreate, GiftDoc } from '../schema'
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

const baseGiftCreate: GiftCreate = {
  personId: 'p1',
  title: 'Wool scarf',
  occasion: '',
  sorted: false,
  order: 0,
}

function rawGift(overrides: Record<string, unknown> = {}) {
  return {
    $id: 'g1',
    personId: 'p1',
    title: 'Wool scarf',
    occasion: '',
    sorted: false,
    order: 0,
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

describe('giftsRepo.create', () => {
  it('sets owner permissions from ownerPermissions(userId)', async () => {
    const createDocument = vi.fn<CreateDocument>(async () => rawGift())
    const databases = { createDocument } as unknown as Databases

    await giftsRepo.create(databases, 'u42', baseGiftCreate)

    expect(createDocument.mock.calls[0][4]).toEqual(ownerPermissions('u42'))
  })

  it('targets DB_ID + COLLECTIONS.gifts with a generated id and writes the full row, stamping updatedAt from the clock', async () => {
    const createDocument = vi.fn<CreateDocument>(async () => rawGift())
    const databases = { createDocument } as unknown as Databases

    const result = await giftsRepo.create(databases, 'u42', baseGiftCreate, () => '2026-07-24T00:00:00.000Z')

    expect(createDocument.mock.calls[0][0]).toBe(DB_ID)
    expect(createDocument.mock.calls[0][1]).toBe(COLLECTIONS.gifts)
    expect(typeof createDocument.mock.calls[0][2]).toBe('string')
    const data = createDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data).toEqual({
      personId: 'p1', title: 'Wool scarf', occasion: '', sorted: false, order: 0,
      updatedAt: '2026-07-24T00:00:00.000Z',
    })
    expect(result).toEqual<GiftDoc>({
      $id: 'g1', personId: 'p1', title: 'Wool scarf', occasion: '', sorted: false, order: 0,
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
  })
})

describe('giftsRepo.listByPerson', () => {
  it('passes Query.equal("personId", …), targets the gifts collection, and maps rows field-by-field', async () => {
    const listDocuments = vi.fn<ListDocuments>(async () => ({ documents: [rawGift()] }))
    const databases = { listDocuments } as unknown as Databases

    const result = await giftsRepo.listByPerson(databases, 'p1')

    expect(listDocuments.mock.calls[0][0]).toBe(DB_ID)
    expect(listDocuments.mock.calls[0][1]).toBe(COLLECTIONS.gifts)
    expect(listDocuments.mock.calls[0][2]).toEqual([Query.equal('personId', 'p1'), Query.limit(100)])
    expect(result).toEqual<GiftDoc[]>([
      {
        $id: 'g1', personId: 'p1', title: 'Wool scarf', occasion: '', sorted: false, order: 0,
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ])
  })

  it('carries the personId equality filter on the second (cursor) page too', async () => {
    const page1 = Array.from({ length: 100 }, (_, i) => rawGift({ $id: `g${i}` }))
    const page2 = [rawGift({ $id: 'g100' })]
    const listDocuments = vi
      .fn<ListDocuments>()
      .mockResolvedValueOnce({ documents: page1 })
      .mockResolvedValueOnce({ documents: page2 })
    const databases = { listDocuments } as unknown as Databases

    const result = await giftsRepo.listByPerson(databases, 'p1')

    expect(listDocuments).toHaveBeenCalledTimes(2)
    expect(listDocuments.mock.calls[0][2]).toEqual([Query.equal('personId', 'p1'), Query.limit(100)])
    expect(listDocuments.mock.calls[1][2]).toEqual([
      Query.equal('personId', 'p1'), Query.limit(100), Query.cursorAfter('g99'),
    ])
    expect(result).toHaveLength(101)
    expect(result[result.length - 1].$id).toBe('g100')
  })

  it('returns [] for a person with no gifts', async () => {
    const listDocuments = vi.fn<ListDocuments>(async () => ({ documents: [] }))
    const databases = { listDocuments } as unknown as Databases

    const result = await giftsRepo.listByPerson(databases, 'nobody')

    expect(result).toEqual([])
  })
})

describe('giftsRepo.update', () => {
  it('merges the patch and stamps a fresh updatedAt from the clock', async () => {
    const updateDocument = vi.fn<UpdateDocument>(async () => rawGift({ title: 'Renamed' }))
    const databases = { updateDocument } as unknown as Databases

    const patch: GiftPatch = { title: 'Renamed' }
    const result = await giftsRepo.update(databases, 'g1', patch, () => '2026-07-24T00:00:00.000Z')

    expect(updateDocument.mock.calls[0][0]).toBe(DB_ID)
    expect(updateDocument.mock.calls[0][1]).toBe(COLLECTIONS.gifts)
    expect(updateDocument.mock.calls[0][2]).toBe('g1')
    const data = updateDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data).toEqual({ title: 'Renamed', updatedAt: '2026-07-24T00:00:00.000Z' })
    expect(result.title).toBe('Renamed')
  })

  it('stamps updatedAt even with an empty patch', async () => {
    const updateDocument = vi.fn<UpdateDocument>(async () => rawGift())
    const databases = { updateDocument } as unknown as Databases

    await giftsRepo.update(databases, 'g1', {}, () => '2026-07-24T00:00:00.000Z')

    const data = updateDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data).toEqual({ updatedAt: '2026-07-24T00:00:00.000Z' })
  })

  it('can set sorted and order together (the toggle path)', async () => {
    const updateDocument = vi.fn<UpdateDocument>(async () => rawGift({ sorted: true, order: 3 }))
    const databases = { updateDocument } as unknown as Databases

    await giftsRepo.update(databases, 'g1', { sorted: true, order: 3 }, () => '2026-07-24T00:00:00.000Z')

    const data = updateDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data).toEqual({ sorted: true, order: 3, updatedAt: '2026-07-24T00:00:00.000Z' })
  })
})

describe('giftsRepo.remove', () => {
  it('calls deleteDocument with (DB_ID, COLLECTIONS.gifts, id)', async () => {
    const deleteDocument = vi.fn<DeleteDocument>(async () => ({}))
    const databases = { deleteDocument } as unknown as Databases

    await giftsRepo.remove(databases, 'g1')

    expect(deleteDocument.mock.calls[0]).toEqual([DB_ID, COLLECTIONS.gifts, 'g1'])
  })
})
