import { ID, Query, type Databases, type Models } from 'node-appwrite'
import { DB_ID, COLLECTIONS } from '../schema'
import type { TaskListDoc, TaskListCreate } from '../schema'
import { ownerPermissions } from '../seed'

/** A partial update — a list rename (`name`) or the append-only order stamp (`order`). `updatedAt`
 * is always bumped by the repo, never by the caller. */
export type TaskListPatch = Partial<Pick<TaskListDoc, 'name' | 'order'>>

interface TaskListRow { name: string; order: number; updatedAt: string }

type Clock = () => string
const defaultClock: Clock = () => new Date().toISOString()

// Controlled boundary (only this repo writes the row) — no defensive validation, like eventsRepo.
function toTaskListDoc(raw: Models.Document & TaskListRow): TaskListDoc {
  return {
    $id: raw.$id,
    name: raw.name,
    order: raw.order,
    updatedAt: raw.updatedAt,
  }
}

// Appwrite caps a single listDocuments page at a default of 25 rows. Lists are few in practice but
// still unbounded-growth like tasks, so we page to exhaustion via cursorAfter for consistency and
// correctness rather than assuming a board never grows past one page. PAGE_SIZE stays within
// Appwrite's per-request max; the loop terminates on the first short page.
const PAGE_SIZE = 100

async function listToExhaustion(databases: Databases): Promise<TaskListDoc[]> {
  const rows: TaskListDoc[] = []
  let cursor: string | undefined
  for (;;) {
    // No ordering query: neither collection has an index on `order` (T0 provisions only
    // `tasks.personId_idx`), and the board already sorts lists by `order` itself in the pure
    // domain layer (`boardFor`). Do not add Query.orderAsc('order').
    const queries = cursor
      ? [Query.limit(PAGE_SIZE), Query.cursorAfter(cursor)]
      : [Query.limit(PAGE_SIZE)]
    const res = await databases.listDocuments<Models.Document & TaskListRow>(
      DB_ID, COLLECTIONS.taskLists, queries,
    )
    for (const raw of res.documents) rows.push(toTaskListDoc(raw))
    if (res.documents.length < PAGE_SIZE) break
    cursor = res.documents[res.documents.length - 1].$id
  }
  return rows
}

export const taskListsRepo = {
  /** Every list on the board — `boardFor` sorts them by `order` client-side (paged to exhaustion). */
  async listAll(databases: Databases): Promise<TaskListDoc[]> {
    return listToExhaustion(databases)
  },

  async create(
    databases: Databases, userId: string, input: TaskListCreate, now: Clock = defaultClock,
  ): Promise<TaskListDoc> {
    const data: TaskListRow = { ...input, updatedAt: now() }
    const raw = await databases.createDocument<Models.Document & TaskListRow>(
      DB_ID, COLLECTIONS.taskLists, ID.unique(), data, ownerPermissions(userId),
    )
    return toTaskListDoc(raw)
  },

  async update(
    databases: Databases, id: string, patch: TaskListPatch, now: Clock = defaultClock,
  ): Promise<TaskListDoc> {
    const data = { ...patch, updatedAt: now() }
    const raw = await databases.updateDocument<Models.Document & TaskListRow>(DB_ID, COLLECTIONS.taskLists, id, data)
    return toTaskListDoc(raw)
  },

  async remove(databases: Databases, id: string): Promise<void> {
    await databases.deleteDocument(DB_ID, COLLECTIONS.taskLists, id)
  },
}
