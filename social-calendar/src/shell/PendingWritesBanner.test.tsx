import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { PendingWritesBanner } from './PendingWritesBanner'
import { useQueueStore } from '@/src/state/queueStore'

beforeEach(() => { useQueueStore.getState().setCounts({ pending: 0, blocked: 0 }) })

describe('PendingWritesBanner (spec D-Q-7)', () => {
  it('renders nothing when the queue is empty', () => {
    const { container } = render(<PendingWritesBanner />)
    expect(container).toBeEmptyDOMElement()
  })

  it('says a pending change lives on this device only', () => {
    useQueueStore.getState().setCounts({ pending: 1, blocked: 0 })
    render(<PendingWritesBanner />)
    expect(screen.getByRole('status')).toHaveTextContent(
      "1 change is saved on this device only — it'll sync when you're back online.",
    )
  })

  it('pluralises', () => {
    useQueueStore.getState().setCounts({ pending: 4, blocked: 0 })
    render(<PendingWritesBanner />)
    expect(screen.getByRole('status')).toHaveTextContent('4 changes are saved on this device only')
  })

  it('reports blocked writes as not saved', () => {
    useQueueStore.getState().setCounts({ pending: 0, blocked: 2 })
    render(<PendingWritesBanner />)
    expect(screen.getByRole('status')).toHaveTextContent(
      "2 changes couldn't be saved. Reload to see the current data.",
    )
  })

  it('shows both sentences when both counts are non-zero', () => {
    useQueueStore.getState().setCounts({ pending: 1, blocked: 1 })
    render(<PendingWritesBanner />)
    const status = screen.getByRole('status')
    expect(status).toHaveTextContent('1 change is saved on this device only')
    expect(status).toHaveTextContent("1 change couldn't be saved")
  })

  it('never claims a queued change is synced, secure or backed up (M16.0)', () => {
    useQueueStore.getState().setCounts({ pending: 2, blocked: 2 })
    render(<PendingWritesBanner />)
    expect(screen.getByRole('status').textContent).not.toMatch(/synced|secure|encrypted|backed up/i)
  })
})
