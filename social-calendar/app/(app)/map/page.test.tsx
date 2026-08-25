import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { MapCanvasProps } from '@/src/map/MapCanvas'
import { getMapData, setPersonAddress } from '@/app/(app)/actions'
import { useScopeStore } from '@/src/state/scopeStore'
import { EVERYONE } from '@/src/domain/scope'
import type { PersonDoc, SectionDoc, SettingsDoc } from '@/src/data/schema'

// M8 T7: MapPage composition test, scaffolded like tasks/page.test.tsx and calendar/page.test.tsx
// — a hoisted nav mock, `vi.mock('@/app/(app)/actions')`, `useScopeStore.setState` in beforeEach.
// MapCanvas is mocked here (as MapView.test.tsx also does) because jsdom has no WebGL and this
// file is only exercising the PAGE's wiring (load-on-mount, error/loading branches, scope
// subscription, onOpenPerson/onSetPersonAddress injection) — not the milestone's Rule #7
// cross-surface interaction, which lives in its own file, src/map/map.composition.test.tsx, per
// the brief.

const nav = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push }),
}))
vi.mock('@/app/(app)/actions', () => ({
  getMapData: vi.fn(),
  setPersonAddress: vi.fn(),
}))

const { canvasCalls } = vi.hoisted(() => ({ canvasCalls: [] as MapCanvasProps[] }))
vi.mock('@/src/map/MapCanvas', () => ({
  MapCanvas: (props: MapCanvasProps) => {
    canvasCalls.push(props)
    return <div data-testid="map-canvas" />
  },
}))

import MapPage from './page'

const mockedGetMapData = vi.mocked(getMapData)
const mockedSetPersonAddress = vi.mocked(setPersonAddress)

function person(overrides: Partial<PersonDoc> & { $id: string }): PersonDoc {
  return {
    name: 'Person', circleId: 'c0', city: '', country: '', hue: 0,
    cadence: { every: 1, unit: 'months' }, lastContactAt: '', addr: '', lat: null, lng: null,
    bday: '', tz: null, archived: false, snoozedUntil: '', updatedAt: '', ...overrides,
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

describe('map page wire (T7)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    canvasCalls.length = 0
    useScopeStore.setState({ scope: EVERYONE })
  })

  it('shows Loading… before getMapData resolves, then renders the real MapView', async () => {
    const { promise, resolve } = deferred<{ people: PersonDoc[]; sections: SectionDoc[]; settings: SettingsDoc | null }>()
    mockedGetMapData.mockReturnValue(promise)

    render(<MapPage />)
    expect(screen.getByText('Loading…')).toBeInTheDocument()

    resolve({ people: [person({ $id: 'alice', name: 'Alice Adler' })], sections: [], settings: null })
    expect(await screen.findByRole('heading', { name: 'Map' })).toBeInTheDocument()
    expect(mockedGetMapData).toHaveBeenCalledTimes(1)
  })

  it('renders a role=alert fatal branch and no MapView when getMapData returns {error}', async () => {
    mockedGetMapData.mockResolvedValue({ error: 'Could not load the map. Please try again.' })

    render(<MapPage />)

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the map. Please try again.')
    expect(screen.queryByRole('heading', { name: 'Map' })).not.toBeInTheDocument()
  })

  it('a scope change after mount re-filters client-side and does not trigger a second getMapData', async () => {
    const alice = person({ $id: 'alice', name: 'Alice Adler', circleId: 'circle-a', lat: 1, lng: 2 })
    const bob = person({ $id: 'bob', name: 'Bob Baker', circleId: 'circle-b', lat: 3, lng: 4 })
    mockedGetMapData.mockResolvedValue({ people: [alice, bob], sections: [], settings: null })

    render(<MapPage />)
    await waitFor(() => expect(mockedGetMapData).toHaveBeenCalledTimes(1))
    await screen.findByRole('heading', { name: 'Map' })
    await waitFor(() => expect(canvasCalls.at(-1)?.personPins.map((p) => p.id)).toEqual(['alice', 'bob']))

    useScopeStore.setState({ scope: { kind: 'person', id: 'alice', name: 'Alice Adler' } })

    await waitFor(() => expect(canvasCalls.at(-1)?.personPins.map((p) => p.id)).toEqual(['alice']))
    expect(mockedGetMapData).toHaveBeenCalledTimes(1)
  })

  it('list-row click scopes to the person and navigates to /profile/{id} (mirrors TimelinePage/CalendarPage convention)', async () => {
    const user = userEvent.setup()
    const alice = person({ $id: 'alice', name: 'Alice Adler', lat: 1, lng: 2 })
    mockedGetMapData.mockResolvedValue({ people: [alice], sections: [], settings: null })

    render(<MapPage />)
    await screen.findByRole('heading', { name: 'Map' })
    await user.click(screen.getByRole('button', { name: 'List' }))
    await user.click(screen.getByText('Alice Adler'))

    expect(useScopeStore.getState().scope).toEqual({ kind: 'person', id: 'alice', name: 'Alice Adler' })
    expect(nav.push).toHaveBeenCalledWith('/profile/alice')
  })

  it('the Add-address save reaches the real setPersonAddress action with the typed value', async () => {
    const user = userEvent.setup()
    const sam = person({ $id: 'sam', name: 'Sam Whitaker', lat: null, lng: null })
    mockedGetMapData.mockResolvedValue({ people: [sam], sections: [], settings: null })
    mockedSetPersonAddress.mockResolvedValue({
      person: { ...sam, addr: '221B Baker St', lat: 51.5, lng: -0.1 },
      placed: true,
    })

    render(<MapPage />)
    await screen.findByRole('heading', { name: 'Map' })

    await user.click(screen.getByRole('button', { name: 'Add address for Sam Whitaker' }))
    await user.type(screen.getByRole('textbox', { name: 'Address for Sam Whitaker' }), '221B Baker St')
    await user.click(screen.getByRole('button', { name: 'Save address for Sam Whitaker' }))

    expect(mockedSetPersonAddress).toHaveBeenCalledWith('sam', '221B Baker St')
    await waitFor(() => expect(canvasCalls.at(-1)?.personPins.some((p) => p.id === 'sam')).toBe(true))
  })

  // M16.1 T5: getMapData now runs through cacheRead — a rejected loader promise (offline) must
  // fall back to the cached copy rather than leaving the page stuck on "Loading…" forever, which
  // is what happened before this task (no .catch on the loader's .then chain).
  it('serves the cached copy when the loader rejects, instead of hanging on Loading', async () => {
    mockedGetMapData.mockResolvedValueOnce({ people: [], sections: [], settings: null })
    render(<MapPage />)
    await screen.findByRole('heading', { name: 'Map' })

    mockedGetMapData.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    render(<MapPage />)

    // Before M16.1 this rendered "Loading…" forever: the page had no .catch for a rejection.
    await waitFor(() => expect(screen.queryByText('Loading…')).toBeNull())
  })
})
