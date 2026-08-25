import { ID, Query, type Databases, type Models } from 'node-appwrite'
import { DB_ID, COLLECTIONS } from '../schema'
import type { TaskDoc, TaskCreate } from '../schema'
import { ownerPermissions } from '../seed'

/** A partial update — T3's single `updateTask` action supplies whichever subset of these fields
 * a given edit (title, desc, date set/clear, list move, thread done toggle) touches. `updatedAt`
 * is always bumped by the repo, never by the caller. */
export type TaskPatch = Partial<Pick<TaskDoc,
  'personId' | 'listId' | 'title' | 'desc' | 'date' | 'looseEnd' | 'done' | 'order'
>>

interface TaskRow {
  personId: string; listId: string; title: string; desc: string; date: string
  looseEnd: boolean; done: boolean; order: number; updatedAt: string
}

type Clock = () => string
const defaultClock: Clock = () => new Date().toISOString()

// Controlled boundary (only this repo writes the row) — no defensive validation, like eventsRepo.
function toTaskDoc(raw: Models.Document & TaskRow): TaskDoc {
  return {
    $id: raw.$id,
    personId: raw.personId,
    listId: raw.listId,
    title: raw.title,
    desc: raw.desc,
    date: raw.date,
    looseEnd: raw.looseEnd,
    done: raw.done,
    order: raw.order,
    updatedAt: raw.updatedAt,
  }
}

// Appwrite caps a single listDocuments page at a default of 25 rows. Tasks are unbounded-growth
// exactly like events (cards + threads accrue forever), and both the board and a profile's open
// threads must see the WHOLE set — so we page to exhaustion via cursorAfter rather than silently
// truncating. PAGE_SIZE stays within Appwrite's per-request max; the loop terminates on the first
// short page. `baseQueries` (e.g. the personId equality filter) rides along on every page, not
// just the first.
const PAGE_SIZE = 100

async function listToExhaustion(databases: Databases, baseQueries: string[] = []): Promise<TaskDoc[]> {
  const rows: TaskDoc[] = []
  let cursor: string | undefined
  for (;;) {
    const queries = cursor
      ? [...baseQueries, Query.limit(PAGE_SIZE), Query.cursorAfter(cursor)]
      : [...baseQueries, Query.limit(PAGE_SIZE)]
    const res = await databases.listDocuments<Models.Document & TaskRow>(
      DB_ID, COLLECTIONS.tasks, queries,
    )
    for (const raw of res.documents) rows.push(toTaskDoc(raw))
    if (res.documents.length < PAGE_SIZE) break
    cursor = res.documents[res.documents.length - 1].$id
  }
  return rows
}

export const tasksRepo = {
  /** Every task for every person — the board (`boardFor`) and the calendar's dated-task merge
   *  both need the full set, scope-filtered/ordered client-side (paged to exhaustion). */
  async listAll(databases: Databases): Promise<TaskDoc[]> {
    return listToExhaustion(databases)
  },

  /** A person's tasks (board cards + open threads) — backs the profile's open-threads card via
   *  `openThreads`. Uses `tasks.personId_idx` (paged to exhaustion, filter carried on every page). */
  async listByPerson(databases: Databases, personId: string): Promise<TaskDoc[]> {
    return listToExhaustion(databases, [Query.equal('personId', personId)])
  },

  async create(
    databases: Databases, userId: string, input: TaskCreate, now: Clock = defaultClock,
  ): Promise<TaskDoc> {
    const data: TaskRow = { ...input, updatedAt: now() }
    const raw = await databases.createDocument<Models.Document & TaskRow>(
      DB_ID, COLLECTIONS.tasks, ID.unique(), data, ownerPermissions(userId),
    )
    return toTaskDoc(raw)
  },

  async update(
    databases: Databases, id: string, patch: TaskPatch, now: Clock = defaultClock,
  ): Promise<TaskDoc> {
    const data = { ...patch, updatedAt: now() }
    const raw = await databases.updateDocument<Models.Document & TaskRow>(DB_ID, COLLECTIONS.tasks, id, data)
    return toTaskDoc(raw)
  },

  async remove(databases: Databases, id: string): Promise<void> {
    await databases.deleteDocument(DB_ID, COLLECTIONS.tasks, id)
  },
}
