// M9 T7: the Capture inbox's composition point (§10, D-M9-3, D-M9-4, D-M9-5, D-M9-8). Client
// Component: it owns the notes array, the AI toggle's local mirror, the optimistic-insert temp-id
// counter, and every event handler, so per
// node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md
// ("Use Client Components when you need: State and event handlers") this needs 'use client' —
// same rationale as MapView.tsx:29, CaptureBar.tsx:1-6 and NoteCard.tsx:1-6.
//
// THE SEAM: the scope/dismissed rule and the ordering rule are `inboxScopeFilter`'s alone — no
// second .sort()/.filter()/.reverse() anywhere below. `getCaptureData`'s own comment
// (app/(app)/actions.ts:777-779) names this the cross-task seam that shipped a defect in M6, M7
// and M8; MapView.tsx's THE SEAM comment is this file's direct precedent. There are exactly TWO
// calls to it: the render list, and submitCapture's one-note probe asking whether a freshly saved
// note landed in the current view (I1). The second is not a second rule — it is the same owner
// answering a question about one note, which is the whole point of routing it through the filter
// instead of re-deriving the rule from `personId`.
//
// THE TRAP: `handleCaptureVoice` never calls `matchPerson`. The voice placeholder text contains
// the word "will", so running it through the same matcher `handleCaptureText` uses would silently
// auto-file every voice note to a person named Will. A voice note's `personId` is unconditionally
// ''; there is nothing user-authored to recognise a name in.
'use client'

import { useRef, useState } from 'react'
import { tokens } from '@/src/design/tokens'
import { NeuButton } from '@/src/ui/NeuButton'
import { NeuSurface } from '@/src/ui/NeuSurface'
import { EmptyState } from '@/src/ui/EmptyState'
import { CaptureBar } from './CaptureBar'
import { NoteCard } from './NoteCard'
import { matchPerson, inboxScopeFilter, pendingCount, inboxHeader } from '@/src/domain/capture'
import type { Scope } from '@/src/domain/scope'
import type { CaptureNoteDoc, CaptureNoteCreate, PersonDoc, SectionDoc } from '@/src/data/schema'

const PURPOSE_LINE = 'Jot a loose thought now, file it to a profile later — no need to pick a '
  + 'person first. Press C anywhere · L logs an interaction.'

// D-M9-5's exact placeholder (U+2014 em dash). Written unconditionally on every voice capture —
// see THE TRAP above.
const VOICE_PLACEHOLDER = 'Voice note — transcript will land here.'

// Decision 3's verbatim guard message for a triage/assign attempt against a temp-id note.
const STILL_SAVING = 'Still saving this note — try again in a moment.'

// D-M9-3's two verbatim scope-disappearance confirmations (both U+2014 em dash). Which one is
// shown is decided by the saved note's personId; WHETHER either is shown is decided by
// inboxScopeFilter — see submitCapture. The second says "see", not "file": that note is already
// filed to somebody, so the only thing the user lacks is visibility.
const SCOPE_CONFIRMATION = 'Saved to the inbox without a person — switch to Everyone to file it.'
function matchedScopeConfirmation(personName: string): string {
  return `Saved to ${personName} — switch to Everyone to see it.`
}

const EMPTY_TEXT = 'Nothing here yet. Capture a thought above — you can file it to someone later.'

export interface CaptureViewProps {
  notes: CaptureNoteDoc[] // RAW — every note, unscoped, straight from getCaptureData
  people: PersonDoc[] // RAW — every person
  ai: boolean // settings.ai as loaded
  scope: Scope

  // D-M10-2/D-M10-15 §5: narrowed to state: 'pending' so this can only ever pass createCaptureNote
  // (whose own parameter is narrowed identically, app/(app)/actions.ts) — 'filed' has exactly one
  // writer in the codebase (applyAiProposal, T5), and this narrowing is the other half of closing
  // M9 residual M9-T4-N3 (the create path could otherwise still REPRESENT 'filed').
  onCreateNote: (
    input: Omit<CaptureNoteCreate, 'capturedAt' | 'state'> & { state: 'pending' },
  ) => Promise<{ note: CaptureNoteDoc } | { error: string }>
  onSetNoteState: (id: string, state: 'processed' | 'dismissed') => Promise<{ ok: true } | { error: string }>
  onAssignNote: (id: string, personId: string) => Promise<{ ok: true } | { error: string }>
  onSetAi: (on: boolean) => Promise<{ ai: boolean } | { error: string }>

  // M10 T6 (D-M10-16 §4 amendment, 2026-07-31): typed to applyAiProposal's real signature, and
  // REQUIRED. An earlier draft made this optional with a silent fallback message, reasoning that T6
  // is barred from touching app/(app)/capture/page.tsx (T7's file, this prop's only production
  // caller) and a required prop with no caller would fail `tsc` on page.tsx's existing JSX. The
  // controller's ruling: that workaround IS the hazard D-M10-16 §4 exists to forbid, one level down
  // — an optional prop with a silent fallback means a later task that forgets to wire it gets no
  // compile error, the button renders, the click resolves an error string, and nothing anywhere
  // fails. So the rule generalises: a task that adds a required prop owns every call site of that
  // prop, wherever it lives. T6 wires page.tsx's one line (`onApplyNote={applyAiProposal}`) in the
  // same commit as this type change.
  onApplyNote: (id: string) => Promise<{ note: CaptureNoteDoc; section: SectionDoc } | { error: string }>

  // M10 T7 (D-M10-8, D-M10-17 §4): the propose transport, injected — this component imports no
  // action and no `fetch` itself (D-M9-5's src/capture/** ruling, extended here exactly as it was
  // for onApplyNote). `page.tsx` wires in `requestProposal` from the small client module
  // `src/data/aiProposeClient.ts`. Required, like every other callback — D-M10-16 §4's rule
  // generalises: a task that adds a required prop owns every call site of that prop, and T7 owns
  // page.tsx's one line for this one.
  onProposeFiling: (noteId: string) => Promise<{ note: CaptureNoteDoc } | { error: string }>

  // The wall clock, injectable for tests, default Date.now. Stamps the OPTIMISTIC capturedAt (the
  // server stamps the real one) and is threaded into CaptureBar's recorder — ONE clock for the view.
  now?: () => number
}

export function CaptureView({
  notes: propNotes, people, ai: propAi, scope,
  onCreateNote, onSetNoteState, onAssignNote, onSetAi, onApplyNote, onProposeFiling,
  now = Date.now,
}: CaptureViewProps) {
  // Seeded ONCE — the page loads once on mount and only renders this view after the data arrives,
  // so there is no second prop delivery to resync from (TasksBoard.tsx:41-43, MapView.tsx:76-79).
  // Do NOT add a useEffect that copies props into state here.
  const [notes, setNotes] = useState(propNotes)
  const [ai, setAi] = useState(propAi)
  const [aiPending, setAiPending] = useState(false)
  const [aiError, setAiError] = useState('')
  const [confirmation, setConfirmation] = useState('')

  // M4 (T7 review): the confirmation must not survive a scope change. Its own copy tells the user
  // to "switch to Everyone to file it" — leaving it on screen after they've done exactly that
  // would show stale advice for an action already taken. Written as React's "adjusting state when
  // a prop changes" render-time pattern (react.dev/learn/you-might-not-need-an-effect), not an
  // effect, mirroring TaskCard.tsx:79-89 / TaskList.tsx:72-79's identical KEEP comment.
  const scopeKey = scope.kind === 'everyone' ? 'everyone' : `${scope.kind}:${scope.id}`
  const [syncedScopeKey, setSyncedScopeKey] = useState(scopeKey)
  // I1 / residual M9-T7-N1 (whole-branch review): the same scope key, also kept in a ref, so
  // submitCapture can ask "is the user STILL in the scope they captured under?" on the far side of
  // its await — a question the M4 clear below cannot answer, because it only fires once the new
  // scope prop has arrived, and an in-flight write resolves independently of that. Written inside
  // the block that already performs React's render-time "adjusting state when a prop changes"
  // adjustment, so the two mechanisms move together: the ref means "the scope key this component has
  // rendered with". Both are needed, and D-M9-3 calls for ONE gate, not two.
  //
  // The disable below is deliberate and narrow, and the alternative was considered and rejected:
  // syncing this ref from a `useEffect` instead is lint-clean but reopens a slimmer version of the
  // exact defect being fixed, because React flushes passive effects in a later macrotask — a server
  // response landing in that gap would read a stale key and print the stale advice again. Writing it
  // here closes the window completely: the value is derived purely from the current props, Strict
  // Mode's double render computes the same string twice, and a render React discards would leave the
  // ref *ahead* of the committed scope, which can only ever SUPPRESS a confirmation, never show a
  // wrong one. Same targeted-and-justified form as CaptureBar.tsx:55's exhaustive-deps disable.
  const scopeKeyRef = useRef(scopeKey)
  if (syncedScopeKey !== scopeKey) {
    setSyncedScopeKey(scopeKey)
    // eslint-disable-next-line react-hooks/refs -- prop-derived latest-value ref; a useEffect sync reopens M9-T7-N1's race (see above).
    scopeKeyRef.current = scopeKey
    setConfirmation('')
  }

  // Deterministic, collision-free-within-a-mount temp id source for the optimistic capture insert
  // — never Date.now()/Math.random() (TasksBoard.tsx:50-57's precedent).
  const tempIdRef = useRef(0)
  function nextTempId(): string {
    const id = `tmp-${tempIdRef.current}`
    tempIdRef.current += 1
    return id
  }

  // Temp ids whose create is still in flight. A ref, not state — nothing here renders — exactly
  // TasksBoard.tsx:59-63's shape and rationale (Decision 3).
  const pendingIdsRef = useRef(new Set<string>())

  // M10 T7 (D-M10-17 §2): note ids with an in-flight propose call — belt-and-braces against a
  // second invocation for the same note (a fast re-assign, a re-render). The server re-derives the
  // same three clauses and is idempotent on its own (D-M10-14 §4), but the client must not RELY on
  // that to avoid billing a redundant Gemini call. A ref, not state — nothing here renders, exactly
  // pendingIdsRef's own shape above (and a SEPARATE set: pendingIdsRef guards triage/assign against
  // a temp-id note; this one guards the propose call against a note it has already been asked for).
  const proposingIdsRef = useRef(new Set<string>())

  // THE SEAM — everything below renders from this ONE call. No second ordering or filtering rule.
  const visible = inboxScopeFilter(notes, scope, people)

  // M10 T7 (D-M10-8, D-M10-17). THE ONE trigger — all three clauses, never a second copy of this
  // condition. Called from exactly two moments: after submitCapture reconciles a freshly committed
  // note, and after handleAssign succeeds (the D15 picker giving an unmatched/ambiguous note a
  // person — D-M10-8: "without it the milestone's own User Test cannot run").
  //
  // Fired, not awaited (D-M10-17 §1): CaptureBar awaits onCaptureText and clears its input,
  // disabling its button for the same window, only once that promise resolves
  // (CaptureBar.tsx:61-68). If either caller awaited this function, the user's typed text (or the
  // assign gesture) would sit blocked for up to GEMINI_TIMEOUT_MS (10s) on the app's own gesture.
  // So neither call site below awaits this call — it fires the propose request and returns void
  // immediately; its own promise chain updates `notes` independently, later, if and when it
  // resolves.
  function maybeProposeFor(note: CaptureNoteDoc): void {
    if (!ai || note.personId === '' || note.proposal !== null) return
    if (proposingIdsRef.current.has(note.$id)) return
    proposingIdsRef.current.add(note.$id)
    onProposeFiling(note.$id)
      .then((res) => {
        // D-M10-17 §3: a failed propose is silent — no error line, no rollback, no effect on the
        // capture's/assign's own success signal. The note stays exactly as committed; the strip
        // simply never appears, indistinguishable from the model declining (D-M10-6).
        if ('error' in res) return
        // Corrected 2026-07-31 (T7 review, I1; D-M10-17 §2): takes ONLY `proposal` off the
        // response — this is NOT the same reconcile submitCapture performs. submitCapture's
        // reconcile lands on a temp-id row the user cannot have touched (pendingIdsRef refuses
        // every gesture on a temp id); this one lands on a real, interactive row, up to
        // GEMINI_TIMEOUT_MS (10s) after the server read it, with the triage buttons live the whole
        // time. Replacing the whole row would silently UNDO a `Mark as processed`/`Dismiss`/assign
        // performed in that window while the write had already landed on the server — the exact
        // regression this review caught. The propose call's only authority is over the field it
        // wrote; every other field comes from whatever the local row now holds.
        setNotes((prev) => prev.map((n) => (n.$id === res.note.$id ? { ...n, proposal: res.note.proposal } : n)))
      })
      .catch(() => {
        // Belt-and-braces: onProposeFiling's own contract says it never throws, but a genuinely
        // rejected promise must still be swallowed rather than surfaced (D-M10-17 §3).
      })
      .finally(() => {
        proposingIdsRef.current.delete(note.$id)
      })
  }

  // Shared optimistic-insert/rollback/reconcile shape for both capture paths. `input.personId` is
  // ALREADY resolved by the caller (handleCaptureText via matchPerson, handleCaptureVoice via the
  // unconditional '' — see THE TRAP) — this helper never touches person resolution itself.
  async function submitCapture(
    input: Omit<CaptureNoteCreate, 'capturedAt' | 'state'> & { state: 'pending' },
  ): Promise<{ error: string } | void> {
    // Decision 8: cleared at the START of every capture attempt, regardless of outcome.
    setConfirmation('')
    const tempId = nextTempId()
    // Captured BEFORE the await, next to the temp id: the scope key the user actually pressed
    // Capture under (I1 / M9-T7-N1).
    const submitScopeKey = scopeKey
    const optimistic: CaptureNoteDoc = {
      ...input, $id: tempId, capturedAt: new Date(now()).toISOString(), updatedAt: '',
    }
    setNotes((prev) => [...prev, optimistic])
    pendingIdsRef.current.add(tempId)
    try {
      const res = await onCreateNote(input)
      if ('error' in res) {
        setNotes((prev) => prev.filter((n) => n.$id !== tempId))
        return { error: res.error }
      }
      setNotes((prev) => prev.map((n) => (n.$id === tempId ? res.note : n)))
      // M10 T7 (D-M10-8 moment 1): fired, not awaited — see maybeProposeFor's own comment for why.
      maybeProposeFor(res.note)
      // D-M9-3 as broadened by I1 (whole-branch review): ask THE SEAM whether the note the server
      // committed actually landed in the view that just created it — never re-derive "would this be
      // hidden?" from personId. The old condition (`input.personId === '' && scope.kind !==
      // 'everyone'`) enumerated only the unmatched/ambiguous routes, and that enumeration WAS the
      // bug: a capture matching a person OUTSIDE the current scope disappeared identically, with no
      // card, no confirmation and no error — the input cleared (this app's only "it worked" signal)
      // while the inbox and the header count were unchanged, so the honest reading of the screen was
      // "nothing happened" and the natural recovery was to retype it into a duplicate row. Because
      // inboxScopeFilter is the single owner of the scope rule, a future change to that rule updates
      // one function and this message follows it.
      //
      // `scope` is the value this closure captured when the user pressed Capture: judging whether
      // the note disappeared by the scope the user ACTED under is the honest semantics (M5, T7
      // review). The scope-key clause is the separate question of whether the ADVICE is still true
      // — "switch to Everyone" is false once the user is already in Everyone with the note visibly
      // listed (residual M9-T7-N1). One condition, two questions, no second mechanism.
      const landedInView = inboxScopeFilter([res.note], scope, people).length > 0
      if (!landedInView && scopeKeyRef.current === submitScopeKey) {
        // `?? ''` is a type-level fallback with no reachable caller in M9: a non-empty personId on
        // a fresh capture can only have come from matchPerson, whose candidates are drawn from this
        // very `people` array, and handleCaptureVoice always writes ''. Nothing else creates notes.
        const personName = people.find((p) => p.$id === res.note.personId)?.name ?? ''
        setConfirmation(
          res.note.personId === '' ? SCOPE_CONFIRMATION : matchedScopeConfirmation(personName),
        )
      }
      return undefined
    } catch {
      // Actions never throw by contract (Rule #8) — this is the transport-level belt-and-braces
      // for a genuinely rejected promise (TasksBoard.tsx:87-93, MapView.tsx:142-149), matching
      // createCaptureNote's own fail copy.
      setNotes((prev) => prev.filter((n) => n.$id !== tempId))
      return { error: 'Could not save this note. Please try again.' }
    } finally {
      pendingIdsRef.current.delete(tempId)
    }
  }

  // Decision 1: T7 owns matchPerson at capture time. 'matched' -> the resolved person; 'ambiguous'
  // -> '' (D15's never-guess — nothing here pre-selects a candidate); 'unmatched' -> ''.
  function handleCaptureText(text: string) {
    const match = matchPerson(text, people)
    const personId = match.kind === 'matched' ? match.personId : ''
    return submitCapture({ text, personId, state: 'pending', source: 'text', durationSec: 0, proposal: null })
  }

  // THE TRAP: personId is unconditionally '' — matchPerson is NEVER run against the placeholder.
  function handleCaptureVoice(durationSec: number) {
    return submitCapture({
      text: VOICE_PLACEHOLDER, personId: '', state: 'pending', source: 'voice', durationSec, proposal: null,
    })
  }

  // Decision 2/3, folded (M3, T7 review): handleSetState and handleAssign used to be
  // byte-identical copies of this protocol, one per gesture — guard against a temp-id note
  // (Decision 3) -> await the server -> pass an { error } straight through -> apply the { ok:
  // true } result as a local patch -> catch a rejected promise with the gesture's own fallback
  // message. NoteCard.tsx:94-98 folded this exact shape for the exact same reason ("that is how
  // runAssign's error branch shipped untested") — I2 (T7 review) was that lesson recurring one
  // layer up: the assign copy's guard was reachable but had no test driving it. Folding to one
  // helper, parameterised by the write call and the local-state patch, leaves exactly one place
  // that can forget the guard, the passthrough, or the catch — for BOTH gestures.
  // M10 T6 (D-M10-16 §5): widened GENERICALLY, not copied, for the apply gesture. `handleSetState`
  // and `handleAssign` keep their exact patches unchanged and simply ignore the second argument —
  // TypeScript accepts a narrower-arity function wherever a wider one is expected, so `(n) => ({
  // ...n, state })` still satisfies `(n: CaptureNoteDoc, result: T) => CaptureNoteDoc` without an
  // edit. `handleApplyProposal` is the one caller that reads `result`: its patch is `(_, res) =>
  // res.note` — the SERVER's own note, never a locally-merged guess (D-M10-7: nothing on this path
  // is optimistic). The guard, the passthrough and the catch are unchanged — this is still the same
  // one place that can forget any of the three, now for all three gestures instead of two.
  async function runNoteWrite<T>(
    id: string,
    write: () => Promise<T | { error: string }>,
    patch: (n: CaptureNoteDoc, result: T) => CaptureNoteDoc,
    fallbackMessage: string,
  ): Promise<{ error: string } | void> {
    if (pendingIdsRef.current.has(id)) return { error: STILL_SAVING }
    try {
      const res = await write()
      if (res !== null && typeof res === 'object' && 'error' in res) return { error: res.error }
      setNotes((prev) => prev.map((n) => (n.$id === id ? patch(n, res as T) : n)))
      return undefined
    } catch {
      return { error: fallbackMessage }
    }
  }

  // M9-T7-N4 (whole-branch review): this comment sat inside runNoteWrite after M3's fold, where it
  // described one of the two gestures routed through a deliberately gesture-agnostic helper. It
  // belongs here, on the gesture it documents. D-M9-4: dismiss writes state: 'dismissed' (a SOFT
  // delete) — inboxScopeFilter then stops listing it, but the row survives, so an accidental
  // dismiss is recoverable. 'filed' is never written anywhere in this file (D-M9-1) — the parameter
  // type is the two-member union precisely so it cannot be.
  function handleSetState(id: string, state: 'processed' | 'dismissed'): Promise<{ error: string } | void> {
    return runNoteWrite(
      id,
      () => onSetNoteState(id, state),
      (n) => ({ ...n, state }),
      'Could not update this note. Please try again.',
    )
  }

  // M10 T7 (D-M10-8 moment 2, D-M10-17 §1): after a successful assign, ask maybeProposeFor whether
  // this note now qualifies. Reconstructed from the PRE-assign note in `notes` plus the new
  // personId — the exact same shape as runNoteWrite's own patch (`(n) => ({ ...n, personId })`) —
  // rather than reading back post-write state, since handleAssign's own parameters and closure
  // already have everything maybeProposeFor's three clauses need. Not awaited: maybeProposeFor
  // itself is fire-and-forget, so awaiting `runNoteWrite` here (needed anyway, to know whether the
  // assign SUCCEEDED before deciding to propose) does not reintroduce D-M10-17 §1's hazard — the
  // propose call itself is still never on this function's own await chain.
  async function handleAssign(id: string, personId: string): Promise<{ error: string } | void> {
    const result = await runNoteWrite(
      id,
      () => onAssignNote(id, personId),
      (n) => ({ ...n, personId }),
      'Could not assign this note. Please try again.',
    )
    if (result === undefined) {
      const assigned = notes.find((n) => n.$id === id)
      if (assigned) maybeProposeFor({ ...assigned, personId })
    }
    return result
  }

  // M10 T6 (D-M10-8, D-M10-16 §4): "Fill out with AI". Routed through the SAME runNoteWrite as the
  // two triage gestures (D-M9-5's src/capture/** ruling — NoteCard.run's injected callbacks are safe
  // only because every caller wraps its own await; this is the next such caller, not a fourth
  // hand-written copy of the guard/passthrough/catch protocol). The patch ignores the note it was
  // given and returns the SERVER's row verbatim (D-M10-7: nothing here is optimistic) — never a
  // hand-merged `{ ...n, state: 'filed' }`, which would silently paper over a server response that
  // named a different reason the write didn't land where expected.
  //
  // `onApplyNote` is REQUIRED (see CaptureViewProps) — T6 wires page.tsx's one call site in the same
  // commit, so there is no absent-handler branch to fall back to here.
  //
  // N2 (T6 re-review): `runNoteWrite`'s temp-id guard (`pendingIdsRef.current.has(id)`, STILL_SAVING)
  // is UNREACHABLE through this gesture, and no test drives it here — disclosed rather than left
  // silent, since V-k already covers the guard for the other two gestures and a reader could
  // reasonably expect a third copy of that coverage. The only source of a temp id is submitCapture's
  // optimistic insert, and BOTH of its callers construct that note with `proposal: null`
  // (handleCaptureText line 277, handleCaptureVoice lines 282-284).
  //
  // N8 (whole-branch review): this comment used to end "...nothing else writes a note today, since
  // T7's propose trigger (the only thing that could set a real proposal) does not exist yet on this
  // branch" and named its own trip-wire — "if a later propose trigger ever fires on a note whose
  // create is still in flight, this reasoning needs re-checking before this guard can be trusted
  // here." T7 has since landed on this branch. RE-CHECKED: the conclusion still holds, but for a
  // different reason than the one above. `maybeProposeFor` is only ever called with `res.note`
  // (submitCapture, above — the server's own row, a real `$id`, never the temp one) or with
  // `{ ...assigned, personId }` (handleAssign, below — reconstructed only once `runNoteWrite` has
  // confirmed the write committed, so `assigned` is never a temp-id row either). And the propose
  // reconcile's own `setNotes` updater matches on `res.note.$id` — always a real id — so a temp-id
  // row can never acquire a non-null `proposal`. So for as long as a note's `$id` is a temp id,
  // `note.proposal` is still null, `aiProposal` (NoteCard.tsx) is still null, and the button that
  // calls `onApplyProposal` still cannot render — there is no click for this guard to refuse. The
  // BEHAVIOUR held throughout; only the justification needed updating once T7 made the premise
  // above false.
  function handleApplyProposal(id: string): Promise<{ error: string } | void> {
    return runNoteWrite(
      id,
      () => onApplyNote(id),
      (_n, res) => res.note,
      'Could not apply this proposal. Please try again.',
    )
  }

  // Decision 4: applies the SERVER's returned value, never the toggled argument.
  // M5 (T7 review): `ai` is read here at call time (render-time), across the await below — safe
  // only because the toggle button is `disabled` while `aiPending` is true, so no second click
  // can start a concurrent toggle and nothing else ever writes `ai` while one is in flight. The
  // value this closure captured cannot go stale mid-flight.
  async function handleToggleAi() {
    setAiPending(true)
    setAiError('')
    try {
      const res = await onSetAi(!ai)
      if ('error' in res) {
        setAiError(res.error)
      } else {
        setAi(res.ai)
      }
    } catch {
      setAiError('Could not change this setting. Please try again.')
    } finally {
      setAiPending(false)
    }
  }

  return (
    <div data-screen-label="Capture inbox" style={{ padding: '34px 40px 48px', maxWidth: 820, animation: 'rise .35s ease' }}>
      <h1 style={{ margin: '0 0 6px', fontFamily: tokens.font.head, fontSize: 26, fontWeight: 600, color: tokens.text.h1 }}>
        Capture
      </h1>
      <p style={{ margin: '0 0 26px', fontSize: 13.5, color: tokens.text.label }}>
        {PURPOSE_LINE}
      </p>

      <NeuSurface style={{ padding: '24px 28px', borderRadius: 22, marginBottom: 20 }}>
        <h3 style={{ margin: '0 0 15px', fontFamily: tokens.font.head, fontSize: 14.5, fontWeight: 600, color: tokens.text.title }}>
          Quick capture
        </h3>

        <CaptureBar onCaptureText={handleCaptureText} onCaptureVoice={handleCaptureVoice} now={now} />

        {confirmation !== '' && (
          <p style={{ margin: '16px 0 0', fontSize: 12.5, color: tokens.text.muted }}>{confirmation}</p>
        )}

        <div
          style={{
            display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap',
            padding: '14px 20px', borderRadius: tokens.radius.input, margin: '18px 0',
            background: tokens.surface.inset, boxShadow: tokens.shadow('inset', 'chip'),
          }}
        >
          <span style={{ fontSize: 12.5, color: tokens.text.muted, lineHeight: 1.5 }}>
            {'AI auto-filing is '}
            <b style={{ color: ai ? tokens.accent.teal : tokens.accent.amber }}>{ai ? 'on' : 'off'}</b>
            {ai
              ? ' — proposals are never applied without your approval. Sensitive sections are excluded.'
              : ' — notes stay in the inbox for manual filing.'}
          </span>
          <NeuButton type="button" disabled={aiPending} onClick={handleToggleAi} style={{ marginLeft: 'auto', flex: 'none' }}>
            {ai ? 'Turn off AI autofilling' : 'Turn on AI autofilling'}
          </NeuButton>
        </div>

        {aiError !== '' && (
          <span role="alert" style={{ display: 'block', margin: '0 0 18px', fontSize: 12, color: tokens.accent.coral, fontFamily: tokens.font.body }}>
            {aiError}
          </span>
        )}

        <h4
          style={{
            margin: '0 0 13px', fontFamily: tokens.font.head, fontSize: 11.5, fontWeight: 600,
            letterSpacing: '.1em', textTransform: 'uppercase', color: tokens.text.label,
          }}
        >
          {inboxHeader(pendingCount(visible))}
        </h4>

        {visible.length === 0 ? (
          <EmptyState>{EMPTY_TEXT}</EmptyState>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {visible.map((n) => (
              <NoteCard
                key={n.$id}
                note={n}
                people={people}
                ai={ai}
                onSetState={(state) => handleSetState(n.$id, state)}
                onAssign={(personId) => handleAssign(n.$id, personId)}
                onApplyProposal={() => handleApplyProposal(n.$id)}
              />
            ))}
          </div>
        )}
      </NeuSurface>
    </div>
  )
}
