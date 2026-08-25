import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LogModal } from './LogModal'
import { INTERACTION_TYPES } from '@/src/data/schema'
import type { InteractionDoc, PersonDoc } from '@/src/data/schema'

function person(overrides: Partial<PersonDoc>): PersonDoc {
  return {
    $id: 'p0', name: 'Person', circleId: 'family', city: '', country: '', hue: 0,
    cadence: { every: 2, unit: 'weeks' }, lastContactAt: '2026-07-20T00:00:00.000Z', addr: '',
    lat: null, lng: null, bday: '', tz: null, archived: false, snoozedUntil: '', updatedAt: '', ...overrides,
  }
}

const people: PersonDoc[] = [
  person({ $id: 'lena', name: 'Lena Marchetti' }),
  person({ $id: 'sam', name: 'Sam Whitaker' }),
  person({ $id: 'priya', name: 'Priya Shah' }),
]

function entryFor(personId: string): InteractionDoc {
  return {
    $id: 'i1', personId, type: 'Call', note: 'x',
    at: '2026-07-24T00:00:00.000Z', updatedAt: '2026-07-24T00:00:00.000Z',
  }
}

describe('LogModal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('disables Save until the note is non-empty, and disables it again once cleared', async () => {
    render(
      <LogModal open onClose={vi.fn()} people={people} defaultPersonId="lena" onSave={vi.fn()} />,
    )
    const save = screen.getByRole('button', { name: 'Save to timeline' })
    expect(save).toBeDisabled()

    await userEvent.type(screen.getByLabelText('Note'), 'grabbed coffee')
    expect(save).toBeEnabled()

    await userEvent.clear(screen.getByLabelText('Note'))
    expect(save).toBeDisabled()
  })

  it('pre-selects the Who chip for defaultPersonId and leaves the others unpressed', () => {
    render(
      <LogModal open onClose={vi.fn()} people={people} defaultPersonId="sam" onSave={vi.fn()} />,
    )
    expect(screen.getByRole('button', { name: 'Sam' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Lena' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'Priya' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('falls back to the first person when defaultPersonId is undefined', () => {
    render(<LogModal open onClose={vi.fn()} people={people} onSave={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Lena' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Sam' })).toHaveAttribute('aria-pressed', 'false')
  })

  // The seed-once defect class fixed in NewPersonModal. `people` is loaded asynchronously by
  // LogModalHost, so the modal can open — via the `L` shortcut on a cold page — before a single
  // person has arrived. Seeding `selectedPersonId` from `people[0]` at that instant froze it at
  // `undefined`, and nothing re-seeded it, so Save stayed dead for the whole time the modal was
  // open no matter who arrived afterwards. Derive-per-render is what NewPersonModal does with
  // `chosen ?? defaultCircleId(circles)`.
  it('picks up the first person when people arrive AFTER the modal is already open', async () => {
    const { rerender } = render(<LogModal open onClose={vi.fn()} people={[]} onSave={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Lena' })).toBeNull()

    rerender(<LogModal open onClose={vi.fn()} people={people} onSave={vi.fn()} />)

    expect(screen.getByRole('button', { name: 'Lena' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('enables Save once a late-arriving person supplies the default', async () => {
    const { rerender } = render(<LogModal open onClose={vi.fn()} people={[]} onSave={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('Note'), 'grabbed coffee')
    expect(screen.getByRole('button', { name: 'Save to timeline' })).toBeDisabled()

    rerender(<LogModal open onClose={vi.fn()} people={people} onSave={vi.fn()} />)

    expect(screen.getByRole('button', { name: 'Save to timeline' })).toBeEnabled()
  })

  // The other half of derive-per-render: an explicit pick must still WIN over the derived
  // default, and must not be clobbered when props change underneath it.
  it('keeps an explicit pick when people change underneath it', async () => {
    const { rerender } = render(<LogModal open onClose={vi.fn()} people={people} onSave={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Priya' }))
    expect(screen.getByRole('button', { name: 'Priya' })).toHaveAttribute('aria-pressed', 'true')

    rerender(
      <LogModal open onClose={vi.fn()} people={[...people, person({ $id: 'ada', name: 'Ada Byron' })]} onSave={vi.fn()} />,
    )

    expect(screen.getByRole('button', { name: 'Priya' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('renders all six interaction types from INTERACTION_TYPES with "In person" pre-selected', () => {
    render(
      <LogModal open onClose={vi.fn()} people={people} defaultPersonId="lena" onSave={vi.fn()} />,
    )
    for (const t of INTERACTION_TYPES) {
      expect(screen.getByRole('button', { name: t })).toBeInTheDocument()
    }
    expect(screen.getByRole('button', { name: 'In person' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('renders the title and cadence subtitle copy', () => {
    render(
      <LogModal open onClose={vi.fn()} people={people} defaultPersonId="lena" onSave={vi.fn()} />,
    )
    expect(screen.getByRole('heading', { name: 'Log an interaction' })).toBeInTheDocument()
    expect(screen.getByText('Feeds their timeline and resets the cadence clock.')).toBeInTheDocument()
  })

  it('saves the picked person, picked type and note, then closes on success', async () => {
    const onSave = vi.fn().mockResolvedValue({ entry: entryFor('sam') })
    const onClose = vi.fn()
    render(
      <LogModal open onClose={onClose} people={people} defaultPersonId="lena" onSave={onSave} />,
    )

    await userEvent.click(screen.getByRole('button', { name: 'Sam' }))
    await userEvent.click(screen.getByRole('button', { name: 'Call' }))
    await userEvent.type(screen.getByLabelText('Note'), 'quick chat')
    await userEvent.click(screen.getByRole('button', { name: 'Save to timeline' }))

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(onSave).toHaveBeenCalledWith('sam', 'Call', 'quick chat')
  })

  it('trims the note before handing it to onSave', async () => {
    const onSave = vi.fn().mockResolvedValue({ entry: entryFor('lena') })
    render(
      <LogModal open onClose={vi.fn()} people={people} defaultPersonId="lena" onSave={onSave} />,
    )

    await userEvent.type(screen.getByLabelText('Note'), '  coffee  ')
    await userEvent.click(screen.getByRole('button', { name: 'Save to timeline' }))

    await waitFor(() => expect(onSave).toHaveBeenCalledWith('lena', 'In person', 'coffee'))
  })

  it('on error, shows the message as an alert, keeps the modal open, and re-enables Save', async () => {
    const onSave = vi.fn().mockResolvedValue({ error: 'boom' })
    const onClose = vi.fn()
    render(
      <LogModal open onClose={onClose} people={people} defaultPersonId="lena" onSave={onSave} />,
    )

    await userEvent.type(screen.getByLabelText('Note'), 'grabbed coffee')
    await userEvent.click(screen.getByRole('button', { name: 'Save to timeline' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('boom')
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Save to timeline' })).toBeEnabled()
  })

  it('reopening after a close resets the note and type', async () => {
    const { rerender } = render(
      <LogModal open onClose={vi.fn()} people={people} defaultPersonId="lena" onSave={vi.fn()} />,
    )

    // Dirty the in-session state: a note plus a non-default How chip.
    await userEvent.type(screen.getByLabelText('Note'), 'coffee')
    await userEvent.click(screen.getByRole('button', { name: 'Call' }))
    expect(screen.getByLabelText('Note')).toHaveValue('coffee')
    expect(screen.getByRole('button', { name: 'Call' })).toHaveAttribute('aria-pressed', 'true')

    // Close, then reopen with the SAME defaultPersonId — the null-while-closed sentinel
    // must still fire the reset (a value-only key would miss this same-person reopen).
    rerender(<LogModal open={false} onClose={vi.fn()} people={people} defaultPersonId="lena" onSave={vi.fn()} />)
    rerender(<LogModal open onClose={vi.fn()} people={people} defaultPersonId="lena" onSave={vi.fn()} />)

    expect(screen.getByLabelText('Note')).toHaveValue('')
    expect(screen.getByRole('button', { name: 'In person' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Call' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'Lena' })).toHaveAttribute('aria-pressed', 'true')
  })

  // Found by mutation, not by inspection: deleting `setChosen(undefined)` from the reopen reset
  // left the whole suite GREEN. The pre-existing reopen test above never makes an explicit pick,
  // so `chosen` is undefined either way and the reset is invisible to it. This is the case that
  // makes the line load-bearing — and it is the harmful one: reopening from a DIFFERENT person's
  // profile while a stale pick survives means logging an interaction against the wrong person.
  it('drops an explicit pick on reopen, so a new defaultPersonId wins', async () => {
    const { rerender } = render(
      <LogModal open onClose={vi.fn()} people={people} defaultPersonId="lena" onSave={vi.fn()} />,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Sam' }))
    expect(screen.getByRole('button', { name: 'Sam' })).toHaveAttribute('aria-pressed', 'true')

    rerender(<LogModal open={false} onClose={vi.fn()} people={people} defaultPersonId="priya" onSave={vi.fn()} />)
    rerender(<LogModal open onClose={vi.fn()} people={people} defaultPersonId="priya" onSave={vi.fn()} />)

    expect(screen.getByRole('button', { name: 'Priya' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Sam' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('saves against the reopened default, not the stale pick', async () => {
    const onSave = vi.fn().mockResolvedValue({ entry: entryFor('priya') })
    const { rerender } = render(
      <LogModal open onClose={vi.fn()} people={people} defaultPersonId="lena" onSave={onSave} />,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Sam' }))

    rerender(<LogModal open={false} onClose={vi.fn()} people={people} defaultPersonId="priya" onSave={onSave} />)
    rerender(<LogModal open onClose={vi.fn()} people={people} defaultPersonId="priya" onSave={onSave} />)
    await userEvent.type(screen.getByLabelText('Note'), 'called about the move')
    await userEvent.click(screen.getByRole('button', { name: 'Save to timeline' }))

    await waitFor(() => { expect(onSave).toHaveBeenCalledTimes(1) })
    expect(onSave).toHaveBeenCalledWith('priya', 'In person', 'called about the move')
  })

  it('calls onClose when Cancel is clicked', async () => {
    const onClose = vi.fn()
    render(
      <LogModal open onClose={onClose} people={people} defaultPersonId="lena" onSave={vi.fn()} />,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
