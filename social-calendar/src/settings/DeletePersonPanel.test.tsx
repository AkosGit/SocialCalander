import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DeletePersonPanel } from './DeletePersonPanel'
import type { PersonDoc, SectionDoc, InteractionDoc, EventDoc } from '@/src/data/schema'

// M14 T7 (§15.3, D-M14-15, D-M14-16, D-M14-19): archive (reversible, both directions) and hard
// delete (a two-step in-place confirm naming the person and the cascade counts — sections,
// logged interactions, events). `src/settings/**` carries no coverage gate (N9) — every oracle
// here is a mutation-proven behavioural assertion, not a coverage number.

function person(overrides: Partial<PersonDoc>): PersonDoc {
  return {
    $id: 'p0', name: 'Person', circleId: 'c0', city: '', country: '', hue: 0,
    cadence: { every: 1, unit: 'months' }, lastContactAt: '2026-07-01T12:00:00.000Z', addr: '',
    lat: null, lng: null, bday: '', tz: null, archived: false, snoozedUntil: '',
    updatedAt: '2026-07-01T12:00:00.000Z', ...overrides,
  }
}

function section(overrides: Partial<SectionDoc>): SectionDoc {
  return {
    $id: 's0', personId: '', title: 'T', description: '', sensitive: false, order: 0,
    inputs: [], updatedAt: '2026-07-01T12:00:00.000Z', ...overrides,
  }
}

function interaction(overrides: Partial<InteractionDoc>): InteractionDoc {
  return {
    $id: 'i0', personId: '', type: 'Message', note: '', at: '2026-07-01T12:00:00.000Z',
    updatedAt: '2026-07-01T12:00:00.000Z', ...overrides,
  }
}

function evt(overrides: Partial<EventDoc>): EventDoc {
  return { $id: 'e0', personId: '', title: 'T', date: '2026-07-01', updatedAt: '2026-07-01T12:00:00.000Z', ...overrides }
}

// D-M13-16 shape 1/3: THREE people — a decoy AHEAD (Adam Ahead), the TARGET in the middle
// (non-terminal — the fixture rule this milestone's own Correction Log paid for twice on T6), and
// a decoy BEHIND (Zoe Behind). D-M13-16 shape 2: the target's cascade counts are three DIFFERENT
// numbers (2 sections, 4 interactions, 1 event) so a field-swap mutation is independently
// observable, and the decoys carry their OWN different counts so a wrong-person lookup is too.
function baseFixture() {
  const people = [
    person({ $id: 'p-decoy-ahead', name: 'Adam Ahead' }),
    person({ $id: 'p-target', name: 'Priya Nair' }),
    person({ $id: 'p-decoy-behind', name: 'Zoe Behind' }),
  ]
  const sections = [
    section({ $id: 's-decoy1', personId: 'p-decoy-ahead' }),
    section({ $id: 's1', personId: 'p-target' }),
    section({ $id: 's2', personId: 'p-target' }),
    section({ $id: 's-decoy2', personId: 'p-decoy-behind' }),
    section({ $id: 's-decoy3', personId: 'p-decoy-behind' }),
    section({ $id: 's-decoy4', personId: 'p-decoy-behind' }),
  ]
  const interactions = [
    interaction({ $id: 'i-decoy1', personId: 'p-decoy-ahead' }),
    interaction({ $id: 'i1', personId: 'p-target' }),
    interaction({ $id: 'i2', personId: 'p-target' }),
    interaction({ $id: 'i3', personId: 'p-target' }),
    interaction({ $id: 'i4', personId: 'p-target' }),
  ]
  const events = [
    evt({ $id: 'ev-decoy1', personId: 'p-decoy-ahead' }),
    evt({ $id: 'ev-decoy2', personId: 'p-decoy-ahead' }),
    evt({ $id: 'ev1', personId: 'p-target' }),
  ]
  return { people, sections, interactions, events }
}

describe('DeletePersonPanel', () => {
  it('lists every person as a picker option, IN ORDER, with the FIRST option selected by default', () => {
    const { people, sections, interactions, events } = baseFixture()
    render(
      <DeletePersonPanel
        people={people} sections={sections} interactions={interactions} events={events}
        onArchive={vi.fn()} onHardDelete={vi.fn()} onPersonArchived={vi.fn()} onPersonDeleted={vi.fn()}
      />,
    )
    expect(screen.getByRole('option', { name: 'Adam Ahead' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Priya Nair' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Zoe Behind' })).toBeInTheDocument()

    // F8: the option order was unpinned (`{...people}.reverse()` survived), and the default
    // selection (`people[0]?.$id`) is computed off the UNREVERSED array — so under that mutant
    // the `<select>` would open on its LAST rendered option instead of its first.
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Adam Ahead', 'Priya Nair', 'Zoe Behind'])
    expect(screen.getByLabelText('Person')).toHaveValue('p-decoy-ahead')
  })

  it('archiving the selected (non-terminal) person calls onArchive(id, true) and reports the server person', async () => {
    const user = userEvent.setup()
    const { people, sections, interactions, events } = baseFixture()
    const onArchive = vi.fn().mockResolvedValue({ person: { ...people[1], archived: true } })
    const onPersonArchived = vi.fn()
    render(
      <DeletePersonPanel
        people={people} sections={sections} interactions={interactions} events={events}
        onArchive={onArchive} onHardDelete={vi.fn()} onPersonArchived={onPersonArchived} onPersonDeleted={vi.fn()}
      />,
    )

    await user.selectOptions(screen.getByLabelText('Person'), 'p-target')
    await user.click(screen.getByRole('button', { name: 'Archive' }))

    expect(onArchive).toHaveBeenCalledWith('p-target', true)
    await waitFor(() => expect(onPersonArchived).toHaveBeenCalledWith({ ...people[1], archived: true }))
  })

  it('an already-archived person shows Un-archive and calling it passes archived=false — REVERSIBLE, both directions', async () => {
    const user = userEvent.setup()
    const { sections, interactions, events } = baseFixture()
    const people = [
      person({ $id: 'p-decoy-ahead', name: 'Adam Ahead' }),
      person({ $id: 'p-target', name: 'Priya Nair', archived: true }),
      person({ $id: 'p-decoy-behind', name: 'Zoe Behind' }),
    ]
    const onArchive = vi.fn().mockResolvedValue({ person: { ...people[1], archived: false } })
    render(
      <DeletePersonPanel
        people={people} sections={sections} interactions={interactions} events={events}
        onArchive={onArchive} onHardDelete={vi.fn()} onPersonArchived={vi.fn()} onPersonDeleted={vi.fn()}
      />,
    )

    await user.selectOptions(screen.getByLabelText('Person'), 'p-target')
    await user.click(screen.getByRole('button', { name: 'Un-archive' }))

    expect(onArchive).toHaveBeenCalledWith('p-target', false)
  })

  // D-M14-30(g) (whole-branch review residual 2): `handleArchive`'s `catch` was reachable only by
  // making the injected `onArchive` REJECT rather than resolve `{ error }` — no test in this file
  // did that, for either error path. This closes the `catch`.
  it('a THROWN archive failure shows the catch-specific error, not the resolved-error copy (D-M14-30(g))', async () => {
    const user = userEvent.setup()
    const { people, sections, interactions, events } = baseFixture()
    const onArchive = vi.fn().mockRejectedValue(new Error('network down'))
    render(
      <DeletePersonPanel
        people={people} sections={sections} interactions={interactions} events={events}
        onArchive={onArchive} onHardDelete={vi.fn()} onPersonArchived={vi.fn()} onPersonDeleted={vi.fn()}
      />,
    )

    await user.selectOptions(screen.getByLabelText('Person'), 'p-target')
    await user.click(screen.getByRole('button', { name: 'Archive' }))

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Could not update this person. Please try again.'))
  })

  it('clicking Delete on the (non-terminal) target does NOT delete immediately — it swaps to a confirm naming the person AND the exact, non-coinciding cascade counts', async () => {
    const user = userEvent.setup()
    const { people, sections, interactions, events } = baseFixture()
    const onHardDelete = vi.fn()
    render(
      <DeletePersonPanel
        people={people} sections={sections} interactions={interactions} events={events}
        onArchive={vi.fn()} onHardDelete={onHardDelete} onPersonArchived={vi.fn()} onPersonDeleted={vi.fn()}
      />,
    )

    await user.selectOptions(screen.getByLabelText('Person'), 'p-target')
    await user.click(screen.getByRole('button', { name: 'Delete' }))

    expect(onHardDelete).not.toHaveBeenCalled()
    // Exact counts for the TARGET (2 sections, 4 interactions, 1 event) — the decoys' counts (1
    // section/1 interaction/2 events for Adam, 3 sections for Zoe) are all DIFFERENT, so reading
    // the wrong person's arrays or swapping which count goes in which slot fails this assertion.
    expect(screen.getByText('Delete Priya Nair, 2 sections, 4 logged interactions and 1 event? — this cannot be undone')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
  })

  it('Cancel on the hard-delete confirm returns to the plain Delete button without calling onHardDelete', async () => {
    const user = userEvent.setup()
    const { people, sections, interactions, events } = baseFixture()
    const onHardDelete = vi.fn()
    render(
      <DeletePersonPanel
        people={people} sections={sections} interactions={interactions} events={events}
        onArchive={vi.fn()} onHardDelete={onHardDelete} onPersonArchived={vi.fn()} onPersonDeleted={vi.fn()}
      />,
    )

    await user.selectOptions(screen.getByLabelText('Person'), 'p-target')
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(onHardDelete).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Confirm' })).not.toBeInTheDocument()
  })

  // C6 (closing review): the confirm's disarm-on-picker-change (`setConfirming(false)` in the
  // `<select>`'s `onChange`) and the error reset beside it (`setError('')`) had no oracle. Arm the
  // confirm for the (non-terminal) target, then switch the picker to the DECOY BEHIND — the confirm
  // must disarm rather than silently re-target Zoe Behind for a still-armed Confirm click. Unlike
  // the same-shape mutant on `handleConfirmDelete`'s own success path, nothing here unmounts the
  // block (the picker still has options), so the disarm is the only thing that can close it.
  it('changing the person picker while the hard-delete confirm is armed disarms it (C6)', async () => {
    const user = userEvent.setup()
    const { people, sections, interactions, events } = baseFixture()
    const onHardDelete = vi.fn()
    render(
      <DeletePersonPanel
        people={people} sections={sections} interactions={interactions} events={events}
        onArchive={vi.fn()} onHardDelete={onHardDelete} onPersonArchived={vi.fn()} onPersonDeleted={vi.fn()}
      />,
    )

    await user.selectOptions(screen.getByLabelText('Person'), 'p-target')
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Person'), 'p-decoy-behind')

    expect(screen.queryByRole('button', { name: 'Confirm' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument()
    expect(onHardDelete).not.toHaveBeenCalled()
  })

  // C6, the second half: `setError('')` beside `setConfirming(false)` in the same `onChange`. A
  // failed hard-delete leaves `confirming` armed (only the SUCCESS branch clears it) with an error
  // alert showing; switching the picker away must clear that stale error rather than carrying a
  // previous person's failure message onto the newly-selected one.
  it('changing the person picker clears a stale hard-delete error from the previously-selected person (C6)', async () => {
    const user = userEvent.setup()
    const { people, sections, interactions, events } = baseFixture()
    const onHardDelete = vi.fn().mockResolvedValue({ error: 'Could not delete this person. Please try again.' })
    render(
      <DeletePersonPanel
        people={people} sections={sections} interactions={interactions} events={events}
        onArchive={vi.fn()} onHardDelete={onHardDelete} onPersonArchived={vi.fn()} onPersonDeleted={vi.fn()}
      />,
    )

    await user.selectOptions(screen.getByLabelText('Person'), 'p-target')
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    await user.click(screen.getByRole('button', { name: 'Confirm' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Could not delete this person. Please try again.'))

    await user.selectOptions(screen.getByLabelText('Person'), 'p-decoy-behind')

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('Confirm on the hard-delete confirm calls onHardDelete(id) and, on success, onPersonDeleted(id)', async () => {
    const user = userEvent.setup()
    const { people, sections, interactions, events } = baseFixture()
    const onHardDelete = vi.fn().mockResolvedValue({ ok: true })
    const onPersonDeleted = vi.fn()
    render(
      <DeletePersonPanel
        people={people} sections={sections} interactions={interactions} events={events}
        onArchive={vi.fn()} onHardDelete={onHardDelete} onPersonArchived={vi.fn()} onPersonDeleted={onPersonDeleted}
      />,
    )

    await user.selectOptions(screen.getByLabelText('Person'), 'p-target')
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    await user.click(screen.getByRole('button', { name: 'Confirm' }))

    expect(onHardDelete).toHaveBeenCalledWith('p-target')
    await waitFor(() => expect(onPersonDeleted).toHaveBeenCalledWith('p-target'))
  })

  it('a failed hard delete shows the server error and does not call onPersonDeleted', async () => {
    const user = userEvent.setup()
    const { people, sections, interactions, events } = baseFixture()
    const onHardDelete = vi.fn().mockResolvedValue({ error: 'Could not delete this person. Please try again.' })
    const onPersonDeleted = vi.fn()
    render(
      <DeletePersonPanel
        people={people} sections={sections} interactions={interactions} events={events}
        onArchive={vi.fn()} onHardDelete={onHardDelete} onPersonArchived={vi.fn()} onPersonDeleted={onPersonDeleted}
      />,
    )

    await user.selectOptions(screen.getByLabelText('Person'), 'p-target')
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    await user.click(screen.getByRole('button', { name: 'Confirm' }))

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Could not delete this person. Please try again.'))
    expect(onPersonDeleted).not.toHaveBeenCalled()
  })

  // D-M14-30(g) (whole-branch review residual 2): `handleConfirmDelete`'s `catch` was reachable
  // only by making `onHardDelete` REJECT — untested. Its hardcoded copy happens to match the
  // resolved-`{error}` test's own mock string above, but a rejected promise never reaches the
  // `if ('error' in res)` branch at all — this exercises the catch block itself, not a coincidence.
  it('a THROWN hard-delete failure shows the catch copy and does not call onPersonDeleted (D-M14-30(g))', async () => {
    const user = userEvent.setup()
    const { people, sections, interactions, events } = baseFixture()
    const onHardDelete = vi.fn().mockRejectedValue(new Error('network down'))
    const onPersonDeleted = vi.fn()
    render(
      <DeletePersonPanel
        people={people} sections={sections} interactions={interactions} events={events}
        onArchive={vi.fn()} onHardDelete={onHardDelete} onPersonArchived={vi.fn()} onPersonDeleted={onPersonDeleted}
      />,
    )

    await user.selectOptions(screen.getByLabelText('Person'), 'p-target')
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    await user.click(screen.getByRole('button', { name: 'Confirm' }))

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Could not delete this person. Please try again.'))
    expect(onPersonDeleted).not.toHaveBeenCalled()
  })

  it('singular counts read "1 section" / "1 event" (not "1 sections" / "1 events")', async () => {
    const user = userEvent.setup()
    const people = [person({ $id: 'p-solo', name: 'Solo Person' })]
    const sections = [section({ $id: 's1', personId: 'p-solo' })]
    const interactions: InteractionDoc[] = []
    const events = [evt({ $id: 'e1', personId: 'p-solo' })]
    render(
      <DeletePersonPanel
        people={people} sections={sections} interactions={interactions} events={events}
        onArchive={vi.fn()} onHardDelete={vi.fn()} onPersonArchived={vi.fn()} onPersonDeleted={vi.fn()}
      />,
    )

    await user.selectOptions(screen.getByLabelText('Person'), 'p-solo')
    await user.click(screen.getByRole('button', { name: 'Delete' }))

    expect(screen.getByText('Delete Solo Person, 1 section, 0 logged interactions and 1 event? — this cannot be undone')).toBeInTheDocument()
  })
})
