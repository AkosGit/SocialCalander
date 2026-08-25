import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { GiftsCard } from './GiftsCard'
import { createGift, updateGift, deleteGift, markGiftGiven } from '@/app/(app)/actions'
import type { GiftDoc, GiftHistoryDoc } from '@/src/data/schema'

// T5: GiftsCard imports the gift actions directly, the same house pattern ThreadsCard.test.tsx
// mocks against — follow that scheme rather than inventing a new one.
vi.mock('@/app/(app)/actions', () => ({
  createGift: vi.fn(),
  updateGift: vi.fn(),
  deleteGift: vi.fn(),
  markGiftGiven: vi.fn(),
}))
const mockedCreateGift = vi.mocked(createGift)
const mockedUpdateGift = vi.mocked(updateGift)
const mockedDeleteGift = vi.mocked(deleteGift)
const mockedMarkGiftGiven = vi.mocked(markGiftGiven)

beforeEach(() => {
  vi.clearAllMocks()
})

function gift(overrides: Partial<GiftDoc> = {}): GiftDoc {
  return {
    $id: 'g-1',
    personId: 'p-lena',
    title: 'Ceramics book',
    occasion: '',
    sorted: false,
    order: 0,
    updatedAt: '',
    ...overrides,
  }
}

function entry(overrides: Partial<GiftHistoryDoc> = {}): GiftHistoryDoc {
  return {
    $id: 'h-1',
    personId: 'p-lena',
    title: 'Wool scarf',
    givenAt: '2025-03-14',
    updatedAt: '',
    ...overrides,
  }
}

describe('GiftsCard — rendering / per-person isolation (D-M7-6)', () => {
  it("renders only this person's ideas — another person's gift is not rendered", () => {
    const mine = gift({ $id: 'g-mine', personId: 'p-lena', title: 'Ceramics book' })
    const other = gift({ $id: 'g-other', personId: 'p-nadia', title: 'Wool socks' })
    render(<GiftsCard personId="p-lena" gifts={[mine, other]} giftHistory={[]} />)

    expect(screen.getByText('Ceramics book')).toBeInTheDocument()
    expect(screen.queryByText('Wool socks')).not.toBeInTheDocument()
  })

  it('ideas render in order', () => {
    const second = gift({ $id: 'g-second', title: 'Second idea', order: 1 })
    const first = gift({ $id: 'g-first', title: 'First idea', order: 0 })
    render(<GiftsCard personId="p-lena" gifts={[second, first]} giftHistory={[]} />)

    const titles = screen.getAllByText(/First idea|Second idea/).map((el) => el.textContent)
    expect(titles).toEqual(['First idea', 'Second idea'])
  })

  it('no ideas renders the verbatim empty-state copy and no GiftRow', () => {
    render(<GiftsCard personId="p-lena" gifts={[]} giftHistory={[]} />)

    expect(screen.getByText('No ideas yet — jot one when they mention something.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Sorted?' })).not.toBeInTheDocument()
  })

  it('the Given history renders grouped by year, years descending, one year label per group', () => {
    const older = entry({ $id: 'h-2024', givenAt: '2024-05-01', title: 'Old gift' })
    const newer = entry({ $id: 'h-2025', givenAt: '2025-01-01', title: 'New gift' })
    render(<GiftsCard personId="p-lena" gifts={[]} giftHistory={[older, newer]} />)

    const years = screen.getAllByText(/^(2024|2025)$/)
    expect(years.map((y) => y.textContent)).toEqual(['2025', '2024'])
  })

  it('two gifts given in the same year show ONE year label and both titles', () => {
    const a = entry({ $id: 'h-a', givenAt: '2025-01-01', title: 'Gift A' })
    const b = entry({ $id: 'h-b', givenAt: '2025-06-01', title: 'Gift B' })
    render(<GiftsCard personId="p-lena" gifts={[]} giftHistory={[a, b]} />)

    expect(screen.getAllByText('2025')).toHaveLength(1)
    expect(screen.getByText('Gift A')).toBeInTheDocument()
    expect(screen.getByText('Gift B')).toBeInTheDocument()
  })

  it("history belonging to another person is not rendered", () => {
    const mine = entry({ $id: 'h-mine', personId: 'p-lena', title: 'My given gift' })
    const other = entry({ $id: 'h-other', personId: 'p-nadia', title: "Other's given gift" })
    render(<GiftsCard personId="p-lena" gifts={[]} giftHistory={[mine, other]} />)

    expect(screen.getByText('My given gift')).toBeInTheDocument()
    expect(screen.queryByText("Other's given gift")).not.toBeInTheDocument()
  })

  it('no history renders the Given heading and no history rows', () => {
    render(<GiftsCard personId="p-lena" gifts={[]} giftHistory={[]} />)

    expect(screen.getByText('Given')).toBeInTheDocument()
    expect(screen.queryByText(/^\d{4}$/)).not.toBeInTheDocument()
    expect(screen.queryByText('—')).not.toBeInTheDocument()
  })
})

describe('GiftsCard — adding an idea', () => {
  it('typing and pressing Enter calls createGift with the exact document and renders the idea optimistically', async () => {
    const user = userEvent.setup()
    mockedCreateGift.mockResolvedValue({ gift: gift({ $id: 'real-1', title: 'That ceramics book' }) })
    render(<GiftsCard personId="p-lena" gifts={[]} giftHistory={[]} />)

    const input = screen.getByLabelText('New idea')
    await user.type(input, 'That ceramics book{Enter}')

    expect(screen.getByText('That ceramics book')).toBeInTheDocument()
    expect(mockedCreateGift).toHaveBeenCalledTimes(1)
    expect(mockedCreateGift).toHaveBeenCalledWith({
      personId: 'p-lena',
      title: 'That ceramics book',
      occasion: '',
      sorted: false,
      order: 0,
    })
  })

  it('clicking + Add does the same', async () => {
    const user = userEvent.setup()
    mockedCreateGift.mockResolvedValue({ gift: gift({ $id: 'real-1', title: 'A new mug' }) })
    render(<GiftsCard personId="p-lena" gifts={[]} giftHistory={[]} />)

    const input = screen.getByLabelText('New idea')
    await user.type(input, 'A new mug')
    await user.click(screen.getByRole('button', { name: '+ Add' }))

    expect(screen.getByText('A new mug')).toBeInTheDocument()
    expect(mockedCreateGift).toHaveBeenCalledTimes(1)
  })

  it('+ Add is disabled while the input is empty or whitespace-only', async () => {
    const user = userEvent.setup()
    render(<GiftsCard personId="p-lena" gifts={[]} giftHistory={[]} />)

    expect(screen.getByRole('button', { name: '+ Add' })).toBeDisabled()

    const input = screen.getByLabelText('New idea')
    await user.type(input, '   ')
    expect(screen.getByRole('button', { name: '+ Add' })).toBeDisabled()
    expect(mockedCreateGift).not.toHaveBeenCalled()
  })

  it('the input clears after a successful add', async () => {
    const user = userEvent.setup()
    mockedCreateGift.mockResolvedValue({ gift: gift({ $id: 'real-1', title: 'A new mug' }) })
    render(<GiftsCard personId="p-lena" gifts={[]} giftHistory={[]} />)

    const input = screen.getByLabelText('New idea')
    await user.type(input, 'A new mug{Enter}')

    expect(input).toHaveValue('')
  })

  it('a createGift returning { error } removes the optimistic row and shows the message in role=alert', async () => {
    const user = userEvent.setup()
    mockedCreateGift.mockResolvedValue({ error: 'Could not save this gift idea. Please try again.' })
    render(<GiftsCard personId="p-lena" gifts={[]} giftHistory={[]} />)

    const input = screen.getByLabelText('New idea')
    await user.type(input, 'A doomed idea{Enter}')

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save this gift idea. Please try again.')
    expect(screen.queryByText('A doomed idea')).not.toBeInTheDocument()
  })

  it('a createGift that REJECTS does the same (the D-M7-7 catch arm)', async () => {
    const user = userEvent.setup()
    mockedCreateGift.mockRejectedValue(new Error('network down'))
    render(<GiftsCard personId="p-lena" gifts={[]} giftHistory={[]} />)

    const input = screen.getByLabelText('New idea')
    await user.type(input, 'A doomed idea{Enter}')

    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.queryByText('A doomed idea')).not.toBeInTheDocument()
  })
})

describe('GiftsCard — row actions', () => {
  it('toggling sorted calls updateGift(id, { sorted: true }) and flips the row optimistically', async () => {
    const user = userEvent.setup()
    mockedUpdateGift.mockResolvedValue({ ok: true })
    const idea = gift({ $id: 'g-1', sorted: false })
    render(<GiftsCard personId="p-lena" gifts={[idea]} giftHistory={[]} />)

    await user.click(screen.getByRole('button', { name: 'Sorted?' }))

    expect(mockedUpdateGift).toHaveBeenCalledWith('g-1', { sorted: true })
    expect(screen.getByRole('button', { name: 'Sorted?' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('an { error } from that toggle reverts the row on screen', async () => {
    const user = userEvent.setup()
    mockedUpdateGift.mockResolvedValue({ error: 'Could not update this gift idea. Please try again.' })
    const idea = gift({ $id: 'g-1', sorted: false })
    render(<GiftsCard personId="p-lena" gifts={[idea]} giftHistory={[]} />)

    await user.click(screen.getByRole('button', { name: 'Sorted?' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not update this gift idea. Please try again.')
    expect(screen.getByRole('button', { name: 'Sorted?' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('committing an occasion calls updateGift(id, { occasion: … }) and shows the chip', async () => {
    const user = userEvent.setup()
    mockedUpdateGift.mockResolvedValue({ ok: true })
    const idea = gift({ $id: 'g-1', occasion: '' })
    render(<GiftsCard personId="p-lena" gifts={[idea]} giftHistory={[]} />)

    await user.click(screen.getByRole('button', { name: '+ Occasion' }))
    const editor = screen.getByLabelText('Occasion')
    await user.type(editor, 'Birthday · Mar 14')
    await user.tab()

    expect(mockedUpdateGift).toHaveBeenCalledWith('g-1', { occasion: 'Birthday · Mar 14' })
    expect(screen.getByText('✦ Birthday · Mar 14')).toBeInTheDocument()
  })

  it('removing calls deleteGift(id) and drops the row; an { error } puts it back', async () => {
    const user = userEvent.setup()
    mockedDeleteGift.mockResolvedValue({ error: 'Could not delete this gift idea. Please try again.' })
    const idea = gift({ $id: 'g-1', title: 'Ceramics book' })
    render(<GiftsCard personId="p-lena" gifts={[idea]} giftHistory={[]} />)

    await user.click(screen.getByRole('button', { name: 'Remove idea' }))

    expect(mockedDeleteGift).toHaveBeenCalledWith('g-1')
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not delete this gift idea. Please try again.')
    expect(screen.getByText('Ceramics book')).toBeInTheDocument()
  })

  it('removing succeeds and the row stays gone', async () => {
    const user = userEvent.setup()
    mockedDeleteGift.mockResolvedValue({ ok: true })
    const idea = gift({ $id: 'g-1', title: 'Ceramics book' })
    render(<GiftsCard personId="p-lena" gifts={[idea]} giftHistory={[]} />)

    await user.click(screen.getByRole('button', { name: 'Remove idea' }))

    expect(await screen.findByText('No ideas yet — jot one when they mention something.')).toBeInTheDocument()
  })
})

describe('GiftsCard — mark as given (D-M7-4)', () => {
  const fixedNow = new Date('2026-07-26T10:00:00')

  // m3 (whole-branch review): the original assertion used
  // `new Date('2026-07-26T10:00:00')`, parsed as LOCAL 10:00 — for every UTC offset between
  // −13:59 and +10:00 (including UTC and Europe/Budapest) `toISOString().slice(0,10)` also yields
  // '2026-07-26', so the test passed even against a buggy UTC-based implementation. This version
  // drives two wall-clock times on the same local day, built from local components
  // (`new Date(2026, 6, 26, …)`, not a date string — a string is what made the original
  // ambiguous), so a UTC-based implementation is wrong for at least one of them in any non-UTC
  // zone.
  it('sends the LOCAL calendar date (isoLocalDate), not the UTC date', async () => {
    for (const now of [new Date(2026, 6, 26, 0, 30), new Date(2026, 6, 26, 23, 30)]) {
      vi.clearAllMocks()
      mockedMarkGiftGiven.mockResolvedValue({ entry: entry({ $id: 'h-real', givenAt: '2026-07-26' }) })
      const { unmount } = render(
        <GiftsCard personId="p-lena" gifts={[gift({ $id: 'g-1' })]} giftHistory={[]} now={now} />,
      )
      // Sequential by design: each iteration needs a fresh render/unmount before the next.
      await userEvent.setup().click(screen.getByRole('button', { name: 'Mark as given' }))
      expect(mockedMarkGiftGiven.mock.calls[0][1]).toBe('2026-07-26')
      unmount()
    }
  })

  it('moves the idea out of the ideas list AND into the Given list under the right year, optimistically', async () => {
    const user = userEvent.setup()
    mockedMarkGiftGiven.mockResolvedValue({ entry: entry({ $id: 'h-real', givenAt: '2026-07-26', title: 'Ceramics book' }) })
    const idea = gift({ $id: 'g-1', title: 'Ceramics book' })
    render(<GiftsCard personId="p-lena" gifts={[idea]} giftHistory={[]} now={fixedNow} />)

    await user.click(screen.getByRole('button', { name: 'Mark as given' }))

    expect(screen.queryByRole('button', { name: 'Sorted?' })).not.toBeInTheDocument()
    expect(screen.getByText('2026')).toBeInTheDocument()
    expect(screen.getByText('Ceramics book')).toBeInTheDocument()
  })

  it('an { error } restores BOTH: the idea returns to the ideas list and the history row disappears', async () => {
    const user = userEvent.setup()
    mockedMarkGiftGiven.mockResolvedValue({ error: 'Could not record this gift. Please try again.' })
    const idea = gift({ $id: 'g-1', title: 'Ceramics book' })
    render(<GiftsCard personId="p-lena" gifts={[idea]} giftHistory={[]} now={fixedNow} />)

    await user.click(screen.getByRole('button', { name: 'Mark as given' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not record this gift. Please try again.')
    expect(screen.getByRole('button', { name: 'Sorted?' })).toBeInTheDocument()
    expect(screen.queryByText('2026')).not.toBeInTheDocument()
  })

  it('a rejected promise does the same', async () => {
    const user = userEvent.setup()
    mockedMarkGiftGiven.mockRejectedValue(new Error('network down'))
    const idea = gift({ $id: 'g-1', title: 'Ceramics book' })
    render(<GiftsCard personId="p-lena" gifts={[idea]} giftHistory={[]} now={fixedNow} />)

    await user.click(screen.getByRole('button', { name: 'Mark as given' }))

    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sorted?' })).toBeInTheDocument()
    expect(screen.queryByText('2026')).not.toBeInTheDocument()
  })

  // I1 (whole-branch review): the history-committed-but-delete-failed residue must stay VISIBLE
  // (D-M7-4's promise), not be silently deleted from state while the alert claims it was recorded.
  it('an { entry, error } (history committed, delete failed) restores the idea AND keeps the Given row — both visible at once', async () => {
    const user = userEvent.setup()
    mockedMarkGiftGiven.mockResolvedValue({
      entry: entry({ $id: 'h-real', givenAt: '2026-07-26', title: 'Ceramics book' }),
      error: 'Recorded it under Given, but the idea could not be removed. Refresh to see where it stands.',
    })
    const idea = gift({ $id: 'g-1', title: 'Ceramics book' })
    render(<GiftsCard personId="p-lena" gifts={[idea]} giftHistory={[]} now={fixedNow} />)

    await user.click(screen.getByRole('button', { name: 'Mark as given' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Recorded it under Given, but the idea could not be removed. Refresh to see where it stands.',
    )
    // The idea is back in the ideas list...
    expect(screen.getByRole('button', { name: 'Sorted?' })).toBeInTheDocument()
    // ...AND the Given row is still there under 2026, swapped to its real id — not deleted.
    expect(screen.getByText('2026')).toBeInTheDocument()
    expect(screen.getAllByText('Ceramics book')).toHaveLength(2)
  })
})

describe('GiftsCard — the in-flight guard (M6 Minor 7, fixed from the first commit)', () => {
  it('a row whose create has not resolved yet does not send a server call when acted on', async () => {
    const user = userEvent.setup()
    let resolveCreate: (value: { gift: GiftDoc }) => void = () => {}
    mockedCreateGift.mockReturnValue(new Promise((resolve) => { resolveCreate = resolve }))
    render(<GiftsCard personId="p-lena" gifts={[]} giftHistory={[]} />)

    const input = screen.getByLabelText('New idea')
    await user.type(input, 'Still saving{Enter}')

    // The optimistic temp row is on screen but createGift has not resolved yet.
    await user.click(screen.getByRole('button', { name: 'Remove idea' }))

    expect(mockedDeleteGift).not.toHaveBeenCalled()

    // Clean up the dangling promise so it doesn't leak into another test.
    resolveCreate({ gift: gift({ $id: 'real-1', title: 'Still saving' }) })
  })

  // m2 (whole-branch review): the guard used to `return` with no feedback at all, so a typed
  // occasion committed on a still-pending row vanished silently (editor closes, no chip, no
  // alert, updateGift never called). The fix surfaces a role="alert" message instead.
  it('committing an occasion on a row whose create has not resolved yet shows the in-flight alert and never calls updateGift', async () => {
    const user = userEvent.setup()
    let resolveCreate: (value: { gift: GiftDoc }) => void = () => {}
    mockedCreateGift.mockReturnValue(new Promise((resolve) => { resolveCreate = resolve }))
    render(<GiftsCard personId="p-lena" gifts={[]} giftHistory={[]} />)

    const input = screen.getByLabelText('New idea')
    await user.type(input, 'Still saving{Enter}')

    // The optimistic temp row is on screen but createGift has not resolved yet.
    await user.click(screen.getByRole('button', { name: '+ Occasion' }))
    const editor = screen.getByLabelText('Occasion')
    await user.type(editor, 'Birthday{Enter}')

    expect(await screen.findByRole('alert')).toHaveTextContent('Still saving this idea — try again in a moment.')
    expect(mockedUpdateGift).not.toHaveBeenCalled()

    // Clean up the dangling promise so it doesn't leak into another test.
    resolveCreate({ gift: gift({ $id: 'real-1', title: 'Still saving' }) })
  })
})

// Regression coverage for the T5 review's Important finding: markGiven previously captured
// whole-array snapshots (itemsSnapshot/historySnapshot) up front and restored them wholesale on
// failure. That's fine for a single in-flight action, but two overlapping markGiven calls on
// DIFFERENT gifts corrupt each other — a later call's success gets erased by an earlier call's
// failed rollback, because the earlier snapshot predates the later call's optimistic writes. The
// fix converts every optimistic write and rollback to a functional, id-scoped updater so a
// rollback only ever touches its own gift's row. These tests fail against the pre-fix snapshot
// code and pass against the id-scoped fix.
describe('GiftsCard — concurrent optimistic actions do not clobber each other (T5 review fix)', () => {
  const fixedNow = new Date('2026-07-26T10:00:00')

  it('marking gift1 given (fails) while gift2 given (succeeds) is in flight: gift2 stays given, its history survives, only gift1 comes back', async () => {
    const user = userEvent.setup()
    let resolveGift1: (value: { error: string } | { entry: GiftHistoryDoc }) => void = () => {}
    const gift1Promise = new Promise<{ error: string } | { entry: GiftHistoryDoc }>((resolve) => {
      resolveGift1 = resolve
    })
    const idea1 = gift({ $id: 'g-1', title: 'Gift One', order: 0 })
    const idea2 = gift({ $id: 'g-2', title: 'Gift Two', order: 1 })
    mockedMarkGiftGiven.mockImplementation((g) => (
      g.$id === 'g-1'
        ? gift1Promise
        : Promise.resolve({ entry: entry({ $id: 'h-2', givenAt: '2026-07-26', title: 'Gift Two' }) })
    ))
    render(<GiftsCard personId="p-lena" gifts={[idea1, idea2]} giftHistory={[]} now={fixedNow} />)

    // Mark gift1 as given first — its server call hangs (gift1Promise is unresolved).
    const markButtons = screen.getAllByRole('button', { name: 'Mark as given' })
    await user.click(markButtons[0])

    // Mark gift2 as given next, on a fresh render/closure — its server call resolves right away.
    await user.click(screen.getByRole('button', { name: 'Mark as given' }))

    // Now let gift1's call fail. Its rollback must only restore gift1 — not gift2.
    resolveGift1({ error: 'Could not record this gift. Please try again.' })

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not record this gift. Please try again.')

    // gift1 is back in the ideas list.
    expect(screen.getByText('Gift One')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mark as given' })).toBeInTheDocument()

    // gift2 must NOT be resurrected as an idea (pre-fix: the stale itemsSnapshot restore brings
    // it back), so there must be exactly one 'Mark as given' button (gift1's) — if gift2 were
    // resurrected there would be two, and 'Gift Two' would render twice (idea row + history row).
    expect(screen.getAllByRole('button', { name: 'Mark as given' })).toHaveLength(1)
    expect(screen.getAllByText('Gift Two')).toHaveLength(1)

    // gift2's confirmed Given history entry must still be present (pre-fix: the stale
    // historySnapshot restore erases it, along with the whole '2026' year group).
    expect(screen.getByText('2026')).toBeInTheDocument()
  })

  it('removing gift1 (fails) while gift2 (succeeds) is in flight: gift2 stays removed, only gift1 comes back', async () => {
    const user = userEvent.setup()
    let resolveDelete1: (value: { ok: true } | { error: string }) => void = () => {}
    const delete1Promise = new Promise<{ ok: true } | { error: string }>((resolve) => {
      resolveDelete1 = resolve
    })
    const idea1 = gift({ $id: 'g-1', title: 'Gift One', order: 0 })
    const idea2 = gift({ $id: 'g-2', title: 'Gift Two', order: 1 })
    mockedDeleteGift.mockImplementation((id) => (
      id === 'g-1' ? delete1Promise : Promise.resolve({ ok: true })
    ))
    render(<GiftsCard personId="p-lena" gifts={[idea1, idea2]} giftHistory={[]} />)

    // Remove gift1 first — its server call hangs (delete1Promise is unresolved).
    const removeButtons = screen.getAllByRole('button', { name: 'Remove idea' })
    await user.click(removeButtons[0])

    // Remove gift2 next, on a fresh render/closure — its server call resolves right away.
    await user.click(screen.getByRole('button', { name: 'Remove idea' }))

    // Now let gift1's delete fail. Its rollback must only restore gift1 — not gift2.
    resolveDelete1({ error: 'Could not delete this gift idea. Please try again.' })

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not delete this gift idea. Please try again.')

    // gift1 is back in the ideas list.
    expect(screen.getByText('Gift One')).toBeInTheDocument()

    // gift2 must stay removed (pre-fix: the stale whole-array snapshot restore resurrects it).
    expect(screen.queryByText('Gift Two')).not.toBeInTheDocument()
  })

  // m1 (whole-branch review): a rollback must only undo ITS OWN write, even on the SAME row —
  // an id-scoped updater alone doesn't protect against a same-row race, since both the earlier
  // (failing) and later (succeeding) calls target the identical row. Two overlapping setOcc calls
  // on gift g-1: the first ('Birthday') hangs, the second ('Housewarming') resolves first and
  // succeeds, then the first fails. Pre-fix, the first call's rollback unconditionally restores
  // its own captured `previous` ('') — clobbering the confirmed 'Housewarming'. Post-fix, the
  // rollback checks the row still holds exactly what the first call wrote ('Birthday') before
  // reverting; since the row now holds 'Housewarming', it is a no-op.
  it('setOcc: an earlier failing call does not clobber a later succeeding call on the SAME row', async () => {
    const user = userEvent.setup()
    let resolveFirst: (value: { ok: true } | { error: string }) => void = () => {}
    const firstPromise = new Promise<{ ok: true } | { error: string }>((resolve) => {
      resolveFirst = resolve
    })
    let calls = 0
    mockedUpdateGift.mockImplementation(() => {
      calls += 1
      return calls === 1 ? firstPromise : Promise.resolve({ ok: true })
    })
    const idea = gift({ $id: 'g-1', occasion: '' })
    render(<GiftsCard personId="p-lena" gifts={[idea]} giftHistory={[]} />)

    // First edit: commits 'Birthday' — its updateGift call hangs (firstPromise unresolved).
    await user.click(screen.getByRole('button', { name: '+ Occasion' }))
    await user.type(screen.getByLabelText('Occasion'), 'Birthday')
    await user.tab()
    expect(await screen.findByText('✦ Birthday')).toBeInTheDocument()

    // Second edit on the SAME row: commits 'Housewarming' — its updateGift call resolves { ok: true }.
    await user.click(screen.getByText('✦ Birthday'))
    const editor = screen.getByLabelText('Occasion')
    await user.clear(editor)
    await user.type(editor, 'Housewarming')
    await user.tab()
    expect(await screen.findByText('✦ Housewarming')).toBeInTheDocument()

    // Now let the first (stale) call fail. Its rollback must NOT undo the confirmed 'Housewarming'.
    resolveFirst({ error: 'Could not update this gift idea. Please try again.' })

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not update this gift idea. Please try again.')
    expect(screen.getByText('✦ Housewarming')).toBeInTheDocument()
  })

  // m1's mirror in `toggle`: click 1 optimistically sends { sorted: true } and hangs; click 2 (on
  // the now-optimistic-true row) sends { sorted: false } and resolves immediately. Click 1 then
  // fails. Pre-fix, its rollback unconditionally toggles again (true -> false is already true, so
  // toggling the CONFIRMED false flips it back to true) — post-fix, the rollback only fires while
  // the row still holds exactly what call 1 wrote (`true`); since the row now holds the confirmed
  // `false`, it is a no-op and the confirmed value survives.
  it('toggle: an earlier failing call does not clobber a later succeeding call on the SAME row', async () => {
    const user = userEvent.setup()
    let resolveFirst: (value: { ok: true } | { error: string }) => void = () => {}
    const firstPromise = new Promise<{ ok: true } | { error: string }>((resolve) => {
      resolveFirst = resolve
    })
    let calls = 0
    mockedUpdateGift.mockImplementation(() => {
      calls += 1
      return calls === 1 ? firstPromise : Promise.resolve({ ok: true })
    })
    const idea = gift({ $id: 'g-1', sorted: false })
    render(<GiftsCard personId="p-lena" gifts={[idea]} giftHistory={[]} />)

    const toggleButton = screen.getByRole('button', { name: 'Sorted?' })
    await user.click(toggleButton) // call 1: optimistic sorted=true, sends { sorted: true }, hangs
    expect(toggleButton).toHaveAttribute('aria-pressed', 'true')

    await user.click(toggleButton) // call 2: optimistic sorted=false, sends { sorted: false }, resolves ok
    expect(await screen.findByRole('button', { name: 'Sorted?' })).toHaveAttribute('aria-pressed', 'false')

    // Now let the first (stale) call fail. Its rollback must NOT undo the confirmed `false`.
    resolveFirst({ error: 'Could not update this gift idea. Please try again.' })

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not update this gift idea. Please try again.')
    expect(screen.getByRole('button', { name: 'Sorted?' })).toHaveAttribute('aria-pressed', 'false')
  })
})
