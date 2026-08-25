import { ID, Query, type Databases, type Models } from 'node-appwrite'
import { DB_ID, COLLECTIONS } from '../schema'
import type { EventDoc, EventCreate } from '../schema'
import { ownerPermissions } from '../seed'

/** A partial update — what the edit bar supplies. `updatedAt` is bumped by the repo. */
export type EventPatch = Partial<Pick<EventDoc, 'title' | 'date'>>

interface EventRow { personId: string; title: string; date: string; updatedAt: string }

type Clock = () => string
const defaultClock: Clock = () => new Date().toISOString()

// Controlled boundary (only this repo writes the row) — no defensive validation, like interactionsRepo.
function toEventDoc(raw: Models.Document & EventRow): EventDoc {
  return {
    $id: raw.$id,
    personId: raw.personId,
    title: raw.title,
    date: raw.date,
    updatedAt: raw.updatedAt,
  }
}

// Appwrite caps a single listDocuments page at a default of 25 rows. Events are unbounded-growth
// like interactions (one-off events accrue forever), and the calendar's correctness depends on
// seeing ALL of them — so we page to exhaustion via cursorAfter rather than silently truncating.
// PAGE_SIZE stays within Appwrite's per-request max; the loop terminates on the first short page.
const PAGE_SIZE = 100

async function listToExhaustion(databases: Databases): Promise<EventDoc[]> {
  const rows: EventDoc[] = []
  let cursor: string | undefined
  for (;;) {
    // No ordering query: `date` is deliberately NOT indexed (T0 provisions only `personId_idx`)
    // because the calendar loads everything unfiltered and orders it itself in the pure domain
    // functions (`upcoming`/`agenda`/`eventList` all sort). Do not add Query.orderAsc('date').
    const queries = cursor
      ? [Query.limit(PAGE_SIZE), Query.cursorAfter(cursor)]
      : [Query.limit(PAGE_SIZE)]
    const res = await databases.listDocuments<Models.Document & EventRow>(
      DB_ID, COLLECTIONS.events, queries,
    )
    for (const raw of res.documents) rows.push(toEventDoc(raw))
    if (res.documents.length < PAGE_SIZE) break
    cursor = res.documents[res.documents.length - 1].$id
  }
  return rows
}

export const eventsRepo = {
  /** Every event for every person — the calendar merges these with profile/task events and
   *  filters/orders the result client-side (paged to exhaustion, see `listToExhaustion`). */
  async listAll(databases: Databases): Promise<EventDoc[]> {
    return listToExhaustion(databases)
  },

  async create(
    databases: Databases, userId: string, input: EventCreate, now: Clock = defaultClock,
  ): Promise<EventDoc> {
    const data: EventRow = { ...input, updatedAt: now() }
    const raw = await databases.createDocument<Models.Document & EventRow>(
      DB_ID, COLLECTIONS.events, ID.unique(), data, ownerPermissions(userId),
    )
    return toEventDoc(raw)
  },

  async update(
    databases: Databases, id: string, patch: EventPatch, now: Clock = defaultClock,
  ): Promise<EventDoc> {
    const data = { ...patch, updatedAt: now() }
    const raw = await databases.updateDocument<Models.Document & EventRow>(DB_ID, COLLECTIONS.events, id, data)
    return toEventDoc(raw)
  },

  async remove(databases: Databases, id: string): Promise<void> {
    await databases.deleteDocument(DB_ID, COLLECTIONS.events, id)
  },
}
