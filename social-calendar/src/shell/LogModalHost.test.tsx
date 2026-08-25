import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LogModalHost } from './LogModalHost'
import { getScopeData, saveLog } from '@/app/(app)/actions'
import { useLogModalStore } from '@/src/state/logModalStore'
import { useRefreshStore } from '@/src/state/refreshStore'
import type { CircleDoc, InteractionDoc, PersonDoc } from '@/src/data/schema'

vi.mock('@/app/(app)/actions', () => ({
  getScopeData: vi.fn(),
  saveLog: vi.fn(),
}))

const mockedGetScopeData = vi.mocked(getScopeData)
const mockedSaveLog = vi.mocked(saveLog)

function person(overrides: Partial<PersonDoc>): PersonDoc {
  return {
    $id: 'p0', name: 'Person', circleId: 'family', city: '', country: '', hue: 0,
    cadence: { every: 2, unit: 'weeks' }, lastContactAt: '2026-07-20T00:00:00.000Z', addr: '',
    lat: null, lng: null, bday: '', tz: null, archived: false, snoozedUntil: '', updatedAt: '', ...overrides,
  }
}
const circles: CircleDoc[] = [{ $id: 'family', name: 'Family', order: 0 }]
const people: PersonDoc[] = [person({ $id: 'lena', name: 'Lena Marchetti' })]
const entry: InteractionDoc = {
  $id: 'i-1', personId: 'lena', type: 'Call', note: 'Called her', at: '2026-07-25T00:00:00.000Z', updatedAt: '',
}

describe('LogModalHost', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useLogModalStore.setState({ open: false, personId: undefined })
    useRefreshStore.setState({ logNonce: 0 })
    mockedGetScopeData.mockResolvedValue({ people, circles })
  })

  it('loads people via getScopeData on mount', async () => {
    render(<LogModalHost />)
    await waitFor(() => expect(mockedGetScopeData).toHaveBeenCalledTimes(1))
  })

  it('renders the modal only when the store is open', async () => {
    render(<LogModalHost />)
    await waitFor(() => expect(mockedGetScopeData).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('heading', { name: 'Log an interaction' })).toBeNull()

    act(() => useLogModalStore.getState().openLog('lena'))
    expect(screen.getByRole('heading', { name: 'Log an interaction' })).toBeInTheDocument()

    act(() => useLogModalStore.getState().close())
    expect(screen.queryByRole('heading', { name: 'Log an interaction' })).toBeNull()
  })

  it('on a successful save calls saveLog with (personId, type, note), bumps logNonce, and closes', async () => {
    const user = userEvent.setup()
    mockedSaveLog.mockResolvedValue({ entry })
    render(<LogModalHost />)
    await waitFor(() => expect(mockedGetScopeData).toHaveBeenCalledTimes(1))

    act(() => useLogModalStore.getState().openLog('lena'))
    await user.click(screen.getByRole('button', { name: 'Call' }))
    await user.type(screen.getByLabelText('Note'), 'Called her')
    await user.click(screen.getByRole('button', { name: 'Save to timeline' }))

    await waitFor(() => expect(mockedSaveLog).toHaveBeenCalledWith('lena', 'Call', 'Called her'))
    expect(useRefreshStore.getState().logNonce).toBe(1)
    await waitFor(() => expect(useLogModalStore.getState().open).toBe(false))
  })

  it('on an error does NOT bump logNonce and keeps the modal open showing the error', async () => {
    const user = userEvent.setup()
    mockedSaveLog.mockResolvedValue({ error: 'Could not save this interaction. Please try again.' })
    render(<LogModalHost />)
    await waitFor(() => expect(mockedGetScopeData).toHaveBeenCalledTimes(1))

    act(() => useLogModalStore.getState().openLog('lena'))
    await user.type(screen.getByLabelText('Note'), 'Called her')
    await user.click(screen.getByRole('button', { name: 'Save to timeline' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save this interaction. Please try again.')
    expect(useRefreshStore.getState().logNonce).toBe(0)
    expect(useLogModalStore.getState().open).toBe(true)
  })
})
