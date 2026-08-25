import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { InputEditor } from './InputEditor'
import type { SectionInput } from '@/src/data/schema'

// The write-side siblings of T4's InputRenderer: given a SectionInput, each editor renders the
// current value and, on a user edit, calls onChange with a valid, SAME-`type` SectionInput
// (nothing lost, no discriminant switched). Every assertion pins the exact onChange payload, so
// deleting the editor (rendering nothing) fails the test — non-vacuous by construction.

describe('InputEditor — text', () => {
  it('renders the current value and emits the edited string', () => {
    const onChange = vi.fn()
    const input: SectionInput = { type: 'text', label: 'Notes', value: 'hi' }
    render(<InputEditor input={input} onChange={onChange} />)
    const field = screen.getByLabelText('Notes')
    expect(field).toHaveValue('hi')
    fireEvent.change(field, { target: { value: 'hello there' } })
    expect(onChange).toHaveBeenCalledWith({ type: 'text', label: 'Notes', value: 'hello there' })
  })
})

describe('InputEditor — number', () => {
  it('renders the current number and emits Number(...) on edit', () => {
    const onChange = vi.fn()
    const input: SectionInput = { type: 'number', label: 'Count', value: 42 }
    render(<InputEditor input={input} onChange={onChange} />)
    const field = screen.getByLabelText('Count')
    expect(field).toHaveValue(42)
    fireEvent.change(field, { target: { value: '7' } })
    expect(onChange).toHaveBeenCalledWith({ type: 'number', label: 'Count', value: 7 })
  })

  it('emits value: null when cleared to empty', () => {
    const onChange = vi.fn()
    const input: SectionInput = { type: 'number', label: 'Count', value: 42 }
    render(<InputEditor input={input} onChange={onChange} />)
    fireEvent.change(screen.getByLabelText('Count'), { target: { value: '' } })
    expect(onChange).toHaveBeenCalledWith({ type: 'number', label: 'Count', value: null })
  })
})

describe('InputEditor — date', () => {
  it('uses a native <input type="date"> (the T1-M5 invalid-date guard)', () => {
    const onChange = vi.fn()
    const input: SectionInput = { type: 'date', label: 'Birthday', value: '1994-03-14', recurring: false }
    render(<InputEditor input={input} onChange={onChange} />)
    const field = screen.getByLabelText('Birthday')
    expect(field).toHaveAttribute('type', 'date')
    expect(field).toHaveValue('1994-03-14')
  })

  it('emits the new zero-padded YYYY-MM-DD, keeping recurring', () => {
    const onChange = vi.fn()
    const input: SectionInput = { type: 'date', label: 'Birthday', value: '1994-03-14', recurring: false }
    render(<InputEditor input={input} onChange={onChange} />)
    fireEvent.change(screen.getByLabelText('Birthday'), { target: { value: '2020-05-01' } })
    expect(onChange).toHaveBeenCalledWith({
      type: 'date',
      label: 'Birthday',
      value: '2020-05-01',
      recurring: false,
    })
  })

  it('toggling recurring keeps the date value', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const input: SectionInput = { type: 'date', label: 'Birthday', value: '1994-03-14', recurring: false }
    render(<InputEditor input={input} onChange={onChange} />)
    await user.click(screen.getByRole('switch', { name: 'Birthday recurring' }))
    expect(onChange).toHaveBeenCalledWith({
      type: 'date',
      label: 'Birthday',
      value: '1994-03-14',
      recurring: true,
    })
  })
})

describe('InputEditor — choice', () => {
  it('marks the current value selected and emits the clicked option', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const input: SectionInput = { type: 'choice', label: 'Roast', value: 'Light', options: ['Light', 'Medium', 'Dark'] }
    render(<InputEditor input={input} onChange={onChange} />)
    expect(screen.getByRole('button', { name: 'Light' })).toHaveAttribute('data-selected', 'true')
    expect(screen.getByRole('button', { name: 'Dark' })).toHaveAttribute('data-selected', 'false')
    await user.click(screen.getByRole('button', { name: 'Dark' }))
    expect(onChange).toHaveBeenCalledWith({
      type: 'choice',
      label: 'Roast',
      value: 'Dark',
      options: ['Light', 'Medium', 'Dark'],
    })
  })
})

describe('InputEditor — toggle', () => {
  it('renders the switch state and flips the boolean', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const input: SectionInput = { type: 'toggle', label: 'Active', value: false }
    render(<InputEditor input={input} onChange={onChange} />)
    const sw = screen.getByRole('switch', { name: 'Active' })
    expect(sw).toHaveAttribute('aria-checked', 'false')
    await user.click(sw)
    expect(onChange).toHaveBeenCalledWith({ type: 'toggle', label: 'Active', value: true })
  })
})

describe('InputEditor — rating', () => {
  it('renders max dots and sets value to the clicked dot', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const input: SectionInput = { type: 'rating', label: 'Closeness', value: 2, max: 5 }
    render(<InputEditor input={input} onChange={onChange} />)
    expect(screen.getAllByRole('button', { name: /^Set Closeness to/ })).toHaveLength(5)
    await user.click(screen.getByRole('button', { name: 'Set Closeness to 4' }))
    expect(onChange).toHaveBeenCalledWith({ type: 'rating', label: 'Closeness', value: 4, max: 5 })
  })
})

describe('InputEditor — link', () => {
  it('edits the url without disturbing the display text', () => {
    const onChange = vi.fn()
    const input: SectionInput = { type: 'link', label: 'Site', value: 'https://a.com', text: 'A' }
    render(<InputEditor input={input} onChange={onChange} />)
    fireEvent.change(screen.getByLabelText('Site URL'), { target: { value: 'https://b.com' } })
    expect(onChange).toHaveBeenCalledWith({ type: 'link', label: 'Site', value: 'https://b.com', text: 'A' })
  })

  it('edits the display text without disturbing the url', () => {
    const onChange = vi.fn()
    const input: SectionInput = { type: 'link', label: 'Site', value: 'https://a.com', text: 'A' }
    render(<InputEditor input={input} onChange={onChange} />)
    fireEvent.change(screen.getByLabelText('Site text'), { target: { value: 'Alpha' } })
    expect(onChange).toHaveBeenCalledWith({ type: 'link', label: 'Site', value: 'https://a.com', text: 'Alpha' })
  })
})

describe('InputEditor — location', () => {
  it('edits the place and preserves lat/lng', () => {
    const onChange = vi.fn()
    const input: SectionInput = { type: 'location', label: 'Home', value: { place: 'Milan', lat: 45.46, lng: 9.19 } }
    render(<InputEditor input={input} onChange={onChange} />)
    const field = screen.getByLabelText('Home place')
    expect(field).toHaveValue('Milan')
    fireEvent.change(field, { target: { value: 'Rome' } })
    expect(onChange).toHaveBeenCalledWith({
      type: 'location',
      label: 'Home',
      value: { place: 'Rome', lat: 45.46, lng: 9.19 },
    })
  })
})

describe('InputEditor — tags', () => {
  it('edits one item without disturbing the others', () => {
    const onChange = vi.fn()
    const input: SectionInput = { type: 'tags', label: 'Likes', value: ['Coffee', 'Hiking'] }
    render(<InputEditor input={input} onChange={onChange} />)
    expect(screen.getByLabelText('Likes item 1')).toHaveValue('Coffee')
    fireEvent.change(screen.getByLabelText('Likes item 2'), { target: { value: 'Climbing' } })
    expect(onChange).toHaveBeenCalledWith({ type: 'tags', label: 'Likes', value: ['Coffee', 'Climbing'] })
  })
})

describe('InputEditor — bullets', () => {
  it('edits one item without disturbing the others', () => {
    const onChange = vi.fn()
    const input: SectionInput = { type: 'bullets', label: 'Notes', value: ['One', 'Two', 'Three'] }
    render(<InputEditor input={input} onChange={onChange} />)
    fireEvent.change(screen.getByLabelText('Notes item 1'), { target: { value: 'First' } })
    expect(onChange).toHaveBeenCalledWith({ type: 'bullets', label: 'Notes', value: ['First', 'Two', 'Three'] })
  })
})

describe('InputEditor — fields', () => {
  it('edits a row value without disturbing the key or other rows', () => {
    const onChange = vi.fn()
    const input: SectionInput = {
      type: 'fields',
      label: 'Info',
      value: [
        { k: 'Name', v: 'Lena' },
        { k: 'City', v: 'Milan' },
      ],
    }
    render(<InputEditor input={input} onChange={onChange} />)
    expect(screen.getByLabelText('Info key 1')).toHaveValue('Name')
    fireEvent.change(screen.getByLabelText('Info value 1'), { target: { value: 'Lena M' } })
    expect(onChange).toHaveBeenCalledWith({
      type: 'fields',
      label: 'Info',
      value: [
        { k: 'Name', v: 'Lena M' },
        { k: 'City', v: 'Milan' },
      ],
    })
  })

  it('edits a row key without disturbing its value', () => {
    const onChange = vi.fn()
    const input: SectionInput = { type: 'fields', label: 'Info', value: [{ k: 'Name', v: 'Lena' }] }
    render(<InputEditor input={input} onChange={onChange} />)
    fireEvent.change(screen.getByLabelText('Info key 1'), { target: { value: 'Full name' } })
    expect(onChange).toHaveBeenCalledWith({
      type: 'fields',
      label: 'Info',
      value: [{ k: 'Full name', v: 'Lena' }],
    })
  })
})
