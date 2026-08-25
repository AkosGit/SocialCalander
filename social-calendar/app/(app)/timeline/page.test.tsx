import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import TimelinePage from './page'
import { getTimelineData } from '@/app/(app)/actions'
import { useScopeStore } from '@/src/state/scopeStore'
import { useRefreshStore } from '@/src/state/refreshStore'
import { EVERYONE } from '@/src/domain/scope'
import type { PersonDoc, InteractionDoc } from '@/src/data/schema'

const nav = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push }),
}))
vi.mock('@/app/(app)/actions', () => ({
  getTimelineData: vi.fn(),
}))

const mockedGetTimelineData = vi.mocked(getTimelineData)

function person(overrides: Partial<PersonDoc>): PersonDoc {
  return {
    $id: 'p0', name: 'Person', circleId: 'family', city: '', country: '', hue: 0,
    cadence: { every: 2, unit: 'weeks' }, lastContactAt: '2026-07-20T00:00:00.000Z', addr: '',
    lat: null, lng: null, bday: '', tz: null, archived: false, snoozedUntil: '', updatedAt: '', ...overrides,
  }
}

function interaction(overrides: Partial<InteractionDoc>): InteractionDoc {
  return {
    $id: 'i0', personId: 'p0', type: 'Call', note: 'Note', at: '2026-07-01T12:00:00.000Z',
    updatedAt: '', ...overrides,
  }
}

const lena = person({ $id: 'p-lena', name: 'Lena Marchetti' })
const people: PersonDoc[] = [lena]
const timelineInteraction = interaction({
  $id: 'i-1', personId: 'p-lena', at: '2026-07-08T12:00:00.000Z', type: 'Call', note: 'Caught up on her trip',
})

describe('timeline page wire (Rule #9)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useScopeStore.setState({ scope: EVERYONE })
    useRefreshStore.setState({ logNonce: 0 })
  })

  it('loads getTimelineData on mount and renders the loaded interaction', async () => {
    mockedGetTimelineData.mockResolvedValue({ interactions: [timelineInteraction], people })

    render(<TimelinePage />)

    await waitFor(() => expect(mockedGetTimelineData).toHaveBeenCalled())
    expect(await screen.findByText('Caught up on her trip')).toBeInTheDocument()
  })

  it('renders a role=alert error state when getTimelineData returns {error} (Rule #8), with no feed row', async () => {
    mockedGetTimelineData.mockResolvedValue({ error: 'Could not load your timeline. Please try again.' })

    render(<TimelinePage />)

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load your timeline. Please try again.')
    expect(screen.queryByText('Caught up on her trip')).not.toBeInTheDocument()
  })

  it('re-fetches getTimelineData when a logged interaction bumps logNonce (T7 refresh subscriber)', async () => {
    mockedGetTimelineData.mockResolvedValue({ interactions: [timelineInteraction], people })

    render(<TimelinePage />)
    await waitFor(() => expect(mockedGetTimelineData).toHaveBeenCalledTimes(1))

    act(() => useRefreshStore.getState().bumpLog())

    await waitFor(() => expect(mockedGetTimelineData).toHaveBeenCalledTimes(2))
  })

  it('clicking a person\'s name button scopes to them and navigates to their profile', async () => {
    const user = userEvent.setup()
    mockedGetTimelineData.mockResolvedValue({ interactions: [timelineInteraction], people })

    render(<TimelinePage />)

    await screen.findByText('Caught up on her trip')
    await user.click(screen.getByRole('button', { name: 'Lena Marchetti' }))

    expect(nav.push).toHaveBeenCalledWith('/profile/p-lena')
    expect(useScopeStore.getState().scope).toEqual({ kind: 'person', id: 'p-lena', name: 'Lena Marchetti' })
  })
})
