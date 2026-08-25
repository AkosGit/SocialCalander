import { describe, it, expect, vi } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SectionBuilder } from './SectionBuilder'
import type { SaveResult } from './SectionBuilder'

const NAME_PH = 'e.g. Coffee order, Kids, Health…'
const DESC_PH = 'A short hint shown while filling this section…'
const ROW_PH = 'Input name — e.g. Allergies'
const OPTION_PH = 'Option label'
const FLASH = '✓ “Coffee” saved — add it to a profile below'

describe('SectionBuilder — copy & placeholders', () => {
  it('renders the exact section-name/description/input placeholders and the Inputs/Sensitive copy', () => {
    render(<SectionBuilder onSave={vi.fn()} />)
    expect(screen.getByPlaceholderText(NAME_PH)).toBeInTheDocument()
    expect(screen.getByPlaceholderText(DESC_PH)).toBeInTheDocument()
    expect(screen.getByPlaceholderText(ROW_PH)).toBeInTheDocument()
    expect(screen.getByText('Inputs')).toBeInTheDocument()
    expect(screen.getByText('Each input has its own type')).toBeInTheDocument()
    expect(screen.getByText('Sensitive')).toBeInTheDocument()
    expect(screen.getByText('Hidden behind a tap; kept out of search & digests.')).toBeInTheDocument()
  })
})

describe('SectionBuilder — Save enabled state (validateTemplate)', () => {
  it('is disabled with an empty name, disabled with a name but blank labels, enabled once both are set', async () => {
    const user = userEvent.setup()
    render(<SectionBuilder onSave={vi.fn()} />)
    const saveBtn = screen.getByRole('button', { name: 'Save to library' })

    expect(saveBtn).toBeDisabled() // empty name AND blank label

    await user.type(screen.getByPlaceholderText(NAME_PH), 'Coffee')
    expect(saveBtn).toBeDisabled() // name set but the only input label is still blank

    await user.type(screen.getByPlaceholderText(ROW_PH), 'Order')
    expect(saveBtn).toBeEnabled() // name + one non-blank input label
  })
})

describe('SectionBuilder — Choice options editor', () => {
  it('picking Choice reveals a two-option editor; + Add option adds a third; remove-✕ only shows with >1 option', async () => {
    const user = userEvent.setup()
    render(<SectionBuilder onSave={vi.fn()} />)

    expect(screen.queryByText('Choice options')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Choice' }))
    expect(screen.getByText('Choice options')).toBeInTheDocument()
    const seeded = screen.getAllByPlaceholderText(OPTION_PH)
    expect(seeded).toHaveLength(2)
    expect(seeded[0]).toHaveValue('Option A')
    expect(seeded[1]).toHaveValue('Option B')
    expect(screen.getAllByTitle('Remove option')).toHaveLength(2)

    await user.click(screen.getByRole('button', { name: '+ Add option' }))
    expect(screen.getAllByPlaceholderText(OPTION_PH)).toHaveLength(3)

    await user.click(screen.getAllByTitle('Remove option')[0])
    expect(screen.getAllByPlaceholderText(OPTION_PH)).toHaveLength(2)

    // Down to a single option → the remove control disappears (last option cannot be removed).
    await user.click(screen.getAllByTitle('Remove option')[0])
    expect(screen.getAllByPlaceholderText(OPTION_PH)).toHaveLength(1)
    expect(screen.queryByTitle('Remove option')).not.toBeInTheDocument()
  })
})

describe('SectionBuilder — input rows', () => {
  it('+ Add input appends a Tags-default row; the per-row remove-✕ only shows with >1 row and removes the right row', async () => {
    const user = userEvent.setup()
    render(<SectionBuilder onSave={vi.fn()} />)

    // A single row → no remove control.
    expect(screen.queryByTitle('Remove input')).not.toBeInTheDocument()

    // Label row 1 and switch it to Text so the new row's Tags default is distinguishable.
    await user.type(screen.getByPlaceholderText(ROW_PH), 'First')
    await user.click(screen.getByRole('button', { name: 'Text' }))

    await user.click(screen.getByRole('button', { name: '+ Add input' }))
    const rowInputs = screen.getAllByPlaceholderText(ROW_PH)
    expect(rowInputs).toHaveLength(2)
    await user.type(rowInputs[1], 'Second')

    // The appended row defaults to Tags (not Text): its Tags chip is active, row 1's is not.
    const tagsChips = screen.getAllByRole('button', { name: 'Tags' })
    expect(tagsChips[0]).toHaveAttribute('data-selected', 'false')
    expect(tagsChips[1]).toHaveAttribute('data-selected', 'true')

    // Two rows → two remove controls. Removing row 1 removes exactly row 1.
    expect(screen.getAllByTitle('Remove input')).toHaveLength(2)
    await user.click(screen.getAllByTitle('Remove input')[0])
    expect(screen.queryByDisplayValue('First')).not.toBeInTheDocument()
    expect(screen.getByDisplayValue('Second')).toBeInTheDocument()
    expect(screen.queryByTitle('Remove input')).not.toBeInTheDocument()
  })
})

describe('SectionBuilder — Sensitive toggle', () => {
  it('flips the sensitive state (aria-checked)', async () => {
    const user = userEvent.setup()
    render(<SectionBuilder onSave={vi.fn()} />)
    const toggle = screen.getByRole('switch', { name: 'Sensitive' })
    expect(toggle).toHaveAttribute('aria-checked', 'false')
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-checked', 'true')
  })
})

describe('SectionBuilder — save success', () => {
  it('builds the exact SectionTemplate (blank rows dropped, options cleaned), resets the form, and flashes', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn(async (): Promise<SaveResult> => ({ id: 'x' }))
    render(<SectionBuilder onSave={onSave} />)

    await user.type(screen.getByPlaceholderText(NAME_PH), '  Coffee  ')
    await user.type(screen.getByPlaceholderText(DESC_PH), '  A hint  ')
    await user.type(screen.getByPlaceholderText(ROW_PH), 'Order')
    await user.click(screen.getByRole('button', { name: 'Choice' }))
    await user.click(screen.getByRole('button', { name: '+ Add option' })) // a blank 3rd option, dropped on save
    await user.click(screen.getByRole('button', { name: '+ Add input' })) // a 2nd, blank-label row, dropped on save

    const saveBtn = screen.getByRole('button', { name: 'Save to library' })
    expect(saveBtn).toBeEnabled()
    await user.click(saveBtn)

    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave).toHaveBeenCalledWith({
      title: 'Coffee',
      description: 'A hint',
      sensitive: false,
      inputs: [{ label: 'Order', type: 'choice', options: ['Option A', 'Option B'] }],
    })

    expect(await screen.findByText(FLASH)).toBeInTheDocument()

    // Form reset: fields cleared, back to a single blank row, choice editor gone.
    expect(screen.getByPlaceholderText(NAME_PH)).toHaveValue('')
    expect(screen.getByPlaceholderText(DESC_PH)).toHaveValue('')
    expect(screen.getByPlaceholderText(ROW_PH)).toHaveValue('')
    expect(screen.queryByTitle('Remove input')).not.toBeInTheDocument()
    expect(screen.queryByText('Choice options')).not.toBeInTheDocument()
  })
})

describe('SectionBuilder — choice options blank fallback', () => {
  it('falls back the saved choice options to the ["Option A","Option B"] default when both seeded options are cleared to blank', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn(async (): Promise<SaveResult> => ({ id: 'x' }))
    render(<SectionBuilder onSave={onSave} />)

    await user.type(screen.getByPlaceholderText(NAME_PH), 'Coffee')
    await user.type(screen.getByPlaceholderText(ROW_PH), 'Order')
    await user.click(screen.getByRole('button', { name: 'Choice' }))

    const seeded = screen.getAllByPlaceholderText(OPTION_PH)
    expect(seeded).toHaveLength(2)
    await user.clear(seeded[0])
    await user.clear(seeded[1])

    const saveBtn = screen.getByRole('button', { name: 'Save to library' })
    expect(saveBtn).toBeEnabled()
    await user.click(saveBtn)

    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave).toHaveBeenCalledWith({
      title: 'Coffee',
      description: '',
      sensitive: false,
      inputs: [{ label: 'Order', type: 'choice', options: ['Option A', 'Option B'] }],
    })
  })
})

describe('SectionBuilder — save error', () => {
  it('shows the error in an alert and keeps the form intact, with no flash', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn(async (): Promise<SaveResult> => ({ error: 'nope' }))
    render(<SectionBuilder onSave={onSave} />)

    await user.type(screen.getByPlaceholderText(NAME_PH), 'Coffee')
    await user.type(screen.getByPlaceholderText(ROW_PH), 'Order')
    await user.click(screen.getByRole('button', { name: 'Save to library' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('nope')
    expect(screen.getByPlaceholderText(NAME_PH)).toHaveValue('Coffee')
    expect(screen.getByDisplayValue('Order')).toBeInTheDocument()
    expect(screen.queryByText(/saved — add it to a profile below/)).not.toBeInTheDocument()
  })
})

describe('SectionBuilder — save pending', () => {
  it('disables the Save button while the save is in flight, then re-enables via reset', async () => {
    const user = userEvent.setup()
    let resolve: (r: SaveResult) => void = () => {}
    const onSave = vi.fn(() => new Promise<SaveResult>((r) => { resolve = r }))
    render(<SectionBuilder onSave={onSave} />)

    await user.type(screen.getByPlaceholderText(NAME_PH), 'Coffee')
    await user.type(screen.getByPlaceholderText(ROW_PH), 'Order')
    const saveBtn = screen.getByRole('button', { name: 'Save to library' })
    expect(saveBtn).toBeEnabled()

    await user.click(saveBtn)
    expect(saveBtn).toBeDisabled() // saving in flight, even though the draft is valid

    await act(async () => {
      resolve({ id: 'x' })
    })
    expect(screen.getByText(FLASH)).toBeInTheDocument()
  })
})
