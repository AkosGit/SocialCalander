import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { NavRail } from './NavRail'
import { useScopeStore } from '@/src/state/scopeStore'
import { EVERYONE } from '@/src/domain/scope'

// NavRail derives the active route from the router, so the router has to exist
// even when a test pins `activePath` explicitly.
vi.mock('next/navigation', () => ({ usePathname: () => '/calendar' }))

describe('NavRail', () => {
  beforeEach(() => { useScopeStore.setState({ scope: EVERYONE }) })

  it('marks the active item pressed via aria-current', () => {
    render(<NavRail activePath="/tasks" personScope={null} />)
    expect(screen.getByRole('link', { name: /Tasks/ })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: /Map/ })).not.toHaveAttribute('aria-current')
  })
  it('falls back to the current pathname when no override is given', () => {
    render(<NavRail personScope={null} />)
    expect(screen.getByRole('link', { name: /Events/ })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: /Tasks/ })).not.toHaveAttribute('aria-current')
  })
  it('hides Profile with no person scope and shows it when scoped', () => {
    const { rerender } = render(<NavRail activePath="/calendar" personScope={null} />)
    expect(screen.queryByRole('link', { name: /Profile/ })).toBeNull()
    rerender(<NavRail activePath="/calendar" personScope={{ id: 'lena', name: 'Lena Marchetti' }} />)
    expect(screen.getByRole('link', { name: /Profile/ })).toHaveAttribute('href', '/profile/lena')
  })

  it('derives the Profile item from the store when personScope is omitted (Rule #9)', () => {
    useScopeStore.setState({ scope: { kind: 'person', id: 'lena', name: 'Lena Marchetti' } })
    render(<NavRail activePath="/calendar" />)
    expect(screen.getByRole('link', { name: /Profile/ })).toHaveAttribute('href', '/profile/lena')
  })

  it('shows no Profile item when personScope is omitted and the store scope is Everyone', () => {
    useScopeStore.setState({ scope: EVERYONE })
    render(<NavRail activePath="/calendar" />)
    expect(screen.queryByRole('link', { name: /Profile/ })).toBeNull()
  })

  it('an explicit null personScope forces no Profile even when the store holds a person scope', () => {
    useScopeStore.setState({ scope: { kind: 'person', id: 'lena', name: 'Lena Marchetti' } })
    render(<NavRail activePath="/calendar" personScope={null} />)
    expect(screen.queryByRole('link', { name: /Profile/ })).toBeNull()
  })
})
