import { describe, it, expect, vi } from 'vitest'
import { Query, type Databases } from 'node-appwrite'
import { eventsRepo } from './eventsRepo'
import type { EventPatch } from './eventsRepo'
import { DB_ID, COLLECTIONS } from '../schema'
import type { EventCreate, EventDoc } from '../schema'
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

const baseEventCreate: EventCreate = {
  personId: 'p1',
  title: 'Dinner',
  date: '2026-08-01',
}

function rawEvent(overrides: Record<string, unknown> = {}) {
  return {
    $id: 'e1',
    personId: 'p1',
    title: 'Dinner',
    date: '2026-08-01',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

describe('eventsRepo.create', () => {
  it('sets owner permissions from ownerPermissions(userId)', async () => {
    const createDocument = vi.fn<CreateDocument>(async () => rawEvent())
    const databases = { createDocument } as unknown as Databases

    await eventsRepo.create(databases, 'u42', baseEventCreate)

    expect(createDocument.mock.calls[0][4]).toEqual(ownerPermissions('u42'))
  })

  it('targets DB_ID + COLLECTIONS.events with a generated id and writes the full row', async () => {
    const createDocument = vi.fn<CreateDocument>(async () => rawEvent())
    const databases = { createDocument } as unknown as Databases

    const result = await eventsRepo.create(databases, 'u42', baseEventCreate, () => '2026-07-24T00:00:00.000Z')

    expect(createDocument.mock.calls[0][0]).toBe(DB_ID)
    expect(createDocument.mock.calls[0][1]).toBe(COLLECTIONS.events)
    expect(typeof createDocument.mock.calls[0][2]).toBe('string')
    const data = createDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data).toEqual({
      personId: 'p1', title: 'Dinner', date: '2026-08-01', updatedAt: '2026-07-24T00:00:00.000Z',
    })
    expect(result).toEqual<EventDoc>({
      $id: 'e1', personId: 'p1', title: 'Dinner', date: '2026-08-01', updatedAt: '2026-01-01T00:00:00.000Z',
    })
  })
})

describe('eventsRepo.listAll', () => {
  it('queries with only Query.limit(100) — no order query — targets the events collection, and maps rows', async () => {
    const listDocuments = vi.fn<ListDocuments>(async () => ({ documents: [rawEvent()] }))
    const databases = { listDocuments } as unknown as Databases

    const result = await eventsRepo.listAll(databases)

    expect(listDocuments.mock.calls[0][0]).toBe(DB_ID)
    expect(listDocuments.mock.calls[0][1]).toBe(COLLECTIONS.events)
    expect(listDocuments.mock.calls[0][2]).toEqual([Query.limit(100)])
    expect(result).toEqual<EventDoc[]>([
      { $id: 'e1', personId: 'p1', title: 'Dinner', date: '2026-08-01', updatedAt: '2026-01-01T00:00:00.000Z' },
    ])
  })

  it('paginates a full first page to exhaustion via cursorAfter (no order query threaded either)', async () => {
    const page1 = Array.from({ length: 100 }, (_, i) => rawEvent({ $id: `e${i}` }))
    const page2 = [rawEvent({ $id: 'e100' })]
    const listDocuments = vi
      .fn<ListDocuments>()
      .mockResolvedValueOnce({ documents: page1 })
      .mockResolvedValueOnce({ documents: page2 })
    const databases = { listDocuments } as unknown as Databases

    const result = await eventsRepo.listAll(databases)

    expect(listDocuments).toHaveBeenCalledTimes(2)
    expect(listDocuments.mock.calls[0][2]).toEqual([Query.limit(100)])
    expect(listDocuments.mock.calls[1][2]).toEqual([Query.limit(100), Query.cursorAfter('e99')])
    expect(result).toHaveLength(101)
    expect(result[result.length - 1].$id).toBe('e100')
  })
})

describe('eventsRepo.update', () => {
  it('writes the patch plus a clock-stamped updatedAt and targets the given id', async () => {
    const updateDocument = vi.fn<UpdateDocument>(async () => rawEvent({ title: 'Renamed' }))
    const databases = { updateDocument } as unknown as Databases

    const patch: EventPatch = { title: 'Renamed', date: '2026-09-01' }
    const result = await eventsRepo.update(databases, 'e1', patch, () => '2026-07-24T00:00:00.000Z')

    expect(updateDocument.mock.calls[0][0]).toBe(DB_ID)
    expect(updateDocument.mock.calls[0][1]).toBe(COLLECTIONS.events)
    expect(updateDocument.mock.calls[0][2]).toBe('e1')
    const data = updateDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data).toEqual({ title: 'Renamed', date: '2026-09-01', updatedAt: '2026-07-24T00:00:00.000Z' })
    expect(result.title).toBe('Renamed')
  })

  it('does not write a date key when the patch only carries title', async () => {
    const updateDocument = vi.fn<UpdateDocument>(async () => rawEvent({ title: 'Renamed' }))
    const databases = { updateDocument } as unknown as Databases

    await eventsRepo.update(databases, 'e1', { title: 'Renamed' }, () => '2026-07-24T00:00:00.000Z')

    const data = updateDocument.mock.calls[0][3] as Record<string, unknown>
    expect('date' in data).toBe(false)
    expect(data).toEqual({ title: 'Renamed', updatedAt: '2026-07-24T00:00:00.000Z' })
  })
})

describe('eventsRepo.remove', () => {
  it('calls deleteDocument with (DB_ID, COLLECTIONS.events, id)', async () => {
    const deleteDocument = vi.fn<DeleteDocument>(async () => ({}))
    const databases = { deleteDocument } as unknown as Databases

    await eventsRepo.remove(databases, 'e1')

    expect(deleteDocument.mock.calls[0]).toEqual([DB_ID, COLLECTIONS.events, 'e1'])
  })
})
