import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Toggle } from './Toggle'
import { SegmentedControl } from './SegmentedControl'
import { Avatar } from './Avatar'
import { tokens } from '@/src/design/tokens'
import { avatarHue } from '@/src/domain/people'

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

describe('Toggle', () => {
  it('exposes checked state and flips on click', async () => {
    const onChange = vi.fn()
    render(<Toggle checked={false} onChange={onChange} label="App lock" />)
    const sw = screen.getByRole('switch', { name: 'App lock' })
    expect(sw).toHaveAttribute('aria-checked', 'false')
    await userEvent.click(sw)
    expect(onChange).toHaveBeenCalledWith(true)
  })

  it('reflects the on-state via aria-checked and moves the knob to the 27px position, distinct from the 4px off-position', () => {
    render(<Toggle checked={true} onChange={() => {}} label="App lock on" />)
    const onSwitch = screen.getByRole('switch', { name: 'App lock on' })
    expect(onSwitch).toHaveAttribute('aria-checked', 'true')
    const onKnob = onSwitch.querySelector('span') as HTMLElement
    expect(onKnob.style.left).toBe('27px')

    render(<Toggle checked={false} onChange={() => {}} label="App lock off" />)
    const offKnob = screen.getByRole('switch', { name: 'App lock off' }).querySelector('span') as HTMLElement
    expect(offKnob.style.left).toBe('4px')
    expect(onKnob.style.left).not.toBe(offKnob.style.left)
  })

  it('uses the amber gradient background when checked and variant="amber", distinct from the default indigo ctaGradient', () => {
    render(<Toggle checked={true} onChange={() => {}} label="Reminders" variant="amber" />)
    const sw = screen.getByRole('switch', { name: 'Reminders' })
    expect(sw.style.background).toContain(toRgb(tokens.accent.amber))
    expect(sw.style.background).not.toBe(renderedBackground(tokens.accent.ctaGradient))
  })

  it('uses the default indigo ctaGradient background when checked with the default ("indigo") variant', () => {
    render(<Toggle checked={true} onChange={() => {}} label="Notifications" />)
    const sw = screen.getByRole('switch', { name: 'Notifications' })
    expect(sw.style.background).toBe(renderedBackground(tokens.accent.ctaGradient))
  })
})

describe('SegmentedControl', () => {
  it('marks the selected option and reports changes', async () => {
    const onChange = vi.fn()
    render(<SegmentedControl options={['Month','Split','Agenda','List']} value="Month" onChange={onChange} />)
    expect(screen.getByRole('button', { name: 'Month' })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'Agenda' }))
    expect(onChange).toHaveBeenCalledWith('Agenda')
  })

  it('marks an inactive option with aria-pressed=false and the inactive styling (transparent background, label-colored text)', () => {
    render(<SegmentedControl options={['Month','Split','Agenda','List']} value="Month" onChange={() => {}} />)
    const inactive = screen.getByRole('button', { name: 'Agenda' })
    expect(inactive).toHaveAttribute('aria-pressed', 'false')
    expect(inactive.style.background).toBe('transparent')
    expect(inactive.style.color).toBe(toRgb(tokens.text.label))
  })
})

describe('Avatar', () => {
  it('shows initials for the name', () => {
    render(<Avatar name="Lena Marchetti" />)
    expect(screen.getByText('LM')).toBeInTheDocument()
  })

  it('uses an explicit hue instead of deriving one from the name', () => {
    render(<Avatar name="Lena Marchetti" hue={248} />)
    const el = screen.getByText('LM')
    expect(el.style.background).toBe(renderedBackground(tokens.avatarGradient(248)))
    expect(el.style.background).not.toBe(renderedBackground(tokens.avatarGradient(avatarHue('Lena Marchetti'))))
  })

  it('derives the hue from the name via avatarHue when no explicit hue is provided', () => {
    render(<Avatar name="Lena Marchetti" />)
    const el = screen.getByText('LM')
    expect(el.style.background).toBe(renderedBackground(tokens.avatarGradient(avatarHue('Lena Marchetti'))))
  })
})
