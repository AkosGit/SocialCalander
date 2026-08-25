import type { CaptureNoteDoc, PersonDoc } from '../data/schema'
import { firstName, scopeIds, type Scope } from './scope'

// M9 T1: the capture inbox's pure core (§10 Capture view, D-M9-2/3/4). Every export here is a
// pure, synchronous function — the repo (T2) and actions (T4) layers, and the UI (T5-T8), are all
// built and tested against this module without a mock Appwrite. src/domain/** is coverage-gated
// at 100%.

export type MatchResult =
  | { kind: 'matched'; personId: string }
  | { kind: 'ambiguous'; personIds: string[] } // D15 — every candidate, none pre-selected
  | { kind: 'unmatched' }

// Escapes regex metacharacters in a first name before it becomes part of a \b...\b pattern, so a
// name that happens to contain one (unlikely but not impossible) can't corrupt the match.
function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// D-M9-2 / D15: compares each non-archived person's firstName(name) against `text`'s words,
// case-insensitively and on word boundaries (\b handles both "Samantha" and "flotsam" not
// matching "Sam" natively, and lets punctuation adjacent to a name — comma, apostrophe-s,
// parens, period — not defeat the match, since those characters are all non-word characters).
// Exactly one distinct person matching -> 'matched'. Two or more -> 'ambiguous' carrying every
// candidate id, in `people` order, with NO winner picked — that is D15's entire point: filing a
// thought onto the wrong person is worse than filing it onto nobody. Nobody matching ->
// 'unmatched'. Deliberately no last-name, nickname, or fuzzy matching — §10.1 says first name
// only, and each extra matcher is one more way to guess wrong at exactly the moment D15 forbids it.
export function matchPerson(text: string, people: PersonDoc[]): MatchResult {
  // A Set, not an array: the same person can appear twice in `people` (e.g. a caller merges
  // person lists from overlapping circle queries), sharing one $id. That must still be one
  // candidate, not two — a JS Set dedupes by value and preserves insertion order, so iterating
  // `people` in order and adding each matched $id gives "every distinct candidate, in people
  // order" for free, with duplicates collapsed.
  const matchedIds = new Set<string>()
  for (const p of people) {
    if (p.archived) continue
    const first = firstName(p.name)
    // The guard is "no matchable CONTENT", not "no first name" (I2, whole-branch review;
    // D-M9-2's 2026-07-30 amendment). A blank/whitespace-only name degenerates the pattern below
    // to /\b\b/i, satisfied at almost any position in almost any text — but the narrower
    // `first === ''` form let a whole class through, and it is reachable from the product's own
    // UI: NewPersonModal gates Create on `name.trim() !== ''` and createPersonAction adds no
    // validation, so a person named '-' (a plausible placeholder for someone whose name you don't
    // have yet) survives firstName(), survives escapeRegExp (a hyphen is correctly not a
    // metacharacter), and builds /\b-\b/i — which matches ANY hyphenated word in ordinary
    // English. 'half-marathon' then returned a false 'matched' that CaptureView WROTE as a
    // resolved personId: D15's "never guess" violated with a committed server write. '...'
    // matches "wait...what", "'" matches "don't", and a lone U+200B matches any text at all
    // (JS's \s does not trim it). A name with no letter and no digit has nothing to recognise.
    // Note what this must NOT touch: 'Jo+Ann Rivera' has letters and keeps matching — escapeRegExp
    // is what makes its '+' safe. D15's never-guess rule lives or dies at exactly this line.
    if (!/[\p{L}\p{N}]/u.test(first)) continue
    const pattern = new RegExp(`\\b${escapeRegExp(first)}\\b`, 'i')
    if (pattern.test(text)) matchedIds.add(p.$id)
  }
  const ids = [...matchedIds]
  if (ids.length === 0) return { kind: 'unmatched' }
  if (ids.length === 1) return { kind: 'matched', personId: ids[0] }
  return { kind: 'ambiguous', personIds: ids }
}

// The ordering rule lives outside .sort()'s callback (M7-T1's lesson: a 0-or-1-element array may
// never invoke the comparator at all, so a rule expressed only inside the callback goes untested
// for small inputs). Newest capturedAt first; ties broken by $id descending so the order is total
// and stable regardless of the input array's own order.
function compareNotes(a: CaptureNoteDoc, b: CaptureNoteDoc): number {
  if (a.capturedAt !== b.capturedAt) return a.capturedAt > b.capturedAt ? -1 : 1
  return a.$id > b.$id ? -1 : 1
}

// D-M9-3: the notes the inbox should list, newest first. `dismissed` notes are never returned,
// under any scope (D-M9-4: dismiss is a soft delete — the row survives so an accidental dismiss
// is recoverable, but nothing lists it). Under 'everyone' every other note is included, matched
// or not. Under 'circle'/'person' only notes whose personId is in scope are included — an
// unmatched note (personId === '') belongs to nobody, so no person scope can claim it.
export function inboxScopeFilter(
  notes: CaptureNoteDoc[], scope: Scope, people: PersonDoc[],
): CaptureNoteDoc[] {
  const notDismissed = notes.filter((n) => n.state !== 'dismissed')
  if (scope.kind === 'everyone') return [...notDismissed].sort(compareNotes)
  const ids = new Set(scopeIds(scope, people))
  const scoped = notDismissed.filter((n) => n.personId !== '' && ids.has(n.personId))
  return [...scoped].sort(compareNotes)
}

// D-M9-4: the header count is pending notes only — not processed, not filed, not dismissed. A
// processed note is by definition already filed away and no longer "to file".
export function pendingCount(notes: CaptureNoteDoc[]): number {
  return notes.filter((n) => n.state === 'pending').length
}

// §10.4's exact copy. The separator is U+00B7 MIDDLE DOT, not a hyphen or asterisk.
export function inboxHeader(pending: number): string {
  return `Inbox · ${pending} to file`
}

// Formats a non-negative whole-second count as m:ss for the recorder label (§10.2) and voice-note
// cards (T6). Minutes are uncapped and NOT zero-padded; seconds are always two digits. The caller
// guarantees a non-negative integer (the recorder floors a wall-clock delta), so there is no
// negative/fractional branch to test.
export function formatDuration(totalSec: number): string {
  const m = Math.floor(totalSec / 60)
  const s = totalSec % 60
  return `${m}:${String(s).padStart(2, '0')}`
}
