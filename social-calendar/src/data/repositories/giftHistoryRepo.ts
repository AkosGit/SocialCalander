import { ID, Query, type Databases, type Models } from 'node-appwrite'
import { DB_ID, COLLECTIONS } from '../schema'
import type { GiftHistoryDoc, GiftHistoryCreate } from '../schema'
import { ownerPermissions } from '../seed'

interface GiftHistoryRow { personId: string; title: string; givenAt: string; updatedAt: string }

type Clock = () => string
const defaultClock: Clock = () => new Date().toISOString()

// Controlled boundary (only this repo writes the row) — no defensive validation, like tasksRepo.
function toGiftHistoryDoc(raw: Models.Document & GiftHistoryRow): GiftHistoryDoc {
  return {
    $id: raw.$id,
    personId: raw.personId,
    title: raw.title,
    givenAt: raw.givenAt,
    updatedAt: raw.updatedAt,
  }
}

// Appwrite caps a single listDocuments page at a default of 25 rows. Given history is
// unbounded-growth just like tasks, and a profile's history list must see the WHOLE set — so we
// page to exhaustion via cursorAfter rather than silently truncating. PAGE_SIZE stays within
// Appwrite's per-request max; the loop terminates on the first short page. `baseQueries` (the
// personId equality filter) rides along on every page, not just the first.
const PAGE_SIZE = 100

async function listToExhaustion(databases: Databases, baseQueries: string[] = []): Promise<GiftHistoryDoc[]> {
  const rows: GiftHistoryDoc[] = []
  let cursor: string | undefined
  for (;;) {
    const queries = cursor
      ? [...baseQueries, Query.limit(PAGE_SIZE), Query.cursorAfter(cursor)]
      : [...baseQueries, Query.limit(PAGE_SIZE)]
    const res = await databases.listDocuments<Models.Document & GiftHistoryRow>(
      DB_ID, COLLECTIONS.giftHistory, queries,
    )
    for (const raw of res.documents) rows.push(toGiftHistoryDoc(raw))
    if (res.documents.length < PAGE_SIZE) break
    cursor = res.documents[res.documents.length - 1].$id
  }
  return rows
}

export const giftHistoryRepo = {
  /** A person's Given history — backs the profile's Gifts card. Uses `giftHistory.personId_idx`
   *  (paged to exhaustion, filter carried on every page). No `update`: given history is never
   *  edited in place (YAGNI + §5.6) — only created (a promotion) or removed (M14's cascade below). */
  async listByPerson(databases: Databases, personId: string): Promise<GiftHistoryDoc[]> {
    return listToExhaustion(databases, [Query.equal('personId', personId)])
  },

  async create(
    databases: Databases, userId: string, input: GiftHistoryCreate, now: Clock = defaultClock,
  ): Promise<GiftHistoryDoc> {
    const data: GiftHistoryRow = { ...input, updatedAt: now() }
    const raw = await databases.createDocument<Models.Document & GiftHistoryRow>(
      DB_ID, COLLECTIONS.giftHistory, ID.unique(), data, ownerPermissions(userId),
    )
    return toGiftHistoryDoc(raw)
  },

  /** M14 T5 (D-M14-16): hardDeletePerson's per-child cascade step. Mirrors sectionsRepo.remove/
   *  eventsRepo.remove exactly. */
  async remove(databases: Databases, id: string): Promise<void> {
    await databases.deleteDocument(DB_ID, COLLECTIONS.giftHistory, id)
  },
}
