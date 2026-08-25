import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import SectionsPage from './page'
import {
  getLibraryData,
  saveTemplateAction,
  createSection,
  importTemplatesAction,
} from '@/app/(app)/actions'
import { useScopeStore } from '@/src/state/scopeStore'
import { EVERYONE } from '@/src/domain/scope'
import type { SectionTemplateDoc } from '@/src/data/schema'

// Composition root wiring: the page injects the real server actions + router push + a library
// refresh into the two router-free / side-effect-injected child components (T4 SectionBuilder,
// T5/T6 SectionLibrary). So we mock only the seam this page owns — the four actions and
// next/navigation — and drive the real scope store the way ScopeBar/PersonPicker tests do.
const nav = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push }),
}))
vi.mock('@/app/(app)/actions', () => ({
  getLibraryData: vi.fn(),
  saveTemplateAction: vi.fn(),
  createSection: vi.fn(),
  importTemplatesAction: vi.fn(),
}))

const mockedGetLibraryData = vi.mocked(getLibraryData)
const mockedSaveTemplateAction = vi.mocked(saveTemplateAction)
const mockedCreateSection = vi.mocked(createSection)
const mockedImportTemplatesAction = vi.mocked(importTemplatesAction)

const coffee: SectionTemplateDoc = {
  $id: 't-coffee',
  title: 'Coffee order',
  description: 'How they take it',
  sensitive: false,
  inputs: [{ label: 'Drink', type: 'text' }],
}

beforeEach(() => {
  vi.clearAllMocks()
  useScopeStore.setState({ scope: EVERYONE })
  nav.push.mockReset()
})

describe('sections page composition (Rule #9 mount-load + action wiring)', () => {
  it('loads the library on mount and renders a returned template on the Section library tab', async () => {
    useScopeStore.setState({ scope: { kind: 'person', id: 'p1', name: 'Lena Marchetti' } })
    mockedGetLibraryData.mockResolvedValue({ templates: [coffee] })

    render(<SectionsPage />)

    // Rule #9: fetched on mount, not derived by a layout.
    await waitFor(() => expect(mockedGetLibraryData).toHaveBeenCalledTimes(1))

    // Default tab is New section; the loaded template only appears once we switch tabs — proving
    // mount-load → library render (real SectionLibrary child).
    await userEvent.click(screen.getByRole('button', { name: 'Section library' }))
    expect(await screen.findByText('Coffee order')).toBeInTheDocument()
  })

  it('add-to-profile wires createSection(personId, template) then router.push to that profile', async () => {
    useScopeStore.setState({ scope: { kind: 'person', id: 'p1', name: 'Lena Marchetti' } })
    mockedGetLibraryData.mockResolvedValue({ templates: [coffee] })
    mockedCreateSection.mockResolvedValue({ id: 'sec-new' })

    render(<SectionsPage />)
    await waitFor(() => expect(mockedGetLibraryData).toHaveBeenCalledTimes(1))

    await userEvent.click(screen.getByRole('button', { name: 'Section library' }))
    await userEvent.click(await screen.findByRole('button', { name: '+ Add to profile' }))

    await waitFor(() => expect(mockedCreateSection).toHaveBeenCalledWith('p1', coffee))
    expect(nav.push).toHaveBeenCalledWith('/profile/p1')
  })

  it('saving a template calls saveTemplateAction then refreshes the library (re-calls getLibraryData)', async () => {
    mockedGetLibraryData.mockResolvedValue({ templates: [] })
    mockedSaveTemplateAction.mockResolvedValue({ id: 't-new' })

    render(<SectionsPage />)
    await waitFor(() => expect(mockedGetLibraryData).toHaveBeenCalledTimes(1))

    // Build a valid template through the real SectionBuilder UI (title + one labelled input).
    await userEvent.type(screen.getByPlaceholderText('e.g. Coffee order, Kids, Health…'), 'Health')
    await userEvent.type(screen.getByPlaceholderText('Input name — e.g. Allergies'), 'Allergies')
    await userEvent.click(screen.getByRole('button', { name: 'Save to library' }))

    await waitFor(() =>
      expect(mockedSaveTemplateAction).toHaveBeenCalledWith(expect.objectContaining({ title: 'Health' })),
    )
    // The wired refresh: getLibraryData runs again after a successful save.
    await waitFor(() => expect(mockedGetLibraryData).toHaveBeenCalledTimes(2))
    expect(mockedImportTemplatesAction).not.toHaveBeenCalled()
  })

  it('an everyone scope leaves add-to-profile disabled (scopedPerson=null passed to the library)', async () => {
    mockedGetLibraryData.mockResolvedValue({ templates: [coffee] })

    render(<SectionsPage />)
    await waitFor(() => expect(mockedGetLibraryData).toHaveBeenCalledTimes(1))

    await userEvent.click(screen.getByRole('button', { name: 'Section library' }))
    expect(await screen.findByRole('button', { name: '+ Add to profile' })).toBeDisabled()
  })
})
