import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { OfflineBanner } from './OfflineBanner'
import { useOfflineStore } from '@/src/state/offlineStore'

beforeEach(() => {
  useOfflineStore.setState({ stale: false })
})

describe('OfflineBanner', () => {
  it('renders nothing while the view is fresh', () => {
    const { container } = render(<OfflineBanner />)
    expect(container).toBeEmptyDOMElement()
  })

  it('announces a saved copy when the view is stale', () => {
    useOfflineStore.setState({ stale: true })
    render(<OfflineBanner />)
    expect(screen.getByRole('status')).toHaveTextContent(/saved copy/i)
  })

  // M16.0's rule, applied to new copy: the cache is plaintext on disk. The banner must not
  // imply otherwise.
  it('claims nothing about encryption, security or privacy', () => {
    useOfflineStore.setState({ stale: true })
    const { container } = render(<OfflineBanner />)
    expect(container.textContent ?? '').not.toMatch(/encrypt|secure|private|protected/i)
  })
})
