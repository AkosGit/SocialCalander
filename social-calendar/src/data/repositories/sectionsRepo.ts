import { ID, Query, type Databases, type Models } from 'node-appwrite'
import { DB_ID, COLLECTIONS } from '../schema'
import type { SectionDoc, SectionInput } from '../schema'
import { ownerPermissions } from '../seed'

/** The public shape minus `$id`/`updatedAt` — what a caller supplies to `create`. Named `SectionCreate`
 * (not `SectionInput`) because schema.ts already exports `SectionInput` as the per-input discriminated union. */
export type SectionCreate = Omit<SectionDoc, '$id' | 'updatedAt'>
/** A partial update — what a caller supplies to `update`. `updatedAt` is bumped by the repo. */
export type SectionPatch = Partial<Omit<SectionDoc, '$id' | 'updatedAt'>>

/** Repo-internal detail (D1): Appwrite has no array/object attribute, so `inputs` is stored flat as a JSON string `payload`. */
interface SectionRow {
  personId: string
  title: string
  description: string
  sensitive: boolean
  order: number
  payload: string // JSON.stringify(inputs)
  updatedAt: string
}

type Clock = () => string
const defaultClock: Clock = () => new Date().toISOString()

/** The payload is only ever written by this repo, so it's a controlled boundary — no defensive parse guard needed for M2. */
function toSectionDoc(raw: Models.Document & SectionRow): SectionDoc {
  return {
    $id: raw.$id,
    personId: raw.personId,
    title: raw.title,
    description: raw.description,
    sensitive: raw.sensitive,
    order: raw.order,
    inputs: JSON.parse(raw.payload) as SectionInput[],
    updatedAt: raw.updatedAt,
  }
}

function flattenCreate(input: SectionCreate): Omit<SectionRow, 'updatedAt'> {
  const { inputs, ...rest } = input
  return { ...rest, payload: JSON.stringify(inputs) }
}

function flattenPatch(patch: SectionPatch): Partial<Omit<SectionRow, 'updatedAt'>> {
  const { inputs, ...rest } = patch
  return inputs ? { ...rest, payload: JSON.stringify(inputs) } : rest
}

// Appwrite caps a single listDocuments page at a default of 25 rows. The calendar (M5) derives
// its pink (profile) events from EVERY person's section date inputs, and the map (M8) partitions
// every in-scope person into pins vs. missing-address notes (D-M8-3) using per-person sections too
// — so both `listAll` and `listByPerson` page to exhaustion via cursorAfter, mirroring
// interactionsRepo's listToExhaustion. A local copy (not a shared generic) — cross-repo abstraction
// is not this task's job.
const PAGE_SIZE = 100

async function listToExhaustion(databases: Databases, baseQueries: string[]): Promise<SectionDoc[]> {
  const rows: SectionDoc[] = []
  let cursor: string | undefined
  for (;;) {
    const queries = cursor
      ? [...baseQueries, Query.limit(PAGE_SIZE), Query.cursorAfter(cursor)]
      : [...baseQueries, Query.limit(PAGE_SIZE)]
    const res = await databases.listDocuments<Models.Document & SectionRow>(
      DB_ID, COLLECTIONS.sections, queries,
    )
    for (const raw of res.documents) rows.push(toSectionDoc(raw))
    if (res.documents.length < PAGE_SIZE) break
    cursor = res.documents[res.documents.length - 1].$id
  }
  return rows
}

export const sectionsRepo = {
  async listByPerson(databases: Databases, personId: string): Promise<SectionDoc[]> {
    return listToExhaustion(databases, [Query.equal('personId', personId), Query.orderAsc('order')])
  },

  /** Every section for every person — the calendar derives its pink (profile) events from all section
   *  date inputs (M5 §7.1), so it needs the whole set, paged to exhaustion. No ordering query: the
   *  calendar doesn't care about `order`, and `sections.order` is not indexed. */
  async listAll(databases: Databases): Promise<SectionDoc[]> {
    return listToExhaustion(databases, [])
  },

  async get(databases: Databases, id: string): Promise<SectionDoc> {
    const raw = await databases.getDocument<Models.Document & SectionRow>(DB_ID, COLLECTIONS.sections, id)
    return toSectionDoc(raw)
  },

  async create(
    databases: Databases, userId: string, input: SectionCreate, now: Clock = defaultClock,
  ): Promise<SectionDoc> {
    const data = { ...flattenCreate(input), updatedAt: now() }
    const raw = await databases.createDocument<Models.Document & SectionRow>(
      DB_ID, COLLECTIONS.sections, ID.unique(), data, ownerPermissions(userId),
    )
    return toSectionDoc(raw)
  },

  async update(
    databases: Databases, id: string, patch: SectionPatch, now: Clock = defaultClock,
  ): Promise<SectionDoc> {
    const data = { ...flattenPatch(patch), updatedAt: now() }
    const raw = await databases.updateDocument<Models.Document & SectionRow>(DB_ID, COLLECTIONS.sections, id, data)
    return toSectionDoc(raw)
  },

  async remove(databases: Databases, id: string): Promise<void> {
    await databases.deleteDocument(DB_ID, COLLECTIONS.sections, id)
  },
}
