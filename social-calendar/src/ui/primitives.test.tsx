import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NeuButton } from './NeuButton'
import { Chip } from './Chip'
import { NeuSurface } from './NeuSurface'
import { tokens } from '@/src/design/tokens'

// jsdom's CSSOM normalizes hex colors assigned via inline `style.background` to
// `rgb(r, g, b)`. This mirrors that normalization so assertions can compare
// against the real `tokens` values instead of a hardcoded duplicate string.
function toRgb(hex: string): string {
  const n = parseInt(hex.replace('#', ''), 16)
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`
}

describe('NeuButton', () => {
  it('renders children and fires onClick', async () => {
    const onClick = vi.fn()
    render(<NeuButton onClick={onClick}>Save</NeuButton>)
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onClick).toHaveBeenCalledOnce()
  })
  it('does not fire when disabled', async () => {
    const onClick = vi.fn()
    render(<NeuButton disabled onClick={onClick}>Save</NeuButton>)
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onClick).not.toHaveBeenCalled()
  })
})

describe('Chip', () => {
  it('marks the active chip with aria-pressed', () => {
    render(<Chip active onClick={() => {}}>Family</Chip>)
    expect(screen.getByRole('button', { name: 'Family' })).toHaveAttribute('aria-pressed', 'true')
  })
  it('marks the inactive chip with aria-pressed false and the inset background', () => {
    render(<Chip active={false} onClick={() => {}}>Family</Chip>)
    const btn = screen.getByRole('button', { name: 'Family' })
    expect(btn).toHaveAttribute('aria-pressed', 'false')
    expect(btn.style.background).toBe(toRgb(tokens.surface.inset))
  })
})

describe('NeuSurface', () => {
  it('renders the raised style using tokens.surface.base and the raised shadow', () => {
    const { container } = render(<NeuSurface kind="raised">Raised</NeuSurface>)
    const el = container.firstChild as HTMLElement
    expect(el.style.background).toBe(toRgb(tokens.surface.base))
    expect(el.style.boxShadow).toBe(tokens.shadow('raised', 'card'))
  })
  it('renders the inset style using tokens.surface.inset and the inset shadow', () => {
    const { container } = render(<NeuSurface kind="inset">Inset</NeuSurface>)
    const el = container.firstChild as HTMLElement
    expect(el.style.background).toBe(toRgb(tokens.surface.inset))
    expect(el.style.boxShadow).toBe(tokens.shadow('inset', 'input'))
  })
  it('honours an explicit size for its kind', () => {
    const { container } = render(<NeuSurface size="cardXL">Big</NeuSurface>)
    expect((container.firstChild as HTMLElement).style.boxShadow).toBe(tokens.shadow('raised', 'cardXL'))
  })
})
