import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CaptureView, type CaptureViewProps } from './CaptureView'
import type { AiProposal, CaptureNoteDoc, PersonDoc, SectionDoc } from '@/src/data/schema'
import type { Scope } from '@/src/domain/scope'

// M9 T7: the capture inbox's composition point (§10, D-M9-3/4/5/8). CaptureView is the ONLY place
// matchPerson runs at capture time, the ONLY place inboxScopeFilter is called, and the ONLY view
// that owns the AI banner. src/capture/** carries no coverage gate, so every oracle below is
// behavioural, not coverage-chasing — see the report for the seven hand-verified mutation proofs.
// CaptureBar and NoteCard are rendered for REAL (never mocked): the point of this file is the
// composition, not the leaf components' own behaviour (already covered by their own test files).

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

// M10 T6 (D-M10-1, D-M10-16): fixtures for the apply gesture.
function proposal(overrides: Partial<AiProposal> = {}): AiProposal {
  return {
    sectionId: 'sec-1', sectionTitle: 'Work', label: 'Company', key: '',
    value: 'Loop Studio', summary: 'New job → Loop Studio', ...overrides,
  }
}

function section(overrides: Partial<SectionDoc> = {}): SectionDoc {
  return {
    $id: 'sec-1', personId: priyaNair.$id, title: 'Work', description: '', sensitive: false,
    order: 0, inputs: [], updatedAt: '2026-07-30T09:00:00.000Z', ...overrides,
  }
}

// D15 pair + the two other fixtures the brief names. 'Felix Brandt' matches the demo seed
// (seed.ts:112) rather than inventing a new surname. 'Will Smith' is deliberately kept OUT of
// PEOPLE and spread in by hand only by the tests that need it (V-h and V-s, the two voice-note
// cases), so it can never contaminate matchPerson results elsewhere.
const priyaNair = person({ $id: 'priya-nair', name: 'Priya Nair' })
const priyaRaman = person({ $id: 'priya-raman', name: 'Priya Raman' })
const felixBrandt = person({ $id: 'felix-brandt', name: 'Felix Brandt' })
const tomasRehak = person({ $id: 'tomas-rehak', name: 'Tomas Rehak' })
const willSmith = person({ $id: 'will-smith', name: 'Will Smith' })

const PEOPLE = [priyaNair, priyaRaman, felixBrandt, tomasRehak]
const EVERYONE: Scope = { kind: 'everyone' }

function renderView(overrides: Partial<CaptureViewProps> = {}) {
  const onCreateNote = overrides.onCreateNote ?? vi.fn()
  const onSetNoteState = overrides.onSetNoteState ?? vi.fn()
  const onAssignNote = overrides.onAssignNote ?? vi.fn()
  const onSetAi = overrides.onSetAi ?? vi.fn()
  const onApplyNote = overrides.onApplyNote ?? vi.fn()
  const onProposeFiling = overrides.onProposeFiling ?? vi.fn()
  const utils = render(
    <CaptureView
      notes={overrides.notes ?? []}
      people={overrides.people ?? PEOPLE}
      ai={overrides.ai ?? false}
      scope={overrides.scope ?? EVERYONE}
      onCreateNote={onCreateNote}
      onSetNoteState={onSetNoteState}
      onAssignNote={onAssignNote}
      onSetAi={onSetAi}
      onApplyNote={onApplyNote}
      onProposeFiling={onProposeFiling}
      now={overrides.now}
    />,
  )
  return { ...utils, onCreateNote, onSetNoteState, onAssignNote, onSetAi, onApplyNote, onProposeFiling }
}

// The AI banner bolds the state word, which splits the sentence across sibling text nodes —
// getByText's default matcher only concatenates an element's OWN direct text-node children (per
// dom-testing-library's getNodeText), so it never sees "off"/"on" inside the nested <b>. This
// helper instead compares the element's full recursive textContent, which is the documented
// dom-testing-library escape hatch for text split by markup (T6 hit the identical trap with the
// note text's curly quotes — NoteCard.test.tsx's comment on N-a).
function getByFullText(text: string) {
  return screen.getByText((_, element) => element?.textContent === text)
}

describe('CaptureView — the shell', () => {
  it('V-a: renders the heading, purpose line, quick capture, the off-state AI banner, and the header count', () => {
    renderView({
      notes: [
        note({ $id: 'n1', personId: priyaNair.$id, capturedAt: '2026-07-10T00:00:00.000Z' }),
        note({ $id: 'n2', personId: priyaNair.$id, capturedAt: '2026-07-11T00:00:00.000Z' }),
      ],
      ai: false,
    })

    expect(screen.getByRole('heading', { name: 'Capture' })).toBeInTheDocument()
    expect(screen.getByText(
      'Jot a loose thought now, file it to a profile later — no need to pick a person first. '
      + 'Press C anywhere · L logs an interaction.',
    )).toBeInTheDocument()
    expect(screen.getByText('Quick capture')).toBeInTheDocument()
    expect(screen.getByLabelText('Quick capture')).toBeInTheDocument()
    expect(getByFullText('AI auto-filing is off — notes stay in the inbox for manual filing.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Turn on AI autofilling' })).toBeInTheDocument()
    expect(screen.getByText('Inbox · 2 to file')).toBeInTheDocument()
  })
})

describe('D-M10-2: the create-path narrowing reaches CaptureViewProps.onCreateNote', () => {
  // M10 T5 / D-M10-15 §5: the second of the narrowing's three type-only edits (the first is
  // createCaptureNote's own parameter, app/(app)/actions.ts; the third is submitCapture's, both
  // ends of this file's own props). This is a compile-time-only guarantee — every existing call
  // site already passes the literal 'pending', so no runtime assertion here could ever observe a
  // widened parameter type (the call sites' BEHAVIOUR would not change if the type were widened
  // back, only what the compiler accepts would). The oracle that actually fails on a widening is
  // `tsc --noEmit` (DoD gate 3): the line below only compiles today because onCreateNote's
  // parameter is narrowed to state: 'pending'. Widen it back to CaptureNoteState and 'filed' below
  // stops being a type error, the `@ts-expect-error` directive becomes "unused", and `tsc --noEmit`
  // fails on this line — see the report's mutation-check §8.
  it('type-pins onCreateNote to state: "pending" only — a "filed" call must not compile', () => {
    const onCreateNote: CaptureViewProps['onCreateNote'] = vi.fn()
    // @ts-expect-error — onCreateNote's parameter is narrowed to the literal 'pending'; the wider CaptureNoteState union (which includes 'filed') must be rejected here.
    void onCreateNote({ text: 'x', personId: '', state: 'filed', source: 'text', durationSec: 0, proposal: null })
    expect(onCreateNote).toBeDefined()
  })
})

describe('CaptureView — the header count', () => {
  it('V-b: counts pending only, and only within the current scope', () => {
    const notes = [
      note({ $id: 'n1', personId: priyaNair.$id, state: 'pending' }),
      note({ $id: 'n2', personId: priyaNair.$id, state: 'processed' }),
      note({ $id: 'n3', personId: felixBrandt.$id, state: 'pending' }),
    ]
    // M6 (T7 review): the two renders share a document unless unmounted between them. The two
    // header strings happen to differ, so the query stays unique either way today — but a
    // regression making them equal would surface as an opaque "multiple elements" error instead
    // of the intended assertion failure. Unmount between renders, as V-m/V-q already do.
    const first = renderView({ notes, scope: EVERYONE })
    expect(screen.getByText('Inbox · 2 to file')).toBeInTheDocument()
    first.unmount()

    renderView({ notes, scope: { kind: 'person', id: priyaNair.$id, name: priyaNair.name } })
    expect(screen.getByText('Inbox · 1 to file')).toBeInTheDocument()
  })
})

describe('CaptureView — ordering, dismissal, and scope come from inboxScopeFilter', () => {
  it('V-c: notes render newest-capturedAt first; a dismissed note is not rendered under everyone', () => {
    const notes = [
      note({ $id: 'older', text: 'Older note', capturedAt: '2026-07-10T00:00:00.000Z', personId: priyaNair.$id }),
      note({ $id: 'newer', text: 'Newer note', capturedAt: '2026-07-12T00:00:00.000Z', personId: priyaNair.$id }),
      note({ $id: 'gone', text: 'Dismissed note text', state: 'dismissed', personId: priyaNair.$id }),
    ]
    const { container } = renderView({ notes, scope: EVERYONE })

    expect(screen.getByText(/Newer note/)).toBeInTheDocument()
    expect(screen.getByText(/Older note/)).toBeInTheDocument()
    expect(screen.queryByText(/Dismissed note text/)).not.toBeInTheDocument()
    expect(container.textContent!.indexOf('Newer note')).toBeLessThan(container.textContent!.indexOf('Older note'))
  })

  it('V-d: under a person scope, an unmatched note is not listed (D-M9-3)', () => {
    const notes = [note({ $id: 'unmatched', text: 'Nobody claims this one', personId: '' })]
    renderView({ notes, scope: { kind: 'person', id: priyaNair.$id, name: priyaNair.name } })

    expect(screen.queryByText(/Nobody claims this one/)).not.toBeInTheDocument()
  })
})

describe('CaptureView — capture resolves the person exactly once, never guessing', () => {
  it('V-e: a matched capture resolves the person and omits capturedAt from the create input', async () => {
    const user = userEvent.setup()
    const onCreateNote = vi.fn().mockResolvedValue({
      note: note({ $id: 'srv-1', text: 'Felix sent the deck', personId: felixBrandt.$id }),
    })
    renderView({ onCreateNote })

    const input = screen.getByLabelText('Quick capture') as HTMLInputElement
    await user.type(input, 'Felix sent the deck')
    await user.click(screen.getByRole('button', { name: 'Capture' }))

    expect(onCreateNote).toHaveBeenCalledTimes(1)
    const arg = onCreateNote.mock.calls[0][0]
    expect(arg).toEqual({
      text: 'Felix sent the deck', personId: felixBrandt.$id, state: 'pending', source: 'text', durationSec: 0,
      proposal: null,
    })
    expect(arg).not.toHaveProperty('capturedAt')

    // M1 (T7 review): V-j already pins the FAILURE direction (the bar keeps the typed text) — this
    // pins the unpinned success direction, that CaptureBar's input actually clears once
    // submitCapture resolves void (not merely truthy-but-error-shaped; see the M1 mutation proof).
    await waitFor(() => expect(input.value).toBe(''))
  })

  it('V-f: an ambiguous match never guesses — personId is written as \'\'', async () => {
    const user = userEvent.setup()
    const onCreateNote = vi.fn().mockResolvedValue({ note: note({ $id: 'srv-2', text: 'Priya got a raise', personId: '' }) })
    renderView({ onCreateNote })

    await user.type(screen.getByLabelText('Quick capture'), 'Priya got a raise')
    await user.click(screen.getByRole('button', { name: 'Capture' }))

    expect(onCreateNote).toHaveBeenCalledTimes(1)
    expect(onCreateNote).toHaveBeenCalledWith(expect.objectContaining({ personId: '' }))
  })

  it('V-g: an unmatched capture writes personId \'\'', async () => {
    const user = userEvent.setup()
    const onCreateNote = vi.fn().mockResolvedValue({ note: note({ $id: 'srv-3', text: 'Alex said hi', personId: '' }) })
    renderView({ onCreateNote })

    await user.type(screen.getByLabelText('Quick capture'), 'Alex said hi')
    await user.click(screen.getByRole('button', { name: 'Capture' }))

    expect(onCreateNote).toHaveBeenCalledTimes(1)
    expect(onCreateNote).toHaveBeenCalledWith(expect.objectContaining({ personId: '' }))
  })

  it('V-h: the voice placeholder is never matched — personId is \'\' even with Will Smith present', async () => {
    let t = 0
    const now = () => t
    const onCreateNote = vi.fn().mockResolvedValue({ note: note({ $id: 'srv-4', source: 'voice' }) })
    renderView({ people: [...PEOPLE, willSmith], onCreateNote, now })

    fireEvent.click(screen.getByRole('button', { name: 'Voice note' }))
    t = 5000

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Stop recording' }))
    })

    expect(onCreateNote).toHaveBeenCalledTimes(1)
    expect(onCreateNote).toHaveBeenCalledWith({
      text: 'Voice note — transcript will land here.',
      personId: '',
      state: 'pending',
      source: 'voice',
      durationSec: 5,
      proposal: null,
    })
  })
})

describe('CaptureView — a voice note never gets the candidate-matching picker (I3, D-M9-5 amendment)', () => {
  it('V-s: recording and stopping a voice capture with Will Smith on the account offers Assign a person, not Which one?', async () => {
    let t = 0
    const now = () => t
    const onCreateNote = vi.fn().mockResolvedValue({
      note: note({
        $id: 'srv-voice', text: 'Voice note — transcript will land here.', personId: '',
        source: 'voice', durationSec: 5,
      }),
    })
    renderView({ people: [...PEOPLE, willSmith], onCreateNote, now })

    fireEvent.click(screen.getByRole('button', { name: 'Voice note' }))
    t = 5000

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Stop recording' }))
    })

    expect(await screen.findByRole('combobox', { name: 'Assign a person' })).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Which one?' })).not.toBeInTheDocument()
  })
})

describe('CaptureView — optimistic capture with rollback', () => {
  it('V-i: the captured text appears optimistically, then is reconciled with the returned note', async () => {
    const user = userEvent.setup()
    let resolveCreate: (res: { note: CaptureNoteDoc }) => void = () => {}
    const onCreateNote = vi.fn(() => new Promise<{ note: CaptureNoteDoc }>((resolve) => { resolveCreate = resolve }))
    renderView({ onCreateNote })

    await user.type(screen.getByLabelText('Quick capture'), 'A brand new thought')
    await user.click(screen.getByRole('button', { name: 'Capture' }))

    expect(screen.getByText(/A brand new thought/)).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Mark as processed' })).toHaveLength(1)

    await act(async () => {
      resolveCreate({ note: note({ $id: 'srv-real', text: 'Totally different server text', personId: '' }) })
    })

    expect(screen.getByText(/Totally different server text/)).toBeInTheDocument()
    expect(screen.queryByText(/A brand new thought/)).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Mark as processed' })).toHaveLength(1)
  })

  it('V-j: a failed capture rolls back the optimistic note; the bar keeps the typed text and shows the error', async () => {
    const user = userEvent.setup()
    const onCreateNote = vi.fn().mockResolvedValue({ error: 'Could not save this note. Please try again.' })
    renderView({ onCreateNote })

    const input = screen.getByLabelText('Quick capture') as HTMLInputElement
    await user.type(input, 'A note that will fail')
    await user.click(screen.getByRole('button', { name: 'Capture' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save this note. Please try again.')
    expect(screen.queryByText(/A note that will fail/)).not.toBeInTheDocument()
    expect(input.value).toBe('A note that will fail')
  })
})

describe('CaptureView — a rejected promise falls back to the belt-and-braces message (M2)', () => {
  // Actions never throw by contract (Rule #8), but the try/catch belt-and-braces around each
  // await exists for a genuinely rejected promise (a dropped connection). All four catch blocks
  // (submitCapture's, the shared runNoteWrite's — covering both handleSetState and handleAssign
  // since M3's fold — and handleToggleAi's) were entirely uncovered before this wave; each test
  // below drives one with mockRejectedValue and asserts the exact fallback copy.
  it('V-u: a rejected onCreateNote rolls back the optimistic note and shows the capture fallback message', async () => {
    const user = userEvent.setup()
    const onCreateNote = vi.fn().mockRejectedValue(new Error('network down'))
    renderView({ onCreateNote })

    await user.type(screen.getByLabelText('Quick capture'), 'A note the network drops')
    await user.click(screen.getByRole('button', { name: 'Capture' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save this note. Please try again.')
    expect(screen.queryByText(/A note the network drops/)).not.toBeInTheDocument()
  })

  it('V-v: a rejected onSetNoteState shows the triage fallback message and leaves the note pending (the shared write-protocol catch)', async () => {
    const user = userEvent.setup()
    const onSetNoteState = vi.fn().mockRejectedValue(new Error('network down'))
    renderView({
      notes: [note({ $id: 'n1', personId: priyaNair.$id, state: 'pending' })],
      onSetNoteState,
    })

    await user.click(screen.getByRole('button', { name: 'Mark as processed' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not update this note. Please try again.')
    expect(screen.queryByText('✓ Marked as processed')).not.toBeInTheDocument()
  })

  it('V-w: a rejected onSetAi shows the AI-toggle fallback message and leaves the banner in its previous state', async () => {
    const user = userEvent.setup()
    const onSetAi = vi.fn().mockRejectedValue(new Error('network down'))
    renderView({ ai: false, onSetAi })

    await user.click(screen.getByRole('button', { name: 'Turn on AI autofilling' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not change this setting. Please try again.')
    expect(screen.getByRole('button', { name: 'Turn on AI autofilling' })).toBeInTheDocument()
    expect(getByFullText('AI auto-filing is off — notes stay in the inbox for manual filing.')).toBeInTheDocument()
  })
})

describe('CaptureView — a temp-id note cannot be triaged', () => {
  it('V-k: while a capture is in flight, Mark as processed and the assign picker both guard against the temp id and show the message (I2)', async () => {
    const user = userEvent.setup()
    let resolveCreate: (res: { note: CaptureNoteDoc } | { error: string }) => void = () => {}
    const onCreateNote = vi.fn(() => new Promise<{ note: CaptureNoteDoc } | { error: string }>((resolve) => {
      resolveCreate = resolve
    }))
    const onSetNoteState = vi.fn()
    const onAssignNote = vi.fn()
    renderView({ onCreateNote, onSetNoteState, onAssignNote })

    await user.type(screen.getByLabelText('Quick capture'), 'Still saving this note')
    await user.click(screen.getByRole('button', { name: 'Capture' }))

    expect(screen.getByText(/Still saving this note/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Mark as processed' }))

    expect(onSetNoteState).not.toHaveBeenCalled()
    expect(await screen.findByRole('alert')).toHaveTextContent('Still saving this note — try again in a moment.')

    // I2 (T7 review): handleAssign duplicates handleSetState's pendingIdsRef guard, but nothing
    // drove the assign path against a temp-id note — and it IS reachable: 'Still saving this
    // note' matches nobody in PEOPLE, so the optimistic pending note (personId '') renders the
    // general "Assign a person" picker right alongside the triage buttons.
    const picker = screen.getByRole('combobox', { name: 'Assign a person' }) as HTMLSelectElement
    await user.selectOptions(picker, tomasRehak.$id)

    expect(onAssignNote).not.toHaveBeenCalled()
    expect(await screen.findByRole('alert')).toHaveTextContent('Still saving this note — try again in a moment.')

    await act(async () => {
      resolveCreate({ note: note({ $id: 'srv-5', text: 'Still saving this note', personId: '' }) })
    })
  })
})

describe('CaptureView — triage and assign await the server, then apply', () => {
  it('V-l: Mark as processed calls onSetNoteState once and only applies the new state after it resolves (M7-I1)', async () => {
    const user = userEvent.setup()
    let resolveSetState: (res: { ok: true } | { error: string }) => void = () => {}
    const onSetNoteState = vi.fn(() => new Promise<{ ok: true } | { error: string }>((resolve) => {
      resolveSetState = resolve
    }))
    const notes = [note({ $id: 'n1', personId: priyaNair.$id, state: 'pending' })]
    renderView({ notes, onSetNoteState })

    await user.click(screen.getByRole('button', { name: 'Mark as processed' }))

    expect(onSetNoteState).toHaveBeenCalledTimes(1)
    expect(onSetNoteState).toHaveBeenCalledWith('n1', 'processed')
    expect(screen.queryByText('✓ Marked as processed')).not.toBeInTheDocument()

    await act(async () => {
      resolveSetState({ ok: true })
    })

    expect(screen.getByText('✓ Marked as processed')).toBeInTheDocument()
  })

  it('V-m: dismiss is a soft delete applied only after the write resolves; a failure keeps it listed', async () => {
    const user = userEvent.setup()
    const failingSetState = vi.fn().mockResolvedValue({ error: 'Could not update this note. Please try again.' })
    const first = renderView({
      notes: [note({ $id: 'n1', text: 'Do not lose me', personId: priyaNair.$id, state: 'pending' })],
      onSetNoteState: failingSetState,
    })

    await user.click(screen.getByRole('button', { name: 'Dismiss' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not update this note. Please try again.')
    expect(screen.getByText(/Do not lose me/)).toBeInTheDocument()
    first.unmount()

    const succeedingSetState = vi.fn().mockResolvedValue({ ok: true })
    renderView({
      notes: [note({ $id: 'n2', text: 'Do not lose me either', personId: priyaNair.$id, state: 'pending' })],
      onSetNoteState: succeedingSetState,
    })

    await user.click(screen.getByRole('button', { name: 'Dismiss' }))

    await waitFor(() => expect(screen.queryByText(/Do not lose me either/)).not.toBeInTheDocument())
  })

  it('V-n: choosing from the picker calls onAssignNote once and shows the assigned person after it resolves', async () => {
    const user = userEvent.setup()
    const onAssignNote = vi.fn().mockResolvedValue({ ok: true })
    renderView({
      notes: [note({ $id: 'n1', text: 'Buy new hiking boots', personId: '', state: 'pending' })],
      people: [priyaNair, tomasRehak],
      onAssignNote,
    })

    const picker = screen.getByRole('combobox', { name: 'Assign a person' }) as HTMLSelectElement
    await user.selectOptions(picker, tomasRehak.$id)

    expect(onAssignNote).toHaveBeenCalledTimes(1)
    expect(onAssignNote).toHaveBeenCalledWith('n1', tomasRehak.$id)
    // I1 (T7 review): before the apply, the DOM already contains the option text
    // '<option value="tomas-rehak">Tomas Rehak</option>' inside the still-rendered picker — so a
    // bare getByText('Tomas Rehak') passes whether or not the apply ever ran. Pair the name
    // assertion with the combobox's absence, the same pattern NoteCard.test.tsx:171-172 (N-h) uses
    // for the identical collision.
    expect(await screen.findByText('Tomas Rehak')).toBeInTheDocument()
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })
})

// M10 T6 (D-M10-8, D-M10-15 §1, D-M10-16 §4 amendment): the apply gesture — CaptureView's only new
// wiring, plus page.tsx's one-line `onApplyNote={applyAiProposal}` call site (also T6's, per the
// amendment). The propose triggers are T7's; this block only drives the "Fill out with AI" click
// through onApplyNote and the shared runNoteWrite.
describe('CaptureView — the apply gesture (D-M10-16 §4)', () => {
  it('V-z: clicking "Fill out with AI" calls the injected onApplyNote with the note id, and the list re-renders from the SERVER\'S returned note, not a local guess', async () => {
    const user = userEvent.setup()
    const localNote = note({
      $id: 'n1', text: 'Eva got a new job', personId: priyaNair.$id, state: 'pending',
      proposal: proposal({ sectionTitle: 'Work' }), updatedAt: '2026-07-12T00:00:00.000Z',
    })
    // Deliberately unrealistic on TWO axes at once (the real applyAiProposal action only ever writes
    // 'filed' and never rewrites `text`) — a hand-rolled patch that copies only `state` off the
    // result (`(_, res) => ({ ...n, state: res.note.state })`) would still pass a test that checked
    // state alone, because state IS what should change. Changing `text` too — a field nothing about
    // applying a proposal ever touches — means only a patch that adopts `res.note` WHOLESALE can
    // possibly render it; any partial merge keeps the local text and fails here. Same "totally
    // different server value" technique as V-i/V-n, extended to catch a partial merge, not just a
    // hardcoded literal.
    const serverNote: CaptureNoteDoc = {
      ...localNote, text: 'A completely different note — proving the whole row was replaced',
      state: 'processed', updatedAt: '2026-07-30T09:00:00.000Z',
    }
    const onApplyNote = vi.fn().mockResolvedValue({ note: serverNote, section: section({}) })
    renderView({ notes: [localNote], ai: true, onApplyNote })

    await user.click(screen.getByRole('button', { name: 'Fill out with AI' }))

    expect(onApplyNote).toHaveBeenCalledTimes(1)
    expect(onApplyNote).toHaveBeenCalledWith('n1')
    expect(await screen.findByText('✓ Marked as processed')).toBeInTheDocument()
    expect(screen.getByText(/A completely different note — proving the whole row was replaced/)).toBeInTheDocument()
    expect(screen.queryByText(/Eva got a new job/)).not.toBeInTheDocument()
    expect(screen.queryByText(/✓ Filed/)).not.toBeInTheDocument()
  })

  it('V-aa: an { error } from onApplyNote surfaces on the alert line and leaves the note pending with its proposal intact', async () => {
    const user = userEvent.setup()
    const onApplyNote = vi.fn().mockResolvedValue({
      error: "That section no longer exists, so this proposal can't be applied.",
    })
    renderView({
      notes: [note({ $id: 'n1', personId: priyaNair.$id, state: 'pending', proposal: proposal({}) })],
      ai: true,
      onApplyNote,
    })

    await user.click(screen.getByRole('button', { name: 'Fill out with AI' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      "That section no longer exists, so this proposal can't be applied.",
    )
    expect(screen.getByRole('button', { name: 'Fill out with AI' })).toBeInTheDocument()
    expect(screen.queryByText(/✓ Filed/)).not.toBeInTheDocument()
  })

  it('V-ab: a rejected onApplyNote falls back to the apply fallback message and leaves the note pending (the shared write-protocol catch)', async () => {
    const user = userEvent.setup()
    const onApplyNote = vi.fn().mockRejectedValue(new Error('network down'))
    renderView({
      notes: [note({ $id: 'n1', personId: priyaNair.$id, state: 'pending', proposal: proposal({}) })],
      ai: true,
      onApplyNote,
    })

    await user.click(screen.getByRole('button', { name: 'Fill out with AI' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not apply this proposal. Please try again.')
    expect(screen.queryByText(/✓ Filed/)).not.toBeInTheDocument()
  })

  // D-M10-15 §1 / D-M10-16 §1: with ai false the button and strip are not offered at all — the
  // apply click can never be attempted, so onApplyNote must not be called. This is the same "ai
  // clause" oracle as NoteCard's N-t, exercised through the real composition instead of NoteCard in
  // isolation.
  it('V-ac: with ai false, no "Fill out with AI" button exists to click, and onApplyNote is never called', () => {
    const onApplyNote = vi.fn()
    renderView({
      notes: [note({ $id: 'n1', personId: priyaNair.$id, state: 'pending', proposal: proposal({}) })],
      ai: false,
      onApplyNote,
    })

    expect(screen.queryByRole('button', { name: 'Fill out with AI' })).not.toBeInTheDocument()
    expect(onApplyNote).not.toHaveBeenCalled()
  })

  // I1 (T6 re-review). `CaptureView` holds two AI values: the seed prop (`propAi`, never updated
  // after mount) and the live state `ai` (written by handleToggleAi from the server's response, and
  // what the banner above reads). V-ac only proves the prop is not observable at MOUNT time — with
  // ai:false from the start, nothing has ever rendered, so V-ac cannot tell `ai={ai}` from
  // `ai={propAi}` apart (both are false at mount). This test drives the REAL toggle: mount with
  // ai:true and a proposal so the strip/button are already on screen, then click the toggle so the
  // LIVE `ai` state (not the seed) is what changes — the only way to exercise the D-M10-15 §1
  // contradiction the ruling names ("AI auto-filing is off" over a still-live "Fill out with AI").
  // Both halves are asserted, same as N-t/N-u/N-v/N-w/N-x — an oracle that checked only one could
  // not detect a leak in the other.
  it('V-ad: turning AI off mid-session (the real toggle, not a fresh mount) hides an already-rendered proposal strip and button, in step with the banner', async () => {
    const user = userEvent.setup()
    const onSetAi = vi.fn().mockResolvedValue({ ai: false })
    renderView({
      notes: [note({ $id: 'n1', personId: priyaNair.$id, state: 'pending', proposal: proposal({}) })],
      ai: true,
      onSetAi,
    })

    expect(screen.getByText('AI proposes')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Fill out with AI' })).toBeInTheDocument()
    expect(getByFullText(
      'AI auto-filing is on — proposals are never applied without your approval. Sensitive sections are excluded.',
    )).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Turn off AI autofilling' }))

    expect(await screen.findByRole('button', { name: 'Turn on AI autofilling' })).toBeInTheDocument()
    expect(getByFullText('AI auto-filing is off — notes stay in the inbox for manual filing.')).toBeInTheDocument()
    expect(screen.queryByText('AI proposes')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Fill out with AI' })).not.toBeInTheDocument()
  })
})

describe('CaptureView — the AI banner', () => {
  it('V-o: applies the SERVER\'s returned value, never the toggled argument', async () => {
    const user = userEvent.setup()
    const onSetAi = vi.fn()
      .mockResolvedValueOnce({ ai: false })
      .mockResolvedValueOnce({ ai: true })
    renderView({ ai: false, onSetAi })

    await user.click(screen.getByRole('button', { name: 'Turn on AI autofilling' }))

    expect(onSetAi).toHaveBeenNthCalledWith(1, true)
    expect(await screen.findByRole('button', { name: 'Turn on AI autofilling' })).toBeInTheDocument()
    expect(getByFullText('AI auto-filing is off — notes stay in the inbox for manual filing.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Turn on AI autofilling' }))

    expect(onSetAi).toHaveBeenNthCalledWith(2, true)
    expect(await screen.findByRole('button', { name: 'Turn off AI autofilling' })).toBeInTheDocument()
    expect(getByFullText(
      'AI auto-filing is on — proposals are never applied without your approval. Sensitive sections are excluded.',
    )).toBeInTheDocument()
  })

  it('V-p: a toggle failure shows an alert and leaves the banner in its previous state', async () => {
    const user = userEvent.setup()
    const onSetAi = vi.fn().mockResolvedValue({ error: 'Could not change this setting. Please try again.' })
    renderView({ ai: false, onSetAi })

    await user.click(screen.getByRole('button', { name: 'Turn on AI autofilling' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not change this setting. Please try again.')
    expect(screen.getByRole('button', { name: 'Turn on AI autofilling' })).toBeInTheDocument()
    expect(getByFullText('AI auto-filing is off — notes stay in the inbox for manual filing.')).toBeInTheDocument()
  })
})

describe('CaptureView — the scope-disappearance confirmation (D-M9-3)', () => {
  // M7 (T7 review): the title used to claim "person/circle scope" while only a person scope was
  // ever exercised. Narrowed to match what this test actually drives; V-t below is left free to
  // add a circle case later without this title's claim outrunning it again.
  it('V-q: shows verbatim under a person scope when unmatched; shows nothing under everyone, or when the capture matched (M8)', async () => {
    const user = userEvent.setup()
    const onCreateNote = vi.fn().mockResolvedValue({ note: note({ $id: 'srv-6', text: 'Alex said hi', personId: '' }) })
    const first = renderView({ scope: { kind: 'person', id: priyaNair.$id, name: priyaNair.name }, onCreateNote })

    await user.type(screen.getByLabelText('Quick capture'), 'Alex said hi')
    await user.click(screen.getByRole('button', { name: 'Capture' }))

    expect(await screen.findByText(
      'Saved to the inbox without a person — switch to Everyone to file it.',
    )).toBeInTheDocument()
    first.unmount()

    const onCreateNoteEveryone = vi.fn().mockResolvedValue({
      note: note({ $id: 'srv-7', text: 'Alex said hi again', personId: '' }),
    })
    const second = renderView({ scope: EVERYONE, onCreateNote: onCreateNoteEveryone })

    await user.type(screen.getByLabelText('Quick capture'), 'Alex said hi again')
    await user.click(screen.getByRole('button', { name: 'Capture' }))

    await screen.findByText(/Alex said hi again/)
    // I1: both of D-M9-3's messages end "switch to Everyone …", so matching that fragment asserts
    // the absence of EITHER one — the narrower /Saved to the inbox without a person/ used to pass
    // while the matched-case line was on screen.
    expect(screen.queryByText(/switch to Everyone/)).not.toBeInTheDocument()
    second.unmount()

    // M8: the capture matched the person this view is scoped to, so the note is right there in the
    // list and nothing disappeared. Under the broadened rule (I1) this is the case where
    // inboxScopeFilter answers "it landed" — a fix that reported the confirmation for every matched
    // capture, rather than only the out-of-scope ones, would fail here.
    const onCreateNoteMatched = vi.fn().mockResolvedValue({
      note: note({ $id: 'srv-8', text: 'Felix sent an update', personId: felixBrandt.$id }),
    })
    renderView({
      scope: { kind: 'person', id: felixBrandt.$id, name: felixBrandt.name },
      onCreateNote: onCreateNoteMatched,
    })

    await user.type(screen.getByLabelText('Quick capture'), 'Felix sent an update')
    await user.click(screen.getByRole('button', { name: 'Capture' }))

    await screen.findByText(/Felix sent an update/)
    expect(screen.queryByText(/switch to Everyone/)).not.toBeInTheDocument()
  })

  // I1 (whole-branch review): the route D-M9-3's original enumeration missed. A capture that
  // MATCHES a person outside the current scope disappears exactly as an unmatched one does — the
  // row is written, inboxScopeFilter drops it, the input clears, and before this fix there was no
  // card, no confirmation and no error, so the only honest reading of the screen was "nothing
  // happened".
  it('V-x: a capture matching an out-of-scope person shows the matched confirmation verbatim, naming that person', async () => {
    const user = userEvent.setup()
    const lena = person({ $id: 'lena', name: 'Lena Marchetti' })
    const onCreateNote = vi.fn().mockResolvedValue({
      note: note({
        $id: 'srv-10', text: 'Tomas is training for the marathon', personId: tomasRehak.$id,
      }),
    })
    renderView({
      people: [...PEOPLE, lena],
      scope: { kind: 'person', id: lena.$id, name: lena.name },
      onCreateNote,
    })

    await user.type(screen.getByLabelText('Quick capture'), 'Tomas is training for the marathon')
    await user.click(screen.getByRole('button', { name: 'Capture' }))

    // The write happened, and it was resolved to Tomas — not silently turned into an unmatched note.
    expect(onCreateNote).toHaveBeenCalledWith(expect.objectContaining({ personId: tomasRehak.$id }))
    // D-M9-3's second verbatim message, U+2014 em dash: "see", not "file" — the note is already
    // filed to somebody, so visibility is the only thing the user lacks.
    expect(await screen.findByText(
      'Saved to Tomas Rehak — switch to Everyone to see it.',
    )).toBeInTheDocument()
    // …and the wrong message is NOT the one shown: this note does have a person.
    expect(screen.queryByText(/Saved to the inbox without a person/)).not.toBeInTheDocument()
    // The note itself really is absent from this scoped view — which is what made the old silence
    // unreadable rather than merely terse.
    expect(screen.queryByText(/Tomas is training for the marathon/)).not.toBeInTheDocument()
  })

  // Residual M9-T7-N1, closed by the same condition as I1. M4's render-time clear cannot see this:
  // it fires when the new scope prop arrives, and the in-flight write resolves after that, setting
  // the line all over again.
  it('V-y: a scope change while the create is in flight suppresses the confirmation entirely', async () => {
    const user = userEvent.setup()
    let resolveCreate: (res: { note: CaptureNoteDoc }) => void = () => {}
    const onCreateNote = vi.fn(() => new Promise<{ note: CaptureNoteDoc }>((resolve) => {
      resolveCreate = resolve
    }))
    const scopePerson: Scope = { kind: 'person', id: priyaNair.$id, name: priyaNair.name }
    const view = renderView({ scope: scopePerson, onCreateNote })

    await user.type(screen.getByLabelText('Quick capture'), 'Alex said hi')
    await user.click(screen.getByRole('button', { name: 'Capture' }))

    // Still in flight — the user gives up waiting and widens the scope themselves.
    expect(onCreateNote).toHaveBeenCalledTimes(1)
    view.rerender(
      <CaptureView
        notes={[]}
        people={PEOPLE}
        ai={false}
        scope={EVERYONE}
        onCreateNote={view.onCreateNote}
        onSetNoteState={view.onSetNoteState}
        onAssignNote={view.onAssignNote}
        onSetAi={view.onSetAi}
        onApplyNote={view.onApplyNote}
        onProposeFiling={view.onProposeFiling}
      />,
    )

    await act(async () => {
      resolveCreate({ note: note({ $id: 'srv-11', text: 'Alex said hi', personId: '' }) })
    })

    // The note is visibly listed under Everyone, so "switch to Everyone to file it" would be advice
    // for an action already taken.
    expect(screen.getByText(/Alex said hi/)).toBeInTheDocument()
    expect(screen.queryByText(/switch to Everyone/)).not.toBeInTheDocument()
  })
})

describe('CaptureView — the confirmation clears on scope change (M4)', () => {
  it('V-t: switching to Everyone clears the stale scope-disappearance confirmation', async () => {
    const user = userEvent.setup()
    const onCreateNote = vi.fn().mockResolvedValue({ note: note({ $id: 'srv-9', text: 'Alex again', personId: '' }) })
    const scopePerson: Scope = { kind: 'person', id: priyaNair.$id, name: priyaNair.name }
    const view = renderView({ scope: scopePerson, onCreateNote })

    await user.type(screen.getByLabelText('Quick capture'), 'Alex again')
    await user.click(screen.getByRole('button', { name: 'Capture' }))

    expect(await screen.findByText(
      'Saved to the inbox without a person — switch to Everyone to file it.',
    )).toBeInTheDocument()

    // The parent re-renders CaptureView with a new `scope` prop — exactly what T8's page does
    // when the user changes the scope bar. This is the very action the confirmation's own copy
    // instructs ("switch to Everyone to file it"), so the stale line must not survive it.
    view.rerender(
      <CaptureView
        notes={[]}
        people={PEOPLE}
        ai={false}
        scope={EVERYONE}
        onCreateNote={view.onCreateNote}
        onSetNoteState={view.onSetNoteState}
        onAssignNote={view.onAssignNote}
        onSetAi={view.onSetAi}
        onApplyNote={view.onApplyNote}
        onProposeFiling={view.onProposeFiling}
      />,
    )

    expect(screen.queryByText(/Saved to the inbox without a person/)).not.toBeInTheDocument()
  })
})

describe('CaptureView — the empty state', () => {
  it('V-r: renders verbatim when nothing is in scope', () => {
    renderView({ notes: [] })
    expect(screen.getByText(
      'Nothing here yet. Capture a thought above — you can file it to someone later.',
    )).toBeInTheDocument()
  })
})

// M10 T7 (D-M10-8, D-M10-17). `onProposeFiling` — the propose transport, injected. This block
// proves `maybeProposeFor`'s three-clause trigger, its two call sites, its once-per-note guard, and
// D-M10-17's non-blocking/silent-failure contract, ALL against hand-passed props — the composition
// test (`capture.composition.test.tsx`) is the one file that walks the whole reachability journey
// through the real page; this file's job is the isolation floor for the trigger itself, per this
// file's own header.
describe('CaptureView — the propose trigger (D-M10-8, D-M10-17)', () => {
  it('W-a: with ai false, a matched capture does not call onProposeFiling (the other two clauses hold)', async () => {
    const user = userEvent.setup()
    const onCreateNote = vi.fn().mockResolvedValue({
      note: note({ $id: 'srv-w1', text: 'Felix sent the deck', personId: felixBrandt.$id }),
    })
    const { onProposeFiling } = renderView({ ai: false, onCreateNote })

    await user.type(screen.getByLabelText('Quick capture'), 'Felix sent the deck')
    await user.click(screen.getByRole('button', { name: 'Capture' }))

    await screen.findByText(/Felix sent the deck/)
    expect(onProposeFiling).not.toHaveBeenCalled()
  })

  it('W-a2: with ai false, assigning an unmatched note via the picker does not call onProposeFiling (the other two clauses hold)', async () => {
    const user = userEvent.setup()
    const onAssignNote = vi.fn().mockResolvedValue({ ok: true })
    const { onProposeFiling } = renderView({
      ai: false,
      notes: [note({ $id: 'n1', text: 'Buy hiking boots', personId: '', state: 'pending' })],
      people: [priyaNair, tomasRehak],
      onAssignNote,
    })

    const picker = screen.getByRole('combobox', { name: 'Assign a person' }) as HTMLSelectElement
    await user.selectOptions(picker, tomasRehak.$id)

    await screen.findByText('Tomas Rehak')
    expect(onProposeFiling).not.toHaveBeenCalled()
  })

  it('W-b: with ai true, a capture that stays unmatched (personId \'\') does not call onProposeFiling (the other two clauses hold)', async () => {
    const user = userEvent.setup()
    const onCreateNote = vi.fn().mockResolvedValue({
      note: note({ $id: 'srv-w2', text: 'Priya got a raise', personId: '' }),
    })
    const { onProposeFiling } = renderView({ ai: true, onCreateNote })

    await user.type(screen.getByLabelText('Quick capture'), 'Priya got a raise')
    await user.click(screen.getByRole('button', { name: 'Capture' }))

    await screen.findByText(/Priya got a raise/)
    expect(onProposeFiling).not.toHaveBeenCalled()
    expect(screen.queryByText('AI proposes')).not.toBeInTheDocument()
  })

  it('W-c: with ai true, assigning a note that ALREADY carries a proposal does not call onProposeFiling again (the third clause holds at moment 2 too)', async () => {
    // A note with personId '' but a non-null proposal is not producible through today's own
    // writers (D-M10-14 §4 stores a proposal only once personId is already set) — it is
    // representable, not reachable, exactly the pattern NoteCard's own degenerate cases use
    // (NoteCard.tsx:104-107). It is the sharpest fixture for THIS clause: the other two (ai, the
    // personId the assign is about to set) both hold, so only the proposal clause can be the
    // reason nothing fires.
    const user = userEvent.setup()
    const onAssignNote = vi.fn().mockResolvedValue({ ok: true })
    const { onProposeFiling } = renderView({
      ai: true,
      notes: [note({
        $id: 'n1', text: 'Buy hiking boots', personId: '', state: 'pending', proposal: proposal({}),
      })],
      people: [priyaNair, tomasRehak],
      onAssignNote,
    })

    const picker = screen.getByRole('combobox', { name: 'Assign a person' }) as HTMLSelectElement
    await user.selectOptions(picker, tomasRehak.$id)

    await screen.findByText('Tomas Rehak')
    expect(onProposeFiling).not.toHaveBeenCalled()
  })

  it('W-d: with ai true, a capture that matches a person calls onProposeFiling once with that note\'s id (moment 1), and the strip appears once it resolves', async () => {
    const user = userEvent.setup()
    const savedNote = note({ $id: 'srv-w4', text: 'Felix sent the deck', personId: felixBrandt.$id })
    const onCreateNote = vi.fn().mockResolvedValue({ note: savedNote })
    const proposedNote = { ...savedNote, proposal: proposal({ sectionTitle: 'Personal Info' }) }
    const onProposeFiling = vi.fn().mockResolvedValue({ note: proposedNote })
    renderView({ ai: true, onCreateNote, onProposeFiling })

    await user.type(screen.getByLabelText('Quick capture'), 'Felix sent the deck')
    await user.click(screen.getByRole('button', { name: 'Capture' }))

    await waitFor(() => expect(onProposeFiling).toHaveBeenCalledTimes(1))
    expect(onProposeFiling).toHaveBeenCalledWith(savedNote.$id)
    expect(await screen.findByText('AI proposes')).toBeInTheDocument()
  })

  it('W-f: with ai true, assigning an unmatched note via the picker calls onProposeFiling once with that note\'s id (moment 2), and the strip appears once it resolves', async () => {
    const user = userEvent.setup()
    const onAssignNote = vi.fn().mockResolvedValue({ ok: true })
    const proposedNote = note({
      $id: 'n1', text: 'Buy hiking boots', personId: tomasRehak.$id, state: 'pending',
      proposal: proposal({ sectionTitle: 'Personal Info' }),
    })
    const onProposeFiling = vi.fn().mockResolvedValue({ note: proposedNote })
    renderView({
      ai: true,
      notes: [note({ $id: 'n1', text: 'Buy hiking boots', personId: '', state: 'pending' })],
      people: [priyaNair, tomasRehak],
      onAssignNote,
      onProposeFiling,
    })

    const picker = screen.getByRole('combobox', { name: 'Assign a person' }) as HTMLSelectElement
    await user.selectOptions(picker, tomasRehak.$id)

    await waitFor(() => expect(onProposeFiling).toHaveBeenCalledTimes(1))
    expect(onProposeFiling).toHaveBeenCalledWith('n1')
    expect(await screen.findByText('AI proposes')).toBeInTheDocument()
  })

  it('W-e: the capture gesture does not wait for the propose call — the input clears and the button re-enables while onProposeFiling is still pending (D-M10-17 §1)', async () => {
    const user = userEvent.setup()
    const onCreateNote = vi.fn().mockResolvedValue({
      note: note({ $id: 'srv-w5', text: 'Felix sent the deck', personId: felixBrandt.$id }),
    })
    let resolveProposal: (res: { note: CaptureNoteDoc } | { error: string }) => void = () => {}
    const onProposeFiling = vi.fn(() => new Promise<{ note: CaptureNoteDoc } | { error: string }>((resolve) => {
      resolveProposal = resolve
    }))
    renderView({ ai: true, onCreateNote, onProposeFiling })

    const input = screen.getByLabelText('Quick capture') as HTMLInputElement
    const button = screen.getByRole('button', { name: 'Capture' })
    await user.type(input, 'Felix sent the deck')
    await user.click(button)

    // The capture gesture has already settled — the bar cleared its input (CaptureBar.tsx:61-68) —
    // while onProposeFiling's own promise is STILL pending. An `await` on the propose call inside
    // submitCapture would stall THIS assertion until resolveProposal() below runs (or, with a real
    // transport, up to GEMINI_TIMEOUT_MS).
    await waitFor(() => expect(input.value).toBe(''))
    expect(onProposeFiling).toHaveBeenCalledTimes(1)
    // The button itself is disabled whenever the input is blank REGARDLESS of textPending
    // (CaptureBar.tsx:120: `disabled={text.trim() === '' || textPending}`), so checking it right
    // after the clear can't tell "still pending" apart from "just empty". Typing again is the
    // oracle that actually discriminates: if textPending were still true (an awaited propose call
    // stuck mid-flight), the button would stay disabled even with non-blank text.
    await user.type(input, 'x')
    expect(button).not.toBeDisabled()

    // Let the still-pending promise settle so it doesn't leak into a later test.
    await act(async () => {
      resolveProposal({ note: note({ $id: 'srv-w5', personId: felixBrandt.$id }) })
    })
  })

  it('W-h: a rejected onProposeFiling leaves the captured note committed, with no error line anywhere (D-M10-17 §3)', async () => {
    const user = userEvent.setup()
    const onCreateNote = vi.fn().mockResolvedValue({
      note: note({ $id: 'srv-w8', text: 'Felix sent the deck', personId: felixBrandt.$id }),
    })
    const onProposeFiling = vi.fn().mockRejectedValue(new Error('network down'))
    renderView({ ai: true, onCreateNote, onProposeFiling })

    await user.type(screen.getByLabelText('Quick capture'), 'Felix sent the deck')
    await user.click(screen.getByRole('button', { name: 'Capture' }))

    await screen.findByText(/Felix sent the deck/)
    await waitFor(() => expect(onProposeFiling).toHaveBeenCalledTimes(1))
    // Give the rejected promise's own .catch a turn, then assert its absence stays true.
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
    expect(screen.getByText(/Felix sent the deck/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mark as processed' })).toBeInTheDocument()
  })

  it('W-i: an { error } result from onProposeFiling is swallowed — no strip, no error line, the note stays committed and pending (D-M10-17 §3)', async () => {
    const user = userEvent.setup()
    const onCreateNote = vi.fn().mockResolvedValue({
      note: note({ $id: 'srv-w9', text: 'Felix sent the deck', personId: felixBrandt.$id }),
    })
    const onProposeFiling = vi.fn().mockResolvedValue({ error: 'The model declined.' })
    renderView({ ai: true, onCreateNote, onProposeFiling })

    await user.type(screen.getByLabelText('Quick capture'), 'Felix sent the deck')
    await user.click(screen.getByRole('button', { name: 'Capture' }))

    await screen.findByText(/Felix sent the deck/)
    await waitFor(() => expect(onProposeFiling).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
    expect(screen.queryByText('AI proposes')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mark as processed' })).toBeInTheDocument()
  })

  it('W-g: two overlapping assigns for the same note call onProposeFiling only once, thanks to the in-flight ref guard (D-M10-17 §2)', async () => {
    // Fires two `change` events on the SAME still-enabled <select> before React has committed the
    // first click's `pending` state (raw `fireEvent`, not `userEvent`, and no `await` between them
    // — the point is to reach handleAssign twice before either has finished). Both onAssignNote
    // calls resolve (already-fulfilled mocks), so both handleAssign continuations run — the ref
    // guard is what keeps the SECOND continuation's maybeProposeFor from firing a second time. The
    // synchronous microtask ordering guarantees the first continuation's guard-add happens before
    // the second continuation's guard-check runs.
    const onAssignNote = vi.fn().mockResolvedValue({ ok: true })
    const onProposeFiling = vi.fn().mockResolvedValue({
      note: note({ $id: 'n1', personId: tomasRehak.$id, proposal: proposal({}) }),
    })
    renderView({
      ai: true,
      notes: [note({ $id: 'n1', text: 'Buy hiking boots', personId: '', state: 'pending' })],
      people: [priyaNair, tomasRehak],
      onAssignNote,
      onProposeFiling,
    })

    const picker = screen.getByRole('combobox', { name: 'Assign a person' }) as HTMLSelectElement
    await act(async () => {
      fireEvent.change(picker, { target: { value: tomasRehak.$id } })
      fireEvent.change(picker, { target: { value: tomasRehak.$id } })
    })

    expect(onAssignNote).toHaveBeenCalledTimes(2)
    await waitFor(() => expect(onProposeFiling).toHaveBeenCalledTimes(1))
  })

  it('I1a: "Mark as processed" performed while the propose call is in flight SURVIVES the reconcile — the reconcile does not undo a triage the server already committed (D-M10-17 §2)', async () => {
    // The regression this pins: the reconcile used to replace the WHOLE local row with the
    // server's copy — a copy read up to GEMINI_TIMEOUT_MS before the triage. Narrowing that would
    // still pass this test: none — a reconcile that adopts anything from `res.note` OTHER than
    // `proposal` (including `state`) reverts the triage below and fails at the final assertions.
    const user = userEvent.setup()
    const onCreateNote = vi.fn().mockResolvedValue({
      note: note({ $id: 'srv-i1a', text: 'Felix sent the deck', personId: felixBrandt.$id, state: 'pending' }),
    })
    const onSetNoteState = vi.fn().mockResolvedValue({ ok: true })
    let resolveProposal: (res: { note: CaptureNoteDoc } | { error: string }) => void = () => {}
    const onProposeFiling = vi.fn(() => new Promise<{ note: CaptureNoteDoc } | { error: string }>((resolve) => {
      resolveProposal = resolve
    }))
    renderView({ ai: true, onCreateNote, onSetNoteState, onProposeFiling })

    await user.type(screen.getByLabelText('Quick capture'), 'Felix sent the deck')
    await user.click(screen.getByRole('button', { name: 'Capture' }))

    await screen.findByText(/Felix sent the deck/)
    await waitFor(() => expect(onProposeFiling).toHaveBeenCalledTimes(1))

    // Triage while the propose call is STILL pending (resolveProposal has not been called yet).
    await user.click(screen.getByRole('button', { name: 'Mark as processed' }))
    expect(onSetNoteState).toHaveBeenCalledWith('srv-i1a', 'processed')
    expect(await screen.findByText('✓ Marked as processed')).toBeInTheDocument()
    expect(screen.getByText('Inbox · 0 to file')).toBeInTheDocument()

    // The propose call now resolves with the STALE server copy it read before the triage —
    // state: 'pending', no knowledge of the click that happened after the read.
    await act(async () => {
      resolveProposal({
        note: note({
          $id: 'srv-i1a', text: 'Felix sent the deck', personId: felixBrandt.$id, state: 'pending',
          proposal: proposal({ sectionTitle: 'Personal Info' }),
        }),
      })
    })

    // The triage survives: still dimmed, still reads the processed line, the button stays gone,
    // and the header count stays at the post-triage value — none of it reverted by the stale read.
    expect(screen.getByText('✓ Marked as processed')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Mark as processed' })).not.toBeInTheDocument()
    expect(screen.getByText('Inbox · 0 to file')).toBeInTheDocument()
  })

  it('I1b: a Dismiss performed while the propose call is in flight SURVIVES the reconcile — the dismissed note does not reappear (D-M10-17 §2)', async () => {
    const user = userEvent.setup()
    const onCreateNote = vi.fn().mockResolvedValue({
      note: note({ $id: 'srv-i1b', text: 'Felix sent the deck', personId: felixBrandt.$id, state: 'pending' }),
    })
    const onSetNoteState = vi.fn().mockResolvedValue({ ok: true })
    let resolveProposal: (res: { note: CaptureNoteDoc } | { error: string }) => void = () => {}
    const onProposeFiling = vi.fn(() => new Promise<{ note: CaptureNoteDoc } | { error: string }>((resolve) => {
      resolveProposal = resolve
    }))
    renderView({ ai: true, onCreateNote, onSetNoteState, onProposeFiling })

    await user.type(screen.getByLabelText('Quick capture'), 'Felix sent the deck')
    await user.click(screen.getByRole('button', { name: 'Capture' }))

    await screen.findByText(/Felix sent the deck/)
    await waitFor(() => expect(onProposeFiling).toHaveBeenCalledTimes(1))

    await user.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(onSetNoteState).toHaveBeenCalledWith('srv-i1b', 'dismissed')
    // D-M9-4: dismissed notes drop out of inboxScopeFilter under every scope.
    await waitFor(() => expect(screen.queryByText(/Felix sent the deck/)).not.toBeInTheDocument())

    await act(async () => {
      resolveProposal({
        note: note({
          $id: 'srv-i1b', text: 'Felix sent the deck', personId: felixBrandt.$id, state: 'pending',
          proposal: proposal({ sectionTitle: 'Personal Info' }),
        }),
      })
    })

    // A full-row replace would resurrect state: 'pending' from the stale server copy, and the
    // dismissed note would reappear in the inbox — it must not.
    expect(screen.queryByText(/Felix sent the deck/)).not.toBeInTheDocument()
    expect(screen.getByText('Inbox · 0 to file')).toBeInTheDocument()
  })

  it('I3: the propose reconcile takes ONLY the server\'s proposal — every other field stays the local row\'s own value (neither a full-row replace nor a dropped proposal, D-M10-17 §2)', async () => {
    // Mirrors V-z's own "deliberately unrealistic on two axes" technique (CaptureView.test.tsx's
    // apply-gesture block): the server response differs from the local row on `text` and
    // `updatedAt`, fields the real route never rewrites, precisely so a patch that adopted `res.note`
    // wholesale would show the different text, and a patch that drops the proposal would show no
    // strip. Only a patch that takes `proposal` and nothing else satisfies every assertion below.
    const user = userEvent.setup()
    const savedNote = note({
      $id: 'srv-i3', text: 'Felix sent the deck', personId: felixBrandt.$id, state: 'pending',
      proposal: null, updatedAt: '2026-07-12T00:00:00.000Z',
    })
    const onCreateNote = vi.fn().mockResolvedValue({ note: savedNote })
    const serverResponse: CaptureNoteDoc = {
      ...savedNote,
      text: 'STALE SERVER COPY — must never appear, proving the row was not replaced wholesale',
      updatedAt: '1999-01-01T00:00:00.000Z',
      proposal: proposal({ sectionTitle: 'Employer', summary: 'New job → Loop Studio' }),
    }
    const onProposeFiling = vi.fn().mockResolvedValue({ note: serverResponse })
    renderView({ ai: true, onCreateNote, onProposeFiling })

    await user.type(screen.getByLabelText('Quick capture'), 'Felix sent the deck')
    await user.click(screen.getByRole('button', { name: 'Capture' }))

    await waitFor(() => expect(onProposeFiling).toHaveBeenCalledTimes(1))

    // The proposal came from the server...
    expect(await screen.findByText('AI proposes')).toBeInTheDocument()
    expect(screen.getByText('Felix Brandt → Employer')).toBeInTheDocument()
    expect(screen.getByText('New job → Loop Studio')).toBeInTheDocument()
    // ...but every other field is still the LOCAL row's, not the server's stale/different copy.
    expect(screen.getByText(/Felix sent the deck/)).toBeInTheDocument()
    expect(screen.queryByText(/STALE SERVER COPY/)).not.toBeInTheDocument()
  })

  it('W-j: a FAILED assign does not fire onProposeFiling — the "after handleAssign succeeds" guard (D-M10-8 moment 2, M2)', async () => {
    // Narrowing check: `if (result === undefined)` collapsed to an unconditional call would still
    // pass every OTHER test in this block (they all assign successfully), which is exactly the
    // reviewer's finding — this test exists so a mutation that drops the guard has something to
    // fail against.
    //
    // N4 (whole-branch review): `onProposeFiling` must resolve like the real transport
    // (`{ note } | { error }`), not `undefined` — a bare `vi.fn()` made the guard-dropped mutation
    // fail on an unhandled `TypeError: Cannot read properties of undefined (reading 'then')` inside
    // `maybeProposeFor`, not on this test's own `expect(onProposeFiling).not.toHaveBeenCalled()`.
    const user = userEvent.setup()
    const onAssignNote = vi.fn().mockResolvedValue({ error: 'Could not assign this note. Please try again.' })
    const onProposeFiling = vi.fn().mockResolvedValue({ note: note({ $id: 'n1', personId: tomasRehak.$id }) })
    renderView({
      ai: true,
      notes: [note({ $id: 'n1', text: 'Buy hiking boots', personId: '', state: 'pending' })],
      people: [priyaNair, tomasRehak],
      onAssignNote,
      onProposeFiling,
    })

    const picker = screen.getByRole('combobox', { name: 'Assign a person' }) as HTMLSelectElement
    await user.selectOptions(picker, tomasRehak.$id)

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not assign this note. Please try again.')
    expect(onProposeFiling).not.toHaveBeenCalled()
  })
})
