import { ID, Query, type Databases, type Models } from 'node-appwrite'
import { DB_ID, COLLECTIONS } from '../schema'
import type { Cadence, CadenceUnit, PersonDoc } from '../schema'
import { ownerPermissions } from '../seed'
import { avatarHue } from '../../domain/people'

/** The public shape minus `$id`/`updatedAt`/`createdAt` — what a caller supplies to `create`.
 *  `createdAt` (M12 D-M12-3) is Appwrite's system field, stamped at insert — never a caller input. */
export type PersonInput = Omit<PersonDoc, '$id' | 'updatedAt' | 'createdAt'>
/** A partial update — what a caller supplies to `update`. `updatedAt` is bumped by the repo;
 *  `createdAt` is Omitted for the same reason as `PersonInput` above. */
export type PersonPatch = Partial<Omit<PersonDoc, '$id' | 'updatedAt' | 'createdAt'>>
/** What a caller supplies to `createPerson` — everything else is a new-person default (D9). */
export interface NewPersonInput { name: string; circleId: string }

/** Repo-internal detail (D2): Appwrite has no nested-object attribute, so `cadence` is stored flat. */
interface PersonRow {
  name: string
  circleId: string
  city: string
  country: string
  hue: number
  cadenceEvery: number
  cadenceUnit: CadenceUnit
  lastContactAt: string
  addr: string
  lat: number | null
  lng: number | null
  bday: string
  tz: string | null
  viaId?: string
  met?: string
  archived: boolean
  snoozedUntil: string
  updatedAt: string
}

type Clock = () => string
const defaultClock: Clock = () => new Date().toISOString()

function toPersonDoc(raw: Models.Document & PersonRow): PersonDoc {
  return {
    $id: raw.$id,
    name: raw.name,
    circleId: raw.circleId,
    city: raw.city,
    country: raw.country,
    hue: raw.hue,
    cadence: { every: raw.cadenceEvery, unit: raw.cadenceUnit },
    lastContactAt: raw.lastContactAt,
    addr: raw.addr,
    lat: raw.lat,
    lng: raw.lng,
    bday: raw.bday,
    tz: raw.tz,
    viaId: raw.viaId,
    met: raw.met,
    archived: raw.archived,
    // M11 D-M11-5: setup-appwrite.ts provisions this attribute optional with no default, so a
    // person row that predates this milestone reads back `null` on a live instance. Defaulting to
    // '' degrades to "not snoozed", which is both the intended default and the honest failure mode
    // — NOT defensive noise, exactly like toSettingsDoc's `?? true` one file over. Do not "tidy"
    // this to a plain `raw.snoozedUntil`.
    snoozedUntil: raw.snoozedUntil ?? '',
    // M12 D-M12-3: raw.$createdAt is Appwrite's SYSTEM field (Models.Document declares it
    // `string`, not optional), so this type-checks with no coalesce. Only an untyped test
    // fixture omits it, in which case this is `undefined` at runtime — the intended "creation
    // year unknown" reading, not a defect. Do NOT add `?? ''` here.
    createdAt: raw.$createdAt,
    updatedAt: raw.updatedAt,
  }
}

function flattenCadence(cadence: Cadence): { cadenceEvery: number; cadenceUnit: CadenceUnit } {
  return { cadenceEvery: cadence.every, cadenceUnit: cadence.unit }
}

function flattenInput(input: PersonInput): Omit<PersonRow, 'updatedAt'> {
  const { cadence, ...rest } = input
  return { ...rest, ...flattenCadence(cadence) }
}

function flattenPatch(patch: PersonPatch): Partial<Omit<PersonRow, 'updatedAt'>> {
  const { cadence, ...rest } = patch
  return cadence ? { ...rest, ...flattenCadence(cadence) } : rest
}

// Appwrite caps a single listDocuments page at a default of 25 rows. The map (M8) reads every
// person through this function to partition them into pins vs. missing-address notes (D-M8-3) —
// an unpaged call that silently truncates past person #25 would leave some people neither drawn
// nor named. Paged to exhaustion via cursorAfter. A local copy, mirroring
// sectionsRepo/interactionsRepo — cross-repo abstraction is not this task's job.
const PAGE_SIZE = 100

async function listToExhaustion(databases: Databases, baseQueries: string[]): Promise<PersonDoc[]> {
  const rows: PersonDoc[] = []
  let cursor: string | undefined
  for (;;) {
    const queries = cursor
      ? [...baseQueries, Query.limit(PAGE_SIZE), Query.cursorAfter(cursor)]
      : [...baseQueries, Query.limit(PAGE_SIZE)]
    const res = await databases.listDocuments<Models.Document & PersonRow>(DB_ID, COLLECTIONS.people, queries)
    for (const raw of res.documents) rows.push(toPersonDoc(raw))
    if (res.documents.length < PAGE_SIZE) break
    cursor = res.documents[res.documents.length - 1].$id
  }
  return rows
}

export const peopleRepo = {
  async list(databases: Databases): Promise<PersonDoc[]> {
    return listToExhaustion(databases, [])
  },

  async get(databases: Databases, id: string): Promise<PersonDoc> {
    const raw = await databases.getDocument<Models.Document & PersonRow>(DB_ID, COLLECTIONS.people, id)
    return toPersonDoc(raw)
  },

  async create(
    databases: Databases, userId: string, input: PersonInput, now: Clock = defaultClock,
  ): Promise<PersonDoc> {
    const data = { ...flattenInput(input), updatedAt: now() }
    const raw = await databases.createDocument<Models.Document & PersonRow>(
      DB_ID, COLLECTIONS.people, ID.unique(), data, ownerPermissions(userId),
    )
    return toPersonDoc(raw)
  },

  async update(
    databases: Databases, id: string, patch: PersonPatch, now: Clock = defaultClock,
  ): Promise<PersonDoc> {
    const data = { ...flattenPatch(patch), updatedAt: now() }
    const raw = await databases.updateDocument<Models.Document & PersonRow>(DB_ID, COLLECTIONS.people, id, data)
    return toPersonDoc(raw)
  },

  /** Convenience over `create` (D9): fills every new-person default so the "New person" modal only has to supply name + circle. */
  async createPerson(
    databases: Databases, userId: string, input: NewPersonInput, now: Clock = defaultClock,
  ): Promise<PersonDoc> {
    const timestamp = now()
    const full: PersonInput = {
      name: input.name,
      circleId: input.circleId,
      city: '',
      country: '',
      hue: avatarHue(input.name),
      cadence: { every: 2, unit: 'weeks' },
      lastContactAt: timestamp,
      addr: '',
      lat: null,
      lng: null,
      bday: '',
      tz: null,
      archived: false,
      snoozedUntil: '',
    }
    return peopleRepo.create(databases, userId, full, () => timestamp)
  },

  /** M14 T5 (D-M14-16): hardDeletePerson's LAST cascade step — children are deleted and inbound
   *  `viaId` edges tombstoned before this is ever called. Mirrors sectionsRepo.remove/
   *  eventsRepo.remove exactly. */
  async remove(databases: Databases, id: string): Promise<void> {
    await databases.deleteDocument(DB_ID, COLLECTIONS.people, id)
  },
}
