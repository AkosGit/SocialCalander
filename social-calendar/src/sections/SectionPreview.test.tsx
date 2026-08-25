import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { SectionPreview } from './SectionPreview'
import { tokens } from '@/src/design/tokens'
import type { SectionTemplate, TemplateInput } from '@/src/data/schema'

// jsdom normalizes inline hex colors to `rgb(r, g, b)`; mirrors SectionCard.test.tsx's helper.
function toRgb(hex: string): string {
  const n = parseInt(hex.replace('#', ''), 16)
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`
}

function draft(overrides: Partial<SectionTemplate> = {}): SectionTemplate {
  return { title: 'Coffee', description: '', sensitive: false, inputs: [{ label: 'Note', type: 'text' }], ...overrides }
}

describe('SectionPreview — sample values (composite)', () => {
  const inputs: TemplateInput[] = [
    { label: 'Note', type: 'text' },
    { label: 'Loves', type: 'tags' },
    { label: 'Flavor', type: 'choice', options: ['Oat', 'Black'] },
    { label: 'Anniversary', type: 'rdate' },
    { label: 'Spot', type: 'location' },
    { label: 'Closeness', type: 'rating' },
  ]

  it('renders the heading and the real previewModel sample value for each input type', () => {
    render(<SectionPreview draft={draft({ title: 'Everything', inputs })} />)

    expect(screen.getByText('How it looks on a profile')).toBeInTheDocument()
    expect(screen.getByText('Everything')).toBeInTheDocument()

    // text sample
    expect(screen.getByText('Sample value')).toBeInTheDocument()
    // tags sample
    expect(screen.getByText('example')).toBeInTheDocument()
    expect(screen.getByText('another')).toBeInTheDocument()
    // choice: the row's own options render, first selected
    expect(screen.getByText('Oat')).toBeInTheDocument()
    expect(screen.getByText('Black')).toBeInTheDocument()
    // rdate: formatted date + recurring badge (proves 'rdate' → date + recurring:true)
    expect(screen.getByText(/18 Jul 2026/)).toBeInTheDocument()
    expect(screen.getByText(/· yearly/)).toBeInTheDocument()
    // location sample
    expect(screen.getByText('Bar Luce, Milan')).toBeInTheDocument()
    // rating sample
    expect(screen.getByText('4 / 5')).toBeInTheDocument()
  })

  it('composite inputs each carry an uppercase micro-label above the value', () => {
    render(<SectionPreview draft={draft({ inputs })} />)
    const microLabel = screen.getByText('Flavor')
    expect(microLabel).toHaveStyle({ textTransform: 'uppercase' })
    expect(screen.getByText('Anniversary')).toBeInTheDocument()
  })
})

describe('SectionPreview — simple (1 input)', () => {
  it('renders the single value with NO micro-label (the title stands in as the label)', () => {
    render(<SectionPreview draft={draft({ title: 'Likes', inputs: [{ label: 'Likes', type: 'tags' }] })} />)
    // The tags sample renders...
    expect(screen.getByText('example')).toBeInTheDocument()
    // ...and "Likes" appears exactly once (the title), proving no separate micro-label.
    expect(screen.getAllByText('Likes')).toHaveLength(1)
  })
})

describe('SectionPreview — sensitive', () => {
  it('shows the amber lock and hides the sample inputs, plus the sensitive badge', () => {
    render(<SectionPreview draft={draft({ title: 'Health', sensitive: true, inputs: [{ label: 'Allergies', type: 'tags' }] })} />)

    const lock = screen.getByText('🔒 Hidden — tap to reveal')
    expect(lock).toBeInTheDocument()
    expect(lock).toHaveStyle({ color: toRgb(tokens.accent.amber) })
    // The sample input value must NOT be rendered when sensitive.
    expect(screen.queryByText('example')).not.toBeInTheDocument()
    // The title-row badge.
    const badge = screen.getByText('sensitive')
    expect(badge.style.color).toBe(toRgb(tokens.accent.amber))
  })
})

describe('SectionPreview — fallbacks', () => {
  it('blank title falls back to "Section name" and blank input labels to "Untitled input"', () => {
    render(
      <SectionPreview
        draft={draft({ title: '   ', inputs: [{ label: '', type: 'tags' }, { label: '  ', type: 'text' }] })}
      />,
    )
    expect(screen.getByText('Section name')).toBeInTheDocument()
    // Two composite inputs, both blank-labelled → two "Untitled input" micro-labels.
    expect(screen.getAllByText('Untitled input')).toHaveLength(2)
  })
})

describe('SectionPreview — description', () => {
  it('renders a non-empty description and omits an empty / whitespace-only one', () => {
    const { rerender } = render(<SectionPreview draft={draft({ description: 'A short hint' })} />)
    expect(screen.getByText('A short hint')).toBeInTheDocument()

    rerender(<SectionPreview draft={draft({ description: '' })} />)
    expect(screen.queryByText('A short hint')).not.toBeInTheDocument()

    rerender(<SectionPreview draft={draft({ description: '   ' })} />)
    expect(screen.queryByText('A short hint')).not.toBeInTheDocument()
  })
})
