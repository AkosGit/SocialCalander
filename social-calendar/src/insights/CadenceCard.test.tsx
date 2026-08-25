import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CadenceCard } from './CadenceCard'
import { useRefreshStore } from '@/src/state/refreshStore'
import { tokens } from '@/src/design/tokens'
import type { CadenceRow } from '@/src/domain/insights'
import type { InteractionDoc, PersonDoc } from '@/src/data/schema'

// M12 T6 (D-M12-6/7/8): the Insights view's interactive cadence list — the digest's most
// behaviour-dense component pattern, adapted for a page that RE-DERIVES `rows` on every
// `logNonce` refetch (D-M12-8), the opposite of FallingBehindCard's seed-once (D-M11-13).
// `src/insights/**` carries no coverage gate (systemic residual N9), so every oracle here is a
// real behavioural assertion, hand-verified against a guard-breaking mutation, not
// coverage-chasing.

function row(overrides: Partial<CadenceRow>): CadenceRow {
  return {
    personId: 'p1',
    name: 'Tomas Novak',
    hue: 200,
    status: 'On track',
    barPct: 100,
    detail: 'Actual 10 days · goal every 1 month',
    needsAttention: false,
    ...overrides,
  }
}

function person(overrides: Partial<PersonDoc>): PersonDoc {
  return {
    $id: 'p1', name: 'Tomas Novak', circleId: 'family', city: '', country: '', hue: 200,
    cadence: { every: 2, unit: 'weeks' }, lastContactAt: '2026-07-20T00:00:00.000Z', addr: '',
    lat: null, lng: null, bday: '', tz: null, archived: false, snoozedUntil: '', updatedAt: '', ...overrides,
  }
}

const entry: InteractionDoc = {
  $id: 'i-1', personId: 'p1', type: 'Message', note: 'Quick check-in — logged from the digest.',
  at: '2026-07-30T00:00:00.000Z', updatedAt: '',
}

function findRow(name: string): HTMLElement {
  const rows = screen.getAllByTestId('cadence-row')
  const match = rows.find((r) => r.textContent?.includes(name))
  if (!match) throw new Error(`row for "${name}" not found among ${rows.length} rows`)
  return match
}

describe('CadenceCard', () => {
  beforeEach(() => {
    useRefreshStore.setState({ logNonce: 0 })
  })

  it('renders the header text', () => {
    render(<CadenceCard rows={[]} onMarkContacted={vi.fn()} onSnooze={vi.fn()} />)
    expect(screen.getByRole('heading', { level: 3 }).textContent).toBe('Cadence — actual vs goal')
  })

  it("shows the firstName label and the avatar's initials from the FULL name (not the firstName)", () => {
    render(<CadenceCard rows={[row({})]} onMarkContacted={vi.fn()} onSnooze={vi.fn()} />)
    expect(screen.getByText('Tomas')).toBeInTheDocument()
    expect(screen.queryByText('Tomas Novak')).not.toBeInTheDocument()
    // 'TN' from 'Tomas Novak' — a firstName-fed Avatar would render a single letter ('T') instead.
    expect(screen.getByText('TN')).toBeInTheDocument()
  })

  it('On track row: teal status word, the exact barPct width, no buttons', () => {
    render(
      <CadenceCard
        rows={[row({ status: 'On track', barPct: 100, needsAttention: false })]}
        onMarkContacted={vi.fn()}
        onSnooze={vi.fn()}
      />,
    )
    const r = findRow('Tomas')
    expect(within(r).getByText('On track')).toHaveStyle({ color: tokens.accent.teal })
    const track = within(r).getByTestId('cadence-bar-track')
    const fill = track.firstElementChild as HTMLElement
    expect(fill.style.width).toBe('100%')
    expect(within(r).queryByRole('button')).not.toBeInTheDocument()
  })

  it('Slipping row: amber status word, buttons show because needsAttention is true', () => {
    render(
      <CadenceCard
        rows={[row({ status: 'Slipping', barPct: 65, needsAttention: true })]}
        onMarkContacted={vi.fn()}
        onSnooze={vi.fn()}
      />,
    )
    const r = findRow('Tomas')
    expect(within(r).getByText('Slipping')).toHaveStyle({ color: tokens.accent.amber })
    expect(within(r).getByRole('button', { name: '✓ Contacted' })).toBeInTheDocument()
    expect(within(r).getByRole('button', { name: 'Snooze 1w' })).toBeInTheDocument()
  })

  it('Drifting row: coral status word, its own low barPct width, buttons show', () => {
    render(
      <CadenceCard
        rows={[row({ status: 'Drifting', barPct: 22, needsAttention: true })]}
        onMarkContacted={vi.fn()}
        onSnooze={vi.fn()}
      />,
    )
    const r = findRow('Tomas')
    expect(within(r).getByText('Drifting')).toHaveStyle({ color: tokens.accent.coral })
    const track = within(r).getByTestId('cadence-bar-track')
    const fill = track.firstElementChild as HTMLElement
    expect(fill.style.width).toBe('22%')
  })

  it('durably-Snoozed row (base status from the domain, no session pin yet): grey status word, no buttons', () => {
    render(
      <CadenceCard
        rows={[row({ status: 'Snoozed 1w', barPct: 40, needsAttention: false })]}
        onMarkContacted={vi.fn()}
        onSnooze={vi.fn()}
      />,
    )
    const r = findRow('Tomas')
    expect(within(r).getByText('Snoozed 1w')).toHaveStyle({ color: tokens.text.label })
    expect(within(r).queryByRole('button')).not.toBeInTheDocument()
  })

  it('needsAttention: false hides both buttons even on an otherwise-attention-worthy status (an On-track row has none)', () => {
    render(
      <CadenceCard
        rows={[row({ status: 'Slipping', needsAttention: false })]}
        onMarkContacted={vi.fn()}
        onSnooze={vi.fn()}
      />,
    )
    expect(within(findRow('Tomas')).queryByRole('button')).not.toBeInTheDocument()
  })

  it('empty rows renders an EmptyState, not a crash', () => {
    render(<CadenceCard rows={[]} onMarkContacted={vi.fn()} onSnooze={vi.fn()} />)
    expect(screen.getByText('No people to track yet.')).toBeInTheDocument()
  })

  it('THE D-M12-8 crux: re-rendering with a CHANGED `rows` prop reflects the NEW prop, not the original — a seed-once implementation would fail this', () => {
    const { rerender } = render(
      <CadenceCard
        rows={[row({ status: 'On track', needsAttention: false })]}
        onMarkContacted={vi.fn()}
        onSnooze={vi.fn()}
      />,
    )
    expect(findRow('Tomas').textContent).toContain('On track')

    rerender(
      <CadenceCard
        rows={[row({ status: 'Drifting', needsAttention: true, barPct: 15 })]}
        onMarkContacted={vi.fn()}
        onSnooze={vi.fn()}
      />,
    )
    expect(findRow('Tomas').textContent).toContain('Drifting')
    expect(screen.queryByText('On track')).not.toBeInTheDocument()
  })

  it('✓ Contacted: click calls onMarkContacted(personId); on success the row pins to ✓ Contacted / Logged today — cadence reset, teal, 100% bar, buttons gone, and bumpLog fires', async () => {
    const user = userEvent.setup()
    const onMarkContacted = vi.fn().mockResolvedValue({ entry })
    render(
      <CadenceCard
        rows={[row({ status: 'Slipping', needsAttention: true, barPct: 60 })]}
        onMarkContacted={onMarkContacted}
        onSnooze={vi.fn()}
      />,
    )

    await user.click(screen.getByRole('button', { name: '✓ Contacted' }))

    expect(onMarkContacted).toHaveBeenCalledWith('p1')
    const r = await screen.findByTestId('cadence-row')
    expect(within(r).getByText('✓ Contacted')).toHaveStyle({ color: tokens.accent.teal })
    expect(within(r).getByText('Logged today — cadence reset')).toBeInTheDocument()
    const track = within(r).getByTestId('cadence-bar-track')
    expect((track.firstElementChild as HTMLElement).style.width).toBe('100%')
    expect(within(r).queryByRole('button')).not.toBeInTheDocument()
    expect(useRefreshStore.getState().logNonce).toBe(1)
  })

  it('the ✓ Contacted pin SURVIVES a subsequent rows-prop re-render (the refetch its own bumpLog triggers), even though the fresh prop says On track', async () => {
    const user = userEvent.setup()
    const onMarkContacted = vi.fn().mockResolvedValue({ entry })
    const { rerender } = render(
      <CadenceCard
        rows={[row({ status: 'Slipping', needsAttention: true })]}
        onMarkContacted={onMarkContacted}
        onSnooze={vi.fn()}
      />,
    )
    await user.click(screen.getByRole('button', { name: '✓ Contacted' }))
    await screen.findByText('✓ Contacted')

    // Simulate the page's logNonce-triggered refetch: fresh rows now say On track for this person.
    rerender(
      <CadenceCard
        rows={[row({ status: 'On track', needsAttention: false, barPct: 100 })]}
        onMarkContacted={onMarkContacted}
        onSnooze={vi.fn()}
      />,
    )

    expect(screen.getByText('✓ Contacted')).toBeInTheDocument()
    expect(screen.queryByText('On track')).not.toBeInTheDocument()
  })

  it('Snooze 1w: click calls onSnooze(personId); on success the row pins to Snoozed 1w (grey), buttons gone, and bumpLog is NOT called', async () => {
    const user = userEvent.setup()
    const onSnooze = vi.fn().mockResolvedValue({ person: person({ snoozedUntil: '2026-08-07' }) })
    render(
      <CadenceCard
        rows={[row({ status: 'Slipping', needsAttention: true })]}
        onMarkContacted={vi.fn()}
        onSnooze={onSnooze}
      />,
    )

    await user.click(screen.getByRole('button', { name: 'Snooze 1w' }))

    expect(onSnooze).toHaveBeenCalledWith('p1')
    const status = await screen.findByText('Snoozed 1w')
    expect(status).toHaveStyle({ color: tokens.text.label })
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(useRefreshStore.getState().logNonce).toBe(0)
  })

  it("per-row guard (Contacted pending): BOTH of the row's buttons are disabled while pending, and extra clicks yield no extra calls", async () => {
    const user = userEvent.setup()
    let resolvePromise: (v: { entry: InteractionDoc } | { error: string }) => void = () => {}
    const pendingPromise = new Promise<{ entry: InteractionDoc } | { error: string }>((res) => { resolvePromise = res })
    const onMarkContacted = vi.fn().mockReturnValue(pendingPromise)
    const onSnooze = vi.fn()
    render(
      <CadenceCard
        rows={[row({ status: 'Slipping', needsAttention: true })]}
        onMarkContacted={onMarkContacted}
        onSnooze={onSnooze}
      />,
    )

    const markBtn = screen.getByRole('button', { name: '✓ Contacted' })
    const snoozeBtn = screen.getByRole('button', { name: 'Snooze 1w' })
    await user.click(markBtn)

    expect(markBtn).toBeDisabled()
    expect(snoozeBtn).toBeDisabled()

    fireEvent.click(markBtn)
    fireEvent.click(snoozeBtn)
    expect(onMarkContacted).toHaveBeenCalledTimes(1)
    expect(onSnooze).not.toHaveBeenCalled()

    resolvePromise({ entry })
    await screen.findByText('✓ Contacted')
  })

  it("per-row guard (Snooze pending): BOTH of the row's buttons are disabled while pending, and extra clicks yield no extra calls", async () => {
    const user = userEvent.setup()
    let resolvePromise: (v: { person: PersonDoc } | { error: string }) => void = () => {}
    const pendingPromise = new Promise<{ person: PersonDoc } | { error: string }>((res) => { resolvePromise = res })
    const onSnooze = vi.fn().mockReturnValue(pendingPromise)
    const onMarkContacted = vi.fn()
    render(
      <CadenceCard
        rows={[row({ status: 'Slipping', needsAttention: true })]}
        onMarkContacted={onMarkContacted}
        onSnooze={onSnooze}
      />,
    )

    const markBtn = screen.getByRole('button', { name: '✓ Contacted' })
    const snoozeBtn = screen.getByRole('button', { name: 'Snooze 1w' })
    await user.click(snoozeBtn)

    expect(markBtn).toBeDisabled()
    expect(snoozeBtn).toBeDisabled()

    fireEvent.click(snoozeBtn)
    fireEvent.click(markBtn)
    expect(onSnooze).toHaveBeenCalledTimes(1)
    expect(onMarkContacted).not.toHaveBeenCalled()

    resolvePromise({ person: person({ snoozedUntil: '2026-08-07' }) })
    await screen.findByText('Snoozed 1w')
  })

  it('error: onMarkContacted resolving {error} renders it in role=alert and leaves the row active (no pin, not disabled)', async () => {
    const user = userEvent.setup()
    const onMarkContacted = vi.fn().mockResolvedValue({ error: 'Could not log this check-in. Please try again.' })
    render(
      <CadenceCard
        rows={[row({ status: 'Slipping', needsAttention: true })]}
        onMarkContacted={onMarkContacted}
        onSnooze={vi.fn()}
      />,
    )

    await user.click(screen.getByRole('button', { name: '✓ Contacted' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not log this check-in. Please try again.')
    expect(screen.getByRole('button', { name: '✓ Contacted' })).not.toBeDisabled()
  })

  it('error: onMarkContacted throwing renders the catch-branch copy', async () => {
    const user = userEvent.setup()
    const onMarkContacted = vi.fn().mockRejectedValue(new Error('boom'))
    render(
      <CadenceCard
        rows={[row({ status: 'Slipping', needsAttention: true })]}
        onMarkContacted={onMarkContacted}
        onSnooze={vi.fn()}
      />,
    )

    await user.click(screen.getByRole('button', { name: '✓ Contacted' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not log this check-in. Please try again.')
  })

  it('error: onSnooze resolving {error} renders it in role=alert and leaves the row active (no pin, not disabled)', async () => {
    const user = userEvent.setup()
    const onSnooze = vi.fn().mockResolvedValue({ error: 'Could not snooze this reminder. Please try again.' })
    render(
      <CadenceCard
        rows={[row({ status: 'Slipping', needsAttention: true })]}
        onMarkContacted={vi.fn()}
        onSnooze={onSnooze}
      />,
    )

    await user.click(screen.getByRole('button', { name: 'Snooze 1w' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not snooze this reminder. Please try again.')
    expect(screen.getByRole('button', { name: 'Snooze 1w' })).not.toBeDisabled()
  })

  it('error: onSnooze throwing renders the catch-branch copy', async () => {
    const user = userEvent.setup()
    const onSnooze = vi.fn().mockRejectedValue(new Error('boom'))
    render(
      <CadenceCard
        rows={[row({ status: 'Slipping', needsAttention: true })]}
        onMarkContacted={vi.fn()}
        onSnooze={onSnooze}
      />,
    )

    await user.click(screen.getByRole('button', { name: 'Snooze 1w' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not snooze this reminder. Please try again.')
  })
})
