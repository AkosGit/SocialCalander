import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FallingBehindCard } from './FallingBehindCard'
import { useRefreshStore } from '@/src/state/refreshStore'
import type { OverdueRow } from '@/src/domain/digest'
import type { InteractionDoc, PersonDoc } from '@/src/data/schema'

// M11 T6 (§12.2, D-M11-13, D-M11-5, D-M11-6, D-M11-12): the ⏳ Falling behind card — the digest's
// most behaviour-dense component. `src/digest/**` carries no coverage gate (systemic residual N9),
// so every oracle here is a real behavioural assertion, not coverage-chasing — see the brief's
// mutation-discipline section for the five hand-verified proofs these oracles are checked against.

function row(personId: string, name: string, detail: string): OverdueRow {
  return { personId, name, detail }
}

function person(overrides: Partial<PersonDoc>): PersonDoc {
  return {
    $id: 'p0', name: 'Person', circleId: 'family', city: '', country: '', hue: 0,
    cadence: { every: 2, unit: 'weeks' }, lastContactAt: '2026-07-20T00:00:00.000Z', addr: '',
    lat: null, lng: null, bday: '', tz: null, archived: false, snoozedUntil: '', updatedAt: '', ...overrides,
  }
}

const entry: InteractionDoc = {
  $id: 'i-1', personId: 'tomas', type: 'Message', note: 'Quick check-in — logged from the digest.',
  at: '2026-07-30T00:00:00.000Z', updatedAt: '',
}

describe('FallingBehindCard', () => {
  beforeEach(() => {
    useRefreshStore.setState({ logNonce: 0 })
  })

  it('renders the exact header text', () => {
    render(<FallingBehindCard rows={[]} onMarkContacted={vi.fn()} onSnooze={vi.fn()} />)
    // getByText's default normalizer collapses \s+ (which includes U+00A0) to one space, which
    // would hide a missing/wrong nbsp — read the heading's raw textContent instead, byte for
    // byte: '⏳' + a literal space + U+00A0 + 'Falling behind' (WeekCard.test.tsx's convention).
    expect(screen.getByRole('heading', { level: 3 }).textContent).toBe('⏳  Falling behind')
  })

  it('renders name and detail for each row, with both action buttons on an active row', () => {
    const rows = [row('tomas', 'Tomas', '35 days since contact · goal every 1 month')]
    render(<FallingBehindCard rows={rows} onMarkContacted={vi.fn()} onSnooze={vi.fn()} />)
    expect(screen.getByText('Tomas')).toBeInTheDocument()
    expect(screen.getByText('35 days since contact · goal every 1 month')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '✓ Mark contacted' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Snooze 1w' })).toBeInTheDocument()
  })

  it('Mark contacted: calls onMarkContacted(personId); on success the row stays in place, shows the confirmation with buttons gone, and bumps logNonce', async () => {
    const user = userEvent.setup()
    const onMarkContacted = vi.fn().mockResolvedValue({ entry })
    const rows = [row('tomas', 'Tomas', '35 days since contact')]
    render(<FallingBehindCard rows={rows} onMarkContacted={onMarkContacted} onSnooze={vi.fn()} />)

    await user.click(screen.getByRole('button', { name: '✓ Mark contacted' }))

    expect(onMarkContacted).toHaveBeenCalledWith('tomas')
    expect(await screen.findByText('✓ Logged just now — cadence reset')).toBeInTheDocument()
    // still present, same position — the row was never removed
    expect(screen.getByText('Tomas')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '✓ Mark contacted' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Snooze 1w' })).not.toBeInTheDocument()
    expect(useRefreshStore.getState().logNonce).toBe(1)
  })

  it('Snooze: calls onSnooze(personId); on success shows the label formatted from the RETURNED person, and does NOT bump logNonce', async () => {
    const user = userEvent.setup()
    const snoozedPerson = person({ $id: 'lena', snoozedUntil: '2026-08-07' })
    const onSnooze = vi.fn().mockResolvedValue({ person: snoozedPerson })
    const rows = [row('lena', 'Lena', '19 days since contact')]
    render(<FallingBehindCard rows={rows} onMarkContacted={vi.fn()} onSnooze={onSnooze} />)

    await user.click(screen.getByRole('button', { name: 'Snooze 1w' }))

    expect(onSnooze).toHaveBeenCalledWith('lena')
    // '2026-08-07' -> snoozeLabel produces 'Snoozed until Aug 7' (domain/digest.ts, MONTHS_SHORT)
    expect(await screen.findByText('Snoozed until Aug 7')).toBeInTheDocument()
    expect(useRefreshStore.getState().logNonce).toBe(0)
  })

  it('pinning: after acting on the first of two rows, both rows are still rendered, in the original order', async () => {
    const user = userEvent.setup()
    const onMarkContacted = vi.fn().mockResolvedValue({ entry })
    const rows = [row('tomas', 'Tomas', 'detail 1'), row('lena', 'Lena', 'detail 2')]
    render(<FallingBehindCard rows={rows} onMarkContacted={onMarkContacted} onSnooze={vi.fn()} />)

    await user.click(screen.getAllByRole('button', { name: '✓ Mark contacted' })[0])
    await screen.findByText('✓ Logged just now — cadence reset')

    const names = screen.getAllByText(/^(Tomas|Lena)$/).map((el) => el.textContent)
    expect(names).toEqual(['Tomas', 'Lena'])
    // Lena's row is untouched and still active
    expect(screen.getByRole('button', { name: 'Snooze 1w' })).toBeInTheDocument()
  })

  it('error: onMarkContacted resolving {error} shows the error and leaves the row active', async () => {
    const user = userEvent.setup()
    const onMarkContacted = vi.fn().mockResolvedValue({ error: 'Could not log this check-in. Please try again.' })
    const rows = [row('tomas', 'Tomas', 'detail')]
    render(<FallingBehindCard rows={rows} onMarkContacted={onMarkContacted} onSnooze={vi.fn()} />)

    await user.click(screen.getByRole('button', { name: '✓ Mark contacted' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not log this check-in. Please try again.')
    const markBtn = screen.getByRole('button', { name: '✓ Mark contacted' })
    expect(markBtn).toBeInTheDocument()
    expect(markBtn).not.toBeDisabled()
    expect(screen.getByRole('button', { name: 'Snooze 1w' })).toBeInTheDocument()
  })

  it('per-row guard (Mark contacted): both of the row\'s buttons are disabled while pending, and a second click on either yields no second call', async () => {
    const user = userEvent.setup()
    let resolvePromise: (v: { entry: InteractionDoc } | { error: string }) => void = () => {}
    const pendingPromise = new Promise<{ entry: InteractionDoc } | { error: string }>((res) => { resolvePromise = res })
    const onMarkContacted = vi.fn().mockReturnValue(pendingPromise)
    const onSnooze = vi.fn()
    const rows = [row('tomas', 'Tomas', 'detail')]
    render(<FallingBehindCard rows={rows} onMarkContacted={onMarkContacted} onSnooze={onSnooze} />)

    const markBtn = screen.getByRole('button', { name: '✓ Mark contacted' })
    const snoozeBtn = screen.getByRole('button', { name: 'Snooze 1w' })
    await user.click(markBtn)

    expect(markBtn).toBeDisabled()
    expect(snoozeBtn).toBeDisabled()

    fireEvent.click(markBtn)
    fireEvent.click(snoozeBtn)

    expect(onMarkContacted).toHaveBeenCalledTimes(1)
    expect(onSnooze).not.toHaveBeenCalled()

    resolvePromise({ entry })
    await screen.findByText('✓ Logged just now — cadence reset')
  })

  it('per-row guard (Snooze): both of the row\'s buttons are disabled while pending, and a second click on either yields no second call', async () => {
    const user = userEvent.setup()
    let resolvePromise: (v: { person: PersonDoc } | { error: string }) => void = () => {}
    const pendingPromise = new Promise<{ person: PersonDoc } | { error: string }>((res) => { resolvePromise = res })
    const onSnooze = vi.fn().mockReturnValue(pendingPromise)
    const onMarkContacted = vi.fn()
    const rows = [row('lena', 'Lena', 'detail')]
    render(<FallingBehindCard rows={rows} onMarkContacted={onMarkContacted} onSnooze={onSnooze} />)

    const markBtn = screen.getByRole('button', { name: '✓ Mark contacted' })
    const snoozeBtn = screen.getByRole('button', { name: 'Snooze 1w' })
    await user.click(snoozeBtn)

    expect(markBtn).toBeDisabled()
    expect(snoozeBtn).toBeDisabled()

    fireEvent.click(snoozeBtn)
    fireEvent.click(markBtn)

    expect(onSnooze).toHaveBeenCalledTimes(1)
    expect(onMarkContacted).not.toHaveBeenCalled()

    resolvePromise({ person: person({ $id: 'lena', snoozedUntil: '2026-08-07' }) })
    await screen.findByText('Snoozed until Aug 7')
  })

  it('All caught up: rows: [] shows the exact empty-state string', () => {
    render(<FallingBehindCard rows={[]} onMarkContacted={vi.fn()} onSnooze={vi.fn()} />)
    expect(screen.getByText('All caught up — nobody is drifting.')).toBeInTheDocument()
  })

  it('All caught up does NOT appear when non-empty rows have all been acted on (pinned rows never make the card look empty)', async () => {
    const user = userEvent.setup()
    const onMarkContacted = vi.fn().mockResolvedValue({ entry })
    const rows = [row('tomas', 'Tomas', 'detail')]
    render(<FallingBehindCard rows={rows} onMarkContacted={onMarkContacted} onSnooze={vi.fn()} />)

    await user.click(screen.getByRole('button', { name: '✓ Mark contacted' }))
    await screen.findByText('✓ Logged just now — cadence reset')

    expect(screen.queryByText('All caught up — nobody is drifting.')).not.toBeInTheDocument()
  })
})
