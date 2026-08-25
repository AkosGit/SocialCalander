import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ProfileView } from './ProfileView'
import { updateSection, deleteSection } from '@/app/(app)/actions'
import { installWorkingLocalStorageIfBroken } from '@/src/test/localStorage'
import type { PersonDoc, SectionDoc } from '@/src/data/schema'

// Edit-mode orchestration lives here (this file mocks the actions module; ProfileView.test.tsx
// stays mock-free and unchanged). The two server actions already exist (T3) — T8 consumes them.
// T8: ThreadsCard (now rendered by every ProfileView here) imports createTask/updateTask from
// this SAME module, so the factory must also supply those two or the import resolves to
// undefined and every test in this file breaks in a confusing way.
vi.mock('@/app/(app)/actions', () => ({
  updateSection: vi.fn(), deleteSection: vi.fn(), createTask: vi.fn(), updateTask: vi.fn(),
}))
const mockedUpdate = vi.mocked(updateSection)
const mockedDelete = vi.mocked(deleteSection)

// D10: this file renders SectionCards, which persist open/closed to localStorage.
installWorkingLocalStorageIfBroken()
beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
})

const BANNER = 'Editing profile — rename fields, edit section values inline, and add or remove sections.'
const NOW = new Date(2026, 6, 24, 10, 0, 0)

function person(overrides: Partial<PersonDoc> = {}): PersonDoc {
  return {
    $id: 'p-lena',
    name: 'Lena Marchetti',
    circleId: 'family',
    city: 'Berlin',
    country: 'Germany',
    hue: 210,
    cadence: { every: 2, unit: 'weeks' },
    lastContactAt: new Date(2026, 6, 19).toISOString(),
    addr: '',
    lat: null,
    lng: null,
    bday: '1990-04-02',
    tz: 'UTC',
    archived: false,
    snoozedUntil: '',
    updatedAt: '',
    ...overrides,
  }
}

const detailsSection: SectionDoc = {
  $id: 'sec-details',
  personId: 'p-lena',
  title: 'Details',
  description: '',
  sensitive: false,
  order: 1,
  inputs: [
    { type: 'text', label: 'Coffee order', value: 'Flat white' },
    { type: 'rating', label: 'Closeness', value: 4, max: 5 },
  ],
  updatedAt: '',
}
const likesSection: SectionDoc = {
  $id: 'sec-likes',
  personId: 'p-lena',
  title: 'Likes',
  description: '',
  sensitive: false,
  order: 2,
  inputs: [{ type: 'tags', label: 'Likes', value: ['Coffee', 'Hiking'] }],
  updatedAt: '',
}

const SETTINGS = { hideSensitive: true }

function renderView(sections: SectionDoc[] = [detailsSection, likesSection]) {
  return render(
    <ProfileView
      person={person()}
      sections={sections}
      circleName="Family"
      settings={SETTINGS}
      now={NOW}
      interactions={[]}
      tasks={[]}
      gifts={[]}
      giftHistory={[]}
    />,
  )
}

describe('ProfileView — edit toggle + banner', () => {
  it('the Edit profile toggle reveals the banner + inline editors, and toggling off hides them', async () => {
    const user = userEvent.setup()
    renderView()
    // Read mode: no banner, no value editor (the value shows as read text).
    expect(screen.queryByText(BANNER)).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Coffee order')).not.toBeInTheDocument()

    const toggle = screen.getByRole('button', { name: 'Edit profile' })
    expect(toggle).toHaveAttribute('aria-pressed', 'false')
    await user.click(toggle)
    expect(screen.getByText(BANNER)).toBeInTheDocument()
    expect(screen.getByLabelText('Coffee order')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit profile' })).toHaveAttribute('aria-pressed', 'true')

    // Toggling off runs the same finish-and-persist path; with no dirty sections it just exits.
    await user.click(screen.getByRole('button', { name: 'Edit profile' }))
    await waitFor(() => expect(screen.queryByText(BANNER)).not.toBeInTheDocument())
    expect(screen.queryByLabelText('Coffee order')).not.toBeInTheDocument()
    expect(mockedUpdate).not.toHaveBeenCalled() // nothing was dirty
  })
})

describe('ProfileView — Done editing persistence', () => {
  it('persists only the dirty section via updateSection, then shows the edit in read mode', async () => {
    const user = userEvent.setup()
    mockedUpdate.mockResolvedValue({ ok: true })
    renderView()
    await user.click(screen.getByRole('button', { name: 'Edit profile' }))

    fireEvent.change(screen.getByLabelText('Coffee order'), { target: { value: 'Cortado' } })
    await user.click(screen.getByRole('button', { name: 'Done editing' }))

    await waitFor(() => expect(mockedUpdate).toHaveBeenCalledTimes(1))
    expect(mockedUpdate).toHaveBeenCalledWith('sec-details', {
      inputs: [
        { type: 'text', label: 'Coffee order', value: 'Cortado' },
        { type: 'rating', label: 'Closeness', value: 4, max: 5 },
      ],
    })
    // The untouched 'Likes' section was NOT persisted.
    expect(mockedUpdate).not.toHaveBeenCalledWith('sec-likes', expect.anything())

    // "reloads intact": banner gone (edit off) and the edited value shows in the read display.
    await waitFor(() => expect(screen.queryByText(BANNER)).not.toBeInTheDocument())
    expect(screen.getByText('Cortado')).toBeInTheDocument()
  })

  it('a failing updateSection surfaces an alert and keeps edit mode on with edits intact', async () => {
    const user = userEvent.setup()
    mockedUpdate.mockResolvedValue({ error: 'Could not update this section. Please try again.' })
    renderView()
    await user.click(screen.getByRole('button', { name: 'Edit profile' }))

    fireEvent.change(screen.getByLabelText('Coffee order'), { target: { value: 'Cortado' } })
    await user.click(screen.getByRole('button', { name: 'Done editing' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not update this section. Please try again.')
    // Stays in edit mode; the edit is not lost.
    expect(screen.getByText(BANNER)).toBeInTheDocument()
    expect(screen.getByLabelText('Coffee order')).toHaveValue('Cortado')
  })
})

describe('ProfileView — remove section', () => {
  it('confirming remove calls deleteSection and drops the section from the view', async () => {
    const user = userEvent.setup()
    mockedDelete.mockResolvedValue({ ok: true })
    renderView([likesSection]) // single removable section → one "Remove section" control
    await user.click(screen.getByRole('button', { name: 'Edit profile' }))

    expect(screen.getByText('Likes')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Remove section' }))
    expect(mockedDelete).not.toHaveBeenCalled() // first click only arms the confirm
    await user.click(screen.getByRole('button', { name: 'Remove' }))

    await waitFor(() => expect(mockedDelete).toHaveBeenCalledWith('sec-likes'))
    await waitFor(() => expect(screen.queryByText('Likes')).not.toBeInTheDocument())
  })
})

describe('ProfileView — + Add section footer', () => {
  it('appears only in edit mode and links to /sections', async () => {
    const user = userEvent.setup()
    renderView()
    expect(screen.queryByRole('link', { name: /Add section/ })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Edit profile' }))
    const link = screen.getByRole('link', { name: '+ Add section — pick from your library or build a new one' })
    expect(link).toHaveAttribute('href', '/sections')
  })
})
