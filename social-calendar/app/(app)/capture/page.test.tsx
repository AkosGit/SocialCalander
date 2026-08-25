import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  getCaptureData, createCaptureNote, setCaptureNoteState, assignCaptureNote, setAiEnabled,
} from '@/app/(app)/actions'
import { useScopeStore } from '@/src/state/scopeStore'
import { EVERYONE } from '@/src/domain/scope'
import type { CaptureNoteDoc, PersonDoc } from '@/src/data/schema'

// M9 T8: CapturePage's MECHANICS — scaffolded like map/page.test.tsx and tasks/page.test.tsx.
// Unlike map/page.test.tsx (which mocks MapCanvas for jsdom's WebGL gap), this file mocks nothing
// but @/app/(app)/actions: the real CaptureView + CaptureBar + NoteCard + src/domain/capture.ts all
// run. This file proves the PAGE's own wiring — the loading/error branches, load-once, the scope
// subscription without a refetch, and each of the four actions arriving at the right prop — not
// the milestone's Rule #7 cross-task-boundary journey, which lives in its own file,
// src/capture/capture.composition.test.tsx, per the brief's division of labour.

vi.mock('@/app/(app)/actions', () => ({
  getCaptureData: vi.fn(),
  createCaptureNote: vi.fn(),
  setCaptureNoteState: vi.fn(),
  assignCaptureNote: vi.fn(),
  setAiEnabled: vi.fn(),
  // M10 T6 (D-M10-16 §4 amendment): page.tsx now passes this at the CaptureView call site
  // (onApplyNote={applyAiProposal}) — required here purely so the mock factory's shape matches the
  // real module's, or CapturePage's render throws accessing an export this factory doesn't define.
  // No test below drives it: none of this file's fixtures give a note a proposal, so "Fill out with
  // AI" never renders here. That gesture's own coverage lives in CaptureView.test.tsx (V-z/V-aa/
  // V-ab/V-ac) and capture.composition.test.tsx, per this file's own docstring on division of labour.
  applyAiProposal: vi.fn(),
}))

import CapturePage from './page'

const mockedGetCaptureData = vi.mocked(getCaptureData)
const mockedCreateCaptureNote = vi.mocked(createCaptureNote)
const mockedSetCaptureNoteState = vi.mocked(setCaptureNoteState)
const mockedAssignCaptureNote = vi.mocked(assignCaptureNote)
const mockedSetAiEnabled = vi.mocked(setAiEnabled)

// Spread over a complete PersonDoc/CaptureNoteDoc (map/page.test.tsx:40-46's pattern) so a schema
// field added later is a compile error here, not a silent `undefined` in a fixture.
function person(overrides: Partial<PersonDoc> & { $id: string }): PersonDoc {
  return {
    name: 'Person', circleId: 'c0', city: '', country: '', hue: 0,
    cadence: { every: 1, unit: 'months' }, lastContactAt: '', addr: '', lat: null, lng: null,
    bday: '', tz: null, archived: false, snoozedUntil: '', updatedAt: '', ...overrides,
  }
}

function note(overrides: Partial<CaptureNoteDoc> & { $id: string }): CaptureNoteDoc {
  return {
    text: 'A captured thought', personId: '', state: 'pending', source: 'text',
    durationSec: 0, capturedAt: '2026-07-12T00:00:00.000Z', proposal: null,
    updatedAt: '2026-07-12T00:00:00.000Z',
    ...overrides,
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

// The AI banner bolds the state word, splitting the sentence across sibling text nodes —
// CaptureView.test.tsx's getByFullText helper, reused verbatim here for P-d.
function getByFullText(text: string) {
  return screen.getByText((_, element) => element?.textContent === text)
}

describe('capture page wire (T8)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useScopeStore.setState({ scope: EVERYONE })
  })

  it('P-a: shows Loading… before getCaptureData resolves, then renders the real CaptureView; getCaptureData was called exactly once', async () => {
    const { promise, resolve } = deferred<{ notes: CaptureNoteDoc[]; people: PersonDoc[]; ai: boolean }>()
    mockedGetCaptureData.mockReturnValue(promise)

    render(<CapturePage />)
    expect(screen.getByText('Loading…')).toBeInTheDocument()

    resolve({ notes: [], people: [], ai: false })
    expect(await screen.findByRole('heading', { name: 'Capture' })).toBeInTheDocument()
    expect(mockedGetCaptureData).toHaveBeenCalledTimes(1)
  })

  it('P-b: renders a role=alert fatal branch with the verbatim message and no Capture heading', async () => {
    mockedGetCaptureData.mockResolvedValue({ error: 'Could not load your capture inbox. Please try again.' })

    render(<CapturePage />)

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load your capture inbox. Please try again.')
    expect(screen.queryByRole('heading', { name: 'Capture' })).not.toBeInTheDocument()
  })

  it('P-c: a scope change after mount drops the unmatched note client-side, and triggers no second getCaptureData', async () => {
    const priya = person({ $id: 'priya', name: 'Priya Nair' })
    const assigned = note({ $id: 'n1', personId: 'priya', text: 'Priya note' })
    const unmatched = note({ $id: 'n2', personId: '', text: 'Unmatched note' })
    mockedGetCaptureData.mockResolvedValue({ notes: [assigned, unmatched], people: [priya], ai: false })

    render(<CapturePage />)
    await screen.findByRole('heading', { name: 'Capture' })
    expect(screen.getByText(/Priya note/)).toBeInTheDocument()
    expect(screen.getByText(/Unmatched note/)).toBeInTheDocument()

    useScopeStore.setState({ scope: { kind: 'person', id: 'priya', name: 'Priya Nair' } })

    await waitFor(() => expect(screen.queryByText(/Unmatched note/)).not.toBeInTheDocument())
    expect(screen.getByText(/Priya note/)).toBeInTheDocument()
    expect(mockedGetCaptureData).toHaveBeenCalledTimes(1)
  })

  it('P-d: the loaded ai reaches the banner (both states), and the toggle calls the real setAiEnabled and applies the server value', async () => {
    const user = userEvent.setup()

    // Half 1 — loaded.ai reaches CaptureView's initial banner state BEFORE any toggle. This half
    // is the one that actually discriminates a hard-coded `ai={false}` on the page: CaptureView
    // seeds `ai` into local state exactly ONCE at mount (useState(propAi), never resynced — its own
    // "Seeded ONCE" comment) and the toggle handler never re-reads the prop afterward, so a test
    // that only ever loads `ai: false` cannot tell the real prop apart from a hard-coded `false`.
    mockedGetCaptureData.mockResolvedValue({ notes: [], people: [], ai: true })
    const first = render(<CapturePage />)
    await screen.findByRole('heading', { name: 'Capture' })
    expect(getByFullText(
      'AI auto-filing is on — proposals are never applied without your approval. Sensitive sections are excluded.',
    )).toBeInTheDocument()
    first.unmount()

    // Half 2 — the toggle wire: loads ai: false, clicks the toggle, and asserts the SERVER's
    // returned value (not the toggled argument) is what the banner applies.
    //
    // m8 / residual M9-T8-N1: this half used to resolve { ai: true } against a loaded `ai: false`,
    // where `setAi(res.ai)` and `setAi(!ai)` BOTH produce true — so the assertion could not detect
    // the behaviour the title names, and mutating CaptureView to `setAi(!ai)` kept P-d green. It now
    // resolves { ai: FALSE } to a `true` argument, the one combination where the two diverge: the
    // banner must stay off. (No coverage is lost — CaptureView's own V-o pins the same property at
    // the view level; the point here is that the PAGE's assertion sees it too.)
    vi.clearAllMocks()
    mockedGetCaptureData.mockResolvedValue({ notes: [], people: [], ai: false })
    mockedSetAiEnabled.mockResolvedValue({ ai: false })

    render(<CapturePage />)
    await screen.findByRole('heading', { name: 'Capture' })
    expect(getByFullText('AI auto-filing is off — notes stay in the inbox for manual filing.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Turn on AI autofilling' }))

    expect(mockedSetAiEnabled).toHaveBeenCalledTimes(1)
    expect(mockedSetAiEnabled).toHaveBeenCalledWith(true)
    // The server refused the change, so the banner stays exactly where it was — button label and
    // sentence both. `setAi(!ai)` would have flipped both of these to the "on" copy.
    expect(await screen.findByRole('button', { name: 'Turn on AI autofilling' })).toBeInTheDocument()
    expect(getByFullText('AI auto-filing is off — notes stay in the inbox for manual filing.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Turn off AI autofilling' })).not.toBeInTheDocument()

    // Half 3 — and the banner really does follow the server UP as well, so half 2 is not passing
    // merely because nothing ever changes: a second click, this time answered { ai: true }.
    mockedSetAiEnabled.mockResolvedValue({ ai: true })
    await user.click(screen.getByRole('button', { name: 'Turn on AI autofilling' }))

    expect(mockedSetAiEnabled).toHaveBeenCalledTimes(2)
    expect(await screen.findByRole('button', { name: 'Turn off AI autofilling' })).toBeInTheDocument()
    expect(getByFullText(
      'AI auto-filing is on — proposals are never applied without your approval. Sensitive sections are excluded.',
    )).toBeInTheDocument()
  })

  it('P-e: capturing text calls createCaptureNote once with the exact input, matched against the loaded people', async () => {
    const user = userEvent.setup()
    const felix = person({ $id: 'felix', name: 'Felix Brandt' })
    mockedGetCaptureData.mockResolvedValue({ notes: [], people: [felix], ai: false })
    mockedCreateCaptureNote.mockResolvedValue({
      note: note({ $id: 'srv-1', text: 'Felix said hi', personId: felix.$id }),
    })

    render(<CapturePage />)
    await screen.findByRole('heading', { name: 'Capture' })

    await user.type(screen.getByLabelText('Quick capture'), 'Felix said hi')
    await user.click(screen.getByRole('button', { name: 'Capture' }))

    expect(mockedCreateCaptureNote).toHaveBeenCalledTimes(1)
    const arg = mockedCreateCaptureNote.mock.calls[0][0]
    expect(arg).toEqual({
      text: 'Felix said hi', personId: felix.$id, state: 'pending', source: 'text', durationSec: 0,
      proposal: null,
    })
    expect(arg).not.toHaveProperty('capturedAt')
  })

  it('P-f: Mark as processed calls setCaptureNoteState once with the note id and \'processed\'', async () => {
    const user = userEvent.setup()
    const priya = person({ $id: 'priya', name: 'Priya Nair' })
    const pending = note({ $id: 'n1', personId: 'priya', state: 'pending' })
    mockedGetCaptureData.mockResolvedValue({ notes: [pending], people: [priya], ai: false })
    mockedSetCaptureNoteState.mockResolvedValue({ ok: true })

    render(<CapturePage />)
    await screen.findByRole('heading', { name: 'Capture' })

    await user.click(screen.getByRole('button', { name: 'Mark as processed' }))

    expect(mockedSetCaptureNoteState).toHaveBeenCalledTimes(1)
    expect(mockedSetCaptureNoteState).toHaveBeenCalledWith('n1', 'processed')
  })

  it('P-g: choosing a person from the picker calls assignCaptureNote once with the note id and the chosen person id', async () => {
    const user = userEvent.setup()
    const priya = person({ $id: 'priya', name: 'Priya Nair' })
    const tomas = person({ $id: 'tomas', name: 'Tomas Rehak' })
    const unassigned = note({ $id: 'n1', personId: '', text: 'Buy hiking boots', state: 'pending' })
    mockedGetCaptureData.mockResolvedValue({ notes: [unassigned], people: [priya, tomas], ai: false })
    mockedAssignCaptureNote.mockResolvedValue({ ok: true })

    render(<CapturePage />)
    await screen.findByRole('heading', { name: 'Capture' })

    const picker = screen.getByRole('combobox', { name: 'Assign a person' }) as HTMLSelectElement
    await user.selectOptions(picker, tomas.$id)

    expect(mockedAssignCaptureNote).toHaveBeenCalledTimes(1)
    expect(mockedAssignCaptureNote).toHaveBeenCalledWith('n1', tomas.$id)
  })
})
