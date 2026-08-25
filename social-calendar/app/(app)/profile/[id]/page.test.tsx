import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ProfilePage from './page'
import { getProfileData, getScopeData, getPersonTimeline } from '@/app/(app)/actions'
import { useRefreshStore } from '@/src/state/refreshStore'
import { clearCache, OFFLINE_COLD_MISS } from '@/src/data/cache'
import { installWorkingLocalStorageIfBroken } from '@/src/test/localStorage'
import type {
  CircleDoc, PersonDoc, SectionDoc, InteractionDoc, TaskDoc, GiftDoc, GiftHistoryDoc, SettingsDoc,
} from '@/src/data/schema'

// T9 (D-M14-25): a full SettingsDoc fixture for the tests that thread it through to ProfileView.
// hideSensitive defaults to `false` here deliberately — the OPPOSITE of the page's own fail-closed
// fallback (`{ hideSensitive: true }`) — so a test that forgets to override it is not silently
// coinciding with the fallback it's supposed to be distinguished from (D-M13-16's fixture rule).
function settingsDoc(overrides: Partial<SettingsDoc> = {}): SettingsDoc {
  return {
    $id: 'set1',
    appLock: false,
    e2eSync: false,
    hideSensitive: false,
    ai: false,
    userTimezone: 'Europe/Vienna',
    digestDay: 'Sunday',
    digestTime: '09:00',
    digestDates: true,
    digestOverdue: true,
    digestLife: true,
    digestThreads: true,
    ...overrides,
  }
}

// D10: the page renders ProfileView → SectionCards, which persist to localStorage.
installWorkingLocalStorageIfBroken()
beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  h.id = 'p-lena'
  h.section = null
  useRefreshStore.setState({ logNonce: 0 })
  // T5: default every test to an empty timeline so the 4 pre-existing tests (which don't care
  // about interactions) keep passing without each mocking it explicitly.
  vi.mocked(getPersonTimeline).mockResolvedValue({ interactions: [] })
})

// Next 16: a client page reads its dynamic `[id]` param via useParams() (next/navigation) —
// the same module ScopeBar.test.tsx mocks. The route id under test defaults to 'p-lena', but is
// mutable via `h.id` (F1 regression test below needs a soft person→person nav, i.e. useParams
// returning a NEW id on the SAME page instance).
const h = vi.hoisted(() => ({ id: 'p-lena', section: null as string | null }))
vi.mock('next/navigation', () => ({
  useParams: () => ({ id: h.id }),
  useSearchParams: () => ({ get: (key: string) => (key === 'section' ? h.section : null) }),
}))
vi.mock('@/app/(app)/actions', () => ({
  getProfileData: vi.fn(),
  getScopeData: vi.fn(),
  getPersonTimeline: vi.fn(),
}))

const mockedGetProfileData = vi.mocked(getProfileData)
const mockedGetScopeData = vi.mocked(getScopeData)
const mockedGetPersonTimeline = vi.mocked(getPersonTimeline)

const person: PersonDoc = {
  $id: 'p-lena',
  name: 'Lena Marchetti',
  circleId: 'family',
  city: 'Berlin',
  country: 'Germany',
  hue: 210,
  cadence: { every: 2, unit: 'weeks' },
  lastContactAt: '2026-07-19T00:00:00.000Z',
  addr: '',
  lat: null,
  lng: null,
  bday: '1990-04-02',
  tz: null,
  archived: false,
  snoozedUntil: '',
  updatedAt: '',
}
const sections: SectionDoc[] = [
  {
    $id: 'sec-likes',
    personId: 'p-lena',
    title: 'Likes',
    description: '',
    sensitive: false,
    order: 1,
    inputs: [{ type: 'tags', label: 'Likes', value: ['Coffee'] }],
    updatedAt: '',
  },
]
const circles: CircleDoc[] = [{ $id: 'family', name: 'Family', order: 0 }]

describe('profile/[id] page wire (Rule #9)', () => {
  it('loads the route id on mount and renders the person via ProfileView', async () => {
    mockedGetProfileData.mockResolvedValue({ person, sections, tasks: [], gifts: [], giftHistory: [], settings: null })
    mockedGetScopeData.mockResolvedValue({ people: [person], circles })

    render(<ProfilePage />)

    await waitFor(() => expect(mockedGetProfileData).toHaveBeenCalledWith('p-lena'))
    expect(await screen.findByRole('heading', { level: 2, name: 'Lena Marchetti' })).toBeInTheDocument()
    // circle name resolved from getScopeData → the indigo circle chip renders.
    expect(screen.getByText('Family')).toBeInTheDocument()
  })

  it('renders a role=alert error state when getProfileData returns {error} (Rule #8)', async () => {
    mockedGetProfileData.mockResolvedValue({ error: 'Could not load this profile. Please try again.' })
    mockedGetScopeData.mockResolvedValue({ people: [person], circles })

    render(<ProfilePage />)

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load this profile. Please try again.')
    expect(screen.queryByRole('heading', { level: 2, name: 'Lena Marchetti' })).not.toBeInTheDocument()
  })

  it('treats a getScopeData {error} as non-fatal: the profile still renders, with no circle chip', async () => {
    mockedGetProfileData.mockResolvedValue({ person, sections, tasks: [], gifts: [], giftHistory: [], settings: null })
    mockedGetScopeData.mockResolvedValue({ error: 'Could not load your people. Please try again.' })

    render(<ProfilePage />)

    expect(await screen.findByRole('heading', { level: 2, name: 'Lena Marchetti' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByText('Family')).not.toBeInTheDocument()
  })

  // F1: a soft nav from /profile/A to /profile/B reuses this page's client instance (no
  // app/**/template.tsx, the (app) layout renders bare {children}, and both PersonPicker and
  // NavRail push within the same [id] segment). useParams() flips from A's id to B's on the SAME
  // ProfilePage instance — exactly what `rerender` on the same tree simulates below. Without a
  // `key` on <ProfileView>, its once-only useState seeds (draftSections etc.) keep A's data even
  // once `loaded` flips to B, so B's header would render over A's stored section cards.
  it('a person-to-person soft nav shows the new person\'s sections and drops the old person\'s (no stale ProfileView state)', async () => {
    const personA: PersonDoc = { ...person, $id: 'p-lena', name: 'Lena Marchetti' }
    const sectionsA: SectionDoc[] = [
      {
        $id: 'sec-a',
        personId: 'p-lena',
        title: 'Likes',
        description: '',
        sensitive: false,
        order: 1,
        inputs: [{ type: 'tags', label: 'Likes', value: ['AlphaTag'] }],
        updatedAt: '',
      },
    ]
    const personB: PersonDoc = { ...person, $id: 'p-nadia', name: 'Nadia Petrov' }
    const sectionsB: SectionDoc[] = [
      {
        $id: 'sec-b',
        personId: 'p-nadia',
        title: 'Likes',
        description: '',
        sensitive: false,
        order: 1,
        inputs: [{ type: 'tags', label: 'Likes', value: ['BetaTag'] }],
        updatedAt: '',
      },
    ]

    mockedGetProfileData.mockResolvedValue({ person: personA, sections: sectionsA, tasks: [], gifts: [], giftHistory: [], settings: null })
    mockedGetScopeData.mockResolvedValue({ people: [personA, personB], circles })

    const { rerender } = render(<ProfilePage />)
    expect(await screen.findByText('AlphaTag')).toBeInTheDocument()
    expect(await screen.findByRole('heading', { level: 2, name: 'Lena Marchetti' })).toBeInTheDocument()

    // Simulate the soft nav: same page instance, id + resolved data now point at person B.
    h.id = 'p-nadia'
    mockedGetProfileData.mockResolvedValue({ person: personB, sections: sectionsB, tasks: [], gifts: [], giftHistory: [], settings: null })
    rerender(<ProfilePage />)

    expect(await screen.findByRole('heading', { level: 2, name: 'Nadia Petrov' })).toBeInTheDocument()
    expect(await screen.findByText('BetaTag')).toBeInTheDocument()
    expect(screen.queryByText('AlphaTag')).not.toBeInTheDocument()
  })

  // T5: the page's mount-load Promise.all extends to getPersonTimeline(id); its interactions
  // reach ProfileView → the Timeline tab (non-fatal load, see the {error} test below).
  it('loads getPersonTimeline on mount and its interaction reaches ProfileView via the Timeline tab', async () => {
    const user = userEvent.setup()
    mockedGetProfileData.mockResolvedValue({ person, sections, tasks: [], gifts: [], giftHistory: [], settings: null })
    mockedGetScopeData.mockResolvedValue({ people: [person], circles })
    const timelineInteraction: InteractionDoc = {
      $id: 'i-1',
      personId: 'p-lena',
      type: 'Call',
      note: 'Caught up on her trip',
      at: '2026-07-08T12:00:00.000Z',
      updatedAt: '',
    }
    mockedGetPersonTimeline.mockResolvedValue({ interactions: [timelineInteraction] })

    render(<ProfilePage />)

    await waitFor(() => expect(mockedGetPersonTimeline).toHaveBeenCalledWith('p-lena'))
    expect(await screen.findByRole('heading', { level: 2, name: 'Lena Marchetti' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Tabbed' }))
    await user.click(screen.getByRole('button', { name: 'Timeline' }))
    expect(screen.getByText('Caught up on her trip')).toBeInTheDocument()
  })

  // T7: the page subscribes to logNonce — a logged interaction re-runs its mount-load Promise.all.
  // T9 fix wave (F1): `settings` is the only `Loaded` member whose refresh was unpinned — a page
  // that freezes `settings` at the FIRST load (`loaded ? loaded.settings : profileRes.settings`)
  // still passed every existing test, because this test asserted only the call COUNT, never the
  // refetched PAYLOAD. Extended per the T9 review's measured fix: the first load is settings-less
  // (fail-closed, sensitive section locked); the refetch resolves a real row with
  // `hideSensitive: false`, and the assertion is the rendered lock lifting — observable behaviour,
  // not a prop spy. The section is opened once via its header click; `key={loaded.person.$id}`
  // only remounts SectionCards on a person change (see the soft-nav test above), so the open state
  // persists across the bump and the lock must lift on the SAME open card.
  it('re-fetches its data when a logged interaction bumps logNonce (T7 refresh subscriber)', async () => {
    const user = userEvent.setup()
    mockedGetProfileData.mockResolvedValue({
      person, sections: sensitiveSectionFixture(), tasks: [], gifts: [], giftHistory: [], settings: null,
    })
    mockedGetScopeData.mockResolvedValue({ people: [person], circles })

    render(<ProfilePage />)
    await waitFor(() => expect(mockedGetProfileData).toHaveBeenCalledTimes(1))
    await user.click(await screen.findByRole('button', { name: /Triggers/ }))
    expect(screen.getByRole('button', { name: '🔒 Hidden — tap to reveal' })).toBeInTheDocument()

    // The refetch must adopt the NEW settings, not keep the first load's.
    mockedGetProfileData.mockResolvedValue({
      person, sections: sensitiveSectionFixture(), tasks: [], gifts: [], giftHistory: [],
      settings: settingsDoc({ hideSensitive: false }),
    })
    act(() => useRefreshStore.getState().bumpLog())

    await waitFor(() => expect(mockedGetProfileData).toHaveBeenCalledTimes(2))
    expect(await screen.findByText('Loud parties')).toBeInTheDocument()
  })

  it('treats a getPersonTimeline {error} as non-fatal: the profile still renders, Timeline tab shows empty', async () => {
    const user = userEvent.setup()
    mockedGetProfileData.mockResolvedValue({ person, sections, tasks: [], gifts: [], giftHistory: [], settings: null })
    mockedGetScopeData.mockResolvedValue({ people: [person], circles })
    mockedGetPersonTimeline.mockResolvedValue({ error: 'Could not load this timeline. Please try again.' })

    render(<ProfilePage />)

    await waitFor(() => expect(mockedGetPersonTimeline).toHaveBeenCalledWith('p-lena'))
    expect(await screen.findByRole('heading', { level: 2, name: 'Lena Marchetti' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Tabbed' }))
    await user.click(screen.getByRole('button', { name: 'Timeline' }))
    expect(screen.getByText('Interactions you log will show up here.')).toBeInTheDocument()
  })

  // M5 T7: a calendar pink-pill click lands here as /profile/{id}?section={secKey}. The page
  // reads it via useSearchParams and passes it to ProfileView as `focusSectionId`, which reveals
  // + force-opens the owning section. Asserted via a rendered effect (the sensitive section's
  // content shows with no click) rather than by spying on props.
  it('passes ?section as focusSectionId, revealing the target sensitive section with no click', async () => {
    const sensitiveSections: SectionDoc[] = [
      {
        $id: 's-1',
        personId: 'p-lena',
        title: 'Triggers',
        description: '',
        sensitive: true,
        order: 1,
        inputs: [{ type: 'text', label: 'Triggers', value: 'Loud parties' }],
        updatedAt: '',
      },
    ]
    mockedGetProfileData.mockResolvedValue({ person, sections: sensitiveSections, tasks: [], gifts: [], giftHistory: [], settings: null })
    mockedGetScopeData.mockResolvedValue({ people: [person], circles })
    h.section = 's-1'

    render(<ProfilePage />)

    expect(await screen.findByRole('heading', { level: 2, name: 'Lena Marchetti' })).toBeInTheDocument()
    expect(screen.getByText('Loud parties')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '🔒 Hidden — tap to reveal' })).not.toBeInTheDocument()
  })

  // T8: getProfileData's tasks ride the same profileRes as person/sections — the page threads
  // them through to ProfileView, which renders them via ThreadsCard on the Threads & gifts tab.
  it('threads tasks through: with one open thread, the Threads & gifts tab shows its title', async () => {
    const user = userEvent.setup()
    const thread: TaskDoc = {
      $id: 't-1', personId: 'p-lena', listId: '', title: 'Send Lena the book link',
      desc: '', date: '', looseEnd: true, done: false, order: 0, updatedAt: '',
    }
    mockedGetProfileData.mockResolvedValue({ person, sections, tasks: [thread], gifts: [], giftHistory: [], settings: null })
    mockedGetScopeData.mockResolvedValue({ people: [person], circles })

    render(<ProfilePage />)

    expect(await screen.findByRole('heading', { level: 2, name: 'Lena Marchetti' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tabbed' }))
    await user.click(screen.getByRole('button', { name: 'Threads & gifts' }))

    expect(screen.getByText('Send Lena the book link')).toBeInTheDocument()
  })

  // T6: getProfileData's gifts/giftHistory ride the same profileRes as person/sections/tasks —
  // the page threads them through Loaded → ProfileView, which renders them via GiftsCard on the
  // Threads & gifts tab. Fails if the page dropped either field on the way from profileRes into
  // `setLoaded` or into <ProfileView>.
  it('threads gifts through: with one gift idea and one given entry, the Threads & gifts tab shows both titles', async () => {
    const user = userEvent.setup()
    const gift: GiftDoc = {
      $id: 'g-1', personId: 'p-lena', title: 'That ceramics book', occasion: '', sorted: false, order: 0, updatedAt: '',
    }
    const givenEntry: GiftHistoryDoc = {
      $id: 'h-1', personId: 'p-lena', title: 'A ceramics mug', givenAt: '2025-12-10', updatedAt: '',
    }
    mockedGetProfileData.mockResolvedValue({
      person, sections, tasks: [], gifts: [gift], giftHistory: [givenEntry], settings: null,
    })
    mockedGetScopeData.mockResolvedValue({ people: [person], circles })

    render(<ProfilePage />)

    expect(await screen.findByRole('heading', { level: 2, name: 'Lena Marchetti' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tabbed' }))
    await user.click(screen.getByRole('button', { name: 'Threads & gifts' }))

    expect(screen.getByText('That ceramics book')).toBeInTheDocument()
    expect(screen.getByText('A ceramics mug')).toBeInTheDocument()
  })

  // T9 (D-M14-25): the page used to hard-code `settings={{ hideSensitive: true }}` — a page that
  // keeps doing that still passes a `true`-only test, so both members of the pair are required
  // (D-M13-16): `hideSensitive: true` from a real row (this test) AND `hideSensitive: false` from
  // a real row (the next test), asserted as OBSERVABLE BEHAVIOUR — a sensitive section rendered
  // with vs. without the tap-to-reveal lock — never as a prop spy. `focusSectionId` is
  // deliberately NOT used here: it seeds the section straight into `revealedIds`, which would make
  // `hidden` false regardless of `settings.hideSensitive` and hide exactly the wiring under test.
  // The section starts closed (not index 0, not composite, title not in the always-open list), so
  // each test opens it by clicking its header first — same as a real user.
  function sensitiveSectionFixture(): SectionDoc[] {
    return [
      {
        $id: 's-1',
        personId: 'p-lena',
        title: 'Triggers',
        description: '',
        sensitive: true,
        order: 1,
        inputs: [{ type: 'text', label: 'Triggers', value: 'Loud parties' }],
        updatedAt: '',
      },
    ]
  }

  it('threads settings.hideSensitive: true through — a sensitive section stays behind tap-to-reveal', async () => {
    const user = userEvent.setup()
    mockedGetProfileData.mockResolvedValue({
      person, sections: sensitiveSectionFixture(), tasks: [], gifts: [], giftHistory: [],
      settings: settingsDoc({ hideSensitive: true }),
    })
    mockedGetScopeData.mockResolvedValue({ people: [person], circles })

    render(<ProfilePage />)
    expect(await screen.findByRole('heading', { level: 2, name: 'Lena Marchetti' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Triggers/ }))

    expect(screen.getByRole('button', { name: '🔒 Hidden — tap to reveal' })).toBeInTheDocument()
    expect(screen.queryByText('Loud parties')).not.toBeInTheDocument()
  })

  it('threads settings.hideSensitive: false through — the same sensitive section shows with no tap-to-reveal', async () => {
    const user = userEvent.setup()
    mockedGetProfileData.mockResolvedValue({
      person, sections: sensitiveSectionFixture(), tasks: [], gifts: [], giftHistory: [],
      settings: settingsDoc({ hideSensitive: false }),
    })
    mockedGetScopeData.mockResolvedValue({ people: [person], circles })

    render(<ProfilePage />)
    expect(await screen.findByRole('heading', { level: 2, name: 'Lena Marchetti' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Triggers/ }))

    expect(screen.getByText('Loud parties')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '🔒 Hidden — tap to reveal' })).not.toBeInTheDocument()
  })

  // D-M14-25: a missing settings row (`settings: null`) is not an error (the `SeedNotice` state
  // every other loader takes) — the page's fallback `loaded.settings ?? { hideSensitive: true }`
  // must be FAIL-CLOSED, i.e. behave exactly like the `hideSensitive: true` test above, not like
  // the `false` test. This is the third member of the pair D-M14-25 names explicitly.
  it('falls back to hideSensitive: true (fail-closed) when settings is null — no settings row yet', async () => {
    const user = userEvent.setup()
    mockedGetProfileData.mockResolvedValue({
      person, sections: sensitiveSectionFixture(), tasks: [], gifts: [], giftHistory: [],
      settings: null,
    })
    mockedGetScopeData.mockResolvedValue({ people: [person], circles })

    render(<ProfilePage />)
    expect(await screen.findByRole('heading', { level: 2, name: 'Lena Marchetti' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Triggers/ }))

    expect(screen.getByRole('button', { name: '🔒 Hidden — tap to reveal' })).toBeInTheDocument()
    expect(screen.queryByText('Loud parties')).not.toBeInTheDocument()
  })
  // M16.1 T5 review (F1). The brief's one named correctness requirement — "one person's cached
  // profile is never served for another" — lives in the CACHE KEYS this page passes at page.tsx:49
  // and :51, not in cache.ts. `src/data/cache.test.ts`'s hand-written 'profile:p1'/'profile:p2'
  // round trip cannot reach them: it proves `readCached` honours two distinct strings (already
  // proved by its 'map' cases) and says nothing about WHICH strings this page chooses. Nor could
  // anything else in this file bite — every loader here RESOLVES, and cacheRead only consults the
  // cache on a REJECT, so a collapsed key would return the fresh payload and stay green.
  //
  // Hence the shape below: load person A for real (which populates the cache under A's keys), then
  // load person B with the loader REJECTING, and assert B never wears A's face. Collapsing
  // page.tsx:49 to a shared `cacheRead('profile', …)` turns this test red by name.
  it("a rejected profile load for person B never serves person A's cached profile", async () => {
    // Ordering independence: earlier tests in this file cache their own persons, and the soft-nav
    // test above successfully loads 'p-nadia'. Start from an empty store so "cold miss" means it.
    await clearCache()
    const personA: PersonDoc = { ...person, $id: 'p-alpha', name: 'Alpha Person' }
    const sectionsA: SectionDoc[] = [
      {
        $id: 'sec-alpha',
        personId: 'p-alpha',
        title: 'Likes',
        description: '',
        sensitive: false,
        order: 1,
        inputs: [{ type: 'tags', label: 'Likes', value: ['AlphaOnlyTag'] }],
        updatedAt: '',
      },
    ]

    h.id = 'p-alpha'
    mockedGetProfileData.mockResolvedValue({ person: personA, sections: sectionsA, tasks: [], gifts: [], giftHistory: [], settings: null })
    mockedGetScopeData.mockResolvedValue({ people: [personA], circles })

    const { unmount } = render(<ProfilePage />)
    expect(await screen.findByRole('heading', { level: 2, name: 'Alpha Person' })).toBeInTheDocument()
    // Awaiting the render is also the write barrier: `loaded` is set in the continuation AFTER
    // cacheRead has awaited writeCached, so A's payload is committed to IndexedDB by this line.
    expect(screen.getByText('AlphaOnlyTag')).toBeInTheDocument()
    unmount()

    // Person B, offline. A REJECTED loader (transport failure) is the only path that reaches the
    // cache; a resolved {error} passes straight through and never falls back.
    h.id = 'p-beta'
    mockedGetProfileData.mockRejectedValue(new Error('network down'))

    render(<ProfilePage />)

    expect(await screen.findByRole('alert')).toHaveTextContent(OFFLINE_COLD_MISS)
    expect(screen.queryByRole('heading', { level: 2, name: 'Alpha Person' })).not.toBeInTheDocument()
    expect(screen.queryByText('AlphaOnlyTag')).not.toBeInTheDocument()
  })

  // The same requirement for the page's OTHER per-person key, page.tsx:51. A collapsed
  // `cacheRead('person-timeline', …)` cannot be caught by the test above (B's profile never
  // renders there), so this one lets B's profile load and rejects only the timeline: B's Timeline
  // tab must show its own empty state, not A's logged interaction.
  it("a rejected timeline load for person B never serves person A's cached timeline", async () => {
    await clearCache()
    const user = userEvent.setup()
    const personA: PersonDoc = { ...person, $id: 'p-alpha', name: 'Alpha Person' }
    const personB: PersonDoc = { ...person, $id: 'p-beta', name: 'Beta Person' }
    const alphaInteraction: InteractionDoc = {
      $id: 'i-alpha',
      personId: 'p-alpha',
      type: 'Call',
      note: 'AlphaOnlyNote',
      at: '2026-07-08T12:00:00.000Z',
      updatedAt: '',
    }

    h.id = 'p-alpha'
    mockedGetProfileData.mockResolvedValue({ person: personA, sections: [], tasks: [], gifts: [], giftHistory: [], settings: null })
    mockedGetScopeData.mockResolvedValue({ people: [personA, personB], circles })
    mockedGetPersonTimeline.mockResolvedValue({ interactions: [alphaInteraction] })

    const { unmount } = render(<ProfilePage />)
    expect(await screen.findByRole('heading', { level: 2, name: 'Alpha Person' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tabbed' }))
    await user.click(screen.getByRole('button', { name: 'Timeline' }))
    expect(screen.getByText('AlphaOnlyNote')).toBeInTheDocument()
    unmount()

    h.id = 'p-beta'
    mockedGetProfileData.mockResolvedValue({ person: personB, sections: [], tasks: [], gifts: [], giftHistory: [], settings: null })
    mockedGetPersonTimeline.mockRejectedValue(new Error('network down'))

    render(<ProfilePage />)
    expect(await screen.findByRole('heading', { level: 2, name: 'Beta Person' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tabbed' }))
    await user.click(screen.getByRole('button', { name: 'Timeline' }))

    // Positive half first, so the negative below cannot pass vacuously on a tab that never opened.
    expect(screen.getByText('Interactions you log will show up here.')).toBeInTheDocument()
    expect(screen.queryByText('AlphaOnlyNote')).not.toBeInTheDocument()
  })
})
