import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { GlobalShortcuts } from './GlobalShortcuts'
import { LogModalHost } from './LogModalHost'
import ProfilePage from '@/app/(app)/profile/[id]/page'
import { getProfileData, getScopeData, getPersonTimeline, saveLog } from '@/app/(app)/actions'
import { useScopeStore } from '@/src/state/scopeStore'
import { useLogModalStore } from '@/src/state/logModalStore'
import { useRefreshStore } from '@/src/state/refreshStore'
import { EVERYONE } from '@/src/domain/scope'
import { installWorkingLocalStorageIfBroken } from '@/src/test/localStorage'
import { tokens } from '@/src/design/tokens'
import type { CircleDoc, InteractionDoc, PersonDoc, SectionDoc, TaskDoc, GiftDoc, GiftHistoryDoc } from '@/src/data/schema'

// Rule #7 — the milestone's one required cross-task-boundary composition test. Every PIECE of the
// log-interaction feature (T0–T6) is correct in isolation; the defect class this test targets is a
// broken WIRE between them: press L (GlobalShortcuts) → the globally-mounted modal (LogModalHost)
// opens preselected to the scoped person → Save routes to saveLog and bumps the refresh signal →
// the profile page (a separate mount-load surface) refetches and reflects the new interaction and
// the reset cadence clock. It renders the REAL composed tree with an in-memory fake for the server
// actions so the post-bump refetch returns updated data.

// T8: ProfilePage → ProfileView now also renders ThreadsCard, which imports createTask/updateTask
// from this same mocked module — supply them (unused by this test's Timeline-tab path, but the
// same trap ProfileView.edit.test.tsx documents) so the import never resolves to undefined.
vi.mock('@/app/(app)/actions', () => ({
  getProfileData: vi.fn(),
  getScopeData: vi.fn(),
  getPersonTimeline: vi.fn(),
  saveLog: vi.fn(),
  updateSection: vi.fn(),
  deleteSection: vi.fn(),
  createTask: vi.fn(),
  updateTask: vi.fn(),
}))

const PERSON_ID = 'p-lena'
vi.mock('next/navigation', () => ({
  useParams: () => ({ id: PERSON_ID }),
  useRouter: () => ({ push: vi.fn() }),
  // T7: ProfilePage now also reads `?section` via useSearchParams — absent here, so
  // focusSectionId resolves to undefined (no behavioural change for this composition test).
  useSearchParams: () => ({ get: () => null }),
}))

// ProfileView → SectionCards persist open/closed state to localStorage (D10).
installWorkingLocalStorageIfBroken()

const circles: CircleDoc[] = [{ $id: 'family', name: 'Family', order: 0 }]

function toRgb(hex: string): string {
  const n = parseInt(hex.replace('#', ''), 16)
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`
}

function makeState() {
  const person: PersonDoc = {
    $id: PERSON_ID, name: 'Lena Marchetti', circleId: 'family', city: 'Berlin', country: 'Germany',
    hue: 210, cadence: { every: 2, unit: 'weeks' }, // 14-day interval
    lastContactAt: '2020-01-01T00:00:00.000Z',        // long overdue vs today's real clock
    addr: '', lat: null, lng: null, bday: '', tz: null, archived: false, snoozedUntil: '', updatedAt: '',
  }
  const seeded: InteractionDoc = {
    $id: 'i-seed', personId: PERSON_ID, type: 'Message', note: 'Sent a birthday card',
    at: '2020-06-01T00:00:00.000Z', updatedAt: '',
  }
  return { person, interactions: [seeded] }
}

let state: ReturnType<typeof makeState>

describe('Log an interaction — end-to-end wire (Rule #7 composition)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    state = makeState()
    useScopeStore.setState({ scope: EVERYONE })
    useLogModalStore.setState({ open: false, personId: undefined })
    useRefreshStore.setState({ logNonce: 0 })

    // Each loader re-reads `state` at call time, so the post-bump refetch sees the mutation.
    // T9 (D-M14-25, wave 56): `getProfileData` widened to also return `settings: SettingsDoc |
    // null` — this composition test never exercised a settings row, so `null` is the honest
    // value (the documented `SeedNotice` missing-row state), and the page's own fail-closed
    // `?? { hideSensitive: true }` fallback already produced this exact behaviour when the field
    // was simply absent from this mock's return value. Not a behavioural change, only a type fix.
    vi.mocked(getProfileData).mockImplementation(async () => ({
      person: state.person, sections: [] as SectionDoc[], tasks: [] as TaskDoc[],
      gifts: [] as GiftDoc[], giftHistory: [] as GiftHistoryDoc[], settings: null,
    }))
    vi.mocked(getScopeData).mockImplementation(async () => ({
      people: [state.person], circles,
    }))
    vi.mocked(getPersonTimeline).mockImplementation(async () => ({
      interactions: state.interactions,
    }))
    // The in-memory write: prepend the new interaction + stamp last-contact to now (like saveLog).
    vi.mocked(saveLog).mockImplementation(async (personId, type, note) => {
      const at = new Date().toISOString()
      const entry: InteractionDoc = { $id: 'i-new', personId, type, note, at, updatedAt: '' }
      state.interactions = [entry, ...state.interactions]
      state.person = { ...state.person, lastContactAt: at }
      return { entry }
    })
  })

  it('L → pick type + note → Save: the entry lands in the Timeline tab and last-contact flips to today (overdue cleared)', async () => {
    const user = userEvent.setup()
    // Scope to this person so L preselects them (spec §4 / prototype openLogAny).
    useScopeStore.getState().showPerson(PERSON_ID, 'Lena Marchetti')

    render(<><GlobalShortcuts /><LogModalHost /><ProfilePage /></>)

    // Load settles: the header renders with the overdue amber last-contact chip.
    await screen.findByRole('heading', { level: 2, name: 'Lena Marchetti' })
    const overdueChip = screen.getByText(/^Last contact /)
    expect(overdueChip.style.color).toBe(toRgb(tokens.accent.amber))

    // Open the Tabbed layout → Timeline tab; the seeded entry is listed.
    await user.click(screen.getByRole('button', { name: 'Tabbed' }))
    await user.click(screen.getByRole('button', { name: 'Timeline' }))
    expect(screen.getByText('Sent a birthday card')).toBeInTheDocument()

    // Press L → the modal appears.
    fireEvent.keyDown(window, { key: 'l' })
    expect(await screen.findByRole('heading', { name: 'Log an interaction' })).toBeInTheDocument()

    // Pick a type chip, type a note, Save.
    await user.click(screen.getByRole('button', { name: 'Call' }))
    await user.type(screen.getByLabelText('Note'), 'Rang to catch up')
    await user.click(screen.getByRole('button', { name: 'Save to timeline' }))

    // The write path fired with the scoped person + picked type + note.
    await waitFor(() => expect(vi.mocked(saveLog)).toHaveBeenCalledWith(PERSON_ID, 'Call', 'Rang to catch up'))

    // Via bump → refetch: the new note appears in the Timeline tab...
    expect(await screen.findByText('Rang to catch up')).toBeInTheDocument()
    // ...and the header's last-contact chip now reads "today", overdue amber cleared to the gray label color.
    const todayChip = await screen.findByText('Last contact today')
    expect(todayChip.style.color).toBe(toRgb(tokens.text.label))
    expect(screen.queryByText(/days ago$/)).toBeNull()
  })
})
