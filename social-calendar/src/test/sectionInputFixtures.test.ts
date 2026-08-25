import { describe, it, expect } from 'vitest'
import { buildAllArmFixtures, buildBoundaryFixtures } from './sectionInputFixtures'
import type { InputType, SectionInput } from '@/src/data/schema'
import { isoLocalDate, localDateFromISO } from '@/src/domain/events'

// Originally M15 T0 (RE-3); rescued into M16.0a when M15 (encryption) was cancelled. Every
// `D-M15-n` / `T1` / `T3` / encrypt/decrypt reference below is HISTORY explaining why a property is
// shaped the way it is, never a claim about work that is coming — see the builder's own header
// (sectionInputFixtures.ts) for the file's current purpose and where the cited decisions live.
//
// The eleven-arm fixture builder's own oracle. Mirrors seed.test.ts's own
// `ALL_INPUT_TYPES` local pattern (src/data/seed.test.ts:260-262) rather than importing a second
// copy from anywhere — this literal IS the "union" the builder is asserted against, so a future
// twelfth arm added to schema.ts's `SectionInput` requires this list to be updated too (the
// runtime half of the guarantee). CORRECTED 2026-08-12, measured by mutation (add a twelfth arm
// to `SectionInput` alone, run `npx tsc --noEmit`, restore): `sectionInputFixtures.ts`'s own
// `{ [K in InputType]: … }` mapped type does NOT independently catch that omission — it is keyed
// by `InputType` (`schema.ts:74-76`), a hand-maintained union declared separately from
// `SectionInput` (`schema.ts:84-95`, same shape as the M13-N8 `search.ts` residual), so it only
// reacts once `InputType` is also edited. N1 (review 2, fix wave 2): the sentence that used to
// sit here said the compile-time pin's `switch` was "the only in-file failure" and counted "two
// guarantees, not three" — RE-MEASURED at this commit rather than carried forward, because
// `assertArmIsNonDefault` (module scope, below) also switches over a directly-annotated
// `SectionInput` parameter and was never swept into that count. `npx tsc --noEmit` on the same
// mutation (a `SectionInput`-only twelfth arm) now fails with SEVEN errors, not six — five from
// pre-existing exhaustive `switch`es elsewhere in the app (`aiFiling.ts`, `portability.ts`,
// `search.ts`, `InputEditor.tsx`, `InputRenderer.tsx`) and TWO in this file:
// `assertArmIsNonDefault`'s own `const neverArm: never = input`, and the "compile-time pin"
// test's `switch` at the bottom of this file. So there are THREE guarantees here, not two: this
// runtime list, `assertArmIsNonDefault`'s switch, and the compile-time pin's switch.
//
// Set swept — F-1/F-3 (review 3, fix wave 3), RE-SCOPED: the prior sweep here checked only "this
// file or `sectionInputFixtures.ts`" and missed two more instances of the identical falsified
// claim INSIDE THIS SAME FILE — the `exemptOnlyPayload` switch's own D-2 comment and its
// default-arm echo, both said "only the pin fails" when `assertArmIsNonDefault` also does (both
// fixed in this wave, not cited by line number here since this wave's own edits move them) — plus
// a third file the two-file scope excluded outright (`crypto.test.ts`'s `ALL_INPUT_TYPES`
// derivation comment, the paragraph beginning "One gap this derivation does NOT close" — content
// already true, just outside the checked set; G-4, review 4: a prior version of this sentence
// cited that paragraph by line number, `crypto.test.ts:40-46`, correct at `ecaee6a` but made stale
// in THIS SAME COMMIT by fix wave 3's own +24 lines to that file above it — the fourth consecutive
// wave to carry a stale line number in this family forward rather than re-deriving it, so this one
// drops the number rather than repeating the pattern, matching this sentence's own stated policy
// for the two hits immediately above). The property is
// "every comment in T1's changed files stating what a `SectionInput`-only widening does or does
// not break"; the set is DERIVED (`git diff --name-only cd9cd49..HEAD`'s five code files: this
// file, `sectionInputFixtures.ts`, `crypto.ts`, `crypto.test.ts`, `schema.ts`), not chosen.
// `grep -n "SectionInput.-only\|twelfth arm\|only in-file\|errors that did appear"` over that set,
// re-run at this commit: this comment and its mirror in `sectionInputFixtures.ts` (both correct
// here — that mirror was a full hand-maintained duplicate at the time; fix wave 6 (P-1) collapsed
// it to a pointer at that comment after it drifted, see that file), the two further hits above, and
// the one in `crypto.test.ts`.
//
// N-4 (review 5), CORRECTING the claim that used to close this paragraph: "No further instance" was
// asserted of the PROPERTY but measured only of the PATTERN above. A broadened sweep for the bare
// words "twelfth"/"thirteenth" (not just the two-word "twelfth arm") over the same five files finds
// comments the narrower pattern misses, because a backticked type name sits between the two words in
// each ("a twelfth `SectionInput` arm") — the alternative "twelfth arm" cannot match across that gap.
// Two of the misses are true family members ADDED BY THIS TASK'S OWN DIFF, adjudicated here, not
// silently missed: `assertArmIsNonDefault`'s own F8 header, "a twelfth `SectionInput` arm without an
// accompanying `case` here fails" (below), and the R-17 test's own header, "a twelfth `SectionInput`
// arm added without an accompanying `case` HERE fails" (further below). A third pre-existing miss says
// "thirteenth", not "twelfth" — A-4's mutation-family comment further below, "a thirteenth arm added
// to BOTH unions" — which the original pattern had no alternative for at all. Every miss found is
// TRUE, so no false statement resulted from the gap — but the closing claim overstated what the
// pattern had actually checked, the same species this whole comment already corrects twice above.
//
// Fixed two ways. First, the pattern is widened to
// `SectionInput.-only\|twelfth\|thirteenth\|only in-file\|errors that did appear` — dropping "twelfth
// arm"'s trailing word so a backticked type name in between no longer defeats it, and adding
// "thirteenth" as its own alternative — a strict superset of the original. Second, and more
// important: this paragraph deliberately does NOT state how many hits either pattern returns.
// A hit count written here would itself add "twelfth"/"thirteenth" text to this very paragraph,
// inflating the count the instant it is saved — this correction already does, several times over,
// which is why no total appears. That self-reference is not a bug to route around; it is why the
// claim below is scoped to the pattern, not the property: no further instance MATCHING THIS PATTERN,
// re-run by eye, not "no further instance of the property". The pattern is itself the residual, and
// this comment does not claim otherwise. Owner: whoever next widens `SectionInput` independently of
// `InputType` (the same owner G-4's derivation comment, above, already names for that scenario)
// should re-run the widened pattern AND read every comment in the derived five-file set by eye —
// counting the hits is not a substitute for reading them, which is exactly what let the R-17 test's
// own justification comment stand as "adjudicated" while stating something false, further below in
// this file (N-1). P-2 (review 6): a prior version of this sentence located that comment by its
// ordinal position in this exact grep's hit list ("hit #14 of the previous sweep") — an index review
// 6 could not reproduce under the file's own stated pattern in any of three derivable file-set
// orderings (it measured #13, #9 and #8). Dropped in favor of this content anchor, which cannot
// drift the way an ordinal position can: every edit to this file changes hit indices; N-1's target
// does not move.
const ALL_INPUT_TYPES: InputType[] = [
  'text', 'tags', 'bullets', 'fields', 'number', 'date', 'choice', 'toggle', 'rating', 'link', 'location',
]

// F8 (fix wave 1 review): `assertArmIsNonDefault` used to be declared TWICE — once inline as ~30
// straight-line `expect` statements in "gives every arm a non-empty, non-default value" below, and
// again, assertion-for-assertion identical, as this exhaustive `switch` inside the R-17 test. The
// review measured that a single-value mutation (e.g. `toggle.value` true -> false) killed both
// tests together and proposed deleting the flat test on the strength of that. RE-MEASURED, and the
// containment does NOT hold in the direction deletion needs: a COMPOUND mutation — `toggle.value`
// corrupted to `false` AND `'toggle'` simultaneously dropped from this file's own `ALL_INPUT_TYPES`
// — leaves the (then-doubled) switch test GREEN, because its loop `for (const t of ALL_INPUT_TYPES)
// assertArmIsNonDefault(f[t])` never reaches the `toggle` arm once that list omits it, while the
// flat test's hardcoded `f.toggle.value` access is unconditional and still catches the corrupted
// value. (`ALL_INPUT_TYPES`'s own drift is separately, independently caught by the very next test's
// `Object.keys(fixtures)` comparison — but that failure names a SET mismatch, not a wrong VALUE, so
// it is not the same diagnostic the flat test gives.) So the flat test is not strictly redundant:
// it verifies the `toggle` arm's value independently of `ALL_INPUT_TYPES` staying complete, and its
// failure names a wrong VALUE rather than a set mismatch.
//
// N3 (review 2, fix wave 2): the prior version of this sentence claimed the flat test is "the only
// assertion in this file" with that property — FALSIFIED, measured by a second compound mutation:
// `number.value` (840317 -> 0) corrupted AND `'number'` simultaneously dropped from
// `ALL_INPUT_TYPES`. Result: THREE tests die, not one — the flat test, "exports all eleven...", and
// `gives number.value and rating.value a form no updatedAt timestamp can ever contain (A-1)` below
// (which reads `f.number.value` hardcoded and asserts `String(...).length > 4`, independently of
// `ALL_INPUT_TYPES`). `documents why choice/toggle... (named limitations, not gaps)`'s
// `expect(f.choice.options).toContain(f.choice.value)` is a third such assertion in this file. The
// claim is true of the `toggle` arm specifically, per the mutation two paragraphs up, and false as
// the blanket "only assertion" statement it was written as — the diagnostic-quality argument above
// (a set-mismatch failure names no wrong value; this one does) is what carries the decision to keep
// the flat test, not a uniqueness claim.
//
// Fixed by removing the DUPLICATION without removing either test's coverage: this function is now
// declared ONCE, at module scope, and both tests call it — the flat test with eleven hardcoded
// `f.<key>` calls (preserving its `ALL_INPUT_TYPES`-independence, per the measurement above), the
// R-17 test with the `ALL_INPUT_TYPES`-driven loop (preserving its compiler-enforced arm-SET
// guarantee, per F1: a twelfth `SectionInput` arm without an accompanying `case` here fails
// `npx tsc --noEmit` at this function's own `const neverArm: never = input`). There is exactly one
// hand-maintained copy of the per-arm assertions now, not two — the divergence risk the review's
// "keep with disclosure" alternative would have had to name an owner for is eliminated structurally
// rather than disclosed.
function assertArmIsNonDefault(input: SectionInput): void {
  switch (input.type) {
    case 'text':
      expect(input.value).not.toBe('')
      break
    case 'tags':
      expect(input.value.length).toBeGreaterThan(0)
      for (const tag of input.value) expect(tag).not.toBe('')
      break
    case 'bullets':
      expect(input.value.length).toBeGreaterThan(0)
      for (const bullet of input.value) expect(bullet).not.toBe('')
      break
    case 'fields':
      expect(input.value.length).toBeGreaterThan(0)
      for (const pair of input.value) {
        expect(pair.k).not.toBe('')
        expect(pair.v).not.toBe('')
      }
      break
    case 'number':
      expect(input.value).not.toBeNull()
      expect(input.value).not.toBe(0)
      expect(input.value).not.toBe(-0)
      break
    case 'date':
      expect(input.value).not.toBe('')
      expect(input.value).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(isoLocalDate(localDateFromISO(input.value))).toBe(input.value)
      expect(input.recurring).toBe(true)
      break
    case 'choice':
      expect(input.value).not.toBe('')
      expect(input.options.length).toBeGreaterThan(0)
      for (const option of input.options) expect(option).not.toBe('')
      expect(input.options).toContain(input.value)
      break
    case 'toggle':
      expect(input.value).toBe(true)
      break
    case 'rating':
      expect(input.value).not.toBe(0)
      expect(input.value).not.toBe(-0)
      expect(input.max).not.toBe(0)
      expect(input.max).not.toBe(-0)
      break
    case 'link':
      expect(input.value).not.toBe('')
      expect(input.text).not.toBe('')
      break
    case 'location':
      expect(input.value.place).not.toBe('')
      expect(input.value.lat).not.toBeNull()
      expect(input.value.lat).not.toBe(0)
      expect(input.value.lat).not.toBe(-0)
      expect(input.value.lng).not.toBeNull()
      expect(input.value.lng).not.toBe(0)
      expect(input.value.lng).not.toBe(-0)
      break
    default: {
      const neverArm: never = input
      throw new Error(`unreachable arm: ${JSON.stringify(neverArm)}`)
    }
  }
}

describe('buildAllArmFixtures', () => {
  it('exports all eleven SectionInput arms, each keyed by its own type discriminant', () => {
    const fixtures = buildAllArmFixtures()
    expect(Object.keys(fixtures).sort()).toEqual([...ALL_INPUT_TYPES].sort())
    for (const t of ALL_INPUT_TYPES) {
      expect(fixtures[t].type).toBe(t)
    }
  })

  // Mutation check: replace any one arm's value with its zero-value ('', [], null, false, 0) and
  // this is the test that goes red. `toggle` is deliberately `true`, not `false` — the one value a
  // "did we round-trip it" oracle cannot distinguish from a dropped field (see the header comment
  // in sectionInputFixtures.ts); a `false` toggle fixture is T1's job to add, not a gap here.
  // Review N3: `tags`/`bullets`/`choice.options` get the ELEMENT check already applied to
  // `fields.value` (an aggregate `.length` check alone lets `['', '']` through — falsy before and
  // after any transformation, i.e. untestable by construction, while the array itself stays
  // non-empty and its serialized form stays distinct from every other arm's). Review N4:
  // `location.value.lat`/`lng` get `not.toBe(0)`, matching the `not.toBe(0)` rule already applied
  // to `number.value`/`rating.value`/`rating.max` — `not.toBeNull()` alone lets `0` through.
  // Closing-review C-4: every one of those five `not.toBe(0)` guards also gets an explicit
  // `not.toBe(-0)`, swept across ALL five (not just the two the review measured). `.toBe`/
  // `.not.toBe` use Object.is semantics, and Object.is(-0, 0) is false, so `-0` satisfies
  // `not.toBe(0)` even though it is the same falsy zero value the rule exists to reject. Not
  // pedantic: JSON.parse(JSON.stringify(-0)) is 0, and expect(0).toBe(-0) FAILS under Object.is —
  // so a `-0` fixture would hand a JSON round-trip oracle (T1's) a phantom failure on a CORRECT
  // implementation, the exact class of bug brief §7's trap list warns about.
  //
  // F8 (fix wave 1 review): now calls the module-scoped `assertArmIsNonDefault` (declared above
  // this describe block) once per arm, via eleven HARDCODED calls rather than a loop over
  // `ALL_INPUT_TYPES` — that hardcoding is deliberate and load-bearing, not a style choice: it is
  // what keeps this test's coverage independent of `ALL_INPUT_TYPES` staying correct (measured; see
  // the function's own header comment for the compound mutation that depends on this). D-5's
  // original finding (a twelfth arm gains no line here) is unchanged in kind — this is still a
  // human edit either way for a genuinely new arm — but the ~30 assertion lines are no longer a
  // SECOND hand-typed copy of the switch below; there is one implementation, called twice.
  it('gives every arm a non-empty, non-default value', () => {
    const f = buildAllArmFixtures()
    assertArmIsNonDefault(f.text)
    assertArmIsNonDefault(f.tags)
    assertArmIsNonDefault(f.bullets)
    assertArmIsNonDefault(f.fields)
    assertArmIsNonDefault(f.number)
    assertArmIsNonDefault(f.date)
    assertArmIsNonDefault(f.choice)
    assertArmIsNonDefault(f.toggle)
    assertArmIsNonDefault(f.rating)
    assertArmIsNonDefault(f.link)
    assertArmIsNonDefault(f.location)
  })

  // M15 T1, R-17 (design-spec CORRECTION LOG wave 8 / approval-review-3 §8): a REAL drift
  // detector for the test immediately above, closing D-5's disclosed gap. That test is ~30
  // hand-typed assertion lines with no derivation — a twelfth arm gains no line there, and no
  // COMPILER check enforces that it should; only a human remembering to add a case would catch it.
  //
  // N-1 (review 5), REMOVING a stale count rather than re-pinning it: a prior version of this
  // comment claimed a value-shrink mutation "kills only that one test, 8/9, and nothing else
  // observes it" — false at HEAD, measured: `toggle.value` shrunk `true` -> `false`, `npx vitest run
  // src/domain/crypto.test.ts src/test/sectionInputFixtures.test.ts` -> 2 failed | 32 passed (34).
  // The R-17 test immediately below, which loops `assertArmIsNonDefault` over every arm, dies
  // alongside the flat test above — and this file carries 13 tests, not 9. That count was never
  // load-bearing for what R-17 proves: the guarantee this test adds is COMPILE-TIME (a twelfth arm
  // without a matching `case` fails `tsc --noEmit` at `assertArmIsNonDefault`'s own
  // `const neverArm: never = input` — measured immediately below, "Measured: adding a twelfth arm to
  // `SectionInput` ALONE... fails... at THIS switch's own `const neverArm: never = input` line"),
  // not "how many other tests happen to also die if a value is corrupted." The guarantee argued
  // below does not restate that count — it cannot rot there because it is never written there.
  //
  // P-3 (review 6), CORRECTING this paragraph's own closing claim: the sentence used to say the
  // count was "left unstated here so it cannot rot again" — false of ITS OWN paragraph, which states
  // `2 failed | 32 passed (34)` and "13 tests, not 9". Both numbers are correct
  // today (re-measured this wave), but they are a DATED VERIFICATION RECORD of N-1's fix, not the
  // justification for R-17, and they WILL go stale the next time this file gains or loses a test —
  // same as they already went stale once (N-1's own "8/9" was itself carried forward unmeasured).
  // Disclosed, not reworded away: whoever next changes this file's test count should re-measure this
  // record or delete it; it does not self-update.
  //
  // This test cannot claim the identical guarantee the test above lacks — writing a case per arm
  // is still a human edit either way. What it adds is a DIFFERENT, stronger guarantee: a twelfth
  // `SectionInput` arm added without an accompanying `case` HERE fails `npx tsc --noEmit` (gate
  // 2), it does not silently compile and silently skip that arm's assertions. Same shape as this
  // file's own "compile-time pin" test below and the exempt-data-containment switch above — an
  // exhaustive `switch` over `input.type` with NO live `default`, so the unreachable default's
  // parameter narrows to `never` only when every arm has a case; a widened union without a
  // matching case fails that narrowing and `tsc` reports it there.
  //
  // Scope, stated precisely and RE-MEASURED (a prior version of this comment carried D-2's
  // limitation for the OTHER two switches across to this one — wrong, because the construction is
  // different): `assertArmIsNonDefault`'s parameter is annotated `input: SectionInput` directly
  // (N6, review 2, fix wave 2: corrected from "below" — the F8 hoist moved its signature to module
  // scope, above this describe block, not below it — see its signature above), so `tsc` checks
  // this switch's exhaustiveness against the full
  // `SectionInput` union itself, not against whatever type the caller's argument happened to carry.
  // Measured: adding a twelfth arm to `SectionInput` ALONE (schema.ts, `InputType` left at eleven)
  // fails `npx tsc --noEmit` at THIS switch's own `const neverArm: never = input` line, in addition
  // to the compile-time pin test below — both fire, because both switch on a directly-annotated
  // `SectionInput` parameter. Contrast the ONE `f[t]`-scrutinee switch (N6, review 2, fix wave 2:
  // corrected from "in this file" — `exemptOnlyPayload`'s switch, at the "keeps every OTHER
  // ciphertext arm's plaintext..." test below, IS in this file) and the `InputType`-keyed mapped
  // type in `sectionInputFixtures.ts`, a different file (F-4, review 3, fix wave 3: a prior version
  // of this sentence called both "the other two `f[t]`-scrutinee switches" — false, measured:
  // `grep -n "switch ("` over both fixture files returns exactly THREE switches, all in THIS file
  // — this one, `exemptOnlyPayload`'s, and the compile-time pin's — and zero in
  // `sectionInputFixtures.ts`. So there is exactly ONE `f[t]`-scrutinee switch, not two; the
  // second item is a mapped type, which has no scrutinee and is not a switch at all): both are
  // parameterised through `InputType`, not through `SectionInput` — `exemptOnlyPayload`'s via
  // `const input = f[t]`, the mapped type via `{ [K in InputType]: … }` itself — so a
  // `SectionInput`-only edit leaves each at the old eleven-arm count and neither reacts. That is
  // D-2's correct, narrower claim, and it is about those two constructions, not this one.
  // F8 (fix wave 1 review): `assertArmIsNonDefault` is now the single module-scoped function
  // declared above this describe block (see its header comment there) — this test's own job is
  // just the exhaustive dispatch (compiler-enforced arm-SET coverage) plus the ALL_INPUT_TYPES-
  // driven loop (runtime arm-SET coverage, backstopped by "exports all eleven..." above).
  it('R-17: a twelfth arm gains no assertion here without failing tsc first (compiler-enforced, not hand-swept)', () => {
    const f = buildAllArmFixtures()
    for (const t of ALL_INPUT_TYPES) assertArmIsNonDefault(f[t])
  })

  // Review N5: no `label` was asserted anywhere in this file, and `label` is the field
  // `events.ts:50` renders as the calendar event title (server-side, sensitive sections
  // included) — the exact surface the milestone's RE-2 User Test step reads. Distinct labels
  // matter because a labelless-render bug that swapped two arms' labels would otherwise be
  // invisible to every other assertion in this file (they key off `f.<type>`, not off the label
  // text). Mutation check: blank any one arm's label, or collide two arms' labels, and this test
  // goes red.
  it("gives every arm a non-empty label, distinct from every other arm's", () => {
    const f = buildAllArmFixtures()
    const labels = ALL_INPUT_TYPES.map((t) => f[t].label)
    for (const label of labels) expect(label).not.toBe('')
    expect(new Set(labels).size).toBe(labels.length)
  })

  // Mutation check: collapse any two arms' `.value` to the same literal (e.g. copy `text`'s value
  // onto `choice`) and this is the test that goes red — a round-trip oracle keyed on "does the
  // decrypted value match the plaintext fixture" cannot tell "encrypted arm 3" from "encrypted arm
  // 7" once two arms share a value, per brief §4 / design-spec §7 (M14 wave 54's sweep rule).
  it("gives every arm's value a serialized form distinct from every other arm's", () => {
    const f = buildAllArmFixtures()
    const serialized = ALL_INPUT_TYPES.map((t) => JSON.stringify(f[t].value))
    expect(new Set(serialized).size).toBe(serialized.length)
  })

  // Final review F4 / design spec CORRECTION LOG wave 7: the test above proves cross-ARM
  // distinctness, which D-M15-11's byte-level oracle NEEDS but is not enough on its own — that
  // oracle asserts on a section's EXEMPT data, and nothing above checked that. Builds the payload
  // of every ARM-LEVEL exempt field this builder can see (every arm's `label`/`type`,
  // `choice.options`, `rating.max`, `link.text`, `date.value`, `date.recurring` — seven of
  // D-M15-4's thirteen exempt fields) and asserts each remaining ciphertext arm's plaintext cannot
  // be found in it.
  //
  // Approval review A-1 (2026-08-13): D-M15-4's other six exempt fields (`personId`, `title`,
  // `description`, `sensitive`, `order`, `updatedAt`) are SECTION-level, not arm-level — this
  // builder produces no section, so it asserts none of the six; T10 must, against a real
  // `SectionDoc`. `choice` and `toggle` are excluded here — see the builder's header comment and
  // the documentation test immediately below for why both are structural exemptions, not gaps this
  // fixture could close. `number` and `rating` are NOT excluded and NOT structural: their old
  // literals (`17`, `4`) leaked against the complete thirteen-field set even though they passed
  // against this seven-field payload (`rating.value: 4` is a substring of `location.value.lat:
  // 12.345`, which is itself ciphertext under a correct implementation — a coincidence of this
  // payload's OTHER ciphertext arms, not evidence of safety against `updatedAt`/`order`). Fixed by
  // widening both to 6-digit literals (see the header comment for why that is not just "less
  // likely" but, against `updatedAt`, structurally impossible) — see the dedicated test below.
  //
  // Mutation check: remove `choice`/`toggle` from the exclusion list below and this test goes red
  // on both (the exact failure this property exists to distinguish from a real leak); change
  // `rating.value` to `5` (equal to `rating.max`, itself exempt) and this test goes red on
  // `rating`.
  //
  // Approval review A-2 (2026-08-13): the check above compared whole SERIALIZED values, so an
  // element-level leak of the collection arms was invisible — e.g. exempt `link.text:
  // 'bravo-tag-one'` (a literal ELEMENT of the ciphertext `tags` arm) or exempt `text.label:
  // 'charlie bullet one'` (an element of `bullets`) both passed 8/8. A collection arm's ELEMENTS
  // are the plaintext an encrypt pass must not leak, not only its serialized whole, so `tags`/
  // `bullets` are checked element-by-element and `fields` is checked per `k`/`v`. Mutation check:
  // set `link.text` to `'bravo-tag-one'` (a `tags` element) or `text.label` to `'charlie bullet
  // one'` (a `bullets` element) and this test goes red.
  //
  // Approval review B-1 (second pass, 2026-08-13): A-2's fix-shape sentence ("for tags/bullets
  // iterate the elements; for fields iterate k and v") named three of the FOUR composite-valued
  // arms — `LocationValue` (`schema.ts:79`: `{ place: string; lat: number | null; lng: number |
  // null }`) is the fourth, and it fell into this switch's `default:`, comparing one whole
  // serialized `{place,lat,lng}` object. That object literal can never appear inside
  // `exemptOnlyPayload` under any single-field mutation, so the assertion was untestable-by-
  // construction for `location`: measured before this fix by exempting `link.text` to the verbatim
  // `location.value.place` and, separately, exempting `rating.max` to the verbatim
  // `location.value.lat` — both survived (`exit 0`, all 9 tests green). Fixed by giving `location`
  // its own case, decomposing `place`/`lat`/`lng` the way `fields` decomposes `k`/`v` (`lat`/`lng`
  // being numbers does not weaken the argument — a leaked numeric coordinate is exactly as much a
  // privacy failure as a leaked string, and D-M15-5's own text calls coordinates "the sensitive
  // content of a location input"; nothing gives them less protection than a string leaf).
  //
  // The set this switch CASES is not "the three named composite arms" — it is ALL ELEVEN
  // `SectionInput` arms (`schema.ts:84-95`), each cased explicitly below with no live `default:`.
  // (The set it actually RANGES OVER at runtime is narrower: the eight-member
  // `ARMS_THAT_MUST_NOT_LEAK_INTO_EXEMPT_DATA` filtered below — `date`/`choice`/`toggle` are
  // cased, and throw loudly if ever reached, but the filter keeps the loop from reaching them.)
  // D-2 (third approval review, 2026-08-13), measured: a twelfth arm added to `schema.ts`'s
  // `SectionInput` ALONE does NOT make THIS switch's `never`-typed default fail `tsc --noEmit`
  // (gate 2) — its scrutinee is `f[t]`, keyed by `InputType` (`schema.ts:74-76`) exactly as
  // `sectionInputFixtures.ts:40-48` already explains for the builder's mapped type, so it needs
  // `InputType` widened too, not just `SectionInput`. F-1 (review 3, fix wave 3): a prior version
  // of this comment said that, on that same mutation, "only the compile-time pin at the bottom of
  // this file fails" — false. RE-MEASURED (M1 re-run, this wave): `npx tsc --noEmit` on that
  // mutation errors at TWO in-file sites, not one — `assertArmIsNonDefault`'s default (module
  // scope, above, its own `const neverArm: never = input`) ALSO fails, alongside the pin's
  // `assertNever(input)` call. Corrected: it fails at the pin AND at `assertArmIsNonDefault`, not
  // at this switch — this switch's own non-failure is the one true half of the original claim
  // (`schema.ts` restored byte-exact both times).
  it("keeps every OTHER ciphertext arm's plaintext out of the section's exempt data (D-M15-4/wave 7)", () => {
    const f = buildAllArmFixtures()
    const exemptOnlyPayload = JSON.stringify({
      labels: ALL_INPUT_TYPES.map((t) => f[t].label),
      types: ALL_INPUT_TYPES.map((t) => f[t].type),
      choiceOptions: f.choice.options,
      ratingMax: f.rating.max,
      linkText: f.link.text,
      dateValue: f.date.value,
      dateRecurring: f.date.recurring,
    })
    // A-4: ARMS_THAT_MUST_NOT_LEAK_INTO_EXEMPT_DATA (below) is derived from ALL_INPUT_TYPES rather
    // than a second hand-typed literal — the eight ciphertext arms minus the two structural
    // exemptions (`choice`, `toggle`) and the one arm-level-exempt one (`date`). A twelfth arm
    // added to `ALL_INPUT_TYPES` flows into THIS set automatically instead of silently going
    // unchecked. G-1 (review 4), CORRECTING a false claim: a prior version of this parenthetical
    // said the addition was "already required by the compile-time pin below and by test 1 above"
    // — false for the pin, measured (mutation: drop 'toggle' from `ALL_INPUT_TYPES` above, with
    // `toggle.value` flipped true->false in the builder so the corrupted value has no other
    // oracle): `npx tsc --noEmit` exits 0, 0 lines. The pin (below) switches on `input.type`
    // directly and never references `ALL_INPUT_TYPES` at all, so it cannot react to this list
    // shrinking. Only test 1 above ("exports all eleven SectionInput arms...", via
    // `Object.keys(fixtures).sort()` against `[...ALL_INPUT_TYPES].sort()`) enforces this list's
    // membership — a runtime assertion, not a compile-time one — and the same mutation kills it
    // together with "gives every arm a non-empty, non-default value" (2 deaths, 32/34 passed).
    //
    // Approval review B-2 (second pass, 2026-08-13), CORRECTING this comment's prior over-claim:
    // that derivation closes drift for the ARMS list only. `exemptOnlyPayload`, immediately above,
    // is a SEPARATE hand-typed enumeration — seven of D-M15-4's arm-level exempt fields (`labels`,
    // `types`, `choiceOptions`, `ratingMax`, `linkText`, `dateValue`, `dateRecurring`) — with no
    // derivation and no drift detector: deleting `linkText: f.link.text,` from it above still
    // passes 13/13 (measured at THIS commit; G-6, review 4, CORRECTING a stale count — a prior
    // version of this sentence said "9/9 ... the file has carried nine tests, not eight, since
    // 51b7389", true when D-4 wrote it but not re-derived across the two fix waves since, which
    // added four tests to this file). Re-derive, don't carry forward: `npx vitest run
    // src/test/sectionInputFixtures.test.ts` gives the count as of any given commit. A twelfth arm carrying its own arm-level exempt field is the ORDINARY
    // case, not the exotic one — three of the current eleven already do (`choice.options`,
    // `rating.max`, `link.text`) — and such an arm would enter `ARMS_THAT_MUST_NOT_LEAK_INTO_EXEMPT_DATA`
    // via the derivation above while its own exempt field silently does NOT enter
    // `exemptOnlyPayload`, so the property this test asserts would quietly stop covering it. This
    // comment previously claimed that drift was "closed here rather than repeated" — false for this
    // half: A-4 closed it for the arms and left it open for the fields, in this same expression.
    // Building a real detector (deriving `exemptOnlyPayload`'s composition from one
    // D-M15-4-shaped declaration instead of eight hand-typed keys) is larger than a fix wave and
    // naturally lands with T3's union widening (D-M15-3) — not attempted here. This comment
    // DISCLOSES the gap rather than claiming it closed.
    const ARMS_THAT_MUST_NOT_LEAK_INTO_EXEMPT_DATA: InputType[] = ALL_INPUT_TYPES.filter(
      (t) => t !== 'date' && t !== 'choice' && t !== 'toggle',
    )
    for (const t of ARMS_THAT_MUST_NOT_LEAK_INTO_EXEMPT_DATA) {
      const input = f[t]
      switch (input.type) {
        case 'tags':
        case 'bullets':
          for (const element of input.value) {
            expect(exemptOnlyPayload).not.toContain(JSON.stringify(element))
          }
          break
        case 'fields':
          for (const pair of input.value) {
            expect(exemptOnlyPayload).not.toContain(JSON.stringify(pair.k))
            expect(exemptOnlyPayload).not.toContain(JSON.stringify(pair.v))
          }
          break
        case 'location':
          // B-1: LocationValue's three sub-fields, checked individually — the same shape as
          // `fields`' k/v above. `lat`/`lng` are numbers, so `JSON.stringify` yields an unquoted
          // digit string, matching how `number`/`rating` are checked below (raw digits, no
          // quotes). D-3 (third approval review, 2026-08-13), measured: `link.value` is a STRING
          // (the url, `schema.ts:94`), so it is quote-anchored like `place`/`tags`/`bullets`/
          // `fields`, not raw like `number`/`rating` — confirmed by exempting `link.text` to the
          // verbatim `link.value`: the assertion fails on `'"https://example.com/golf-fixture"'`,
          // WITH quotes. This is the asymmetry R-11 (T10) exists to read; get it backwards here and
          // a T10 reader draws the wrong conclusion about which arms need a structural oracle.
          expect(exemptOnlyPayload).not.toContain(JSON.stringify(input.value.place))
          expect(exemptOnlyPayload).not.toContain(JSON.stringify(input.value.lat))
          expect(exemptOnlyPayload).not.toContain(JSON.stringify(input.value.lng))
          break
        case 'text':
        case 'number':
        case 'rating':
        case 'link':
          expect(exemptOnlyPayload).not.toContain(JSON.stringify(input.value))
          break
        case 'date':
        case 'choice':
        case 'toggle':
          // Structurally excluded by the filter above (see the builder's header comment and the
          // "named limitations" test below for why). Reachable only if that filter regresses, in
          // which case this must fail loudly rather than silently fall through a `default:`.
          throw new Error(
            `${input.type} must be filtered out of ARMS_THAT_MUST_NOT_LEAK_INTO_EXEMPT_DATA before this switch runs`,
          )
        default: {
          // B-1: no live `default:` left — every one of the eleven `SectionInput` arms
          // (`schema.ts:84-95`) has an explicit case above, so this branch only compiles because
          // `input` has narrowed to `never` here. D-2 (third approval review, 2026-08-13): this is
          // NOT "the same guarantee" as the pin test below (see the corrected header comment
          // above) — it fires only when `InputType` is widened in step with `SectionInput`, which
          // is what A-4's own mutation family tests (a thirteenth arm added to BOTH unions).
          // Measured live here by that same family: this switch fails to compile (`neverArm`
          // assignment below, TS2322) exactly when the pin's `assertNever(input)` call also fails.
          // F-1 (review 3, fix wave 3): a prior version of this line said "A `SectionInput`-only
          // edit fails only at the pin" — false; it fails at the pin AND at
          // `assertArmIsNonDefault`'s default (module scope, above), not at this switch (measured,
          // see the corrected comment at this switch's `default:` above, ~10 lines up).
          const neverArm: never = input
          throw new Error(`unreachable arm: ${JSON.stringify(neverArm)}`)
        }
      }
    }
  })

  // Approval review A-1 (2026-08-13): direct evidence for the header's "structurally impossible"
  // claim about `updatedAt`, not just an assertion of it. `sectionsRepo.ts:105-106` puts
  // `updatedAt = new Date().toISOString()` into the exact bytes `databases.updateDocument` writes
  // on every call. That format (`YYYY-MM-DDTHH:mm:ss.sssZ`) separates every digit run with a
  // non-digit character, and its longest run is the 4-digit year — so no contiguous digit
  // substring of length 5+ can ever occur in it. `840317`/`629451` are both 6 digits.
  //
  // Honest split of what each half below actually catches, so neither half over-claims (the same
  // standard A-3 applies to the "named limitations" test): the LENGTH assertions are what is
  // mutation-sensitive to a REGRESSED fixture value — shrink either literal back to 1-4 digits
  // (measured: `rating.value → 4` fails `ratingStr.length` at `1 not > 4`) and they catch it. The
  // `toContain` loop against real `toISOString()` samples does NOT add independent regression
  // detection on top of that — given the length check already holds, the format argument above
  // guarantees `toContain` can never fail on its own (verified: a sweep of `Date.UTC` values across
  // every field, checked for the longest contiguous digit run present in any `toISOString()`
  // output, found `4`, never `5`). What it DOES catch is the format argument itself being wrong —
  // a Node/engine version, a locale, or a leap-second edge case that made `toISOString()` violate
  // the assumed shape would show up here even though the length check would still pass. Kept
  // deliberately as a cross-check on the CLAIM, not represented as a second independent check on
  // the FIXTURE.
  it('gives number.value and rating.value a form no updatedAt timestamp can ever contain (A-1)', () => {
    const f = buildAllArmFixtures()
    const numberStr = String(f.number.value)
    const ratingStr = String(f.rating.value)
    expect(numberStr.length).toBeGreaterThan(4)
    expect(ratingStr.length).toBeGreaterThan(4)
    for (let month = 0; month < 12; month++) {
      const iso = new Date(Date.UTC(
        2026, month, (month % 28) + 1, month, (month * 7) % 60, (month * 13) % 60, (month * 91) % 1000,
      )).toISOString()
      expect(iso).not.toContain(numberStr)
      expect(iso).not.toContain(ratingStr)
    }
  })

  // Documents WHY `choice` and `toggle` are excluded from the containment check above, rather than
  // silently omitting them. See F4's report for what would falsify each.
  it('documents why `choice` and `toggle` cannot join the exempt-data containment check (named limitations, not gaps)', () => {
    const f = buildAllArmFixtures()
    // choice: the arm's own schema invariant (`schema.ts:91`) makes this membership REQUIRED, and
    // `choice.options` is itself exempt plaintext — so the collision is intentional, not a leak.
    // FALSIFIABLE: this asserts the actual premise the exemption rests on — a fixture that stopped
    // upholding `choice.value ∈ choice.options` would fail this line.
    expect(f.choice.options).toContain(f.choice.value)
    // toggle: a boolean's domain has exactly two members, and the exempt `date.recurring` field
    // draws from that SAME two-member domain — so no value `toggle.value` could take is absent
    // from a section's exempt data.
    //
    // Approval review A-3 (2026-08-13), measured (R37: `toggle.value → false` kills only "gives
    // every arm a non-empty, non-default value", not this line): unlike the `choice` assertion
    // above, the two lines below are NOT falsifiable. `booleanDomain = [true, false]` contains any
    // `boolean` by the type system alone — `toggle.value` and `date.recurring` are both typed
    // `boolean`, so `expect(booleanDomain).toContain(...)` holds for every value either could ever
    // take. No mutation of this fixture can make either line fail; they are left in as literal
    // documentation of the domain the argument above appeals to (readable, checked by `tsc`, but
    // not a mutation-sensitive test), not dressed up as a measurement. The argument itself is
    // correct, and stronger than stated here: `sensitive` (D-M15-4) is a SECOND exempt boolean, so
    // the limitation survives even if `date.recurring` were ever removed from the exempt set —
    // `sensitive` belongs to the `SectionDoc` wrapper this builder does not produce (see the Scope
    // boundary note in `sectionInputFixtures.ts`'s header), so it is recorded here rather than
    // asserted.
    const booleanDomain = [true, false]
    expect(booleanDomain).toContain(f.toggle.value)
    expect(booleanDomain).toContain(f.date.recurring)
  })

  // Each call must hand back an independent object graph — a shared singleton would let one
  // consumer's in-place mutation (e.g. `fixtures.tags.value.push(...)`) leak into every other
  // consumer's fixtures across the same test run, exactly the hazard `demoSections(now)` (which
  // this builder mirrors) already avoids by being a factory rather than a bare const.
  // Review N1: the identity-freshness check is looped over the WHOLE eleven-member set (not just
  // `tags`), and extended to the two array containers (`bullets.value`, `choice.options`) and the
  // nested `FieldPair` object (`fields.value[0]`) that were previously unchecked — hoisting any of
  // these four to a module-level shared const, individually or together, satisfied `toEqual`
  // (deep equality) while corrupting every consumer sharing the same test run; the mutation probe
  // below is extended to match, past `tags`.
  it('returns a fresh object graph on every call (no shared mutable state across consumers)', () => {
    const a = buildAllArmFixtures()
    const b = buildAllArmFixtures()
    expect(a).toEqual(b)
    expect(a).not.toBe(b)
    for (const t of ALL_INPUT_TYPES) {
      expect(a[t]).not.toBe(b[t])
    }
    expect(a.tags.value).not.toBe(b.tags.value)
    expect(a.bullets.value).not.toBe(b.bullets.value)
    expect(a.fields.value).not.toBe(b.fields.value)
    expect(a.fields.value[0]).not.toBe(b.fields.value[0])
    expect(a.choice.options).not.toBe(b.choice.options)
    expect(a.location.value).not.toBe(b.location.value)

    a.tags.value.push('mutated')
    expect(b.tags.value).not.toContain('mutated')
    a.bullets.value.push('mutated')
    expect(b.bullets.value).not.toContain('mutated')
    a.choice.options.push('mutated')
    expect(b.choice.options).not.toContain('mutated')
    a.fields.value[0].v = 'mutated'
    expect(b.fields.value[0].v).not.toBe('mutated')
  })

  // Compile-time pin, independent of the runtime list above (mirrors seed.test.ts's own
  // `as const` / `@ts-expect-error` pin on DEMO_NOTES, src/data/seed.test.ts:868-884 — D-1
  // (third approval review, 2026-08-13): this citation was verbatim correct at 957e2c6, but
  // T0's own +230 lines to seed.test.ts across waves 1-6 pushed the block down; re-cited at its
  // current location rather than carried forward): an
  // exhaustive `switch` over every `SectionInput` arm with NO default case that returns
  // normally — TypeScript can only prove this function total if every union member is listed,
  // so a twelfth arm added to `SectionInput` without a matching `case` here makes the
  // (unreachable, never invoked) `default` branch's parameter fail to narrow to `never`, and
  // `assertNever`'s argument stops type-checking. `tsc --noEmit` (gate 2, zero lines) then fails.
  // Measured 2026-08-12 by mutation (added a twelfth `SectionInput` arm alone, ran
  // `npx tsc --noEmit`, restored `schema.ts` byte-exact): this switch is exactly what fails —
  // `error TS2345: ... is not assignable to parameter of type 'never'` at this file's own
  // `assertNever(input)` call — confirming this guarantee holds even though the mapped type in
  // `sectionInputFixtures.ts` (see its header comment) does not, on its own, catch the same case.
  it('compile-time pin: exhaustively covers every SectionInput arm (a twelfth arm fails tsc, not silently passes)', () => {
    function assertNever(x: never): never {
      throw new Error(`unreachable arm: ${JSON.stringify(x)}`)
    }
    function exhaustive(input: SectionInput): void {
      switch (input.type) {
        case 'text':
        case 'tags':
        case 'bullets':
        case 'fields':
        case 'number':
        case 'date':
        case 'choice':
        case 'toggle':
        case 'rating':
        case 'link':
        case 'location':
          return
        default:
          assertNever(input)
      }
    }
    void exhaustive
  })
})

// F6 (fix wave 1 review): this comment block is a near-verbatim copy of
// `buildBoundaryFixtures`'s own JSDoc in `sectionInputFixtures.ts` (kept here for a reader who does
// not want to jump files while reading this describe block's tests). CANONICAL COPY: the one beside
// the function, in `sectionInputFixtures.ts` — if the two drift, that one wins.
//
// M15 T1, R-4 (design-spec CORRECTION LOG wave 8, widened by wave 10; approval-review-3 §8 R-4):
// the nine boundary values `buildAllArmFixtures` deliberately excludes (its own header: "'', [],
// null, false, 0 are all untestable by construction"). SIX are root-level: four are
// schema-documented sentinels (`number.value: null` — schema.ts:89; `date.value: ''` —
// schema.ts:90; `choice.value: ''` = none — schema.ts:91; `link.text: ''` → show url —
// schema.ts:94); two are the union's only other root-level booleans, each already named in
// `buildAllArmFixtures`'s own header as "T1's job, not this builder's" (`toggle.value`,
// `date.recurring`). Re-derived from the union directly (brief §9 item 4): the remaining top-level
// `.value` defaults — `text.value: ''`, `link.value: ''`, `tags.value: []`, `bullets.value: []`,
// `fields.value: []`, `number.value: 0`, `rating.value: 0` — are NOT added here (not a
// `.value`-only property: R-4 itself already holds two non-`.value` fields, `date.recurring` and
// `link.text` — T1 review 8, N8-2). Arrays are always truthy even when empty ('[]' is truthy in
// JS), so an empty array cannot be confused with "field never written" by the exact hazard this
// residual exists to close (an
// `if (value)`-shaped bug swallowing a falsy-but-legitimate value) — unlike `false`/''/`null`,
// which JS treats as falsy. `number.value: 0` and `rating.value: 0` share that falsy hazard in
// principle, but are not schema-documented sentinels (unlike `null`) and are not disclosed by T0
// as an excluded case the way the two booleans are; folding them in was considered and left out
// as outside R-4's disclosed six per approval-review-3 §8's own count ("SIX members, not two").
//
// The remaining THREE are NESTED, one level inside a composite arm's `.value` — T1 review 8
// (N8-1), design spec wave 10: R-4's membership is every boundary value reachable in a
// `SectionInput['value']`, at any depth, not only root-level ones. `locationLatNull` fixtures a
// nested `null` (`lat`); `locationPlaceEmpty` and `tagsElementEmpty` each fixture a nested `''` —
// one inside a plain object (`place`), one inside an array (`tags`'s first element), because those
// two shapes are independently mutation-killable (a reviver can special-case "container is an
// array" without touching plain-object properties, and vice versa — measured, T1 fix wave 8).
// `lng`, `fields`'s `k`/`v`, and `bullets`'s elements are each the identical leaf type as one of
// the three above and are not separately fixtured — full rationale (why those three leaves, why
// not their siblings too, the structural exemption for nested `false`) is in the CANONICAL COPY
// beside `buildBoundaryFixtures` in `sectionInputFixtures.ts` (see F6 above), not duplicated here.
//
// Each of the nine isolates exactly ONE boundary field per fixture — every OTHER field on the
// same `SectionInput` (and, for the three nested ones, every other field/element of the same
// composite `.value`) stays realistic (non-default), so a round-trip bug on another field can't
// hide behind the boundary field's own falsiness. Two share the `date` arm type (`recurring` and
// `value` are independent fields on the same discriminant) but are still nine distinct fixtures,
// not six, because a caller must be able to encrypt/decrypt each boundary value in isolation.
//
// These fixtures return whole `SectionInput` objects, matching `buildAllArmFixtures`'s own shape
// — T1's crypto oracle (`src/domain/crypto.test.ts`) reads only the specific boundary FIELD off
// each one (`.value` for seven of them, `.recurring` for one, `.text` for one), but a future T3
// consumer assembling a `SectionDoc` needs the whole input, not a bare primitive.
describe('buildBoundaryFixtures (M15 R-4)', () => {
  it('gives each of the nine named boundary values exactly its documented sentinel value', () => {
    const b = buildBoundaryFixtures()
    expect(b.toggleFalse.type).toBe('toggle')
    expect(b.toggleFalse.value).toBe(false)
    expect(b.dateRecurringFalse.type).toBe('date')
    expect(b.dateRecurringFalse.recurring).toBe(false)
    expect(b.numberNull.type).toBe('number')
    expect(b.numberNull.value).toBeNull()
    expect(b.dateValueEmpty.type).toBe('date')
    expect(b.dateValueEmpty.value).toBe('')
    expect(b.choiceValueEmpty.type).toBe('choice')
    expect(b.choiceValueEmpty.value).toBe('')
    expect(b.linkTextEmpty.type).toBe('link')
    expect(b.linkTextEmpty.text).toBe('')
    expect(b.locationLatNull.type).toBe('location')
    expect(b.locationLatNull.value.lat).toBeNull()
    expect(b.locationPlaceEmpty.type).toBe('location')
    expect(b.locationPlaceEmpty.value.place).toBe('')
    expect(b.tagsElementEmpty.type).toBe('tags')
    expect(b.tagsElementEmpty.value[0]).toBe('')
  })

  // Mutation check: this is the "isolate the variable" property — collapse any of the NON-boundary
  // fields below to a default too (e.g. `dateRecurringFalse.value` to '') and this test goes red,
  // catching the case where a would-be boundary fixture accidentally tests two defaults at once
  // and a round-trip bug in the non-boundary field has nowhere else to be seen.
  //
  // F7 (fix wave 1 review): `label` is a non-boundary field on every one of the nine fixtures and
  // this test's title claims "every non-boundary field" but its body asserted none of them —
  // measured: blanking `toggleFalse.label` left this test (and every other test in both files)
  // green, 31/31. `label` is exempt PLAINTEXT under D-M15-4 and is what `events.ts:50` renders as
  // the calendar event title (the same reason `buildAllArmFixtures` has its own dedicated
  // distinctness test above, "gives every arm a non-empty label..."). Fixed by folding label
  // assertions into this test (non-empty on each of the nine, mutually distinct, and distinct
  // from `buildAllArmFixtures`'s eleven arm labels too — a consumer wrapping both builders'
  // fixtures into one `SectionDoc` could hold both sets at once).
  //
  // `locationLatNull`/`locationPlaceEmpty`/`tagsElementEmpty` (T1 fix wave 8, N8-1) extend the
  // same "isolate one field" property one level into a composite `.value`: for `locationLatNull`,
  // `place` and `lng` — the two sibling leaves — stay realistic; for `locationPlaceEmpty`, `lat`
  // and `lng` do; for `tagsElementEmpty`, its second array element does. Neither `lat`/`lng` value
  // is `0` (itself a falsy `number | null` value, would silently re-widen the boundary these
  // fixtures isolate), the two fixtures' own `lng` values differ from each other, and
  // `tagsElementEmpty`'s second element isn't itself a duplicate of any other fixture's string.
  it('keeps every non-boundary field realistic on each of the nine fixtures', () => {
    const b = buildBoundaryFixtures()
    expect(b.dateRecurringFalse.value).not.toBe('')
    expect(b.dateRecurringFalse.value).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(isoLocalDate(localDateFromISO(b.dateRecurringFalse.value))).toBe(b.dateRecurringFalse.value)
    expect(b.dateValueEmpty.recurring).toBe(true)
    expect(b.choiceValueEmpty.options.length).toBeGreaterThan(0)
    for (const option of b.choiceValueEmpty.options) expect(option).not.toBe('')
    // '' is choice's documented "none selected" sentinel (schema.ts:91) and is NOT required to be
    // a member of `options` — the opposite of `buildAllArmFixtures().choice`'s OTHER invariant
    // ("value = selected option", asserted by the "documents why choice/toggle..." test above).
    expect(b.choiceValueEmpty.options).not.toContain('')
    expect(b.linkTextEmpty.value).not.toBe('')
    expect(b.locationLatNull.value.place).not.toBe('')
    expect(b.locationLatNull.value.lng).not.toBeNull()
    expect(b.locationLatNull.value.lng).not.toBe(0)
    expect(b.locationLatNull.value.lng).not.toBe(-0)
    expect(b.locationPlaceEmpty.value.lat).not.toBeNull()
    expect(b.locationPlaceEmpty.value.lat).not.toBe(0)
    expect(b.locationPlaceEmpty.value.lat).not.toBe(-0)
    expect(b.locationPlaceEmpty.value.lng).not.toBeNull()
    expect(b.locationPlaceEmpty.value.lng).not.toBe(0)
    expect(b.locationPlaceEmpty.value.lng).not.toBe(-0)
    expect(b.locationLatNull.value.lng).not.toBe(b.locationPlaceEmpty.value.lng)
    expect(b.tagsElementEmpty.value.length).toBe(2)
    expect(b.tagsElementEmpty.value[1]).not.toBe('')

    const boundaryLabels = [
      b.toggleFalse.label, b.dateRecurringFalse.label, b.numberNull.label,
      b.dateValueEmpty.label, b.choiceValueEmpty.label, b.linkTextEmpty.label,
      b.locationLatNull.label, b.locationPlaceEmpty.label, b.tagsElementEmpty.label,
    ]
    for (const label of boundaryLabels) expect(label).not.toBe('')
    expect(new Set(boundaryLabels).size).toBe(boundaryLabels.length)
    const f = buildAllArmFixtures()
    const armLabels = ALL_INPUT_TYPES.map((t) => f[t].label)
    expect(new Set([...boundaryLabels, ...armLabels]).size).toBe(boundaryLabels.length + armLabels.length)
  })

  // Same hazard `buildAllArmFixtures` guards against (its own "fresh object graph" test above): a
  // shared singleton would let one consumer's in-place mutation of `choiceValueEmpty.options` or
  // `tagsElementEmpty.value` (the array-valued fields among the nine) or of
  // `locationLatNull.value`/`locationPlaceEmpty.value` (the object-valued fields) leak into every
  // other consumer of this builder. Three of these four — `tagsElementEmpty.value`,
  // `locationLatNull.value`, `locationPlaceEmpty.value` — were added by T1 fix wave 8;
  // `choiceValueEmpty.options` predates it by seven commits.
  it('returns a fresh object graph on every call', () => {
    const a = buildBoundaryFixtures()
    const c = buildBoundaryFixtures()
    expect(a).toEqual(c)
    expect(a).not.toBe(c)
    expect(a.choiceValueEmpty).not.toBe(c.choiceValueEmpty)
    expect(a.choiceValueEmpty.options).not.toBe(c.choiceValueEmpty.options)
    expect(a.locationLatNull.value).not.toBe(c.locationLatNull.value)
    expect(a.locationPlaceEmpty.value).not.toBe(c.locationPlaceEmpty.value)
    expect(a.tagsElementEmpty.value).not.toBe(c.tagsElementEmpty.value)
  })
})
