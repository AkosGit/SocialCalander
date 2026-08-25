import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { InputRenderer } from './InputRenderer'
import { tokens } from '@/src/design/tokens'

// jsdom's CSSOM normalizes hex colors assigned via inline `style.color`/`style.background`
// (including hex colors embedded inside `linear-gradient(...)`) to `rgb(r, g, b)` form. `toRgb`
// mirrors that normalization for a plain hex color; `renderedBackground` probes it for a full
// gradient string by round-tripping the value through a throwaway element — same pattern as
// `src/ui/controls.test.tsx` / `src/ui/surfaces.test.tsx`, so assertions compare against what
// jsdom actually renders rather than a hand-computed duplicate.
function toRgb(hex: string): string {
  const n = parseInt(hex.replace('#', ''), 16)
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`
}
function renderedBackground(value: string): string {
  const probe = document.createElement('div')
  probe.style.background = value
  return probe.style.background
}

// The exact rating-on gradient from the roadmap (Appendix A). Not in tokens.ts — duplicated
// here deliberately so the test pins the literal value, independent of the renderer's local const.
const RATING_ON_GRADIENT = 'linear-gradient(145deg,#E0A65F,#E8B978)'

describe('InputRenderer', () => {
  describe('text', () => {
    it('renders the string value as body text', () => {
      render(<InputRenderer input={{ type: 'text', label: 'Notes', value: 'Hello there' }} />)
      expect(screen.getByText('Hello there')).toBeInTheDocument()
    })
    it('renders an em-dash in muted color when empty', () => {
      render(<InputRenderer input={{ type: 'text', label: 'Notes', value: '' }} />)
      const el = screen.getByText('—')
      expect(el.style.color).toBe(toRgb(tokens.text.muted))
    })
  })

  describe('tags', () => {
    it('renders each tag as a chip', () => {
      render(<InputRenderer input={{ type: 'tags', label: 'Tags', value: ['red', 'blue'] }} />)
      expect(screen.getByText('red')).toBeInTheDocument()
      expect(screen.getByText('blue')).toBeInTheDocument()
    })
    it('renders an em-dash when empty', () => {
      render(<InputRenderer input={{ type: 'tags', label: 'Tags', value: [] }} />)
      expect(screen.getByText('—')).toBeInTheDocument()
    })
  })

  describe('bullets', () => {
    it('renders each item as a list item', () => {
      render(<InputRenderer input={{ type: 'bullets', label: 'Notes', value: ['One', 'Two', 'Three'] }} />)
      const items = screen.getAllByRole('listitem')
      expect(items.map((i) => i.textContent)).toEqual(['One', 'Two', 'Three'])
    })
    it('renders an em-dash when empty', () => {
      render(<InputRenderer input={{ type: 'bullets', label: 'Notes', value: [] }} />)
      expect(screen.getByText('—')).toBeInTheDocument()
    })
  })

  describe('fields', () => {
    it('renders each k as an uppercase micro-label and each v as body text', () => {
      render(
        <InputRenderer
          input={{ type: 'fields', label: 'Info', value: [{ k: 'Name', v: 'Lena' }, { k: 'City', v: 'Milan' }] }}
        />,
      )
      const nameLabel = screen.getByText('Name')
      expect(nameLabel.style.textTransform).toBe('uppercase')
      expect(nameLabel.style.color).toBe(toRgb(tokens.text.label))
      expect(screen.getByText('Lena')).toBeInTheDocument()
      expect(screen.getByText('City')).toBeInTheDocument()
      expect(screen.getByText('Milan')).toBeInTheDocument()
    })
    it('renders an em-dash when empty', () => {
      render(<InputRenderer input={{ type: 'fields', label: 'Info', value: [] }} />)
      expect(screen.getByText('—')).toBeInTheDocument()
    })
  })

  describe('number', () => {
    it('renders the number in emphasis', () => {
      render(<InputRenderer input={{ type: 'number', label: 'Count', value: 42 }} />)
      const el = screen.getByText('42')
      expect(el.style.color).toBe(toRgb(tokens.text.h1))
    })
    it('renders an em-dash when null', () => {
      render(<InputRenderer input={{ type: 'number', label: 'Count', value: null }} />)
      expect(screen.getByText('—')).toBeInTheDocument()
    })
  })

  describe('date', () => {
    it('formats 1994-03-14 as "14 Mar 1994" in pinkText, no yearly suffix', () => {
      render(<InputRenderer input={{ type: 'date', label: 'Birthday', value: '1994-03-14', recurring: false }} />)
      const el = screen.getByText('14 Mar 1994')
      expect(el.style.color).toBe(toRgb(tokens.accent.pinkText))
    })
    it('appends " · yearly" when recurring is true', () => {
      render(<InputRenderer input={{ type: 'date', label: 'Birthday', value: '1994-03-14', recurring: true }} />)
      expect(screen.getByText('14 Mar 1994 · yearly')).toBeInTheDocument()
    })
    it('does not append " · yearly" when recurring is false', () => {
      const { container } = render(
        <InputRenderer input={{ type: 'date', label: 'Birthday', value: '1994-03-14', recurring: false }} />,
      )
      expect(container.textContent).not.toContain('yearly')
    })
    it('renders an em-dash when value is empty', () => {
      render(<InputRenderer input={{ type: 'date', label: 'Birthday', value: '', recurring: false }} />)
      expect(screen.getByText('—')).toBeInTheDocument()
    })
  })

  describe('choice', () => {
    it('marks the option matching value as selected and the rest as unselected', () => {
      render(<InputRenderer input={{ type: 'choice', label: 'Status', value: 'B', options: ['A', 'B', 'C'] }} />)
      expect(screen.getByText('B')).toHaveAttribute('data-selected', 'true')
      expect(screen.getByText('A')).toHaveAttribute('data-selected', 'false')
      expect(screen.getByText('C')).toHaveAttribute('data-selected', 'false')
    })
    it('marks no option as selected when value is empty', () => {
      render(<InputRenderer input={{ type: 'choice', label: 'Status', value: '', options: ['A', 'B'] }} />)
      expect(screen.getByText('A')).toHaveAttribute('data-selected', 'false')
      expect(screen.getByText('B')).toHaveAttribute('data-selected', 'false')
    })
  })

  describe('toggle', () => {
    it('renders "Yes" when true', () => {
      render(<InputRenderer input={{ type: 'toggle', label: 'Active', value: true }} />)
      expect(screen.getByText('Yes')).toBeInTheDocument()
    })
    it('renders "No" when false', () => {
      render(<InputRenderer input={{ type: 'toggle', label: 'Active', value: false }} />)
      expect(screen.getByText('No')).toBeInTheDocument()
    })
  })

  describe('rating', () => {
    it('fills all dots and shows "5 / 5" when value equals max', () => {
      const { container } = render(<InputRenderer input={{ type: 'rating', label: 'Closeness', value: 5, max: 5 }} />)
      expect(container.querySelectorAll('[data-filled]')).toHaveLength(5)
      expect(container.querySelectorAll('[data-filled="true"]')).toHaveLength(5)
      expect(screen.getByText('5 / 5')).toBeInTheDocument()
    })
    it('fills value-of-max dots and shows "3 / 5"', () => {
      const { container } = render(<InputRenderer input={{ type: 'rating', label: 'Closeness', value: 3, max: 5 }} />)
      expect(container.querySelectorAll('[data-filled]')).toHaveLength(5)
      expect(container.querySelectorAll('[data-filled="true"]')).toHaveLength(3)
      expect(container.querySelectorAll('[data-filled="false"]')).toHaveLength(2)
      expect(screen.getByText('3 / 5')).toBeInTheDocument()
    })
    it('uses the exact rating-on gradient background for filled dots', () => {
      const { container } = render(<InputRenderer input={{ type: 'rating', label: 'Closeness', value: 1, max: 1 }} />)
      const dot = container.querySelector('[data-filled="true"]') as HTMLElement
      expect(dot.style.background).toBe(renderedBackground(RATING_ON_GRADIENT))
    })
  })

  describe('link', () => {
    it('renders an anchor opening a new tab, name is text', () => {
      render(<InputRenderer input={{ type: 'link', label: 'Site', value: 'https://example.com', text: 'Example' }} />)
      const a = screen.getByRole('link', { name: 'Example' })
      expect(a).toHaveAttribute('href', 'https://example.com')
      expect(a).toHaveAttribute('target', '_blank')
      expect(a.getAttribute('rel')).toContain('noopener')
    })
    it('uses the url as the name when text is empty', () => {
      render(<InputRenderer input={{ type: 'link', label: 'Site', value: 'https://example.com', text: '' }} />)
      expect(screen.getByRole('link', { name: 'https://example.com' })).toBeInTheDocument()
    })
    it('renders an em-dash instead of a broken link when value is empty', () => {
      render(<InputRenderer input={{ type: 'link', label: 'Site', value: '', text: '' }} />)
      expect(screen.queryByRole('link')).not.toBeInTheDocument()
      expect(screen.getByText('—')).toBeInTheDocument()
    })
  })

  describe('location', () => {
    it('renders the place and a pin marker', () => {
      render(
        <InputRenderer
          input={{ type: 'location', label: 'Home', value: { place: 'Milan, Italy', lat: 45.46, lng: 9.19 } }}
        />,
      )
      expect(screen.getByText('Milan, Italy')).toBeInTheDocument()
      expect(screen.getByText('📍')).toBeInTheDocument()
    })
    it('renders an em-dash when place is empty', () => {
      render(<InputRenderer input={{ type: 'location', label: 'Home', value: { place: '', lat: null, lng: null } }} />)
      expect(screen.getByText('—')).toBeInTheDocument()
    })
  })
})
