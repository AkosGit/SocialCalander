import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Databases } from 'node-appwrite'
import { applySeed, applyDemoSeed, demoPeopleInputs, demoInteractionInputs, demoSections, ownerPermissions, seedNewUser, DEMO_NOTES } from './seed'
import { DB_ID, COLLECTIONS, INTERACTION_TYPES } from './schema'
import type {
  CircleDoc, PersonDoc, SectionDoc, SectionInput, InputType, CaptureNoteDoc, CaptureNoteCreate, FieldPair, TaskDoc, TaskCreate,
  InteractionDoc,
} from './schema'
import type { PersonInput } from './repositories/peopleRepo'
import { peopleRepo } from './repositories/peopleRepo'
import { sectionsRepo } from './repositories/sectionsRepo'
import type { SectionCreate } from './repositories/sectionsRepo'
import { captureNotesRepo } from './repositories/captureNotesRepo'
import { tasksRepo } from './repositories/tasksRepo'
import type { InteractionCreate } from './repositories/interactionsRepo'
import { interactionsRepo } from './repositories/interactionsRepo'
import { isOverdue } from '@/src/domain/cadence'
import { firstName, EVERYONE } from '@/src/domain/scope'
import { matchPerson, inboxScopeFilter } from '@/src/domain/capture'
import { isoLocalDate } from '@/src/domain/events'

describe('seedNewUser', () => {
  const plan = seedNewUser('user123', 'Europe/Vienna')
  it('creates the four default circles in order', () => {
    expect(plan.circles.map((c) => c.name)).toEqual(['Family', 'Close Friends', 'Work', 'New People'])
    expect(plan.circles.map((c) => c.order)).toEqual([0, 1, 2, 3])
  })
  it('creates the six starter templates with the two sensitive ones flagged', () => {
    expect(plan.templates.map((t) => t.title)).toEqual(['Likes', 'Dislikes', 'Triggers', 'Personal Info', 'Health', 'Hobbies'])
    expect(plan.templates.find((t) => t.title === 'Triggers')!.sensitive).toBe(true)
    expect(plan.templates.find((t) => t.title === 'Health')!.sensitive).toBe(true)
    expect(plan.templates.find((t) => t.title === 'Likes')!.sensitive).toBe(false)
  })
  it('creates one settings doc with the spec defaults', () => {
    expect(plan.settings).toMatchObject({
      appLock: true, e2eSync: true, hideSensitive: true, ai: false, userTimezone: 'Europe/Vienna',
      digestDay: 'Sunday', digestTime: '18:00',
    })
  })
  // M11 D-M11-4: a new account's stored settings row writes all four digest section toggles as
  // `true` explicitly, rather than relying on settingsRepo's `?? true` read default.
  it('creates the settings doc with all four digest section toggles true', () => {
    expect(plan.settings).toMatchObject({
      digestDates: true, digestOverdue: true, digestLife: true, digestThreads: true,
    })
  })
  it('defaults userTimezone to UTC when timezone is omitted', () => {
    expect(seedNewUser('u').settings.userTimezone).toBe('UTC')
  })
})

describe('ownerPermissions', () => {
  it('grants read/update/delete to that one user and nothing else', () => {
    expect(ownerPermissions('u42')).toEqual(['read("user:u42")', 'update("user:u42")', 'delete("user:u42")'])
  })
})

type CreateDocument = (
  databaseId: string, collectionId: string, documentId: string, data: object, permissions?: string[],
) => Promise<object>

describe('applySeed', () => {
  function fakeDatabases() {
    const createDocument = vi.fn<CreateDocument>(async () => ({}))
    return { createDocument, databases: { createDocument } as unknown as Databases }
  }

  it('writes the settings doc first, then the circles, then the templates', async () => {
    const { createDocument, databases } = fakeDatabases()
    await applySeed(databases, 'u42', seedNewUser('u42', 'Europe/Vienna'))

    expect(createDocument.mock.calls.map((c) => c[1])).toEqual([
      COLLECTIONS.settings,
      ...Array(4).fill(COLLECTIONS.circles),
      ...Array(6).fill(COLLECTIONS.sectionTemplates),
    ])
    expect(createDocument.mock.calls.every((c) => c[0] === DB_ID)).toBe(true)
    expect(createDocument.mock.calls.every((c) => JSON.stringify(c[4]) === JSON.stringify(ownerPermissions('u42')))).toBe(true)
  })

  it('serializes each template payload alongside its title', async () => {
    const { createDocument, databases } = fakeDatabases()
    const plan = seedNewUser('u42')
    await applySeed(databases, 'u42', plan)

    const triggers = createDocument.mock.calls.find((c) => c[1] === COLLECTIONS.sectionTemplates && (c[3] as { title: string }).title === 'Triggers')!
    expect(JSON.parse((triggers[3] as { payload: string }).payload)).toMatchObject({ title: 'Triggers', sensitive: true })
  })

  it('propagates a write failure so the caller can decide (signUp treats it as non-fatal)', async () => {
    const createDocument = vi.fn<CreateDocument>(async () => { throw new Error('Unknown attribute: "digestDay"') })
    await expect(applySeed({ createDocument } as unknown as Databases, 'u42', seedNewUser('u42')))
      .rejects.toThrow('digestDay')
  })
})

const FOUR_CIRCLES: CircleDoc[] = [
  { $id: 'c-fam', name: 'Family', order: 0 },
  { $id: 'c-cf', name: 'Close Friends', order: 1 },
  { $id: 'c-work', name: 'Work', order: 2 },
  { $id: 'c-new', name: 'New People', order: 3 },
]
const NOW = new Date('2026-07-24T00:00:00.000Z')

// M11 T1: the three demo capture notes' exact texts, hoisted so every describe block below that
// needs one (capture-notes pass, filed-note pass, threads pass) shares a single source instead of
// re-typing the literal.
const PRIYA_TEXT = 'Priya started at Loop Studio last week — ask how the new team is'
const TOMAS_TEXT = 'Tomas is training for the Prague half marathon in September'
const FELIX_TEXT = 'Felix moved to Loop Studio — congratulate him'

function circleNameFor(circles: CircleDoc[], id: string): string {
  return circles.find((c) => c.$id === id)!.name
}

describe('demoPeopleInputs', () => {
  const plans = demoPeopleInputs(FOUR_CIRCLES, NOW)

  it('returns exactly 9 demo people', () => {
    expect(plans).toHaveLength(9)
  })

  it('distributes people 2/3/3/1 across Family/Close Friends/Work/New People', () => {
    const counts = plans.reduce<Record<string, number>>((acc, p) => {
      const name = circleNameFor(FOUR_CIRCLES, p.input.circleId)
      acc[name] = (acc[name] ?? 0) + 1
      return acc
    }, {})
    expect(counts).toEqual({ Family: 2, 'Close Friends': 3, Work: 3, 'New People': 1 })
  })

  it("transcribes Lena Marchetti's Appendix-B fields exactly", () => {
    const lena = plans.find((p) => p.input.name === 'Lena Marchetti')!
    expect(lena.input).toMatchObject({
      city: 'Milan', country: 'Italy', hue: 248,
      cadence: { every: 2, unit: 'weeks' },
      lat: 45.464, lng: 9.212, bday: '1994-03-14', tz: 'Europe/Rome', addr: 'Viale Corsica 12, Milan',
    })
    expect(circleNameFor(FOUR_CIRCLES, lena.input.circleId)).toBe('Close Friends')
  })

  it('gives each addressed demo person their exact Appendix-B address string, character-exact for the two non-ASCII ones', () => {
    const byName = new Map(plans.map((p) => [p.input.name, p.input.addr]))
    expect(byName.get('Mira Kovan')).toBe('Grillparzergasse 4, Graz')
    expect(byName.get('Tomas Rehak')).toBe('Vinohradská 92, Prague')
    expect(byName.get('Felix Brandt')).toBe('Praterstraße 40, Vienna')
    expect(byName.get('Dario Kovan')).toBe('Boxhagener Str. 18, Berlin')
    expect(byName.get('Priya Nair')).toBe('Zieglergasse 25, Vienna')
    expect(byName.get('Nadia Osei')).toBe('Columbia Rd 7, London')
  })

  it("gives Sam Whitaker an empty address (he is the map's single unplaced person)", () => {
    const sam = plans.find((p) => p.input.name === 'Sam Whitaker')!
    expect(sam.input.addr).toBe('')
  })

  it('gives every person with non-null lat/lng a non-empty addr, and the only null-coordinate person the only empty addr', () => {
    for (const plan of plans) {
      const hasCoords = plan.input.lat != null && plan.input.lng != null
      expect(plan.input.addr !== '').toBe(hasCoords)
    }
  })

  it("transcribes Sam Whitaker's empty-address fields exactly", () => {
    const sam = plans.find((p) => p.input.name === 'Sam Whitaker')!
    expect(sam.input).toMatchObject({ city: '', country: '', bday: '', tz: null, lat: null, lng: null })
    expect(circleNameFor(FOUR_CIRCLES, sam.input.circleId)).toBe('New People')
  })

  it('computes lastContactAt as now minus the Appendix-B days-ago', () => {
    const dario = plans.find((p) => p.input.name === 'Dario Kovan')!
    expect(dario.input.lastContactAt).toBe(new Date(NOW.getTime() - 16 * 86_400_000).toISOString())
  })

  it('attaches via metadata only for Priya, Felix, and Sam, with the exact met strings', () => {
    const viaByName = new Map(plans.map((p) => [p.input.name, p.via]))
    expect(viaByName.get('Priya Nair')).toEqual({ name: 'Lena Marchetti', met: 'Ceramics class · 2021' })
    expect(viaByName.get('Felix Brandt')).toEqual({ name: 'Nadia Osei', met: 'Project kickoff · 2023' })
    expect(viaByName.get('Sam Whitaker')).toEqual({ name: 'Priya Nair', met: 'Design meetup · Jul 2026' })
    for (const name of ['Mira Kovan', 'Dario Kovan', 'Lena Marchetti', 'Tomas Rehak', 'Nadia Osei']) {
      expect(viaByName.get(name)).toBeUndefined()
    }
  })

  it('throws when a required circle is missing', () => {
    const withoutWork = FOUR_CIRCLES.filter((c) => c.name !== 'Work')
    expect(() => demoPeopleInputs(withoutWork, NOW)).toThrow('Demo seed needs the "Work" circle')
  })

  it('plans Priya Raman with every Appendix-B field, character-exact on her address, and no via', () => {
    const priya = plans.find((p) => p.input.name === 'Priya Raman')!
    expect(priya.input).toMatchObject({
      city: 'Vienna', country: 'Austria', hue: 96,
      cadence: { every: 1, unit: 'months' },
      lat: 48.199, lng: 16.349, bday: '1988-04-21', tz: 'Europe/Vienna', addr: 'Neubaugasse 9, Vienna',
    })
    expect(circleNameFor(FOUR_CIRCLES, priya.input.circleId)).toBe('Work')
    expect(priya.input.lastContactAt).toBe(new Date(NOW.getTime() - 8 * 86_400_000).toISOString())
    expect(priya.via).toBeUndefined()
  })

  it('plans two distinct Priyas sharing only a first name — the D15 no-guess picker fixture', () => {
    const priyaNair = plans.find((p) => p.input.name === 'Priya Nair')!
    const priyaRaman = plans.find((p) => p.input.name === 'Priya Raman')!
    expect(firstName(priyaNair.input.name)).toBe('Priya')
    expect(firstName(priyaRaman.input.name)).toBe('Priya')
    expect(priyaNair.input.name).not.toBe(priyaRaman.input.name)
    expect(circleNameFor(FOUR_CIRCLES, priyaNair.input.circleId)).toBe('Close Friends')
    expect(circleNameFor(FOUR_CIRCLES, priyaRaman.input.circleId)).toBe('Work')
  })
})

describe('demo seed × isOverdue cross-check', () => {
  it("matches Appendix B's overdue column for every demo person", () => {
    const plans = demoPeopleInputs(FOUR_CIRCLES, NOW)
    const overdueNames = ['Dario Kovan', 'Lena Marchetti', 'Tomas Rehak']
    for (const plan of plans) {
      const expected = overdueNames.includes(plan.input.name)
      expect(isOverdue(plan.input.lastContactAt, plan.input.cadence, NOW)).toBe(expected)
    }
  })
})

// Residual M9-T3-N1, narrowed (whole-branch review). That the D15 picker FIRES is already proven
// three times over (NoteCard's N-g, CaptureView's V-n, the composition test's C-a). What nothing
// proved is that the REAL seed data is what makes it reachable: `grep -c matchPerson
// src/data/seed.test.ts` was 0, so renaming Priya Raman — or flipping her `archived` — would
// silently un-reach D-M9-6 with every seed assertion still green. This is the file's own
// `demo seed × isOverdue cross-check` precedent, pointed at D15 instead of the overdue column.
describe('demo seed × matchPerson cross-check', () => {
  it("puts the real 9-person seed through matchPerson: 'Priya got a raise' is ambiguous across both Priyas, and every demo person is seeded non-archived and un-snoozed", () => {
    const plans = demoPeopleInputs(FOUR_CIRCLES, NOW)

    // matchPerson skips archived people (src/domain/capture.ts), so seeding `archived: true` would
    // make D15 unreachable for a human while leaving the count/field assertions above untouched.
    // The same hazard class applies to `snoozedUntil` (M11 G1, re-review): D-M11-5 makes a snooze
    // active only while `isoLocalDate(now) < snoozedUntil`, so only a value dated STRICTLY AFTER
    // the seed's `now` — not merely non-empty, and not even a value equal to today's own date —
    // would silently remove a demo person from the digest's ⏳ Falling behind card; a past date (or
    // today's date itself) leaves them in it. Nothing else in this suite pins `seed.ts`'s
    // `snoozedUntil: ''` literal.
    for (const plan of plans) {
      expect(plan.input.archived).toBe(false)
      expect(plan.input.snoozedUntil).toBe('')
    }

    const people = plans.map((p) => rawPersonFor(p.input.name, { archived: p.input.archived }))
    expect(matchPerson('Priya got a raise', people)).toEqual({
      kind: 'ambiguous', personIds: ['id-Priya Nair', 'id-Priya Raman'],
    })
    // …and a first name only one demo person carries still resolves to exactly that person, so the
    // ambiguity above is a property of the two Priyas rather than of this fixture at large.
    expect(matchPerson('Tomas is training again', people)).toEqual({
      kind: 'matched', personId: 'id-Tomas Rehak',
    })
  })
})

describe('demoSections', () => {
  const ALL_INPUT_TYPES: InputType[] = [
    'text', 'tags', 'bullets', 'fields', 'number', 'date', 'choice', 'toggle', 'rating', 'link', 'location',
  ]

  it("gives Lena exactly 7 sections, titled and ordered per Appendix B, with only Triggers sensitive", () => {
    const lena = demoSections(NOW)['Lena Marchetti']
    expect(lena.map((s) => s.title)).toEqual(['Likes', 'Dislikes', 'Triggers', 'Habits', 'Hobbies', 'Key dates', 'Details'])
    expect(lena.map((s) => s.order)).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(lena.map((s) => s.sensitive)).toEqual([false, false, true, false, false, false, false])
  })

  it("transcribes Lena's Details inputs exactly", () => {
    const details = demoSections(NOW)['Lena Marchetti'].find((s) => s.title === 'Details')!
    const coffee = details.inputs.find((i) => i.label === 'Coffee order')!
    expect(coffee).toMatchObject({ type: 'choice', value: 'Oat flat white', options: ['Oat flat white', 'Black', 'Cappuccino'] })
    expect((coffee as { options: string[] }).options).toContain((coffee as { value: string }).value)

    const closeness = details.inputs.find((i) => i.label === 'Closeness')!
    expect(closeness).toMatchObject({ type: 'rating', value: 5, max: 5 })

    const instagram = details.inputs.find((i) => i.label === 'Instagram')!
    expect(instagram).toMatchObject({ type: 'link', value: 'https://instagram.com/example', text: 'instagram.com/lena.ceramics' })

    const cafe = details.inputs.find((i) => i.label === 'Favourite café')!
    expect(cafe).toMatchObject({ type: 'location', value: { place: 'Bar Luce, Milan', lat: 45.4787, lng: 9.1737 } })
  })

  it("transcribes Lena's Key dates inputs exactly, zero-padded, still including the two original literals unchanged", () => {
    const keyDates = demoSections(NOW)['Lena Marchetti'].find((s) => s.title === 'Key dates')!
    const birthday = keyDates.inputs.find((i) => i.label === 'Birthday')!
    expect(birthday).toMatchObject({ type: 'date', value: '2026-03-14', recurring: true })
    const fair = keyDates.inputs.find((i) => i.label === 'Ceramics fair')!
    expect(fair).toMatchObject({ type: 'date', value: '2026-07-28', recurring: false })
    for (const input of keyDates.inputs) {
      expect((input as { value: string }).value).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    }
  })

  it('gives Nadia exactly 1 section (Key dates) with a zero-padded recurring nameday plus the new Flight to Lisbon date', () => {
    const nadia = demoSections(NOW)['Nadia Osei']
    expect(nadia).toHaveLength(1)
    expect(nadia[0].title).toBe('Key dates')
    expect(nadia[0].sensitive).toBe(false)
    const nameday = nadia[0].inputs.find((i) => i.label === 'Nameday')!
    expect(nameday).toEqual({ type: 'date', label: 'Nameday', value: '2026-07-25', recurring: true })
    expect(nadia[0].inputs.map((i) => i.label)).toEqual(['Nameday', 'Flight to Lisbon'])
    for (const input of nadia[0].inputs) {
      expect((input as { value: string }).value).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    }
  })

  it('gives every demo section an empty description', () => {
    for (const sections of Object.values(demoSections(NOW))) {
      for (const s of sections) expect(s.description).toBe('')
    }
  })

  it('uses only frozen InputTypes', () => {
    for (const sections of Object.values(demoSections(NOW))) {
      for (const s of sections) {
        for (const input of s.inputs) {
          expect(ALL_INPUT_TYPES).toContain(input.type)
        }
      }
    }
  })

  // M10 T0 (Reachability): Priya Nair had ZERO sections before this task, so the M10 demo had
  // nothing on her to fill — a blocker, not decoration. Why each value is what it is, so a later
  // reader does not "tidy" it away:
  // - `Employer` is empty and `Home city` is filled. M10 fills EMPTY fields only, so this one pair
  //   demonstrates both halves of that rule: the User Test checks Home city was left alone.
  // - `Health` is sensitive, so the User Test has a section that must never be proposed.
  // - Titles match the starter templates in `seedNewUser`'s `templates` array above (~L23-30), so
  //   the demo account looks like one a user could have built.
  it("gives Priya Nair a Personal Info section with Employer EMPTY and Home city filled, exactly (the M10 fill-target fixture)", () => {
    const priya = demoSections(NOW)['Priya Nair']
    const personalInfo = priya.find((s) => s.title === 'Personal Info')!
    expect(personalInfo.sensitive).toBe(false)
    expect(personalInfo.inputs).toEqual([
      { type: 'fields', label: 'Details', value: [{ k: 'Employer', v: '' }, { k: 'Home city', v: 'Vienna' }] },
    ])
  })

  // M10 T0 (Reachability step 7): Health must be sensitive so the User Test has a section that is
  // never proposed, in this or any note. M11 T1 adds a dated input to this same section (below) —
  // the flag itself must survive that addition, which is what this test (still) pins.
  it('gives Priya Nair a sensitive Health section, even after M11 T1 adds a dated input to it', () => {
    const priya = demoSections(NOW)['Priya Nair']
    const health = priya.find((s) => s.title === 'Health')!
    expect(health.sensitive).toBe(true)
  })

  // Review finding F3: `sectionsRepo.listByPerson` sorts on `Query.orderAsc('order')`, so duplicate
  // `order` values make Priya Nair's profile section order database-dependent — and the M10 User
  // Test names Personal Info as the fill target and Health as the sensitive exclusion, so their
  // relative order matters. Pinned explicitly, following Lena's precedent above, rather than left to
  // whatever order Object.entries/array position happens to produce.
  it('pins Priya Nair\'s section order: Personal Info before Health', () => {
    const priya = demoSections(NOW)['Priya Nair']
    expect(priya.map((s) => [s.title, s.order])).toEqual([['Personal Info', 0], ['Health', 1]])
  })

  // M11 T1 (D-M11-9, D-M10-2): Felix had ZERO sections before this task. His filed capture note's
  // proposal names this exact section/label/key (see `applyDemoSeed — filed note` below), so
  // `Employer` is seeded ALREADY holding the proposed value — unlike Priya's Personal Info above,
  // which seeds Employer EMPTY for an M10 User Test still waiting to fill it. A `state: 'filed'`
  // note is a record of a fill that already happened, not one pending.
  it("gives Felix Brandt one non-sensitive Personal Info section with Employer already 'Loop Studio' and Home city 'Vienna'", () => {
    const felix = demoSections(NOW)['Felix Brandt']
    expect(felix).toHaveLength(1)
    expect(felix[0].title).toBe('Personal Info')
    expect(felix[0].sensitive).toBe(false)
    expect(felix[0].inputs).toEqual([
      { type: 'fields', label: 'Details', value: [{ k: 'Employer', v: 'Loop Studio' }, { k: 'Home city', v: 'Vienna' }] },
    ])
  })

  // Oracle 1 (M11 T1 brief §4.1): the discriminating test for "computed from `now`, not hard-coded".
  // A test that only ever calls `demoSections` with one `now` cannot tell a computed date from a
  // literal — the exact defect that made 🎂 Dates empty by construction before this task — so this
  // calls it with two different `now` values and requires the four new dates to differ accordingly.
  // M15 T0 wave 5 (re-review NR-1): extended to a FOURTH accessor, `annualOf` (RE-2's sensitive
  // recurring date, added in the wave-3 fix). Before this extension, nothing in the repo pinned
  // that value's *derivation* — only the plusDays(2)…plusDays(5) band assertion above, which pins
  // wave 3's secondary constraint and cannot observe the primary one: reverting `plusDays(9)` to
  // the literal `'2026-11-12'` it replaced, or to `plusDays(111)` (which equals that same literal
  // at `NOW`), both left the full 11225-test suite green. Neither NOW (2026-07-24) nor otherNow
  // (2026-12-01) trips the wave-5 collision guard (`seed.ts`'s Annual check-up value), so both
  // sides of the comparison below are the plain `plusDays(9)` value. Mutation check: revert
  // `seed.ts`'s guarded value to `plusDays(111)` or to the literal `'2026-11-12'` and the `toBe`
  // assertions on `annualOf` go red.
  it('computes the four new dated inputs from the injected `now`, not from a hard-coded literal', () => {
    const otherNow = new Date(2026, 11, 1) // a `now` in a different month AND a different offset math
    const plusDaysFor = (base: Date, n: number) => isoLocalDate(new Date(base.getFullYear(), base.getMonth(), base.getDate() + n))

    const sectionsA = demoSections(NOW)
    const sectionsB = demoSections(otherNow)

    const galleryOf = (secs: ReturnType<typeof demoSections>) =>
      (secs['Lena Marchetti'].find((s) => s.title === 'Key dates')!.inputs.find((i) => i.label === 'Gallery opening') as { value: string }).value
    const specialistOf = (secs: ReturnType<typeof demoSections>) =>
      (secs['Priya Nair'].find((s) => s.title === 'Health')!.inputs.find((i) => i.label === 'Specialist appointment') as { value: string }).value
    const flightOf = (secs: ReturnType<typeof demoSections>) =>
      (secs['Nadia Osei'].find((s) => s.title === 'Key dates')!.inputs.find((i) => i.label === 'Flight to Lisbon') as { value: string }).value
    const annualOf = (secs: ReturnType<typeof demoSections>) =>
      (secs['Priya Nair'].find((s) => s.title === 'Health')!.inputs.find((i) => i.label === 'Annual check-up') as { value: string }).value

    expect(galleryOf(sectionsA)).toBe(plusDaysFor(NOW, 2))
    expect(galleryOf(sectionsB)).toBe(plusDaysFor(otherNow, 2))
    expect(galleryOf(sectionsA)).not.toBe(galleryOf(sectionsB))

    expect(specialistOf(sectionsA)).toBe(plusDaysFor(NOW, 4))
    expect(specialistOf(sectionsB)).toBe(plusDaysFor(otherNow, 4))
    expect(specialistOf(sectionsA)).not.toBe(specialistOf(sectionsB))

    expect(flightOf(sectionsA)).toBe(plusDaysFor(NOW, 5))
    expect(flightOf(sectionsB)).toBe(plusDaysFor(otherNow, 5))
    expect(flightOf(sectionsA)).not.toBe(flightOf(sectionsB))

    expect(annualOf(sectionsA)).toBe(plusDaysFor(NOW, 9))
    expect(annualOf(sectionsB)).toBe(plusDaysFor(otherNow, 9))
    expect(annualOf(sectionsA)).not.toBe(annualOf(sectionsB))
  })

  // Oracle 2 (M11 T1 brief §4.2): the exact offsets, AND the sensitive Health date sorting strictly
  // BETWEEN the two non-sensitive ones — not last. A regression that changes the sensitive offset
  // to anything outside (+2, +5) breaks the strict-between assertion even if the offset itself still
  // "looks like a date" (this is what mutation check 2, +4 → +9, is expected to trip).
  it('gives the three new dates the exact offsets +2/+4/+5, with the sensitive Health date sorting strictly between the two non-sensitive ones', () => {
    const sections = demoSections(NOW)
    const plusDays = (n: number) => isoLocalDate(new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() + n))

    const gallery = (sections['Lena Marchetti'].find((s) => s.title === 'Key dates')!.inputs.find((i) => i.label === 'Gallery opening') as { value: string }).value
    const specialist = (sections['Priya Nair'].find((s) => s.title === 'Health')!.inputs.find((i) => i.label === 'Specialist appointment') as { value: string }).value
    const flight = (sections['Nadia Osei'].find((s) => s.title === 'Key dates')!.inputs.find((i) => i.label === 'Flight to Lisbon') as { value: string }).value

    expect(gallery).toBe(plusDays(2))
    expect(specialist).toBe(plusDays(4))
    expect(flight).toBe(plusDays(5))
    expect(gallery < specialist).toBe(true)
    expect(specialist < flight).toBe(true)
  })

  // M15 T0 (RE-2, design spec Reachability, wave 1's correction): before this task, the only two
  // `recurring: true` inputs (Lena's Birthday `2026-03-14`, Nadia's Nameday `2026-07-25`) both
  // live in NON-sensitive sections, so the milestone's User Test step — "confirm a sensitive
  // section's birthday still appears on the calendar (dates exempt)" — could not be performed.
  // Identifies the section by `sensitive === true` (never a hard-coded title) and asserts on the
  // actual input, not merely a count: an oracle that only checked "Health now has N inputs" would
  // die to nothing. Mutation check: flip the new input's `recurring` back to `false` and this test
  // goes red (the filter finds zero); blank its label and the label assertion (review N5) goes
  // red; move its offset inside the `plusDays(2)…plusDays(5)` band (wave 3) and the band assertion
  // below goes red.
  //
  // Closing-review C-3: distinctness is derived from `demoSections` itself, not from two re-typed
  // literals — review N2's "derive from demoSections" lesson, swept from the location instance to
  // this date instance. A `not.toBe('2026-03-14')` / `not.toBe('2026-07-25')` pair only observes
  // those two exact strings: a THIRD, colliding, non-sensitive recurring date (or any other
  // colliding date value anywhere in the seed, sensitive or not) would pass silently. Mutation
  // check: add `{ type: 'date', label: 'Anniversary', value: plusDays(9), recurring: true }` to
  // Lena's non-sensitive Key dates and this test goes red on the `not.toContain` below.
  //
  // Final review F1: the "every OTHER date value" set below used to be built by
  // `i.label !== 'Annual check-up'` — a STRING comparison, not an identity check, so a colliding
  // date that happened to carry the same label (e.g. `{ type: 'date', label: 'Annual check-up',
  // value: plusDays(9), recurring: true }` added to Lena's non-sensitive Key dates — C-3's own
  // mutant with one word changed) removed ITSELF from the comparison set along with the real
  // sensitive input, and passed the full 11226-test suite. Fixed by excluding the sensitive input
  // by object identity (`i !== recurring`, the same reference `sensitiveRecurringDates[0]` was
  // destructured from) instead of by its label string — `recurring` and every element of
  // `sections`'s own inputs arrays are the SAME object references, so `!==` compares identity, not
  // a copy. Mutation check: re-add the same-labelled colliding date above and the `not.toContain`
  // below now goes red regardless of what label the mutant carries.
  it('gives a sensitive section a recurring date, distinct (by month-day) from every other date value demoSections emits', () => {
    const sections = demoSections(NOW)
    const sensitiveRecurringDates = Object.values(sections)
      .flat()
      .filter((s) => s.sensitive)
      .flatMap((s) => s.inputs)
      .filter((i): i is Extract<SectionInput, { type: 'date' }> => i.type === 'date' && i.recurring)

    expect(sensitiveRecurringDates).toHaveLength(1)
    const [recurring] = sensitiveRecurringDates
    expect(recurring.label).toBe('Annual check-up')
    expect(recurring.value).toMatch(/^\d{4}-\d{2}-\d{2}$/)

    // Every OTHER date value demoSections emits (any section, any sensitivity, recurring or not),
    // by month-day — matching events.ts's own recurring-match semantics (occursOn/evDate compare
    // month-day for a `recurring: true` input, which this one always is). Derived from the actual
    // seed output at this `now`, not re-typed, so it cannot go stale against a future edit.
    const otherDateMonthDays = Object.values(sections)
      .flat()
      .flatMap((s) => s.inputs)
      .filter((i): i is Extract<SectionInput, { type: 'date' }> => i.type === 'date' && i !== recurring)
      .map((i) => i.value.slice(5))
    expect(otherDateMonthDays).not.toContain(recurring.value.slice(5))

    // M15 T0 wave 3: the value must fall OUTSIDE the plusDays(2)…plusDays(5) band the
    // Lena/Priya/Nadia ordering invariant pins (seed.ts:352-360) — a value inside that band would
    // put a second sensitive date next to the "sorts strictly in the middle" fixture the
    // invariant depends on staying unambiguous. (B-3, second approval review, 2026-08-13: this
    // citation was `seed.ts:262-270` and was correct there when wave 3 wrote it, but T0's own
    // later diff — the dead-band guard comment fix wave 4 added just above the guard — pushed the
    // "sorts strictly BETWEEN" comment block down to its current location. Found and corrected
    // during the fix-wave-6 citation sweep the review's B-3 finding asked for; the review itself
    // did not catch this one.)
    const plusDays = (n: number) => isoLocalDate(new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() + n))
    const insideBand = recurring.value >= plusDays(2) && recurring.value <= plusDays(5)
    expect(insideBand).toBe(false)
  })

  // M15 T0 wave 5 (design spec CORRECTION LOG, re-review NR-3): the re-reviewer probed all 365
  // `now` values of 2026 (2026 is not a leap year — corrected 2026-08-12, closing-review C-5;
  // wave 5 originally miscounted it as 366) against the plusDays(9)-derived RE-2 value above and
  // measured it coincides with Lena's Birthday '2026-03-14' when `now` is 2026-03-05, and with
  // Nadia's Nameday '2026-07-25' when `now` is 2026-07-16 — two days a year where brief §4's
  // UNCONDITIONAL distinctness rule would otherwise go red with no code change (a time-bomb
  // flake, not a regression).
  //
  // M15 T0 wave 6 (closing-review C-1, C-2, C-6): three gaps in the wave-5 test itself, all fixed
  // here together because they share one loop:
  // - **C-1**: the wave-5 fix's *fallback* branch (the guard actually firing) was pinned only by
  //   a band assertion, never by its own derivation. Reverting the fallback to the literal
  //   `'2026-11-12'`, or to `plusDays(111)` (equal to that literal at `NOW`), both left the full
  //   suite green, because the extended "computed from `now`" oracle above only ever runs at `NOW`
  //   and `otherNow`, neither of which trips the guard. Fixed by asserting the EXACT stepped value
  //   (`toBe(plusDaysFromCollision(10))`) on every collision `now` below — a positive assertion,
  //   not just a band check.
  // - **C-2**: the guard's month-day semantics (`.slice(5)`, not full-ISO) — the entire reason
  //   wave 5 is year-proof — was unobserved. Swapping it for a full-date-literal comparison passed
  //   everything, and this test's own `not.toBe('2026-03-14')` could not have caught it from 2027
  //   onward, because both the `now` values and the assertions were hard-coded to 2026. Fixed by
  //   adding a 2027 collision `now` and asserting distinctness by month-day (`.slice(5)`) against
  //   demoSections' own emitted values, never by a full-date literal.
  // - **C-6**: the avoid-set (wave 5) covered only the two *recurring* literals, not the seed's
  //   whole date set — the closing review measured `now = 2026-07-19` colliding with Lena's
  //   non-recurring Ceramics fair (`2026-07-28`) instead. `seed.ts`'s guard (see the comment above
  //   `demoSections`'s `return`) now derives its avoid-set from every date value the function
  //   itself emits, so this is added as a third collision `now`.
  //
  // Final review F1: this loop's "every OTHER date value" set had the same by-label-string defect
  // as the single-`now` oracle above — `i.label !== 'Annual check-up'` excluded any input sharing
  // that exact label, not just the sensitive one. Fixed the same way: `i !== recurring`, comparing
  // object identity against `sensitiveRecurringDates[0]` (destructured here as `recurring`) rather
  // than a label string.
  //
  // Mutation check: revert seed.ts's guard to the wave-5 two-literal avoid-set and the `now =
  // 2026-07-19` iteration below goes red (C-6); swap `.slice(5)` for full-ISO literals in the
  // guard and the 2027 iterations below go red (C-2); revert the guard's stepped fallback to the
  // literal `'2026-11-12'` or to `plusDays(111)` and every iteration's `toBe` assertion goes red
  // (C-1); add a same-labelled colliding date to Lena's non-sensitive Key dates and the
  // `not.toContain` below goes red (F1).
  it('keeps the sensitive recurring date collision-free (by month-day, year-proof, whole-set) and pinned to the guard\'s own stepped derivation, on every now that would otherwise collide (wave 5/6)', () => {
    const collisionNows = [
      new Date(2026, 2, 5), // now = 2026-03-05 -> unguarded +9 = 2026-03-14 (Lena's Birthday)
      new Date(2026, 6, 16), // now = 2026-07-16 -> unguarded +9 = 2026-07-25 (Nadia's Nameday)
      new Date(2026, 6, 19), // now = 2026-07-19 -> unguarded +9 = 2026-07-28 (Lena's Ceramics fair, C-6)
      new Date(2027, 2, 5), // same month-day collision as the first, a DIFFERENT year (C-2: year-proof)
      new Date(2027, 6, 16), // same month-day collision as the second, a DIFFERENT year (C-2: year-proof)
    ]
    for (const collisionNow of collisionNows) {
      const sections = demoSections(collisionNow)
      const sensitiveRecurringDates = Object.values(sections)
        .flat()
        .filter((s) => s.sensitive)
        .flatMap((s) => s.inputs)
        .filter((i): i is Extract<SectionInput, { type: 'date' }> => i.type === 'date' && i.recurring)

      expect(sensitiveRecurringDates).toHaveLength(1)
      const [recurring] = sensitiveRecurringDates
      const value = recurring.value

      // C-2/C-6: every OTHER date value demoSections emits at THIS collision `now`, compared by
      // month-day (year-proof) rather than by a hard-coded 2026 literal, and derived from the
      // actual seed output rather than re-typed.
      const otherDateMonthDays = Object.values(sections)
        .flat()
        .flatMap((s) => s.inputs)
        .filter((i): i is Extract<SectionInput, { type: 'date' }> => i.type === 'date' && i !== recurring)
        .map((i) => i.value.slice(5))
      expect(otherDateMonthDays).not.toContain(value.slice(5))

      // C-1: pins the guard's fallback branch to its OWN derivation (the +10 step), not merely to
      // its band. `plusDaysFromCollision` mirrors the seed's own `plusDays`, anchored to this
      // iteration's `collisionNow` rather than to the fixed `NOW` (the band assertion above already
      // does this for the offset check; this is the same anchoring applied to an equality check).
      const plusDaysFromCollision = (n: number) =>
        isoLocalDate(new Date(collisionNow.getFullYear(), collisionNow.getMonth(), collisionNow.getDate() + n))
      expect(value).toBe(plusDaysFromCollision(10))

      // Wave 5's own ruling, unchanged: "the collision guard must not push the value into that
      // band" (plusDays(2)…plusDays(5)). Every OTHER band check in this file runs against the
      // fixed NOW, which never trips the guard, so without this the guard's fallback offset could
      // satisfy distinctness while landing back inside the band on exactly the `now` values that
      // trigger it, and nothing else in the suite would notice.
      const collisionInsideBand = value >= plusDaysFromCollision(2) && value <= plusDaysFromCollision(5)
      expect(collisionInsideBand).toBe(false)
    }
  })

  // Originally M15 T0 (RE-4, D-M15-5); rescued into M16.0a when M15 was cancelled — the fix it
  // exists to make observable is now M17.1's, not M15 T5's. `placePins` (src/domain/map.ts:90-105)
  // reads every section's `location` input server-side with no sensitivity check of any kind.
  // Before this fixture the seed's only `location` input was Lena's Favourite café, in a
  // non-sensitive section, so neither the unfixed behaviour nor any fix for it was observable on
  // the demo vault. `placePins` skips a location whose `lat`/`lng` are null (map.ts:101), so both
  // coordinates must be non-null here or the fixture is untestable for that purpose by
  // construction. Mutation check: null out either coordinate and this test goes red; revert the
  // place string OR either coordinate to Lena's Favourite café's own and the matching distinctness
  // assertion goes red; blank the label and the label assertion (review N5) goes red. Lena's
  // Favourite café is read from `demoSections` itself (review N2), not re-typed as a literal, and
  // (re-review NR-2) looked up with the same `type === 'location'` type predicate the
  // `sensitiveLocations` filter above already uses, with a trailing `!` — so if a future edit
  // changes her café to a different arm, this throws a TypeError on `.value` instead of silently
  // comparing `location.value.place/lat/lng` against `undefined` (which a bare `as` cast, being
  // erased at runtime, could not have caught: NR-2 measured that mutating her café to a `text` arm
  // while colliding Priya's clinic with her exact place/lat/lng left this oracle green).
  it('gives a sensitive section a location input with both coordinates non-null, distinct from the non-sensitive one', () => {
    const allSections = demoSections(NOW)
    const sensitiveLocations = Object.values(allSections)
      .flat()
      .filter((s) => s.sensitive)
      .flatMap((s) => s.inputs)
      .filter((i): i is Extract<SectionInput, { type: 'location' }> => i.type === 'location')
    const lenaCafe = (
      allSections['Lena Marchetti'].find((s) => s.title === 'Details')!.inputs
        .find((i): i is Extract<SectionInput, { type: 'location' }> => i.type === 'location' && i.label === 'Favourite café')
    )!.value

    expect(sensitiveLocations).toHaveLength(1)
    const [location] = sensitiveLocations
    expect(location.label).toBe('Clinic')
    expect(location.value.lat).not.toBeNull()
    expect(location.value.lng).not.toBeNull()
    // Final review F3: C-4's `-0` sweep covered the fixture builder's five numeric fields
    // (`sectionInputFixtures.test.ts`) and never crossed the file boundary to the seed's OWN
    // `location` arm, which is the real `SectionDoc` T3/T10 will actually run an encrypt/decrypt
    // pass over. `not.toBeNull()` alone lets `-0` through (`Object.is(-0, null)` is `false`), and
    // `JSON.parse(JSON.stringify(-0))` is `0`, while `expect(0).toBe(-0)` FAILS under Object.is —
    // so a `-0` clinic coordinate would hand T3 a phantom round-trip failure on a CORRECT
    // implementation. Mutation check: set either coordinate to `-0` and one of the two lines below
    // goes red.
    expect(location.value.lat).not.toBe(0)
    expect(location.value.lat).not.toBe(-0)
    expect(location.value.lng).not.toBe(0)
    expect(location.value.lng).not.toBe(-0)
    expect(location.value.place).not.toBe('')
    expect(location.value.place).not.toBe(lenaCafe.place)
    expect(location.value.lat).not.toBe(lenaCafe.lat)
    expect(location.value.lng).not.toBe(lenaCafe.lng)
  })
})

vi.mock('./repositories/peopleRepo', () => ({ peopleRepo: { list: vi.fn(), create: vi.fn() } }))
vi.mock('./repositories/sectionsRepo', () => ({ sectionsRepo: { listByPerson: vi.fn(), create: vi.fn() } }))
vi.mock('./repositories/captureNotesRepo', () => ({ captureNotesRepo: { listAll: vi.fn(), create: vi.fn() } }))
vi.mock('./repositories/tasksRepo', () => ({ tasksRepo: { listAll: vi.fn(), create: vi.fn() } }))
vi.mock('./repositories/interactionsRepo', () => ({ interactionsRepo: { listAll: vi.fn(), create: vi.fn() } }))

function rawPersonFor(name: string, overrides: Partial<PersonDoc> = {}): PersonDoc {
  return {
    $id: `id-${name}`, name, circleId: 'c-x', city: '', country: '', hue: 0,
    cadence: { every: 2, unit: 'weeks' }, lastContactAt: NOW.toISOString(), addr: '',
    lat: null, lng: null, bday: '', tz: null, archived: false, snoozedUntil: '',
    updatedAt: NOW.toISOString(),
    ...overrides,
  }
}

function rawSectionFor(section: SectionCreate): SectionDoc {
  return { $id: `sec-${section.personId}-${section.order}`, updatedAt: NOW.toISOString(), ...section }
}

function rawCaptureNoteFor(note: CaptureNoteCreate): CaptureNoteDoc {
  return { $id: `note-${note.personId}-${note.capturedAt}`, updatedAt: NOW.toISOString(), ...note }
}

function rawTaskFor(input: TaskCreate): TaskDoc {
  return { $id: `task-${input.personId}-${input.title}`, updatedAt: NOW.toISOString(), ...input }
}

function rawInteractionFor(input: InteractionCreate): InteractionDoc {
  return { $id: `int-${input.personId}-${input.at}`, updatedAt: NOW.toISOString(), ...input }
}

// M12 T1 (D-M12-11): the reachability blocker. `applyDemoSeed` wrote ZERO interactions before this
// task, so four Insights surfaces (Interactions-this-month, Logging-streak, Balance-across-circles,
// and every cadence row's "Actual…" detail) were empty by construction on a fresh seed. This suite
// asserts the design spec's five-point contract directly on the pure planner's output, fed the REAL
// 9-person seed (via `demoPeopleInputs` converted to `PersonDoc`s) so the counts below are exactly
// what a fresh demo account gets — not a synthetic fixture that could hide a degenerate algorithm.
describe('demoInteractionInputs (T1, D-M12-11)', () => {
  // Converts the real Appendix-B seed to PersonDocs, preserving exactly the fields the planner
  // reads (circleId, cadence, lastContactAt, archived) via rawPersonFor's override mechanism.
  function demoPeopleAsPersonDocs(now: Date): PersonDoc[] {
    return demoPeopleInputs(FOUR_CIRCLES, now).map((plan) => rawPersonFor(plan.input.name, {
      circleId: plan.input.circleId,
      cadence: plan.input.cadence,
      lastContactAt: plan.input.lastContactAt,
      archived: plan.input.archived,
    }))
  }

  const people = demoPeopleAsPersonDocs(NOW)
  const inputs = demoInteractionInputs(people, NOW)
  const byId = new Map(people.map((p) => [p.$id, p]))

  // Oracle 1 (coherence): mutation check — change `at = last - k*intervalMs` to
  // `at = last - (k+1)*intervalMs` (an off-by-one anchor shift) and this is the test that goes red,
  // because k=0 would then land one interval BEFORE lastContactAt instead of exactly on it.
  it('1. coherence: the most recent interaction lands exactly on each person\'s lastContactAt', () => {
    for (const person of people) {
      const times = inputs.filter((i) => i.personId === person.$id).map((i) => new Date(i.at).getTime())
      expect(times.length).toBeGreaterThan(0)
      const maxAt = Math.max(...times)
      expect(new Date(maxAt).toISOString()).toBe(person.lastContactAt)
    }
  })

  // Oracle 2: mutation check — cap the k-loop at k<1 (one interaction per person only) and this is
  // the test that goes red; every real seed person needs >=2 for `actualCadence` to read a value.
  it('2. gives every non-archived person at least two interactions', () => {
    for (const person of people) {
      const count = inputs.filter((i) => i.personId === person.$id).length
      expect(count).toBeGreaterThanOrEqual(2)
    }
  })

  // Oracle 3: mutation check — widen (or remove) the 90-day cutoff (e.g. to 900 days) and this is
  // the test that goes red, because Tomas Rehak's and Priya Raman's k=3 entries would then land
  // well outside the balance window that `balance(logs, …)` (T2) reads.
  it('3. keeps every interaction within the 90-day balance window [now-90d, now]', () => {
    const windowStart = NOW.getTime() - 90 * 86_400_000
    for (const input of inputs) {
      const at = new Date(input.at).getTime()
      expect(at).toBeGreaterThanOrEqual(windowStart)
      expect(at).toBeLessThanOrEqual(NOW.getTime())
    }
  })

  // Oracle 4 (circle imbalance): the exact per-circle totals for the real seed, derived from each
  // person's cadence + lastContactAt + the 90-day cap (Mira 4, Dario 4, Lena 4, Tomas 2, Nadia 3,
  // Priya Nair 4, Felix 3, Sam 4, Priya Raman 3 => Family 8, Close Friends 10, Work 9, New People 4).
  // Mutation check — degenerate the algorithm to a flat per-person count (e.g. always emit exactly
  // 3) and this is the test that goes red: the exact totals stop matching, since a flat count could
  // never reproduce Family=8/CF=10/Work=9/NP=4 (it would give 6/9/9/3 or similar for a fixed 3).
  it('4. produces a circle imbalance over the 90-day window matching the real seed (Close Friends 10 / Work 9 / Family 8 / New People 4)', () => {
    const counts: Record<string, number> = {}
    for (const input of inputs) {
      const name = circleNameFor(FOUR_CIRCLES, byId.get(input.personId)!.circleId)
      counts[name] = (counts[name] ?? 0) + 1
    }
    expect(counts).toEqual({ 'Close Friends': 10, Work: 9, Family: 8, 'New People': 4 })
    const values = Object.values(counts)
    expect(Math.max(...values)).toBeGreaterThanOrEqual(2 * Math.min(...values))
  })

  // Oracle 5 (streak precondition): mutation check — cap the k-loop at k<3 (drop the 4th
  // interaction) and this is the test that goes red, because Mira Kovan's k=3 entry (27 days ago)
  // is the ONLY interaction landing in the j=3 window [now-28d, now-21d) across the whole seed.
  it('5. logs at least one interaction in each of the four most recent rolling 7-day windows (logging-streak precondition)', () => {
    for (let j = 0; j < 4; j++) {
      const windowEnd = NOW.getTime() - 7 * j * 86_400_000
      const windowStart = NOW.getTime() - 7 * (j + 1) * 86_400_000
      const hasOne = inputs.some((i) => {
        const at = new Date(i.at).getTime()
        return at > windowStart && at <= windowEnd
      })
      expect(hasOne).toBe(true)
    }
  })

  it('gives every interaction a non-empty note and a valid INTERACTION_TYPES member', () => {
    for (const input of inputs) {
      expect(input.note.length).toBeGreaterThan(0)
      expect(INTERACTION_TYPES).toContain(input.type)
    }
  })

  it('skips archived people entirely', () => {
    const archivedPerson = rawPersonFor('Archived Someone', {
      archived: true, cadence: { every: 1, unit: 'weeks' }, lastContactAt: NOW.toISOString(),
    })
    expect(demoInteractionInputs([archivedPerson], NOW)).toEqual([])
  })

  it('is deterministic: identical people + now produce identical output (no Math.random/Date.now drift)', () => {
    const again = demoInteractionInputs(demoPeopleAsPersonDocs(NOW), NOW)
    expect(again).toEqual(inputs)
  })

  it('computes every `at` from the injected `now`, not a hard-coded absolute date', () => {
    const otherNow = new Date(2026, 11, 1)
    const otherInputs = demoInteractionInputs(demoPeopleAsPersonDocs(otherNow), otherNow)
    // Same shape (every person still gets >=2, still coherent), but the actual timestamps differ.
    expect(otherInputs.length).toBeGreaterThan(0)
    expect(otherInputs.map((i) => i.at)).not.toEqual(inputs.map((i) => i.at))
  })

  // D-M13-18 invariant 5: 7 (DEMO_NOTES.length) > 4 (max interactions per person) and `k` increments
  // the same modulo as `type`, so no person should ever see the same note text twice. Mutation check
  // — drop the `+ k` from the note's modulo (use `personIndex` alone) and this is the test that goes
  // red, because every one of that person's interactions would then repeat the same note.
  // Named without a leading "5." (unlike the M12 oracle above) so `vitest -t "5"` does not match both.
  it("D-M13-18 invariant 5: every interaction of a given person carries a distinct note", () => {
    for (const person of people) {
      const notes = inputs.filter((i) => i.personId === person.$id).map((i) => i.note)
      expect(new Set(notes).size).toBe(notes.length)
    }
  })

  // Reachability oracle (D-M13-18 / REACHABILITY): the assertion that would have caught the Notes-chip
  // blocker directly. Mutation check — revert the note selection to the old fixed `'Caught up.'`
  // constant and this is the test that goes red, because no seeded interaction would then contain
  // "move".
  it('reachability oracle: the real seed emits at least one interaction whose note contains "move"', () => {
    expect(inputs.some((i) => /move/i.test(i.note))).toBe(true)
  })
})

// D-M13-18 (T0): DEMO_NOTES itself, tested independently of the wiring above so each invariant has
// its own failure signature.
describe('DEMO_NOTES (T0, D-M13-18)', () => {
  // Real DEMO_ROWS first names, derived from the actual planner output (not re-typed) so this stays
  // coupled to the real 9-person seed rather than a stale hard-coded list.
  const demoFirstNames = demoPeopleInputs(FOUR_CIRCLES, NOW).map((p) => p.input.name.split(' ')[0])

  // Invariant 1. Mutation check — make two entries identical (e.g. copy entry 0 over entry 1) and
  // this is the test that goes red on the distinctness assertion.
  it('1. every entry is non-empty and distinct', () => {
    expect(DEMO_NOTES.length).toBeGreaterThan(0)
    for (const note of DEMO_NOTES) expect(note.length).toBeGreaterThan(0)
    expect(new Set(DEMO_NOTES).size).toBe(DEMO_NOTES.length)
  })

  // Invariant 2. Mutation check — add "move" into a second entry and this is the test that goes red
  // (count becomes 2, not 1).
  it('2. exactly one entry contains "move", case-insensitively (the User-Test word)', () => {
    const matches = DEMO_NOTES.filter((note) => /move/i.test(note))
    expect(matches.length).toBe(1)
  })

  // Invariant 3. Mutation check — shorten the one entry over 90 chars below the threshold and this is
  // the test that goes red (count becomes 0).
  it('3. exactly one entry is longer than 90 characters (D-M13-8 snippet ellipsis)', () => {
    const long = DEMO_NOTES.filter((note) => note.length > 90)
    expect(long.length).toBe(1)
  })

  // Invariant 4. Mutation check — insert a DEMO_ROWS first name (e.g. "Lena") into an entry and this
  // is the test that goes red.
  it('4. no entry names a DEMO_ROWS person or contains a date', () => {
    for (const note of DEMO_NOTES) {
      for (const first of demoFirstNames) {
        expect(note.includes(first)).toBe(false)
      }
      expect(/\d/.test(note)).toBe(false)
    }
  })

  // Invariant 6 (D-M13-18, corrected 2026-08-03): DEMO_NOTES is pinned to exactly 7 entries — 6 was
  // INTERACTION_TYPES.length, which made the identical `(personIndex + k) % length` index expression
  // perfectly correlate `note` with `type` forever. 7 is coprime with 6, decorrelating the cycles.
  // Mutation check — drop the 7th entry (or add an 8th) and this is the test that goes red.
  it('6. DEMO_NOTES has exactly 7 entries', () => {
    expect(DEMO_NOTES).toHaveLength(7)
  })

  // Invariant 6, `as const` half (D-M13-18: "pinned at COMPILE time ... a runtime test cannot see
  // it"). `DEMO_NOTES.push` type-checks only if `as const` is absent (an `as const` array's type is
  // a readonly tuple, which has no `push`), so `@ts-expect-error` on the call below only compiles
  // while `as const` is present; remove `as const` and the directive becomes an "unused
  // '@ts-expect-error' directive" `tsc` error — DoD gate 2 (`npx tsc --noEmit`, zero lines) then
  // fails. The mutating call is wrapped in a function that is referenced but never INVOKED, so this
  // stays a pure type-level check: `as const` does not stop `Array.prototype.push` from actually
  // running at runtime (it is compile-time `readonly`, not `Object.freeze`), and DEMO_NOTES is the
  // real shared module export every other test in this file reads — actually calling `.push` here
  // would corrupt it for them.
  it("6b. compile-time pin: DEMO_NOTES stays `as const` (a `.push` call must not type-check)", () => {
    function mutateDemoNotes(): void {
      // @ts-expect-error DEMO_NOTES is `as const` (readonly) — `.push` must not type-check while it stays readonly.
      DEMO_NOTES.push('x')
    }
    void mutateDemoNotes
  })

  // Invariant 7 (D-M13-18, added after T0's RE-review): `type` is drawn from INTERACTION_TYPES
  // independently of `note` (same `(personIndex + k) % length` shape, different arrays, different
  // lengths) — no length choice can make the two cycles agree, so the only fix is that no phrase
  // asserts a channel at all. Curated list, matched case-insensitively, one entry per channel a
  // phrase could plausibly assert: 'call'/'called' (phone — also the literal INTERACTION_TYPES
  // value 'Call'), 'video' (video call — also the literal value 'Video'), 'letter' (post — also the
  // literal value 'Letter'), 'dinner'/'lunch'/'coffee' (in-person meal settings), 'ran into'/'met '
  // (in-person chance/planned encounters — trailing space on 'met ' so it doesn't match inside a
  // word like "committee"), 'office' (in-person work location), 'wrote'/'texted' (written/message
  // channels). Mutation check below proves this list actually discriminates rather than trivially
  // passing.
  const MODALITY_WORDS = [
    'call', 'called', 'dinner', 'lunch', 'coffee', 'ran into', 'met ', 'office', 'wrote', 'texted',
    'letter', 'visited', 'video',
  ]

  it('7. no phrase asserts a communication modality (channel-neutral)', () => {
    for (const note of DEMO_NOTES) {
      for (const word of MODALITY_WORDS) {
        expect(note.toLowerCase().includes(word)).toBe(false)
      }
    }
  })
})

describe('applyDemoSeed', () => {
  const mockedList = vi.mocked(peopleRepo.list)
  const mockedCreate = vi.mocked(peopleRepo.create)
  const mockedListByPerson = vi.mocked(sectionsRepo.listByPerson)
  const mockedSectionCreate = vi.mocked(sectionsRepo.create)
  const mockedNotesList = vi.mocked(captureNotesRepo.listAll)
  const mockedNotesCreate = vi.mocked(captureNotesRepo.create)
  const mockedTasksList = vi.mocked(tasksRepo.listAll)
  const mockedTasksCreate = vi.mocked(tasksRepo.create)
  const mockedInteractionsList = vi.mocked(interactionsRepo.listAll)
  const mockedInteractionsCreate = vi.mocked(interactionsRepo.create)

  beforeEach(() => {
    vi.clearAllMocks()
    mockedCreate.mockImplementation(async (_databases, _userId, input) => (
      rawPersonFor(input.name, { circleId: input.circleId, viaId: input.viaId, met: input.met })
    ))
    mockedListByPerson.mockResolvedValue([])
    mockedSectionCreate.mockImplementation(async (_databases, _userId, input) => rawSectionFor(input))
    mockedNotesList.mockResolvedValue([])
    mockedNotesCreate.mockImplementation(async (_databases, _userId, input) => rawCaptureNoteFor(input))
    mockedTasksList.mockResolvedValue([])
    mockedTasksCreate.mockImplementation(async (_databases, _userId, input) => rawTaskFor(input))
    mockedInteractionsList.mockResolvedValue([])
    mockedInteractionsCreate.mockImplementation(async (_databases, _userId, input) => rawInteractionFor(input))
  })

  it('creates all 9 people on a fresh account under the given userId, resolving viaId from the newly created docs', async () => {
    mockedList.mockResolvedValue([])

    const result = await applyDemoSeed({} as Databases, 'u1', FOUR_CIRCLES, NOW)

    expect(mockedCreate).toHaveBeenCalledTimes(9)
    expect(mockedCreate.mock.calls.every((c) => c[1] === 'u1')).toBe(true)
    const priyaInput = mockedCreate.mock.calls.find((c) => (c[2] as PersonInput).name === 'Priya Nair')![2] as PersonInput
    expect(priyaInput.viaId).toBe('id-Lena Marchetti')
    expect(priyaInput.met).toBe('Ceramics class · 2021')
    expect(result).toEqual({ created: 9 })
  })

  it("resolves Sam Whitaker's via to Priya Nair's created $id specifically, not Priya Raman's, even though both share a first name", async () => {
    mockedList.mockResolvedValue([])

    await applyDemoSeed({} as Databases, 'u1', FOUR_CIRCLES, NOW)

    const priyaCalls = mockedCreate.mock.calls.filter((c) => firstName((c[2] as PersonInput).name) === 'Priya')
    expect(priyaCalls.map((c) => (c[2] as PersonInput).name)).toEqual(expect.arrayContaining(['Priya Nair', 'Priya Raman']))
    expect(priyaCalls).toHaveLength(2)

    const samInput = mockedCreate.mock.calls.find((c) => (c[2] as PersonInput).name === 'Sam Whitaker')![2] as PersonInput
    expect(samInput.viaId).toBe('id-Priya Nair')
    expect(samInput.viaId).not.toBe('id-Priya Raman')
  })

  it('creates nobody on a re-seed once all 9 already exist by name', async () => {
    const plans = demoPeopleInputs(FOUR_CIRCLES, NOW)
    mockedList.mockResolvedValue(plans.map((p) => rawPersonFor(p.input.name)))

    const result = await applyDemoSeed({} as Databases, 'u1', FOUR_CIRCLES, NOW)

    expect(mockedCreate).not.toHaveBeenCalled()
    expect(result).toEqual({ created: 0 })
  })

  it('creates only the missing people on a partial re-seed', async () => {
    const plans = demoPeopleInputs(FOUR_CIRCLES, NOW)
    mockedList.mockResolvedValue(plans.slice(0, 3).map((p) => rawPersonFor(p.input.name)))

    const result = await applyDemoSeed({} as Databases, 'u1', FOUR_CIRCLES, NOW)

    expect(mockedCreate).toHaveBeenCalledTimes(6)
    expect(result).toEqual({ created: 6 })
  })

  it('on a fresh account, seeds all 11 of Lena+Nadia+Priya Nair+Felix\'s sections against their newly created $ids, and leaves { created } as the people count', async () => {
    mockedList.mockResolvedValue([])

    const result = await applyDemoSeed({} as Databases, 'u1', FOUR_CIRCLES, NOW)

    expect(mockedSectionCreate).toHaveBeenCalledTimes(11)
    expect(mockedSectionCreate.mock.calls.every((c) => c[1] === 'u1')).toBe(true)
    const lenaCalls = mockedSectionCreate.mock.calls.filter((c) => (c[2] as SectionCreate).personId === 'id-Lena Marchetti')
    const nadiaCalls = mockedSectionCreate.mock.calls.filter((c) => (c[2] as SectionCreate).personId === 'id-Nadia Osei')
    const priyaCalls = mockedSectionCreate.mock.calls.filter((c) => (c[2] as SectionCreate).personId === 'id-Priya Nair')
    const felixCalls = mockedSectionCreate.mock.calls.filter((c) => (c[2] as SectionCreate).personId === 'id-Felix Brandt')
    expect(lenaCalls).toHaveLength(7)
    expect(nadiaCalls).toHaveLength(1)
    expect(priyaCalls).toHaveLength(2)
    expect(felixCalls).toHaveLength(1)
    expect(result).toEqual({ created: 9 })
  })

  it('does not re-create sections on a full re-seed when the demo people already have sections', async () => {
    const plans = demoPeopleInputs(FOUR_CIRCLES, NOW)
    mockedList.mockResolvedValue(plans.map((p) => rawPersonFor(p.input.name)))
    mockedListByPerson.mockResolvedValue([rawSectionFor({ personId: 'id-Lena Marchetti', title: 'Likes', description: '', sensitive: false, order: 0, inputs: [] })])

    await applyDemoSeed({} as Databases, 'u1', FOUR_CIRCLES, NOW)

    expect(mockedSectionCreate).not.toHaveBeenCalled()
  })

  it('seeds a partial re-seed person\'s sections (Lena exists but has none yet) — the guard keys off listByPerson, not person creation', async () => {
    const plans = demoPeopleInputs(FOUR_CIRCLES, NOW)
    mockedList.mockResolvedValue(plans.map((p) => rawPersonFor(p.input.name)))
    mockedListByPerson.mockImplementation(async (_databases, personId) => (
      personId === 'id-Lena Marchetti' ? [] : [rawSectionFor({ personId, title: 'Key dates', description: '', sensitive: false, order: 0, inputs: [] })]
    ))

    await applyDemoSeed({} as Databases, 'u1', FOUR_CIRCLES, NOW)

    expect(mockedSectionCreate).toHaveBeenCalledTimes(7)
    expect(mockedSectionCreate.mock.calls.every((c) => (c[2] as SectionCreate).personId === 'id-Lena Marchetti')).toBe(true)
  })

  it('skips section-seeding for a demo person whose $id never lands in byName (defensive guard)', async () => {
    // demoPeopleInputs fails fast for the whole plan when a circle is missing, so in
    // practice byName always ends up populated for every plans[i] the loop reaches
    // (pre-existing or freshly created). To exercise the `personId === undefined`
    // guard anyway, simulate a create()/name mismatch for Lena specifically — her
    // $id never lands in byName under 'Lena Marchetti', so her section pass is skipped
    // while Nadia's, Priya Nair's and Felix's (unaffected) still run.
    mockedList.mockResolvedValue([])
    mockedCreate.mockImplementation(async (_databases, _userId, input) => (
      input.name === 'Lena Marchetti'
        ? rawPersonFor('Somebody Else', { circleId: input.circleId })
        : rawPersonFor(input.name, { circleId: input.circleId, viaId: input.viaId, met: input.met })
    ))

    const result = await applyDemoSeed({} as Databases, 'u1', FOUR_CIRCLES, NOW)

    expect(mockedSectionCreate).toHaveBeenCalledTimes(4)
    const personIds = mockedSectionCreate.mock.calls.map((c) => (c[2] as SectionCreate).personId)
    expect(personIds).toEqual(['id-Nadia Osei', 'id-Priya Nair', 'id-Priya Nair', 'id-Felix Brandt'])
    expect(result).toEqual({ created: 9 })
  })
})

// M12 T1 (D-M12-11): the wiring tests. These deliberately do NOT re-derive the exact per-person /
// per-circle counts — `demoInteractionInputs`'s own suite above already pins those precisely on
// the real seed data (the mutation-tested oracles). This block instead proves the WIRING: the
// guard is per-person, the clock is threaded through, and `{ created }` stays the people count.
describe('applyDemoSeed — interactions (T1, D-M12-11)', () => {
  const mockedList = vi.mocked(peopleRepo.list)
  const mockedCreate = vi.mocked(peopleRepo.create)
  const mockedListByPerson = vi.mocked(sectionsRepo.listByPerson)
  const mockedSectionCreate = vi.mocked(sectionsRepo.create)
  const mockedNotesList = vi.mocked(captureNotesRepo.listAll)
  const mockedNotesCreate = vi.mocked(captureNotesRepo.create)
  const mockedTasksList = vi.mocked(tasksRepo.listAll)
  const mockedTasksCreate = vi.mocked(tasksRepo.create)
  const mockedInteractionsList = vi.mocked(interactionsRepo.listAll)
  const mockedInteractionsCreate = vi.mocked(interactionsRepo.create)

  beforeEach(() => {
    vi.clearAllMocks()
    mockedCreate.mockImplementation(async (_databases, _userId, input) => (
      rawPersonFor(input.name, { circleId: input.circleId, viaId: input.viaId, met: input.met })
    ))
    mockedListByPerson.mockResolvedValue([])
    mockedSectionCreate.mockImplementation(async (_databases, _userId, input) => rawSectionFor(input))
    mockedNotesList.mockResolvedValue([])
    mockedNotesCreate.mockImplementation(async (_databases, _userId, input) => rawCaptureNoteFor(input))
    mockedTasksList.mockResolvedValue([])
    mockedTasksCreate.mockImplementation(async (_databases, _userId, input) => rawTaskFor(input))
    mockedInteractionsList.mockResolvedValue([])
    mockedInteractionsCreate.mockImplementation(async (_databases, _userId, input) => rawInteractionFor(input))
  })

  it('seeds at least one interaction for every demo person on a fresh account', async () => {
    mockedList.mockResolvedValue([])

    await applyDemoSeed({} as Databases, 'u1', FOUR_CIRCLES, NOW)

    expect(mockedInteractionsCreate.mock.calls.length).toBeGreaterThan(0)
    expect(mockedInteractionsCreate.mock.calls.every((c) => c[1] === 'u1')).toBe(true)
    const personIds = new Set(mockedInteractionsCreate.mock.calls.map((c) => (c[2] as InteractionCreate).personId))
    expect(personIds.size).toBe(9)
  })

  // Idempotency (brief §"Idempotency"): re-running `applyDemoSeed` must create no duplicate
  // interactions. This test actually EXERCISES that by making the mocked `listAll` reflect what
  // `create` has recorded so far (mirroring the threads block's own idempotency test precedent),
  // rather than merely asserting it by construction of the guard.
  it('is idempotent: running applyDemoSeed twice creates no additional interactions', async () => {
    mockedList.mockResolvedValue([])
    const createdInteractions: InteractionDoc[] = []
    mockedInteractionsList.mockImplementation(async () => [...createdInteractions])
    mockedInteractionsCreate.mockImplementation(async (_databases, _userId, input) => {
      const doc = rawInteractionFor(input)
      createdInteractions.push(doc)
      return doc
    })

    await applyDemoSeed({} as Databases, 'u1', FOUR_CIRCLES, NOW)
    const firstRunCount = mockedInteractionsCreate.mock.calls.length
    expect(firstRunCount).toBeGreaterThan(0)

    await applyDemoSeed({} as Databases, 'u1', FOUR_CIRCLES, NOW)
    expect(mockedInteractionsCreate).toHaveBeenCalledTimes(firstRunCount) // second run added none
  })

  it("skips a person who already has an interaction, but still seeds the rest (partial re-seed guard)", async () => {
    const plans = demoPeopleInputs(FOUR_CIRCLES, NOW)
    mockedList.mockResolvedValue(plans.map((p) => rawPersonFor(p.input.name)))
    mockedInteractionsList.mockResolvedValue([
      rawInteractionFor({ personId: 'id-Mira Kovan', type: 'Call', note: 'Caught up.', at: NOW.toISOString() }),
    ])

    await applyDemoSeed({} as Databases, 'u1', FOUR_CIRCLES, NOW)

    const personIds = mockedInteractionsCreate.mock.calls.map((c) => (c[2] as InteractionCreate).personId)
    expect(personIds).not.toContain('id-Mira Kovan')
    expect(personIds).toContain('id-Dario Kovan')
  })

  it("doesn't suppress the demo interactions because a user's own unrelated person already has one", async () => {
    mockedList.mockResolvedValue([])
    mockedInteractionsList.mockResolvedValue([
      rawInteractionFor({ personId: 'id-Someone Else', type: 'Call', note: 'x', at: NOW.toISOString() }),
    ])

    await applyDemoSeed({} as Databases, 'u1', FOUR_CIRCLES, NOW)

    expect(mockedInteractionsCreate.mock.calls.length).toBeGreaterThan(0)
  })

  it('hands interactionsRepo.create the injected `now` as its clock, for every seeded interaction', async () => {
    mockedList.mockResolvedValue([])

    await applyDemoSeed({} as Databases, 'u1', FOUR_CIRCLES, NOW)

    expect(mockedInteractionsCreate.mock.calls.length).toBeGreaterThan(0)
    for (const call of mockedInteractionsCreate.mock.calls) {
      const clock = call[3]
      expect(clock).toBeTypeOf('function')
      expect(clock!()).toBe(NOW.toISOString())
    }
  })

  it('leaves { created } as the people count only — seeding interactions is a side effect like sections/notes/tasks', async () => {
    mockedList.mockResolvedValue([])

    const result = await applyDemoSeed({} as Databases, 'u1', FOUR_CIRCLES, NOW)

    expect(result).toEqual({ created: 9 })
  })

  it("skips interaction-seeding for a demo person whose $id never lands in demoPeople (defensive guard, mirroring the sections pass)", async () => {
    mockedList.mockResolvedValue([])
    mockedCreate.mockImplementation(async (_databases, _userId, input) => (
      input.name === 'Lena Marchetti'
        ? rawPersonFor('Somebody Else', { circleId: input.circleId })
        : rawPersonFor(input.name, { circleId: input.circleId, viaId: input.viaId, met: input.met })
    ))

    await applyDemoSeed({} as Databases, 'u1', FOUR_CIRCLES, NOW)

    // Lena's real $id is never resolvable by name (byName has 'Somebody Else' instead), but her
    // slot's doc still lands in `demoPeople` (created, just misnamed) — so exactly 9 distinct
    // person ids still get interactions, none of them literally 'id-Lena Marchetti'.
    const personIds = new Set(mockedInteractionsCreate.mock.calls.map((c) => (c[2] as InteractionCreate).personId))
    expect(personIds.size).toBe(9)
    expect(personIds).not.toContain('id-Lena Marchetti')
  })
})

// This block deliberately keeps `sectionsRepo.listByPerson` STATIC (always `[]`, set in its own
// beforeEach below) — the shape that already existed before M11 T1. Under that stub, Felix's filed
// note (added to DEMO_CAPTURE_NOTES by this task) can never resolve a `sectionId` for its
// `proposal.sectionTitle` (nothing is ever "found" by listByPerson here, by construction), so it is
// skipped in every test in this block and the counts below stay exactly what they were before this
// task — 2, not 3. The filed note's happy path (section resolves, proposal carries a real id) is
// exercised separately in `applyDemoSeed — filed note` below, which mocks listByPerson dynamically
// so it reflects what the sections pass actually just created.
describe('applyDemoSeed — capture notes (T3, D-M9-7)', () => {
  const mockedList = vi.mocked(peopleRepo.list)
  const mockedCreate = vi.mocked(peopleRepo.create)
  const mockedListByPerson = vi.mocked(sectionsRepo.listByPerson)
  const mockedSectionCreate = vi.mocked(sectionsRepo.create)
  const mockedNotesList = vi.mocked(captureNotesRepo.listAll)
  const mockedNotesCreate = vi.mocked(captureNotesRepo.create)
  const mockedTasksList = vi.mocked(tasksRepo.listAll)
  const mockedTasksCreate = vi.mocked(tasksRepo.create)
  const mockedInteractionsList = vi.mocked(interactionsRepo.listAll)
  const mockedInteractionsCreate = vi.mocked(interactionsRepo.create)

  beforeEach(() => {
    vi.clearAllMocks()
    mockedCreate.mockImplementation(async (_databases, _userId, input) => (
      rawPersonFor(input.name, { circleId: input.circleId, viaId: input.viaId, met: input.met })
    ))
    mockedListByPerson.mockResolvedValue([])
    mockedSectionCreate.mockImplementation(async (_databases, _userId, input) => rawSectionFor(input))
    mockedNotesList.mockResolvedValue([])
    mockedNotesCreate.mockImplementation(async (_databases, _userId, input) => rawCaptureNoteFor(input))
    mockedTasksList.mockResolvedValue([])
    mockedTasksCreate.mockImplementation(async (_databases, _userId, input) => rawTaskFor(input))
    mockedInteractionsList.mockResolvedValue([])
    mockedInteractionsCreate.mockImplementation(async (_databases, _userId, input) => rawInteractionFor(input))
  })

  function seedNote(text: string, personId: string, capturedAt: string): CaptureNoteDoc {
    return rawCaptureNoteFor({ text, personId, state: 'pending', source: 'text', durationSec: 0, capturedAt, proposal: null })
  }

  it('seeds both pending demo capture notes on a fresh account, assigned directly to their people, pending/text/0s (Felix\'s filed note is out of scope here, see the block comment above)', async () => {
    mockedList.mockResolvedValue([])

    await applyDemoSeed({} as Databases, 'u1', FOUR_CIRCLES, NOW)

    expect(mockedNotesCreate).toHaveBeenCalledTimes(2)
    expect(mockedNotesCreate.mock.calls.every((c) => c[1] === 'u1')).toBe(true)

    const priyaNote = mockedNotesCreate.mock.calls.find((c) => (c[2] as CaptureNoteCreate).text === PRIYA_TEXT)![2] as CaptureNoteCreate
    const tomasNote = mockedNotesCreate.mock.calls.find((c) => (c[2] as CaptureNoteCreate).text === TOMAS_TEXT)![2] as CaptureNoteCreate

    expect(priyaNote).toMatchObject({
      text: PRIYA_TEXT, personId: 'id-Priya Nair', state: 'pending', source: 'text', durationSec: 0, proposal: null,
    })
    expect(tomasNote).toMatchObject({
      text: TOMAS_TEXT, personId: 'id-Tomas Rehak', state: 'pending', source: 'text', durationSec: 0, proposal: null,
    })
  })

  it("stamps the two notes' exact staggered capturedAt values, and Priya's sorts first through the REAL inbox filter", async () => {
    mockedList.mockResolvedValue([])

    await applyDemoSeed({} as Databases, 'u1', FOUR_CIRCLES, NOW)

    const priyaNote = mockedNotesCreate.mock.calls.find((c) => (c[2] as CaptureNoteCreate).text === PRIYA_TEXT)![2] as CaptureNoteCreate
    const tomasNote = mockedNotesCreate.mock.calls.find((c) => (c[2] as CaptureNoteCreate).text === TOMAS_TEXT)![2] as CaptureNoteCreate

    // m6, half 1 — the UNIT of the stagger, not merely its sign. The old assertion only checked
    // that the two values differ and which is larger, so `note.offsetSec * 1000` -> `* 1` (60 ms
    // instead of 60 s) survived it.
    expect(priyaNote.capturedAt).toBe('2026-07-24T00:00:00.000Z') // NOW, offsetSec 0
    expect(tomasNote.capturedAt).toBe('2026-07-23T23:59:00.000Z') // NOW - 60s, offsetSec -60

    // m6, half 2 / residual M9-T3-N2 — order through the SHIPPED comparator. The old test
    // hand-copied T1's rule inline, so flipping inboxScopeFilter's direction left it green while
    // its own title's claim ("Priya's note sorts first in the inbox") became false in the app.
    // rawCaptureNoteFor's $ids are 'note-id-Priya Nair-…' and 'note-id-Tomas Rehak-…', so 'P' < 'T'
    // and a $id-descending comparator would answer Tomas-first here too.
    const docs = [rawCaptureNoteFor(tomasNote), rawCaptureNoteFor(priyaNote)]
    expect(inboxScopeFilter(docs, EVERYONE, []).map((n) => n.text)).toEqual([PRIYA_TEXT, TOMAS_TEXT])
  })

  // Residual M9-T3-N3: ruling 4's injected clock had no oracle at all — nothing read
  // create.mock.calls[i][3] and the double ignores its 4th parameter, so deleting
  // `, () => now.toISOString()` from seed.ts failed nothing. A seeded row would then stamp
  // updatedAt from the real wall clock while capturedAt came from the injected `now`.
  it("hands captureNotesRepo.create the injected `now` as its clock, for BOTH seeded pending rows", async () => {
    mockedList.mockResolvedValue([])

    await applyDemoSeed({} as Databases, 'u1', FOUR_CIRCLES, NOW)

    expect(mockedNotesCreate).toHaveBeenCalledTimes(2)
    for (const call of mockedNotesCreate.mock.calls) {
      const clock = call[3]
      expect(clock).toBeTypeOf('function')
      expect(clock!()).toBe(NOW.toISOString())
    }
  })

  it('skips a demo capture note that already exists by exact text, but still creates the other one — a partial re-seed of notes', async () => {
    const plans = demoPeopleInputs(FOUR_CIRCLES, NOW)
    mockedList.mockResolvedValue(plans.map((p) => rawPersonFor(p.input.name)))
    mockedNotesList.mockResolvedValue([seedNote(PRIYA_TEXT, 'id-Priya Nair', NOW.toISOString())])

    await applyDemoSeed({} as Databases, 'u1', FOUR_CIRCLES, NOW)

    expect(mockedNotesCreate).toHaveBeenCalledTimes(1)
    expect((mockedNotesCreate.mock.calls[0][2] as CaptureNoteCreate).text).toBe(TOMAS_TEXT)
  })

  it('creates neither pending note on a full re-seed once both already exist by exact text', async () => {
    const plans = demoPeopleInputs(FOUR_CIRCLES, NOW)
    mockedList.mockResolvedValue(plans.map((p) => rawPersonFor(p.input.name)))
    mockedNotesList.mockResolvedValue([
      seedNote(PRIYA_TEXT, 'id-Priya Nair', NOW.toISOString()),
      seedNote(TOMAS_TEXT, 'id-Tomas Rehak', NOW.toISOString()),
    ])

    await applyDemoSeed({} as Databases, 'u1', FOUR_CIRCLES, NOW)

    expect(mockedNotesCreate).not.toHaveBeenCalled()
  })

  it("does not suppress the demo notes because a user's own unrelated capture note already exists", async () => {
    mockedList.mockResolvedValue([])
    mockedNotesList.mockResolvedValue([seedNote('call the dentist', 'id-Sam Whitaker', NOW.toISOString())])

    await applyDemoSeed({} as Databases, 'u1', FOUR_CIRCLES, NOW)

    expect(mockedNotesCreate).toHaveBeenCalledTimes(2)
  })

  // m5 (whole-branch review): the distinguishing fixture for "the guard is keyed on TEXT". The test
  // above uses a note tied to an unrelated person, so re-keying the guard to
  // `new Set(existingNotes.map((n) => n.personId))` survived it — and survived all four of its
  // siblings. Here the user's own note is about the very person a demo note belongs to, with
  // different text: a personId-keyed guard would swallow Priya's demo note and seed only Tomas's,
  // permanently suppressing part of the demo dataset because of something the user wrote.
  it("does not suppress a demo note because the user already has their OWN note about that same person (the guard is keyed on text, not personId)", async () => {
    mockedList.mockResolvedValue([])
    mockedNotesList.mockResolvedValue([
      seedNote("Priya's birthday is soon", 'id-Priya Nair', NOW.toISOString()),
    ])

    await applyDemoSeed({} as Databases, 'u1', FOUR_CIRCLES, NOW)

    expect(mockedNotesCreate).toHaveBeenCalledTimes(2)
    expect(mockedNotesCreate.mock.calls.map((c) => (c[2] as CaptureNoteCreate).text).sort())
      .toEqual([PRIYA_TEXT, TOMAS_TEXT].sort())
  })

  it('leaves { created } as the people count only — seeding capture notes is a side effect like sections', async () => {
    mockedList.mockResolvedValue([])

    const result = await applyDemoSeed({} as Databases, 'u1', FOUR_CIRCLES, NOW)

    expect(result).toEqual({ created: 9 })
  })

  it("skips a demo note whose target person never lands in byName (defensive guard), while the other note still seeds", async () => {
    // Mirrors the sections pass's own defensive-guard test: simulate a create()/name mismatch for
    // Priya Nair so her $id never lands in byName under 'Priya Nair' — her capture note is skipped
    // while Tomas's (unaffected) still seeds.
    mockedList.mockResolvedValue([])
    mockedCreate.mockImplementation(async (_databases, _userId, input) => (
      input.name === 'Priya Nair'
        ? rawPersonFor('Somebody Else', { circleId: input.circleId })
        : rawPersonFor(input.name, { circleId: input.circleId, viaId: input.viaId, met: input.met })
    ))

    await applyDemoSeed({} as Databases, 'u1', FOUR_CIRCLES, NOW)

    expect(mockedNotesCreate).toHaveBeenCalledTimes(1)
    expect((mockedNotesCreate.mock.calls[0][2] as CaptureNoteCreate).text).toBe(TOMAS_TEXT)
  })
})

// M11 T1 (D-M11-9, D-M10-2): Felix's filed note is the one demo note whose creation depends on a
// runtime lookup (`sectionsRepo.listByPerson`) succeeding, so its own describe block gets a
// DYNAMIC mock that mirrors what the sections pass actually just created — a static `[]` (as the
// sibling block above uses) would make it unresolvable by construction and prove nothing about the
// real resolution path.
describe('applyDemoSeed — filed note (M11 T1, D-M10-2)', () => {
  const mockedList = vi.mocked(peopleRepo.list)
  const mockedCreate = vi.mocked(peopleRepo.create)
  const mockedListByPerson = vi.mocked(sectionsRepo.listByPerson)
  const mockedSectionCreate = vi.mocked(sectionsRepo.create)
  const mockedNotesList = vi.mocked(captureNotesRepo.listAll)
  const mockedNotesCreate = vi.mocked(captureNotesRepo.create)
  const mockedTasksList = vi.mocked(tasksRepo.listAll)
  const mockedTasksCreate = vi.mocked(tasksRepo.create)
  const mockedInteractionsList = vi.mocked(interactionsRepo.listAll)
  const mockedInteractionsCreate = vi.mocked(interactionsRepo.create)

  beforeEach(() => {
    vi.clearAllMocks()
    mockedList.mockResolvedValue([])
    mockedCreate.mockImplementation(async (_databases, _userId, input) => (
      rawPersonFor(input.name, { circleId: input.circleId, viaId: input.viaId, met: input.met })
    ))
    // Dynamic on purpose: returns whatever `sectionsRepo.create` has recorded for that personId SO
    // FAR in this same `applyDemoSeed` run — exactly what a real Appwrite `listByPerson` would see,
    // since the sections pass runs (and creates Felix's section) before the notes pass looks it up.
    mockedListByPerson.mockImplementation(async (_databases, personId) => (
      mockedSectionCreate.mock.calls
        .filter((c) => (c[2] as SectionCreate).personId === personId)
        .map((c) => rawSectionFor(c[2] as SectionCreate))
    ))
    mockedSectionCreate.mockImplementation(async (_databases, _userId, input) => rawSectionFor(input))
    mockedNotesList.mockResolvedValue([])
    mockedNotesCreate.mockImplementation(async (_databases, _userId, input) => rawCaptureNoteFor(input))
    mockedTasksList.mockResolvedValue([])
    mockedTasksCreate.mockImplementation(async (_databases, _userId, input) => rawTaskFor(input))
    mockedInteractionsList.mockResolvedValue([])
    mockedInteractionsCreate.mockImplementation(async (_databases, _userId, input) => rawInteractionFor(input))
  })

  // Oracle 5 (M11 T1 brief §4.5) + mutation check 4 (a hardcoded `sectionId: 'sec-personal-info'`).
  it("resolves Felix's filed note to his REAL, freshly created Personal Info section id — not hardcoded, not blank, not another person's", async () => {
    await applyDemoSeed({} as Databases, 'u1', FOUR_CIRCLES, NOW)

    const felixSectionInput = mockedSectionCreate.mock.calls.find((c) => (c[2] as SectionCreate).personId === 'id-Felix Brandt')![2] as SectionCreate
    const felixSectionDoc = rawSectionFor(felixSectionInput)
    const otherSectionIds = mockedSectionCreate.mock.calls
      .filter((c) => (c[2] as SectionCreate).personId !== 'id-Felix Brandt')
      .map((c) => rawSectionFor(c[2] as SectionCreate).$id)

    const felixNoteInput = mockedNotesCreate.mock.calls.find((c) => (c[2] as CaptureNoteCreate).personId === 'id-Felix Brandt')![2] as CaptureNoteCreate
    expect(felixNoteInput.state).toBe('filed')
    const proposal = felixNoteInput.proposal!
    expect(proposal.sectionId).toBe(felixSectionDoc.$id)
    expect(proposal.sectionId).not.toBe('')
    expect(proposal.sectionId).not.toBe('sec-personal-info')
    expect(otherSectionIds).not.toContain(proposal.sectionId)
  })

  // Oracle 4 (M11 T1 brief §4.4) + mutation check 3 (Felix's seeded Employer flipped to
  // 'Somewhere Else' while the proposal stays 'Loop Studio'). Asserts the AGREEMENT — reads the
  // real seeded value out of the section that was actually created, rather than hard-coding
  // 'Loop Studio' on both sides of the comparison.
  it("agrees: Felix's filed note proposal names the exact label/key/value the seeded Personal Info section actually holds for Employer", async () => {
    await applyDemoSeed({} as Databases, 'u1', FOUR_CIRCLES, NOW)

    const felixSectionInput = mockedSectionCreate.mock.calls.find((c) => (c[2] as SectionCreate).personId === 'id-Felix Brandt')![2] as SectionCreate
    const details = felixSectionInput.inputs.find((i) => i.label === 'Details') as { value: FieldPair[] }
    const employerPair = details.value.find((p) => p.k === 'Employer')!

    const felixNoteInput = mockedNotesCreate.mock.calls.find((c) => (c[2] as CaptureNoteCreate).personId === 'id-Felix Brandt')![2] as CaptureNoteCreate
    const proposal = felixNoteInput.proposal!

    expect({ label: proposal.label, key: proposal.key, value: proposal.value })
      .toEqual({ label: 'Details', key: employerPair.k, value: employerPair.v })
  })

  // Oracle 6 (M11 T1 brief §4.6): the note is skipped, not created with a dangling/blank
  // sectionId, when its `proposal.sectionTitle` resolves to nothing on that person — and the
  // other (pending) notes still seed regardless.
  it('skips the filed note when its proposal.sectionTitle resolves to no section on that person, while the pending notes still seed', async () => {
    mockedListByPerson.mockResolvedValue([]) // Felix (and everyone else) has no sections at all

    await applyDemoSeed({} as Databases, 'u1', FOUR_CIRCLES, NOW)

    expect(mockedNotesCreate).toHaveBeenCalledTimes(2)
    const createdTexts = mockedNotesCreate.mock.calls.map((c) => (c[2] as CaptureNoteCreate).text)
    expect(createdTexts).not.toContain(FELIX_TEXT)
    expect(createdTexts.sort()).toEqual([PRIYA_TEXT, TOMAS_TEXT].sort())
  })

  // Oracle 8 (M11 T1 brief §4.8): Priya Nair's note is UNCHANGED by this task — still 'pending'
  // with `proposal: null`. M10's User Test depends on it staying that way.
  it("still seeds Priya Nair's note as 'pending' with proposal: null — M10's User Test depends on it", async () => {
    await applyDemoSeed({} as Databases, 'u1', FOUR_CIRCLES, NOW)

    const priyaNoteInput = mockedNotesCreate.mock.calls.find((c) => (c[2] as CaptureNoteCreate).personId === 'id-Priya Nair')![2] as CaptureNoteCreate
    expect(priyaNoteInput.state).toBe('pending')
    expect(priyaNoteInput.proposal).toBeNull()
  })
})

// M11 T1 (§3, D12): the two loose-end threads. Sections and capture notes are pre-existing here
// (mocked as already seeded) because this block is about the threads pass alone.
describe('applyDemoSeed — threads (M11 T1, D12)', () => {
  const mockedList = vi.mocked(peopleRepo.list)
  const mockedListByPerson = vi.mocked(sectionsRepo.listByPerson)
  const mockedSectionCreate = vi.mocked(sectionsRepo.create)
  const mockedNotesList = vi.mocked(captureNotesRepo.listAll)
  const mockedNotesCreate = vi.mocked(captureNotesRepo.create)
  const mockedTasksList = vi.mocked(tasksRepo.listAll)
  const mockedTasksCreate = vi.mocked(tasksRepo.create)
  const mockedInteractionsList = vi.mocked(interactionsRepo.listAll)
  const mockedInteractionsCreate = vi.mocked(interactionsRepo.create)

  const LENA_THREAD = 'Send Lena the book link — "The Design of Everyday Things"'
  const TOMAS_THREAD = 'Reply to Tomas about the hiking weekend'

  beforeEach(() => {
    vi.clearAllMocks()
    const plans = demoPeopleInputs(FOUR_CIRCLES, NOW)
    mockedList.mockResolvedValue(plans.map((p) => rawPersonFor(p.input.name)))
    mockedListByPerson.mockResolvedValue([rawSectionFor({ personId: 'irrelevant', title: 'x', description: '', sensitive: false, order: 0, inputs: [] })])
    mockedSectionCreate.mockImplementation(async (_databases, _userId, input) => rawSectionFor(input))
    mockedNotesList.mockResolvedValue([
      rawCaptureNoteFor({ text: PRIYA_TEXT, personId: 'id-Priya Nair', state: 'pending', source: 'text', durationSec: 0, capturedAt: NOW.toISOString(), proposal: null }),
      rawCaptureNoteFor({ text: TOMAS_TEXT, personId: 'id-Tomas Rehak', state: 'pending', source: 'text', durationSec: 0, capturedAt: NOW.toISOString(), proposal: null }),
      rawCaptureNoteFor({ text: FELIX_TEXT, personId: 'id-Felix Brandt', state: 'filed', source: 'text', durationSec: 0, capturedAt: NOW.toISOString(), proposal: null }),
    ])
    mockedNotesCreate.mockImplementation(async (_databases, _userId, input) => rawCaptureNoteFor(input))
    mockedTasksList.mockResolvedValue([])
    mockedTasksCreate.mockImplementation(async (_databases, _userId, input) => rawTaskFor(input))
    mockedInteractionsList.mockResolvedValue([])
    mockedInteractionsCreate.mockImplementation(async (_databases, _userId, input) => rawInteractionFor(input))
  })

  it('creates both loose-end threads on a fresh account, each a thread (not a board card), assigned to the right person, exactly', async () => {
    await applyDemoSeed({} as Databases, 'u1', FOUR_CIRCLES, NOW)

    expect(mockedTasksCreate).toHaveBeenCalledTimes(2)
    const lenaTask = mockedTasksCreate.mock.calls.find((c) => (c[2] as TaskCreate).title === LENA_THREAD)![2] as TaskCreate
    const tomasTask = mockedTasksCreate.mock.calls.find((c) => (c[2] as TaskCreate).title === TOMAS_THREAD)![2] as TaskCreate
    expect(lenaTask).toEqual({ personId: 'id-Lena Marchetti', listId: '', title: LENA_THREAD, desc: '', date: '', looseEnd: true, done: false, order: 0 })
    expect(tomasTask).toEqual({ personId: 'id-Tomas Rehak', listId: '', title: TOMAS_THREAD, desc: '', date: '', looseEnd: true, done: false, order: 0 })
  })

  it('hands tasksRepo.create the injected `now` as its clock, for both threads', async () => {
    await applyDemoSeed({} as Databases, 'u1', FOUR_CIRCLES, NOW)

    expect(mockedTasksCreate).toHaveBeenCalledTimes(2)
    for (const call of mockedTasksCreate.mock.calls) {
      const clock = call[3]
      expect(clock).toBeTypeOf('function')
      expect(clock!()).toBe(NOW.toISOString())
    }
  })

  // Oracle 7 (M11 T1 brief §4.7), half 1 + mutation check 5 (a "skip if any task exists" guard).
  it('is idempotent per item: running applyDemoSeed twice creates each thread only once', async () => {
    const createdTasks: TaskDoc[] = []
    mockedTasksList.mockImplementation(async () => [...createdTasks])
    mockedTasksCreate.mockImplementation(async (_databases, _userId, input) => {
      const doc = rawTaskFor(input)
      createdTasks.push(doc)
      return doc
    })

    await applyDemoSeed({} as Databases, 'u1', FOUR_CIRCLES, NOW)
    expect(mockedTasksCreate).toHaveBeenCalledTimes(2)

    await applyDemoSeed({} as Databases, 'u1', FOUR_CIRCLES, NOW)
    expect(mockedTasksCreate).toHaveBeenCalledTimes(2) // still 2 total — the second run created none
  })

  // Oracle 7, half 2: a pre-existing task with an UNRELATED title must not suppress the demo
  // threads — this is what fails if the guard becomes "skip if any task exists" instead of per-item.
  it("does not let an unrelated pre-existing task suppress the demo threads (guard is per-title, not per-collection)", async () => {
    mockedTasksList.mockResolvedValue([
      rawTaskFor({ personId: 'id-Sam Whitaker', listId: 'list-1', title: 'Buy groceries', desc: '', date: '', looseEnd: false, done: false, order: 0 }),
    ])

    await applyDemoSeed({} as Databases, 'u1', FOUR_CIRCLES, NOW)

    expect(mockedTasksCreate).toHaveBeenCalledTimes(2)
  })

  it('skips a demo thread whose exact title already exists, but still creates the other', async () => {
    mockedTasksList.mockResolvedValue([
      rawTaskFor({ personId: 'id-Lena Marchetti', listId: '', title: LENA_THREAD, desc: '', date: '', looseEnd: true, done: false, order: 0 }),
    ])

    await applyDemoSeed({} as Databases, 'u1', FOUR_CIRCLES, NOW)

    expect(mockedTasksCreate).toHaveBeenCalledTimes(1)
    expect((mockedTasksCreate.mock.calls[0][2] as TaskCreate).title).toBe(TOMAS_THREAD)
  })
})
