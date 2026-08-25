import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, act, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getSearchData } from '@/app/(app)/actions'
import { useRefreshStore } from '@/src/state/refreshStore'
import type { PersonDoc, InteractionDoc, SectionDoc, CircleDoc, SettingsDoc } from '@/src/data/schema'

// M13 T5: SearchPage's own wire test, scaffolded exactly like app/(app)/insights/page.test.tsx — a
// `vi.mock('@/app/(app)/actions')` + a deferred-promise loading probe. SearchView is NOT mocked, so
// this file also exercises the load/error/loading branches AND the page's own seams: the
// `interactions` -> `logs` prop rename (D-M13-15/16), and the D-M13-15 `query`/`chip`-survive-a-
// refetch contract now proven through the real page, not just SearchView in isolation (T4). The
// Rule #7 cross-component proof lives in its own file, src/search/search.composition.test.tsx.
//
// D-M13-4: unlike timeline/profile, this page does NOT touch useScopeStore — scope-independent.
// D-M13-15: UNLIKE the digest, this page DOES subscribe to logNonce and re-runs getSearchData on a
// bump — the crux oracle of this file, including the M12 whole-branch F1 stale-resolve guard.

const nav = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push }),
}))
vi.mock('@/app/(app)/actions', () => ({
  getSearchData: vi.fn(),
}))

import SearchPage from './page'

const mockedGetSearchData = vi.mocked(getSearchData)

function person(overrides: Partial<PersonDoc> & { $id: string }): PersonDoc {
  return {
    name: 'Person', circleId: 'c-work', city: '', country: '', hue: 0,
    cadence: { every: 1, unit: 'months' }, lastContactAt: '2020-01-01T00:00:00.000Z',
    addr: '', lat: null, lng: null, bday: '', tz: null, archived: false,
    snoozedUntil: '', updatedAt: '', ...overrides,
  }
}

function interaction(overrides: Partial<InteractionDoc> & { $id: string; personId: string }): InteractionDoc {
  return { type: 'Message', note: '', at: '2020-07-01T12:00:00.000Z', updatedAt: '', ...overrides }
}

// T5 fix wave: sections/settings pass-through fixtures (FIXTURE shape 3, extended 2026-08-03 — a
// prop forwarded to a child is a pass-through like any other, and every prior fixture in this file
// hard-coded `sections: []` / `settings: null` in EVERY test, making both props untestable).
function section(overrides: Partial<SectionDoc> & { $id: string; personId: string }): SectionDoc {
  return { title: 'Section', description: '', sensitive: false, order: 0, inputs: [], updatedAt: '', ...overrides }
}

function settingsDoc(overrides: Partial<SettingsDoc> = {}): SettingsDoc {
  return {
    $id: 's1', appLock: true, e2eSync: true, hideSensitive: true, ai: false,
    userTimezone: 'UTC', digestDay: 'Sunday', digestTime: '18:00',
    digestDates: true, digestOverdue: true, digestLife: true, digestThreads: true,
    ...overrides,
  }
}

type Loaded = {
  people: PersonDoc[]
  sections: SectionDoc[]
  interactions: InteractionDoc[]
  circles: CircleDoc[]
  settings: SettingsDoc | null
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

const tomas = person({ $id: 'tomas', name: 'Tomas Rehak', city: 'Prague' })
const circles: CircleDoc[] = [{ $id: 'c-work', name: 'Work', order: 0 }]

describe('search page wire (T5)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useRefreshStore.setState({ logNonce: 0 })
  })

  it('shows Loading… before getSearchData resolves, then renders the real SearchView with the loaded data', async () => {
    const { promise, resolve } = deferred<Loaded>()
    mockedGetSearchData.mockReturnValue(promise)

    render(<SearchPage />)
    expect(screen.getByText('Loading…')).toBeInTheDocument()

    resolve({ people: [tomas], sections: [], interactions: [], circles, settings: null })

    expect(await screen.findByRole('heading', { name: 'Search' })).toBeInTheDocument()
    const user = userEvent.setup()
    await user.type(screen.getByLabelText('Search'), 'Prague')
    expect(await screen.findByText('Tomas Rehak')).toBeInTheDocument()
    // Fix 2: the page's `circles` prop must actually reach SearchView — tomas.circleId is
    // 'c-work', circles resolves it to 'Work', so the snippet is 'Work · Prague', not the
    // dangling-separator ' · Prague' a dropped/emptied circles prop would silently produce.
    expect(await screen.findByText('Work · Prague')).toBeInTheDocument()
    expect(mockedGetSearchData).toHaveBeenCalledTimes(1)
  })

  it('renders a role=alert error state when getSearchData returns {error}, with no SearchView heading', async () => {
    mockedGetSearchData.mockResolvedValue({ error: 'Could not load search. Please try again.' })

    render(<SearchPage />)

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load search. Please try again.')
    expect(screen.queryByRole('heading', { name: 'Search' })).not.toBeInTheDocument()
  })

  it('re-fetches getSearchData when logNonce bumps, and the view re-renders from the NEW data', async () => {
    const first = person({ $id: 'first', name: 'First Person', city: 'FirstCity' })
    const second = person({ $id: 'second', name: 'Second Person', city: 'SecondCity' })
    mockedGetSearchData
      .mockResolvedValueOnce({ people: [first], sections: [], interactions: [], circles, settings: null })
      .mockResolvedValueOnce({ people: [second], sections: [], interactions: [], circles, settings: null })

    render(<SearchPage />)
    await waitFor(() => expect(mockedGetSearchData).toHaveBeenCalledTimes(1))

    const user = userEvent.setup()
    // M16.1 T5: getSearchData now runs through cacheRead, which awaits its own IndexedDB write
    // after the loader resolves and before the page's `.then()` fires — "the mock was called"
    // no longer implies "the view has rendered", so the first post-load query must poll.
    await user.type(await screen.findByLabelText('Search'), 'FirstCity')
    expect(await screen.findByText('First Person')).toBeInTheDocument()

    await user.clear(screen.getByLabelText('Search'))
    act(() => useRefreshStore.getState().bumpLog())
    await waitFor(() => expect(mockedGetSearchData).toHaveBeenCalledTimes(2))

    await user.type(screen.getByLabelText('Search'), 'SecondCity')
    expect(await screen.findByText('Second Person')).toBeInTheDocument()
    expect(screen.queryByText('First Person')).not.toBeInTheDocument()
  })

  // Whole-branch review F1 (`01c845e`): the page re-fetches on every logNonce bump. A shared
  // `useRef(true)` load guard can't tell an old in-flight getSearchData() from a new one — if load A
  // (mount) is in flight when logNonce bumps and load B is issued, then B resolves FIRST (fresh)
  // and A resolves LATER (stale, out of order), a shared guard is still "active" for both, so stale
  // A clobbers fresh B. The fix (mirroring insights/page.tsx and timeline/page.tsx) is a per-effect
  // `let active = true` closure: A's own cleanup sets A's own `active = false` before A's resolve
  // lands, so A's stale write is dropped and B's fresh write stands.
  it('drops a stale out-of-order resolve: load A (mount) resolves AFTER load B (post-bump), but B (fresh) must win, not A (stale)', async () => {
    const staleDeferred = deferred<Loaded>()
    const freshDeferred = deferred<Loaded>()
    mockedGetSearchData
      .mockReturnValueOnce(staleDeferred.promise) // load A: issued at mount — STALE data
      .mockReturnValueOnce(freshDeferred.promise) // load B: issued after the logNonce bump — FRESH data

    render(<SearchPage />)
    await waitFor(() => expect(mockedGetSearchData).toHaveBeenCalledTimes(1))

    act(() => useRefreshStore.getState().bumpLog())
    await waitFor(() => expect(mockedGetSearchData).toHaveBeenCalledTimes(2))

    const user = userEvent.setup()

    // Load B (fresh, issued after the bump) resolves FIRST. M16.1 T5: cacheRead's own IndexedDB
    // write happens after `freshDeferred.promise` settles and before the page's `.then()` runs, so
    // the first query after this resolve must poll (findBy), not assume the view already updated.
    await act(async () => {
      freshDeferred.resolve({
        people: [person({ $id: 'fresh', name: 'Fresh Person', city: 'FreshCity' })],
        sections: [], interactions: [], circles, settings: null,
      })
      await freshDeferred.promise
    })
    await user.type(await screen.findByLabelText('Search'), 'FreshCity')
    expect(await screen.findByText('Fresh Person')).toBeInTheDocument()

    // Load A (stale, issued at mount) resolves LATER, out of order.
    await act(async () => {
      staleDeferred.resolve({
        people: [person({ $id: 'stale', name: 'Stale Person', city: 'StaleCity' })],
        sections: [], interactions: [], circles, settings: null,
      })
      await staleDeferred.promise
    })

    // The stale resolve must be dropped: fresh (B) data stays on screen, not overwritten by the
    // late-arriving stale (A) data.
    await user.clear(screen.getByLabelText('Search'))
    await user.type(screen.getByLabelText('Search'), 'StaleCity')
    expect(screen.queryByText('Stale Person')).not.toBeInTheDocument()
  })

  // D-M13-15/16: `getSearchData` returns its fourth collection as `interactions`; `SearchView`
  // expects a `logs` prop. The page's rename is a real seam — if it maps the wrong key (or maps
  // `logs: loaded.sections`, say), the Notes chip's interaction-note results silently vanish.
  it('maps the loader\'s "interactions" key to the "logs" prop: a loaded interaction note reaches the Notes chip', async () => {
    const p1 = person({ $id: 'p1', name: 'Person One' })
    const log = interaction({ $id: 'log-1', personId: 'p1', note: 'zzzuniquemeetingnote' })
    mockedGetSearchData.mockResolvedValue({ people: [p1], sections: [], interactions: [log], circles, settings: null })

    render(<SearchPage />)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Notes' }))
    await user.type(screen.getByLabelText('Search'), 'zzzuniquemeetingnote')

    expect(await screen.findByText('zzzuniquemeetingnote')).toBeInTheDocument()
  })

  it('typed query survives a logNonce refetch (the T4 contract, now proven end-to-end through the page)', async () => {
    mockedGetSearchData.mockResolvedValue({ people: [tomas], sections: [], interactions: [], circles, settings: null })

    render(<SearchPage />)
    await waitFor(() => expect(mockedGetSearchData).toHaveBeenCalledTimes(1))

    const user = userEvent.setup()
    // M16.1 T5: cacheRead's own IndexedDB write delays the page's `.then()` past "the mock was
    // called" — poll for the input rather than assuming it is already rendered.
    await user.type(await screen.findByLabelText('Search'), 'still typing')

    act(() => useRefreshStore.getState().bumpLog())
    await waitFor(() => expect(mockedGetSearchData).toHaveBeenCalledTimes(2))

    expect(screen.getByLabelText('Search')).toHaveValue('still typing')
  })

  it("clicking a result routes via router.push('/profile/' + id) (openPerson)", async () => {
    mockedGetSearchData.mockResolvedValue({ people: [tomas], sections: [], interactions: [], circles, settings: null })

    render(<SearchPage />)
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Search'), 'Prague')
    await user.click(await screen.findByText('Tomas Rehak'))

    expect(nav.push).toHaveBeenCalledWith('/profile/tomas')
  })

  // T5 review Fix 1 (HIGH): every fixture above passed `sections: []`, so `sections={[]}` on the
  // SearchView render survived the whole suite — the loaded sections never actually had to reach
  // the child. This fixture carries a real, matching section so the page's forwarding is provable.
  it("forwards the sections prop to SearchView: a section-badged result renders through the page", async () => {
    const p = person({ $id: 'p-sec', name: 'Section Person' })
    const sec = section({
      $id: 'sec-1', personId: 'p-sec', title: 'Likes',
      inputs: [{ type: 'tags', label: 'Likes', value: ['zzzuniquetag'] }],
    })
    mockedGetSearchData.mockResolvedValue({ people: [p], sections: [sec], interactions: [], circles, settings: null })

    render(<SearchPage />)
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Search'), 'zzzuniquetag')

    const rows = await screen.findAllByTestId('search-result-row')
    expect(rows).toHaveLength(1)
    expect(within(rows[0]).getByText('Section Person')).toBeInTheDocument()
    // badge = the section's own title, not 'Person' — proves this row came from `sections`.
    expect(within(rows[0]).getByText('Likes')).toBeInTheDocument()
  })

  // T5 review Fix 3 (HIGH): every fixture above passed `settings: null`, so `settings={null}`
  // survived — a user with `hideSensitive: false` would permanently lose the Triggers/Health
  // chips because the domain's fail-closed default (null -> { hideSensitive: true }) would
  // always apply. This fixture is a full SettingsDoc with hideSensitive:false.
  it('forwards the settings prop to SearchView: hideSensitive:false reaches the chip row (Triggers chip present)', async () => {
    const p = person({ $id: 'p-sens', name: 'Sensitive Person' })
    const sec = section({ $id: 'sec-sens', personId: 'p-sens', title: 'Triggers', sensitive: true, inputs: [] })
    mockedGetSearchData.mockResolvedValue({
      people: [p], sections: [sec], interactions: [], circles,
      settings: settingsDoc({ hideSensitive: false }),
    })

    render(<SearchPage />)
    expect(await screen.findByRole('button', { name: 'Triggers' })).toBeInTheDocument()
  })

  // T5 review Fix 4 (MEDIUM): no test covered error RECOVERY. Real scenario: the first load
  // fails, the user logs a note (logNonce bumps), the refetch succeeds — dropping `setError(null)`
  // from the success path leaves the page stuck on the role="alert" forever.
  it('recovers from a failed load: a logNonce-bumped refetch that succeeds clears the alert and renders results', async () => {
    mockedGetSearchData
      .mockResolvedValueOnce({ error: 'Could not load search. Please try again.' })
      .mockResolvedValueOnce({ people: [tomas], sections: [], interactions: [], circles, settings: null })

    render(<SearchPage />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load search. Please try again.')

    act(() => useRefreshStore.getState().bumpLog())
    await waitFor(() => expect(mockedGetSearchData).toHaveBeenCalledTimes(2))

    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
    expect(await screen.findByRole('heading', { name: 'Search' })).toBeInTheDocument()
  })
})
