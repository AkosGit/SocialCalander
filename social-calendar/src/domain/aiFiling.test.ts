import { describe, it, expect } from 'vitest'
import { buildProposalRequest, validateProposal, applyProposal } from './aiFiling'
import type { AiProposal, CaptureNoteDoc, PersonDoc, SectionDoc, SectionInput } from '../data/schema'
import type { SensitivitySettings } from '../data/sensitivity'

const SETTINGS: SensitivitySettings = { hideSensitive: true }

// C1 / D-M10-11: the 'ai' surface's sensitivity exclusion is unconditional, so any test that names
// an unconditional sensitivity behaviour ("never a valid target", "never appears") must prove it
// holds under BOTH settings values — a single fixed SETTINGS constant can only ever observe one.
const HIDE_SENSITIVE_VALUES = [true, false] as const

function person(overrides: Partial<PersonDoc> = {}): PersonDoc {
  return {
    $id: 'p0', name: 'Priya Nair', circleId: 'c0', city: '', country: '', hue: 0,
    cadence: { every: 1, unit: 'months' }, lastContactAt: '', addr: '', lat: null, lng: null,
    bday: '', tz: null, archived: false, snoozedUntil: '', updatedAt: '', ...overrides,
  }
}

function note(overrides: Partial<CaptureNoteDoc> = {}): CaptureNoteDoc {
  return {
    $id: 'n0', text: 'Priya moved to Loop Studio', personId: 'p0', state: 'pending', source: 'text',
    durationSec: 0, capturedAt: '2026-01-01T00:00:00.000Z', proposal: null,
    updatedAt: '2026-01-01T00:00:00.000Z', ...overrides,
  }
}

function section(overrides: Partial<SectionDoc> = {}): SectionDoc {
  return {
    $id: 's0', personId: 'p0', title: 'Personal Info', description: '', sensitive: false, order: 0,
    inputs: [{ type: 'fields', label: 'Personal Info', value: [{ k: 'Employer', v: '' }, { k: 'Home city', v: 'Vienna' }] }],
    updatedAt: '2026-01-01T00:00:00.000Z', ...overrides,
  }
}

function aiProposal(overrides: Partial<AiProposal> = {}): AiProposal {
  return {
    sectionId: 's0', sectionTitle: 'Personal Info', label: 'Personal Info', key: 'Employer',
    value: 'Loop Studio', summary: 'New job → Loop Studio', ...overrides,
  }
}

// ---------------------------------------------------------------------------------------------
// buildProposalRequest
// ---------------------------------------------------------------------------------------------

describe('buildProposalRequest', () => {
  it('returns null when the person has no sections', () => {
    expect(buildProposalRequest(note(), person(), [], SETTINGS)).toBeNull()
  })

  it.each(HIDE_SENSITIVE_VALUES)('returns null when every section is sensitive (none survive the sensitivity filter), hideSensitive=%s', (hideSensitive) => {
    const sections = [section({ $id: 's1', title: 'Health', sensitive: true, inputs: [{ type: 'bullets', label: 'Health', value: [] }] })]
    expect(buildProposalRequest(note(), person(), sections, { hideSensitive })).toBeNull()
  })

  it('returns null when no surviving section has an empty fillable input (all filled)', () => {
    const sections = [section({ inputs: [{ type: 'text', label: 'Notes', value: 'already filled' }] })]
    expect(buildProposalRequest(note(), person(), sections, SETTINGS)).toBeNull()
  })

  it('returns null when a surviving section only has unsupported-type inputs', () => {
    const sections = [section({ inputs: [{ type: 'toggle', label: 'Active', value: false }] })]
    expect(buildProposalRequest(note(), person(), sections, SETTINGS)).toBeNull()
  })

  it('returns null when a fields input exists but every pair is already filled', () => {
    const sections = [section({ inputs: [{ type: 'fields', label: 'Personal Info', value: [{ k: 'Employer', v: 'Loop Studio' }] }] })]
    expect(buildProposalRequest(note(), person(), sections, SETTINGS)).toBeNull()
  })

  it('happy path: includes an eligible section with its eligible fields input and empty pair keys', () => {
    const sections = [section()]
    const result = buildProposalRequest(note(), person(), sections, SETTINGS)
    expect(result).toEqual({
      noteText: 'Priya moved to Loop Studio',
      personName: 'Priya Nair',
      sections: [
        { id: 's0', title: 'Personal Info', inputs: [{ label: 'Personal Info', type: 'fields', keys: ['Employer'] }] },
      ],
    })
  })

  it('happy path: an empty text input is included with no keys property', () => {
    const sections = [section({ inputs: [{ type: 'text', label: 'Notes', value: '' }] })]
    const result = buildProposalRequest(note(), person(), sections, SETTINGS)
    expect(result?.sections).toEqual([
      { id: 's0', title: 'Personal Info', inputs: [{ label: 'Notes', type: 'text' }] },
    ])
  })

  it.each(HIDE_SENSITIVE_VALUES)('a sensitive section is excluded, but a co-existing eligible section still comes through (proves the filter is selective, not all-or-nothing), hideSensitive=%s', (hideSensitive) => {
    const sections = [
      section({ $id: 'sens', title: 'Health', sensitive: true, inputs: [{ type: 'bullets', label: 'Health', value: [] }] }),
      section({ $id: 'ok', title: 'Personal Info' }),
    ]
    const result = buildProposalRequest(note(), person(), sections, { hideSensitive })
    expect(result?.sections.map((s) => s.id)).toEqual(['ok'])
  })

  it.each(HIDE_SENSITIVE_VALUES)("a sensitive section's title never appears anywhere in the serialized request, hideSensitive=%s", (hideSensitive) => {
    const sections = [
      section({ $id: 'sens', title: 'Health', sensitive: true, inputs: [{ type: 'bullets', label: 'Health notes', value: [] }] }),
      section({ $id: 'ok', title: 'Personal Info' }),
    ]
    const result = buildProposalRequest(note(), person(), sections, { hideSensitive })
    const serialized = JSON.stringify(result)
    expect(serialized).not.toContain('Health')
    // Sanity: the non-sensitive section really is present, so the absence above is the filter
    // working, not the whole request being empty.
    expect(serialized).toContain('Personal Info')
  })

  // I1: buildProposalRequest must not trust that `sections` is already scoped to `person` — a
  // caller passing a mixed list must not leak another person's section under this person's name.
  it("excludes a section belonging to a different person, even though it's otherwise eligible (I1)", () => {
    const sections = [section({ personId: 'someone-else' })]
    expect(buildProposalRequest(note(), person(), sections, SETTINGS)).toBeNull()
  })

  it("a section belonging to a different person is excluded, but a co-existing section for THIS person still comes through (I1 — proves the filter is selective, not all-or-nothing)", () => {
    const sections = [
      section({ $id: 'other', personId: 'someone-else' }),
      section({ $id: 'ok' }),
    ]
    const result = buildProposalRequest(note(), person(), sections, SETTINGS)
    expect(result?.sections.map((s) => s.id)).toEqual(['ok'])
  })

  it('excludes a filled-but-non-sensitive input from a section that also has an eligible one (mixed section)', () => {
    const sections = [section({
      inputs: [
        { type: 'text', label: 'Coffee order', value: 'Flat white' },
        { type: 'text', label: 'Notes', value: '' },
      ],
    })]
    const result = buildProposalRequest(note(), person(), sections, SETTINGS)
    expect(result?.sections[0].inputs).toEqual([{ label: 'Notes', type: 'text' }])
  })

  // ---------------------------------------------------------------------------------------------
  // D-M10-13 — a label that does not uniquely name one input is not a valid target
  // ---------------------------------------------------------------------------------------------

  it('omits an input whose label is shared by another input in the same section, even though both would otherwise be eligible (D-M10-13)', () => {
    // The design doc's own counter-example: a `tags` input and a `text` input sharing the label
    // 'Notes'. Both are individually fillable and empty, but the label can't unambiguously name
    // either one to the model, so neither is offered.
    const sections = [section({
      inputs: [
        { type: 'tags', label: 'Notes', value: [] },
        { type: 'text', label: 'Notes', value: '' },
      ],
    })]
    expect(buildProposalRequest(note(), person(), sections, SETTINGS)).toBeNull()
  })

  it('omits a non-unique label, but a co-existing section with unique labels still comes through (D-M10-13 — selective, not all-or-nothing)', () => {
    const sections = [
      section({
        $id: 'dupes',
        title: 'Duplicates',
        inputs: [
          { type: 'tags', label: 'Notes', value: [] },
          { type: 'text', label: 'Notes', value: '' },
        ],
      }),
      section({ $id: 'ok', title: 'Personal Info' }),
    ]
    const result = buildProposalRequest(note(), person(), sections, SETTINGS)
    expect(result?.sections.map((s) => s.id)).toEqual(['ok'])
  })

  it('omits a non-unique label even when only one of the duplicates is itself a fillable type (D-M10-13 — uniqueness spans ALL input types, not just fillable ones)', () => {
    const sections = [section({
      inputs: [
        { type: 'text', label: 'Active', value: '' }, // fillable, empty
        { type: 'toggle', label: 'Active', value: false }, // NOT fillable
      ],
    })]
    expect(buildProposalRequest(note(), person(), sections, SETTINGS)).toBeNull()
  })

  it('excludes a non-unique label from a mixed section, but a co-existing unique+eligible input in that SAME section still comes through (D-M10-13 — proves the filter is per-input, not per-section)', () => {
    const sections = [section({
      inputs: [
        { type: 'tags', label: 'Notes', value: [] },
        { type: 'text', label: 'Notes', value: '' },
        { type: 'text', label: 'Coffee order', value: '' },
      ],
    })]
    const result = buildProposalRequest(note(), person(), sections, SETTINGS)
    expect(result?.sections[0].inputs).toEqual([{ label: 'Coffee order', type: 'text' }])
  })
})

// ---------------------------------------------------------------------------------------------
// validateProposal
// ---------------------------------------------------------------------------------------------

function rawFor(input: { key?: string; value?: string; sectionId?: string; label?: string; sectionTitle?: string } = {}) {
  return {
    sectionId: 's0', sectionTitle: 'Wrong Title From Model', label: 'Personal Info', key: 'Employer',
    value: 'Loop Studio', summary: 'New job → Loop Studio', ...input,
  }
}

describe('validateProposal', () => {
  it('rejects a non-object (null)', () => {
    expect(validateProposal(null, [section()], SETTINGS)).toBeNull()
  })

  it('rejects a non-object (a string)', () => {
    expect(validateProposal('not an object', [section()], SETTINGS)).toBeNull()
  })

  it('rejects an object missing a required field', () => {
    const raw = rawFor() as Record<string, unknown>
    delete raw.summary
    expect(validateProposal(raw, [section()], SETTINGS)).toBeNull()
  })

  it('rejects an object where a required field is not a string', () => {
    const raw = { ...rawFor(), key: 42 }
    expect(validateProposal(raw, [section()], SETTINGS)).toBeNull()
  })

  it('rejects an unknown sectionId', () => {
    const raw = rawFor({ sectionId: 'nope' })
    expect(validateProposal(raw, [section()], SETTINGS)).toBeNull()
  })

  it.each(HIDE_SENSITIVE_VALUES)('rejects a sensitive sectionId (never a valid target, even with a well-formed raw), hideSensitive=%s', (hideSensitive) => {
    const sensitive = section({ $id: 'health', title: 'Health', sensitive: true, inputs: [{ type: 'text', label: 'Notes', value: '' }] })
    const raw = rawFor({ sectionId: 'health', label: 'Notes', key: '' })
    expect(validateProposal(raw, [sensitive], { hideSensitive })).toBeNull()
  })

  it('rejects an unknown label', () => {
    const raw = rawFor({ label: 'Does not exist', key: '' })
    expect(validateProposal(raw, [section()], SETTINGS)).toBeNull()
  })

  // D-M10-13: a label matching more than one input on the section is not a valid target — AiProposal
  // carries no `type` to disambiguate which of two same-labelled inputs (of different types) was
  // meant. This is the design doc's own counter-example: a `tags` and a `text` input both labelled
  // 'Notes', with the model naming the label once.
  it('rejects a label that matches more than one input on the section (D-M10-13)', () => {
    const sec = section({
      inputs: [
        { type: 'tags', label: 'Notes', value: [] },
        { type: 'text', label: 'Notes', value: '' },
      ],
    })
    const raw = rawFor({ label: 'Notes', key: '', value: 'Met at Loop Studio, likes flat whites' })
    expect(validateProposal(raw, [sec], SETTINGS)).toBeNull()
  })

  // N2: table-driven across all six non-fillable types (previously only 'toggle' was exercised,
  // even though the test's own title named all six).
  const NON_FILLABLE_INPUTS: SectionInput[] = [
    { type: 'date', label: 'Active', value: '', recurring: false },
    { type: 'choice', label: 'Active', value: '', options: [] },
    { type: 'toggle', label: 'Active', value: false },
    { type: 'rating', label: 'Active', value: 0, max: 5 },
    { type: 'link', label: 'Active', value: '', text: '' },
    { type: 'location', label: 'Active', value: { place: '', lat: null, lng: null } },
  ]

  it.each(NON_FILLABLE_INPUTS)('rejects a non-fillable type ($type)', (input) => {
    const sec = section({ inputs: [input] })
    const raw = rawFor({ label: 'Active', key: '' })
    expect(validateProposal(raw, [sec], SETTINGS)).toBeNull()
  })

  it('rejects an already-filled input (text)', () => {
    const sec = section({ inputs: [{ type: 'text', label: 'Notes', value: 'already here' }] })
    const raw = rawFor({ label: 'Notes', key: '' })
    expect(validateProposal(raw, [sec], SETTINGS)).toBeNull()
  })

  it('rejects a fields key that names no pair', () => {
    const raw = rawFor({ key: 'Not A Real Key' })
    expect(validateProposal(raw, [section()], SETTINGS)).toBeNull()
  })

  it('rejects a fields pair that is already filled', () => {
    const raw = rawFor({ key: 'Home city' }) // seeded 'Vienna', not empty
    expect(validateProposal(raw, [section()], SETTINGS)).toBeNull()
  })

  it("rejects a non-'' key on a non-fields input", () => {
    const sec = section({ inputs: [{ type: 'text', label: 'Notes', value: '' }] })
    const raw = rawFor({ label: 'Notes', key: 'should-be-empty' })
    expect(validateProposal(raw, [sec], SETTINGS)).toBeNull()
  })

  it('rejects an unparseable number', () => {
    const sec = section({ inputs: [{ type: 'number', label: 'Age', value: null }] })
    const raw = rawFor({ label: 'Age', key: '', value: 'not-a-number' })
    expect(validateProposal(raw, [sec], SETTINGS)).toBeNull()
  })

  // I2: a blank/whitespace-only model value must never validate into a stored proposal — it would
  // otherwise "succeed" vacuously (field stays empty, or an empty list gets written) while the note
  // is marked 'filed' forever, since a note gets exactly one Gemini call in its lifetime.
  it('rejects a blank text value', () => {
    const sec = section({ inputs: [{ type: 'text', label: 'Notes', value: '' }] })
    const raw = rawFor({ label: 'Notes', key: '', value: '' })
    expect(validateProposal(raw, [sec], SETTINGS)).toBeNull()
  })

  it('rejects a whitespace-only text value', () => {
    const sec = section({ inputs: [{ type: 'text', label: 'Notes', value: '' }] })
    const raw = rawFor({ label: 'Notes', key: '', value: '   ' })
    expect(validateProposal(raw, [sec], SETTINGS)).toBeNull()
  })

  it('rejects a tags value that splits down to nothing (all commas/whitespace)', () => {
    const sec = section({ inputs: [{ type: 'tags', label: 'Likes', value: [] }] })
    const raw = rawFor({ label: 'Likes', key: '', value: ' , ,  ' })
    expect(validateProposal(raw, [sec], SETTINGS)).toBeNull()
  })

  // A `bullets` value made of only newlines/blanks is caught by the general
  // `raw.value.trim() === ''` guard above — `'\n'` is itself whitespace, so a `bullets`-specific
  // split-check (the `tags` test above has one, using `','`, which is NOT whitespace) would be
  // unreachable dead code. This pins that the general guard still rejects it for a `bullets` input.
  it('rejects a bullets value that is only blank lines (caught by the general blank-value guard)', () => {
    const sec = section({ inputs: [{ type: 'bullets', label: 'Notes', value: [] }] })
    const raw = rawFor({ label: 'Notes', key: '', value: '\n\n  \n' })
    expect(validateProposal(raw, [sec], SETTINGS)).toBeNull()
  })

  it("rejects a whitespace-only number value rather than fabricating 0 (Number('   ') === 0)", () => {
    const sec = section({ inputs: [{ type: 'number', label: 'Age', value: null }] })
    const raw = rawFor({ label: 'Age', key: '', value: '   ' })
    expect(validateProposal(raw, [sec], SETTINGS)).toBeNull()
  })

  it('accepts an empty text input', () => {
    const sec = section({ inputs: [{ type: 'text', label: 'Notes', value: '' }] })
    const raw = rawFor({ label: 'Notes', key: '', value: 'Loves flat whites' })
    const result = validateProposal(raw, [sec], SETTINGS)
    expect(result?.value).toBe('Loves flat whites')
    expect(result?.label).toBe('Notes')
    expect(result?.key).toBe('')
  })

  it('accepts an empty tags input', () => {
    const sec = section({ inputs: [{ type: 'tags', label: 'Likes', value: [] }] })
    const raw = rawFor({ label: 'Likes', key: '', value: 'Coffee, Hiking' })
    const result = validateProposal(raw, [sec], SETTINGS)
    expect(result?.label).toBe('Likes')
    expect(result?.key).toBe('')
  })

  it('accepts an empty bullets input', () => {
    const sec = section({ inputs: [{ type: 'bullets', label: 'Notes', value: [] }] })
    const raw = rawFor({ label: 'Notes', key: '', value: 'line one\nline two' })
    const result = validateProposal(raw, [sec], SETTINGS)
    expect(result?.label).toBe('Notes')
  })

  it('accepts an empty number input with a parseable value', () => {
    const sec = section({ inputs: [{ type: 'number', label: 'Age', value: null }] })
    const raw = rawFor({ label: 'Age', key: '', value: '34' })
    const result = validateProposal(raw, [sec], SETTINGS)
    expect(result?.value).toBe('34')
  })

  it('accepts a fields input targeting its one empty pair', () => {
    const raw = rawFor({ key: 'Employer', value: 'Loop Studio' })
    const result = validateProposal(raw, [section()], SETTINGS)
    expect(result?.key).toBe('Employer')
    expect(result?.value).toBe('Loop Studio')
  })

  // F1 / D-M10-12 part 1: the blank-value refusal is type-independent. The original I2 fix landed
  // only in the non-'fields' `else` branch — `raw.value.trim() === ''` was never checked for a
  // 'fields' pair, even though `isRawProposalShape` accepts any string including ''. This is
  // exactly Priya Nair's Employer pair from the design doc's own walkthrough.
  it('rejects a blank value on a fields pair (F1 — I2 never reached this branch)', () => {
    const raw = rawFor({ key: 'Employer', value: '' })
    expect(validateProposal(raw, [section()], SETTINGS)).toBeNull()
  })

  it('rejects a whitespace-only value on a fields pair (F1)', () => {
    const raw = rawFor({ key: 'Employer', value: '   ' })
    expect(validateProposal(raw, [section()], SETTINGS)).toBeNull()
  })

  it("sectionTitle always comes from the looked-up section, never from raw (raw carries a different title)", () => {
    const raw = rawFor({ sectionTitle: 'A Title The Model Made Up' })
    const result = validateProposal(raw, [section({ title: 'Personal Info' })], SETTINGS)
    expect(result?.sectionTitle).toBe('Personal Info')
  })

  it('clamps an overlong value to 500 characters', () => {
    const longValue = 'x'.repeat(600)
    const sec = section({ inputs: [{ type: 'text', label: 'Notes', value: '' }] })
    const raw = rawFor({ label: 'Notes', key: '', value: longValue })
    const result = validateProposal(raw, [sec], SETTINGS)
    expect(result?.value).toHaveLength(500)
    expect(result?.value).toBe('x'.repeat(500))
    // N1: the real budget is the SERIALIZED size, not any one field's raw length — pin that too,
    // not just that `value` itself got truncated to 500.
    expect(JSON.stringify(result).length).toBeLessThanOrEqual(2048)
  })

  it('clamps an overlong summary to 200 characters', () => {
    const longSummary = 'y'.repeat(250)
    const raw = { ...rawFor({ key: 'Employer' }), summary: longSummary }
    const result = validateProposal(raw, [section()], SETTINGS)
    expect(result?.summary).toHaveLength(200)
    expect(result?.summary).toBe('y'.repeat(200))
    expect(JSON.stringify(result).length).toBeLessThanOrEqual(2048)
  })

  it('does not clamp a value/summary already under the limit', () => {
    const raw = rawFor({ key: 'Employer' })
    const result = validateProposal(raw, [section()], SETTINGS)
    expect(result?.value).toBe('Loop Studio')
    expect(result?.summary).toBe('New job → Loop Studio')
  })

  // F4 / D-M10-12 part 3: `value` is trimmed at its one construction site, before the length
  // clamp, on every fillable type — including 'fields' — so the proposal strip and the eventually
  // filled field show the same string. `tags`/`bullets` already trim per-element via `splitList`
  // downstream in applyProposal; `text` and `fields` write the raw string verbatim, so they are the
  // two types that need this here.
  it('trims a padded value on a text input before storing it (F4)', () => {
    const sec = section({ inputs: [{ type: 'text', label: 'Notes', value: '' }] })
    const raw = rawFor({ label: 'Notes', key: '', value: '  Loop Studio  ' })
    const result = validateProposal(raw, [sec], SETTINGS)
    expect(result?.value).toBe('Loop Studio')
  })

  it('trims a padded value on a fields pair before storing it (F4)', () => {
    const raw = rawFor({ key: 'Employer', value: '  Loop Studio  ' })
    const result = validateProposal(raw, [section()], SETTINGS)
    expect(result?.value).toBe('Loop Studio')
  })

  // M4: `summary` gets the same trim discipline as `value` — a padded model `summary` would
  // otherwise render its padding verbatim in the proposal strip, even though the adjacent `value`
  // field is trimmed.
  it('trims a padded summary before storing it (M4)', () => {
    const raw = { ...rawFor({ key: 'Employer' }), summary: '  New job → Loop Studio  ' }
    const result = validateProposal(raw, [section()], SETTINGS)
    expect(result?.summary).toBe('New job → Loop Studio')
  })

  // M1's fix applied to summary too: trimming BEFORE the clamp is not enough on its own when the
  // clamp boundary itself lands on whitespace inside an already trim-stable string.
  it('trims the summary again after clamping, when the clamp boundary itself lands on whitespace (M1 discipline applied to summary, M4)', () => {
    const boundarySummary = 'y'.repeat(199) + ' z' // 201 chars, trim-stable; clamp to 200 lands on the space at index 199
    const raw = { ...rawFor({ key: 'Employer' }), summary: boundarySummary }
    const result = validateProposal(raw, [section()], SETTINGS)
    expect(result?.summary).toBe('y'.repeat(199))
  })

  // N1: MAX_VALUE_LEN/MAX_SUMMARY_LEN bound each field's raw UTF-16 length, but not the SERIALIZED
  // length JSON.stringify produces, and not `label`/`key` at all (they come from the section's own
  // unbounded-length data). Both scenarios below must be rejected outright by the final
  // JSON.stringify(proposal).length > 2048 guard, not merely truncated.
  it('rejects a proposal whose value clamps to 500 chars but expands past 2048 when JSON-escaped (control characters)', () => {
    const longControlValue = '\u0001'.repeat(600) // clamps to 500 code units, but each escapes to a 6-char \uXXXX sequence when serialized
    const sec = section({ inputs: [{ type: 'text', label: 'Notes', value: '' }] })
    const raw = rawFor({ label: 'Notes', key: '', value: longControlValue })
    expect(validateProposal(raw, [sec], SETTINGS)).toBeNull()
  })

  it("rejects a proposal whose fields key is long enough (unclamped) to blow the serialized 2048 budget", () => {
    const longKey = 'k'.repeat(3000)
    const sec = section({ inputs: [{ type: 'fields', label: 'Personal Info', value: [{ k: longKey, v: '' }] }] })
    const raw = rawFor({ label: 'Personal Info', key: longKey, value: 'Loop Studio' })
    expect(validateProposal(raw, [sec], SETTINGS)).toBeNull()
  })
})

// ---------------------------------------------------------------------------------------------
// applyProposal
// ---------------------------------------------------------------------------------------------

describe('applyProposal', () => {
  it("reason 'missing-section': a null section (deleted, or id no longer resolves)", () => {
    const result = applyProposal(aiProposal(), null, SETTINGS)
    expect(result).toEqual({ ok: false, reason: 'missing-section' })
  })

  // I1: applyProposal must not trust that the freshly-loaded `section` it was handed is the one
  // named by `proposal.sectionId` — a wiring slip that loads the wrong section (a different $id,
  // a different personId) must fail closed rather than silently succeed against the wrong target.
  // The starter "Personal Info" template is identical across every person (same title, same
  // `Details` label, same `Employer` pair), so this is exactly the scenario where a slip would go
  // unnoticed without this check.
  it("reason 'missing-section': the freshly loaded section's $id does not match proposal.sectionId (I1)", () => {
    const wrongSection = section({ $id: 'other-section', personId: 'other-person' })
    const result = applyProposal(aiProposal({ sectionId: 's0' }), wrongSection, SETTINGS)
    expect(result).toEqual({ ok: false, reason: 'missing-section' })
  })

  it.each(HIDE_SENSITIVE_VALUES)("reason 'sensitive': the section is flagged sensitive and hidden from 'ai', hideSensitive=%s", (hideSensitive) => {
    const sec = section({ sensitive: true, inputs: [{ type: 'fields', label: 'Personal Info', value: [{ k: 'Employer', v: '' }] }] })
    const result = applyProposal(aiProposal(), sec, { hideSensitive })
    expect(result).toEqual({ ok: false, reason: 'sensitive' })
  })

  it("reason 'missing-field': no input on the section has that label", () => {
    const sec = section({ inputs: [] })
    const result = applyProposal(aiProposal({ label: 'Nonexistent' }), sec, SETTINGS)
    expect(result).toEqual({ ok: false, reason: 'missing-field' })
  })

  // D-M10-13: same refusal as validateProposal — re-checked here because a section can acquire a
  // colliding label (e.g. a rename) between propose-time and apply-time even if it didn't have one
  // when the proposal was made.
  it("reason 'missing-field': the proposal's label matches more than one input on the freshly loaded section (D-M10-13)", () => {
    const sec = section({
      inputs: [
        { type: 'tags', label: 'Notes', value: [] },
        { type: 'text', label: 'Notes', value: '' },
      ],
    })
    const result = applyProposal(aiProposal({ label: 'Notes', key: '', value: 'Met at Loop Studio' }), sec, SETTINGS)
    expect(result).toEqual({ ok: false, reason: 'missing-field' })
  })

  it("reason 'missing-field': a fields input exists but no pair matches the proposal's key", () => {
    const sec = section({ inputs: [{ type: 'fields', label: 'Personal Info', value: [{ k: 'Employer', v: '' }] }] })
    const result = applyProposal(aiProposal({ key: 'Not A Real Key' }), sec, SETTINGS)
    expect(result).toEqual({ ok: false, reason: 'missing-field' })
  })

  it("reason 'unsupported-type': the named input's type is not fillable", () => {
    const sec = section({ inputs: [{ type: 'toggle', label: 'Active', value: false }] })
    const result = applyProposal(aiProposal({ label: 'Active', key: '' }), sec, SETTINGS)
    expect(result).toEqual({ ok: false, reason: 'unsupported-type' })
  })

  it("reason 'not-empty': a text input already holds a value", () => {
    const sec = section({ inputs: [{ type: 'text', label: 'Notes', value: 'already here' }] })
    const result = applyProposal(aiProposal({ label: 'Notes', key: '', value: 'new value' }), sec, SETTINGS)
    expect(result).toEqual({ ok: false, reason: 'not-empty' })
  })

  it("reason 'not-empty': a fields pair named by key already holds a value", () => {
    const result = applyProposal(aiProposal({ key: 'Home city', value: 'Berlin' }), section(), SETTINGS)
    expect(result).toEqual({ ok: false, reason: 'not-empty' })
  })

  // F2 / D-M10-12 part 2: fillSimpleInput returning null is always a VALUE rejection (the type
  // itself already passed isFillableInput above) — 'unsupported-type' named the wrong rule.
  it("reason 'invalid-value': applyProposal fails closed on a malformed number, defensively (validateProposal is the primary guard; this proves applyProposal does not trust a bypassed call) (F2)", () => {
    const sec = section({ inputs: [{ type: 'number', label: 'Age', value: null }] })
    const result = applyProposal(aiProposal({ label: 'Age', key: '', value: 'not-a-number' }), sec, SETTINGS)
    expect(result).toEqual({ ok: false, reason: 'invalid-value' })
  })

  // I2: same defense-in-depth shape as the malformed-number test above, but for a blank/whitespace
  // value — a caller that bypasses validateProposal must not get a vacuous "fill" that leaves the
  // field empty (text) or fabricates a 0 (number) while still reporting ok:true.
  it("reason 'invalid-value': applyProposal fails closed on a blank/whitespace text value, defensively (I2/F2)", () => {
    const sec = section({ inputs: [{ type: 'text', label: 'Notes', value: '' }] })
    const result = applyProposal(aiProposal({ label: 'Notes', key: '', value: '   ' }), sec, SETTINGS)
    expect(result).toEqual({ ok: false, reason: 'invalid-value' })
  })

  it("reason 'invalid-value': applyProposal fails closed on a whitespace-only number rather than fabricating 0 (Number('   ') === 0), defensively (I2/F2)", () => {
    const sec = section({ inputs: [{ type: 'number', label: 'Age', value: null }] })
    const result = applyProposal(aiProposal({ label: 'Age', key: '', value: '   ' }), sec, SETTINGS)
    expect(result).toEqual({ ok: false, reason: 'invalid-value' })
  })

  // N4: mirrors validateProposal's `raw.key !== ''` rejection on the non-fields path. This is the
  // "data changed under the proposal" case at apply time: the section named by `proposal.sectionId`
  // still resolves and the label still matches, but the input has since been re-typed away from
  // `fields` (so the `key` the proposal promised no longer names anything real on this input).
  it("reason 'missing-field': proposal.key is non-empty against a non-fields input — the input was re-typed away from 'fields' since the proposal was made (N4)", () => {
    const sec = section({ inputs: [{ type: 'text', label: 'Personal Info', value: '' }] })
    const result = applyProposal(aiProposal({ label: 'Personal Info', key: 'Employer', value: 'Loop Studio' }), sec, SETTINGS)
    expect(result).toEqual({ ok: false, reason: 'missing-field' })
  })

  // F1 / D-M10-12 part 1: this is applyProposal's own fail-closed defense for the 'fields' arm.
  // Unlike the non-'fields' path (which falls through to fillSimpleInput's own blank guards), the
  // 'fields' arm writes `proposal.value` verbatim with nothing upstream to catch a blank/whitespace
  // value — exactly the gap the re-review found: a hand-built or stale proposal reaching here with
  // a blank value against a genuinely empty pair must not report ok:true.
  it("reason 'invalid-value': a blank value against an empty fields pair (F1)", () => {
    const result = applyProposal(aiProposal({ key: 'Employer', value: '   ' }), section(), SETTINGS)
    expect(result).toEqual({ ok: false, reason: 'invalid-value' })
  })

  it('fills text: the string as-is', () => {
    const sec = section({ inputs: [{ type: 'text', label: 'Notes', value: '' }] })
    const result = applyProposal(aiProposal({ label: 'Notes', key: '', value: 'Loves flat whites' }), sec, SETTINGS)
    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error('expected ok')
    expect(result.inputs).toEqual([{ type: 'text', label: 'Notes', value: 'Loves flat whites' }])
  })

  // F4 / D-M10-12 part 3: the proposal strip and the filled field must show the same string.
  it('fills text: trims a padded value (F4)', () => {
    const sec = section({ inputs: [{ type: 'text', label: 'Notes', value: '' }] })
    const result = applyProposal(aiProposal({ label: 'Notes', key: '', value: '  Loves flat whites  ' }), sec, SETTINGS)
    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error('expected ok')
    expect(result.inputs).toEqual([{ type: 'text', label: 'Notes', value: 'Loves flat whites' }])
  })

  it('fills tags: splits on commas, trims, drops empties', () => {
    const sec = section({ inputs: [{ type: 'tags', label: 'Likes', value: [] }] })
    const result = applyProposal(aiProposal({ label: 'Likes', key: '', value: 'Coffee, , Hiking ,  ' }), sec, SETTINGS)
    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error('expected ok')
    expect(result.inputs).toEqual([{ type: 'tags', label: 'Likes', value: ['Coffee', 'Hiking'] }])
  })

  it('fills bullets: splits on newlines, trims, drops empties (collapsing blank lines)', () => {
    const sec = section({ inputs: [{ type: 'bullets', label: 'Notes', value: [] }] })
    const result = applyProposal(aiProposal({ label: 'Notes', key: '', value: 'line one\n\nline two\n   \n' }), sec, SETTINGS)
    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error('expected ok')
    expect(result.inputs).toEqual([{ type: 'bullets', label: 'Notes', value: ['line one', 'line two'] }])
  })

  it('fills number: parsed to a finite number', () => {
    const sec = section({ inputs: [{ type: 'number', label: 'Age', value: null }] })
    const result = applyProposal(aiProposal({ label: 'Age', key: '', value: '34' }), sec, SETTINGS)
    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error('expected ok')
    expect(result.inputs).toEqual([{ type: 'number', label: 'Age', value: 34 }])
  })

  it("fills fields: replaces exactly the named pair's v, leaving every other pair untouched", () => {
    const result = applyProposal(aiProposal({ key: 'Employer', value: 'Loop Studio' }), section(), SETTINGS)
    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error('expected ok')
    expect(result.inputs).toEqual([
      { type: 'fields', label: 'Personal Info', value: [{ k: 'Employer', v: 'Loop Studio' }, { k: 'Home city', v: 'Vienna' }] },
    ])
  })

  // F4 / D-M10-12 part 3: same trim guarantee as the text arm above, for the fields arm.
  it('fills fields: trims a padded value (F4)', () => {
    const result = applyProposal(aiProposal({ key: 'Employer', value: '  Loop Studio  ' }), section(), SETTINGS)
    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error('expected ok')
    expect(result.inputs).toEqual([
      { type: 'fields', label: 'Personal Info', value: [{ k: 'Employer', v: 'Loop Studio' }, { k: 'Home city', v: 'Vienna' }] },
    ])
  })

  it('leaves every other input on the section untouched (same object reference)', () => {
    const untouched: SectionInput = { type: 'text', label: 'Coffee order', value: 'Flat white' }
    const target: SectionInput = { type: 'text', label: 'Notes', value: '' }
    const sec = section({ inputs: [untouched, target] })
    const result = applyProposal(aiProposal({ label: 'Notes', key: '', value: 'filled' }), sec, SETTINGS)
    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error('expected ok')
    expect(result.inputs[0]).toBe(untouched)
    expect(result.inputs[1]).not.toBe(target)
  })

  it('never creates: cannot add an input, only replace an existing one\'s value (inputs array is same length)', () => {
    const sec = section({ inputs: [{ type: 'text', label: 'Notes', value: '' }] })
    // I3: capture the length BEFORE the call, from a value that cannot itself be affected by
    // whatever applyProposal does to `sec.inputs`. Reading `sec.inputs.length` AFTER the call (the
    // original form of this assertion) reads the very array the implementation could have mutated
    // in place — an implementation that pushes onto `section.inputs` and returns it (exactly the
    // creation D9 forbids) would pass, because both sides of the comparison grow together.
    const originalLength = sec.inputs.length
    const result = applyProposal(aiProposal({ label: 'Notes', key: '', value: 'filled' }), sec, SETTINGS)
    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error('expected ok')
    expect(result.inputs).toHaveLength(originalLength)
  })

  it('does not mutate the input arrays passed in (top-level array, the target input object, and a nested fields value array)', () => {
    const originalInputs: SectionInput[] = [
      { type: 'fields', label: 'Personal Info', value: [{ k: 'Employer', v: '' }, { k: 'Home city', v: 'Vienna' }] },
    ]
    const snapshot: SectionInput[] = JSON.parse(JSON.stringify(originalInputs))
    const sec = section({ inputs: originalInputs })

    const result = applyProposal(aiProposal({ key: 'Employer', value: 'Loop Studio' }), sec, SETTINGS)

    expect(result.ok).toBe(true)
    expect(originalInputs).toEqual(snapshot)
    expect(sec.inputs).toEqual(snapshot)
    expect(sec.inputs).toBe(originalInputs) // the property itself was never reassigned either
  })

  // N3: the no-mutation test above only covers the 'fields' path (a nested value array). Add a
  // simple-type (text) case so the same guarantee is pinned for the other branch of applyProposal.
  it('does not mutate the input arrays or objects passed in, for a simple (non-fields) input (N3)', () => {
    const target: SectionInput = { type: 'text', label: 'Notes', value: '' }
    const originalInputs: SectionInput[] = [target]
    const snapshot: SectionInput[] = JSON.parse(JSON.stringify(originalInputs))
    const sec = section({ inputs: originalInputs })

    const result = applyProposal(aiProposal({ label: 'Notes', key: '', value: 'filled' }), sec, SETTINGS)

    expect(result.ok).toBe(true)
    expect(originalInputs).toEqual(snapshot)
    expect(target).toEqual(snapshot[0])
    expect(sec.inputs).toBe(originalInputs) // the property itself was never reassigned either
  })
})

// ---------------------------------------------------------------------------------------------
// round-trip: validateProposal -> applyProposal agree on the stored value (M3 / D-M10-12 part 3)
// ---------------------------------------------------------------------------------------------

describe('round-trip: the filled value matches AiProposal.value exactly (M3 / D-M10-12 part 3)', () => {
  // M1: clamping AFTER trim can reintroduce trailing whitespace the trim just removed. This value
  // is already trim-stable (starts 'x', ends 'y') at 501 characters — `.trim()` is a no-op — but
  // clamping to MAX_VALUE_LEN (500) slices mid-string and lands exactly on the space at index 499,
  // so `clamp(value.trim(), 500)` with no second trim stores a value with a trailing space that the
  // fill sites' OWN trim then strips at apply time — breaking agreement between the two.
  const BOUNDARY_VALUE = 'x'.repeat(499) + ' y'
  const EXPECTED = 'x'.repeat(499)

  it('a padded text value: the filled input holds exactly what the returned AiProposal.value carries', () => {
    const sec = section({ inputs: [{ type: 'text', label: 'Notes', value: '' }] })
    const raw = rawFor({ label: 'Notes', key: '', value: BOUNDARY_VALUE })

    const proposal = validateProposal(raw, [sec], SETTINGS)
    if (proposal === null) throw new Error('expected a proposal')
    expect(proposal.value).toBe(EXPECTED) // concrete expectation — pins the trim-after-clamp fix

    const result = applyProposal(proposal, sec, SETTINGS)
    if (!result.ok) throw new Error('expected ok')
    const filled = result.inputs.find((i) => i.label === 'Notes')
    if (!filled || filled.type !== 'text') throw new Error('expected a text input')
    expect(filled.value).toBe(proposal.value) // agreement, not a second independent expectation
    expect(filled.value).toBe(EXPECTED)
  })

  it('a padded fields value: the filled pair holds exactly what the returned AiProposal.value carries', () => {
    const sec = section() // Personal Info: Employer empty, Home city already filled
    const raw = rawFor({ key: 'Employer', value: BOUNDARY_VALUE })

    const proposal = validateProposal(raw, [sec], SETTINGS)
    if (proposal === null) throw new Error('expected a proposal')
    expect(proposal.value).toBe(EXPECTED)

    const result = applyProposal(proposal, sec, SETTINGS)
    if (!result.ok) throw new Error('expected ok')
    const filled = result.inputs.find((i) => i.label === 'Personal Info')
    if (!filled || filled.type !== 'fields') throw new Error('expected a fields input')
    const pair = filled.value.find((p) => p.k === 'Employer')
    expect(pair?.v).toBe(proposal.value)
    expect(pair?.v).toBe(EXPECTED)
  })
})

// ---------------------------------------------------------------------------------------------
// tags/bullets splitting rules (shared behaviour, exercised through applyProposal — see the
// dedicated tests above too; these focus specifically on the collapsing-blanks edge cases)
// ---------------------------------------------------------------------------------------------

describe('tags/bullets splitting', () => {
  it('a single tag with no commas is a one-element array', () => {
    const sec = section({ inputs: [{ type: 'tags', label: 'Likes', value: [] }] })
    const result = applyProposal(aiProposal({ label: 'Likes', key: '', value: 'Coffee' }), sec, SETTINGS)
    if (!result.ok) throw new Error('expected ok')
    expect(result.inputs[0]).toEqual({ type: 'tags', label: 'Likes', value: ['Coffee'] })
  })

  // I2 changed these two expectations: an all-blank tags/bullets value used to "successfully" fill
  // with an empty array (`ok: true`, `value: []`) — a vacuous fill that would mark the note 'filed'
  // with nothing actually filed, and it can never be re-proposed. It must now fail closed instead.
  // F2 / D-M10-12 part 2: the reason for that failure is a VALUE rejection, not a type rejection —
  // 'invalid-value', not 'unsupported-type'.
  it('an all-blank tags value fails closed rather than fabricating an empty list (I2/F2)', () => {
    const sec = section({ inputs: [{ type: 'tags', label: 'Likes', value: [] }] })
    const result = applyProposal(aiProposal({ label: 'Likes', key: '', value: ' , ,  ' }), sec, SETTINGS)
    expect(result).toEqual({ ok: false, reason: 'invalid-value' })
  })

  it('an all-blank bullets value fails closed rather than fabricating an empty list (I2/F2)', () => {
    const sec = section({ inputs: [{ type: 'bullets', label: 'Notes', value: [] }] })
    const result = applyProposal(aiProposal({ label: 'Notes', key: '', value: '\n\n  \n' }), sec, SETTINGS)
    expect(result).toEqual({ ok: false, reason: 'invalid-value' })
  })
})
