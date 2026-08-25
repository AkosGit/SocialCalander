import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import OfflinePage from './page'

describe('the offline fallback page', () => {
  it('says the app is offline and that nothing was saved for this view', () => {
    render(<OfflinePage />)
    expect(screen.getByRole('heading', { name: /offline/i })).toBeInTheDocument()
    expect(screen.getByText(/not saved on this device/i)).toBeInTheDocument()
  })

  // M16.0's rule, and D-PWA-8. The cache is plaintext on disk; this page must not imply
  // otherwise while explaining why content is missing.
  it('claims nothing about encryption, security or privacy', () => {
    const { container } = render(<OfflinePage />)
    expect(container.textContent ?? '').not.toMatch(/encrypt|secure|private|protected/i)
  })
})
