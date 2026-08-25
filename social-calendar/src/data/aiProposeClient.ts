import type { CaptureNoteDoc } from '@/src/data/schema'

// M10 T7 (D-M10-17 §4). The propose transport — a small CLIENT-side module, imported only by
// `app/(app)/capture/page.tsx` (which injects it into `CaptureView` as `onProposeFiling`) and by
// this file's own test. `CaptureView` takes an injected async callback for every other write and
// imports no action and no `fetch` itself (D-M9-5's src/capture/** ruling extended here); this
// module is that convention applied to the propose call, so `CaptureView`'s own tests need no
// `fetch` stub, and this transport gets its own tests without rendering anything.
//
// Imports NOTHING from `src/data/gemini.ts` — that module is server-only, and a 'use client'
// importer of it (directly or transitively) fails the D-M10-6 leak guard in
// `src/data/gemini.test.ts`. This file's only import is a TYPE (`CaptureNoteDoc`), which is erased
// at compile time and carries no runtime dependency at all.

const GENERIC_ERROR = 'Could not create a proposal for this note. Please try again.'

/**
 * POSTs `{ noteId }` — exactly that one key (D-M10-14 §2, enforced structurally on the route's own
 * side) — to `/api/ai/propose` and reports what happened. Never throws:
 *
 * - 200 carrying an object `note` -> `{ note }` from the parsed body (D-M10-14 §3: the route's one
 *   success shape).
 * - any non-2xx -> `{ error }` from the body's own `error` string when present, else a generic
 *   message.
 * - a rejected `fetch` (network down, an abort) or an unparseable body (`res.json()` rejects) ->
 *   the generic `{ error }` — never a thrown exception, on either branch.
 * - Added 2026-07-31 (T7 review, I2; D-M10-17 §4): "never throws" was not total — a 200 with a
 *   `null` body threw (`(body as { note }).note` on `null`), and a 200 with no `note` key resolved
 *   `{ note: undefined }`, which reaches a `setNotes` updater in `CaptureView` and blanks the
 *   Capture screen from inside React, past the `.catch` meant to swallow transport failures. T4's
 *   route cannot produce either today, but the check belongs at the wire, the same way
 *   `validateProposal` checks the other side of it: a 200 is trusted only when its body is an
 *   object carrying an object `note`; anything else — including a 200 — resolves `{ error }`.
 */
export async function requestProposal(
  noteId: string,
): Promise<{ note: CaptureNoteDoc } | { error: string }> {
  let res: Response
  try {
    res = await fetch('/api/ai/propose', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ noteId }),
    })
  } catch {
    return { error: GENERIC_ERROR }
  }

  let body: unknown
  try {
    body = await res.json()
  } catch {
    return { error: GENERIC_ERROR }
  }

  if (res.ok) {
    // I2 (T7 review): the wire boundary — a 200 is untrusted until its body is checked, exactly
    // like the non-2xx branch below already checks for a string `error`. `typeof body === 'object'`
    // is true for `null` too, so `body !== null` is its own clause, not a redundant belt-and-braces.
    const hasObjectNote = body !== null && typeof body === 'object' && 'note' in body
      && typeof (body as Record<string, unknown>).note === 'object'
      && (body as Record<string, unknown>).note !== null
    if (hasObjectNote) {
      return { note: (body as { note: CaptureNoteDoc }).note }
    }
    return { error: GENERIC_ERROR }
  }

  const hasStringError = body !== null && typeof body === 'object'
    && 'error' in body && typeof (body as Record<string, unknown>).error === 'string'
  return { error: hasStringError ? (body as { error: string }).error : GENERIC_ERROR }
}
