import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ResetPanel } from './ResetPanel'

// M14 T7 (§15.2, D-M14-18, D-M14-19): "Reset demo data" — destructive, behind a two-step
// in-place confirm, with D-M14-18's HONEST copy: "Deletes everything in your account and
// reloads the demo data." — NOT §15.2's prototype copy ("Clears everything saved on this
// device…"), which describes a local store (IndexedDB) this build does not have until M16.

describe('ResetPanel', () => {
  it('shows D-M14-18\'s honest copy, NOT §15.2\'s "device" copy', () => {
    render(<ResetPanel onReset={vi.fn()} onReloaded={vi.fn()} />)
    expect(screen.getByText('Deletes everything in your account and reloads the demo data.')).toBeInTheDocument()
    expect(screen.queryByText(/Clears everything saved on this device/)).not.toBeInTheDocument()
  })

  it('clicking Reset does NOT reset immediately — it swaps to a two-step confirm', async () => {
    const user = userEvent.setup()
    const onReset = vi.fn()
    render(<ResetPanel onReset={onReset} onReloaded={vi.fn()} />)

    await user.click(screen.getByRole('button', { name: 'Reset demo data' }))

    expect(onReset).not.toHaveBeenCalled()
    expect(screen.getByText('Reset demo data — this cannot be undone')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
  })

  it('Cancel returns to the plain button without calling onReset', async () => {
    const user = userEvent.setup()
    const onReset = vi.fn()
    render(<ResetPanel onReset={onReset} onReloaded={vi.fn()} />)

    await user.click(screen.getByRole('button', { name: 'Reset demo data' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(onReset).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Reset demo data' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Confirm' })).not.toBeInTheDocument()
  })

  it('Confirm calls onReset and, on success, onReloaded — AND the armed confirm closes (C4)', async () => {
    const user = userEvent.setup()
    const onReset = vi.fn().mockResolvedValue({ created: 9 })
    const onReloaded = vi.fn()
    render(<ResetPanel onReset={onReset} onReloaded={onReloaded} />)

    await user.click(screen.getByRole('button', { name: 'Reset demo data' }))
    await user.click(screen.getByRole('button', { name: 'Confirm' }))

    expect(onReset).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(onReloaded).toHaveBeenCalledTimes(1))
    // C4 (closing review): `setConfirming(false)` in the success branch had no oracle — dropping
    // it left the armed "Reset demo data — this cannot be undone" / Confirm / Cancel row on screen
    // after the reset had already run. Unlike `DeletePersonPanel`'s twin mutant (masked because
    // deleting the person unmounts the whole confirm block), nothing here unmounts this panel, so
    // the plain "Reset demo data" button reappearing is the oracle.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Reset demo data' })).toBeInTheDocument())
  })

  it('a failed reset shows the server error and does not call onReloaded', async () => {
    const user = userEvent.setup()
    const onReset = vi.fn().mockResolvedValue({ error: 'Could not reset your demo data. Please try again.' })
    const onReloaded = vi.fn()
    render(<ResetPanel onReset={onReset} onReloaded={onReloaded} />)

    await user.click(screen.getByRole('button', { name: 'Reset demo data' }))
    await user.click(screen.getByRole('button', { name: 'Confirm' }))

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Could not reset your demo data. Please try again.'))
    expect(onReloaded).not.toHaveBeenCalled()
  })

  // D-M14-30(g) (whole-branch review residual 2): `handleConfirm`'s `catch` was reachable only by
  // making `onReset` REJECT rather than resolve `{ error }` — untested until now.
  it('a THROWN reset failure shows the catch copy and does not call onReloaded (D-M14-30(g))', async () => {
    const user = userEvent.setup()
    const onReset = vi.fn().mockRejectedValue(new Error('network down'))
    const onReloaded = vi.fn()
    render(<ResetPanel onReset={onReset} onReloaded={onReloaded} />)

    await user.click(screen.getByRole('button', { name: 'Reset demo data' }))
    await user.click(screen.getByRole('button', { name: 'Confirm' }))

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Could not reset your demo data. Please try again.'))
    expect(onReloaded).not.toHaveBeenCalled()
  })

  // F3/R4 (final review §7): `setError('')` at the top of `handleConfirm` (ResetPanel.tsx:29) had
  // no oracle — deleting it survived the whole suite. A failed reset does not disarm the confirm
  // (no `setConfirming(false)` on that branch), so Confirm stays clickable; a second, successful
  // attempt must clear the stale error, not leave it sitting under the success path.
  it('a successful reset clears a stale error from a previous failed attempt (F3/R4)', async () => {
    const user = userEvent.setup()
    const onReset = vi.fn()
      .mockResolvedValueOnce({ error: 'Could not reset your demo data. Please try again.' })
      .mockResolvedValueOnce({ created: 9 })
    const onReloaded = vi.fn()
    render(<ResetPanel onReset={onReset} onReloaded={onReloaded} />)

    await user.click(screen.getByRole('button', { name: 'Reset demo data' }))
    await user.click(screen.getByRole('button', { name: 'Confirm' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Could not reset your demo data. Please try again.'))

    await user.click(screen.getByRole('button', { name: 'Confirm' }))

    await waitFor(() => expect(onReloaded).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
