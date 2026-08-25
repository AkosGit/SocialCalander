import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ExportModal } from './ExportModal'

// M14 T7 fix wave (F1, D-M14-6, D-M14-7, wave 46): the export disclosure modal. Oracles: the
// `.md` copy renders verbatim; the `.ics` copy renders and is DIFFERENT (D-M13-16 shape 2, at the
// copy level — a single hard-coded string cannot satisfy both assertions); Confirm/Cancel wire to
// onConfirm/onClose and nothing else.

describe('ExportModal', () => {
  it('renders nothing when closed', () => {
    render(<ExportModal open={false} kind="md" pending={false} onConfirm={vi.fn()} onClose={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Export' })).not.toBeInTheDocument()
  })

  it("the .md modal carries D-M14-7's sentence VERBATIM", () => {
    render(<ExportModal open kind="md" pending={false} onConfirm={vi.fn()} onClose={vi.fn()} />)
    expect(
      screen.getByText('This file contains everything, including sections you marked sensitive. Treat it like the notebook it is.'),
    ).toBeInTheDocument()
    // N5: `EXPORT_TITLE` is a brand-new two-member keyed lookup with zero assertions —
    // `title={EXPORT_TITLE[kind]}` → `title={EXPORT_TITLE.md}` survived the whole suite.
    expect(screen.getByRole('heading', { name: 'Export everything' })).toBeInTheDocument()
  })

  it('the .ics modal carries its OWN, DIFFERENT sentence — one hard-coded string cannot satisfy both', () => {
    render(<ExportModal open kind="ics" pending={false} onConfirm={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByText("Every person's events — their titles and dates — go into this file.")).toBeInTheDocument()
    expect(
      screen.queryByText('This file contains everything, including sections you marked sensitive. Treat it like the notebook it is.'),
    ).not.toBeInTheDocument()
    // N5: the `.ics` modal's title must be its OWN, DIFFERENT title — not the `.md` one.
    expect(screen.getByRole('heading', { name: 'Export calendar' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Export everything' })).not.toBeInTheDocument()
  })

  // N8: `ExportModal`'s `pending` prop threads to both button `disabled=` attributes but had no
  // oracle — `pending={false}` in every test, FIXTURE RULE shape 3, in new code.
  it('disables both Export and Cancel while pending', () => {
    render(<ExportModal open kind="md" pending onConfirm={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Export' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
  })

  it('Confirm calls onConfirm; Cancel calls onClose WITHOUT calling onConfirm', async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    const onClose = vi.fn()
    render(<ExportModal open kind="md" pending={false} onConfirm={onConfirm} onClose={onClose} />)

    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onConfirm).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: 'Export' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })

  // C7 (closing review, D-M14-6 wave 48): `src/ui/Modal.tsx:7` wires the backdrop's `onClick` to
  // the `onClose` prop passed here — this prop is the affordance's ONLY consumer, so
  // `onClose={onClose}` -> `onClose={() => {}}` at this modal's own `<Modal>` call site survived
  // the whole suite. Clicking the backdrop must dismiss, exactly like Cancel.
  it('clicking the backdrop dismisses the modal (C7)', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<ExportModal open kind="md" pending={false} onConfirm={vi.fn()} onClose={onClose} />)

    await user.click(screen.getByTestId('modal-backdrop'))

    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
