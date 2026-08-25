import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { SearchView, type SearchViewProps } from './SearchView'
import { CHIP_EVERYTHING, CHIP_NOTES } from '@/src/domain/search'
import { tokens } from '@/src/design/tokens'
import type { PersonDoc, SectionDoc, InteractionDoc, SettingsDoc, CircleDoc } from '@/src/data/schema'

// M13 T4 (D-M13-8/11/12/14/15/16, §14): SearchView's own oracle suite. `src/search/**` carries no
// coverage gate (systemic residual N9) — every assertion below is proven by a guard-breaking
// mutation, captured to
// /private/tmp/claude-501/-Users-akos/dce949ea-2436-49e6-92c8-f96b7e42c64c/scratchpad/m13/,
// restored by re-editing, not by coverage. D-M13-16's FIXTURE rule: any collection resolved by a
// key gets >=2 members with the assertion on the NON-FIRST one; any order/pass-through property
// gets an order-sensitive fixture.

function personFx(overrides: Partial<PersonDoc> = {}): PersonDoc {
  return {
    $id: 'p0', name: 'Person One', circleId: 'c0', city: '', country: '', hue: 100,
    cadence: { every: 2, unit: 'weeks' }, lastContactAt: '2026-01-01T12:00:00.000Z',
    addr: '', lat: null, lng: null, bday: '', tz: null, archived: false, snoozedUntil: '',
    updatedAt: '2026-01-01T12:00:00.000Z', ...overrides,
  }
}
function sectionFx(overrides: Partial<SectionDoc> = {}): SectionDoc {
  return {
    $id: 's0', personId: 'p0', title: 'Section', description: '', sensitive: false,
    order: 0, inputs: [], updatedAt: '2026-01-01T12:00:00.000Z', ...overrides,
  }
}
function logFx(overrides: Partial<InteractionDoc> = {}): InteractionDoc {
  return {
    $id: 'i0', personId: 'p0', type: 'Message', note: 'note', at: '2026-01-01T12:00:00.000Z',
    updatedAt: '2026-01-01T12:00:00.000Z', ...overrides,
  }
}
function settingsFx(hideSensitive: boolean): SettingsDoc {
  return {
    $id: 'set0', appLock: false, e2eSync: false, hideSensitive, ai: false, userTimezone: '',
    digestDay: 'Sunday', digestTime: '18:00', digestDates: true, digestOverdue: true,
    digestLife: true, digestThreads: true,
  }
}
// D-M13-16 fixture shape 1/2: >=2 circles, with ids that do NOT collide with personFx's default
// circleId ('c0') so every test that doesn't explicitly point a person at one of these keeps its
// prior "no circle resolves" behaviour. A test that WANTS a circle to resolve overrides circleId
// to 'circleFxB' (the non-first one) explicitly (Fix 1: `circles: []` in the SearchData memo).
function circleFx(overrides: Partial<CircleDoc> = {}): CircleDoc {
  return { $id: 'circleFxA', name: 'Circle Fx', order: 0, ...overrides }
}
function baseProps(overrides: Partial<SearchViewProps> = {}): SearchViewProps {
  return {
    people: [], sections: [], logs: [],
    circles: [circleFx({ $id: 'circleFxA', name: 'Circle Fx A', order: 0 }), circleFx({ $id: 'circleFxB', name: 'Circle Fx B', order: 1 })],
    settings: settingsFx(true),
    onOpenPerson: vi.fn(), ...overrides,
  }
}

function searchInput(): HTMLElement {
  return screen.getByPlaceholderText('Try “jazz”, “Prague”, “cilantro”…')
}

describe('SearchView — §14 copy and empty-query state', () => {
  it('renders the h1, subtitle and placeholder verbatim, and the empty-query hint with no rows', () => {
    render(<SearchView {...baseProps()} />)
    expect(screen.getByRole('heading', { name: 'Search' })).toBeInTheDocument()
    expect(
      screen.getByText('Free text across every person and section — “who was it that loves jazz?” · press / anywhere to jump here'),
    ).toBeInTheDocument()
    expect(searchInput()).toBeInTheDocument()
    expect(
      screen.getByText('Start typing — results update as you go. Sensitive sections stay out of results while hidden.'),
    ).toBeInTheDocument()
    expect(screen.queryAllByTestId('search-result-row')).toHaveLength(0)
    expect(screen.queryByText(/^\d+ results?/)).not.toBeInTheDocument()
  })
})

describe('SearchView — typing filters live, per keystroke', () => {
  it('a second keystroke produces DIFFERENT results than the first (not just "any" results)', () => {
    const tomas = personFx({ $id: 'p1', name: 'Tomas Rehak' })
    const lena = personFx({ $id: 'p2', name: 'Lena Novakova' })
    render(<SearchView {...baseProps({ people: [tomas, lena] })} />)

    fireEvent.change(searchInput(), { target: { value: 'tomas' } })
    expect(screen.getByText('Tomas Rehak')).toBeInTheDocument()
    expect(screen.queryByText('Lena Novakova')).not.toBeInTheDocument()

    fireEvent.change(searchInput(), { target: { value: 'lena' } })
    expect(screen.getByText('Lena Novakova')).toBeInTheDocument()
    expect(screen.queryByText('Tomas Rehak')).not.toBeInTheDocument()
  })
})

describe('SearchView — chips: active state and restriction (D-M13-11/12)', () => {
  // >=2 non-reserved chips (Habits, Likes) so the "Likes" click below is on the NON-FIRST
  // section-title chip (D-M13-16 fixture rule) — Habits sorts first (order 0), Likes second (order 1).
  function chipFixtureProps() {
    const p1 = personFx({ $id: 'p1', name: 'Lena' })
    const habits = sectionFx({
      $id: 'sHabits', personId: 'p1', title: 'Habits', order: 0,
      inputs: [{ type: 'tags', label: 'Habits', value: ['jazz walks'] }],
    })
    const likes = sectionFx({
      $id: 'sLikes', personId: 'p1', title: 'Likes', order: 1,
      inputs: [{ type: 'tags', label: 'Likes', value: ['jazz vinyl'] }],
    })
    const note = logFx({ $id: 'i1', personId: 'p1', note: 'talked about jazz all night', at: '2026-01-05T12:00:00.000Z' })
    return baseProps({ people: [p1], sections: [habits, likes], logs: [note] })
  }

  it('clicking a chip flips aria-pressed to that chip and off the others', () => {
    render(<SearchView {...chipFixtureProps()} />)
    const everything = screen.getByRole('button', { name: CHIP_EVERYTHING })
    const likes = screen.getByRole('button', { name: 'Likes' })
    expect(everything).toHaveAttribute('aria-pressed', 'true')
    expect(likes).toHaveAttribute('aria-pressed', 'false')

    fireEvent.click(likes)
    expect(likes).toHaveAttribute('aria-pressed', 'true')
    expect(everything).toHaveAttribute('aria-pressed', 'false')
  })

  it('renders the chips in chipRow order, not reversed (Fix 7)', () => {
    render(<SearchView {...chipFixtureProps()} />)
    // No query typed yet, so no result rows exist — every button on screen is a chip.
    const chipButtons = screen.getAllByRole('button')
    expect(chipButtons.map((b) => b.textContent)).toEqual([CHIP_EVERYTHING, 'Habits', 'Likes', CHIP_NOTES])
  })

  it('the Likes chip (a section-title chip) restricts results to ONLY that section\'s content', () => {
    render(<SearchView {...chipFixtureProps()} />)
    fireEvent.change(searchInput(), { target: { value: 'jazz' } })
    // Under Everything: both sections' rows + the note row all match "jazz".
    expect(screen.getAllByTestId('search-result-row')).toHaveLength(3)

    fireEvent.click(screen.getByRole('button', { name: 'Likes' }))
    const rows = screen.getAllByTestId('search-result-row')
    expect(rows).toHaveLength(1)
    expect(within(rows[0]).getByText('Likes')).toBeInTheDocument()
  })

  it('the Notes chip restricts results to note rows only', () => {
    render(<SearchView {...chipFixtureProps()} />)
    fireEvent.change(searchInput(), { target: { value: 'jazz' } })
    fireEvent.click(screen.getByRole('button', { name: CHIP_NOTES }))
    const rows = screen.getAllByTestId('search-result-row')
    expect(rows).toHaveLength(1)
    expect(within(rows[0]).getByText(/Meeting note ·/)).toBeInTheDocument()
  })
})

describe('SearchView — chip row hides/shows a sensitive title with hideSensitive (D-M13-11)', () => {
  function sensitiveProps(hideSensitive: boolean) {
    const p1 = personFx({ $id: 'p1', name: 'Priya' })
    const likes = sectionFx({ $id: 's1', personId: 'p1', title: 'Likes', order: 0, sensitive: false })
    const health = sectionFx({ $id: 's2', personId: 'p1', title: 'Health', order: 1, sensitive: true })
    return baseProps({ people: [p1], sections: [likes, health], settings: settingsFx(hideSensitive) })
  }

  it('excludes the sensitive title while hideSensitive is true', () => {
    render(<SearchView {...sensitiveProps(true)} />)
    expect(screen.getByRole('button', { name: 'Likes' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Health' })).not.toBeInTheDocument()
  })

  it('includes the sensitive title while hideSensitive is false — the OPPOSITE outcome', () => {
    render(<SearchView {...sensitiveProps(false)} />)
    expect(screen.getByRole('button', { name: 'Likes' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Health' })).toBeInTheDocument()
  })
})

describe('SearchView — clicking a result row (D-M13-16 fixture rule: click the SECOND row)', () => {
  it('calls onOpenPerson with the SECOND row\'s personId, not the first\'s', () => {
    const p1 = personFx({ $id: 'p1', name: 'Anna Ostrava', city: 'Ostrava' })
    const p2 = personFx({ $id: 'p2', name: 'Boris Ostrava', city: 'Ostrava' })
    const onOpenPerson = vi.fn()
    render(<SearchView {...baseProps({ people: [p1, p2], onOpenPerson })} />)
    fireEvent.change(searchInput(), { target: { value: 'ostrava' } })

    const rows = screen.getAllByTestId('search-result-row')
    expect(rows).toHaveLength(2)
    fireEvent.click(rows[1])
    expect(onOpenPerson).toHaveBeenCalledWith('p2')
    expect(onOpenPerson).not.toHaveBeenCalledWith('p1')
  })
})

describe('SearchView — result rows are real <button> elements (Fix 6)', () => {
  it('each result row is a <button>, not a <div> — Tab focus and Enter/Space depend on it', () => {
    const p1 = personFx({ $id: 'p1', name: 'Tomas Rehak' })
    render(<SearchView {...baseProps({ people: [p1] })} />)
    fireEvent.change(searchInput(), { target: { value: 'tomas' } })

    const rows = screen.getAllByTestId('search-result-row')
    expect(rows).toHaveLength(1)
    expect(rows[0].tagName).toBe('BUTTON')
    // The implicit role a <button> carries — a <div data-testid="..."> would fail this too, but
    // asserting the literal tag is what makes the failure unambiguous when it doesn't.
    expect(screen.getAllByRole('button', { name: /Tomas Rehak/ })).toHaveLength(1)
  })
})

describe('SearchView — a person\'s meeting notes: every log reaches the domain, not just the first (Fix 5)', () => {
  it("the SECOND note's own date badge renders — not just proof that SOME log arrived", () => {
    const p1 = personFx({ $id: 'p1', name: 'Nadia' })
    // Two logs, distinct `at` values (both pinned at midday UTC per N4), so `logs.slice(0, 1)`
    // inside the SearchData memo would silently drop the second one.
    const log1 = logFx({ $id: 'i1', personId: 'p1', note: 'catchup call one', at: '2026-02-01T12:00:00.000Z' })
    const log2 = logFx({ $id: 'i2', personId: 'p1', note: 'catchup call two', at: '2026-03-15T12:00:00.000Z' })
    render(<SearchView {...baseProps({ people: [p1], logs: [log1, log2] })} />)
    fireEvent.change(searchInput(), { target: { value: 'catchup' } })

    const rows = screen.getAllByTestId('search-result-row')
    expect(rows).toHaveLength(2)
    expect(within(rows[0]).getByText('Meeting note · Feb 1')).toBeInTheDocument()
    expect(within(rows[1]).getByText('Meeting note · Mar 15')).toBeInTheDocument()
  })
})

describe('SearchView — the count label and the cap (D-M13-14/16)', () => {
  it('shows all matches when <= cap, and caps rendering while the label reports the TRUE total when > cap', () => {
    // 13 matching people (> SEARCH_RESULT_CAP = 12) — an order-sensitive fixture (D-M13-16):
    // $ids ascending p1..p13 so array order and any accidental re-sort agree, but the count is
    // what actually exercises the cap.
    const many = Array.from({ length: 13 }, (_, i) => personFx({ $id: `p${i + 1}`, name: `Xander ${i + 1}` }))
    render(<SearchView {...baseProps({ people: many })} />)
    fireEvent.change(searchInput(), { target: { value: 'xander' } })

    expect(screen.getAllByTestId('search-result-row')).toHaveLength(12)
    expect(screen.getByText('13 results · showing first 12')).toBeInTheDocument()
  })

  it('shows the plain total (no truncation note) when results are within the cap', () => {
    const p1 = personFx({ $id: 'p1', name: 'Xander One' })
    const p2 = personFx({ $id: 'p2', name: 'Xander Two' })
    render(<SearchView {...baseProps({ people: [p1, p2] })} />)
    fireEvent.change(searchInput(), { target: { value: 'xander' } })
    expect(screen.getByText('2 results')).toBeInTheDocument()
  })
})

describe('SearchView — row fields come from the result, and members DIFFER in the asserted field (D-M13-16 fixture shape 2)', () => {
  // Two people, chosen so the two result rows differ in EVERY field under assertion — not just
  // in name (the T4 review's finding: "both rows had the same badge, the same city (hence the
  // same snippet), and hue was never asserted" survived the whole suite despite two rows and an
  // assertion on the second). personA produces the Person row (badge 'Person'); personB produces
  // a SECTION row (badge = the section's title) — different badge, different snippet by
  // construction, not by coincidence. hue and personId differ because they're different people.
  function rowFieldsProps() {
    const personA = personFx({ $id: 'pA', name: 'Alpha Ostrava', city: 'Ostrava', circleId: 'circleFxB', hue: 10 })
    const personB = personFx({ $id: 'pB', name: 'Beta Prague', city: 'Prague', circleId: 'c0', hue: 250 })
    const likes = sectionFx({
      $id: 'sLikes', personId: 'pB', title: 'Likes', order: 0,
      inputs: [{ type: 'tags', label: 'Tags', value: ['ostrava record store'] }],
    })
    return baseProps({ people: [personA, personB], sections: [likes] })
  }

  it('the FIRST row (Person) carries the {circle} · {city} snippet — Fix 1: circles must pass through', () => {
    render(<SearchView {...rowFieldsProps()} />)
    fireEvent.change(searchInput(), { target: { value: 'ostrava' } })
    const rows = screen.getAllByTestId('search-result-row')
    expect(rows).toHaveLength(2)
    const first = rows[0]
    expect(within(first).getByText('Alpha Ostrava')).toBeInTheDocument()
    expect(within(first).getByText('Person')).toBeInTheDocument()
    // Only true if `circles` (personA -> circleFxB -> 'Circle Fx B') actually reaches the domain
    // call. Under `circles: []` this would degrade to 'Ostrava' alone (D-M13-3/D-M10-16 §2).
    expect(within(first).getByText('Circle Fx B · Ostrava')).toBeInTheDocument()
  })

  it("the SECOND row's badge and snippet come from ITS OWN result, not results[0]'s (Fix 2/3)", () => {
    render(<SearchView {...rowFieldsProps()} />)
    fireEvent.change(searchInput(), { target: { value: 'ostrava' } })
    const rows = screen.getAllByTestId('search-result-row')
    expect(rows).toHaveLength(2)
    const second = rows[1]
    expect(within(second).getByText('Beta Prague')).toBeInTheDocument()
    // badge: the section's own title, NOT 'Person' (results[0].badge) — the two rows' badges
    // differ by construction, so `{results[0].badge}` is directly detectable here.
    expect(within(second).getByText('Likes')).toBeInTheDocument()
    expect(within(second).queryByText('Person')).not.toBeInTheDocument()
    // snippet: the matched tag content, NOT the first row's 'Circle Fx B · Ostrava'.
    expect(within(second).getByText('ostrava record store')).toBeInTheDocument()
    expect(within(second).queryByText('Circle Fx B · Ostrava')).not.toBeInTheDocument()
  })

  it("the SECOND row's avatar renders ITS OWN hue, not results[0]'s and not name-derived avatarHue (Fix 4)", () => {
    render(<SearchView {...rowFieldsProps()} />)
    fireEvent.change(searchInput(), { target: { value: 'ostrava' } })
    const rows = screen.getAllByTestId('search-result-row')
    expect(rows).toHaveLength(2)
    const secondAvatar = within(rows[1]).getByText('BP') // initials of 'Beta Prague', name-derived, not hue-derived
    const renderedGradient = (secondAvatar as HTMLElement).style.backgroundImage
    // Ask jsdom's OWN CSS engine what `tokens.avatarGradient(hue)` serializes to for a given hue
    // (jsdom normalizes hsl(...) to rgb(...) on assignment, so comparing against a literal
    // 'hsl(250,' substring is not reliable) — a scratch element run through the same parser is
    // the oracle, not a hand-derived rgb triple.
    function gradientFor(hue: number): string {
      const probe = document.createElement('div')
      probe.style.background = tokens.avatarGradient(hue)
      return probe.style.backgroundImage
    }
    // personB.hue = 250.
    expect(renderedGradient).toBe(gradientFor(250))
    // NOT results[0].hue (10) — kills `<Avatar name={r.name} size={40} hue={results[0].hue} />`.
    expect(renderedGradient).not.toBe(gradientFor(10))
    // NOT avatarHue('Beta Prague') (143) — the fallback used when `hue` is dropped entirely —
    // kills `<Avatar name={r.name} size={40} />` with `hue` omitted.
    expect(renderedGradient).not.toBe(gradientFor(143))
  })
})

describe('SearchView — the input is a controlled component (Fix 8, attempted)', () => {
  it('a re-render resyncs the DOM value to `query` state, proving `value={query}` is wired', () => {
    render(<SearchView {...baseProps()} />)
    const input = searchInput() as HTMLInputElement
    fireEvent.change(input, { target: { value: 'tomas' } })
    expect(input.value).toBe('tomas')

    // Bypass React entirely: write the native DOM value directly, with no event dispatched, so
    // React's own `query` state is untouched (still 'tomas'). A plain `fireEvent.change` cannot
    // discriminate controlled vs. uncontrolled (this file's methodology note) because it sets the
    // DOM value AND drives the onChange handler, so React's state and the DOM agree either way.
    input.value = 'hacked-outside-react'
    expect(input.value).toBe('hacked-outside-react') // sanity: the native write took effect

    // Force React to re-render this SAME mounted instance. A controlled `<input value={query}>`
    // resyncs the DOM's `.value` to the current state on every commit, regardless of whether any
    // prop actually changed (the standard React technique for verifying a controlled input). An
    // uncontrolled input (no `value` prop) has nothing to resync from and leaves the DOM alone.
    // Click the Notes chip: changes `chip` state (a real re-render), never touches `query`.
    fireEvent.click(screen.getByRole('button', { name: CHIP_NOTES }))
    expect(input.value).toBe('tomas')
  })
})

describe('SearchView — the crux (D-M13-15): a refetch re-derives results but leaves the typed query intact', () => {
  it('new people/logs props change the results AND the input keeps what the user typed', () => {
    const tomas = personFx({ $id: 'p1', name: 'Tomas Rehak' })
    const { rerender } = render(<SearchView {...baseProps({ people: [tomas] })} />)

    fireEvent.change(searchInput(), { target: { value: 'nina' } })
    expect(screen.queryAllByTestId('search-result-row')).toHaveLength(0)
    expect((searchInput() as HTMLInputElement).value).toBe('nina')

    // Simulate a logNonce refetch: fresh props arrive with a newly-added person.
    const nina = personFx({ $id: 'p2', name: 'Nina Kolarova' })
    rerender(<SearchView {...baseProps({ people: [tomas, nina] })} />)

    // Half 1: results re-derive from the new props.
    const rows = screen.getAllByTestId('search-result-row')
    expect(rows).toHaveLength(1)
    expect(within(rows[0]).getByText('Nina Kolarova')).toBeInTheDocument()
    // Half 2: the typed query was NOT reset by the refetch.
    expect((searchInput() as HTMLInputElement).value).toBe('nina')
  })
})
