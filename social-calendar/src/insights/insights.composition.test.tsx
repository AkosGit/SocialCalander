import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { InsightsView, type InsightsViewProps } from './InsightsView'
import { monthlyInteractions, loggingStreak, overdueCount, newThisYear, balance } from '@/src/domain/insights'
import { useRefreshStore } from '@/src/state/refreshStore'
import type { PersonDoc, InteractionDoc, CircleDoc } from '@/src/data/schema'

// M12 T7 (the milestone's one required cross-task-boundary composition test, Rule #7) — mirrors
// src/digest/digest.composition.test.tsx's house pattern. Every PIECE of Insights is already
// proven in isolation (T2's domain, T4-T6's cards). What none of those isolation suites can prove
// is the WIRE across all of them AT ONCE: real people/interactions/circles flowing through the
// real `src/domain/insights.ts`, the real StatRow/CadenceCard/BalanceCard/IntroCard, with only the
// three injected action props (onMarkContacted/onSnooze/onOpenPerson) stubbed — no mock standing
// in for anything T2-T6 built.
//
// `src/insights/**` carries no coverage gate (systemic residual N9), so every oracle here is a
// real behavioural assertion, hand-verified against a guard-breaking mutation, not
// coverage-chasing.

function person(overrides: Partial<PersonDoc> & { $id: string }): PersonDoc {
  return {
    name: 'Person', circleId: 'c-work', city: '', country: '', hue: 0,
    cadence: { every: 2, unit: 'weeks' }, lastContactAt: '2026-07-01T00:00:00.000Z',
    addr: '', lat: null, lng: null, bday: '', tz: null, archived: false,
    snoozedUntil: '', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '', ...overrides,
  }
}

function interaction(overrides: Partial<InteractionDoc> & { $id: string; personId: string }): InteractionDoc {
  return { type: 'Message', note: '', at: '2026-07-15T00:00:00.000Z', updatedAt: '', ...overrides }
}

// Fixed local "now": Thu 30 Jul 2026, matching the app's real calendar date at build time.
const NOW = new Date(2026, 6, 30, 12, 0, 0)

// Tomas: cadence every 2 weeks (14 days); lastContactAt 20 days before NOW -> overdue (20 > 14)
// and 20 <= 2*14=28 -> 'Slipping', needsAttention true. This is the row the ✓ Contacted flow
// exercises.
const tomas = person({
  $id: 'tomas', name: 'Tomas Novak', hue: 200, circleId: 'c-work',
  cadence: { every: 2, unit: 'weeks' }, lastContactAt: '2026-07-10T00:00:00.000Z',
})
// Lena: on track, and the INTRODUCER of Priya (D-M12-13).
const lena = person({
  $id: 'lena', name: 'Lena Marchetti', hue: 210, circleId: 'c-family',
  cadence: { every: 1, unit: 'months' }, lastContactAt: '2026-07-25T00:00:00.000Z',
})
// Priya: on track, introduced BY Lena — clicking this pair must open Priya, not Lena.
const priya = person({
  $id: 'priya', name: 'Priya Nair', hue: 40, circleId: 'c-family',
  cadence: { every: 1, unit: 'months' }, lastContactAt: '2026-07-20T00:00:00.000Z',
  viaId: 'lena', met: 'Met at a wedding',
})

const people: PersonDoc[] = [tomas, lena, priya]

const circles: CircleDoc[] = [
  { $id: 'c-work', name: 'Work', order: 0 },
  { $id: 'c-family', name: 'Family', order: 1 },
]

// Interactions: several logs this month (feeds monthlyInteractions/loggingStreak/balance), all
// within the last 90 days and attributable to a non-archived person's circle.
const interactions: InteractionDoc[] = [
  interaction({ $id: 'i-1', personId: 'tomas', at: '2026-07-05T00:00:00.000Z' }),
  interaction({ $id: 'i-2', personId: 'tomas', at: '2026-07-12T00:00:00.000Z' }),
  interaction({ $id: 'i-3', personId: 'lena', at: '2026-07-20T00:00:00.000Z' }),
  interaction({ $id: 'i-4', personId: 'priya', at: '2026-06-25T00:00:00.000Z' }),
]

function renderView(overrides: Partial<InsightsViewProps> = {}) {
  const props: InsightsViewProps = {
    people, interactions, circles, now: NOW,
    onMarkContacted: vi.fn(),
    onSnooze: vi.fn(),
    onOpenPerson: vi.fn(),
    ...overrides,
  }
  return render(<InsightsView {...props} />)
}

function findCadenceRow(name: string): HTMLElement {
  const rows = screen.getAllByTestId('cadence-row')
  const match = rows.find((r) => r.textContent?.includes(name))
  if (!match) throw new Error(`row for "${name}" not found among ${rows.length} rows`)
  return match
}

describe('InsightsView — end-to-end wire (Rule #7 composition)', () => {
  beforeEach(() => {
    useRefreshStore.setState({ logNonce: 0 })
  })

  it('renders the real derived stat tiles and the real balance takeaway for the fixture (props -> domain -> tiles wire)', () => {
    renderView()

    // Computed from the SAME real domain functions InsightsView must call, over the SAME
    // fixture — this proves the wire (right args, right order), not just that some number
    // renders.
    const expectedMonthly = monthlyInteractions(interactions, NOW)
    const expectedStreak = loggingStreak(interactions, NOW)
    const expectedOverdue = overdueCount(people, NOW)
    const expectedNew = newThisYear(people, NOW)
    const expectedBalance = balance(interactions, people, circles, NOW)

    expect(screen.getByText('Interactions · July')).toBeInTheDocument()
    expect(screen.getByText('Interactions · July').nextElementSibling?.textContent).toBe(String(expectedMonthly))
    expect(screen.getByText('Overdue now').nextElementSibling?.textContent).toBe(String(expectedOverdue))
    expect(screen.getByText('New people · 2026').nextElementSibling?.textContent).toBe(String(expectedNew))
    expect(screen.getByText('Logging streak').nextElementSibling?.textContent).toBe(
      expectedStreak === 1 ? '1 week' : `${expectedStreak} weeks`,
    )
    expect(screen.getByText(expectedBalance.takeaway)).toBeInTheDocument()
  })

  it('✓ Contacted on the Slipping row (Tomas): onMarkContacted(personId) fires, the row pins to ✓ Contacted, and the pin SURVIVES a refetch re-render where Tomas is now On track (D-M12-8, through the real cadenceRows derivation)', async () => {
    const user = userEvent.setup()
    const entry: InteractionDoc = {
      $id: 'i-new', personId: 'tomas', type: 'Message',
      note: 'Quick check-in — logged from the digest.', at: '2026-07-30T12:00:00.000Z', updatedAt: '',
    }
    const onMarkContacted = vi.fn().mockResolvedValue({ entry })
    const { rerender } = renderView({ onMarkContacted })

    const tomasRow = findCadenceRow('Tomas')
    expect(within(tomasRow).getByText('Slipping')).toBeInTheDocument()
    await user.click(within(tomasRow).getByRole('button', { name: '✓ Contacted' }))

    expect(onMarkContacted).toHaveBeenCalledWith('tomas')
    expect(await screen.findByText('✓ Contacted')).toBeInTheDocument()

    // Simulate the page's logNonce-triggered refetch: fresh props say Tomas was just contacted
    // (lastContactAt bumped to today) -> the real cadenceRows now derives him as 'On track'. A
    // seed-once InsightsView or a CadenceCard remounted via a churning key would lose the pin
    // here and show 'On track' instead.
    const refreshedTomas = { ...tomas, lastContactAt: '2026-07-30T00:00:00.000Z' }
    rerender(
      <InsightsView
        people={[refreshedTomas, lena, priya]}
        interactions={[...interactions, entry]}
        circles={circles}
        now={NOW}
        onMarkContacted={onMarkContacted}
        onSnooze={vi.fn()}
        onOpenPerson={vi.fn()}
      />,
    )

    expect(screen.getByText('✓ Contacted')).toBeInTheDocument()
    expect(screen.queryByText('Slipping')).not.toBeInTheDocument()
    // findCadenceRow('On track') for Tomas specifically should not exist — his row is pinned.
    expect(within(findCadenceRow('Tomas')).queryByText('On track')).not.toBeInTheDocument()
  })

  it("clicking the Lena→Priya introduction pair calls onOpenPerson with Priya's id (the INTRODUCED person, D-M12-13), never Lena's", async () => {
    const user = userEvent.setup()
    const onOpenPerson = vi.fn()
    renderView({ onOpenPerson })

    await user.click(screen.getByText('Met at a wedding'))

    expect(onOpenPerson).toHaveBeenCalledTimes(1)
    expect(onOpenPerson).toHaveBeenCalledWith('priya')
    expect(onOpenPerson).not.toHaveBeenCalledWith('lena')
  })
})
