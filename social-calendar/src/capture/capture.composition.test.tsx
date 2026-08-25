import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, act, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import CapturePage from '@/app/(app)/capture/page'
import {
  getCaptureData, createCaptureNote, setCaptureNoteState, assignCaptureNote, setAiEnabled,
  applyAiProposal,
} from '@/app/(app)/actions'
import { requestProposal } from '@/src/data/aiProposeClient'
import { useScopeStore } from '@/src/state/scopeStore'
import { EVERYONE } from '@/src/domain/scope'
import type { AiProposal, CaptureNoteDoc, PersonDoc } from '@/src/data/schema'

// M9 T8 — the milestone's one required cross-task-boundary composition test (Rule #7), mirroring
// the house pattern set by src/map/map.composition.test.tsx and
// src/shell/logInteraction.composition.test.tsx. Every PIECE of the capture feature is correct in
// isolation: src/domain/capture.ts's own tests prove matchPerson/inboxScopeFilter/pendingCount/
// inboxHeader; NoteCard.test.tsx proves the D15 picker's option set and dispatch against
// HAND-PASSED props; CaptureView.test.tsx proves the scope-disappearance confirmation against a
// HAND-PASSED `scope` prop; app/(app)/capture/page.test.tsx proves the page's OWN mechanics
// (loading/error, load-once, the four action injections) with each of P-e/P-f/P-g driving exactly
// ONE action-prop pair per test. What NONE of those isolation suites proves is the WIRE across all
// of it AT ONCE, through the REAL useScopeStore: the real page's loader, the real CaptureView, the
// real CaptureBar, the real NoteCard and the real src/domain/capture.ts, in one continuous
// interaction with no reload.
//
// C-a is D15's full journey end to end. Its novelty is NOT "the first test where the picker fires"
// — the T8 brief claimed that by mis-citing residual M9-T3-N1, and it was never true: NoteCard's
// N-g and CaptureView's V-n both fire the picker on a real selection against hand-passed props, and
// M9-T3-N1's actual (narrowed) subject is that nothing ran the real 9-person SEED data through
// matchPerson, which `seed.test.ts`'s own `demo seed × matchPerson cross-check` now does. Do not
// trust a stale header and delete N-g/V-n as redundant — they are this file's isolation floor.
// What C-a alone proves is the PATH: one continuous interaction, no reload, in which the real
// scopeStore feeds the real page's loader, the real CaptureView, the real CaptureBar, the real
// NoteCard and the real src/domain/capture.ts — and in which a note is created, then assigned, then
// triaged, so T4's three action boundaries are crossed IN SEQUENCE against the same row and the
// header count that T1 computes has to survive all three. No isolation suite carries a chain.
//
// C-b is D-M9-3's scope-disappearance rule flowing through the REAL store: CaptureView.test.tsx's
// V-q/V-t prove the identical behaviour only against a hand-passed `scope` prop, never against
// `useScopeStore.setState` reaching this page's subscription and back down into CaptureView.
//
// M10 T7 (D-M10-8, D-M10-17, D-M10-10 Reachability): @/app/(app)/actions AND
// @/src/data/aiProposeClient are the only two mocked modules — the propose transport is its own
// module precisely so CaptureView takes it as an injected callback (D-M10-17 §4) the same way it
// already takes every action; faking it here is the "only the action/transport boundary faked"
// rule extended to the one new boundary T7 adds. C-c/C-d below are the Rule #7 walk of D-M10-10's
// Reachability section end to end: the real page, the real CaptureView, the real CaptureBar, the
// real NoteCard, the real src/domain/capture.ts and the real useScopeStore, with T4's route and
// T3's Gemini adapter both faked out here exactly as D-M10-8/D-M10-14 hand them to CaptureView —
// this file does not re-prove buildProposalRequest/validateProposal/the route's gate ladder (T1/T4
// each have their own gated suites); it proves the WIRE reaches them at all, in the exact click
// order D-M10-10 states, and that D15's "never guess" composes with D9's "never file without
// approval" the way the roadmap's own User Test requires.
//
// There is no WebGL problem here (the way MapCanvas has one), so nothing else stands in for a real
// surface.

vi.mock('@/app/(app)/actions', () => ({
  getCaptureData: vi.fn(),
  createCaptureNote: vi.fn(),
  setCaptureNoteState: vi.fn(),
  assignCaptureNote: vi.fn(),
  setAiEnabled: vi.fn(),
  applyAiProposal: vi.fn(),
}))

vi.mock('@/src/data/aiProposeClient', () => ({
  requestProposal: vi.fn(),
}))

const mockedGetCaptureData = vi.mocked(getCaptureData)
const mockedCreateCaptureNote = vi.mocked(createCaptureNote)
const mockedSetCaptureNoteState = vi.mocked(setCaptureNoteState)
const mockedAssignCaptureNote = vi.mocked(assignCaptureNote)
const mockedSetAiEnabled = vi.mocked(setAiEnabled)
const mockedApplyAiProposal = vi.mocked(applyAiProposal)
const mockedRequestProposal = vi.mocked(requestProposal)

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

// M10 T7: the one AiProposal fixture this file needs — D-M10-10's Reachability section names
// "Personal Info" and "New job → Loop Studio" verbatim (step 4), so this mirrors that exactly
// rather than inventing different copy.
function proposal(overrides: Partial<AiProposal> = {}): AiProposal {
  return {
    sectionId: 'sec-personal-info', sectionTitle: 'Personal Info', label: 'Employer', key: 'Employer',
    value: 'Loop Studio', summary: 'New job → Loop Studio', ...overrides,
  }
}

// D-M9-6's real seed shape: two people sharing the first name Priya, plus one unrelated person.
const priyaNair = person({ $id: 'priya-nair', name: 'Priya Nair' })
const priyaRaman = person({ $id: 'priya-raman', name: 'Priya Raman' })
const felixBrandt = person({ $id: 'felix-brandt', name: 'Felix Brandt' })

// The AI banner bolds the state word, splitting the sentence across sibling text nodes —
// CaptureView.test.tsx's own getByFullText helper, reused verbatim here (this file's C-c needs it
// for the exact same reason).
function getByFullText(text: string) {
  return screen.getByText((_, element) => element?.textContent === text)
}

beforeEach(() => {
  vi.clearAllMocks()
  useScopeStore.setState({ scope: EVERYONE })
})

describe('Capture inbox — end-to-end wire (Rule #7 composition)', () => {
  it('C-a: an ambiguous capture is never guessed, the Which one? picker fires on selection, and processing it drops the header count', async () => {
    const user = userEvent.setup()
    mockedGetCaptureData.mockResolvedValue({
      notes: [], people: [priyaNair, priyaRaman, felixBrandt], ai: false,
    })
    const savedNote = note({ $id: 'srv-1', text: 'Priya got a raise', personId: '' })
    mockedCreateCaptureNote.mockResolvedValue({ note: savedNote })
    mockedAssignCaptureNote.mockResolvedValue({ ok: true })
    mockedSetCaptureNoteState.mockResolvedValue({ ok: true })

    render(<CapturePage />)
    await screen.findByRole('heading', { name: 'Capture' })

    // 1. Type + Capture.
    await user.type(screen.getByLabelText('Quick capture'), 'Priya got a raise')
    await user.click(screen.getByRole('button', { name: 'Capture' }))

    // 2. D15: the ambiguous match is never guessed — createCaptureNote sees personId ''.
    expect(mockedCreateCaptureNote).toHaveBeenCalledWith({
      text: 'Priya got a raise', personId: '', state: 'pending', source: 'text', durationSec: 0,
      proposal: null,
    })

    // 3. The note appears in the inbox, quoted.
    expect(await screen.findByText(/Priya got a raise/)).toBeInTheDocument()
    expect(screen.getByText('Inbox · 1 to file')).toBeInTheDocument()

    // 4. Its card offers the Which one? picker with exactly the two Priyas, nothing pre-selected.
    const picker = screen.getByRole('combobox', { name: 'Which one?' }) as HTMLSelectElement
    const optionTexts = Array.from(picker.options).map((o) => o.textContent)
    expect(optionTexts).toEqual(['Which one?', 'Priya Nair', 'Priya Raman'])
    expect(picker.value).toBe('')

    // 5. Choose Priya Raman.
    await user.selectOptions(picker, priyaRaman.$id)
    expect(mockedAssignCaptureNote).toHaveBeenCalledTimes(1)
    expect(mockedAssignCaptureNote).toHaveBeenCalledWith(savedNote.$id, priyaRaman.$id)

    // 6. The card now shows Priya Raman, and the picker is GONE — not merely "the name is present"
    //    (M9-T7's I1 lesson: the option text sits in the DOM either way while the picker still
    //    renders, so both halves are required to tell "assigned" from "still offering the pick").
    expect(await screen.findByText('Priya Raman')).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Which one?' })).not.toBeInTheDocument()

    // 7. Mark as processed.
    await user.click(screen.getByRole('button', { name: 'Mark as processed' }))
    expect(mockedSetCaptureNoteState).toHaveBeenCalledWith(savedNote.$id, 'processed')
    expect(await screen.findByText('✓ Marked as processed')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Mark as processed' })).not.toBeInTheDocument()
    expect(screen.getByText('Inbox · 0 to file')).toBeInTheDocument()
  })

  it('C-b: a capture under a person scope that matches nobody disappears from view with the confirmation shown; widening to Everyone recovers it', async () => {
    const user = userEvent.setup()
    useScopeStore.setState({ scope: { kind: 'person', id: priyaNair.$id, name: priyaNair.name } })
    mockedGetCaptureData.mockResolvedValue({ notes: [], people: [priyaNair], ai: false })
    mockedCreateCaptureNote.mockResolvedValue({
      note: note({ $id: 'srv-2', text: 'Nobody claims this one', personId: '' }),
    })

    render(<CapturePage />)
    await screen.findByRole('heading', { name: 'Capture' })

    await user.type(screen.getByLabelText('Quick capture'), 'Nobody claims this one')
    await user.click(screen.getByRole('button', { name: 'Capture' }))

    expect(await screen.findByText(
      'Saved to the inbox without a person — switch to Everyone to file it.',
    )).toBeInTheDocument()
    expect(screen.queryByText(/Nobody claims this one/)).not.toBeInTheDocument()

    // Widen scope through the REAL store — exactly what ScopeBar does — not a hand-passed prop.
    await act(async () => {
      useScopeStore.setState({ scope: EVERYONE })
    })

    expect(await screen.findByText(/Nobody claims this one/)).toBeInTheDocument()
    expect(screen.queryByText(/Saved to the inbox without a person/)).not.toBeInTheDocument()
  })
})

// M10 T7 — the milestone's reachability proof. Walks D-M10-10's Reachability section step by
// step, through the real page, the real CaptureView, the real CaptureBar, the real NoteCard, the
// real src/domain/capture.ts and the real useScopeStore, with only the propose transport
// (requestProposal) and the apply action (applyAiProposal) faked — the same two boundaries
// D-M10-17 §4 and D-M10-16 §4 already name as injected callbacks. T1 (aiFiling.ts), T3 (the Gemini
// adapter) and T4 (the route's gate ladder) each have their own gated/isolated suites; this file
// does not re-prove any of them — it proves the WIRE reaches the boundary at the right moments, in
// the right order, and nowhere else.
describe('Capture inbox — the AI filing reachability walk (Rule #7 composition, D-M10-8/D-M10-10/D-M10-17)', () => {
  it('C-c: AI off -> on: an ambiguous capture is never guessed and proposes nothing; picking Priya Nair fires the propose call exactly once; Fill out with AI shows the server-filed line', async () => {
    const user = userEvent.setup()
    mockedGetCaptureData.mockResolvedValue({
      notes: [], people: [priyaNair, priyaRaman, felixBrandt], ai: false,
    })
    mockedSetAiEnabled.mockResolvedValue({ ai: true })
    const savedNote = note({ $id: 'srv-ai-1', text: 'Priya moved to Loop Studio', personId: '' })
    mockedCreateCaptureNote.mockResolvedValue({ note: savedNote })
    mockedAssignCaptureNote.mockResolvedValue({ ok: true })
    const proposedNote: CaptureNoteDoc = {
      ...savedNote, personId: priyaNair.$id, proposal: proposal({}),
    }
    mockedRequestProposal.mockResolvedValue({ note: proposedNote })
    // N7 (whole-branch review, was M4/T7 review): this fixture used to also swap `text` to a
    // deliberately different string, on the theory that only a genuinely different value could
    // prove the card rendered the SERVER's row rather than a local merge of just `state`. That made
    // this test's own step 4 assert something the real app never does — filing a proposal never
    // touches the note's `text` — so a reader walking D-M10-10's Reachability section against this
    // test would conclude the captured text disappears on filing, which is false. The
    // full-row-vs-partial-merge discrimination is CaptureView.test.tsx's V-z, which drives the same
    // production `runNoteWrite`/`handleApplyProposal` path directly against hand-passed props and
    // already owns exactly this proof (with its own, correctly-labelled, deliberately-unrealistic
    // fixture) — C-c does not need to re-derive it. This fixture now changes only `state`, matching
    // what `applyAiProposal` actually writes.
    const filedNote: CaptureNoteDoc = { ...proposedNote, state: 'filed' }
    mockedApplyAiProposal.mockResolvedValue({
      note: filedNote,
      section: {
        $id: 'sec-personal-info', personId: priyaNair.$id, title: 'Personal Info', description: '',
        sensitive: false, order: 0,
        inputs: [{ type: 'fields', label: 'Personal Info', value: [{ k: 'Employer', v: 'Loop Studio' }] }],
        updatedAt: '2026-07-30T09:00:00.000Z',
      },
    })

    render(<CapturePage />)
    await screen.findByRole('heading', { name: 'Capture' })

    // 1. AI off -> the banner reads the off copy.
    expect(getByFullText(
      'AI auto-filing is off — notes stay in the inbox for manual filing.',
    )).toBeInTheDocument()

    // Click "Turn on AI autofilling" -> the on copy.
    await user.click(screen.getByRole('button', { name: 'Turn on AI autofilling' }))
    expect(await screen.findByRole('button', { name: 'Turn off AI autofilling' })).toBeInTheDocument()
    expect(getByFullText(
      'AI auto-filing is on — proposals are never applied without your approval. '
      + 'Sensitive sections are excluded.',
    )).toBeInTheDocument()

    // 2. Capture "Priya moved to Loop Studio" where TWO people are named Priya -> the note appears
    // unmatched, with a "Which one?" picker and NO strip — nothing was guessed, so nothing was
    // proposed (D15 and D9 composing).
    await user.type(screen.getByLabelText('Quick capture'), 'Priya moved to Loop Studio')
    await user.click(screen.getByRole('button', { name: 'Capture' }))

    expect(mockedCreateCaptureNote).toHaveBeenCalledWith(expect.objectContaining({ personId: '' }))
    expect(await screen.findByText(/Priya moved to Loop Studio/)).toBeInTheDocument()
    const picker = screen.getByRole('combobox', { name: 'Which one?' }) as HTMLSelectElement
    const optionTexts = Array.from(picker.options).map((o) => o.textContent)
    expect(optionTexts).toEqual(['Which one?', 'Priya Nair', 'Priya Raman'])
    expect(screen.queryByText('AI proposes')).not.toBeInTheDocument()
    expect(mockedRequestProposal).not.toHaveBeenCalled()

    // 3. Pick Priya Nair -> the propose call fires ONCE with that note's id -> the strip appears
    // reading "AI proposes Priya Nair -> Personal Info" with the summary.
    await user.selectOptions(picker, priyaNair.$id)
    expect(mockedAssignCaptureNote).toHaveBeenCalledWith(savedNote.$id, priyaNair.$id)
    await waitFor(() => expect(mockedRequestProposal).toHaveBeenCalledTimes(1))
    expect(mockedRequestProposal).toHaveBeenCalledWith(savedNote.$id)
    expect(await screen.findByText('AI proposes')).toBeInTheDocument()
    expect(screen.getByText('Priya Nair → Personal Info')).toBeInTheDocument()
    expect(screen.getByText('New job → Loop Studio')).toBeInTheDocument()

    // 4. Click "Fill out with AI" -> the card renders "✓ Filed to Priya Nair · Personal Info" —
    // D-M10-10's Reachability step 5, walked literally. Filing never touches the note's own text
    // (N7, whole-branch review), so the captured line stays on screen rather than disappearing.
    await user.click(screen.getByRole('button', { name: 'Fill out with AI' }))
    expect(mockedApplyAiProposal).toHaveBeenCalledWith(savedNote.$id)
    expect(await screen.findByText('✓ Filed to Priya Nair · Personal Info')).toBeInTheDocument()
    expect(screen.getByText(/Priya moved to Loop Studio/)).toBeInTheDocument()
  })

  it('C-d: a note that already carries a proposal keeps it across an AI off/on cycle, and toggling AI back on never re-bills a propose call (closes T6 residual M10-T6-N2, D-M10-17 §5)', async () => {
    const user = userEvent.setup()
    const alreadyProposed = note({
      $id: 'n1', text: 'Priya moved to Loop Studio', personId: priyaNair.$id, state: 'pending',
      proposal: proposal({}),
    })
    // M1 (T7 review): a SECOND note, eligible for a propose call under all three of
    // maybeProposeFor's own clauses (ai true once toggled back on, personId set, proposal null) —
    // present so `mockedRequestProposal.not.toHaveBeenCalled()` below has REACH against a sweep
    // that bypasses the trigger helper on toggle-on (e.g. a hand-rolled
    // `notes.filter(n => n.proposal === null).forEach(n => onProposeFiling(n.$id))`), not just a
    // TOTAL that happens to hold because the only note in the fixture was already proposed. It does
    // NOT give reach against a sweep that goes THROUGH maybeProposeFor itself — that helper reads
    // `ai` from the render that defined it, which is still `false` at the moment any "off -> on"
    // toggle's continuation runs (D-M10-17 §2's own consequence, M3), so a sweep routed through the
    // real helper is blocked by that closure regardless of which notes exist. M3 is ruled not a
    // defect and is not to be re-checked here; this fixture addition targets the realistic bypass
    // shape, not that one.
    const unproposedButEligible = note({
      $id: 'n2', text: 'Felix sent the deck', personId: felixBrandt.$id, state: 'pending', proposal: null,
    })
    mockedGetCaptureData.mockResolvedValue({
      notes: [alreadyProposed, unproposedButEligible], people: [priyaNair, felixBrandt], ai: true,
    })
    mockedSetAiEnabled
      .mockResolvedValueOnce({ ai: false })
      .mockResolvedValueOnce({ ai: true })

    render(<CapturePage />)
    await screen.findByRole('heading', { name: 'Capture' })

    // Starts on, with the strip and button already showing from the STORED proposal.
    expect(screen.getByText('AI proposes')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Fill out with AI' })).toBeInTheDocument()

    // Toggle AI off -> strip and button both disappear.
    await user.click(screen.getByRole('button', { name: 'Turn off AI autofilling' }))
    expect(await screen.findByRole('button', { name: 'Turn on AI autofilling' })).toBeInTheDocument()
    expect(screen.queryByText('AI proposes')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Fill out with AI' })).not.toBeInTheDocument()

    // Toggle AI back on -> the strip returns FROM THE STORED PROPOSAL, and onProposeFiling/
    // requestProposal was NEVER called — a second call here would re-bill Gemini per note, against
    // D-M10-1's "one call per note per lifetime".
    await user.click(screen.getByRole('button', { name: 'Turn on AI autofilling' }))
    expect(await screen.findByText('AI proposes')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Fill out with AI' })).toBeInTheDocument()
    expect(mockedRequestProposal).not.toHaveBeenCalled()
  })
})
