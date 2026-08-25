import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ProfileView } from './ProfileView'
import { installWorkingLocalStorageIfBroken } from '@/src/test/localStorage'
import type { PersonDoc, SectionDoc, InteractionDoc, TaskDoc, GiftDoc, GiftHistoryDoc } from '@/src/data/schema'

// D10: this file renders SectionCards, which persist open/closed to localStorage.
installWorkingLocalStorageIfBroken()
beforeEach(() => {
  localStorage.clear()
})

const NOW = new Date(2026, 6, 24, 10, 0, 0) // 24 Jul 2026 10:00 local
function localMidnightDaysAgo(n: number): string {
  return new Date(2026, 6, 24 - n).toISOString()
}

function person(overrides: Partial<PersonDoc> = {}): PersonDoc {
  return {
    $id: 'p-lena',
    name: 'Lena Marchetti',
    circleId: 'family',
    city: 'Berlin',
    country: 'Germany',
    hue: 210,
    cadence: { every: 2, unit: 'weeks' },
    lastContactAt: localMidnightDaysAgo(5),
    addr: '',
    lat: null,
    lng: null,
    bday: '1990-04-02',
    tz: 'UTC',
    archived: false,
    snoozedUntil: '',
    updatedAt: '',
    ...overrides,
  }
}

// A composite (open-by-default) section and a sensitive collapsible one.
const detailsSection: SectionDoc = {
  $id: 'sec-details',
  personId: 'p-lena',
  title: 'Details',
  description: '',
  sensitive: false,
  order: 1,
  inputs: [
    { type: 'text', label: 'Coffee order', value: 'Flat white' },
    { type: 'rating', label: 'Closeness', value: 4, max: 5 },
  ],
  updatedAt: '',
}
const triggersSection: SectionDoc = {
  $id: 'sec-triggers',
  personId: 'p-lena',
  title: 'Triggers',
  description: '',
  sensitive: true,
  order: 2,
  inputs: [{ type: 'text', label: 'Triggers', value: 'Loud parties' }],
  updatedAt: '',
}

const SETTINGS = { hideSensitive: true }

function interaction(overrides: Partial<InteractionDoc> = {}): InteractionDoc {
  return {
    $id: 'i-1',
    personId: 'p-lena',
    type: 'Call',
    note: 'Talked about her trip',
    at: '2026-07-08T12:00:00.000Z',
    updatedAt: '',
    ...overrides,
  }
}

function renderView(interactions: InteractionDoc[] = []) {
  return render(
    <ProfileView
      person={person()}
      sections={[detailsSection, triggersSection]}
      circleName="Family"
      settings={SETTINGS}
      now={NOW}
      interactions={interactions}
      tasks={[]}
      gifts={[]}
      giftHistory={[]}
    />,
  )
}

describe('ProfileView — composition (Rule #7)', () => {
  it('a) renders the header chips wired to the domain formatters', () => {
    renderView()
    // Name appears twice (header h2 + Basic Info's Name field) — target the header heading.
    expect(screen.getByRole('heading', { level: 2, name: 'Lena Marchetti' })).toBeInTheDocument()
    expect(screen.getByText('Family')).toBeInTheDocument() // circle chip
    expect(screen.getByText('Follow up in 2 weeks')).toBeInTheDocument() // cadence chip
    expect(screen.getByText('Last contact 5 days ago')).toBeInTheDocument() // last-contact chip
    expect(screen.getByText(/there —/)).toBeInTheDocument() // local-time chip (tz set)
  })

  it('a2) prepends the derived Basic Info section and renders stored sections', () => {
    renderView()
    expect(screen.getByText('Basic Info')).toBeInTheDocument()
    expect(screen.getByText('Details')).toBeInTheDocument()
    expect(screen.getByText('Flat white')).toBeInTheDocument() // composite is open by default
  })

  it('b) switching to Tabbed shows all three tab buttons and their content', async () => {
    const user = userEvent.setup()
    renderView()
    await user.click(screen.getByRole('button', { name: 'Tabbed' }))

    expect(screen.getByRole('button', { name: 'About' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Timeline' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Threads & gifts' })).toBeInTheDocument()

    // About (default tab) shows the section list.
    expect(screen.getByText('Basic Info')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Timeline' }))
    // T5: the Timeline tab now renders TimelineTab — 3 stat cards + the (with interactions={[]})
    // empty-history copy, continuous with what shipped pre-T5.
    expect(screen.getByText('Actual cadence')).toBeInTheDocument()
    expect(screen.getByText('Goal')).toBeInTheDocument()
    expect(screen.getByText('Status')).toBeInTheDocument()
    expect(screen.getByText('Interactions you log will show up here.')).toBeInTheDocument()
    expect(screen.queryByText('Basic Info')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Threads & gifts' }))
    expect(screen.getByRole('heading', { name: 'Open threads' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Gift ideas' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'About' }))
    expect(screen.getByText('Details')).toBeInTheDocument()
  })

  it('b3) the Timeline tab renders a history row (type + note) when interactions are supplied', async () => {
    const user = userEvent.setup()
    render(
      <ProfileView
        person={person()}
        sections={[detailsSection, triggersSection]}
        circleName="Family"
        settings={SETTINGS}
        now={NOW}
        interactions={[interaction()]}
        tasks={[]}
        gifts={[]}
        giftHistory={[]}
      />,
    )
    await user.click(screen.getByRole('button', { name: 'Tabbed' }))
    await user.click(screen.getByRole('button', { name: 'Timeline' }))

    expect(screen.getByText('Call')).toBeInTheDocument()
    expect(screen.getByText('Talked about her trip')).toBeInTheDocument()
    expect(screen.queryByText('Interactions you log will show up here.')).not.toBeInTheDocument()
  })

  it('b2) Card grid and Stacked layouts both render the sections', async () => {
    const user = userEvent.setup()
    renderView()
    await user.click(screen.getByRole('button', { name: 'Card grid' }))
    expect(screen.getByText('Basic Info')).toBeInTheDocument()
    expect(screen.getByText('Flat white')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Stacked' }))
    expect(screen.getByText('Basic Info')).toBeInTheDocument()
    expect(screen.getByText('Flat white')).toBeInTheDocument()
  })

  it('c) tap-to-reveal crosses ProfileView → SectionCard → gateway → InputRenderer', async () => {
    const user = userEvent.setup()
    renderView()
    // Triggers is collapsed by default (non-composite, non-zero index) — open it first.
    await user.click(screen.getByRole('button', { name: /Triggers/ }))
    expect(screen.getByRole('button', { name: '🔒 Hidden — tap to reveal' })).toBeInTheDocument()
    expect(screen.queryByText('Loud parties')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '🔒 Hidden — tap to reveal' }))
    expect(screen.getByText('Loud parties')).toBeInTheDocument()
  })

  it('d) a revealed sensitive section stays revealed across a genuine SectionCard remount (D11)', async () => {
    const user = userEvent.setup()
    renderView()
    await user.click(screen.getByRole('button', { name: /Triggers/ })) // open
    await user.click(screen.getByRole('button', { name: '🔒 Hidden — tap to reveal' })) // reveal
    expect(screen.getByText('Loud parties')).toBeInTheDocument()

    // Switch Stacked → Tabbed: the section list moves from being the direct child of the body
    // div to a conditionally-rendered branch nested one level deeper inside the tab panel
    // ({tab === 'About' && stackedList}). That is a structurally different children array at
    // that tree position, so React discards the previous SectionCard instances and mounts fresh
    // ones. (Stacked → Card grid, by contrast, keeps the same wrapping <div> and the same keyed
    // SectionCard children, so React reuses those instances no matter how reveal state is
    // wired — that transition can't tell D11 apart from no D11 at all.) Open state still
    // survives via localStorage; reveal must survive via ProfileView's lifted Set (D11).
    await user.click(screen.getByRole('button', { name: 'Tabbed' }))
    expect(screen.getByText('Loud parties')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '🔒 Hidden — tap to reveal' })).not.toBeInTheDocument()

    // Toggle the About tab away and back: {tab === 'About' && stackedList} unmounts the whole
    // subtree on Timeline and mounts a fresh one on returning to About — an unambiguous
    // mount/unmount, for maximal certainty this is exercising a real remount.
    await user.click(screen.getByRole('button', { name: 'Timeline' }))
    await user.click(screen.getByRole('button', { name: 'About' }))
    expect(screen.getByText('Loud parties')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '🔒 Hidden — tap to reveal' })).not.toBeInTheDocument()
  })
})

// M5 T7: `focusSectionId` (from a calendar pink-pill click's `?section=<id>`) — additive optional
// prop. Reveals + force-opens the owning section and scrolls it into view. Absent, no behaviour
// change (every test above proves that path is untouched).
describe('ProfileView — focusSectionId (T7 deep-link)', () => {
  it('reveals a sensitive section without a click and force-opens it', () => {
    render(
      <ProfileView
        person={person()}
        sections={[detailsSection, triggersSection]}
        circleName="Family"
        settings={SETTINGS}
        now={NOW}
        interactions={[]}
        tasks={[]}
        gifts={[]}
        giftHistory={[]}
        focusSectionId="sec-triggers"
      />,
    )
    // Triggers is sensitive + hideSensitive true — normally hidden behind the lock button, and
    // (non-composite, non-zero index) collapsed by default. focusSectionId reveals AND opens it.
    expect(screen.getByText('Loud parties')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '🔒 Hidden — tap to reveal' })).not.toBeInTheDocument()
  })

  it('calls scrollIntoView on the matching [data-section-id] element', () => {
    const scrollIntoView = vi.fn()
    const original = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = scrollIntoView
    try {
      render(
        <ProfileView
          person={person()}
          sections={[detailsSection, triggersSection]}
          circleName="Family"
          settings={SETTINGS}
          now={NOW}
          interactions={[]}
          tasks={[]}
          gifts={[]}
          giftHistory={[]}
          focusSectionId="sec-triggers"
        />,
      )
      expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center' })
    } finally {
      Element.prototype.scrollIntoView = original
    }
  })

  it('does not throw when scrollIntoView is unimplemented (jsdom default)', () => {
    expect(
      () =>
        void render(
          <ProfileView
            person={person()}
            sections={[detailsSection, triggersSection]}
            circleName="Family"
            settings={SETTINGS}
            now={NOW}
            interactions={[]}
            tasks={[]}
            gifts={[]}
            giftHistory={[]}
            focusSectionId="sec-triggers"
          />,
        ),
    ).not.toThrow()
  })

  it('omitting focusSectionId changes nothing (Triggers stays collapsed + hidden as before)', () => {
    renderView()
    expect(screen.queryByText('Loud parties')).not.toBeInTheDocument()
  })
})

// T8 Rule #7: proves ProfileView really wires tasks → ThreadsCard → openThreads(tasks, person.$id),
// not just that ThreadsCard filters correctly in isolation (that's ThreadsCard.test.tsx's job).
describe('ProfileView — Threads & gifts composition (T8, Rule #7)', () => {
  it('wires tasks through to ThreadsCard, which shows only this person\'s thread', async () => {
    const user = userEvent.setup()
    const tasks: TaskDoc[] = [
      {
        $id: 't-mine', personId: 'p-lena', listId: '', title: 'Send Lena the book link',
        desc: '', date: '', looseEnd: true, done: false, order: 0, updatedAt: '',
      },
      {
        $id: 't-other', personId: 'p-someone-else', listId: '', title: 'Text someone else back',
        desc: '', date: '', looseEnd: true, done: false, order: 0, updatedAt: '',
      },
    ]
    render(
      <ProfileView
        person={person()}
        sections={[detailsSection, triggersSection]}
        circleName="Family"
        settings={SETTINGS}
        now={NOW}
        interactions={[]}
        tasks={tasks}
        gifts={[]}
        giftHistory={[]}
      />,
    )
    await user.click(screen.getByRole('button', { name: 'Tabbed' }))
    await user.click(screen.getByRole('button', { name: 'Threads & gifts' }))

    expect(screen.getByText('Send Lena the book link')).toBeInTheDocument()
    expect(screen.queryByText('Text someone else back')).not.toBeInTheDocument()
  })

  // T6 Rule #7: the tab must mount BOTH cards side by side — if the wiring only ever produced
  // ThreadsCard (e.g. GiftsCard's cell were left as the EmptyState placeholder), this fails.
  it('T6: the Threads & gifts tab renders both ThreadsCard and GiftsCard', async () => {
    const user = userEvent.setup()
    render(
      <ProfileView
        person={person()}
        sections={[detailsSection, triggersSection]}
        circleName="Family"
        settings={SETTINGS}
        now={NOW}
        interactions={[]}
        tasks={[]}
        gifts={[]}
        giftHistory={[]}
      />,
    )
    await user.click(screen.getByRole('button', { name: 'Tabbed' }))
    await user.click(screen.getByRole('button', { name: 'Threads & gifts' }))

    expect(screen.getByRole('heading', { name: 'Open threads' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Gift ideas' })).toBeInTheDocument()
  })

  // T6 Rule #7: proves ProfileView really wires `gifts` → GiftsCard, and that GiftsCard's own
  // personId self-filter (D-M7-6) is actually reachable through this wire — not just correct in
  // GiftsCard.test.tsx's isolation. Fails if `gifts` were dropped, swapped, or passed unfiltered
  // without GiftsCard's self-filter doing its job.
  it('T6: wires gifts through to GiftsCard, which shows only this person\'s idea', async () => {
    const user = userEvent.setup()
    const gifts: GiftDoc[] = [
      { $id: 'g-mine', personId: 'p-lena', title: 'That ceramics book', occasion: '', sorted: false, order: 0, updatedAt: '' },
      { $id: 'g-other', personId: 'p-someone-else', title: 'A scarf for someone else', occasion: '', sorted: false, order: 0, updatedAt: '' },
    ]
    render(
      <ProfileView
        person={person()}
        sections={[detailsSection, triggersSection]}
        circleName="Family"
        settings={SETTINGS}
        now={NOW}
        interactions={[]}
        tasks={[]}
        gifts={gifts}
        giftHistory={[]}
      />,
    )
    await user.click(screen.getByRole('button', { name: 'Tabbed' }))
    await user.click(screen.getByRole('button', { name: 'Threads & gifts' }))

    expect(screen.getByText('That ceramics book')).toBeInTheDocument()
    expect(screen.queryByText('A scarf for someone else')).not.toBeInTheDocument()
  })

  // T6 Rule #7: same proof as above, for `giftHistory` — a given row shows under its year only
  // for this person; another person's given row must not leak in through the same wire.
  it('T6: wires giftHistory through to GiftsCard, which shows only this person\'s given entry', async () => {
    const user = userEvent.setup()
    const giftHistory: GiftHistoryDoc[] = [
      { $id: 'h-mine', personId: 'p-lena', title: 'A ceramics mug', givenAt: '2025-12-10', updatedAt: '' },
      { $id: 'h-other', personId: 'p-someone-else', title: 'A different scarf', givenAt: '2025-12-11', updatedAt: '' },
    ]
    render(
      <ProfileView
        person={person()}
        sections={[detailsSection, triggersSection]}
        circleName="Family"
        settings={SETTINGS}
        now={NOW}
        interactions={[]}
        tasks={[]}
        gifts={[]}
        giftHistory={giftHistory}
      />,
    )
    await user.click(screen.getByRole('button', { name: 'Tabbed' }))
    await user.click(screen.getByRole('button', { name: 'Threads & gifts' }))

    expect(screen.getByText('A ceramics mug')).toBeInTheDocument()
    expect(screen.queryByText('A different scarf')).not.toBeInTheDocument()
  })
})
