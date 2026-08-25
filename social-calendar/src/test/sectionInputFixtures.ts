import type { InputType, SectionInput } from '@/src/data/schema'

/**
 * A shared, test-only fixture builder covering all ELEVEN `SectionInput` arms
 * (`src/data/schema.ts:84-95`).
 *
 * PROVENANCE AND CURRENT PURPOSE (M16.0a). Written as M15 T0 (RE-3, D-M15-3/4) to feed M15's
 * encrypt/decrypt oracles. M15 (encryption) was CANCELLED in M16.0, so that consumer will never
 * exist; the builder was rescued because the thing it actually provides — one fixture per arm of
 * the union, mutually distinguishable when serialized — is what ANY whole-union oracle needs, and
 * M16.1's "no sensitive content reaches IndexedDB" assertion is the next such consumer. Read every
 * `D-M15-n` / `T1` / `T3` reference below as history explaining why a property is shaped the way it
 * is, NOT as a claim about work that is coming; the decisions they cite live only on the tag
 * `archive/m15-encryption-abandoned-2026-08-16`
 * (`docs/superpowers/specs/2026-08-11-m15-encryption-design.md`).
 *
 * It does NOT go in `src/data/seed.ts`
 * — per the design spec's wave 2 correction, no User Test step walks eleven input types, only
 * automated oracles do, and adding nine input types to the hand-curated demo vault would corrupt
 * it (`seed.ts:335-342`, `seed.ts:410-415` already explain why specific demo values are what they
 * are, precisely so a later reader does not "tidy" them away). B-3 (second approval review,
 * 2026-08-13): those two citations were correct at `957e2c6` but were moved by this task's OWN
 * diff — at `957e2c6` they pointed at Priya's `Employer`/`Home city` comment and Felix's
 * `'Loop Studio'` comment; T0's seed additions pushed both blocks down, so the same line numbers
 * now landed on the guard's termination-bound comment and its `while` loop body instead. Re-cited
 * at their current location, checked against the file as it stands in this commit rather than
 * carried forward from an upstream document. It lives under `src/test/`, not
 * `src/data/`, because `src/test/` is NOT in `vitest.config.ts`'s coverage `include` list
 * (`src/domain/**`, `src/data/**`, `src/design/**`, `src/ui/**`, `src/shell/**`) — a helper under
 * `src/data/` would be pulled into the coverage report for a file with no branches worth gating.
 *
 * WHY THIS EXISTS: the seed's sensitive sections carry exactly two of the eleven arms (`bullets`
 * and `date`). Any whole-union oracle written against the seed alone
 * would be blind to a `string`-shaped bug (`text`/`choice`/`link`), a `number`-shaped one
 * (`number`/`rating`), a `boolean`-shaped one (`toggle`), and an object-shaped one
 * (`fields`/`location`). This builder is the sweep across the whole union (M14 wave 54's rule:
 * when you find one instance of a fixture defect, sweep the TYPE, not the instance).
 *
 * SHAPE, and the rule each choice encodes:
 * - Returned by a FUNCTION, not a bare exported const, and every array/object field is a fresh
 *   literal on each call — mirrors `demoSections(now)`'s own factory pattern (`seed.ts`). A shared
 *   singleton would let one consumer's in-place mutation (e.g. `fixtures.tags.value.push(...)`)
 *   leak into every other consumer sharing the same test run.
 * - Typed as `{ [K in InputType]: Extract<SectionInput, { type: K }> }`, not a looser
 *   `Record<InputType, SectionInput>` — this ties each key's value to that EXACT union member (a
 *   `'text'`-keyed entry cannot type-check with `type: 'tags'`). CORRECTED 2026-08-12, measured:
 *   this mapped type is keyed by `InputType` (`schema.ts:74-76`), a hand-maintained literal union
 *   declared INDEPENDENTLY of and before `SectionInput` (`schema.ts:84-95`) — the same shape as the
 *   M13-N8 residual (`search.ts`'s own hand-maintained list). Adding a twelfth arm to
 *   `SectionInput` alone leaves `InputType` at eleven members, so this mapped type keeps exactly
 *   eleven keys and compiles clean — it does NOT make a missing key a `tsc --noEmit` error by
 *   itself; it only reacts once `InputType` is also edited. N1 (review 2, fix wave 2), RE-MEASURED
 *   at this commit rather than carried forward: a twelfth `SectionInput` arm added alone produces
 *   zero errors referencing this file or this type, but SEVEN errors overall, not six — five from
 *   pre-existing exhaustive `switch`es elsewhere (`aiFiling.ts`, `portability.ts`, `search.ts`,
 *   `InputEditor.tsx`, `InputRenderer.tsx`) and TWO from `sectionInputFixtures.test.ts` itself:
 *   `assertArmIsNonDefault` (module-scope function, its own `const neverArm: never = input`) and
 *   its "compile-time pin" test below. The prior count of six/one-in-file was stale — it predated
 *   `assertArmIsNonDefault`'s hoist to module scope and was never re-measured after. EITHER
 *   exhaustive `switch` — not this mapped type — is what holds for a `SectionInput`-only edit.
 *   (F-2, review 3, fix wave 3: a prior version of this sentence read "Neither", the negation of
 *   both what M1 shows and of the sentence that follows it.) `sectionInputFixtures.test.ts` adds
 *   THREE guarantees on top of this mapped type: a runtime assertion of the key set against the
 *   union, `assertArmIsNonDefault`'s switch, and the compile-time pin's switch.
 *
 *   Set swept — F-1/F-3 (review 3, fix wave 3) found and fixed two further in-file instances of
 *   the same falsified "only the pin fails" claim (the `exemptOnlyPayload` switch's own D-2 comment
 *   and its default-arm echo) plus a third in `crypto.test.ts`'s `ALL_INPUT_TYPES` derivation
 *   comment, once the checked set was correctly derived from `git diff --name-only cd9cd49..HEAD`
 *   instead of chosen by hand. That history, the property being swept, the current grep pattern,
 *   its N-4 correction (review 5: "No further instance" was asserted of the PROPERTY but measured
 *   only of the PATTERN), and every adjudicated hit are documented in full in
 *   `sectionInputFixtures.test.ts` immediately above its `ALL_INPUT_TYPES` declaration; if this
 *   summary and that copy disagree, that one wins.
 *
 *   Fix wave 6 (review 6, P-1): this bullet used to carry a full hand-maintained mirror of that
 *   paragraph, and the mirror drifted — fix wave 5 narrowed and corrected the claim in
 *   `sectionInputFixtures.test.ts`'s copy (N-4, review 5) but, having opened only the two TEST
 *   files that wave, never touched this one, so this copy kept asserting the falsified bare "No
 *   further instance." through review 6. Review 6 calls this the branch's headline species'
 *   thirteenth recurrence, landing (for the fifth consecutive wave, counting the species generally,
 *   not this exact sentence) inside the fix for the previous instance of itself. Two
 *   hand-maintained copies of the same claim with no drift detector between them is exactly the
 *   construction design-spec wave 8 tells this branch to replace with a derivation or a single
 *   canonical copy plus a pointer; this paragraph is now the pointer, not a second copy of the
 *   claim.
 * - Every arm's `.value` is non-empty and non-default (`''`, `[]`, `null`, `false`, `0` are all
 *   untestable by construction — a value that is falsy before and after a transformation cannot
 *   detect the transformation), and every arm's `.value` is DISTINCT from every other arm's, once
 *   serialized — two arms sharing a value cannot distinguish "encrypted arm 3" from "encrypted arm
 *   7" in a round-trip oracle.
 * - `toggle.value` is `true`, not `false` — `false` is the one boolean value a "did we round-trip
 *   it" oracle cannot distinguish from a dropped/never-written field. A `false`-toggle case is a
 *   real gap, but it is T1's to add, not this builder's — this builder's job is arm coverage, not
 *   every arm's boundary values.
 * - `date`'s `value` and `recurring` are exempt from encryption entirely under D-M15-4, regardless
 *   of section sensitivity (the calendar already renders a date input's label and value
 *   server-side — F3 in the design spec). This arm is still included, for union completeness and
 *   because T1/T3's code still has to pass a `date` input THROUGH the encrypt/decrypt pass
 *   unchanged — but no encrypt oracle should expect this arm's `.value` to ever become ciphertext.
 *   `value` also carries a `/^\d{4}-\d{2}-\d{2}$/` shape assertion AND a round-trip validity check
 *   (`isoLocalDate(localDateFromISO(v)) === v`, own test file, final review F7) — the regex alone
 *   accepts a non-existent date like '2026-13-45', which `events.ts:83`'s `evDate` and `events.ts:148`'s `occursOn`
 *   would silently never match on any real calendar cell. Mirrors the seed's own RE-2 oracle,
 *   because a malformed or non-existent value is silently unreachable downstream rather than
 *   loudly wrong.
 * - `date.recurring` is `true`, not `false` — the same rule as `toggle.value` immediately below,
 *   applied to the union's OTHER boolean: `false` is the one value a "did we round-trip it
 *   unchanged" pass-through oracle (D-M15-4 puts `recurring` in the plaintext exempt set) cannot
 *   distinguish from a dropped/never-written field. A `recurring: false` date-arm case is a real
 *   gap, same as a `false` toggle, but it is T1's to add, not this builder's.
 * - `choice.options`, `rating.max`, and `link.text` are presentation metadata, exempt under
 *   D-M15-4 the same way — non-empty here for realism, not because an oracle needs them distinct.
 *
 * M15 T0 fix wave 4 (final review F4, design spec CORRECTION LOG wave 7): serialized distinctness
 * across the eleven arms (above) is NECESSARY for D-M15-11's mandatory byte-level oracle — "the
 * payload handed to `databases.updateDocument` contains the plaintext of no sensitive value" — but
 * it was never SUFFICIENT. That oracle is about a section's EXEMPT data specifically, not about the
 * other ciphertext arms, so `sectionInputFixtures.test.ts` asserts a SEPARATE, stronger property:
 * each ciphertext arm's plaintext must not appear anywhere in that exempt data.
 *
 * D-M15-4'S COMPLETE EXEMPT SET IS THIRTEEN FIELDS, NOT SEVEN. Fix wave 4 scoped the property to
 * the seven arm-level fields this file can see (every input's `label` and `type`, `choice.options`,
 * `rating.max`, `link.text`, `date.value`, `date.recurring`) and called that "the section's exempt
 * data." D-M15-4's own text is longer: `personId` · `title` · `description` · `sensitive` ·
 * `order` · `updatedAt` are ALSO exempt (plaintext), and they are section-level, not arm-level —
 * this builder returns the eleven ARMS only, not a full `SectionDoc` (it has no `personId`/`title`/
 * `description`/`sensitive`/`order`/`updatedAt` of its own; those belong to whatever `SectionDoc` a
 * consumer wraps these arms in). Fix wave 5 (approval review A-1) corrects the count: **T0 asserts
 * NONE of those six section-level fields — it cannot, having no section — and T10 must**, against
 * a real `SectionDoc`, when it assembles D-M15-11's actual integration fixture. That was already
 * true of `title`/`description` per fix wave 4's own note below; it is now stated for all six.
 *
 * FOUR arms, not two, fail to satisfy the property against the complete thirteen-field set — two
 * structurally, two by a fixable value choice that this fix wave closes:
 * - `choice` — STRUCTURAL. `choice.value` is BY CONSTRUCTION a member of `choice.options` (the
 *   arm's own schema semantics, `schema.ts:91`: "value = selected option"), and `choice.options` is
 *   itself exempt plaintext. Breaking that membership to satisfy a payload oracle would make the
 *   fixture unrealistic for no gain — the wrong trade. T3/T10 must key `choice.value`'s oracle on a
 *   STRUCTURAL check (was it stored as an `EncryptedValue`?), not payload containment.
 * - `toggle` — STRUCTURAL. `toggle.value` is a boolean, and D-M15-4 also exempts `date.recurring`,
 *   the union's OTHER boolean. A boolean has exactly two values, both of which the exempt
 *   `date.recurring` field can hold — so no choice of `toggle.value` can be absent from a section's
 *   exempt data. Proven by exhaustion over the boolean domain, not a fixture defect. T3/T10 must
 *   key `toggle.value`'s oracle on a structural check too.
 * - `number` and `rating` — NOT structural, FIXED HERE. `updatedAt` is `new Date().toISOString()`
 *   (`sectionsRepo.ts:105-106`, in the exact bytes handed to `databases.updateDocument` on every
 *   write) and `order` is a small integer counting one person's sections. The prior literals
 *   (`number.value: 17`, `rating.value: 4`) were short enough that their digits routinely recur
 *   inside a real timestamp (measured: `'4'` in roughly two-thirds of ISO timestamps, `'17'` in
 *   roughly one-eighth — approval review probe P3, re-confirmed by this fix wave's own sample) or
 *   collide with `order` outright (`rating.value: 4` literally equals a section at `order: 4`).
 *   Fixed by widening both to 6-digit literals. Not merely "less likely" — a `Date.toISOString()`
 *   string (`YYYY-MM-DDTHH:mm:ss.sssZ`) separates every digit run with a non-digit character
 *   (`-`/`T`/`:`/`.`/`Z`); its longest contiguous digit run is the 4-digit year. A CONTIGUOUS
 *   5-or-more-digit substring can therefore never occur in it, by the format's own structure, not
 *   by chance — proven in `sectionInputFixtures.test.ts` by both the literals' own digit length and
 *   a cross-check against real `toISOString()` samples spanning a year. Against `order`, a 6-digit
 *   literal is not a structural impossibility (a person could in principle have 629,451 sections)
 *   but is as practically immune as a fixture literal can be.
 *
 *   `rating.max` stays realistic at `5` (it is exempt plaintext, not a ciphertext arm — it does not
 *   need to avoid colliding with anything). `rating.value: 629451` therefore no longer satisfies
 *   the schema comment's "value 0..max" convention (`schema.ts:93`) for THIS fixture. That
 *   convention is upheld structurally by the UI (`RatingEditor` only ever calls `onChange(n)` for
 *   `n` in `1..max`, `InputEditor.tsx:143-154`) — but this builder's own consumers are T1 (crypto
 *   round-trip) and T3 (the encrypt/decrypt pass), neither of which renders through
 *   `RatingEditor`/`RatingValue`, so no runtime invariant is broken by relaxing it here. Preserving
 *   "value <= max" while keeping the digit-distinctiveness D-M15-11 needs would require `max` to
 *   also become a 6-digit number, which is a worse unrealism (a rating UI does not have 629,999
 *   possible values) for no additional safety. Relaxed deliberately, not overlooked — unlike
 *   `choice.value ∈ choice.options`, this is a UI-authored convention, not a schema-enforced one.
 *
 * Scope boundary: this builder returns the eleven ARMS only, not a full `SectionDoc`. D-M15-4's six
 * section-level exempt fields (`personId`, `title`, `description`, `sensitive`, `order`,
 * `updatedAt`) belong to whatever `SectionDoc` a consumer wraps these arms in; asserting them
 * against a real section is T10's job when it assembles the actual integration fixture, not this
 * builder's — recorded here so T10 does not have to re-derive the gap.
 */
export function buildAllArmFixtures(): { [K in InputType]: Extract<SectionInput, { type: K }> } {
  return {
    text: { type: 'text', label: 'Fixture text', value: 'alpha textvalue' },
    tags: { type: 'tags', label: 'Fixture tags', value: ['bravo-tag-one', 'bravo-tag-two'] },
    bullets: { type: 'bullets', label: 'Fixture bullets', value: ['charlie bullet one', 'charlie bullet two'] },
    fields: { type: 'fields', label: 'Fixture fields', value: [{ k: 'delta-key', v: 'delta-value' }] },
    number: { type: 'number', label: 'Fixture number', value: 840317 },
    date: { type: 'date', label: 'Fixture date', value: '2026-05-01', recurring: true },
    choice: {
      type: 'choice', label: 'Fixture choice', value: 'foxtrot-option-two',
      options: ['foxtrot-option-one', 'foxtrot-option-two', 'foxtrot-option-three'],
    },
    toggle: { type: 'toggle', label: 'Fixture toggle', value: true },
    rating: { type: 'rating', label: 'Fixture rating', value: 629451, max: 5 },
    link: { type: 'link', label: 'Fixture link', value: 'https://example.com/golf-fixture', text: 'golf link text' },
    location: {
      type: 'location', label: 'Fixture location',
      value: { place: 'Hotel Fixture, Testville', lat: 12.345, lng: -67.891 },
    },
  }
}

/**
 * M15 T1 (R-4, design-spec CORRECTION LOG wave 8 / approval-review-3 §8, widened by wave 10 — see
 * below): the nine boundary values `buildAllArmFixtures` deliberately excludes, per its own header
 * comment above ("'', [], null, false, 0 are all untestable by construction"). Four are
 * schema-documented sentinels: `number.value: null` (`schema.ts:89`), `date.value: ''`
 * (`schema.ts:90`, "'YYYY-MM-DD' or ''"), `choice.value: ''` (`schema.ts:91`, "'' = none"),
 * `link.text: ''` (`schema.ts:94`, "'' → show url"). Two are the union's only other ROOT-level
 * booleans, each already named above as "T1's job, not this builder's": `toggle.value` and
 * `date.recurring`. The remaining three are NESTED, one level inside a composite arm's `.value` —
 * see the dedicated paragraph below.
 *
 * F6 (fix wave 1 review): this header, and `buildBoundaryFixtures`'s own function, were split from
 * one another by `buildAllArmFixtures`'s relocation to right above this comment — `tsc` attaches a
 * JSDoc block to the declaration immediately following it, so this header briefly documented
 * `buildBoundaryFixtures` while sitting directly above `buildAllArmFixtures` instead. Fixed by
 * placing `buildAllArmFixtures` and its own header first, this header and `buildBoundaryFixtures`
 * second, so each function is immediately preceded by its own doc comment again. CANONICAL COPY:
 * this file's version, beside the function it documents. `sectionInputFixtures.test.ts` carries a
 * second, near-verbatim copy of this rationale (above the `buildBoundaryFixtures` describe block)
 * for a reader who does not want to jump files — that copy is documentation for the test suite,
 * not the source of truth; if the two drift, this one wins.
 *
 * Re-derived from the union directly (not merely copied from the brief), because brief §9 item 4
 * flags the six-member count as unmeasured — and T1 review 8 (N8-2) measured that the resulting
 * enumeration was itself incomplete in exactly the way §9 item 4 warned about: R-4 already holds
 * two NON-`.value` fields (`date.recurring`, `link.text`), so "the candidate defaults across the
 * eleven arms" was never a `.value`-only property, and the sentence below was scoped to the wrong
 * set. Corrected statement of what it actually enumerates: the remaining top-level `.value`
 * defaults not already covered above — `text.value: ''`, `link.value: ''`, `tags.value: []`,
 * `bullets.value: []`, `fields.value: []`, `number.value: 0`, `rating.value: 0` — are deliberately
 * NOT included. Arrays are always truthy even when empty (`[]` is truthy in JS), so an empty array
 * cannot be confused with "field never written" by the exact hazard this residual exists to close
 * (an `if (value)`-shaped bug swallowing a falsy-but-legitimate value) the way `false`/`''`/`null`
 * can.
 * `number.value: 0` and `rating.value: 0` share that falsy hazard in principle but are not
 * schema-documented sentinels (unlike `null`) and are not named by T0 as an excluded case the way
 * the two booleans are — left out as outside R-4's disclosed six (approval-review-3 §8: "SIX
 * members, not two").
 *
 * NESTED boundary values (design spec CORRECTION LOG wave 10, after N8-1): R-4's membership is
 * every boundary value reachable in a `SectionInput['value']`, AT ANY DEPTH — not only the six
 * root-level ones above, which were incomplete, not wrong. The COMPOSITE arms — the ones whose
 * `.value` is an array or a plain object rather than a JSON primitive, DERIVED from that
 * distinction rather than hand-enumerated (`schema.ts:84-95`) — are `tags` (`string[]`), `bullets`
 * (`string[]`), `fields` (`FieldPair[]`, each element `{ k: string; v: string }`) and `location`
 * (`{ place: string; lat: number | null; lng: number | null }`, `schema.ts:79`). N8-1's own text
 * named only `fields` and `location` as "the union's only composite arms" — FALSE, measured (a
 * `['', 'x']` array round-tripped through `JSON.parse`'s reviver with the identical
 * `k !== '' && v === '' ? undefined : v` shape produces a SPARSE array — `0 in revived` is `false`
 * where `0 in original` is `true` — so `tags`/`bullets`, both plain string arrays, are ALSO
 * falsy-leaf-capable one level down, by the same array-index-keyed reviver path `fields.value[*]`
 * uses, not a different mechanism). Leaving that claim standing here would have been this fix
 * wave's own instance of the exact defect N8-2 diagnoses in the prior one. Corrected: the falsy-
 * capable nested leaves are `location.value.place: ''`, `.lat: null`, `.lng: null` (`lat`/`lng`
 * share `number.value`'s `schema.ts:89` status — "a legitimate value, not an absence" — one level
 * down); `fields.value[*].k: ''` / `.v: ''`; and `tags.value[*]: ''` / `bullets.value[*]: ''` (both
 * `string[]`, so only the empty-string leaf applies — arrays cannot hold `null` at this type).
 *
 * `locationLatNull`, `locationPlaceEmpty` and `tagsElementEmpty` below fixture one representative
 * of each falsy-capable LEAF TYPE reachable at this depth — a nested `null` (via `location.lat`), a
 * nested `''` inside a plain object (via `location.place`), and a nested `''` inside an ARRAY (via
 * `tags`'s first element) — the exact gap a `decryptValue` reviver that drops falsy-valued
 * PROPERTIES (object keys AND array indices alike — both are "property keys" to a JSON reviver) of
 * a nested value slips through (`crypto.ts:181`'s revive step; see `crypto.test.ts` for the
 * mutation evidence). Not given their own fixtures, because each shares its representative's exact
 * leaf type within a JSON reviver that branches on VALUE, never on which arm the value came from:
 * `lng` shares `lat`'s `number | null` leaf type within the same composite value; `fields.value[*]
 * .k`/`.v` share `location.place`'s `''`-in-a-plain-object shape; `bullets.value[*]` shares
 * `tags.value[*]`'s `''`-in-an-array shape. This is the same "would kill all three of that type
 * together" reasoning `crypto.test.ts` already states for the three root-level `''` sentinels
 * (`date.value`/`choice.value`/`link.text`), one level down. Nested `false` is UNREACHABLE BY
 * CONSTRUCTION: no composite arm's value type — `string[]`, `FieldPair[]`, or `LocationValue` —
 * has a boolean leaf at any depth — a structural exemption, not a gap left open.
 *
 * Each of the nine isolates exactly ONE boundary field per fixture — every OTHER field on the same
 * `SectionInput` (and, for the three nested ones, every OTHER field/element of the same composite
 * `.value`) stays realistic (non-default), so a round-trip bug on another field cannot hide behind
 * the boundary field's own falsiness. `dateRecurringFalse` and `dateValueEmpty` share the `date`
 * arm type (`recurring` and `value` are independent fields on the same discriminant) but stay two
 * distinct fixtures, not one, because a caller must be able to encrypt/decrypt each boundary value
 * in isolation from the other — `locationLatNull`, `locationPlaceEmpty` and `tagsElementEmpty`
 * extend the same rule one level down: independent leaves of a composite field, isolated the same
 * way.
 *
 * Returns whole `SectionInput` objects, matching `buildAllArmFixtures`'s own shape: T1's crypto
 * oracle (`src/domain/crypto.test.ts`) reads only the specific boundary FIELD off each one
 * (`.value` for seven of them, `.recurring` for one, `.text` for one), but a future T3 consumer
 * assembling a `SectionDoc` needs the whole input, not a bare primitive.
 *
 * Same factory-not-singleton discipline as `buildAllArmFixtures` (see its header, "SHAPE" bullet
 * one): a shared const would let one consumer's mutation of `choiceValueEmpty.options`,
 * `tagsElementEmpty.value`, or `locationLatNull.value`/`locationPlaceEmpty.value` (the array- and
 * object-valued fields among the nine) leak into every other consumer sharing the same test run.
 */
export function buildBoundaryFixtures(): {
  toggleFalse: Extract<SectionInput, { type: 'toggle' }>
  dateRecurringFalse: Extract<SectionInput, { type: 'date' }>
  numberNull: Extract<SectionInput, { type: 'number' }>
  dateValueEmpty: Extract<SectionInput, { type: 'date' }>
  choiceValueEmpty: Extract<SectionInput, { type: 'choice' }>
  linkTextEmpty: Extract<SectionInput, { type: 'link' }>
  locationLatNull: Extract<SectionInput, { type: 'location' }>
  locationPlaceEmpty: Extract<SectionInput, { type: 'location' }>
  tagsElementEmpty: Extract<SectionInput, { type: 'tags' }>
} {
  return {
    toggleFalse: { type: 'toggle', label: 'Boundary toggle false', value: false },
    dateRecurringFalse: {
      type: 'date', label: 'Boundary date recurring false', value: '2026-06-15', recurring: false,
    },
    numberNull: { type: 'number', label: 'Boundary number null', value: null },
    dateValueEmpty: { type: 'date', label: 'Boundary date value empty', value: '', recurring: true },
    choiceValueEmpty: {
      type: 'choice', label: 'Boundary choice value empty', value: '',
      options: ['boundary-option-one', 'boundary-option-two'],
    },
    linkTextEmpty: {
      type: 'link', label: 'Boundary link text empty',
      value: 'https://example.com/boundary-link', text: '',
    },
    locationLatNull: {
      type: 'location', label: 'Boundary location lat null',
      value: { place: 'Boundary place, Nullville', lat: null, lng: -58.372 },
    },
    locationPlaceEmpty: {
      type: 'location', label: 'Boundary location place empty',
      value: { place: '', lat: 58.372, lng: -19.045 },
    },
    tagsElementEmpty: {
      type: 'tags', label: 'Boundary tags element empty',
      value: ['', 'boundary-tag-nonempty'],
    },
  }
}
