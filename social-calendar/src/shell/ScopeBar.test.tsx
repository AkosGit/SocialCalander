import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ScopeBar } from './ScopeBar'
import { getScopeData, createPersonAction } from '@/app/(app)/actions'
import { useScopeStore } from '@/src/state/scopeStore'
import { useRefreshStore } from '@/src/state/refreshStore'
import { EVERYONE } from '@/src/domain/scope'
import type { CircleDoc, PersonDoc } from '@/src/data/schema'
import { writeCached, readCached } from '@/src/data/cache'
import { enqueue, listQueued } from '@/src/data/queue'
import { logOut } from '@/app/(auth)/actions'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/calendar',
}))
vi.mock('@/app/(app)/actions', () => ({
  getScopeData: vi.fn(),
  createPersonAction: vi.fn(),
  addCircleAction: vi.fn(),
  renameCircleAction: vi.fn(),
  deleteCircleAction: vi.fn(),
}))
vi.mock('@/app/(auth)/actions', () => ({ logOut: vi.fn() }))

const mockedGetScopeData = vi.mocked(getScopeData)
const mockedCreatePersonAction = vi.mocked(createPersonAction)

function person(overrides: Partial<PersonDoc>): PersonDoc {
  return {
    $id: 'p0', name: 'Person', circleId: 'family', city: '', country: '', hue: 0,
    cadence: { every: 2, unit: 'weeks' }, lastContactAt: '2026-07-20T00:00:00.000Z', addr: '',
    lat: null, lng: null, bday: '', tz: null, archived: false, snoozedUntil: '', updatedAt: '', ...overrides,
  }
}
const circles: CircleDoc[] = [{ $id: 'family', name: 'Family', order: 0 }]
const people: PersonDoc[] = [
  person({ $id: 'lena', name: 'Lena Marchetti', circleId: 'family' }),
  person({ $id: 'sam', name: 'Sam Whitaker', circleId: 'family' }),
]

describe('ScopeBar', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useScopeStore.setState({ scope: EVERYONE })
    useRefreshStore.setState({ logNonce: 0 })
    mockedGetScopeData.mockResolvedValue({ people, circles })
  })

  it('loads people/circles via getScopeData on mount and shows the selector label + hint', async () => {
    render(<ScopeBar />)
    await waitFor(() => expect(mockedGetScopeData).toHaveBeenCalledTimes(1))

    // M16.1 T5: getScopeData now runs through cacheRead, which awaits its own IndexedDB write
    // after the loader resolves and before the page's `.then()` fires — "the mock was called"
    // no longer implies "the state landed", so poll for the rendered hint rather than asserting
    // synchronously right after the call-count check.
    expect(screen.getByText('Everyone')).toBeInTheDocument() // selector label for EVERYONE
    // Non-tautological: the count proves the loaded data flowed into scopeHint.
    await waitFor(() => expect(screen.getByText('Showing everyone · 2 people')).toBeInTheDocument())
  })

  it('toggles the person picker open and closed when the scope selector is clicked', async () => {
    render(<ScopeBar />)
    await waitFor(() => expect(mockedGetScopeData).toHaveBeenCalledTimes(1))
    expect(screen.queryByPlaceholderText('Search people…')).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: /change scope/i }))
    expect(screen.getByPlaceholderText('Search people…')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /change scope/i }))
    expect(screen.queryByPlaceholderText('Search people…')).toBeNull()
  })

  it('opens the New person modal only once + New person is clicked', async () => {
    render(<ScopeBar />)
    await waitFor(() => expect(mockedGetScopeData).toHaveBeenCalledTimes(1))
    // T5 review, Ruling 1: sync on APPLIED state, never on the loader's CALL COUNT. cacheRead
    // lands its payload a full IndexedDB round trip (openDb + a readwrite transaction, both
    // macrotasks) after getScopeData was *called*, so "called once" no longer implies "people and
    // circles are in ScopeBar's state". The modal opened below seeds local state from those props
    // ONCE at mount, so opening it a tick early silently freezes that state empty. The hint's
    // person count is the applied marker — it reads "· 0 people" until the roster lands.
    await screen.findByText('Showing everyone · 2 people')
    expect(screen.queryByRole('heading', { name: 'New person' })).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: /New person/ }))

    expect(screen.getByRole('heading', { name: 'New person' })).toBeInTheDocument()
  })

  it('opens the Manage circles modal only once ✎ Manage circles is clicked', async () => {
    render(<ScopeBar />)
    await waitFor(() => expect(mockedGetScopeData).toHaveBeenCalledTimes(1))
    // T5 review, Ruling 1: sync on APPLIED state, never on the loader's CALL COUNT. cacheRead
    // lands its payload a full IndexedDB round trip (openDb + a readwrite transaction, both
    // macrotasks) after getScopeData was *called*, so "called once" no longer implies "people and
    // circles are in ScopeBar's state". The modal opened below seeds local state from those props
    // ONCE at mount, so opening it a tick early silently freezes that state empty. The hint's
    // person count is the applied marker — it reads "· 0 people" until the roster lands.
    await screen.findByText('Showing everyone · 2 people')
    expect(screen.queryByRole('heading', { name: 'Manage circles' })).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: /Manage circles/ }))

    expect(screen.getByRole('heading', { name: 'Manage circles' })).toBeInTheDocument()
  })

  it('surfaces a load error from getScopeData in a role=alert (D11/Rule #8)', async () => {
    mockedGetScopeData.mockResolvedValue({ error: 'Could not load your people. Please try again.' })
    render(<ScopeBar />)

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load your people. Please try again.')
  })

  it('re-fetches after a mutation (creating a person triggers onCreated → refetch)', async () => {
    mockedCreatePersonAction.mockResolvedValue({ id: 'new-1' })
    render(<ScopeBar />)
    await waitFor(() => expect(mockedGetScopeData).toHaveBeenCalledTimes(1))
    // T5 review, Ruling 1: sync on APPLIED state, never on the loader's CALL COUNT. cacheRead
    // lands its payload a full IndexedDB round trip (openDb + a readwrite transaction, both
    // macrotasks) after getScopeData was *called*, so "called once" no longer implies "people and
    // circles are in ScopeBar's state". The modal opened below seeds local state from those props
    // ONCE at mount, so opening it a tick early silently freezes that state empty. The hint's
    // person count is the applied marker — it reads "· 0 people" until the roster lands.
    await screen.findByText('Showing everyone · 2 people')

    await userEvent.click(screen.getByRole('button', { name: /New person/ }))
    await userEvent.type(screen.getByLabelText('Name'), 'Test Person')
    await userEvent.click(screen.getByRole('button', { name: 'Create' }))

    await waitFor(() => expect(mockedGetScopeData).toHaveBeenCalledTimes(2))
  })

  it('clears the offline cache when the logout form is submitted', async () => {
    // Any OTHER view's cached record — proving logout empties the whole store, not just
    // ScopeBar's own 'scope' key. R1 (spec 2026-08-19) stays accepted: a session that ends
    // without an explicit logout leaves the cache behind; only this path clears it.
    await writeCached('map', { people: ['cached'] })
    render(<ScopeBar />)
    // T5 review, Ruling 1: sync on APPLIED state, never on the loader's CALL COUNT — the mount's
    // own cacheRead('scope', …) write is still in flight when getScopeData has merely been called,
    // and a write that lands AFTER the clear would repopulate the store mid-assertion.
    await screen.findByText('Showing everyone · 2 people')

    await userEvent.click(screen.getByRole('button', { name: 'Log out' }))

    await waitFor(async () => expect(await readCached('map')).toBeNull())
    // The clear must not COST the logout. `onSubmit` runs before React dispatches the `action`,
    // and a stray preventDefault() there would swallow the server-side session teardown while
    // leaving the cache assertion above perfectly green — so pin the action dispatch too.
    expect(vi.mocked(logOut)).toHaveBeenCalledTimes(1)
  })

  it('empties the offline write queue on logout as well', async () => {
    // Unreplayed writes are DISCARDED here, on purpose (spec D-Q-8, residual R-Q-2): leaving one
    // user's pending writes in a browser profile the next user signs into is the worse failure.
    await enqueue({
      action: 'updateTask', docId: 't-1', arg: { done: true },
      authoredAt: '2026-08-20T10:00:00.000Z',
    })
    render(<ScopeBar />)
    await screen.findByText('Showing everyone · 2 people')

    await userEvent.click(screen.getByRole('button', { name: 'Log out' }))

    await waitFor(async () => expect(await listQueued()).toEqual([]))
    expect(vi.mocked(logOut)).toHaveBeenCalledTimes(1)
  })

  it('clears the service worker shell caches on logout as well', async () => {
    const del = vi.fn().mockResolvedValue(true)
    Object.defineProperty(globalThis, 'caches', {
      value: { keys: vi.fn().mockResolvedValue(['social-calendar-shell-abc']), delete: del },
      configurable: true, writable: true,
    })
    render(<ScopeBar />)
    await screen.findByText('Showing everyone · 2 people')

    await userEvent.click(screen.getByRole('button', { name: 'Log out' }))

    await waitFor(() => expect(del).toHaveBeenCalledWith('social-calendar-shell-abc'))
    Reflect.deleteProperty(globalThis as unknown as Record<string, unknown>, 'caches')
  })

  it('re-fetches when a logged interaction bumps logNonce (T7 refresh subscriber)', async () => {
    render(<ScopeBar />)
    await waitFor(() => expect(mockedGetScopeData).toHaveBeenCalledTimes(1))

    act(() => useRefreshStore.getState().bumpLog())

    await waitFor(() => expect(mockedGetScopeData).toHaveBeenCalledTimes(2))
  })
})
