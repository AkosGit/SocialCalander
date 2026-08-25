import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Modal } from './Modal'
import { StatTile } from './StatTile'
import { ProgressBar } from './ProgressBar'
import { EmptyState } from './EmptyState'
import { tokens } from '@/src/design/tokens'

// jsdom's CSSOM normalizes hex/hsl colors assigned via inline `style.background` — including
// colors embedded inside `linear-gradient(...)` — to `rgb(r, g, b)` form (confirmed empirically
// via a standalone jsdom probe). `toRgb` mirrors that normalization for a plain hex color;
// `renderedBackground` probes it for a full gradient string by round-tripping the value through
// a throwaway element, so assertions compare against what jsdom actually renders for a given
// token value rather than a hand-computed duplicate.
function toRgb(hex: string): string {
  const n = parseInt(hex.replace('#', ''), 16)
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`
}
function renderedBackground(value: string): string {
  const probe = document.createElement('div')
  probe.style.background = value
  return probe.style.background
}

describe('Modal', () => {
  it('renders nothing when closed', () => {
    const { container } = render(<Modal open={false} onClose={() => {}} title="X"><p>body</p></Modal>)
    expect(container).toBeEmptyDOMElement()
  })
  it('closes on backdrop click but not on content click', async () => {
    const onClose = vi.fn()
    render(<Modal open onClose={onClose} title="New person"><p>body</p></Modal>)
    expect(screen.getByText('New person')).toBeInTheDocument()
    await userEvent.click(screen.getByText('body'))
    expect(onClose).not.toHaveBeenCalled()
    await userEvent.click(screen.getByTestId('modal-backdrop'))
    expect(onClose).toHaveBeenCalledOnce()
  })
})

describe('StatTile', () => {
  it('renders its label and value text', () => {
    render(<StatTile label="Total events" value="42" />)
    expect(screen.getByText('Total events')).toBeInTheDocument()
    expect(screen.getByText('42')).toBeInTheDocument()
  })

  it('defaults to the neutral color when no tone prop is given', () => {
    render(<StatTile label="Total events" value="42" />)
    const value = screen.getByText('42')
    expect(value.style.color).toBe(toRgb(tokens.text.h1))
  })

  it('uses the teal accent color when tone="positive"', () => {
    render(<StatTile label="Completed" value="18" tone="positive" />)
    const value = screen.getByText('18')
    expect(value.style.color).toBe(toRgb(tokens.accent.teal))
    expect(value.style.color).not.toBe(toRgb(tokens.text.h1))
  })

  it('uses the amber accent color when tone="warning"', () => {
    render(<StatTile label="Overdue" value="5" tone="warning" />)
    const value = screen.getByText('5')
    expect(value.style.color).toBe(toRgb(tokens.accent.amber))
  })

  it('uses the indigoBright accent color when tone="accent"', () => {
    render(<StatTile label="Streak" value="7 days" tone="accent" />)
    const value = screen.getByText('7 days')
    expect(value.style.color).toBe(toRgb(tokens.accent.indigoBright))
  })
})

describe('ProgressBar', () => {
  it('passes a mid-range pct through unchanged', () => {
    const { container } = render(<ProgressBar pct={42} />)
    const track = container.firstElementChild as HTMLElement
    const fill = track.firstElementChild as HTMLElement
    expect(fill.style.width).toBe('42%')
  })

  it('clamps a negative pct to 0%', () => {
    const { container } = render(<ProgressBar pct={-20} />)
    const track = container.firstElementChild as HTMLElement
    const fill = track.firstElementChild as HTMLElement
    expect(fill.style.width).toBe('0%')
  })

  it('clamps a pct above 100 to 100%', () => {
    const { container } = render(<ProgressBar pct={140} />)
    const track = container.firstElementChild as HTMLElement
    const fill = track.firstElementChild as HTMLElement
    expect(fill.style.width).toBe('100%')
  })

  it('defaults fill to the cta gradient when no fill prop is given', () => {
    const { container } = render(<ProgressBar pct={50} />)
    const track = container.firstElementChild as HTMLElement
    const fill = track.firstElementChild as HTMLElement
    expect(fill.style.background).toBe(renderedBackground(tokens.accent.ctaGradient))
  })

  it('uses an explicit fill color instead of the default cta gradient', () => {
    const { container } = render(<ProgressBar pct={50} fill={tokens.accent.teal} />)
    const track = container.firstElementChild as HTMLElement
    const fill = track.firstElementChild as HTMLElement
    expect(fill.style.background).toBe(toRgb(tokens.accent.teal))
    expect(fill.style.background).not.toBe(renderedBackground(tokens.accent.ctaGradient))
  })
})

describe('EmptyState', () => {
  it('renders its children', () => {
    render(<EmptyState>No events yet</EmptyState>)
    expect(screen.getByText('No events yet')).toBeInTheDocument()
  })
})
