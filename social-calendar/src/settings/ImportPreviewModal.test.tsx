import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ImportPreviewModal } from './ImportPreviewModal'
import type { ImportPlan, ContactRow, EventRow, SkipReason } from '@/src/domain/portability'
import type { ApplyImportSummary } from '@/app/(app)/actions'

// M14 T7 (D-M14-11): the import preview modal renders `planImport`'s plan — rows, events, and
// `counts` READ VERBATIM, never re-derived — PLUS `ParseResult.warnings` from BOTH parse arms
// (vCard + iCal), passed in separately as `warnings`. `ImportPlan` has NO `warnings` field
// (removed wave 31) — this is the exact trap the brief calls out: rendering nothing but the
// plan's own fields would silently drop every parse warning.

function contactRow(overrides: Partial<ContactRow>): ContactRow {
  return {
    kind: 'skip', sourceName: 'X', personId: '', circleId: '', fills: [], conflicts: [],
    contactSection: null, reason: '', candidates: [], ...overrides,
  }
}

function eventRow(overrides: Partial<EventRow>): EventRow {
  return { kind: 'skip', sourceSummary: 'X — Y', personId: '', title: '', date: '', reason: '', ...overrides }
}

// A plan whose `counts` DELIBERATELY DISAGREES with what re-deriving from rows/events would
// produce (1 create-kind row + 1 skip-kind row would derive {create:1, merge:0, skip:1}, but
// `counts` below says {create:7, merge:9, skip:4}) — the mutation-killing fixture for "render
// plan.counts re-derived instead of read". If the component ever recomputes rather than reads
// `plan.counts` verbatim, this test's assertion (7/9/4) fails.
//
// F10 fix wave: the three values used to coincide (9/9/9), which made them interchangeable
// within THIS suite (a slot-swap or a slot-rotation mutant survived scoped to this file alone —
// only a wider integration test caught it, and the modal's OWN contract test proved nothing about
// slot identity). Now three DISTINCT, non-derivable numbers (D-M13-16 shape 2, at the count-slot
// level) — none of 7/9/4 equals a value re-derivation could produce (1/0/1).
function planWithDecoyCounts(): ImportPlan {
  return {
    rows: [contactRow({ kind: 'create', sourceName: 'Johan Reyes', personId: '', circleId: 'c-new' })],
    events: [eventRow({ kind: 'skip', sourceSummary: 'Nobody — Trip', reason: 'no match' })],
    counts: { create: 7, merge: 9, skip: 4 },
  }
}

const ALL_REASONS: SkipReason[] = [
  'ambiguous', 'nothing to import', 'no separator', 'no match', 'ambiguous first name', 'duplicate',
]

function planWithEverySkipReason(): ImportPlan {
  // Six named rows (one per closed-vocabulary reason) with a decoy CREATE row on each end, so no
  // reason sits first or last (D-M13-16 shape 3, the non-terminal refinement).
  const rows: ContactRow[] = [
    contactRow({ kind: 'create', sourceName: 'Decoy Ahead', personId: '', circleId: 'c-new' }),
    ...ALL_REASONS.map((reason, i) =>
      contactRow({
        kind: 'skip', sourceName: `Person ${i}`, reason,
        candidates: reason === 'ambiguous' ? ['Candidate One', 'Candidate Two'] : [],
      }),
    ),
    contactRow({ kind: 'create', sourceName: 'Decoy Behind', personId: '', circleId: 'c-new' }),
  ]
  return { rows, events: [], counts: { create: 2, merge: 0, skip: 6 } }
}

describe('ImportPreviewModal', () => {
  it('renders nothing when closed', () => {
    render(
      <ImportPreviewModal
        open={false} plan={planWithDecoyCounts()} warnings={[]}
        onApply={vi.fn()} onApplied={vi.fn()} onClose={vi.fn()}
      />,
    )
    expect(screen.queryByRole('button', { name: 'Import' })).not.toBeInTheDocument()
  })

  it('renders plan.counts VERBATIM — never re-derived from the rows/events arrays', () => {
    render(
      <ImportPreviewModal
        open plan={planWithDecoyCounts()} warnings={[]}
        onApply={vi.fn()} onApplied={vi.fn()} onClose={vi.fn()}
      />,
    )
    // A re-derivation from the one create row + one skip event would read 1/0/1 — the presence
    // of the decoy 7/9/4 values proves the component read `plan.counts` itself.
    expect(screen.getByText('7 to create, 9 to merge, 4 to skip')).toBeInTheDocument()
  })

  it('renders EVERY one of the six closed-vocabulary SkipReasons with its own, distinct copy', () => {
    render(
      <ImportPreviewModal
        open plan={planWithEverySkipReason()} warnings={[]}
        onApply={vi.fn()} onApplied={vi.fn()} onClose={vi.fn()}
      />,
    )
    expect(screen.getByText(/Ambiguous — matches more than one person/)).toBeInTheDocument()
    expect(screen.getByText('Candidate One, Candidate Two')).toBeInTheDocument()
    expect(screen.getByText('Nothing new to import')).toBeInTheDocument()
    expect(screen.getByText('No " — " separator in the event line')).toBeInTheDocument()
    expect(screen.getByText('No matching person found')).toBeInTheDocument()
    expect(screen.getByText(/Matches more than one person by first name/)).toBeInTheDocument()
    expect(screen.getByText('Already on your calendar')).toBeInTheDocument()
  })

  it('renders create/merge rows: sourceName, fills and conflicts', () => {
    const plan: ImportPlan = {
      rows: [
        contactRow({ kind: 'create', sourceName: 'Johan Reyes', circleId: 'c-new' }),
        contactRow({
          kind: 'merge', sourceName: 'Lena Marchetti', personId: 'p-lena',
          fills: [{ field: 'bday', value: '1994-03-14' }],
          conflicts: [{ field: 'city', mine: 'Milan', theirs: 'Rome' }, { field: 'addr', mine: 'Viale Corsica 12, Milan', theirs: 'Via Nazionale 12, Rome' }],
        }),
        contactRow({ kind: 'create', sourceName: 'Decoy Behind', circleId: 'c-new' }),
      ],
      events: [],
      counts: { create: 2, merge: 1, skip: 0 },
    }
    render(
      <ImportPreviewModal open plan={plan} warnings={[]} onApply={vi.fn()} onApplied={vi.fn()} onClose={vi.fn()} />,
    )
    expect(screen.getByText('Johan Reyes')).toBeInTheDocument()
    expect(screen.getByText('Lena Marchetti')).toBeInTheDocument()
    expect(screen.getByText(/bday.*1994-03-14/)).toBeInTheDocument()
    expect(screen.getByText(/city.*Milan.*Rome/)).toBeInTheDocument()
    expect(screen.getByText(/addr.*Viale Corsica 12, Milan.*Via Nazionale 12, Rome/)).toBeInTheDocument()
  })

  it('renders event rows: sourceSummary, title and date for a create row', () => {
    const plan: ImportPlan = {
      rows: [],
      events: [
        eventRow({ kind: 'create', sourceSummary: 'Mira — Studio visit', title: 'Studio visit', date: '2026-08-01', personId: 'p-mira' }),
      ],
      counts: { create: 1, merge: 0, skip: 0 },
    }
    render(
      <ImportPreviewModal open plan={plan} warnings={[]} onApply={vi.fn()} onApplied={vi.fn()} onClose={vi.fn()} />,
    )
    expect(screen.getByText('Mira — Studio visit')).toBeInTheDocument()
    expect(screen.getByText(/2026-08-01/)).toBeInTheDocument()
  })

  // F2 (D-M14-11, wave 46, after the T7 review): `contactSection` was never rendered — a matched
  // person whose person-fields all agree but whose vCard carries a new EMAIL/TEL/ORG plans a
  // `contactSection` the old component silently dropped. Fixture: a non-null `contactSection` in
  // EACH `op` arm (`'create'` and `'fill'`), and a non-empty `conflicts: PairConflict[]` on the
  // fill arm — rendered on its OWN line, separate from the person-field `FieldConflict[]` line.
  it("renders contactSection on BOTH ContactSectionPlan arms, with PairConflict[] SEPARATE from the person-field FieldConflict[] line", () => {
    const plan: ImportPlan = {
      rows: [
        contactRow({
          kind: 'create', sourceName: 'Johan Reyes', circleId: 'c-new',
          contactSection: {
            op: 'create', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 0,
            pairs: [{ k: 'Email', v: 'johan@example.com' }, { k: 'Phone', v: '+43 1 000' }],
          },
        }),
        contactRow({
          kind: 'merge', sourceName: 'Dana Fields', personId: 'p-dana',
          conflicts: [{ field: 'city', mine: 'Graz', theirs: 'Linz' }],
          contactSection: {
            op: 'fill', sectionId: 's-contact', inputIndex: 0,
            pairs: [{ k: 'Phone', v: '+43 2 000' }],
            conflicts: [{ k: 'Email', mine: 'dana@old.example', theirs: 'dana@new.example' }],
          },
        }),
      ],
      events: [],
      counts: { create: 1, merge: 1, skip: 0 },
    }
    render(
      <ImportPreviewModal open plan={plan} warnings={[]} onApply={vi.fn()} onApplied={vi.fn()} onClose={vi.fn()} />,
    )

    // 'create' arm: the section being added AND its pairs.
    expect(screen.getByText(/Adds a Contact section/)).toBeInTheDocument()
    expect(screen.getByText(/Email: johan@example\.com/)).toBeInTheDocument()
    expect(screen.getByText(/Phone: \+43 1 000/)).toBeInTheDocument()

    // 'fill' arm: the pairs being filled into the EXISTING section.
    expect(screen.getByText(/Fills Contact/)).toBeInTheDocument()
    expect(screen.getByText(/Phone: \+43 2 000/)).toBeInTheDocument()

    // The person-field FieldConflict[] line (unchanged, pre-existing) …
    expect(screen.getByText(/city.*Graz.*Linz/)).toBeInTheDocument()
    // … and the Contact-section PairConflict[] line, on its OWN, SEPARATE line.
    expect(screen.getByText(/Email: dana@old\.example vs dana@new\.example/)).toBeInTheDocument()
    // N3: wave 46's "separately from" was never pinned — merging the two lists into one element
    // and deleting the separate one survived, because both regexes above are positionless and
    // both matched the SAME merged element. Capturing both nodes and asserting they differ is
    // the oracle: under the merge mutant, both `getByText` calls resolve to one identical node.
    expect(screen.getByText(/city.*Graz.*Linz/)).not.toBe(screen.getByText(/Email: dana@old\.example vs dana@new\.example/))
  })

  // D-M14-30(b) (whole-branch review F2, consumer 1): `buildContactSectionPlan` collapses to
  // `null` only when `pairs` AND `conflicts` are BOTH empty, so `{ op: 'fill', pairs: [],
  // conflicts: [≥1] }` is ORDINARY output — an incoming contact whose every Contact field
  // conflicts with what is stored. Before the length-gate, this rendered a dangling
  // "Fills Contact: " with nothing after it. Fixture: the conflicts-only row sits NON-TERMINAL
  // (a decoy row before and after) so a positional/keyed oracle over `getAllByTestId('contact-row')`
  // is meaningful, not merely "the only row on screen".
  it('a Contact-section fill with EMPTY pairs renders "Contact conflicts:" but no dangling "Fills Contact:" line (D-M14-30(b))', () => {
    const plan: ImportPlan = {
      rows: [
        contactRow({ kind: 'create', sourceName: 'Decoy Ahead', circleId: 'c-new' }),
        contactRow({
          kind: 'merge', sourceName: 'Conflicts Only', personId: 'p-conflicts',
          contactSection: {
            op: 'fill', sectionId: 's-contact', inputIndex: 0,
            pairs: [],
            conflicts: [{ k: 'Email', mine: 'first@example.com', theirs: 'new@example.com' }],
          },
        }),
        contactRow({ kind: 'skip', sourceName: 'Decoy Behind', reason: 'no match' }),
      ],
      events: [],
      counts: { create: 1, merge: 1, skip: 1 },
    }
    render(
      <ImportPreviewModal open plan={plan} warnings={[]} onApply={vi.fn()} onApplied={vi.fn()} onClose={vi.fn()} />,
    )

    const rows = screen.getAllByTestId('contact-row')
    expect(rows).toHaveLength(3)
    expect(rows[1]).toHaveTextContent('Contact conflicts:')
    expect(rows[1]).toHaveTextContent('Email: first@example.com vs new@example.com')
    // The dangling label must not appear ANYWHERE — not just absent from row[1] alone.
    expect(screen.queryByText(/Fills Contact/)).not.toBeInTheDocument()
  })

  // F3 (D-M14-11, wave 46): `row.kind` was read only for the 'skip' arm — a 'create' row and a
  // 'merge' row rendered IDENTICALLY. Fixture: one of each, with every other rendered detail
  // (sourceName, fills) IDENTICAL, so the kind label is the ONLY discriminator that can satisfy
  // this assertion.
  // N4: `CONTACT_KIND_LABEL.skip` was the unasserted third arm of the three-member lookup — this
  // fixture only ever carried `create`/`merge` rows, so `skip: ''` survived the whole suite. A
  // third, skip-kind row closes it and, as a side effect, makes the `merge` row NON-TERMINAL.
  it('renders row.kind per CONTACT row — a create row and a merge row with otherwise IDENTICAL detail are distinguished only by the kind label', () => {
    const plan: ImportPlan = {
      rows: [
        contactRow({
          kind: 'create', sourceName: 'Same Name', personId: '', circleId: 'c-new',
          fills: [{ field: 'bday', value: '2000-01-01' }],
        }),
        contactRow({
          kind: 'merge', sourceName: 'Same Name', personId: 'p-same', circleId: '',
          fills: [{ field: 'bday', value: '2000-01-01' }],
        }),
        contactRow({ kind: 'skip', sourceName: 'Third Row Person', reason: 'no match' }),
      ],
      events: [],
      counts: { create: 1, merge: 1, skip: 1 },
    }
    render(
      <ImportPreviewModal open plan={plan} warnings={[]} onApply={vi.fn()} onApplied={vi.fn()} onClose={vi.fn()} />,
    )

    const rows = screen.getAllByTestId('contact-row')
    expect(rows).toHaveLength(3)
    expect(rows[0]).toHaveTextContent('New contact')
    expect(rows[0]).not.toHaveTextContent('Merge into existing person')
    expect(rows[1]).toHaveTextContent('Merge into existing person')
    expect(rows[1]).not.toHaveTextContent('New contact')
    expect(rows[2]).toHaveTextContent('Skipped')
    expect(rows[2]).not.toHaveTextContent('New contact')
    expect(rows[2]).not.toHaveTextContent('Merge into existing person')
  })

  // F3, the EVENT-row half: "kind per contact row AND per event row."
  it('renders row.kind per EVENT row', () => {
    const plan: ImportPlan = {
      rows: [],
      events: [
        eventRow({ kind: 'create', sourceSummary: 'A — Trip', title: 'Trip', date: '2026-08-01', personId: 'p1' }),
        eventRow({ kind: 'skip', sourceSummary: 'B — Trip', title: 'Trip', date: '2026-08-02', reason: 'no match' }),
      ],
      counts: { create: 1, merge: 0, skip: 1 },
    }
    render(
      <ImportPreviewModal open plan={plan} warnings={[]} onApply={vi.fn()} onApplied={vi.fn()} onClose={vi.fn()} />,
    )
    const rows = screen.getAllByTestId('event-row')
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent('New event')
    expect(rows[1]).toHaveTextContent('Skipped')
  })

  // N10: the `row.kind === 'skip'` guard on the contact row's skip-reason line is a DEFENSIVE
  // BOUNDARY check (D-M14-11 — `ImportPlan` is data that crosses a boundary, so the modal's
  // contract is "render a plan", not "render planImport's output"). `ContactRow.reason` is only
  // ever `''` for a non-skip row BECAUSE `planImport` is the sole real producer; the type itself
  // permits a `create`/`merge` row with a stray non-empty `reason`, and a hand-built plan (or a
  // future resumed/loaded one) could violate that invariant. Without the guard, this row would
  // print a skip-reason line on a `create` row.
  it('does not render a skip-reason line on a NON-skip row even when ContactRow.reason is (incorrectly) populated', () => {
    const plan: ImportPlan = {
      rows: [contactRow({ kind: 'create', sourceName: 'Stray Reason', circleId: 'c-new', reason: 'no match' })],
      events: [],
      counts: { create: 1, merge: 0, skip: 0 },
    }
    render(
      <ImportPreviewModal open plan={plan} warnings={[]} onApply={vi.fn()} onApplied={vi.fn()} onClose={vi.fn()} />,
    )
    expect(screen.queryByText('No matching person found')).not.toBeInTheDocument()
  })

  // F7 (THE FIXTURE RULE shape 3, refined): the fixtures were already structurally right — the
  // six SkipReason rows sit between a decoy ahead and a decoy behind — but every assertion above
  // is a positionless `getByText`, which cannot see ORDER. `[...plan.rows].reverse()` survives the
  // whole suite. Output-level invariant: read every rendered row's own name, IN DOM ORDER, and
  // assert it equals plan order exactly — this dies under a reverse, a drop-first, AND a
  // drop-last, unlike a per-case `getByText`.
  it('renders plan.rows in PLAN ORDER — not reversed, not reordered (F7 output-level invariant)', () => {
    render(
      <ImportPreviewModal open plan={planWithEverySkipReason()} warnings={[]} onApply={vi.fn()} onApplied={vi.fn()} onClose={vi.fn()} />,
    )
    const names = screen.getAllByTestId('contact-row').map((el) => el.firstChild?.textContent)
    expect(names).toEqual([
      'Decoy Ahead', 'Person 0', 'Person 1', 'Person 2', 'Person 3', 'Person 4', 'Person 5', 'Decoy Behind',
    ])
  })

  it('renders plan.events in PLAN ORDER — not reversed, not reordered (F7 output-level invariant)', () => {
    const plan: ImportPlan = {
      rows: [],
      events: [
        eventRow({ kind: 'create', sourceSummary: 'Decoy Ahead — Trip', personId: 'p1', title: 'Trip', date: '2026-08-01' }),
        eventRow({ kind: 'create', sourceSummary: 'Middle — Party', personId: 'p2', title: 'Party', date: '2026-08-02' }),
        eventRow({ kind: 'skip', sourceSummary: 'Decoy Behind — Call', title: 'Call', date: '2026-08-03', reason: 'no match' }),
      ],
      counts: { create: 2, merge: 0, skip: 1 },
    }
    render(
      <ImportPreviewModal open plan={plan} warnings={[]} onApply={vi.fn()} onApplied={vi.fn()} onClose={vi.fn()} />,
    )
    const names = screen.getAllByTestId('event-row').map((el) => el.firstChild?.textContent)
    expect(names).toEqual(['Decoy Ahead — Trip', 'Middle — Party', 'Decoy Behind — Call'])
  })

  it('renders warnings in the GIVEN order — not reversed, not reordered (F7 output-level invariant)', () => {
    render(
      <ImportPreviewModal
        open plan={planWithDecoyCounts()}
        warnings={['Decoy Ahead warning', 'Middle warning', 'Decoy Behind warning']}
        onApply={vi.fn()} onApplied={vi.fn()} onClose={vi.fn()}
      />,
    )
    const items = screen.getAllByRole('listitem').map((el) => el.textContent)
    expect(items).toEqual(['Decoy Ahead warning', 'Middle warning', 'Decoy Behind warning'])
  })

  // D-M13-16: the mutation-killing test for "drop the parse warnings" — TWO warnings, from
  // (conceptually) two different parse arms, distinct from any plan-row text so a dropped
  // rendering call is independently observable.
  it('renders ParseResult.warnings from BOTH arms — a separate list from the plan rows', () => {
    render(
      <ImportPreviewModal
        open plan={planWithDecoyCounts()}
        warnings={['vCard: BDAY on entry 3 is not YYYY-MM-DD — dropped', 'iCal: event 2 has no " — " separator — skipped']}
        onApply={vi.fn()} onApplied={vi.fn()} onClose={vi.fn()}
      />,
    )
    expect(screen.getByText('vCard: BDAY on entry 3 is not YYYY-MM-DD — dropped')).toBeInTheDocument()
    expect(screen.getByText('iCal: event 2 has no " — " separator — skipped')).toBeInTheDocument()
  })

  it('renders no warnings section when warnings is empty', () => {
    render(
      <ImportPreviewModal open plan={planWithDecoyCounts()} warnings={[]} onApply={vi.fn()} onApplied={vi.fn()} onClose={vi.fn()} />,
    )
    expect(screen.queryByRole('list', { name: 'Warnings' })).not.toBeInTheDocument()
  })

  it('clicking Import calls onApply(plan) and, on success, onApplied(summary) then onClose', async () => {
    const user = userEvent.setup()
    const plan = planWithDecoyCounts()
    const summary: ApplyImportSummary = { peopleCreated: 1, peopleMerged: 0, peopleFailed: 0, eventsCreated: 0, eventsFailed: 1 }
    const onApply = vi.fn().mockResolvedValue(summary)
    const onApplied = vi.fn()
    const onClose = vi.fn()
    render(<ImportPreviewModal open plan={plan} warnings={[]} onApply={onApply} onApplied={onApplied} onClose={onClose} />)

    await user.click(screen.getByRole('button', { name: 'Import' }))

    expect(onApply).toHaveBeenCalledWith(plan)
    await waitFor(() => expect(onApplied).toHaveBeenCalledWith(summary))
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
  })

  it('a failed import shows the server error and does not call onApplied/onClose', async () => {
    const user = userEvent.setup()
    const onApply = vi.fn().mockResolvedValue({ error: 'Could not import. Please try again.' })
    const onApplied = vi.fn()
    const onClose = vi.fn()
    render(<ImportPreviewModal open plan={planWithDecoyCounts()} warnings={[]} onApply={onApply} onApplied={onApplied} onClose={onClose} />)

    await user.click(screen.getByRole('button', { name: 'Import' }))

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Could not import. Please try again.'))
    expect(onApplied).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('clicking Cancel calls onClose without calling onApply', async () => {
    const user = userEvent.setup()
    const onApply = vi.fn()
    const onClose = vi.fn()
    render(<ImportPreviewModal open plan={planWithDecoyCounts()} warnings={[]} onApply={onApply} onApplied={vi.fn()} onClose={onClose} />)

    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(onApply).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  // C7 (closing review, D-M14-6 wave 48): `src/ui/Modal.tsx:7` wires the backdrop's `onClick` to
  // the `onClose` prop passed here — this prop is the affordance's ONLY consumer, so
  // `onClose={onClose}` -> `onClose={() => {}}` at this modal's own `<Modal>` call site survived
  // the whole suite. Clicking the backdrop must dismiss, exactly like Cancel.
  it('clicking the backdrop dismisses the modal (C7)', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(
      <ImportPreviewModal open plan={planWithDecoyCounts()} warnings={[]} onApply={vi.fn()} onApplied={vi.fn()} onClose={onClose} />,
    )

    await user.click(screen.getByTestId('modal-backdrop'))

    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
