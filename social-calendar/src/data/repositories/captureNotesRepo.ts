import { ID, Query, type Databases, type Models } from 'node-appwrite'
import { DB_ID, COLLECTIONS } from '../schema'
import type { AiProposal, CaptureNoteDoc, CaptureNoteCreate } from '../schema'
import { ownerPermissions } from '../seed'

/** A partial update. Deliberately restricted to `personId`, `state` and `proposal` (M10 D-M10-1
 * widened this from the M9 two-member version): `text`, `source`, `durationSec` and `capturedAt`
 * stay immutable after capture — a captured thought is a record of what was noted at a moment, and
 * letting its text be rewritten would stop it being that record. Making the rest unrepresentable in
 * the patch type is stronger than documenting it, the same move `GiftPatch` made by excluding
 * `personId` (D-M7-1). Here `personId` IS patchable — that is how the D15 person picker assigns an
 * (initially unmatched or ambiguous) note; `proposal` is patchable — that is how T1/T5 store and
 * apply an AI proposal. */
export type CaptureNotePatch = Partial<Pick<CaptureNoteDoc, 'personId' | 'state' | 'proposal'>>

/** Repo-internal detail (M10 D-M10-1): Appwrite has no object attribute, so `proposal` is stored as
 * a JSON string on the row — the exact `inputs ⟷ payload` boundary `sectionsRepo` already uses,
 * applied to a single scalar field. `''` means `null` (no proposal). */
interface CaptureNoteRow {
  text: string
  personId: string
  state: CaptureNoteDoc['state']
  source: CaptureNoteDoc['source']
  durationSec: number
  capturedAt: string
  proposal: string // JSON.stringify(AiProposal), or '' for null
  updatedAt: string
}

type Clock = () => string
const defaultClock: Clock = () => new Date().toISOString()

// The six keys D-M10-1's `AiProposal` carries, every one a `string` (`key` is `''` for a
// non-'fields' proposal, never absent). Mirrors `src/domain/aiFiling.ts`'s private
// `isRawProposalShape` — the same defensive shape check, applied on the read side of the JSON
// boundary rather than the model-reply side.
const PROPOSAL_SHAPE_KEYS = ['sectionId', 'sectionTitle', 'label', 'key', 'value', 'summary'] as const

function isAiProposalShape(value: unknown): value is AiProposal {
  if (typeof value !== 'object' || value === null) return false
  const obj = value as Record<string, unknown>
  return PROPOSAL_SHAPE_KEYS.every((key) => typeof obj[key] === 'string')
}

/** `''` → `null`. Malformed JSON must not crash the inbox (one unreadable proposal loses a strip,
 * not the whole `listAll`) — anything that fails to parse also resolves to `null`, same fail-open
 * shape as a stored proposal naming a since-changed input (D-M10-5's `unsupported-type` refusal).
 *
 * N1 (whole-branch review): this boundary used to close only the JSON-THROW half. A stored
 * `proposal` that is valid JSON but not an `AiProposal` — `5`, `"hello"`, `[]`, `true`, `{}` — used
 * to parse to a non-null value and be returned UNCHECKED, producing a dangling `"{Person} →
 * undefined"` in the strip with a live "Fill out with AI" button (the exact thing D-M10-16 §3
 * forbids) and making the note permanently un-proposable (the route's `proposal !== null` clause
 * never re-fires). `isAiProposalShape` closes the other half: a parsed value that is not a plain
 * object carrying all six string keys resolves to `null`, same as a parse failure. */
function parseProposal(raw: string): AiProposal | null {
  if (raw === '') return null
  try {
    const parsed: unknown = JSON.parse(raw)
    return isAiProposalShape(parsed) ? parsed : null
  } catch {
    return null
  }
}

function serializeProposal(proposal: AiProposal | null): string {
  return proposal === null ? '' : JSON.stringify(proposal)
}

// Controlled boundary (only this repo writes the row) — no defensive validation, like giftsRepo,
// except for `proposal`'s parse, which is defensive on purpose (see parseProposal above).
function toCaptureNoteDoc(raw: Models.Document & CaptureNoteRow): CaptureNoteDoc {
  return {
    $id: raw.$id,
    text: raw.text,
    personId: raw.personId,
    state: raw.state,
    source: raw.source,
    durationSec: raw.durationSec,
    capturedAt: raw.capturedAt,
    proposal: parseProposal(raw.proposal),
    updatedAt: raw.updatedAt,
  }
}

/** Mirrors `sectionsRepo`'s `flattenPatch`, but keyed on property PRESENCE rather than truthiness:
 * `proposal: null` is a legitimate patch value (clearing a proposal), and `null` is falsy, so a
 * truthiness check would silently drop it instead of sending `''`.
 *
 * `undefined` is handled separately from `null` on purpose (do not collapse them with `?? null`):
 * `tsconfig.json` does not set `exactOptionalPropertyTypes`, so `{ proposal: undefined }`
 * type-checks as a `CaptureNotePatch` and would pass the `in` check above. Coalescing that to
 * `null` would serialize it to `''` and silently erase a stored proposal — destructive, and it
 * would also make the note eligible for a second AI call, since M10's propose trigger is
 * `proposal === null`. `undefined` must stay a no-op (proposal key omitted from the row patch);
 * only an explicit `proposal: null` performs a real clear. */
function flattenPatch(patch: CaptureNotePatch): Partial<Omit<CaptureNoteRow, 'updatedAt'>> {
  if (!('proposal' in patch)) return patch as Partial<Omit<CaptureNoteRow, 'updatedAt'>>
  const { proposal, ...rest } = patch
  if (proposal === undefined) return rest as Partial<Omit<CaptureNoteRow, 'updatedAt'>>
  return { ...rest, proposal: serializeProposal(proposal) }
}

// Appwrite caps a single listDocuments page at a default of 25 rows. The inbox must see every
// captured note, so we page to exhaustion via cursorAfter rather than silently truncating.
// PAGE_SIZE stays within Appwrite's per-request max; the loop terminates on the first short page.
const PAGE_SIZE = 100

async function listToExhaustion(databases: Databases): Promise<CaptureNoteDoc[]> {
  const rows: CaptureNoteDoc[] = []
  let cursor: string | undefined
  for (;;) {
    const queries = cursor
      ? [Query.limit(PAGE_SIZE), Query.cursorAfter(cursor)]
      : [Query.limit(PAGE_SIZE)]
    const res = await databases.listDocuments<Models.Document & CaptureNoteRow>(
      DB_ID, COLLECTIONS.captureNotes, queries,
    )
    for (const raw of res.documents) rows.push(toCaptureNoteDoc(raw))
    if (res.documents.length < PAGE_SIZE) break
    cursor = res.documents[res.documents.length - 1].$id
  }
  return rows
}

export const captureNotesRepo = {
  /** Every capture note, unfiltered — the inbox is a single unfiltered read (D-M9-1); scope is
   *  applied in memory by T1's `inboxScopeFilter`. That's why T0 provisioned no index on this
   *  collection: unlike `giftsRepo.listByPerson`, there's no per-person equality query to serve, so
   *  don't add a `Query.equal('personId', …)` variant or an index for it.
   *
   *  Ordering is deliberately NOT applied here. `inboxScopeFilter` (T1) already sorts newest-first
   *  with an `$id` tie-break; a second, independent ordering rule in this repo could drift from
   *  that one — exactly the kind of cross-task seam that has shipped a defect in M6, M7 and M8. */
  async listAll(databases: Databases): Promise<CaptureNoteDoc[]> {
    return listToExhaustion(databases)
  },

  /** M10 T4 (D-M10-14 §5): the by-id read the propose route (and T5's applyAiProposal, D-M10-7
   *  step 1) both need. Mirrors sectionsRepo.get / peopleRepo.get exactly — it THROWS when the row
   *  is absent (Appwrite's own `getDocument` rejection propagates untouched); this is the house
   *  shape, not a `| null` return, and it is what lets a caller answer 404 by catching this one
   *  call rather than branching on a sentinel. */
  async get(databases: Databases, id: string): Promise<CaptureNoteDoc> {
    const raw = await databases.getDocument<Models.Document & CaptureNoteRow>(DB_ID, COLLECTIONS.captureNotes, id)
    return toCaptureNoteDoc(raw)
  },

  async create(
    databases: Databases, userId: string, input: CaptureNoteCreate, now: Clock = defaultClock,
  ): Promise<CaptureNoteDoc> {
    const { proposal, ...rest } = input
    const data: CaptureNoteRow = { ...rest, proposal: serializeProposal(proposal), updatedAt: now() }
    const raw = await databases.createDocument<Models.Document & CaptureNoteRow>(
      DB_ID, COLLECTIONS.captureNotes, ID.unique(), data, ownerPermissions(userId),
    )
    return toCaptureNoteDoc(raw)
  },

  async update(
    databases: Databases, id: string, patch: CaptureNotePatch, now: Clock = defaultClock,
  ): Promise<CaptureNoteDoc> {
    const data = { ...flattenPatch(patch), updatedAt: now() }
    const raw = await databases.updateDocument<Models.Document & CaptureNoteRow>(
      DB_ID, COLLECTIONS.captureNotes, id, data,
    )
    return toCaptureNoteDoc(raw)
  },

  /** Hard delete. M9 never calls this — D-M9-4 makes Dismiss a SOFT delete (`update(..., { state:
   *  'dismissed' })`): the row survives so an accidental dismiss is recoverable, and nothing lists a
   *  dismissed note. This exists for M14's hard-delete cascade (D10: "matched capture notes" are
   *  among the rows a person-delete cascades into). Do not wire Dismiss to this — that would make
   *  the action irreversible, which is the exact failure mode D-M9-4 was written to avoid. */
  async remove(databases: Databases, id: string): Promise<void> {
    await databases.deleteDocument(DB_ID, COLLECTIONS.captureNotes, id)
  },
}
