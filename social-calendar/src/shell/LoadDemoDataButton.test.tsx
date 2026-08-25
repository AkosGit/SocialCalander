import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LoadDemoDataButton } from './LoadDemoDataButton'
import { loadDemoDataAction } from '@/app/(app)/actions'

vi.mock('@/app/(app)/actions', () => ({ loadDemoDataAction: vi.fn() }))
const mockedLoadDemoDataAction = vi.mocked(loadDemoDataAction)

describe('LoadDemoDataButton', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('calls loadDemoDataAction on click and fires the injected onLoaded when it succeeds', async () => {
    mockedLoadDemoDataAction.mockResolvedValue({ created: 8 })
    const onLoaded = vi.fn()
    render(<LoadDemoDataButton onLoaded={onLoaded} />)

    await userEvent.click(screen.getByRole('button', { name: 'Load demo data' }))

    expect(mockedLoadDemoDataAction).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(onLoaded).toHaveBeenCalledTimes(1))
  })

  it('resets pending on success so the button is not left disabled with a non-reloading onLoaded', async () => {
    mockedLoadDemoDataAction.mockResolvedValue({ created: 8 })
    const onLoaded = vi.fn()
    render(<LoadDemoDataButton onLoaded={onLoaded} />)

    const button = screen.getByRole('button', { name: 'Load demo data' })
    await userEvent.click(button)

    await waitFor(() => expect(onLoaded).toHaveBeenCalledTimes(1))
    expect(button).toBeEnabled()
  })

  it('shows the error as an alert and does not call onLoaded when it fails', async () => {
    mockedLoadDemoDataAction.mockResolvedValue({ error: 'boom' })
    const onLoaded = vi.fn()
    render(<LoadDemoDataButton onLoaded={onLoaded} />)

    await userEvent.click(screen.getByRole('button', { name: 'Load demo data' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('boom')
    expect(onLoaded).not.toHaveBeenCalled()
  })
})
