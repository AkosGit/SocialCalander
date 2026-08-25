import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { GlobalShortcuts } from './GlobalShortcuts'
import { useScopeStore } from '@/src/state/scopeStore'
import { useLogModalStore } from '@/src/state/logModalStore'
import { EVERYONE } from '@/src/domain/scope'

const nav = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push }),
}))

describe('GlobalShortcuts — L opens the Log modal (T7)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useScopeStore.setState({ scope: EVERYONE })
    useLogModalStore.setState({ open: false, personId: undefined })
  })

  it('pressing l under everyone scope opens the log modal with no preselected person', () => {
    render(<GlobalShortcuts />)
    fireEvent.keyDown(window, { key: 'l' })
    expect(useLogModalStore.getState().open).toBe(true)
    expect(useLogModalStore.getState().personId).toBeUndefined()
  })

  it('pressing l under person scope preselects the scoped person', () => {
    useScopeStore.getState().showPerson('p-lena', 'Lena Marchetti')
    render(<GlobalShortcuts />)
    fireEvent.keyDown(window, { key: 'l' })
    expect(useLogModalStore.getState().open).toBe(true)
    expect(useLogModalStore.getState().personId).toBe('p-lena')
  })

  it('does not open when typing in an input', () => {
    render(<><input aria-label="field" /><GlobalShortcuts /></>)
    fireEvent.keyDown(screen.getByLabelText('field'), { key: 'l' })
    expect(useLogModalStore.getState().open).toBe(false)
  })

  it('an existing route key (m) still pushes the route', () => {
    render(<GlobalShortcuts />)
    fireEvent.keyDown(window, { key: 'm' })
    expect(nav.push).toHaveBeenCalledWith('/map')
    expect(useLogModalStore.getState().open).toBe(false)
  })
})
