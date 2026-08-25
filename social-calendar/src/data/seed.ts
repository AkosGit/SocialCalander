import { ID, Permission, Role, type Databases } from 'node-appwrite'
import { DB_ID, COLLECTIONS, INTERACTION_TYPES } from './schema'
import type { CircleDoc, SettingsDoc, CaptureNoteCreate, AiProposal, TaskCreate, PersonDoc } from './schema'
import type { PersonInput } from './repositories/peopleRepo'
import { peopleRepo } from './repositories/peopleRepo'
import type { SectionCreate } from './repositories/sectionsRepo'
import { sectionsRepo } from './repositories/sectionsRepo'
import { captureNotesRepo } from './repositories/captureNotesRepo'
import { tasksRepo } from './repositories/tasksRepo'
import type { InteractionCreate } from './repositories/interactionsRepo'
import { interactionsRepo } from './repositories/interactionsRepo'
import { isoLocalDate } from '@/src/domain/events'
import { intervalToDays } from '@/src/domain/cadence'

export interface TemplateSeed { title: string; description: string; sensitive: boolean; inputs: { label: string; type: string }[] }
export interface SeedPlan {
  circles: Pick<CircleDoc, 'name' | 'order'>[]
  templates: TemplateSeed[]
  settings: Omit<SettingsDoc, '$id'>
}

export function seedNewUser(_userId: string, timezone = 'UTC'): SeedPlan {
  return {
    circles: [
      { name: 'Family', order: 0 }, { name: 'Close Friends', order: 1 },
      { name: 'Work', order: 2 }, { name: 'New People', order: 3 },
    ],
    templates: [
      { title: 'Likes', description: 'Things they enjoy', sensitive: false, inputs: [{ label: 'Likes', type: 'tags' }] },
      { title: 'Dislikes', description: 'Things to avoid', sensitive: false, inputs: [{ label: 'Dislikes', type: 'tags' }] },
      { title: 'Triggers', description: 'Handle with care', sensitive: true, inputs: [{ label: 'Triggers', type: 'bullets' }] },
      { title: 'Personal Info', description: 'Key facts', sensitive: false, inputs: [{ label: 'Details', type: 'fields' }] },
      { title: 'Health', description: 'Health notes', sensitive: true, inputs: [{ label: 'Notes', type: 'bullets' }] },
      { title: 'Hobbies', description: 'What they do for fun', sensitive: false, inputs: [{ label: 'Hobbies', type: 'bullets' }] },
    ],
    settings: { appLock: true, e2eSync: true, hideSensitive: true, ai: false, userTimezone: timezone, digestDay: 'Sunday', digestTime: '18:00', digestDates: true, digestOverdue: true, digestLife: true, digestThreads: true },
  }
}

/**
 * Document-level permissions that give exactly one user access to their own
 * document (§20.2 per-user isolation). No `create` — the collection grants that
 * to `users` — and no role beyond `user:<id>`.
 */
export function ownerPermissions(userId: string): string[] {
  return [
    Permission.read(Role.user(userId)),
    Permission.update(Role.user(userId)),
    Permission.delete(Role.user(userId)),
  ]
}

/**
 * Writes a new user's defaults, **settings first**. "A settings doc exists from
 * M0" is the invariant M11 (digest) and M14 (settings) are built on, so a partial
 * failure must never be the one that loses it; circles and templates are
 * re-creatable from the UI later. (M15/encryption, once the third dependant here,
 * was cancelled in M16.0.)
 */
export async function applySeed(databases: Databases, userId: string, plan: SeedPlan): Promise<void> {
  const owner = ownerPermissions(userId)
  await databases.createDocument(DB_ID, COLLECTIONS.settings, ID.unique(), plan.settings, owner)
  for (const c of plan.circles) {
    await databases.createDocument(DB_ID, COLLECTIONS.circles, ID.unique(), c, owner)
  }
  for (const t of plan.templates) {
    await databases.createDocument(DB_ID, COLLECTIONS.sectionTemplates, ID.unique(), { title: t.title, payload: JSON.stringify(t) }, owner)
  }
}

/** A demo person minus the runtime-resolved introduction link (§19 T7). `via` names another demo row by its `name` — resolved to a real `viaId` at create time. */
type DemoPlan = { input: Omit<PersonInput, 'viaId' | 'met'>; via?: { name: string; met: string } }

/**
 * Appendix B, the 9 demo people (T7 + T3's Priya Raman). Array order is **topological**: every
 * `via` referent (Lena, Nadia, Priya Nair) appears before its referrer (Priya Nair, Felix, Sam) so
 * `applyDemoSeed` can resolve `viaId` in a single left-to-right pass. `hue` is the literal table
 * value, not `avatarHue(name)` — the demo palette is curated by hand. Priya Raman (T3, D-M9-6) has
 * no `via` and isn't referenced by anyone else's, so her position after Sam is safe for that pass;
 * see the comment on her row for why she's last specifically.
 */
const DEMO_ROWS: {
  name: string; circleName: string; city: string; country: string; hue: number
  cadence: PersonInput['cadence']; daysAgo: number; bday: string; tz: string | null
  lat: number | null; lng: number | null; addr: string; via?: { name: string; met: string }
}[] = [
  {
    name: 'Mira Kovan', circleName: 'Family', city: 'Graz', country: 'Austria', hue: 335,
    cadence: { every: 1, unit: 'weeks' }, daysAgo: 6, bday: '1961-07-18', tz: 'Europe/Vienna',
    lat: 47.076, lng: 15.438, addr: 'Grillparzergasse 4, Graz',
  },
  {
    name: 'Dario Kovan', circleName: 'Family', city: 'Berlin', country: 'Germany', hue: 205,
    cadence: { every: 2, unit: 'weeks' }, daysAgo: 16, bday: '1996-11-02', tz: 'Europe/Berlin',
    lat: 52.510, lng: 13.454, addr: 'Boxhagener Str. 18, Berlin',
  },
  {
    name: 'Lena Marchetti', circleName: 'Close Friends', city: 'Milan', country: 'Italy', hue: 248,
    cadence: { every: 2, unit: 'weeks' }, daysAgo: 19, bday: '1994-03-14', tz: 'Europe/Rome',
    lat: 45.464, lng: 9.212, addr: 'Viale Corsica 12, Milan',
  },
  {
    name: 'Tomas Rehak', circleName: 'Close Friends', city: 'Prague', country: 'Czechia', hue: 178,
    cadence: { every: 1, unit: 'months' }, daysAgo: 35, bday: '1993-06-30', tz: 'Europe/Prague',
    lat: 50.078, lng: 14.452, addr: 'Vinohradská 92, Prague',
  },
  {
    name: 'Nadia Osei', circleName: 'Work', city: 'London', country: 'UK', hue: 282,
    cadence: { every: 1, unit: 'months' }, daysAgo: 12, bday: '1992-02-02', tz: 'Europe/London',
    lat: 51.529, lng: -0.070, addr: 'Columbia Rd 7, London',
  },
  {
    name: 'Priya Nair', circleName: 'Close Friends', city: 'Vienna', country: 'Austria', hue: 28,
    cadence: { every: 2, unit: 'weeks' }, daysAgo: 3, bday: '1995-09-09', tz: 'Europe/Vienna',
    lat: 48.198, lng: 16.348, addr: 'Zieglergasse 25, Vienna', via: { name: 'Lena Marchetti', met: 'Ceramics class · 2021' },
  },
  {
    name: 'Felix Brandt', circleName: 'Work', city: 'Vienna', country: 'Austria', hue: 130,
    cadence: { every: 1, unit: 'months' }, daysAgo: 10, bday: '1990-07-30', tz: 'Europe/Vienna',
    lat: 48.216, lng: 16.383, addr: 'Praterstraße 40, Vienna', via: { name: 'Nadia Osei', met: 'Project kickoff · 2023' },
  },
  {
    name: 'Sam Whitaker', circleName: 'New People', city: '', country: '', hue: 58,
    cadence: { every: 2, unit: 'weeks' }, daysAgo: 5, bday: '', tz: null,
    lat: null, lng: null, addr: '', via: { name: 'Priya Nair', met: 'Design meetup · Jul 2026' },
  },
  // T3 (D-M9-6): D15 says a first name matching two or more people must show a picker and never
  // guess — with only one Priya (above) that branch was verifiable by unit test alone, a Rule #2
  // miss. Priya Raman shares a first name with Priya Nair and nothing else (different circle, city,
  // no `via`), so she's the fixture that makes the ambiguous-match branch reachable by a human.
  // Placed LAST: `applyDemoSeed` resolves `via` in a single left-to-right pass keyed by full `name`
  // (see `byName` there), so Sam Whitaker's `via: 'Priya Nair'` above keeps resolving to Priya Nair
  // regardless of where Priya Raman sits in this array.
  {
    name: 'Priya Raman', circleName: 'Work', city: 'Vienna', country: 'Austria', hue: 96,
    cadence: { every: 1, unit: 'months' }, daysAgo: 8, bday: '1988-04-21', tz: 'Europe/Vienna',
    lat: 48.199, lng: 16.349, addr: 'Neubaugasse 9, Vienna',
  },
]

/** Pure planner (T7): maps Appendix B to `PersonInput`s against the caller's actual circles. Throws if a required circle name is missing so the action can surface it as `{ error }` (Rule #8). */
export function demoPeopleInputs(circles: CircleDoc[], now: Date): DemoPlan[] {
  return DEMO_ROWS.map((row) => {
    const circle = circles.find((c) => c.name === row.circleName)
    if (!circle) throw new Error(`Demo seed needs the "${row.circleName}" circle`)
    const input: Omit<PersonInput, 'viaId' | 'met'> = {
      name: row.name,
      circleId: circle.$id,
      city: row.city,
      country: row.country,
      hue: row.hue,
      cadence: row.cadence,
      lastContactAt: new Date(now.getTime() - row.daysAgo * 86_400_000).toISOString(),
      addr: row.addr,
      lat: row.lat,
      lng: row.lng,
      bday: row.bday,
      tz: row.tz,
      archived: false,
      snoozedUntil: '',
    }
    return row.via ? { input, via: row.via } : { input }
  })
}

/** A demo section minus the runtime-resolved `personId` (T7) — resolved at seed time via `byName`. */
type DemoSection = Omit<SectionCreate, 'personId'>

/**
 * Appendix B demo section data (T7): Lena Marchetti's 7 rich sections + Nadia Osei's
 * nameday, keyed by the demo person's `name` (matching `DEMO_ROWS`) so `applyDemoSeed`
 * can resolve `personId = byName.get(name)?.$id`. M10 T0 adds Priya Nair's two (below) — a
 * reachability fix, not decoration: without them the M10 User Test has nothing to fill.
 * M11 T1 adds Felix Brandt's one (below) — his filed capture note's proposal needs a
 * real, existing section to name (D-M11-9, D-M10-2). The remaining 4 demo people
 * intentionally have no entry here — their sections are out of scope for this
 * milestone; later milestones may extend the seed further.
 *
 * Dates are zero-padded `YYYY-MM-DD` — the prototype's un-padded `'2026-3-14'` fails
 * `parseYmd`/`formatBday`'s `/^(\d{4})-(\d{2})-(\d{2})$/` and renders as `'—'`.
 *
 * M11 T1: this became a function of `now`, mirroring `demoPeopleInputs(circles, now)`
 * above, so the three new 🎂-card date inputs (Lena's Gallery opening, Priya's
 * Specialist appointment, Nadia's Flight to Lisbon) are computed relative to the
 * injected `now` instead of hard-coded absolutes — hard-coded absolute dates are
 * exactly why the digest's Dates card was empty by construction before this task (see
 * the M11 T1 brief and the design spec's Reachability section). It is used in exactly
 * two places, `seed.ts` (here, via `applyDemoSeed`) and `seed.test.ts`.
 */
export function demoSections(now: Date): Record<string, DemoSection[]> {
  const plusDays = (n: number) => isoLocalDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n))

  // Every OTHER date value this function emits, hoisted to local consts so the collision guard
  // just below (M15 T0 wave 6) can derive its avoid-set from the seed's own values instead of
  // re-typing them — the exact failure mode review N2/closing-review C-3 found between a re-typed
  // literal and its source. Final review F2: editing one of these six locals updates BOTH the
  // return object and the guard, so THAT direction cannot drift. The reverse direction can: a
  // SEVENTH date value added to the return object below, without also being added to this list, is
  // a hand-maintained enumeration this file cannot detect going stale (measured — a seventh
  // non-sensitive recurring date, byte-identical to the sensitive one on one `now` per year,
  // passes the full suite; see the report). A construction that closed that direction too would
  // derive the guard from the return object itself, which means building `demoSections`'s return
  // value before this guard runs — a larger restructure than a T0 fix wave; recorded as a residual.
  const lenaBirthday = '2026-03-14'
  const lenaCeramicsFair = '2026-07-28'
  const lenaGalleryOpening = plusDays(2)
  const nadiaNameday = '2026-07-25'
  const nadiaFlight = plusDays(5)
  const priyaSpecialist = plusDays(4)

  // M15 T0 wave 6 (design spec CORRECTION LOG; closes closing-review C-1/C-2/C-6): Priya's
  // recurring "Annual check-up" date must stay distinct, UNCONDITIONALLY and for every calendar
  // year, from every OTHER date value this function emits — not just the two *recurring* literals
  // (Lena's Birthday, Nadia's Nameday) wave 5 guarded. Wave 5 covered only those two; the closing
  // review measured a THIRD seed value — Lena's non-recurring Ceramics fair, '2026-07-28' — coinciding
  // at `now = YYYY-07-19` (C-6), and found wave 5's own guard had no oracle distinguishing its
  // month-day comparison from a full-ISO one, which would silently stop being year-proof from 2027
  // onward (C-2): Lena's Birthday and Nadia's Nameday both recur every year at a fixed month-day
  // (`events.ts`'s `occursOn`/`evDate` compare month-day, not full date, for `recurring: true`
  // inputs — which this arm always is), so a guard keyed on a full-date literal only ever protects
  // the literal's own year and silently reopens on every year after it.
  //
  // avoidMonthDays is the month-day (not full-date) component of every other date value above,
  // read from the SAME locals the return object below uses — never re-typed, so editing one of
  // those locals cannot make this list go stale against ITS source (closing-review C-3's exact
  // lesson, applied to the guard itself as well as to the test that observes it). It can still go
  // stale against a NEW date value added to the return object without a matching local hoisted
  // here — see F2 above. Month-day is the right comparison
  // for all six, including the one non-recurring member (Ceramics fair): because Annual check-up
  // is itself always `recurring: true`, it repeats at its OWN month-day every year on the
  // calendar, and the only year that can ever coincide with a fixed non-recurring literal like
  // Ceramics fair is the one where the month-days already match — which is exactly what excluding
  // that month-day prevents, for every year, not only the literal's own.
  //
  // Steps the candidate forward one day at a time, starting at +9 (wave 3's derivation), until it
  // collides with none of `avoidMonthDays` (by month-day). The candidate also stays outside the
  // `plusDays(2)…plusDays(5)` ordering band (see the LOAD-BEARING comment below, re-run by
  // seed.test.ts's "gives the three new dates the exact offsets" oracle) — MEASURED to hold, not
  // enforced by a band term in this loop; see the removed-term note below for why.
  //
  // Termination is bounded, not merely hoped for: consecutive offsets never repeat a month-day
  // within any span this loop can reach (offsets stay within roughly two weeks of the start, far
  // short of a full year — verified directly, not just argued: swept every `now` value of
  // 2024–2030 at every start offset 0–10, and the number of loop iterations always equalled the
  // number of DISTINCT `avoidMonthDays` members consumed, never more), so each rejecting iteration
  // consumes a distinct member of `avoidMonthDays`, whose size is capped at 6 (measured range
  // across the same sweep: 4–6 members). The loop therefore terminates in at most 6 iterations,
  // deterministically, not just "in practice" — this is fixed-size-set-driven, not an unbounded
  // search. (The same sweep's observed worst case was 5 iterations, at start offset 2; at the
  // shipped start offset of 9 the worst case is 1.)
  //
  // M15 T0 fix wave 4 (final review F6, design spec CORRECTION LOG wave 7): this condition used to
  // carry a second term — `(priyaAnnualCheckUp >= plusDays(2) && priyaAnnualCheckUp <=
  // plusDays(5))` — kept deliberately dead on the reasoning that it would go live if a future edit
  // lowered the starting offset into or before the band. The final review measured BOTH of that
  // reasoning's specific claims and found both false: at start offset 0 — `<= 5`, inside the case
  // the comment named — the band term still evaluates true zero times across the full 2024–2030
  // sweep (this loop's own +1 step keeps consuming `avoidMonthDays` members faster than it can
  // reach the band), so "it goes live if the offset drops to <= 5" does not hold at the one offset
  // the comment names. And with the band term deleted AND the starting offset lowered to 3 (the
  // exact future edit the comment said only the band term could catch), three tests went red
  // anyway — `seed.test.ts`'s "computes the four new dated inputs" derivation oracle, its
  // `insideBand` assertion, and its collision test — so "only this half of the condition would
  // catch it" is also false: the test layer already covers that edit, loudly, without this term.
  // The prior version of this comment also claimed the count of `now` values swept was 2,555; the
  // correct figure is 2,557 (366 × 2 leap years + 365 × 5 non-leap years, 2024–2030) — the same
  // sweep's own histogram (`{9: 2536, 10: 21}`) already summed to 2,557, only the stated label was
  // wrong (final review F5). A defensive branch whose two stated justifications are both
  // measurably false is worse than no branch — keeping it would have made it one more of this
  // repo's standing dead-guard residual (the final review's characterization; not independently
  // re-counted here), and `src/data/**` is not coverage-gated, so nothing would ever flag it.
  // Removed; the avoid-set collision term above is the only remaining loop-exit condition.
  const avoidMonthDays = new Set(
    [lenaBirthday, lenaCeramicsFair, lenaGalleryOpening, nadiaNameday, nadiaFlight, priyaSpecialist].map((v) => v.slice(5)),
  )
  let annualOffset = 9
  let priyaAnnualCheckUp = plusDays(annualOffset)
  while (avoidMonthDays.has(priyaAnnualCheckUp.slice(5))) {
    annualOffset += 1
    priyaAnnualCheckUp = plusDays(annualOffset)
  }

  return {
    'Lena Marchetti': [
      {
        title: 'Likes', description: '', sensitive: false, order: 0,
        inputs: [{ type: 'tags', label: 'Likes', value: ['jazz vinyl', 'negronis', 'ceramics', 'trail running', 'early trains', 'Ottolenghi recipes'] }],
      },
      {
        title: 'Dislikes', description: '', sensitive: false, order: 1,
        inputs: [{ type: 'tags', label: 'Dislikes', value: ['cilantro', 'surprise calls', 'small talk about work'] }],
      },
      {
        title: 'Triggers', description: '', sensitive: true, order: 2,
        inputs: [{ type: 'bullets', label: 'Triggers', value: ['Her father was hospitalized in May — let her bring it up first', 'The Studio Ferro exit was messy; avoid "why did you leave"'] }],
      },
      {
        title: 'Habits', description: '', sensitive: false, order: 3,
        inputs: [{ type: 'bullets', label: 'Habits', value: ['Runs Tue & Thu before work', 'Phone off after 21:00 — call earlier', 'Espresso only, never filter'] }],
      },
      {
        title: 'Hobbies', description: '', sensitive: false, order: 4,
        inputs: [{ type: 'bullets', label: 'Hobbies', value: ['Wheel-throwing class on Wednesdays', 'Collects 70s spiritual-jazz pressings', 'Planning a Lisbon slow-travel month'] }],
      },
      {
        title: 'Key dates', description: '', sensitive: false, order: 5,
        inputs: [
          { type: 'date', label: 'Birthday', value: lenaBirthday, recurring: true },
          { type: 'date', label: 'Ceramics fair', value: lenaCeramicsFair, recurring: false },
          // M11 T1 (Reachability): computed from `now`, +2 days — non-sensitive, and on a
          // DIFFERENT person than the sensitive fixture on Priya Nair below, so the 🎂 card
          // renders as more than one row/name rather than a single row that could be a fluke.
          { type: 'date', label: 'Gallery opening', value: lenaGalleryOpening, recurring: false },
        ],
      },
      {
        title: 'Details', description: '', sensitive: false, order: 6,
        inputs: [
          { type: 'choice', label: 'Coffee order', value: 'Oat flat white', options: ['Oat flat white', 'Black', 'Cappuccino'] },
          { type: 'rating', label: 'Closeness', value: 5, max: 5 },
          { type: 'link', label: 'Instagram', value: 'https://instagram.com/example', text: 'instagram.com/lena.ceramics' },
          { type: 'location', label: 'Favourite café', value: { place: 'Bar Luce, Milan', lat: 45.4787, lng: 9.1737 } },
        ],
      },
    ],
    'Nadia Osei': [
      {
        title: 'Key dates', description: '', sensitive: false, order: 0,
        inputs: [
          { type: 'date', label: 'Nameday', value: nadiaNameday, recurring: true },
          // M11 T1 (Reachability): computed from `now`, +5 days — non-sensitive.
          { type: 'date', label: 'Flight to Lisbon', value: nadiaFlight, recurring: false },
        ],
      },
    ],
    // M10 T0 (Reachability): Priya Nair had ZERO sections before this task, so the M10 demo had
    // nothing on her to fill — a blocker, not decoration. Why each value is what it is, so a later
    // reader does not "tidy" it away:
    // - `Employer` is empty and `Home city` is filled. M10 fills EMPTY fields only, so this one pair
    //   demonstrates both halves of that rule: the User Test checks Home city was left alone.
    // - `Health` is sensitive, so the User Test has a section that must never be proposed.
    // - Titles match the starter templates in `seedNewUser`'s `templates` array above (~L23-30), so
    //   the demo account looks like one a user could have built.
    'Priya Nair': [
      {
        title: 'Personal Info', description: '', sensitive: false, order: 0,
        inputs: [{ type: 'fields', label: 'Details', value: [{ k: 'Employer', v: '' }, { k: 'Home city', v: 'Vienna' }] }],
      },
      {
        title: 'Health', description: '', sensitive: true, order: 1,
        inputs: [
          { type: 'bullets', label: 'Notes', value: ['Vegetarian since 2019 — no fish either'] },
          // M11 T1 (D-M11-2, Reachability step 6) — computed from `now`, +4 days. LOAD-BEARING:
          // this is the one dated input in this seed that lives in a SENSITIVE section, so the
          // digest's 🎂 card must exclude it while the Calendar still shows it — that contrast is
          // D-M11-2's whole point, and it must be visible in the demo, not merely unit-tested. The
          // value MUST sort strictly BETWEEN Lena's +2 and Nadia's +5 above, not after both: a
          // regression that leaks this date into the digest then inserts a row in the MIDDLE of
          // the 🎂 card, where no truncation-shaped bug and no "it only ever appended" reading can
          // hide it. Do NOT move this to the end of the array, and do NOT change +4 without also
          // re-checking it still sorts between +2 and +5.
          { type: 'date', label: 'Specialist appointment', value: priyaSpecialist, recurring: false },
          // M15 T0 (RE-2, design spec Reachability): before this task, the only two
          // `recurring: true` inputs anywhere in the seed (Lena's Birthday, Nadia's Nameday
          // above) both lived in NON-sensitive sections, so the milestone's User Test step —
          // "confirm a sensitive section's birthday still appears on the calendar (dates
          // exempt)" — could not be performed. A recurring health check-up is the natural fit
          // for THIS section rather than a new one: a new sensitive section would add a title to
          // the sensitive-chip set search.composition.test.tsx pins as an exact array, for no
          // reachability gain. Appended AFTER the Specialist appointment input above, not before
          // it and not replacing it — that input's own position and `+4` value are pinned by the
          // comment above it and must not move. Month/day only matters for the yearly roll
          // (`events.ts:evDate`); the year `plusDays` computes is arbitrary.
          //
          // M15 T0 wave 3 (design spec CORRECTION LOG): computed from `now`, +9 days by default —
          // mirroring the M11 T1 rule this file already follows everywhere else (demoPeopleInputs,
          // demoSections's other dated inputs): never a hard-coded absolute date, so this data
          // cannot silently expire. A fixed `'2026-11-12'` literal (this task's first attempt) put
          // the value ~3 months past the demo's `now`, so the milestone's User Test step — "confirm
          // a sensitive section's birthday still appears on the calendar" — was only performable
          // after navigating the calendar forward three months; Milestone Rule #2 makes that User
          // Test the deliverable, so the fixed literal was wrong.
          //
          // M15 T0 wave 5/6 (design spec CORRECTION LOG, re-review NR-3, closing-review C-1/C-2/C-6):
          // the actual value is `priyaAnnualCheckUp`, computed above this function's `return` — see
          // that comment block for the guard's full reasoning. Unconditionally distinct (by
          // month-day, every calendar year) from every other date value this function emits, and
          // outside the `plusDays(2) … plusDays(5)` band the comment above pins (Lena's Gallery
          // opening +2, this section's own Specialist appointment +4, Nadia's Flight to Lisbon +5):
          // that band's strict ordering is load-bearing (see the LOAD-BEARING comment above, re-run
          // by `seed.test.ts`'s "gives the three new dates the exact offsets" oracle) and must not
          // gain a fourth date inside it.
          {
            type: 'date', label: 'Annual check-up',
            value: priyaAnnualCheckUp,
            recurring: true,
          },
          // Originally M15 T0 (RE-4, D-M15-5); rescued into M16.0a when M15 was cancelled.
          // `placePins` (map.ts:90) reads every section's `location` input server-side with NO
          // sensitivity check — before this fixture the seed's only `location` input was Lena's
          // non-sensitive Favourite café, so neither the unfixed behaviour (a map pin for
          // sensitive content) nor any fix for it was observable on the demo vault. Both
          // coordinates are non-null — `placePins` (map.ts:101) silently skips a location whose
          // lat/lng are null, so a null-coordinate fixture would be untestable by construction.
          //
          // M16.0a: the fix that was to land in M15 T5 is now M17.1's (see the M16/M17 handoff,
          // "M17.1 map-pin leak"). Until M17.1 lands, this fixture makes a map pin appear for a
          // sensitive location in the running demo — deliberate and known, so the leak is
          // observable rather than theoretical, not a regression. Nothing is deployed.
          { type: 'location', label: 'Clinic', value: { place: 'Grünberg Clinic, Vienna', lat: 48.2082, lng: 16.3738 } },
        ],
      },
    ],
    // M11 T1 (D-M11-9, D-M10-2): Felix had ZERO sections before this task. His filed capture note
    // below names this exact section/label/key in its proposal, and D-M10-2's invariant
    // (`state === 'filed'` ⟺ an applied proposal) requires the value the proposal names to
    // ACTUALLY be here — so if either side changes, change both. `Employer` already holds
    // 'Loop Studio' here (not empty, unlike Priya's Personal Info above): a `'filed'` note
    // records a fill that already happened, not one waiting to happen.
    'Felix Brandt': [
      {
        title: 'Personal Info', description: '', sensitive: false, order: 0,
        inputs: [{ type: 'fields', label: 'Details', value: [{ k: 'Employer', v: 'Loop Studio' }, { k: 'Home city', v: 'Vienna' }] }],
      },
    ],
  }
}

/** A demo capture note minus the runtime-resolved `personId` (T3, D-M9-7). `personName` names a
 * `DEMO_ROWS` person, resolved via `byName` at seed time — mirroring `DemoSection`'s pattern
 * exactly rather than inventing a second resolution mechanism. `offsetSec` is added to
 * `applyDemoSeed`'s injected `now` to produce `capturedAt`, keeping every note's timestamp
 * distinct and deterministic under a test that injects a fixed `now`.
 *
 * The seed assigns `personId` directly instead of running the text through T1's `matchPerson`.
 * Note 1's text names "Priya", and by the time this seeds, the account also has Priya Raman
 * (D-M9-6) — feeding it through the matcher would correctly return `ambiguous` per D15. That is
 * not a contradiction: D15 governs a *fresh* capture being triaged, and a seeded note is a record
 * of a decision already made (the demo narrative is specifically about Priya Nair's new job).
 * Pre-assigning `personId` here is correct. Do not "fix" this by routing it through `matchPerson`.
 *
 * M11 T1 (D-M11-9, D-M10-2) widens this with an optional `state`/`proposal` pair so one demo note
 * can be seeded already `'filed'` rather than `'pending'`.
 */
type DemoCaptureNote = {
  text: string
  personName: string
  offsetSec: number
  /** Omitted = 'pending' (every M9/M10 demo note). 'filed' additionally requires `proposal` and a
   *  `sectionTitle` that resolves on that person — see D-M10-2's invariant, enforced in
   *  `applyDemoSeed` below. */
  state?: 'pending' | 'filed'
  /** D-M10-1's AiProposal minus `sectionId`, which `applyDemoSeed` resolves at seed time (`sectionId`
   *  cannot be a literal here — it's assigned by Appwrite when the section is created). */
  proposal?: Omit<AiProposal, 'sectionId'>
}

/** Appendix B's capture notes (T3, D-M9-7; M11 T1 adds the third). Priya's and Tomas's are
 * verbatim from the prototype (`Social Calendar.dc.html` L1258-1259), including note 1's U+2014 em
 * dash, and are both `pending` text notes with `durationSec: 0`. Priya's note is captured at `now`
 * (`offsetSec: 0`); Tomas's is captured 60 seconds earlier (`offsetSec: -60`); Felix's (M11 T1) 120
 * seconds earlier still (`offsetSec: -120`) — an arbitrary but explicit stagger, chosen so all
 * three rows have distinct `capturedAt` values and so the inbox's newest-first order (T1
 * `compareNotes`) has something to order: Priya's note, the latest one, sorts first.
 *
 * Felix's note is seeded `state: 'filed'` (✦ Life events, D-M11-9) with a proposal that names
 * Felix's own `demoSections` entry above — see D-M10-2's invariant there and in `applyDemoSeed`.
 * Priya's own pending note is untouched: it is M10's User Test and must stay `pending`.
 */
const DEMO_CAPTURE_NOTES: DemoCaptureNote[] = [
  { text: 'Priya started at Loop Studio last week — ask how the new team is', personName: 'Priya Nair', offsetSec: 0 },
  { text: 'Tomas is training for the Prague half marathon in September', personName: 'Tomas Rehak', offsetSec: -60 },
  {
    text: 'Felix moved to Loop Studio — congratulate him',
    personName: 'Felix Brandt',
    offsetSec: -120,
    state: 'filed',
    proposal: {
      sectionTitle: 'Personal Info',
      label: 'Details',
      key: 'Employer',
      value: 'Loop Studio',
      summary: 'New employer → Loop Studio',
    },
  },
]

/** A loose-end thread minus the runtime-resolved `personId` (M11 T1, §3). Both titles are the
 * prototype's own (`Social Calendar.dc.html` L1264-1268), with §18.2's shared-list bug recorded
 * fixed by assigning each to a real person instead of a shared, personless list. */
type DemoThread = { title: string; personName: string }

/** M11 T1's two seeded loose-end threads (§3) — the demo account's first tasks of any kind. Give
 * §5.6's profile Threads card and ◷ Still open demo content they have never had. */
const DEMO_THREADS: DemoThread[] = [
  { title: 'Send Lena the book link — "The Design of Everyday Things"', personName: 'Lena Marchetti' },
  { title: 'Reply to Tomas about the hiking weekend', personName: 'Tomas Rehak' },
]

/**
 * Seven distinctive meeting-note phrases (T0, D-M13-18, corrected 2026-08-03) — `demoInteractionInputs`
 * selects one per interaction by `DEMO_NOTES[(personIndex + k) % DEMO_NOTES.length]`, exactly mirroring
 * how `type` is selected from `INTERACTION_TYPES` on the line immediately above, so this introduces no
 * second selection mechanism. 7 is coprime with `INTERACTION_TYPES.length` (6), so the two cycles
 * decorrelate — the original 6-entry array made `note` and `type` perfectly correlated forever, e.g.
 * `Message` was always paired with the same note. The array must satisfy seven invariants (each pinned
 * as its own test in seed.test.ts): every entry non-empty and distinct; exactly one contains "move"
 * case-insensitively (the roadmap User-Test word); exactly one is longer than 90 characters (so
 * D-M13-8's snippet ellipsis is visible in the running app, not just unit-tested); no entry names a
 * DEMO_ROWS person or contains a date (the modulo pairs any note with any person, and this file
 * already outlaws hard-coded dates, M11-T1); since 7 > 4 (the max interactions per person) with `k`
 * incrementing, every interaction of a given person gets a distinct note; the length itself (7) is
 * pinned by its own assertion, and the array is `as const` (compile-time `readonly` — a TYPE-level
 * guarantee, not `Object.freeze`; nothing stops a runtime `.push` from actually mutating this array,
 * which is why that half is pinned by a `@ts-expect-error` compile check in seed.test.ts rather than
 * a runtime assertion), matching how `INTERACTION_TYPES` is declared `as const` too — that array lives
 * in `src/data/schema.ts` and is imported here, not declared beside this one. Invariant 7: every
 * phrase is CHANNEL-NEUTRAL — no phrase may assert a communication modality (no "call", "dinner",
 * "ran into", "coffee", "at the office", "wrote", "texted", …). `type` is drawn from
 * `INTERACTION_TYPES` independently of `note` (same modulo shape, unrelated arrays), so any modality a
 * phrase asserts will eventually land on a row whose real `type` contradicts it — e.g. a `Message`-type
 * row narrating a face-to-face conversation, or an `In person`-type row whose note says "short call".
 * No choice of array length fixes this; only neutral phrasing does. Added after T0's re-review found
 * the 6→7 length change alone made the contradiction rate WORSE (14/31 → 18/31 rows), because it
 * treated the symptom (correlation) rather than the cause (any phrase asserting a channel at all).
 */
export const DEMO_NOTES = [
  'Talked through the move to the new flat — boxes everywhere, but genuinely excited.',
  'Quick catch-up — mostly family news and not much about work.',
  'Long one about the new job — nervous, but glad about the change.',
  'Ended up going over everything except work for the better part of an hour, which turned out to be exactly what the day needed.',
  'Checked in about the weekend — nothing urgent, just wanted to hear how things were.',
  'Mostly about the trip they are planning; sounds like it is really happening.',
  'Short one while they were walking home — mostly laughing about nothing.',
] as const

/**
 * Pure planner (M12 T1, D-M12-11 — the reachability blocker: `applyDemoSeed` wrote ZERO
 * interactions before this task, so four Insights surfaces were empty by construction on a fresh
 * seed: Interactions-this-month, Logging-streak, Balance-across-circles, and every cadence row's
 * "Actual …" detail, which needs >=2 logged interactions per person). Mirrors `demoPeopleInputs`/
 * `demoSections`: pure, deterministic, computed entirely from the injected `now` plus each
 * person's own `lastContactAt`/`cadence` — never a hard-coded absolute date (the M11 T1 rule, so
 * this data cannot silently expire).
 *
 * Per non-archived person (archived people are excluded from every Insights derivation, D-M12-1):
 * emits up to 4 interactions at `at = lastContactAt - k*intervalMs` for k = 0..3, spaced at the
 * person's OWN cadence interval (`intervalToDays`, the single owner, D-M11-11) so the logged
 * rhythm reads back close to their goal (`actualCadence` ≈ the goal — an honest "logged rhythm
 * matches the goal; the drifting three are simply overdue right now" demo, not a reproduction of
 * the prototype's hand-set drift numbers). The loop stops (breaks) as soon as an entry would fall
 * before `now - 90 days`, keeping every log inside the balance window. k=0 always lands EXACTLY on
 * `lastContactAt` — the timeline, the cadence detail and the overdue math all agree on the same
 * most-recent contact. `type` cycles deterministically through `INTERACTION_TYPES` (not
 * reachability-critical — Insights math ignores it); `note` cycles the same way through `DEMO_NOTES`
 * (D-M13-18, T0) — it IS reachability-critical for M13's Notes chip (search must find `move` in a
 * meeting note), but never affects the Insights math above, which reads only `count` and `at`.
 */
export function demoInteractionInputs(people: PersonDoc[], now: Date): InteractionCreate[] {
  const windowStart = now.getTime() - 90 * 86_400_000
  const inputs: InteractionCreate[] = []
  people.forEach((person, personIndex) => {
    if (person.archived) return
    const intervalMs = intervalToDays(person.cadence) * 86_400_000
    const last = new Date(person.lastContactAt).getTime()
    for (let k = 0; k < 4; k++) {
      const at = last - k * intervalMs
      if (at < windowStart) break
      const type = INTERACTION_TYPES[(personIndex + k) % INTERACTION_TYPES.length]
      const note = DEMO_NOTES[(personIndex + k) % DEMO_NOTES.length]
      inputs.push({ personId: person.$id, type, note, at: new Date(at).toISOString() })
    }
  })
  return inputs
}

/**
 * Idempotent orchestrator for the Settings "Load demo data" button (T7). Skips any
 * demo person that already exists by name (fresh + re-seed + partial re-seed all
 * land here), and resolves each `via` reference to the real `$id` created earlier
 * in this same pass (or already on the account) — topological `DEMO_ROWS` order
 * guarantees a referent is in `byName` before its referrer runs. If a referent is
 * somehow absent, `viaId` is simply omitted rather than crashing the whole seed.
 *
 * Immediately after the people pass, idempotently seeds `demoInteractionInputs(demoPeople, now)`
 * (M12 T1, D-M12-11 — the reachability blocker: 4 Insights surfaces were empty by construction on
 * a fresh seed with zero interactions). The guard is **per person, not per collection**: reads
 * `interactionsRepo.listAll` once and skips a demo person who already has at least one
 * interaction, mirroring the notes/tasks passes' own "a user's own data must never permanently
 * suppress the demo content" property. `demoPeople` is the named DEMO_ROWS people only (their
 * PersonDocs, pre-existing or freshly created this pass) — not a broad re-read of every person on
 * the account — so a real user's own contacts never get fabricated interaction logs from this.
 *
 * After the people (+ interactions) pass, also idempotently seeds `demoSections(now)` (T7; M11 T1 made it a
 * function of `now`) for whichever demo people have section data (currently Lena, Nadia, Priya
 * Nair and Felix): resolves each `personId` via `byName` (skipping a person who's absent, e.g.
 * their circle was missing), then guards on `sectionsRepo.listByPerson` — not on whether the
 * person was just created — so a partial re-seed (person exists, sections don't yet) still fills
 * them in.
 *
 * Next, idempotently seeds `DEMO_CAPTURE_NOTES` (T3, D-M9-7; M11 T1 adds Felix's `'filed'` one).
 * Unlike the sections pass, the guard here is **per note, not per person or per collection**: it
 * reads `captureNotesRepo.listAll` once and skips an individual demo note when a row with that
 * *exact text* already exists. That mirrors the sections pass's own property — "a partial re-seed
 * still fills in what's missing" — at the finer grain the brief calls for, and deliberately does
 * NOT gate on "any capture note exists": a user's own captured note must never permanently
 * suppress the demo notes. A note carrying `state: 'filed'` additionally resolves its
 * `proposal.sectionId` here (Appwrite assigns section ids at creation time, so the literal can't
 * be known ahead of it): it looks up the target person's REAL sections via
 * `sectionsRepo.listByPerson` (which the sections pass above already ran, in this same call, for
 * this same person) and finds the one whose `title` matches `proposal.sectionTitle`. If none
 * matches, the note is skipped entirely — D-M10-2's invariant (`state === 'filed'` ⟺ an applied
 * proposal) forbids seeding a filed note whose named section can't be found.
 *
 * Finally, idempotently seeds `DEMO_THREADS` (M11 T1, §3) — the demo account's first tasks. Same
 * per-item (not per-collection) guard as the notes pass: reads `tasksRepo.listAll` once and skips
 * a demo thread whose exact `title` already exists, so a user's own first task can never
 * permanently suppress the demo threads.
 *
 * Returns `{ created }` = **people** created only; interaction-, section-, capture-note- and
 * thread-seeding are all idempotent side effects and none of them changes that contract.
 */
export async function applyDemoSeed(
  databases: Databases, userId: string, circles: CircleDoc[], now: Date = new Date(),
): Promise<{ created: number }> {
  const plans = demoPeopleInputs(circles, now)
  const existing = await peopleRepo.list(databases)
  // Name -> full PersonDoc (not just $id): the interactions pass below (T1) needs $id + cadence +
  // lastContactAt + archived for every demo person, and `existing` (pre-existing) / `peopleRepo.
  // create`'s return (freshly created) both already carry the full doc — so this one map serves
  // both the existing "resolve a personId by name" passes below AND the interactions pass, with no
  // second `peopleRepo.list` re-read needed.
  const byName = new Map(existing.map((p) => [p.name, p]))
  let created = 0
  // Every demo person's full PersonDoc (pre-existing or freshly created this pass), in DEMO_ROWS order.
  const demoPeople: PersonDoc[] = []
  for (const plan of plans) {
    const existingDoc = byName.get(plan.input.name)
    if (existingDoc) {
      demoPeople.push(existingDoc)
      continue
    }
    const viaId = plan.via ? byName.get(plan.via.name)?.$id : undefined
    const fullInput: PersonInput = viaId ? { ...plan.input, viaId, met: plan.via!.met } : plan.input
    const doc = await peopleRepo.create(databases, userId, fullInput)
    byName.set(doc.name, doc)
    demoPeople.push(doc)
    created++
  }

  // M12 T1 (D-M12-11): idempotent per-person guard, mirroring the notes pass's per-item guard
  // (`noteTexts`) below — reads every existing interaction ONCE and skips a demo person who
  // already has at least one, so a re-seed (or the seed re-running on bootstrap) creates no
  // duplicates. Scoped to `demoPeople` (the named DEMO_ROWS people only, like every other pass in
  // this file) rather than the whole vault, so a real user's own contacts never get fabricated
  // interaction logs from clicking "Load demo data".
  const existingInteractions = await interactionsRepo.listAll(databases)
  const personHasInteraction = new Set(existingInteractions.map((i) => i.personId))
  for (const input of demoInteractionInputs(demoPeople, now)) {
    if (personHasInteraction.has(input.personId)) continue
    await interactionsRepo.create(databases, userId, input, () => now.toISOString())
  }

  for (const [name, sections] of Object.entries(demoSections(now))) {
    const personId = byName.get(name)?.$id
    if (!personId) continue
    const existingSections = await sectionsRepo.listByPerson(databases, personId)
    if (existingSections.length > 0) continue
    for (const section of sections) {
      await sectionsRepo.create(databases, userId, { personId, ...section })
    }
  }

  const existingNotes = await captureNotesRepo.listAll(databases)
  const noteTexts = new Set(existingNotes.map((n) => n.text))
  for (const note of DEMO_CAPTURE_NOTES) {
    if (noteTexts.has(note.text)) continue
    const personId = byName.get(note.personName)?.$id
    if (!personId) continue

    let proposal: AiProposal | null = null
    if (note.state === 'filed') {
      const sections = await sectionsRepo.listByPerson(databases, personId)
      const section = sections.find((s) => s.title === note.proposal!.sectionTitle)
      if (!section) continue
      proposal = { ...note.proposal!, sectionId: section.$id }
    }

    const input: CaptureNoteCreate = {
      text: note.text,
      personId,
      state: note.state ?? 'pending',
      source: 'text',
      durationSec: 0,
      capturedAt: new Date(now.getTime() + note.offsetSec * 1000).toISOString(),
      proposal,
    }
    await captureNotesRepo.create(databases, userId, input, () => now.toISOString())
  }

  const existingTasks = await tasksRepo.listAll(databases)
  const taskTitles = new Set(existingTasks.map((t) => t.title))
  for (const thread of DEMO_THREADS) {
    if (taskTitles.has(thread.title)) continue
    const personId = byName.get(thread.personName)?.$id
    if (!personId) continue
    const input: TaskCreate = {
      personId, listId: '', title: thread.title, desc: '', date: '', looseEnd: true, done: false, order: 0,
    }
    await tasksRepo.create(databases, userId, input, () => now.toISOString())
  }

  return { created }
}
