import { ID, Query, type Databases, type Models } from 'node-appwrite'
import { DB_ID, COLLECTIONS } from '../schema'
import type { InteractionDoc, InteractionType } from '../schema'
import { ownerPermissions } from '../seed'

/** Public shape minus `$id`/`updatedAt` — what a caller supplies to `create`. `at` (the interaction
 * date) IS caller-supplied (a seeded historical entry passes a past date); only `updatedAt` is repo-stamped. */
export type InteractionCreate = Omit<InteractionDoc, '$id' | 'updatedAt'>

interface InteractionRow { personId: string; type: InteractionType; note: string; at: string; updatedAt: string }

type Clock = () => string
const defaultClock: Clock = () => new Date().toISOString()

// Controlled boundary (only this repo writes the row) — no defensive validation, like sectionsRepo.
function toInteractionDoc(raw: Models.Document & InteractionRow): InteractionDoc {
  return {
    $id: raw.$id,
    personId: raw.personId,
    type: raw.type,
    note: raw.note,
    at: raw.at,
    updatedAt: raw.updatedAt,
  }
}

// Appwrite caps a single listDocuments page at a default of 25 rows. Interactions are the only
// unbounded-growth collection (they accrue forever), and both the global Timeline (§11 "every
// interaction") and the derived stats/cadence math must see the WHOLE set — so we page to
// exhaustion via cursorAfter rather than silently truncating. PAGE_SIZE stays within Appwrite's
// per-request max; the loop terminates on the first short page.
const PAGE_SIZE = 100

async function listToExhaustion(
  databases: Databases, baseQueries: string[],
): Promise<InteractionDoc[]> {
  const rows: InteractionDoc[] = []
  let cursor: string | undefined
  for (;;) {
    const queries = cursor
      ? [...baseQueries, Query.limit(PAGE_SIZE), Query.cursorAfter(cursor)]
      : [...baseQueries, Query.limit(PAGE_SIZE)]
    const res = await databases.listDocuments<Models.Document & InteractionRow>(
      DB_ID, COLLECTIONS.interactions, queries,
    )
    for (const raw of res.documents) rows.push(toInteractionDoc(raw))
    if (res.documents.length < PAGE_SIZE) break
    cursor = res.documents[res.documents.length - 1].$id
  }
  return rows
}

export const interactionsRepo = {
  /** Per-person Timeline tab (T5): newest-first, all of them (paged to exhaustion). */
  async listByPerson(databases: Databases, personId: string): Promise<InteractionDoc[]> {
    return listToExhaustion(databases, [Query.equal('personId', personId), Query.orderDesc('at')])
  },

  /** Global Timeline view (T6): every interaction, newest-first (paged to exhaustion). */
  async listAll(databases: Databases): Promise<InteractionDoc[]> {
    return listToExhaustion(databases, [Query.orderDesc('at')])
  },

  async create(
    databases: Databases, userId: string, input: InteractionCreate, now: Clock = defaultClock,
  ): Promise<InteractionDoc> {
    const data: InteractionRow = { ...input, updatedAt: now() }
    const raw = await databases.createDocument<Models.Document & InteractionRow>(
      DB_ID, COLLECTIONS.interactions, ID.unique(), data, ownerPermissions(userId),
    )
    return toInteractionDoc(raw)
  },

  /** M14 T5 (D-M14-16): hardDeletePerson's per-child cascade step. Mirrors sectionsRepo.remove/
   *  eventsRepo.remove exactly. */
  async remove(databases: Databases, id: string): Promise<void> {
    await databases.deleteDocument(DB_ID, COLLECTIONS.interactions, id)
  },
}
