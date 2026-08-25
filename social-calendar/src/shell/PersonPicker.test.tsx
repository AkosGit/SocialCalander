import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PersonPicker } from './PersonPicker'
import { useScopeStore } from '@/src/state/scopeStore'
import { EVERYONE } from '@/src/domain/scope'
import type { CircleDoc, PersonDoc } from '@/src/data/schema'

const nav = vi.hoisted(() => ({ path: '/calendar', push: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push }),
  usePathname: () => nav.path,
}))

function person(overrides: Partial<PersonDoc>): PersonDoc {
  return {
    $id: 'p0', name: 'Person', circleId: 'family', city: '', country: '', hue: 0,
    cadence: { every: 2, unit: 'weeks' }, lastContactAt: '2026-07-20T00:00:00.000Z', addr: '',
    lat: null, lng: null, bday: '', tz: null, archived: false, snoozedUntil: '', updatedAt: '', ...overrides,
  }
}

const now = new Date('2026-07-24T00:00:00.000Z')
const circles: CircleDoc[] = [
  { $id: 'family', name: 'Family', order: 0 },
  { $id: 'work', name: 'Work', order: 1 },
]
const people: PersonDoc[] = [
  // 53 days since contact, 14-day cadence → overdue; city Milan
  person({ $id: 'lena', name: 'Lena Marchetti', city: 'Milan', circleId: 'family', lastContactAt: '2026-06-01T00:00:00.000Z' }),
  // 4 days since contact, 14-day cadence → not overdue; city Berlin
  person({ $id: 'sam', name: 'Sam Whitaker', city: 'Berlin', circleId: 'work', lastContactAt: '2026-07-20T00:00:00.000Z' }),
]

function renderPicker(onClose = vi.fn()) {
  render(<PersonPicker people={people} circles={circles} now={now} onClose={onClose} />)
  return onClose
}

describe('PersonPicker', () => {
  beforeEach(() => {
    nav.path = '/calendar'
    nav.push.mockClear()
    useScopeStore.setState({ scope: EVERYONE })
  })

  it('filters the list by name as you type', async () => {
    renderPicker()
    await userEvent.type(screen.getByPlaceholderText('Search people…'), 'Sam')

    expect(screen.getByRole('button', { name: /Sam Whitaker/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Lena Marchetti/ })).toBeNull()
  })

  it('filters the list by city as you type (Milan narrows to Lena)', async () => {
    renderPicker()
    await userEvent.type(screen.getByPlaceholderText('Search people…'), 'Milan')

    expect(screen.getByRole('button', { name: /Lena Marchetti/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Sam Whitaker/ })).toBeNull()
  })

  it('picking a person scopes to them, routes to their profile, and closes', async () => {
    const onClose = renderPicker()
    await userEvent.click(screen.getByRole('button', { name: /Lena Marchetti/ }))

    expect(useScopeStore.getState().scope).toEqual({ kind: 'person', id: 'lena', name: 'Lena Marchetti' })
    expect(nav.push).toHaveBeenCalledWith('/profile/lena')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('picking a circle group while on a Profile route scopes to it and routes to the map', async () => {
    nav.path = '/profile/lena'
    const onClose = renderPicker()
    await userEvent.click(screen.getByRole('button', { name: /Work/ }))

    expect(useScopeStore.getState().scope).toEqual({ kind: 'circle', id: 'work', name: 'Work' })
    expect(nav.push).toHaveBeenCalledWith('/map')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('picking Everyone while on a Profile route scopes to Everyone and routes to the map', async () => {
    nav.path = '/profile/lena'
    useScopeStore.setState({ scope: { kind: 'circle', id: 'work', name: 'Work' } })
    const onClose = renderPicker()
    await userEvent.click(screen.getByRole('button', { name: 'Everyone' }))

    expect(useScopeStore.getState().scope).toEqual(EVERYONE)
    expect(nav.push).toHaveBeenCalledWith('/map')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('marks an overdue person with the amber dot and leaves a non-overdue person unmarked', () => {
    renderPicker()
    const lena = screen.getByRole('button', { name: /Lena Marchetti/ })
    const sam = screen.getByRole('button', { name: /Sam Whitaker/ })

    expect(within(lena).getByRole('img', { name: 'Overdue' })).toBeInTheDocument()
    expect(within(sam).queryByRole('img', { name: 'Overdue' })).toBeNull()
  })

  it('shows the empty state when the query matches nobody', async () => {
    renderPicker()
    await userEvent.type(screen.getByPlaceholderText('Search people…'), 'zzzzz')

    expect(screen.getByText('No people match that search.')).toBeInTheDocument()
  })
})
