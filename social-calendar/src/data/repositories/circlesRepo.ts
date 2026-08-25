import { ID, Query, type Databases, type Models } from 'node-appwrite'
import { DB_ID, COLLECTIONS } from '../schema'
import type { CircleDoc } from '../schema'
import { ownerPermissions } from '../seed'

type CircleRow = Omit<CircleDoc, '$id'>

type Clock = () => string
const defaultClock: Clock = () => new Date().toISOString()

function toCircleDoc(raw: Models.Document & CircleRow): CircleDoc {
  return { $id: raw.$id, name: raw.name, order: raw.order, updatedAt: raw.updatedAt }
}

// Appwrite caps a single listDocuments page at a default of 25 rows. The map (M8) and the circle
// picker both need every circle. Paged to exhaustion via cursorAfter, carrying the order-by-`order`
// query on every page. A local copy, mirroring sectionsRepo/interactionsRepo — cross-repo
// abstraction is not this task's job.
const PAGE_SIZE = 100

async function listToExhaustion(databases: Databases, baseQueries: string[]): Promise<CircleDoc[]> {
  const rows: CircleDoc[] = []
  let cursor: string | undefined
  for (;;) {
    const queries = cursor
      ? [...baseQueries, Query.limit(PAGE_SIZE), Query.cursorAfter(cursor)]
      : [...baseQueries, Query.limit(PAGE_SIZE)]
    const res = await databases.listDocuments<Models.Document & CircleRow>(
      DB_ID, COLLECTIONS.circles, queries,
    )
    for (const raw of res.documents) rows.push(toCircleDoc(raw))
    if (res.documents.length < PAGE_SIZE) break
    cursor = res.documents[res.documents.length - 1].$id
  }
  return rows
}

export const circlesRepo = {
  async list(databases: Databases): Promise<CircleDoc[]> {
    return listToExhaustion(databases, [Query.orderAsc('order')])
  },

  async create(
    databases: Databases, userId: string, name: string, order: number, now: Clock = defaultClock,
  ): Promise<CircleDoc> {
    const data: CircleRow = { name, order, updatedAt: now() }
    const raw = await databases.createDocument<Models.Document & CircleRow>(
      DB_ID, COLLECTIONS.circles, ID.unique(), data, ownerPermissions(userId),
    )
    return toCircleDoc(raw)
  },

  async rename(databases: Databases, id: string, name: string, now: Clock = defaultClock): Promise<CircleDoc> {
    const raw = await databases.updateDocument<Models.Document & CircleRow>(
      DB_ID, COLLECTIONS.circles, id, { name, updatedAt: now() },
    )
    return toCircleDoc(raw)
  },

  async remove(databases: Databases, id: string): Promise<void> {
    await databases.deleteDocument(DB_ID, COLLECTIONS.circles, id)
  },
}
