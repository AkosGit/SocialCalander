import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, act, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getInsightsData, saveLog, snoozePerson } from '@/app/(app)/actions'
import { useRefreshStore } from '@/src/state/refreshStore'
import { readCached } from '@/src/data/cache'
import type { PersonDoc, InteractionDoc, CircleDoc } from '@/src/data/schema'

// M12 T7: InsightsPage's own wire test, scaffolded like timeline/page.test.tsx and
// digest/page.test.tsx — a `vi.mock('@/app/(app)/actions')` + a deferred-promise loading probe.
// InsightsView is NOT mocked (no jsdom constraint like MapCanvas's WebGL applies here), so this
// file also exercises the load/error/loading branches AND proves the page's injected
// markContacted closure carries the EXACT D-M12-7 digest literal. The Rule #7 cross-component
// proof lives in its own file, src/insights/insights.composition.test.tsx, per the brief.
//
// D-M12-1: unlike timeline/profile, this page does NOT touch useScopeStore — scope-independent.
// D-M12-8: UNLIKE the digest, this page DOES subscribe to logNonce and re-runs getInsightsData on
// a bump — the crux oracle of this file.

const nav = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push }),
}))
vi.mock('@/app/(app)/actions', () => ({
  getInsightsData: vi.fn(),
  saveLog: vi.fn(),
  snoozePerson: vi.fn(),
}))

import InsightsPage from './page'

const mockedGetInsightsData = vi.mocked(getInsightsData)
const mockedSaveLog = vi.mocked(saveLog)
const mockedSnoozePerson = vi.mocked(snoozePerson)

function person(overrides: Partial<PersonDoc> & { $id: string }): PersonDoc {
  return {
    name: 'Person', circleId: 'c-work', city: '', country: '', hue: 0,
    // Deliberately far in the past with a short cadence, so this row reads as overdue
    // (Slipping/Drifting) regardless of the real wall-clock `now` the page computes (D-M12-8 —
    // the page uses a real `new Date()`, not an injected one, mirroring digest/page.tsx).
    cadence: { every: 1, unit: 'days' }, lastContactAt: '2000-01-01T00:00:00.000Z',
    addr: '', lat: null, lng: null, bday: '', tz: null, archived: false,
    snoozedUntil: '', updatedAt: '', ...overrides,
  }
}

function interaction(overrides: Partial<InteractionDoc> & { $id: string; personId: string }): InteractionDoc {
  return { type: 'Message', note: '', at: '2020-01-01T00:00:00.000Z', updatedAt: '', ...overrides }
}

const tomas = person({ $id: 'tomas', name: 'Tomas' })
const circles: CircleDoc[] = [{ $id: 'c-work', name: 'Work', order: 0 }]

type Loaded = { people: PersonDoc[]; interactions: InteractionDoc[]; circles: CircleDoc[] }

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

describe('insights page wire (T7)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useRefreshStore.setState({ logNonce: 0 })
  })

  it('shows Loading… before getInsightsData resolves, then renders the real InsightsView (stat tile, cadence row, balance row, intro row all present)', async () => {
    const { promise, resolve } = deferred<Loaded>()
    mockedGetInsightsData.mockReturnValue(promise)

    render(<InsightsPage />)
    expect(screen.getByText('Loading…')).toBeInTheDocument()

    resolve({ people: [tomas], interactions: [interaction({ $id: 'i-1', personId: 'tomas' })], circles })

    expect(await screen.findByRole('heading', { name: 'Insights' })).toBeInTheDocument()
    expect(screen.getByText('Overdue now')).toBeInTheDocument()
    expect(screen.getByTestId('cadence-row')).toBeInTheDocument()
    expect(screen.getByText('Balance across circles · last 90 days')).toBeInTheDocument()
    expect(screen.getByText('Introductions — who brought whom')).toBeInTheDocument()
    expect(mockedGetInsightsData).toHaveBeenCalledTimes(1)
  })

  it('renders a role=alert error state when getInsightsData returns {error}, with no InsightsView heading', async () => {
    mockedGetInsightsData.mockResolvedValue({ error: 'Could not load your insights. Please try again.' })

    render(<InsightsPage />)

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load your insights. Please try again.')
    expect(screen.queryByRole('heading', { name: 'Insights' })).not.toBeInTheDocument()
  })

  it('re-fetches getInsightsData when logNonce bumps (D-M12-8, UNLIKE the digest, which never refetches)', async () => {
    mockedGetInsightsData.mockResolvedValue({ people: [tomas], interactions: [], circles })

    render(<InsightsPage />)
    await waitFor(() => expect(mockedGetInsightsData).toHaveBeenCalledTimes(1))

    act(() => useRefreshStore.getState().bumpLog())

    await waitFor(() => expect(mockedGetInsightsData).toHaveBeenCalledTimes(2))
  })

  it('✓ Contacted reaches saveLog with the EXACT D-M12-7 digest literal: (personId, "Message", "Quick check-in — logged from the digest.")', async () => {
    const user = userEvent.setup()
    mockedGetInsightsData.mockResolvedValue({ people: [tomas], interactions: [], circles })
    const entry: InteractionDoc = {
      $id: 'i-new', personId: 'tomas', type: 'Message', note: 'Quick check-in — logged from the digest.',
      at: '2026-01-01T00:00:00.000Z', updatedAt: '',
    }
    mockedSaveLog.mockResolvedValue({ entry })

    render(<InsightsPage />)
    const row = await screen.findByTestId('cadence-row')
    await user.click(within(row).getByRole('button', { name: '✓ Contacted' }))

    expect(mockedSaveLog).toHaveBeenCalledWith('tomas', 'Message', 'Quick check-in — logged from the digest.')
  })

  it('Snooze 1w reaches snoozePerson(personId)', async () => {
    const user = userEvent.setup()
    mockedGetInsightsData.mockResolvedValue({ people: [tomas], interactions: [], circles })
    mockedSnoozePerson.mockResolvedValue({ person: { ...tomas, snoozedUntil: '2026-02-01' } })

    render(<InsightsPage />)
    const row = await screen.findByTestId('cadence-row')
    await user.click(within(row).getByRole('button', { name: 'Snooze 1w' }))

    expect(mockedSnoozePerson).toHaveBeenCalledWith('tomas')
  })

  it("clicking an intro pair's route navigates via router.push('/profile/' + introducedId) (openPerson)", async () => {
    const user = userEvent.setup()
    const lena = person({ $id: 'lena', name: 'Lena Marchetti' })
    const priya = person({ $id: 'priya', name: 'Priya Nair', viaId: 'lena', met: 'Met at a wedding' })
    mockedGetInsightsData.mockResolvedValue({ people: [lena, priya], interactions: [], circles })

    render(<InsightsPage />)
    const introRow = await screen.findByText('Met at a wedding')
    await user.click(introRow)

    expect(nav.push).toHaveBeenCalledWith('/profile/priya')
  })

  // Whole-branch review F1: the page re-fetches on every logNonce bump (D-M12-8). A shared
  // `useRef(true)` load guard can't tell an old in-flight getInsightsData() from a new one — if
  // load A (mount) is in flight when logNonce bumps and load B is issued, then B resolves FIRST
  // (fresh) and A resolves LATER (stale, out of order; same-endpoint HTTP completion order is not
  // guaranteed), a shared guard is still "active" for both, so stale A clobbers fresh B. The fix
  // (mirroring timeline/page.tsx and profile/[id]/page.tsx) is a per-effect `let active = true`
  // closure: A's own cleanup sets A's own `active = false` before A's resolve lands, so A's stale
  // write is dropped and B's fresh write stands.
  it('drops a stale out-of-order resolve: load A (mount) resolves AFTER load B (post-bump), but B (fresh) must win, not A (stale)', async () => {
    const staleDeferred = deferred<Loaded>()
    const freshDeferred = deferred<Loaded>()
    mockedGetInsightsData
      .mockReturnValueOnce(staleDeferred.promise) // load A: issued at mount — STALE data
      .mockReturnValueOnce(freshDeferred.promise) // load B: issued after the logNonce bump — FRESH data

    render(<InsightsPage />)
    await waitFor(() => expect(mockedGetInsightsData).toHaveBeenCalledTimes(1))

    act(() => useRefreshStore.getState().bumpLog())
    await waitFor(() => expect(mockedGetInsightsData).toHaveBeenCalledTimes(2))

    // Load B (fresh, issued after the bump) resolves FIRST — an empty roster, so "Overdue now" is 0.
    // M16.1 T5: getInsightsData now runs through cacheRead, which awaits its own IndexedDB write
    // (sanitize + writeCached) AFTER the loader promise settles and BEFORE the page's `.then()`
    // fires — real async work beyond what `await freshDeferred.promise` itself waits for. So the
    // post-resolve assertion is a `waitFor`, not a synchronous `expect`, or it can race ahead of
    // the state update.
    await act(async () => {
      freshDeferred.resolve({ people: [], interactions: [], circles })
      await freshDeferred.promise
    })
    await waitFor(() => {
      expect(screen.getByText('Overdue now').nextElementSibling).toHaveTextContent('0')
    })

    // Load A (stale, issued at mount) resolves LATER, out of order — one overdue person (tomas),
    // so a clobber would flip "Overdue now" to 1.
    await act(async () => {
      staleDeferred.resolve({ people: [tomas], interactions: [], circles })
      await staleDeferred.promise
    })

    // The stale resolve must be dropped: fresh (B) data stays on screen, not overwritten by the
    // late-arriving stale (A) data.
    //
    // T5 review (F2): this negative property is ALREADY TRUE the instant the stale promise settles
    // ("Overdue now" is 0 from load B), and `waitFor` runs its callback synchronously on the first
    // pass and resolves immediately when it succeeds. So a bare `waitFor` here is the same
    // instant-in-time check a plain `expect` is — it tolerates a value arriving LATE, which is
    // precisely the clobber cacheRead now makes possible: the would-be write sits behind
    // `writeCached`'s IndexedDB round trips, which are macrotasks that `await act(async () => …)`
    // need not drain. The earlier comment claimed the waitFor was the proof; it was the reverse.
    //
    // The real barrier is a POSITIVE event that can only occur after that tail has finished.
    // cacheRead writes its payload REGARDLESS of the page's `active` guard — the guard lives in
    // the page's `.then`, downstream of the write — so the stale payload landing in IndexedDB
    // under 'insights' strictly precedes the page continuation that would clobber. Once the store
    // shows the stale roster, any clobber has already had its chance, and the assertion after the
    // barrier can actually see one.
    await waitFor(async () => {
      expect((await readCached<Loaded>('insights'))?.people).toHaveLength(1)
    })
    expect(screen.getByText('Overdue now').nextElementSibling).toHaveTextContent('0')
  })

  // M16.1 T5: getInsightsData now runs through cacheRead — a rejected loader promise (offline)
  // must fall back to the cached copy rather than leaving the page stuck on "Loading…" forever.
  it('serves the cached copy when the loader rejects, instead of hanging on Loading', async () => {
    mockedGetInsightsData.mockResolvedValueOnce({ people: [], interactions: [], circles: [] })
    render(<InsightsPage />)
    await screen.findByRole('heading', { name: 'Insights' })

    mockedGetInsightsData.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    render(<InsightsPage />)

    await waitFor(() => expect(screen.queryByText('Loading…')).toBeNull())
  })
})
