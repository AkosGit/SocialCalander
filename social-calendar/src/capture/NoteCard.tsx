// Client Component: owns the in-flight and error state for its three affordances (triage buttons +
// the assign picker), so per
// node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md
// ("Use Client Components when you need: State and event handlers") this needs 'use client' —
// same rationale as CaptureBar.tsx:1-6 and TaskCard.tsx:1-5.
'use client'

import { useState } from 'react'
import { tokens } from '@/src/design/tokens'
import { NeuButton } from '@/src/ui/NeuButton'
import { NeuSurface } from '@/src/ui/NeuSurface'
import { Avatar } from '@/src/ui/Avatar'
import { formatDuration, matchPerson } from '@/src/domain/capture'
import type { CaptureNoteDoc, CaptureNoteState, PersonDoc } from '@/src/data/schema'

// M9 T6 (§10.4, D-M9-1, D-M9-7, §21 D15): the single inbox note card. Purely presentational, like
// CaptureBar (T5) and TaskCard: it imports no server action, fetches nothing, and never mutates the
// `note` prop it was given — it reports a gesture, waits for the outcome, and lets its caller (T7's
// CaptureView) re-render it with the note the server actually committed (Decision 3, the M7-I1
// lesson: a card must never claim more than the server committed).

export interface NoteCardProps {
  note: CaptureNoteDoc
  people: PersonDoc[] // for the name lookup AND matchPerson's candidate list
  ai: boolean // M10 (D-M10-16 §1): settings.ai as loaded. The card takes this rather than having its
              // caller pre-blank `note.proposal` — a caller passing `proposal={ai ? note.proposal :
              // null}` would be a SECOND decision site, and the card could no longer say why it
              // rendered nothing.

  // Triage. Resolves void on success; { error } shows the error line and re-enables the row.
  // The card never applies the new state locally — T7 re-renders it with the updated note.
  onSetState: (state: 'processed' | 'dismissed') => Promise<{ error: string } | void>

  // D15's picker write. Same outcome contract. Never called with ''.
  onAssign: (personId: string) => Promise<{ error: string } | void>

  // M10 (D-M10-8, D-M10-16): "Fill out with AI". Same outcome contract as onSetState/onAssign — the
  // card never applies the result locally; its caller (CaptureView) re-renders it with the note the
  // server actually committed.
  onApplyProposal: () => Promise<{ error: string } | void>
}

type StateDisplay = { line: string; dim: boolean; actions: boolean }

// The one decision site for CaptureNoteState (Decision 7): the line, the dim, and whether the
// action row renders all come from here, so note.state is tested in exactly one place, not three.
// `actions` is the whole re-triageability flag, not just "does the button row render": F3 (T6
// review) made the D15 picker reuse it too, precisely so a terminal note cannot be re-triaged
// through ANY affordance from a second decision site (residual M9-T6-N3 — this comment is where
// that ruling is discoverable from, so it must not go stale again).
function stateDisplay(state: CaptureNoteState, personName: string, sectionTitle: string): StateDisplay {
  switch (state) {
    case 'pending':
      return { line: '', dim: false, actions: true }
    case 'processed':
      return { line: '✓ Marked as processed', dim: true, actions: false }
    case 'filed': {
      // D-M10-2 / D-M10-16 §2: four cases, not two — `sectionTitle` (`note.proposal?.sectionTitle ??
      // ''`) is a THIRD independent input alongside `personName`. The invariant (D-M10-2) is
      // `state === 'filed'` ⟺ the note has an applied proposal, so both are normally known — but a
      // 'filed' row with a `null` proposal is representable (not reachable through M10's own writer)
      // and must fall back to M9's `✓ Filed to {Person}` rather than printing a `·` with nothing
      // after it. No case ever prints a `·` unless a real section follows it.
      let line: string
      if (personName !== '' && sectionTitle !== '') line = `✓ Filed to ${personName} · ${sectionTitle}`
      else if (personName === '' && sectionTitle !== '') line = `✓ Filed · ${sectionTitle}`
      else if (personName !== '' && sectionTitle === '') line = `✓ Filed to ${personName}`
      else line = '✓ Filed'
      return { line, dim: true, actions: false }
    }
    case 'dismissed':
      // Unreachable by construction: inboxScopeFilter (D-M9-4) drops dismissed notes under EVERY
      // scope, so no surface ever hands this card one. The branch exists so the union stays total —
      // and renders no action row, so a leaked dismissed note can never be re-triaged.
      return { line: '', dim: true, actions: false }
    default: {
      const _exhaustive: never = state
      return _exhaustive
    }
  }
}

const pickerStyle = {
  border: 'none',
  fontFamily: tokens.font.body,
  color: tokens.text.muted,
  background: tokens.surface.inset,
  boxShadow: tokens.shadow('inset', 'chip'),
  borderRadius: tokens.radius.input,
  padding: '8px 10px',
  fontSize: 12,
  alignSelf: 'flex-start',
} as const

export function NoteCard({ note, people, ai, onSetState, onAssign, onApplyProposal }: NoteCardProps) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  // Case A/B split (the matrix): `person` resolves only from an already-assigned personId. A
  // personId that resolves to nobody (case B) must render NOTHING here — not even a picker, which
  // is exactly the Hole 2 failure this card must not reproduce (TaskCard.tsx:210 offers a picker on
  // `!person`; that would re-open a filing decision already made for an assigned-but-unresolvable
  // note). Case B is reachable today for a real reason, not just bad data: `people` reaches this
  // card from `peopleRepo.list`, which still caps at 25 documents (deferred follow-up
  // `task_d1934ffd`), so an assignee who is person #26+ resolves to nobody here even though they
  // exist on the account. That is a pre-existing repo-wide cap this card does not fix or paginate
  // around — it only has to render Case B correctly when the cap produces it.
  const person = note.personId !== '' ? (people.find((p) => p.$id === note.personId) ?? null) : null
  const proposal = note.proposal
  const display = stateDisplay(note.state, person?.name ?? '', proposal?.sectionTitle ?? '')

  // D-M10-16 §1: the strip and its button are ONE affordance, computed ONCE into a single NULLABLE
  // value — not a boolean plus a second `proposal !== null` re-check at the strip's own JSX guard.
  // (T6 re-review, M1/N1: the boolean form made the strip and the button gated by two DIFFERENT
  // expressions that only happened to agree — the strip carried its own `proposal !== null` clause
  // purely so TypeScript could narrow `proposal` inside its JSX, since a `const showAiProposal:
  // boolean` cannot narrow the separate `proposal` binding. That extra clause was harmless today —
  // `showAiProposal` implies `proposal !== null` by construction — but it meant a future edit to
  // ONE of the two three-clause expressions could silently desync the strip from the button, which
  // is exactly M9-T6's own lesson: a processed note stayed dimmed and triage-less while still
  // offering a live assign picker. `aiProposal` is `null` unless AI is on AND the note is
  // re-triageable — `display.actions` reuses stateDisplay's existing re-triageability flag (M9's F3
  // ruling: this card has exactly one decision site for the state union) rather than re-reading
  // `note.state`; the `ai` clause is D-M10-15 §1's other half, since with AI off `applyAiProposal`
  // refuses server-side and the UI must not offer the click — and otherwise it IS `proposal`, so
  // `aiProposal !== null` both gates and narrows in one check, for both controls.
  //
  // N5 (whole-branch review): this comment used to end "...for both controls, with no second
  // expression anywhere" — false. The action row's own `{display.actions && (` at :284 IS a second
  // expression that also depends on `display.actions`, so a one-token edit to this shared binding
  // can still yield the strip without its button (the exact M9-T6 hazard this whole scheme exists
  // to avoid). The gate is inseparable BY TEST today (both expressions read the same
  // `display.actions`, so nothing in the suite drives them apart), not structurally — do not claim
  // more than the code does.
  const aiProposal = ai && display.actions ? proposal : null

  // F1 (T6 review): runSetState and runAssign used to be byte-identical copies of this protocol,
  // one per gesture — which is exactly how `runAssign`'s error branch shipped untested (nothing in
  // the suite drove onAssign to { error }). Folding to one helper means there is exactly one place
  // that can forget the error branch or the success-path setError('') reset, and every gesture
  // (triage buttons + the picker) runs through it.
  async function run(call: () => Promise<{ error: string } | void>) {
    setPending(true)
    const result = await call()
    setPending(false)
    if (result && 'error' in result) {
      setError(result.error)
      return
    }
    setError('')
  }

  // Case C/D: only for an unassigned note (Hole 2 — keyed on personId === '', never on
  // matchPerson(text) alone, so an already-assigned note like the seeded Priya row is never
  // dragged back into a "which one?" question). F3 (T6 review, a brief gap the controller ruled
  // on, not an implementation slip): the gate is now `personId === '' && <pending>` (reusing
  // `display.actions`, the same flag the action row is keyed on, so there stays exactly one
  // decision site for the state union). A processed/filed/dismissed note is terminal and is not
  // re-triageable — Decision 7 already states this for the action row; a live "Assign a person"
  // picker on a dimmed, already-filed-away card is the same hole with a different affordance. The
  // person *chip* (Case A) is not part of this gate — a terminal note must still show who it
  // belongs to.
  let picker: { ariaLabel: string; placeholder: string; options: PersonDoc[] } | null = null
  if (note.personId === '' && display.actions) {
    // I3 (T7 review; D-M9-5's 2026-07-28 amendment): matchPerson is for text the USER wrote. A
    // voice note's text is the system-authored placeholder ("Voice note — transcript will land
    // here."), which contains the word "will" and would falsely MATCH a person named Will —
    // rendering a one-option "Which one?" picker that implies the system recognised someone in an
    // empty transcript, and, because the candidate picker REPLACES the general one, leaves the
    // note assignable to nobody but that one person. A voice note therefore always takes Case D,
    // the general picker below, and never runs matchPerson against its own text at all.
    //
    // matchPerson runs against this same capped `people` array (see the person-resolution comment
    // above, task_d1934ffd), so a candidate who is person #26+ can never appear as an option here
    // either. Known, pre-existing, and not this card's to fix.
    const match = note.source === 'text' ? matchPerson(note.text, people) : { kind: 'unmatched' as const }
    if (match.kind === 'unmatched') {
      // Case D: the general picker. Archived people are excluded — verbatim TaskCard.tsx:220-227's
      // reason: scopeIds drops archived people, so assigning one would hide the note from every
      // circle/person scope. The full `people` array still backs case A's name lookup above; only
      // these options are filtered.
      picker = { ariaLabel: 'Assign a person', placeholder: 'Assign a person', options: people.filter((p) => !p.archived) }
    } else {
      // Case C folds 'matched' in with 'ambiguous' on purpose: a personId === '' note whose text
      // now matches exactly one person still gets a picker with that single candidate and nothing
      // pre-selected — the card never writes a personId the user did not choose. matchPerson
      // already excludes archived people (src/domain/capture.ts:37), so no extra filter here.
      const candidateIds = match.kind === 'matched' ? [match.personId] : match.personIds
      picker = {
        ariaLabel: 'Which one?',
        placeholder: 'Which one?',
        options: people.filter((p) => candidateIds.includes(p.$id)),
      }
    }
  }

  return (
    <NeuSurface
      size="cardL"
      style={{
        padding: '22px 26px',
        borderRadius: 20,
        display: 'flex',
        flexDirection: 'column',
        gap: 13,
        opacity: display.dim ? 0.55 : 1,
      }}
    >
      {note.source === 'voice' && (
        <span style={{ fontSize: 12, color: tokens.text.muted, fontFamily: tokens.font.body }}>
          {`🎙 ${formatDuration(note.durationSec)}`}
        </span>
      )}

      <p style={{ margin: 0, fontSize: 14, lineHeight: 1.55, color: tokens.text.secondary, fontFamily: tokens.font.body }}>
        {`“${note.text}”`}
      </p>

      {/* Row 3 — the person affordance: exactly one of the four matrix cases. */}
      {person !== null && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Avatar name={person.name} size={28} />
          <span style={{ fontSize: 13, color: tokens.text.body, fontFamily: tokens.font.body }}>{person.name}</span>
        </div>
      )}

      {picker !== null && (
        <select
          aria-label={picker.ariaLabel}
          value=""
          disabled={pending}
          onChange={(e) => {
            // Read ONCE, up front (residual M9-T6-N2). Reading `e.target.value` lazily inside the
            // `run(() => …)` closure is correct only because `run` invokes `call()` before its first
            // suspension point — so any `await`/`startTransition` inserted above that call would
            // silently change which person id gets written, in an ungated file, on D15's write path.
            const personId = e.target.value
            // The placeholder's value === '' guard (TaskCard.tsx:214-216's precedent): the
            // placeholder option must never itself trigger an assignment.
            if (personId !== '') run(() => onAssign(personId))
          }}
          style={pickerStyle}
        >
          <option value="">{picker.placeholder}</option>
          {picker.options.map((p) => (
            <option key={p.$id} value={p.$id}>
              {p.name}
            </option>
          ))}
        </select>
      )}

      {display.line !== '' && (
        <span style={{ fontSize: 13, color: tokens.accent.teal, fontFamily: tokens.font.body }}>{display.line}</span>
      )}

      {/* D-M10-16 §1/§3: an inset surface above the action row. Reads `proposal.sectionTitle` — a
          snapshot resolved server-side (D-M10-1) — never `sectionId`, `label`, `key` or `value`: the
          strip announces WHAT WILL HAPPEN, not the value itself. The person half reuses the SAME
          `person` lookup as the chip above (Case A/B), so a person who does not resolve renders the
          section alone, with no dangling arrow (D-M10-16 §3), matching the 'filed' line's own
          degenerate-case handling rather than a second convention. Inert by construction: this block
          calls nothing, ever — it is the milestone's own "never applied without your approval" claim
          made literal. */}
      {aiProposal !== null && (
        <NeuSurface
          kind="inset"
          size="input"
          style={{
            display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap',
            padding: '12px 16px', borderRadius: tokens.radius.chip,
          }}
        >
          <span
            style={{
              fontSize: 11.5, letterSpacing: '.08em', textTransform: 'uppercase', fontWeight: 600,
              color: tokens.accent.indigo, fontFamily: tokens.font.body,
            }}
          >
            AI proposes
          </span>
          <span style={{ fontSize: 13, color: tokens.text.body, fontFamily: tokens.font.body }}>
            {person !== null ? `${person.name} → ${aiProposal.sectionTitle}` : aiProposal.sectionTitle}
          </span>
          <span style={{ fontSize: 12, color: tokens.text.label, fontFamily: tokens.font.body }}>
            {aiProposal.summary}
          </span>
        </NeuSurface>
      )}

      {display.actions && (
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {aiProposal !== null && (
            <NeuButton
              type="button"
              variant="cta"
              disabled={pending}
              onClick={() => run(() => onApplyProposal())}
            >
              Fill out with AI
            </NeuButton>
          )}
          <NeuButton type="button" disabled={pending} onClick={() => run(() => onSetState('processed'))}>
            Mark as processed
          </NeuButton>
          <NeuButton
            type="button"
            disabled={pending}
            onClick={() => run(() => onSetState('dismissed'))}
            style={{ marginLeft: 'auto', color: tokens.text.label }}
          >
            Dismiss
          </NeuButton>
        </div>
      )}

      {error !== '' && (
        <span role="alert" style={{ fontSize: 12, color: tokens.accent.coral, fontFamily: tokens.font.body }}>
          {error}
        </span>
      )}
    </NeuSurface>
  )
}
