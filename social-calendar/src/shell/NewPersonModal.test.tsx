import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NewPersonModal } from './NewPersonModal'
import { createPersonAction } from '@/app/(app)/actions'
import { useScopeStore } from '@/src/state/scopeStore'
import { EVERYONE } from '@/src/domain/scope'
import type { CircleDoc } from '@/src/data/schema'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))
vi.mock('@/app/(app)/actions', () => ({ createPersonAction: vi.fn() }))

const mockedCreatePersonAction = vi.mocked(createPersonAction)

const circles: CircleDoc[] = [
  { $id: 'c-fam', name: 'Family', order: 0 },
  { $id: 'c-cf', name: 'Close Friends', order: 1 },
  { $id: 'c-work', name: 'Work', order: 2 },
]

describe('NewPersonModal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useScopeStore.setState({ scope: EVERYONE })
  })

  it('disables Create until the name is non-empty, and disables it again once cleared', async () => {
    render(<NewPersonModal open onClose={vi.fn()} circles={circles} />)
    const create = screen.getByRole('button', { name: 'Create' })
    expect(create).toBeDisabled()

    const name = screen.getByLabelText('Name')
    await userEvent.type(name, 'Priya Shah')
    expect(create).toBeEnabled()

    await userEvent.clear(name)
    expect(create).toBeDisabled()
  })

  it('defaults the circle selection to Close Friends and submits with its id when untouched', async () => {
    mockedCreatePersonAction.mockResolvedValue({ id: 'new1' })
    render(<NewPersonModal open onClose={vi.fn()} circles={circles} />)

    await userEvent.type(screen.getByLabelText('Name'), 'Priya Shah')
    await userEvent.click(screen.getByRole('button', { name: 'Create' }))

    expect(mockedCreatePersonAction).toHaveBeenCalledWith('Priya Shah', 'c-cf')
  })

  it('falls back to the lowest-order circle when no circle is named Close Friends', async () => {
    mockedCreatePersonAction.mockResolvedValue({ id: 'new1' })
    const noCloseFriends: CircleDoc[] = [
      { $id: 'c-buddies', name: 'Buddies', order: 2 },
      { $id: 'c-acq', name: 'Acquaintances', order: 1 },
    ]
    render(<NewPersonModal open onClose={vi.fn()} circles={noCloseFriends} />)

    await userEvent.type(screen.getByLabelText('Name'), 'Priya Shah')
    await userEvent.click(screen.getByRole('button', { name: 'Create' }))

    expect(mockedCreatePersonAction).toHaveBeenCalledWith('Priya Shah', 'c-acq')
  })

  it('submits when Enter is pressed in the Name field', async () => {
    mockedCreatePersonAction.mockResolvedValue({ id: 'new1' })
    render(<NewPersonModal open onClose={vi.fn()} circles={circles} />)

    await userEvent.type(screen.getByLabelText('Name'), 'Priya Shah{Enter}')

    expect(mockedCreatePersonAction).toHaveBeenCalledWith('Priya Shah', 'c-cf')
  })

  it('submits the clicked circle instead of the default once a different chip is picked', async () => {
    mockedCreatePersonAction.mockResolvedValue({ id: 'new1' })
    render(<NewPersonModal open onClose={vi.fn()} circles={circles} />)

    await userEvent.type(screen.getByLabelText('Name'), 'Priya Shah')
    await userEvent.click(screen.getByRole('button', { name: 'Work' }))
    await userEvent.click(screen.getByRole('button', { name: 'Create' }))

    expect(mockedCreatePersonAction).toHaveBeenCalledWith('Priya Shah', 'c-work')
  })

  it('on success, routes to the new profile, scopes to the new person, and closes', async () => {
    mockedCreatePersonAction.mockResolvedValue({ id: 'new1' })
    const onClose = vi.fn()
    const onCreated = vi.fn()
    render(<NewPersonModal open onClose={onClose} circles={circles} onCreated={onCreated} />)

    await userEvent.type(screen.getByLabelText('Name'), 'Priya Shah')
    await userEvent.click(screen.getByRole('button', { name: 'Create' }))

    await waitFor(() => expect(push).toHaveBeenCalledWith('/profile/new1'))
    expect(useScopeStore.getState().scope).toEqual({ kind: 'person', id: 'new1', name: 'Priya Shah' })
    expect(onCreated).toHaveBeenCalledWith('new1')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('on error, shows the message as an alert, keeps the modal open, and re-enables Create', async () => {
    mockedCreatePersonAction.mockResolvedValue({ error: 'boom' })
    const onClose = vi.fn()
    render(<NewPersonModal open onClose={onClose} circles={circles} />)

    await userEvent.type(screen.getByLabelText('Name'), 'Priya Shah')
    await userEvent.click(screen.getByRole('button', { name: 'Create' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('boom')
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Create' })).toBeEnabled()
    expect(push).not.toHaveBeenCalled()
  })
  // M16.1 T5 review, Ruling 2 — the oracle for the silent-no-op defect. This modal is mounted by
  // ScopeBar, which loads `circles` asynchronously and now does so through the offline cache, so
  // the modal CAN be opened while `circles` is still []. Before the fix `circleId` was seeded once
  // (`useState(() => defaultCircleId(circles))`) while the chip list rendered live from props, so
  // a later-arriving list produced chips with NONE selected, and Create — enabled, because it only
  // checked `pending || name.trim() === ''` — hit `handleSubmit`'s `!circleId` guard and returned
  // silently. No person, no error, no signal. Two tests, one per half of the fix.
  it('a circle list that arrives AFTER the modal opened still selects a default — Create is never enabled and inert', async () => {
    mockedCreatePersonAction.mockResolvedValue({ id: 'new1' })
    // Opened before ScopeBar's roster landed: no circles yet.
    const { rerender } = render(<NewPersonModal open onClose={vi.fn()} circles={[]} />)
    await userEvent.type(screen.getByLabelText('Name'), 'Priya Shah')

    // The roster lands a moment later — the same props update ScopeBar performs.
    rerender(<NewPersonModal open onClose={vi.fn()} circles={circles} />)

    // The default must now be selected, not frozen at undefined.
    expect(screen.getByRole('button', { name: 'Close Friends' })).toHaveAttribute('aria-pressed', 'true')

    await userEvent.click(screen.getByRole('button', { name: 'Create' }))
    expect(mockedCreatePersonAction).toHaveBeenCalledWith('Priya Shah', 'c-cf')
  })

  it('Create is DISABLED, not silently inert, while there is no circle to assign', async () => {
    render(<NewPersonModal open onClose={vi.fn()} circles={[]} />)
    await userEvent.type(screen.getByLabelText('Name'), 'Priya Shah')

    // A named person with nowhere to put them: the button must show it cannot act. The old
    // `disabled={pending || name.trim() === ''}` read ENABLED here and did nothing when clicked.
    expect(screen.getByRole('button', { name: 'Create' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Create' }))
    expect(mockedCreatePersonAction).not.toHaveBeenCalled()
  })
})
