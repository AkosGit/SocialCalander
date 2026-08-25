import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SearchView } from './SearchView'
import { demoPeopleInputs, demoSections, demoInteractionInputs } from '@/src/data/seed'
import type { PersonDoc, SectionDoc, InteractionDoc, CircleDoc, SettingsDoc } from '@/src/data/schema'

// M13 T5 (Rule #7 — the milestone's one required cross-task-boundary composition test): renders
// the REAL `SearchView` (T4) over data built from the REAL Appendix-B demo seed (`demoPeopleInputs`
// / `demoSections` / `demoInteractionInputs`, `src/data/seed.ts`) and drives it exactly the way the
// roadmap User Test does (M13 §"User Test"). Every PIECE is already proven in isolation
// (`src/domain/search.test.ts`'s 100%-gated unit suite, `SearchView`'s own T4 tests) — what none of
// those can prove is the WIRE: real demo people/sections/logs/circles/settings flowing through the
// real `chipRow`/`searchAll`/`resultCountLabel` (T2) and the real result rows (T4), end to end.
//
// `src/search/**` carries no coverage gate (systemic residual N9), so every oracle here is a real
// behavioural assertion — not coverage-chasing. This test MAY import the seed (D-M13-11's "T5 owes
// the real-seed chip rows" split); `src/domain/search.test.ts` may not (that suite pins the
// ORDERING PROPERTY with synthetic fixtures instead).
//
// N4: `now` is pinned at MIDDAY UTC. Every `PersonDoc.lastContactAt` / `InteractionDoc.at` this
// file derives is `now` minus a whole-day multiple (`intervalToDays` — days/weeks(7)/months(30) are
// all integers), so every derived timestamp lands on the same midday-UTC instant class and the
// local-calendar day `noteBadge` reads (D-M13-9) is zone-stable across any plausible runner TZ.
const NOW = new Date('2026-07-30T12:00:00.000Z')

// The four seed circles `demoPeopleInputs` requires by name (it throws if one is missing) —
// mirrors `src/domain/insights.test.ts`'s `SEED_CIRCLES` real-seed block exactly.
const SEED_CIRCLES: CircleDoc[] = [
  { $id: 'c-fam', name: 'Family', order: 0 },
  { $id: 'c-cf', name: 'Close Friends', order: 1 },
  { $id: 'c-work', name: 'Work', order: 2 },
  { $id: 'c-new', name: 'New People', order: 3 },
]

// Converts the real Appendix-B seed plan to full PersonDocs, resolving each `via` reference to the
// real `$id` of an earlier row in the same left-to-right pass — the same topological resolution
// `applyDemoSeed` performs (DEMO_ROWS order guarantees a referent precedes its referrer). Mirrors
// `src/domain/insights.test.ts`'s `seedPeopleFor` verbatim.
function seedPeople(): PersonDoc[] {
  const plans = demoPeopleInputs(SEED_CIRCLES, NOW)
  const byName = new Map<string, PersonDoc>()
  const people: PersonDoc[] = []
  for (const plan of plans) {
    const viaId = plan.via ? byName.get(plan.via.name)?.$id : undefined
    const doc: PersonDoc = {
      $id: `id-${plan.input.name}`,
      ...plan.input,
      viaId,
      met: plan.via?.met,
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    }
    byName.set(doc.name, doc)
    people.push(doc)
  }
  return people
}

// Converts `demoSections(now)`'s per-name plan into full SectionDocs, resolving `personId` via the
// same `byName` map the people pass above builds — mirrors `applyDemoSeed`'s own resolution.
function seedSections(people: PersonDoc[]): SectionDoc[] {
  const byName = new Map(people.map((p) => [p.name, p]))
  const sections: SectionDoc[] = []
  let i = 0
  for (const [name, plans] of Object.entries(demoSections(NOW))) {
    const personId = byName.get(name)?.$id
    if (!personId) throw new Error(`demoSections named "${name}", which is not in seedPeople()`)
    for (const plan of plans) {
      sections.push({ $id: `sec-${i++}`, personId, updatedAt: NOW.toISOString(), ...plan })
    }
  }
  return sections
}

function seedLogs(people: PersonDoc[]): InteractionDoc[] {
  return demoInteractionInputs(people, NOW).map((input, i) => ({
    $id: `log-${i}`, updatedAt: NOW.toISOString(), ...input,
  }))
}

const people = seedPeople()
const sections = seedSections(people)
const logs = seedLogs(people)

const SETTINGS_HIDDEN: SettingsDoc = {
  $id: 's1', appLock: true, e2eSync: true, hideSensitive: true, ai: false,
  userTimezone: 'UTC', digestDay: 'Sunday', digestTime: '18:00',
  digestDates: true, digestOverdue: true, digestLife: true, digestThreads: true,
}
const SETTINGS_REVEALED: SettingsDoc = { ...SETTINGS_HIDDEN, hideSensitive: false }

function renderSearch(settings: SettingsDoc, onOpenPerson: (personId: string) => void = () => {}) {
  return render(
    <SearchView
      people={people}
      sections={sections}
      logs={logs}
      circles={SEED_CIRCLES}
      settings={settings}
      onOpenPerson={onOpenPerson}
    />,
  )
}

function resultRows(): HTMLElement[] {
  return screen.queryAllByTestId('search-result-row')
}

describe('SearchView — end-to-end wire over the real demo seed (Rule #7 composition)', () => {
  // Steps 1-5 of the roadmap User Test, driven in one continuous session against one render — the
  // literal §"User Test" script: type jazz, then Prague, then the Notes chip + "move", then a
  // Triggers-only word with hiding on, then click a result.
  it('drives the roadmap User Test end to end (jazz -> Prague -> Notes/move -> hidden Triggers -> click-to-open)', async () => {
    const user = userEvent.setup()
    renderSearch(SETTINGS_HIDDEN)

    const input = screen.getByLabelText('Search')

    // Step 1: "jazz" -> exactly 2 rows, both Lena Marchetti, badges Likes then Hobbies (Likes is
    // her order:0 section, Hobbies her order:4 section — D-M13-7's ordering).
    await user.type(input, 'jazz')
    let rows = resultRows()
    expect(rows).toHaveLength(2)
    expect(within(rows[0]).getByText('Lena Marchetti')).toBeInTheDocument()
    expect(within(rows[0]).getByText('Likes')).toBeInTheDocument()
    expect(within(rows[1]).getByText('Lena Marchetti')).toBeInTheDocument()
    expect(within(rows[1]).getByText('Hobbies')).toBeInTheDocument()

    // Step 2: "Prague" -> exactly 1 row, Tomas Rehak, badge Person, snippet "Close Friends · Prague".
    await user.clear(input)
    await user.type(input, 'Prague')
    rows = resultRows()
    expect(rows).toHaveLength(1)
    expect(within(rows[0]).getByText('Tomas Rehak')).toBeInTheDocument()
    expect(within(rows[0]).getByText('Person')).toBeInTheDocument()
    expect(within(rows[0]).getByText('Close Friends · Prague')).toBeInTheDocument()

    // Step 3: click the Notes chip, type "move" -> only meeting-note rows, each badged
    // "Meeting note · {Mon} {D}".
    await user.click(screen.getByRole('button', { name: 'Notes' }))
    await user.clear(input)
    await user.type(input, 'move')
    // F5 (whole-branch sweep, LOW): steps 1/2/4 above already pin exact counts
    // (toHaveLength(2)/(1)/(0)); this step was the outlier, settling for `> 0`. Tightened to the
    // exact count on the real seed at this file's pinned NOW, plus D-M13-16 shape-2's "≥2 members,
    // differ in the field under assertion" discipline: badge dates must be asserted DISTINCT, not
    // merely present, or a mutant that renders every row with the same (e.g. first) badge date
    // would survive undetected.
    rows = resultRows()
    expect(rows).toHaveLength(4)
    const badgeDates = rows.map((row) => {
      const match = row.textContent?.match(/Meeting note · ([A-Z][a-z]{2} \d{1,2})/)
      expect(match).not.toBeNull()
      return match![1]
    })
    expect(new Set(badgeDates).size).toBe(badgeDates.length)

    // Step 4: back to Everything, a Triggers-only word (hideSensitive: true on this render) ->
    // zero rows for BOTH "Ferro" and "hospitalized" (Lena's Triggers section is the only place
    // either string appears anywhere in the seed).
    await user.click(screen.getByRole('button', { name: 'Everything' }))
    await user.clear(input)
    await user.type(input, 'Ferro')
    expect(resultRows()).toHaveLength(0)
    await user.clear(input)
    await user.type(input, 'hospitalized')
    expect(resultRows()).toHaveLength(0)

    // Step 5: re-run "Prague" (still on Everything) to confirm the click target still resolves to
    // exactly one row. No click happens in THIS test — clicking a result -> onOpenPerson(personId)
    // is asserted in the next, isolated test below, where the click target is unambiguous.
    await user.clear(input)
    await user.type(input, 'Prague')
    rows = resultRows()
    expect(rows).toHaveLength(1)
  })

  // T5 review Fix 5 (LOW): the sensitivity step above (Step 4) only exercises the HIDDEN side —
  // Ferro/hospitalized -> 0 rows with hideSensitive:true. A mutant making sensitive content NEVER
  // searchable (regardless of the toggle) survives that assertion alone. This is the two-sided
  // half: with hideSensitive:false, the same Triggers-only word must return >= 1 result.
  it('with hideSensitive:false, a Triggers-only word ("Ferro") returns at least one result', async () => {
    const user = userEvent.setup()
    renderSearch(SETTINGS_REVEALED)

    await user.type(screen.getByLabelText('Search'), 'Ferro')
    expect(resultRows().length).toBeGreaterThan(0)
  })

  it("clicking a result row calls onOpenPerson with that person's id (step 5, isolated so the click target is unambiguous)", async () => {
    const user = userEvent.setup()
    const clicked: string[] = []
    renderSearch(SETTINGS_HIDDEN, (id) => clicked.push(id))

    await user.type(screen.getByLabelText('Search'), 'Prague')
    const rows = resultRows()
    expect(rows).toHaveLength(1)
    await user.click(rows[0])

    expect(clicked).toEqual(['id-Tomas Rehak'])
  })

  // D-M13-11's owed assertion — "T5 owes this": the two REAL-SEED chip rows, asserted as the full
  // array in exact order. Never asserted anywhere else (search.test.ts pins only the synthetic
  // ORDERING PROPERTY, D-M13-11's split).
  it('chip row on the real seed with hideSensitive: true is exactly the 9-chip array in order (Triggers and Health absent)', () => {
    renderSearch(SETTINGS_HIDDEN)
    // At initial render the query is empty (`hasQuery` false), so no result rows exist yet — every
    // `button` on screen is a chip, and this reads their labels in DOM (= chipRow) order.
    expect(resultRows()).toHaveLength(0)
    const chipTexts = screen.getAllByRole('button').map((b) => b.textContent)
    expect(chipTexts).toEqual([
      'Everything', 'Likes', 'Dislikes', 'Habits', 'Hobbies', 'Key dates', 'Details', 'Personal Info', 'Notes',
    ])
  })

  it('chip row on the real seed with hideSensitive: false gains Triggers (after Dislikes) and Health (after Personal Info) -> 11 chips in order', () => {
    renderSearch(SETTINGS_REVEALED)
    expect(resultRows()).toHaveLength(0)
    const chipTexts = screen.getAllByRole('button').map((b) => b.textContent)
    expect(chipTexts).toEqual([
      'Everything', 'Likes', 'Dislikes', 'Triggers', 'Habits', 'Hobbies', 'Key dates', 'Details', 'Personal Info', 'Health', 'Notes',
    ])
  })
})
