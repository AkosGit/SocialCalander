import { describe, it, expect, beforeEach, vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AppLayout from './layout'
import { getScopeData, createPersonAction } from '@/app/(app)/actions'
import { useScopeStore } from '@/src/state/scopeStore'
import { EVERYONE } from '@/src/domain/scope'
import type { PersonDoc } from '@/src/data/schema'

// Composition test (M0 final review, C2). A prop-drilled unit test on NavRail
// stays green forever while the app is broken, because the defect lives in the
// wire between the layout, the rail and the client-side navigations — not in any
// one of them. So this test renders the real shell and navigates it.
//
// The stand-in router below mirrors the one App Router behaviour that caused the
// bug: `usePathname()` is a subscription, so a client-side navigation re-renders
// the *client* components that read it and does NOT re-render the layout above
// them. `tree` is therefore built exactly once, like a server-rendered layout.
const router = vi.hoisted(() => {
  const listeners = new Set<() => void>()
  const state = { path: '/calendar' }
  return {
    reset() { state.path = '/calendar' },
    subscribe(onChange: () => void) { listeners.add(onChange); return () => { listeners.delete(onChange) } },
    read() { return state.path },
    navigate(next: string) { state.path = next; listeners.forEach((l) => l()) },
  }
})

vi.mock('next/navigation', async () => {
  const { useSyncExternalStore } = await vi.importActual<typeof import('react')>('react')
  return {
    usePathname: () => useSyncExternalStore(router.subscribe, router.read, router.read),
    useRouter: () => ({ push: router.navigate }),
    useSearchParams: () => new URLSearchParams(),
  }
})

// ScopeBar (real, mounted by the layout) loads its data through getScopeData on mount; the
// composition case also drives createPersonAction. logOut is a server action wired to the
// Log-out form and is never invoked here. T7: LogModalHost (also mounted by the layout now)
// independently mount-loads its who-picker roster via getScopeData too — so getScopeData is
// called TWICE on the layout's initial mount (once per mount-loader), which the call-count
// assertions below account for. saveLog is LogModalHost's write path; never invoked here.
vi.mock('@/app/(app)/actions', () => ({
  getScopeData: vi.fn(),
  createPersonAction: vi.fn(),
  addCircleAction: vi.fn(),
  renameCircleAction: vi.fn(),
  deleteCircleAction: vi.fn(),
  saveLog: vi.fn(),
}))
vi.mock('@/app/(auth)/actions', () => ({ logOut: vi.fn() }))

const mockedGetScopeData = vi.mocked(getScopeData)
const mockedCreatePersonAction = vi.mocked(createPersonAction)

const scopeBarPerson: PersonDoc = {
  $id: 'p-existing', name: 'Existing Person', circleId: 'c-work', city: '', country: '', hue: 0,
  cadence: { every: 2, unit: 'weeks' }, lastContactAt: '2026-07-20T00:00:00.000Z', addr: '',
  lat: null, lng: null, bday: '', tz: null, archived: false, snoozedUntil: '', updatedAt: '',
}

describe('(app) shell', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    router.reset()
    useScopeStore.setState({ scope: EVERYONE })
    // T5 review, Ruling 1: the roster carries ONE person purely so the scope hint's count
    // ("· 1 person" vs. the pre-load "· 0 people") is an observable APPLIED-state marker. With an
    // empty roster the hint reads the same before and after the load, leaving the composition test
    // below with no way to sync on anything but getScopeData's call count — which cacheRead made
    // a lie (see the wait in that test).
    mockedGetScopeData.mockResolvedValue({
      people: [scopeBarPerson],
      circles: [{ $id: 'c-work', name: 'Work', order: 0 }],
    })
  })

  it('renders the rail, the scope bar and the view', async () => {
    render(AppLayout({ children: <p>view content</p> }))
    await waitFor(() => expect(mockedGetScopeData).toHaveBeenCalled())

    expect(screen.getByRole('link', { name: /Events/ })).toBeInTheDocument()
    expect(screen.getByText('Everyone')).toBeInTheDocument()
    expect(screen.getByText('view content')).toBeInTheDocument()
  })

  it('moves aria-current when a link-style client navigation changes the route', async () => {
    render(AppLayout({ children: <p>view content</p> }))
    await waitFor(() => expect(mockedGetScopeData).toHaveBeenCalled())
    expect(screen.getByRole('link', { name: /Events/ })).toHaveAttribute('aria-current', 'page')

    // Drives the router state directly rather than clicking the <Link> — jsdom
    // doesn't perform real navigation, so a click wouldn't move usePathname().
    // This still discriminates the bug class this test targets (a stale active
    // route after a client-side navigation), but it would NOT catch a broken
    // href on the Link itself; navItems.test.ts covers those.
    act(() => { router.navigate('/tasks') })

    expect(screen.getByRole('link', { name: /Tasks/ })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: /Events/ })).not.toHaveAttribute('aria-current')
  })

  it('moves aria-current when a keyboard shortcut navigates', async () => {
    render(AppLayout({ children: <p>view content</p> }))
    await waitFor(() => expect(mockedGetScopeData).toHaveBeenCalled())
    expect(screen.getByRole('link', { name: /Events/ })).toHaveAttribute('aria-current', 'page')

    await userEvent.keyboard('m')

    expect(screen.getByRole('link', { name: /Map/ })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: /Events/ })).not.toHaveAttribute('aria-current')
  })

  // Rule #7 composition test — the milestone's one required cross-task assertion.
  // Exercises ScopeBar (T6) ↔ NewPersonModal (T4) ↔ scopeStore (T3) ↔ NavRail: a
  // create must surface the new person as a Profile rail item and a person scope,
  // the exact "each piece is correct but the wire between them isn't" bug class.
  it('surfaces the new person as a Profile rail item + person scope after + New person → Create', async () => {
    mockedCreatePersonAction.mockResolvedValue({ id: 'new-1' })
    render(AppLayout({ children: <p>view content</p> }))
    // Two mount-loaders (ScopeBar + LogModalHost, T7) each call getScopeData once on mount.
    await waitFor(() => expect(mockedGetScopeData).toHaveBeenCalledTimes(2))
    // T5 review, Ruling 1 — the call count above pins the CONTRACT (two mount-loaders), but it is
    // NOT a synchronisation point for the data. cacheRead lands its payload a full IndexedDB round
    // trip (openDb + a readwrite transaction, both macrotasks) after the loader was *called*, and
    // NewPersonModal seeds its circle ONCE from ScopeBar's `circles` prop
    // (NewPersonModal.tsx:26) while the chip LIST renders live. Opening the modal a tick early
    // therefore froze `circleId` at undefined and made Create a silent no-op behind an ENABLED
    // button — the exact load-sensitive failure this test hit. Sync on applied state instead.
    await screen.findByText('Showing everyone · 1 person')

    expect(screen.queryByRole('link', { name: /Profile/ })).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: /New person/ }))
    await userEvent.type(screen.getByLabelText('Name'), 'Test Person')
    await userEvent.click(screen.getByRole('button', { name: 'Create' }))

    const profile = await screen.findByRole('link', { name: /Profile/ })
    expect(profile).toHaveAttribute('href', '/profile/new-1')
    expect(screen.getByText('Events, map & capture scoped to Test')).toBeInTheDocument()
    // The mutation must also have re-fetched the scope data (onCreated → refetch): ScopeBar's
    // refetch adds a third getScopeData call (LogModalHost does NOT refetch on person-add).
    await waitFor(() => expect(mockedGetScopeData).toHaveBeenCalledTimes(3))
  })
})
