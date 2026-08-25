import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { SeedNotice } from './SeedNotice'

const query = vi.hoisted(() => ({ value: '' }))
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(query.value) }))

describe('SeedNotice', () => {
  it('renders nothing on a normal signup', () => {
    query.value = ''
    const { container } = render(<SeedNotice />)
    expect(container).toBeEmptyDOMElement()
  })
  it('tells the user their defaults are missing when signup flagged it', () => {
    query.value = 'seed=failed'
    render(<SeedNotice />)
    expect(screen.getByRole('status')).toHaveTextContent(/some of your account defaults couldn.t be created/i)
  })
})
