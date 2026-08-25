import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NoteCard } from './NoteCard'
import type { AiProposal, CaptureNoteDoc, PersonDoc } from '@/src/data/schema'

// M9 T6: the inbox note card — the exhaustive state switch (D-M9-1's Hole 1 ruling: 'filed' drops
// the '· {Section}' half), the four-case person-affordance matrix, and the D15 picker keyed on
// `personId === ''` (Hole 2, NOT on matchPerson(text) alone). src/capture/** carries no coverage
// gate, so every oracle here must be behavioural — see the report for the six hand-verified
// mutation proofs.

function person(overrides: Partial<PersonDoc>): PersonDoc {
  return {
    $id: 'p0', name: 'Person', circleId: 'family', city: '', country: '', hue: 0,
    cadence: { every: 2, unit: 'weeks' }, lastContactAt: '2026-07-20T00:00:00.000Z', addr: '',
    lat: null, lng: null, bday: '', tz: null, archived: false, snoozedUntil: '', updatedAt: '', ...overrides,
  }
}

function note(overrides: Partial<CaptureNoteDoc>): CaptureNoteDoc {
  return {
    $id: 'n0', text: 'A captured thought', personId: '', state: 'pending', source: 'text',
    durationSec: 0, capturedAt: '2026-07-12T00:00:00.000Z', proposal: null,
    updatedAt: '2026-07-12T00:00:00.000Z',
    ...overrides,
  }
}

// M10 T6 (D-M10-1, D-M10-16): a distinctive value/label/key/sectionId on every fixture, so a strip
// that leaked any of them (oracle 7) fails loudly rather than by coincidence matching real copy.
function proposal(overrides: Partial<AiProposal> = {}): AiProposal {
  return {
    sectionId: 'sec-distinctive-id', sectionTitle: 'Work', label: 'Distinctive Label',
    key: 'distinctive-key', value: 'DISTINCTIVE_VALUE_ZZZ', summary: 'New job → Loop Studio',
    ...overrides,
  }
}

// The D15 fixture (D-M9-6/D-M9-7): two people sharing a first name, plus an unrelated third person
// so a picker that leaked the wrong candidate — or included someone unrelated — would be caught.
const priyaNair = person({ $id: 'priya-nair', name: 'Priya Nair' })
const priyaRaman = person({ $id: 'priya-raman', name: 'Priya Raman' })
const tomasRehak = person({ $id: 'tomas-rehak', name: 'Tomas Rehak' })

function renderCard(overrides: {
  note?: CaptureNoteDoc
  people?: PersonDoc[]
  ai?: boolean
  onSetState?: (state: 'processed' | 'dismissed') => Promise<{ error: string } | void>
  onAssign?: (personId: string) => Promise<{ error: string } | void>
  onApplyProposal?: () => Promise<{ error: string } | void>
} = {}) {
  const onSetState = overrides.onSetState ?? vi.fn().mockResolvedValue(undefined)
  const onAssign = overrides.onAssign ?? vi.fn().mockResolvedValue(undefined)
  const onApplyProposal = overrides.onApplyProposal ?? vi.fn().mockResolvedValue(undefined)
  const utils = render(
    <NoteCard
      note={overrides.note ?? note({})}
      people={overrides.people ?? [priyaNair, priyaRaman, tomasRehak]}
      ai={overrides.ai ?? false}
      onSetState={onSetState}
      onAssign={onAssign}
      onApplyProposal={onApplyProposal}
    />,
  )
  return { ...utils, onSetState, onAssign, onApplyProposal }
}

describe('NoteCard — case A: pending, assigned to a known person', () => {
  it('N-a: shows the quoted text, the full name, no picker, both actions, no voice line, and full opacity', () => {
    const { container } = renderCard({
      note: note({ text: 'Eva got a new job', personId: priyaNair.$id, state: 'pending' }),
    })

    // The curly quotes sit in the same text node as the note text, so an exact getByText on the
    // bare sentence would not match — which is why every other test in the M9 set matches the note
    // text with a regex or substring. m7 (whole-branch review): the consequence was that NOTHING
    // anywhere pinned the quoting, so deleting both U+201C/U+201D from NoteCard's template failed no
    // test at all — a rendered verbatim string in a directory with no coverage gate. This one exact
    // assertion is where the quoting lives; the regex matchers everywhere else stay as they are.
    expect(screen.getByText('“Eva got a new job”')).toBeInTheDocument()
    expect(screen.getByText(/Eva got a new job/)).toBeInTheDocument()
    expect(screen.getByText('Priya Nair')).toBeInTheDocument()
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mark as processed' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Dismiss' })).toBeInTheDocument()
    expect(screen.queryByText(/🎙/)).not.toBeInTheDocument()
    // F4: N-c/N-d pin 0.55 for the dimmed states; without this, a mutation that dims EVERY state
    // (including pending) would still pass both of those and ship green.
    expect((container.firstChild as HTMLElement).style.opacity).toBe('1')
  })
})

describe('NoteCard — triage actions', () => {
  it('N-b: Mark as processed and Dismiss each call onSetState exactly once with the right state', async () => {
    const user = userEvent.setup()
    const onSetState = vi.fn().mockResolvedValue(undefined)
    renderCard({ note: note({ personId: priyaNair.$id }), onSetState })

    await user.click(screen.getByRole('button', { name: 'Mark as processed' }))
    expect(onSetState).toHaveBeenCalledTimes(1)
    expect(onSetState).toHaveBeenNthCalledWith(1, 'processed')

    await user.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(onSetState).toHaveBeenCalledTimes(2)
    expect(onSetState).toHaveBeenNthCalledWith(2, 'dismissed')
  })
})

describe('NoteCard — terminal state displays', () => {
  it('N-c: a processed note renders the copy, no action row, and dims the card', () => {
    const { container } = renderCard({ note: note({ state: 'processed', personId: priyaNair.$id }) })

    expect(screen.getByText('✓ Marked as processed')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Mark as processed' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Dismiss' })).not.toBeInTheDocument()
    expect((container.firstChild as HTMLElement).style.opacity).toBe('0.55')
  })

  // Renamed from 'F3:' (residual M9-T6-N1): every other test in this file is N-a…N-r, and a mutation
  // proof has to be able to cite the test it killed by name.
  it('N-q: a processed note with personId \'\' renders no picker (the picker is gated on pending, not on personId alone)', () => {
    renderCard({
      note: note({ state: 'processed', personId: '', text: 'This matches nobody in particular' }),
    })

    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })

  it('N-d: a filed note whose personId resolves renders exactly "✓ Filed to {name}" with no middle dot, no action row, dimmed', () => {
    const { container } = renderCard({ note: note({ state: 'filed', personId: priyaNair.$id }) })

    expect(screen.getByText('✓ Filed to Priya Nair')).toBeInTheDocument()
    // U+00B7 MIDDLE DOT must be absent: M9's Filed copy drops '· {Section}' entirely (Hole 1).
    expect(container.textContent).not.toContain('·')
    expect(screen.queryByRole('button', { name: 'Mark as processed' })).not.toBeInTheDocument()
    expect((container.firstChild as HTMLElement).style.opacity).toBe('0.55')
  })

  it('N-e: a filed note whose personId resolves to nobody renders "✓ Filed" alone, no action row', () => {
    renderCard({ note: note({ state: 'filed', personId: 'gone-id' }) })

    expect(screen.getByText('✓ Filed')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Mark as processed' })).not.toBeInTheDocument()
  })

  it('N-f: a dismissed note renders no Mark as processed, no Dismiss, and (F3) no re-triage picker even though it is unassigned (unreachable branch stays inert)', () => {
    // Re-fixtured for F3: the original fixture (personId: priyaNair.$id) was already assigned, so
    // it could never have caught a picker leak. This one is unassigned with text matching nobody
    // in `people` — exactly Decision 7's "must not be re-triageable" scenario applied to the
    // picker instead of the action row.
    renderCard({
      note: note({ state: 'dismissed', personId: '', text: 'This matches nobody in particular' }),
    })

    expect(screen.queryByRole('button', { name: 'Mark as processed' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Dismiss' })).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })
})

describe('NoteCard — the person-affordance matrix (cases B–D) and the D15 picker', () => {
  it('N-g: an unassigned, ambiguous note offers exactly the matching candidates, nothing pre-selected, and assigns on selection', async () => {
    const user = userEvent.setup()
    const onAssign = vi.fn().mockResolvedValue(undefined)
    renderCard({
      note: note({ text: 'Priya got a raise', personId: '' }),
      people: [priyaNair, priyaRaman, tomasRehak],
      onAssign,
    })

    const picker = screen.getByRole('combobox', { name: 'Which one?' }) as HTMLSelectElement
    const optionTexts = Array.from(picker.options).map((o) => o.textContent)
    expect(optionTexts).toEqual(['Which one?', 'Priya Nair', 'Priya Raman'])
    expect(picker.value).toBe('')

    await user.selectOptions(picker, priyaRaman.$id)

    expect(onAssign).toHaveBeenCalledTimes(1)
    expect(onAssign).toHaveBeenCalledWith(priyaRaman.$id)
  })

  it('N-h: an already-assigned note is never dragged back into a picker, even though its text still matches two people', () => {
    renderCard({
      note: note({
        text: 'Priya started at Loop Studio last week — ask how the new team is',
        personId: priyaNair.$id,
      }),
      people: [priyaNair, priyaRaman],
    })

    expect(screen.getByText('Priya Nair')).toBeInTheDocument()
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })

  it('N-i: an unmatched note offers the general picker, excluding archived people, and assigns on selection', async () => {
    const user = userEvent.setup()
    const archived = person({ $id: 'archived-alice', name: 'Alice Archived', archived: true })
    const onAssign = vi.fn().mockResolvedValue(undefined)
    renderCard({
      note: note({ text: 'Buy new hiking boots', personId: '' }),
      people: [priyaNair, tomasRehak, archived],
      onAssign,
    })

    const picker = screen.getByRole('combobox', { name: 'Assign a person' }) as HTMLSelectElement
    const optionTexts = Array.from(picker.options).map((o) => o.textContent)
    expect(optionTexts).toEqual(['Assign a person', 'Priya Nair', 'Tomas Rehak'])
    expect(picker.value).toBe('')

    await user.selectOptions(picker, tomasRehak.$id)
    expect(onAssign).toHaveBeenCalledTimes(1)
    expect(onAssign).toHaveBeenCalledWith(tomasRehak.$id)
  })

  it('N-j: an assigned-but-unresolvable note shows no picker and no name, but keeps the action row', () => {
    renderCard({
      note: note({ personId: 'gone-id', state: 'pending' }),
      people: [priyaNair, priyaRaman],
    })

    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    expect(screen.queryByText('Priya Nair')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mark as processed' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Dismiss' })).toBeInTheDocument()
  })

  it('N-r: a voice note never gets the candidate-matching picker, even when its placeholder text matches someone by name (I3, D-M9-5 amendment)', () => {
    const willSmith = person({ $id: 'will-smith', name: 'Will Smith' })
    renderCard({
      note: note({
        source: 'voice', personId: '', state: 'pending',
        text: 'Voice note — transcript will land here.',
      }),
      people: [priyaNair, priyaRaman, tomasRehak, willSmith],
    })

    const picker = screen.getByRole('combobox', { name: 'Assign a person' }) as HTMLSelectElement
    const optionTexts = Array.from(picker.options).map((o) => o.textContent)
    expect(optionTexts).toEqual(['Assign a person', 'Priya Nair', 'Priya Raman', 'Tomas Rehak', 'Will Smith'])
    expect(screen.queryByRole('combobox', { name: 'Which one?' })).not.toBeInTheDocument()
  })
})

describe('NoteCard — voice notes use the shared formatter', () => {
  it('N-k: renders 🎙 0:07, then 🎙 1:05 across the minute rollover; a text note renders no icon line', () => {
    const { rerender } = render(
      <NoteCard
        note={note({ source: 'voice', durationSec: 7 })} people={[]} ai={false}
        onSetState={vi.fn()} onAssign={vi.fn()} onApplyProposal={vi.fn()}
      />,
    )
    expect(screen.getByText('🎙 0:07')).toBeInTheDocument()

    rerender(
      <NoteCard
        note={note({ source: 'voice', durationSec: 65 })} people={[]} ai={false}
        onSetState={vi.fn()} onAssign={vi.fn()} onApplyProposal={vi.fn()}
      />,
    )
    expect(screen.getByText('🎙 1:05')).toBeInTheDocument()

    rerender(
      <NoteCard
        note={note({ source: 'text', durationSec: 0 })} people={[]} ai={false}
        onSetState={vi.fn()} onAssign={vi.fn()} onApplyProposal={vi.fn()}
      />,
    )
    expect(screen.queryByText(/🎙/)).not.toBeInTheDocument()
  })
})

describe('NoteCard — the card never claims more than the server committed', () => {
  it('N-l: on { error }, an alert shows it, the action row stays rendered and re-enabled, and the note still shows as pending', async () => {
    const user = userEvent.setup()
    const onSetState = vi.fn().mockResolvedValue({ error: 'Could not update this note. Please try again.' })
    renderCard({ note: note({ personId: priyaNair.$id, state: 'pending' }), onSetState })

    await user.click(screen.getByRole('button', { name: 'Mark as processed' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not update this note. Please try again.')
    expect(screen.getByRole('button', { name: 'Mark as processed' })).not.toBeDisabled()
    expect(screen.getByRole('button', { name: 'Dismiss' })).not.toBeDisabled()
    expect(screen.queryByText('✓ Marked as processed')).not.toBeInTheDocument()
  })

  it('N-o: F1 — on { error } from onAssign (not just onSetState), an alert shows it and the select re-enables', async () => {
    const user = userEvent.setup()
    const onAssign = vi.fn().mockResolvedValue({ error: 'Could not assign this note. Please try again.' })
    renderCard({
      note: note({ text: 'Priya got a raise', personId: '', state: 'pending' }),
      people: [priyaNair, priyaRaman, tomasRehak],
      onAssign,
    })

    const picker = screen.getByRole('combobox', { name: 'Which one?' }) as HTMLSelectElement
    await user.selectOptions(picker, priyaRaman.$id)

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not assign this note. Please try again.')
    expect(picker).not.toBeDisabled()
    // Residual M9-T6-N5: N-l asserts call-once and post-failure breadth for the triage half of this
    // same protocol; N-o asserted neither, in the file that is the entire safety net for D15's write
    // path. Call-once catches a retry loop. The option set catches a failed write consuming the
    // candidate list, so the user is left with a "Which one?" that can no longer answer the
    // question. And the two buttons catch a `pending` reset that only covers the affordance the user
    // happened to touch — `run` is shared by all three, so a failure must re-enable all three.
    // (Deliberately NOT asserting the absence of the name: 'Priya Raman' is in the DOM either way as
    // this picker's own <option> text — the N-h/V-n collision.)
    expect(onAssign).toHaveBeenCalledTimes(1)
    expect(Array.from(picker.options).map((o) => o.textContent))
      .toEqual(['Which one?', 'Priya Nair', 'Priya Raman'])
    expect(screen.getByRole('button', { name: 'Mark as processed' })).not.toBeDisabled()
    expect(screen.getByRole('button', { name: 'Dismiss' })).not.toBeDisabled()
  })

  it('N-p: F2 — a stale error clears on the next successful gesture', async () => {
    const user = userEvent.setup()
    const onSetState = vi
      .fn()
      .mockResolvedValueOnce({ error: 'Could not update this note. Please try again.' })
      .mockResolvedValueOnce(undefined)
    renderCard({ note: note({ personId: priyaNair.$id, state: 'pending' }), onSetState })

    await user.click(screen.getByRole('button', { name: 'Mark as processed' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not update this note. Please try again.')

    await user.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('NoteCard — one in-flight guard reaches every affordance', () => {
  it('N-m: while a triage write is in flight, both buttons are disabled and only the first click is honoured', async () => {
    const user = userEvent.setup()
    let resolveFn: () => void = () => {}
    const onSetState = vi.fn(() => new Promise<void>((resolve) => { resolveFn = resolve }))
    renderCard({ note: note({ personId: priyaNair.$id }), onSetState })

    const markButton = screen.getByRole('button', { name: 'Mark as processed' })
    const dismissButton = screen.getByRole('button', { name: 'Dismiss' })

    await user.click(markButton)
    expect(markButton).toBeDisabled()
    expect(dismissButton).toBeDisabled()

    await user.click(markButton)
    await user.click(dismissButton)

    expect(onSetState).toHaveBeenCalledTimes(1)
    expect(onSetState).toHaveBeenCalledWith('processed')

    resolveFn()
  })

  it('N-n: while the picker\'s write is in flight, the select is disabled and only the first selection is honoured', async () => {
    const user = userEvent.setup()
    let resolveFn: () => void = () => {}
    const onAssign = vi.fn(() => new Promise<void>((resolve) => { resolveFn = resolve }))
    renderCard({
      note: note({ text: 'Priya got a raise', personId: '' }),
      people: [priyaNair, priyaRaman],
      onAssign,
    })

    const picker = screen.getByRole('combobox', { name: 'Which one?' }) as HTMLSelectElement

    await user.selectOptions(picker, priyaNair.$id)
    expect(picker).toBeDisabled()

    await user.selectOptions(picker, priyaRaman.$id)

    expect(onAssign).toHaveBeenCalledTimes(1)
    expect(onAssign).toHaveBeenCalledWith(priyaNair.$id)

    resolveFn()
  })
})

// M10 T6 (D-M10-2, D-M10-8, D-M10-15 §1, D-M10-16): the proposal strip, "Fill out with AI", and the
// widened 'filed' copy. Every oracle below is written to fail when the guard is NARROWED, per the
// brief's §5 — see the report for the full self-audit and the mutation-check transcripts.
describe('NoteCard — the AI proposal strip and "Fill out with AI" (D-M10-16 §1)', () => {
  it('N-s: a pending note with a proposal and ai true shows the strip AND the button together, with the person, section and summary verbatim', () => {
    renderCard({
      note: note({
        state: 'pending', personId: priyaNair.$id,
        proposal: proposal({ sectionTitle: 'Work', summary: 'New job → Loop Studio' }),
      }),
      ai: true,
    })

    expect(screen.getByText('AI proposes')).toBeInTheDocument()
    expect(screen.getByText('Priya Nair → Work')).toBeInTheDocument()
    expect(screen.getByText('New job → Loop Studio')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Fill out with AI' })).toBeInTheDocument()
  })

  // N4 (T6 re-review): the prototype (Social Calendar.dc.html L850-854) puts "Fill out with AI"
  // FIRST in the action row, before "Mark as processed" and "Dismiss" — every other assertion in
  // this file finds buttons by role+name, which is order-agnostic, so nothing previously noticed if
  // the button moved. `getAllByRole` without a `name` filter returns elements in DOM order, which is
  // the only way to observe ordering at all.
  // N6 (whole-branch review): corrected the citation — the three buttons sit at L851/L853/L854, not
  // L855-859.
  it('N-ai: "Fill out with AI" renders FIRST in the action row, before "Mark as processed" and "Dismiss" (prototype L850-854)', () => {
    renderCard({
      note: note({ state: 'pending', personId: priyaNair.$id, proposal: proposal({}) }),
      ai: true,
    })

    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Fill out with AI', 'Mark as processed', 'Dismiss',
    ])
  })

  it('N-t: ai false hides BOTH the strip and the button, even with a proposal on a re-triageable note', () => {
    renderCard({
      note: note({ state: 'pending', personId: priyaNair.$id, proposal: proposal({}) }),
      ai: false,
    })

    expect(screen.queryByText('AI proposes')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Fill out with AI' })).not.toBeInTheDocument()
  })

  it('N-u: proposal null hides BOTH the strip and the button, even with ai true on a re-triageable note', () => {
    renderCard({
      note: note({ state: 'pending', personId: priyaNair.$id, proposal: null }),
      ai: true,
    })

    expect(screen.queryByText('AI proposes')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Fill out with AI' })).not.toBeInTheDocument()
  })

  it('N-v: a processed note hides BOTH the strip and the button, even with ai true and a proposal', () => {
    renderCard({
      note: note({ state: 'processed', personId: priyaNair.$id, proposal: proposal({}) }),
      ai: true,
    })

    expect(screen.queryByText('AI proposes')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Fill out with AI' })).not.toBeInTheDocument()
  })

  it('N-w: a filed note hides BOTH the strip and the button, even with ai true and a proposal', () => {
    renderCard({
      note: note({ state: 'filed', personId: priyaNair.$id, proposal: proposal({}) }),
      ai: true,
    })

    expect(screen.queryByText('AI proposes')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Fill out with AI' })).not.toBeInTheDocument()
  })

  it('N-x: a dismissed note hides BOTH the strip and the button, even with ai true and a proposal', () => {
    renderCard({
      note: note({ state: 'dismissed', personId: priyaNair.$id, proposal: proposal({}) }),
      ai: true,
    })

    expect(screen.queryByText('AI proposes')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Fill out with AI' })).not.toBeInTheDocument()
  })

  it('N-y: the degenerate person case (D-M10-16 §3) reads "AI proposes {Section}" alone, no dangling arrow', () => {
    // summary overridden to drop its own '→' (the default fixture's parse-summary copy) so the
    // absence check below targets only the who→section line, not an unrelated arrow elsewhere on
    // the strip.
    renderCard({
      note: note({
        state: 'pending', personId: 'gone-id',
        proposal: proposal({ sectionTitle: 'Work', summary: 'Recognized a note' }),
      }),
      ai: true,
    })

    expect(screen.getByText('Work')).toBeInTheDocument()
    expect(screen.queryByText(/→/)).not.toBeInTheDocument()
  })

  it('N-z: the button calls onApplyProposal exactly once, disables while pending, and shows the returned { error } without changing the note', async () => {
    const user = userEvent.setup()
    let resolveFn: (result: { error: string } | void) => void = () => {}
    const onApplyProposal = vi.fn(() => new Promise<{ error: string } | void>((resolve) => { resolveFn = resolve }))
    renderCard({
      note: note({ state: 'pending', personId: priyaNair.$id, proposal: proposal({}) }),
      ai: true,
      onApplyProposal,
    })

    const button = screen.getByRole('button', { name: 'Fill out with AI' })
    await user.click(button)

    expect(onApplyProposal).toHaveBeenCalledTimes(1)
    expect(button).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Mark as processed' })).toBeDisabled()

    await user.click(button)
    expect(onApplyProposal).toHaveBeenCalledTimes(1)

    resolveFn({ error: 'Could not apply this proposal. Please try again.' })
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not apply this proposal. Please try again.')
    expect(screen.getByRole('button', { name: 'Fill out with AI' })).not.toBeDisabled()
    expect(screen.queryByText(/✓ Filed/)).not.toBeInTheDocument()
  })

  it('N-aa: a successful apply does not locally flip the note to filed — the card only ever renders from the note prop it was given', async () => {
    const user = userEvent.setup()
    const onApplyProposal = vi.fn().mockResolvedValue(undefined)
    renderCard({
      note: note({ state: 'pending', personId: priyaNair.$id, proposal: proposal({}) }),
      ai: true,
      onApplyProposal,
    })

    await user.click(screen.getByRole('button', { name: 'Fill out with AI' }))

    expect(onApplyProposal).toHaveBeenCalledTimes(1)
    // The caller (CaptureView) never re-rendered this card with a new note, so if NoteCard patched
    // its own copy of `note` locally on success, the strip/button would vanish or the filed copy
    // would appear here even though nothing upstream changed. Neither happens: the card is still
    // showing the exact same pending-with-proposal affordance it was given.
    expect(screen.getByRole('button', { name: 'Fill out with AI' })).toBeInTheDocument()
    expect(screen.getByText('AI proposes')).toBeInTheDocument()
    expect(screen.queryByText(/✓ Filed/)).not.toBeInTheDocument()
  })

  it('N-ab: the strip is inert — rendering a card with a proposal calls onApplyProposal on nobody, not even on mount', () => {
    const onApplyProposal = vi.fn().mockResolvedValue(undefined)
    renderCard({
      note: note({ state: 'pending', personId: priyaNair.$id, proposal: proposal({}) }),
      ai: true,
      onApplyProposal,
    })

    expect(onApplyProposal).not.toHaveBeenCalled()
  })

  it('N-ac: the strip never renders the proposal\'s value, label, key or sectionId', () => {
    renderCard({
      note: note({ state: 'pending', personId: priyaNair.$id, proposal: proposal({}) }),
      ai: true,
    })

    expect(screen.queryByText(/DISTINCTIVE_VALUE_ZZZ/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Distinctive Label/)).not.toBeInTheDocument()
    expect(screen.queryByText(/distinctive-key/)).not.toBeInTheDocument()
    expect(screen.queryByText(/sec-distinctive-id/)).not.toBeInTheDocument()
  })
})

describe('NoteCard — the widened \'filed\' copy, all four cases (D-M10-2, D-M10-16 §2)', () => {
  it('N-ad: person known + section known renders "✓ Filed to {Person} · {Section}"', () => {
    renderCard({
      note: note({
        state: 'filed', personId: priyaNair.$id, proposal: proposal({ sectionTitle: 'Work' }),
      }),
    })

    expect(screen.getByText('✓ Filed to Priya Nair · Work')).toBeInTheDocument()
  })

  it('N-ae: person \'\' + section known renders "✓ Filed · {Section}"', () => {
    renderCard({
      note: note({
        state: 'filed', personId: 'gone-id', proposal: proposal({ sectionTitle: 'Work' }),
      }),
    })

    expect(screen.getByText('✓ Filed · Work')).toBeInTheDocument()
    expect(screen.queryByText(/Filed to/)).not.toBeInTheDocument()
  })

  it('N-af: person known + section \'\' renders "✓ Filed to {Person}" (M9\'s copy — a filed row with a null proposal)', () => {
    renderCard({
      note: note({ state: 'filed', personId: priyaNair.$id, proposal: null }),
    })

    expect(screen.getByText('✓ Filed to Priya Nair')).toBeInTheDocument()
  })

  it('N-ag: person \'\' + section \'\' renders "✓ Filed" alone', () => {
    renderCard({
      note: note({ state: 'filed', personId: 'gone-id', proposal: null }),
    })

    expect(screen.getByText('✓ Filed')).toBeInTheDocument()
  })

  it('N-ah: no degenerate case ever prints a dangling middle dot (U+00B7) with nothing after it', () => {
    const { container: withPerson } = renderCard({
      note: note({ state: 'filed', personId: priyaNair.$id, proposal: null }),
    })
    expect(withPerson.textContent).not.toContain('·')

    const { container: withNeither } = renderCard({
      note: note({ state: 'filed', personId: 'gone-id', proposal: null }),
    })
    expect(withNeither.textContent).not.toContain('·')
  })
})
