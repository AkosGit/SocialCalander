import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ManageCirclesModal } from './ManageCirclesModal'
import { addCircleAction, renameCircleAction, deleteCircleAction } from '@/app/(app)/actions'
import { useScopeStore } from '@/src/state/scopeStore'
import { EVERYONE } from '@/src/domain/scope'
import type { CircleDoc, PersonDoc } from '@/src/data/schema'

vi.mock('@/app/(app)/actions', () => ({
  addCircleAction: vi.fn(),
  renameCircleAction: vi.fn(),
  deleteCircleAction: vi.fn(),
}))

const mockedAddCircleAction = vi.mocked(addCircleAction)
const mockedRenameCircleAction = vi.mocked(renameCircleAction)
const mockedDeleteCircleAction = vi.mocked(deleteCircleAction)

/** A promise the test can resolve on its own schedule, to assert mid-flight UI state. */
function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => { resolve = res })
  return { promise, resolve }
}

function circle(overrides: Partial<CircleDoc>): CircleDoc {
  return { $id: 'c0', name: 'Circle', order: 0, ...overrides }
}
function person(overrides: Partial<PersonDoc>): PersonDoc {
  return {
    $id: 'p0', name: 'Person', circleId: 'c-fam', city: '', country: '', hue: 0,
    cadence: { every: 2, unit: 'weeks' }, lastContactAt: '', addr: '', lat: null, lng: null,
    bday: '', tz: null, archived: false, snoozedUntil: '', updatedAt: '', ...overrides,
  }
}

const twoCircles: CircleDoc[] = [
  circle({ $id: 'c-fam', name: 'Family', order: 0 }),
  circle({ $id: 'c-work', name: 'Work', order: 1 }),
]
const people: PersonDoc[] = [
  person({ $id: 'p1', name: 'Alex', circleId: 'c-work' }),
  person({ $id: 'p2', name: 'Sam', circleId: 'c-work' }),
  person({ $id: 'p3', name: 'Jo', circleId: 'c-fam' }),
]

describe('ManageCirclesModal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useScopeStore.setState({ scope: EVERYONE })
  })

  it("updates the Work row's visible name live as you type, without touching its member count", async () => {
    render(<ManageCirclesModal open onClose={vi.fn()} circles={twoCircles} people={people} />)
    const row = screen.getByTestId('circle-row-c-work')
    const nameInput = within(row).getByLabelText('Circle name: Work')

    await userEvent.clear(nameInput)
    await userEvent.type(nameInput, 'Colleagues')

    expect(within(row).queryByDisplayValue('Work')).toBeNull()
    expect(within(row).getByDisplayValue('Colleagues')).toBeInTheDocument()
    // Non-tautological: renaming must not recompute or disturb the count part of the row.
    expect(within(row).getByText('· 2 people')).toBeInTheDocument()
  })

  it('hides the delete control when only one circle remains, and shows one per row when two or more remain', () => {
    const single = render(
      <ManageCirclesModal open onClose={vi.fn()} circles={[circle({ $id: 'only', name: 'Everyone', order: 0 })]} people={[]} />,
    )
    expect(single.queryByRole('button', { name: /delete/i })).toBeNull()

    const multi = render(<ManageCirclesModal open onClose={vi.fn()} circles={twoCircles} people={people} />)
    expect(multi.getAllByRole('button', { name: /delete/i })).toHaveLength(2)
  })

  it('disables Add while the name is empty or a case-insensitive duplicate, and enables it for a fresh name', async () => {
    render(<ManageCirclesModal open onClose={vi.fn()} circles={twoCircles} people={people} />)
    const addInput = screen.getByPlaceholderText('New circle name')
    const addButton = screen.getByRole('button', { name: 'Add' })
    expect(addButton).toBeDisabled()

    await userEvent.type(addInput, 'work')
    expect(addButton).toBeDisabled()

    await userEvent.clear(addInput)
    await userEvent.type(addInput, 'Neighbours')
    expect(addButton).toBeEnabled()
  })

  it('adds the new circle row returned by the action when Add is clicked', async () => {
    mockedAddCircleAction.mockResolvedValue({ id: 'c-new', order: 2 })
    render(<ManageCirclesModal open onClose={vi.fn()} circles={twoCircles} people={people} />)

    await userEvent.type(screen.getByPlaceholderText('New circle name'), 'Neighbours')
    await userEvent.click(screen.getByRole('button', { name: 'Add' }))

    expect(mockedAddCircleAction).toHaveBeenCalledWith('Neighbours')
    expect(await screen.findByDisplayValue('Neighbours')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('New circle name')).toHaveValue('')
  })

  it('auto-names a blank circle on Done, persists only the changed circle, cascades the active scope, and closes', async () => {
    mockedRenameCircleAction.mockResolvedValue({ ok: true })
    useScopeStore.setState({ scope: { kind: 'circle', id: 'c-work', name: 'Work' } })
    const onClose = vi.fn()
    render(<ManageCirclesModal open onClose={onClose} circles={twoCircles} people={people} />)

    await userEvent.clear(screen.getByLabelText('Circle name: Work'))
    await userEvent.click(screen.getByRole('button', { name: 'Done' }))

    await waitFor(() => expect(mockedRenameCircleAction).toHaveBeenCalledWith('c-work', 'Circle 2'))
    // The untouched Family row must not trigger a persist call.
    expect(mockedRenameCircleAction).toHaveBeenCalledTimes(1)
    expect(useScopeStore.getState().scope).toEqual({ kind: 'circle', id: 'c-work', name: 'Circle 2' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('names a blank circle by its order-ascending position, not by the array order of the circles prop', async () => {
    mockedRenameCircleAction.mockResolvedValue({ ok: true })
    // Deliberately arranged so raw-array-position('c-work') = 1 (Circle 1, wrong) while
    // order-ascending-position('c-work') = 2 (Circle 2, correct) — the two must disagree,
    // or this test can't distinguish sort-by-order logic from raw-array-index logic.
    const scrambled: CircleDoc[] = [
      circle({ $id: 'c-work', name: '', order: 1 }),
      circle({ $id: 'c-fam', name: 'Family', order: 0 }),
    ]
    render(<ManageCirclesModal open onClose={vi.fn()} circles={scrambled} people={people} />)

    await userEvent.click(screen.getByRole('button', { name: 'Done' }))

    await waitFor(() => expect(mockedRenameCircleAction).toHaveBeenCalledWith('c-work', 'Circle 2'))
  })

  it('deletes the Work circle via the action, removes its row, and resets an active Work scope to Everyone', async () => {
    mockedDeleteCircleAction.mockResolvedValue({ ok: true })
    useScopeStore.setState({ scope: { kind: 'circle', id: 'c-work', name: 'Work' } })
    render(<ManageCirclesModal open onClose={vi.fn()} circles={twoCircles} people={people} />)

    await userEvent.click(screen.getByRole('button', { name: 'Delete Work' }))

    await waitFor(() => expect(mockedDeleteCircleAction).toHaveBeenCalledWith('c-work'))
    expect(screen.queryByLabelText('Circle name: Work')).toBeNull()
    expect(useScopeStore.getState().scope).toEqual(EVERYONE)
  })

  it('shows a role=alert message and leaves the row list unchanged when delete fails', async () => {
    mockedDeleteCircleAction.mockResolvedValue({ error: 'boom' })
    render(<ManageCirclesModal open onClose={vi.fn()} circles={twoCircles} people={people} />)

    await userEvent.click(screen.getByRole('button', { name: 'Delete Work' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('boom')
    expect(screen.getByLabelText('Circle name: Work')).toBeInTheDocument()
  })

  it('shows a role=alert message and does not append a row when add fails', async () => {
    mockedAddCircleAction.mockResolvedValue({ error: 'boom' })
    render(<ManageCirclesModal open onClose={vi.fn()} circles={twoCircles} people={people} />)

    await userEvent.type(screen.getByPlaceholderText('New circle name'), 'Neighbours')
    await userEvent.click(screen.getByRole('button', { name: 'Add' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('boom')
    expect(screen.getAllByLabelText(/^Circle name:/)).toHaveLength(2)
  })

  it('disables Add while addCircleAction is in flight so a second click cannot double-submit', async () => {
    const { promise, resolve } = deferred<{ id: string; order: number }>()
    mockedAddCircleAction.mockReturnValue(promise)
    render(<ManageCirclesModal open onClose={vi.fn()} circles={twoCircles} people={people} />)

    await userEvent.type(screen.getByPlaceholderText('New circle name'), 'Neighbours')
    const addButton = screen.getByRole('button', { name: 'Add' })
    await userEvent.click(addButton)

    expect(addButton).toBeDisabled()
    // A second click attempt while pending must not fire the action again.
    await userEvent.click(addButton)
    expect(mockedAddCircleAction).toHaveBeenCalledTimes(1)

    resolve({ id: 'c-new', order: 2 })
    expect(await screen.findByDisplayValue('Neighbours')).toBeInTheDocument()
    // Add clears its own input on success, so it stays disabled by the empty-name
    // rule regardless of `pending` — type a fresh name to prove `pending` itself
    // was actually reset rather than left stuck `true`.
    await userEvent.type(screen.getByPlaceholderText('New circle name'), 'More')
    await waitFor(() => expect(addButton).toBeEnabled())
  })

  it('disables the Delete button while deleteCircleAction is in flight so a second click cannot double-submit', async () => {
    const { promise, resolve } = deferred<{ ok: true }>()
    mockedDeleteCircleAction.mockReturnValue(promise)
    render(<ManageCirclesModal open onClose={vi.fn()} circles={twoCircles} people={people} />)

    const deleteButton = screen.getByRole('button', { name: 'Delete Work' })
    await userEvent.click(deleteButton)

    expect(deleteButton).toBeDisabled()
    // A second click attempt while pending must not fire the action again.
    await userEvent.click(deleteButton)
    expect(mockedDeleteCircleAction).toHaveBeenCalledTimes(1)

    resolve({ ok: true })
    await waitFor(() => expect(screen.queryByLabelText('Circle name: Work')).toBeNull())
  })
})
