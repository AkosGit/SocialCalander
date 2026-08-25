import { describe, it, expect, vi } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SectionLibrary } from './SectionLibrary'
import type { SectionTemplateDoc } from '@/src/data/schema'

// title deliberately differs from every input label — avoids title/chip-label text collisions
// in the "content" assertions below (several of the app's real starters, e.g. Likes/Likes, do NOT).
const TRIGGERS: SectionTemplateDoc = {
  $id: 't1',
  title: 'Triggers',
  description: 'Sensitive topics to handle with care.',
  sensitive: true,
  inputs: [{ label: 'Topics to avoid', type: 'bullets' }],
}

const PERSONAL_INFO: SectionTemplateDoc = {
  $id: 't2',
  title: 'Personal Info',
  description: 'Structured facts plus a free-note field.',
  sensitive: false,
  inputs: [
    { label: 'Work', type: 'text' },
    { label: 'Partner', type: 'text' },
    { label: 'Notes', type: 'bullets' },
  ],
}

const BLANK_DESC: SectionTemplateDoc = {
  $id: 't3',
  title: 'Custom',
  description: '',
  sensitive: false,
  inputs: [{ label: 'Detail', type: 'text' }],
}

// title intentionally matches the input's own label (mirrors the real "Likes" / "Birthday"
// starters) — used specifically to prove the per-input chip renders even when it collides with
// the card title text.
const LIKES: SectionTemplateDoc = {
  $id: 't4',
  title: 'Likes',
  description: 'Things they enjoy.',
  sensitive: false,
  inputs: [{ label: 'Likes', type: 'tags' }],
}

const BIRTHDAY: SectionTemplateDoc = {
  $id: 't5',
  title: 'Birthday',
  description: 'A recurring reminder.',
  sensitive: false,
  inputs: [{ label: 'Birthday', type: 'rdate' }],
}

const LENA = { id: 'p1', firstName: 'Lena' }

describe('SectionLibrary — card grid content', () => {
  it('renders title, sensitive badge, input count, and description for a sensitive 1-input template', () => {
    render(<SectionLibrary templates={[TRIGGERS]} scopedPerson={LENA} onAddToProfile={vi.fn()} onImport={vi.fn()} />)
    expect(screen.getByText('Triggers')).toBeInTheDocument()
    expect(screen.getByText('Sensitive topics to handle with care.')).toBeInTheDocument()
    expect(screen.getByText('Sensitive')).toBeInTheDocument()
    expect(screen.getByText('1 input')).toBeInTheDocument()
  })

  it('renders the Section badge and "N inputs" (plural) for a non-sensitive multi-input template', () => {
    render(<SectionLibrary templates={[PERSONAL_INFO]} scopedPerson={LENA} onAddToProfile={vi.fn()} onImport={vi.fn()} />)
    expect(screen.getByText('Personal Info')).toBeInTheDocument()
    expect(screen.getByText('Structured facts plus a free-note field.')).toBeInTheDocument()
    expect(screen.getByText('Section')).toBeInTheDocument()
    expect(screen.getByText('3 inputs')).toBeInTheDocument()
  })

  it('falls back to "No description." when a template has a blank description', () => {
    render(<SectionLibrary templates={[BLANK_DESC]} scopedPerson={LENA} onAddToProfile={vi.fn()} onImport={vi.fn()} />)
    expect(screen.getByText('No description.')).toBeInTheDocument()
  })
})

describe('SectionLibrary — per-input chips', () => {
  it('shows each input label plus its RAW type string, uppercased only via CSS (not a friendly picker label)', () => {
    render(<SectionLibrary templates={[LIKES, BIRTHDAY]} scopedPerson={LENA} onAddToProfile={vi.fn()} onImport={vi.fn()} />)

    // "Likes" appears twice: the card title AND the chip's input label.
    expect(screen.getAllByText('Likes')).toHaveLength(2)
    const tagsType = screen.getByText('tags')
    expect(tagsType).toHaveStyle({ textTransform: 'uppercase' })

    // "Birthday" appears twice: the card title AND the chip's input label.
    expect(screen.getAllByText('Birthday')).toHaveLength(2)
    const rdateType = screen.getByText('rdate')
    expect(rdateType).toHaveStyle({ textTransform: 'uppercase' })

    // Never the friendly picker labels ("Tags", "Recurring") — only the raw type strings.
    expect(screen.queryByText('Recurring')).not.toBeInTheDocument()
    expect(screen.queryByText('Tags')).not.toBeInTheDocument()
  })
})

describe('SectionLibrary — header hint', () => {
  it('shows the scoped-person hint with a curly apostrophe when a person is scoped', () => {
    render(<SectionLibrary templates={[TRIGGERS]} scopedPerson={LENA} onAddToProfile={vi.fn()} onImport={vi.fn()} />)
    expect(screen.getByText('Section library')).toBeInTheDocument()
    expect(screen.getByText('Tap add to drop onto Lena’s profile')).toBeInTheDocument()
  })

  it('shows the fallback hint and disables every Add button when no person is scoped', () => {
    render(<SectionLibrary templates={[TRIGGERS, PERSONAL_INFO]} scopedPerson={null} onAddToProfile={vi.fn()} onImport={vi.fn()} />)
    expect(
      screen.getByText('Pick a person in the scope bar to add a section to their profile.'),
    ).toBeInTheDocument()
    const addButtons = screen.getAllByRole('button', { name: '+ Add to profile' })
    expect(addButtons).toHaveLength(2)
    for (const btn of addButtons) expect(btn).toBeDisabled()
  })
})

describe('SectionLibrary — add flow', () => {
  it('calls onAddToProfile with the clicked card’s own template when scoped', async () => {
    const user = userEvent.setup()
    const onAddToProfile = vi.fn(async () => ({ id: 'x' }))
    render(
      <SectionLibrary templates={[TRIGGERS, PERSONAL_INFO]} scopedPerson={LENA} onAddToProfile={onAddToProfile} onImport={vi.fn()} />,
    )

    const addButtons = screen.getAllByRole('button', { name: '+ Add to profile' })
    await user.click(addButtons[1])

    expect(onAddToProfile).toHaveBeenCalledTimes(1)
    expect(onAddToProfile).toHaveBeenCalledWith(PERSONAL_INFO)
  })

  it('disables only the in-flight card’s Add button while its promise is pending, and re-enables after', async () => {
    const user = userEvent.setup()
    let resolve: (r: { id: string }) => void = () => {}
    const onAddToProfile = vi.fn(() => new Promise<{ id: string }>((r) => { resolve = r }))
    render(
      <SectionLibrary templates={[TRIGGERS, PERSONAL_INFO]} scopedPerson={LENA} onAddToProfile={onAddToProfile} onImport={vi.fn()} />,
    )

    const addButtons = screen.getAllByRole('button', { name: '+ Add to profile' })
    await user.click(addButtons[0])
    expect(addButtons[0]).toBeDisabled()
    expect(addButtons[1]).toBeEnabled() // addingId is per-card, not global

    await act(async () => {
      resolve({ id: 'x' })
    })
    expect(addButtons[0]).toBeEnabled()
  })

  it('surfaces an error message in an alert when onAddToProfile resolves { error }', async () => {
    const user = userEvent.setup()
    const onAddToProfile = vi.fn(async () => ({ error: 'nope' }))
    render(<SectionLibrary templates={[TRIGGERS]} scopedPerson={LENA} onAddToProfile={onAddToProfile} onImport={vi.fn()} />)

    const addButton = screen.getByRole('button', { name: '+ Add to profile' })
    await user.click(addButton)

    expect(await screen.findByRole('alert')).toHaveTextContent('nope')
  })

  it('recovers from a thrown/rejected onAddToProfile: re-enables the button and shows an alert', async () => {
    const user = userEvent.setup()
    const onAddToProfile = vi.fn(async () => {
      throw new Error('boom')
    })
    render(<SectionLibrary templates={[TRIGGERS]} scopedPerson={LENA} onAddToProfile={onAddToProfile} onImport={vi.fn()} />)

    const addButton = screen.getByRole('button', { name: '+ Add to profile' })
    await user.click(addButton)

    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(addButton).toBeEnabled() // addingId cleared even though the promise rejected
  })

  it('clears a stale error on a fresh add attempt', async () => {
    const user = userEvent.setup()
    const onAddToProfile = vi
      .fn()
      .mockResolvedValueOnce({ error: 'nope' })
      .mockResolvedValueOnce({ id: 'x' })
    render(
      <SectionLibrary templates={[TRIGGERS, PERSONAL_INFO]} scopedPerson={LENA} onAddToProfile={onAddToProfile} onImport={vi.fn()} />,
    )

    const addButtons = screen.getAllByRole('button', { name: '+ Add to profile' })
    await user.click(addButtons[0])
    expect(await screen.findByRole('alert')).toHaveTextContent('nope')

    await user.click(addButtons[1])
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('SectionLibrary — empty state', () => {
  it('renders an empty state and no cards when there are no templates', () => {
    render(<SectionLibrary templates={[]} scopedPerson={LENA} onAddToProfile={vi.fn()} onImport={vi.fn()} />)
    expect(screen.getByText('No section templates yet.')).toBeInTheDocument()
    expect(screen.queryByText('+ Add to profile')).not.toBeInTheDocument()
  })
})

describe('SectionLibrary — share header (not in selection mode)', () => {
  it('shows Import JSON + Export JSON buttons and keeps the T5 add-to-profile affordance', () => {
    render(<SectionLibrary templates={[TRIGGERS]} scopedPerson={LENA} onAddToProfile={vi.fn()} onImport={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Import JSON' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Export JSON' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '+ Add to profile' })).toBeInTheDocument()
    // No selection-mode chrome yet.
    expect(screen.queryByText('0 selected')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Export selected' })).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  })
})

describe('SectionLibrary — export selection mode', () => {
  it('Export JSON enters selection mode: counter, Export selected, Cancel, the hint, and per-card checkboxes appear; Add + Import/Export JSON disappear', async () => {
    const user = userEvent.setup()
    render(
      <SectionLibrary templates={[TRIGGERS, PERSONAL_INFO]} scopedPerson={LENA} onAddToProfile={vi.fn()} onImport={vi.fn()} />,
    )
    await user.click(screen.getByRole('button', { name: 'Export JSON' }))

    expect(screen.getByText('0 selected')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Export selected' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
    expect(screen.getByText('Pick the sections to include, then Export selected.')).toBeInTheDocument()
    expect(screen.getAllByRole('checkbox')).toHaveLength(2)

    // The non-selection header buttons and the per-card Add button are gone.
    expect(screen.queryByRole('button', { name: 'Export JSON' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Import JSON' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '+ Add to profile' })).not.toBeInTheDocument()
  })

  it('suppresses the stale person hint in selection mode, keeping only the selection hint', async () => {
    const user = userEvent.setup()
    render(
      <SectionLibrary templates={[TRIGGERS, PERSONAL_INFO]} scopedPerson={LENA} onAddToProfile={vi.fn()} onImport={vi.fn()} />,
    )
    await user.click(screen.getByRole('button', { name: 'Export JSON' }))

    expect(screen.queryByText(/Tap add to drop onto/)).not.toBeInTheDocument()
    expect(screen.getByText('Pick the sections to include, then Export selected.')).toBeInTheDocument()
  })

  it('selecting cards (checkbox and card body) updates the "{n} selected" counter', async () => {
    const user = userEvent.setup()
    render(
      <SectionLibrary templates={[TRIGGERS, PERSONAL_INFO]} scopedPerson={LENA} onAddToProfile={vi.fn()} onImport={vi.fn()} />,
    )
    await user.click(screen.getByRole('button', { name: 'Export JSON' }))

    await user.click(screen.getByRole('checkbox', { name: 'Triggers' }))
    expect(screen.getByText('1 selected')).toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: 'Personal Info' }))
    expect(screen.getByText('2 selected')).toBeInTheDocument()

    // Clicking a card body (the title text) toggles that card back off.
    await user.click(screen.getByText('Triggers'))
    expect(screen.getByText('1 selected')).toBeInTheDocument()
  })

  it('Export selected is a no-op with 0 selected and opens the export modal with ≥1 selected', async () => {
    const user = userEvent.setup()
    render(<SectionLibrary templates={[TRIGGERS]} scopedPerson={LENA} onAddToProfile={vi.fn()} onImport={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: 'Export JSON' }))

    // 0 selected → clicking Export selected does not open the modal.
    await user.click(screen.getByRole('button', { name: 'Export selected' }))
    expect(screen.queryByRole('heading', { name: 'Section definition' })).not.toBeInTheDocument()

    // Select one → now it opens in export mode with the selected template serialized.
    await user.click(screen.getByRole('checkbox', { name: 'Triggers' }))
    await user.click(screen.getByRole('button', { name: 'Export selected' }))
    expect(screen.getByRole('heading', { name: 'Section definition' })).toBeInTheDocument()
    expect(
      screen.getByText(/The sections you selected from the library, as JSON/),
    ).toBeInTheDocument()
    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement
    expect(JSON.parse(textarea.value).templates[0].title).toBe('Triggers')
  })

  it('Cancel exits selection mode and clears the selection', async () => {
    const user = userEvent.setup()
    render(<SectionLibrary templates={[TRIGGERS]} scopedPerson={LENA} onAddToProfile={vi.fn()} onImport={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: 'Export JSON' }))
    await user.click(screen.getByRole('checkbox', { name: 'Triggers' }))
    expect(screen.getByText('1 selected')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    // Back to the normal header.
    expect(screen.getByRole('button', { name: 'Export JSON' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Import JSON' })).toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()

    // Re-entering selection mode starts fresh at 0 selected.
    await user.click(screen.getByRole('button', { name: 'Export JSON' }))
    expect(screen.getByText('0 selected')).toBeInTheDocument()
  })
})

describe('SectionLibrary — import entry point', () => {
  it('Import JSON opens the share modal in import mode', async () => {
    const user = userEvent.setup()
    render(<SectionLibrary templates={[TRIGGERS]} scopedPerson={LENA} onAddToProfile={vi.fn()} onImport={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: 'Import JSON' }))

    expect(screen.getByRole('heading', { name: 'Section definition' })).toBeInTheDocument()
    expect(screen.getByText(/Paste one or more section definitions/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Import to library' })).toBeInTheDocument()
    // Import entry point does NOT enter selection mode.
    expect(screen.queryByText('0 selected')).not.toBeInTheDocument()
  })

  it('the injected onImport reaches the modal: a valid paste persists via it', async () => {
    const user = userEvent.setup()
    const onImport = vi.fn(async () => ({ ids: ['n1'] }))
    render(<SectionLibrary templates={[TRIGGERS]} scopedPerson={LENA} onAddToProfile={vi.fn()} onImport={onImport} />)
    await user.click(screen.getByRole('button', { name: 'Import JSON' }))

    const json = JSON.stringify({ templates: [{ title: 'X', inputs: [{ label: 'A', type: 'tags' }] }] })
    const textarea = screen.getByRole('textbox')
    await user.click(textarea)
    await user.paste(json)
    await user.click(screen.getByRole('button', { name: 'Import to library' }))

    expect(onImport).toHaveBeenCalledTimes(1)
    expect(await screen.findByRole('alert')).toHaveTextContent('✓ Imported 1 section into your library.')
  })
})
