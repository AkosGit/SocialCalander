import { ID, Query, type Databases, type Models } from 'node-appwrite'
import { DB_ID, COLLECTIONS } from '../schema'
import type { GiftDoc, GiftCreate } from '../schema'
import { ownerPermissions } from '../seed'

/** A partial update — the card's toggle-sorted, set-occasion and rename edits each supply
 * whichever subset of these fields they touch. `updatedAt` is always bumped by the repo, never
 * by the caller. `personId` is deliberately excluded: a gift idea never changes owner (D-M7-1). */
export type GiftPatch = Partial<Pick<GiftDoc, 'title' | 'occasion' | 'sorted' | 'order'>>

interface GiftRow {
  personId: string; title: string; occasion: string; sorted: boolean; order: number; updatedAt: string
}

type Clock = () => string
const defaultClock: Clock = () => new Date().toISOString()

// Controlled boundary (only this repo writes the row) — no defensive validation, like tasksRepo.
function toGiftDoc(raw: Models.Document & GiftRow): GiftDoc {
  return {
    $id: raw.$id,
    personId: raw.personId,
    title: raw.title,
    occasion: raw.occasion,
    sorted: raw.sorted,
    order: raw.order,
    updatedAt: raw.updatedAt,
  }
}

// Appwrite caps a single listDocuments page at a default of 25 rows. Gift ideas are
// unbounded-growth just like tasks, and a profile's ideas list must see the WHOLE set — so we
// page to exhaustion via cursorAfter rather than silently truncating. PAGE_SIZE stays within
// Appwrite's per-request max; the loop terminates on the first short page. `baseQueries` (the
// personId equality filter) rides along on every page, not just the first.
const PAGE_SIZE = 100

async function listToExhaustion(databases: Databases, baseQueries: string[] = []): Promise<GiftDoc[]> {
  const rows: GiftDoc[] = []
  let cursor: string | undefined
  for (;;) {
    const queries = cursor
      ? [...baseQueries, Query.limit(PAGE_SIZE), Query.cursorAfter(cursor)]
      : [...baseQueries, Query.limit(PAGE_SIZE)]
    const res = await databases.listDocuments<Models.Document & GiftRow>(
      DB_ID, COLLECTIONS.gifts, queries,
    )
    for (const raw of res.documents) rows.push(toGiftDoc(raw))
    if (res.documents.length < PAGE_SIZE) break
    cursor = res.documents[res.documents.length - 1].$id
  }
  return rows
}

export const giftsRepo = {
  /** A person's gift ideas — backs the profile's Gifts card. Uses `gifts.personId_idx` (paged to
   *  exhaustion, filter carried on every page). */
  async listByPerson(databases: Databases, personId: string): Promise<GiftDoc[]> {
    return listToExhaustion(databases, [Query.equal('personId', personId)])
  },

  async create(
    databases: Databases, userId: string, input: GiftCreate, now: Clock = defaultClock,
  ): Promise<GiftDoc> {
    const data: GiftRow = { ...input, updatedAt: now() }
    const raw = await databases.createDocument<Models.Document & GiftRow>(
      DB_ID, COLLECTIONS.gifts, ID.unique(), data, ownerPermissions(userId),
    )
    return toGiftDoc(raw)
  },

  async update(
    databases: Databases, id: string, patch: GiftPatch, now: Clock = defaultClock,
  ): Promise<GiftDoc> {
    const data = { ...patch, updatedAt: now() }
    const raw = await databases.updateDocument<Models.Document & GiftRow>(DB_ID, COLLECTIONS.gifts, id, data)
    return toGiftDoc(raw)
  },

  async remove(databases: Databases, id: string): Promise<void> {
    await databases.deleteDocument(DB_ID, COLLECTIONS.gifts, id)
  },
}
