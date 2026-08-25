import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ProfileView } from './ProfileView'
import { createGift } from '@/app/(app)/actions'
import { installWorkingLocalStorageIfBroken } from '@/src/test/localStorage'
import type { PersonDoc, SectionDoc, TaskDoc, GiftDoc } from '@/src/data/schema'

// M7 T6 — the milestone's one required cross-task-boundary composition test (Rule #7). Every
// PIECE of the gift feature (T0-T5) is correct in isolation — GiftsCard.test.tsx already proves
// its optimistic add works against a mocked createGift. What NONE of those isolation tests can
// prove is the WIRE: that the real ProfileView really mounts the real GiftsCard (not a stray
// EmptyState) on the Threads & gifts tab, that a real `+ Add` submit through the real DOM reaches
// the real createGift action with the real personId, and — critically, per D-M7-6/§18.2 — that
// the new idea does not leak into the neighbouring ThreadsCard, which is exactly the shared-list
// bug class this whole feature exists to keep fixed. A test that passed with GiftsCard's cell
// still wired to the old EmptyState placeholder would be worthless; every assertion below is
// chosen to fail in that scenario.
//
// A new file (rather than extending ProfileView.test.tsx) is required because this test mocks
// `@/app/(app)/actions`, and ProfileView.test.tsx deliberately does not (see its header comment).
vi.mock('@/app/(app)/actions', () => ({
  // ProfileView itself imports these two; unused by this test's path (no edit-mode interaction)
  // but supplied so the import never resolves to undefined, mirroring
  // logInteraction.composition.test.tsx's stance on createTask/updateTask.
  updateSection: vi.fn(),
  deleteSection: vi.fn(),
  // ThreadsCard imports these; the fixture below gives it one real open thread but this test
  // never edits it, so they go unused — same reasoning as above.
  createTask: vi.fn(),
  updateTask: vi.fn(),
  // GiftsCard imports all four; only createGift is exercised by this test's `+ Add` path.
  createGift: vi.fn(),
  updateGift: vi.fn(),
  deleteGift: vi.fn(),
  markGiftGiven: vi.fn(),
}))

// ProfileView → SectionCards persist open/closed state to localStorage (D10).
installWorkingLocalStorageIfBroken()

const NOW = new Date(2026, 6, 24, 10, 0, 0)

const person: PersonDoc = {
  $id: 'p-lena', name: 'Lena Marchetti', circleId: 'family', city: 'Berlin', country: 'Germany',
  hue: 210, cadence: { every: 2, unit: 'weeks' }, lastContactAt: '2026-07-19T00:00:00.000Z',
  addr: '', lat: null, lng: null, bday: '', tz: null, archived: false, snoozedUntil: '', updatedAt: '',
}
const sections: SectionDoc[] = []
// A real open thread, per the brief: an empty ThreadsCard can't show it was "unaffected".
const tasks: TaskDoc[] = [
  {
    $id: 't-1', personId: 'p-lena', listId: '', title: 'Send Lena the book link',
    desc: '', date: '', looseEnd: true, done: false, order: 0, updatedAt: '',
  },
]

describe('Gifts card — end-to-end wire (Rule #7 composition)', () => {
  it('typing a new idea through the real GiftsCard reaches createGift and shows up only in the gifts card, leaving ThreadsCard unaffected', async () => {
    const user = userEvent.setup()
    // Matches createGift's real success shape (app/(app)/actions.ts: `{ gift: GiftDoc }`).
    const created: GiftDoc = {
      $id: 'g-real', personId: 'p-lena', title: 'That ceramics book', occasion: '', sorted: false,
      order: 0, updatedAt: '2026-07-24T10:00:00.000Z',
    }
    vi.mocked(createGift).mockResolvedValue({ gift: created })

    render(
      <ProfileView
        person={person}
        sections={sections}
        circleName="Family"
        settings={{ hideSensitive: true }}
        now={NOW}
        interactions={[]}
        tasks={tasks}
        gifts={[]}
        giftHistory={[]}
      />,
    )

    await user.click(screen.getByRole('button', { name: 'Tabbed' }))
    await user.click(screen.getByRole('button', { name: 'Threads & gifts' }))

    // Scope each card to its own subtree via its heading's closest card container (both cards'
    // <h3> is a direct child of its own card <div>), so the "unaffected" assertion below is
    // actually testing card isolation rather than asserting on the whole document, which cannot
    // tell the two cards apart.
    const giftsCard = screen.getByRole('heading', { name: 'Gift ideas' }).closest('div') as HTMLElement
    const threadsCard = screen.getByRole('heading', { name: 'Open threads' }).closest('div') as HTMLElement

    // Pre-condition: the threads card has its own real content before the gift add.
    expect(within(threadsCard).getByText('Send Lena the book link')).toBeInTheDocument()

    // Both cards have a "New idea"/"New thread" input and a "+ Add" button — the button's
    // accessible name is shared between the two cards, so scope both queries to the gifts card.
    await user.type(within(giftsCard).getByLabelText('New idea'), 'That ceramics book')
    await user.click(within(giftsCard).getByRole('button', { name: '+ Add' }))

    // The optimistic insert shows the title in the gifts card immediately.
    expect(within(giftsCard).getByText('That ceramics book')).toBeInTheDocument()

    // The real createGift action was really called, through GiftsCard's real submit() — with this
    // person's real id, not a stray/undefined one.
    expect(createGift).toHaveBeenCalledWith({
      personId: 'p-lena', title: 'That ceramics book', occasion: '', sorted: false, order: 0,
    })

    // Await the resolved createGift so the optimistic swap (temp row -> res.gift) completes
    // inside the test, leaving no unhandled state update / act() warning behind.
    expect(await within(giftsCard).findByText('That ceramics book')).toBeInTheDocument()

    // The threads card is unaffected: its own title is still there, and the new gift title has
    // not leaked into it — the proof the shared-list bug class (§18.2/D-M7-6) stays fixed.
    expect(within(threadsCard).getByText('Send Lena the book link')).toBeInTheDocument()
    expect(within(threadsCard).queryByText('That ceramics book')).not.toBeInTheDocument()
  })
})
