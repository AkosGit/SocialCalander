import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, waitFor } from '@testing-library/react'

const replayQueue = vi.fn(async () => ({ replayed: 0, blocked: 0 }))
vi.mock('@/src/data/queue', () => ({ replayQueue }))
vi.mock('@/src/data/queueDispatch', () => ({ queueDispatch: vi.fn() }))

const { QueueDrainer } = await import('./QueueDrainer')

beforeEach(() => { replayQueue.mockClear() })

describe('QueueDrainer (spec D-Q-6)', () => {
  it('drains once on mount', async () => {
    render(<QueueDrainer />)
    await waitFor(() => expect(replayQueue).toHaveBeenCalledTimes(1))
  })

  it('drains again when the browser comes back online', async () => {
    render(<QueueDrainer />)
    await waitFor(() => expect(replayQueue).toHaveBeenCalledTimes(1))
    window.dispatchEvent(new Event('online'))
    await waitFor(() => expect(replayQueue).toHaveBeenCalledTimes(2))
  })

  it('stops listening once unmounted', async () => {
    const { unmount } = render(<QueueDrainer />)
    await waitFor(() => expect(replayQueue).toHaveBeenCalledTimes(1))
    unmount()
    window.dispatchEvent(new Event('online'))
    expect(replayQueue).toHaveBeenCalledTimes(1)
  })

  it('renders nothing', () => {
    const { container } = render(<QueueDrainer />)
    expect(container).toBeEmptyDOMElement()
  })
})
