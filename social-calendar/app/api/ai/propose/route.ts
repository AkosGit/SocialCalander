import { getSessionClient } from '@/src/data/session'
import { settingsRepo } from '@/src/data/repositories/settingsRepo'
import { captureNotesRepo } from '@/src/data/repositories/captureNotesRepo'
import { peopleRepo } from '@/src/data/repositories/peopleRepo'
import { sectionsRepo } from '@/src/data/repositories/sectionsRepo'
import { buildProposalRequest, validateProposal } from '@/src/domain/aiFiling'
import { createGeminiClient } from '@/src/data/gemini'

// M10 T4 (D-M10-3, D-M10-4, D-M10-14). The server side of M10's whole claim, "the proposal is
// inert until a click": the client posts one note id and nothing else — `{ noteId: string }` and
// NOTHING else (D-M10-14 §2) — and every input Gemini ever sees (the note's text, its matched
// person, that person's sections) is loaded HERE, server-side, from the session's own database.
// This route decides NOTHING about eligibility (src/domain/aiFiling.ts, T1, 100%-gated, owns that)
// and never shape-checks a model reply itself (validateProposal does). It is wiring, the gate
// ladder, and the one write.
//
// The gate ladder is ORDERED and the order is the contract (D-M10-14 §1):
//   401 (no session) -> 400 (malformed body) -> 403 (ai off) -> 404 (note not readable) -> 200
// An earlier failure wins even when a later one would also hold: an unauthenticated request with a
// malformed body is 401, not 400; and an `ai: false` request naming a note that doesn't exist is
// 403, not 404 — the AI gate must never become an existence oracle for rows the caller can't read.
//
// Steps 1-11 (below) all sit inside ONE try/catch that answers 500 `{ error }` — this route never
// throws (Rule #8 at the HTTP boundary). Step 4 (the note load) has its own narrow catch so ITS
// failure specifically becomes 404, not 500.

const messages = {
  auth: 'You need to be logged in to request an AI proposal.',
  badBody: 'That request is not valid.',
  aiOff: 'AI auto-filing is turned off.',
  notFound: 'Could not find this note. Please try again.',
  fail: 'Could not create this proposal. Please try again.',
} as const

function errorResponse(status: number, error: string): Response {
  return Response.json({ error }, { status })
}

function messageFor(e: unknown): string {
  return e instanceof Error && e.message ? e.message : messages.fail
}

/**
 * D-M10-14 §2: the body is exactly `{ noteId: string }` — a plain object, exactly one own key
 * (`noteId`), a non-empty (post-trim) string. An extra key is a 400, not something silently
 * ignored: a route that merely *doesn't read* `body.text` still lets a later edit read it; a route
 * that refuses the key outright cannot. Never throws — a non-JSON body resolves `null` the same as
 * every other malformed shape, so `request.json()` rejecting becomes a 400, not a crash.
 */
async function parseNoteId(request: Request): Promise<string | null> {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return null
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null
  const keys = Object.keys(body as Record<string, unknown>)
  if (keys.length !== 1 || keys[0] !== 'noteId') return null
  const noteId = (body as Record<string, unknown>).noteId
  if (typeof noteId !== 'string' || noteId.trim() === '') return null
  return noteId.trim()
}

export async function POST(request: Request): Promise<Response> {
  try {
    // 1. Auth — 401.
    const ctx = await getSessionClient()
    if (ctx === null) return errorResponse(401, messages.auth)
    const { databases } = ctx

    // 2. Body shape — 400. A non-JSON body, a JSON array/string/number, {}, a non-string noteId,
    // a blank noteId, or any extra own key are all rejected here, before anything is read from
    // Appwrite.
    const noteId = await parseNoteId(request)
    if (noteId === null) return errorResponse(400, messages.badBody)

    // 3. The server `ai` gate — 403. Re-read on every request (D-M10-4): a missing settings row is
    // `ai: false` (the getCaptureData precedent), not a 500.
    const settings = await settingsRepo.get(databases)
    if (settings === null || settings.ai === false) return errorResponse(403, messages.aiOff)

    // 4. The note — 404. Narrow catch: only this call's failure becomes 404 (D-M10-14 §5). Because
    // the session client can only read its own rows, "no such note" and "another user's note" are
    // the same 404 — no cross-user existence oracle.
    let note
    try {
      note = await captureNotesRepo.get(databases, noteId)
    } catch {
      return errorResponse(404, messages.notFound)
    }

    // 5. The propose trigger's three clauses, re-derived server-side (D-M10-8, D-M10-14 §4) plus
    // the terminal-state check: a note that is not `pending`, has no matched person, or already
    // carries a proposal gets no Gemini call at all — it is returned unchanged.
    if (note.state !== 'pending' || note.personId === '' || note.proposal !== null) {
      return Response.json({ note })
    }

    // 6. Server-side loading of exactly what Gemini may see (D-M10-3): this person, and only this
    // person's sections.
    const [person, sections] = await Promise.all([
      peopleRepo.get(databases, note.personId),
      sectionsRepo.listByPerson(databases, note.personId),
    ])

    // 7. buildProposalRequest decides eligibility (sensitivity, emptiness, fillable type, label
    // uniqueness) — this route asks it, never re-derives it. `null` means nothing is eligible: no
    // Gemini call.
    const proposalRequest = buildProposalRequest(note, person, sections, settings)
    if (proposalRequest === null) return Response.json({ note })

    // 8. The one Gemini call. `createGeminiClient()` is called fresh here (never held at module
    // scope) so tests can substitute it via `vi.mock('@/src/data/gemini', …)`. Never throws, per
    // its own contract (D-M10-6) — a non-200, a timeout, or a malformed reply all resolve `null`.
    const raw = await createGeminiClient().proposeFiling(proposalRequest)

    // 9. validateProposal is the ONLY place that decides whether the reply is real. A rejection
    // (null, wrong shape, unknown section, already-filled field, ambiguous label, …) writes
    // nothing.
    const proposal = validateProposal(raw, sections, settings)
    if (proposal === null) return Response.json({ note })

    // 10. The one write: ONLY `{ proposal }` — never `state` (that is T5's `applyAiProposal`
    // alone, D-M10-2). Stores validateProposal's return value, never the model's raw reply.
    const updated = await captureNotesRepo.update(databases, note.$id, { proposal })

    // 11. The one success shape: the note as the server now holds it.
    return Response.json({ note: updated })
  } catch (e) {
    return errorResponse(500, messageFor(e))
  }
}
