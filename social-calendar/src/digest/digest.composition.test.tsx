import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DigestView, type DigestViewProps } from './DigestView'
import { digestSubtitle } from '@/src/domain/digest'
import { useRefreshStore } from '@/src/state/refreshStore'
import type {
  PersonDoc, SectionDoc, TaskDoc, CaptureNoteDoc, SettingsDoc, InteractionDoc, AiProposal,
} from '@/src/data/schema'

// M11 T7 — the milestone's one required cross-task-boundary composition test (Rule #7), mirroring
// the house pattern set by src/map/map.composition.test.tsx and
// src/shell/logInteraction.composition.test.tsx. Every PIECE of the digest (T2's domain, T3's
// actions, T4-T6's cards) is already proven correct in isolation. What none of those isolation
// suites can prove is the WIRE across all of them AT ONCE, in the shape §12 describes: real data
// flowing through the real DigestConfig/WeekCard/LifeCard/FallingBehindCard/StillOpenCard and the
// real src/domain/digest.ts, with only the four injected server-action callbacks stubbed — no
// reload, no intermediate mock standing in for anything the milestone built.
//
// Nothing here is mocked except the four action props DigestView itself requires as callbacks
// (onSetConfig/onMarkContacted/onSnooze/onToggleThread) — the same boundary MapView's Rule #7 test
// stubs at (onSetPersonAddress).

function person(overrides: Partial<PersonDoc> & { $id: string }): PersonDoc {
  return {
    name: 'Person', circleId: 'c0', city: '', country: '', hue: 0,
    cadence: { every: 1, unit: 'months' }, lastContactAt: '2026-01-09T00:00:00.000Z',
    addr: '', lat: null, lng: null, bday: '', tz: null, archived: false,
    snoozedUntil: '', updatedAt: '', ...overrides,
  }
}

function section(overrides: Partial<SectionDoc> & { $id: string }): SectionDoc {
  return {
    personId: 'p0', title: 'Section', description: '', sensitive: false, order: 0,
    inputs: [], updatedAt: '', ...overrides,
  }
}

function proposal(overrides: Partial<AiProposal> = {}): AiProposal {
  return {
    sectionId: 'sec-work', sectionTitle: 'Work', label: 'Employer', key: '',
    value: 'Loop Studio', summary: 'Started at Loop Studio', ...overrides,
  }
}

function note(overrides: Partial<CaptureNoteDoc> & { $id: string }): CaptureNoteDoc {
  return {
    text: 'text', personId: 'felix', state: 'filed', source: 'text', durationSec: 0,
    capturedAt: '2026-01-01T00:00:00.000Z', proposal: proposal(),
    updatedAt: '2026-01-09T00:00:00.000Z', ...overrides,
  }
}

function task(overrides: Partial<TaskDoc> & { $id: string }): TaskDoc {
  return {
    personId: '', listId: '', title: 'Thread', desc: '', date: '',
    looseEnd: true, done: false, order: 0, updatedAt: '', ...overrides,
  }
}

// Fixed local "now": Sat 10 Jan 2026. weekDates' window is [2026-01-10, 2026-01-17] inclusive.
const NOW = new Date(2026, 0, 10, 10, 0, 0)

function fixtureSettings(overrides: Partial<SettingsDoc> = {}): SettingsDoc {
  return {
    $id: 'settings-1', appLock: false, e2eSync: false, hideSensitive: false, ai: false,
    userTimezone: '', digestDay: 'Sunday', digestTime: '18:00',
    digestDates: true, digestOverdue: true, digestLife: true, digestThreads: true,
    ...overrides,
  }
}

// Two overdue people (cadence every 1 month = 30 days) — Tomas is the MORE overdue of the two, so
// fallingBehind's own "days since contact, descending" order puts him first.
const tomas = person({ $id: 'tomas', name: 'Tomas', lastContactAt: '2025-10-01T00:00:00.000Z' })
const dario = person({ $id: 'dario', name: 'Dario', lastContactAt: '2025-12-01T00:00:00.000Z' })
// A non-sensitive dated section (Lena) and a SENSITIVE one (Priya) — different people, both with
// a dated input landing inside the window — D-M11-1/D-M11-2's proof fixture.
const lena = person({ $id: 'lena', name: 'Lena' })
const priya = person({ $id: 'priya', name: 'Priya' })
// The filed capture note's subject.
const felix = person({ $id: 'felix', name: 'Felix' })

const secLena = section({
  $id: 'sec-lena', personId: 'lena', sensitive: false,
  inputs: [{ type: 'date', label: 'Gallery opening', value: '2026-01-12', recurring: false }],
})
const secPriyaHealth = section({
  $id: 'sec-priya-health', personId: 'priya', sensitive: true,
  inputs: [{ type: 'date', label: 'Specialist appointment', value: '2026-01-14', recurring: false }],
})

const felixNote = note({ $id: 'n-felix' })
const thread = task({ $id: 'thread-1', personId: 'tomas', title: 'Send Lena the book link', done: false })

function renderView(overrides: Partial<DigestViewProps> = {}) {
  const props: DigestViewProps = {
    people: [tomas, dario, lena, priya, felix],
    sections: [secLena, secPriyaHealth],
    tasks: [thread],
    notes: [felixNote],
    settings: fixtureSettings(),
    now: NOW,
    onSetConfig: vi.fn(),
    onMarkContacted: vi.fn(),
    onSnooze: vi.fn(),
    onToggleThread: vi.fn(),
    ...overrides,
  }
  return render(<DigestView {...props} />)
}

// Scopes a query to one ⏳ row: the <b>{name}</b> element's grandparent is the per-row container
// (FallingBehindCard.tsx: <div key={personId}><div>{name/detail}</div>{buttons-or-confirmation}</div>),
// which React keeps as the SAME DOM node across the row's own re-renders (stable `key`), so
// re-querying after a click still finds the swapped confirmation/label inside it.
function overdueRow(name: string): HTMLElement {
  const label = screen.getByText(name)
  const row = label.closest('div')?.parentElement
  if (!row) throw new Error(`row for "${name}" not found`)
  return row
}

describe('Digest view — end-to-end wire (Rule #7 composition)', () => {
  beforeEach(() => {
    useRefreshStore.setState({ logNonce: 0 })
  })

  it('renders the subtitle from the real digestSubtitle(settings)', () => {
    const settings = fixtureSettings({ digestDay: 'Saturday', digestTime: '09:00' })
    renderView({ settings })
    expect(screen.getByText(digestSubtitle(settings))).toBeInTheDocument()
  })

  it.each([true, false])(
    'the sensitive in-window date is absent from 🎂 This week while the non-sensitive one is present, under hideSensitive=%s (D-M11-1/D-M11-2, through the real weekDates)',
    (hideSensitive) => {
      renderView({ settings: fixtureSettings({ hideSensitive }) })
      expect(screen.getByText('Lena — Gallery opening')).toBeInTheDocument()
      expect(screen.queryByText(/Specialist appointment/)).not.toBeInTheDocument()
    },
  )

  it('clicking the 🎂 Dates toggle chip calls the real onSetConfig, and once it resolves the WeekCard unmounts (config <-> gating wire)', async () => {
    const user = userEvent.setup()
    const onSetConfig = vi.fn().mockResolvedValue({ settings: fixtureSettings({ digestDates: false }) })
    renderView({ onSetConfig })

    expect(screen.getByRole('heading', { name: /This week/ })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '🎂 Dates' }))

    expect(onSetConfig).toHaveBeenCalledWith({ digestDates: false })
    await waitFor(() => expect(screen.queryByRole('heading', { name: /This week/ })).not.toBeInTheDocument())
  })

  it('Mark contacted on the first overdue row (Tomas): onMarkContacted(personId), the row stays pinned with the confirmation, and logNonce increments (bumpLog, D-M11-6)', async () => {
    const user = userEvent.setup()
    const entry: InteractionDoc = {
      $id: 'i-1', personId: 'tomas', type: 'Message', note: 'Quick check-in — logged from the digest.',
      at: '2026-01-10T00:00:00.000Z', updatedAt: '',
    }
    const onMarkContacted = vi.fn().mockResolvedValue({ entry })
    renderView({ onMarkContacted })

    await user.click(within(overdueRow('Tomas')).getByRole('button', { name: '✓ Mark contacted' }))

    expect(onMarkContacted).toHaveBeenCalledWith('tomas')
    expect(await screen.findByText('✓ Logged just now — cadence reset')).toBeInTheDocument()
    // Still on screen, still named — the row was never removed from the list.
    expect(screen.getByText('Tomas')).toBeInTheDocument()
    // Dario's row is untouched, still active with both its own buttons.
    expect(within(overdueRow('Dario')).getByRole('button', { name: 'Snooze 1w' })).toBeInTheDocument()
    expect(useRefreshStore.getState().logNonce).toBe(1)
  })

  it('Snooze 1w on the other overdue row (Dario): onSnooze(personId), the row shows the label formatted from the RETURNED person, and logNonce stays unchanged (D-M11-5)', async () => {
    const user = userEvent.setup()
    const onSnooze = vi.fn().mockResolvedValue({ person: { ...dario, snoozedUntil: '2026-01-17' } })
    renderView({ onSnooze })

    await user.click(within(overdueRow('Dario')).getByRole('button', { name: 'Snooze 1w' }))

    expect(onSnooze).toHaveBeenCalledWith('dario')
    expect(await screen.findByText('Snoozed until Jan 17')).toBeInTheDocument()
    expect(useRefreshStore.getState().logNonce).toBe(0)
  })

  it('toggling the ◷ Still open thread calls onToggleThread(id, !done) and strikes it through (optimistic)', async () => {
    const user = userEvent.setup()
    const onToggleThread = vi.fn().mockResolvedValue({ ok: true as const })
    renderView({ onToggleThread })

    const btn = screen.getByRole('button', { name: 'Send Lena the book link' })
    expect(btn).toHaveAttribute('aria-pressed', 'false')

    await user.click(btn)

    expect(onToggleThread).toHaveBeenCalledWith('thread-1', true)
    expect(btn).toHaveAttribute('aria-pressed', 'true')
  })
})
