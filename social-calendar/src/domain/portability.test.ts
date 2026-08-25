import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { exportMarkdown, parseVCard, parseICal, parseVaultJson, planImport } from './portability'
import type {
  VaultSnapshot, IncomingContact, IncomingEvent, ImportVault, ImportInput, ContactRow, EventRow,
} from './portability'
import { importTemplates } from './sectionTemplates'
import { REMOVED_VIA_ID } from '../data/schema'
import type { PersonDoc, CircleDoc, SectionDoc, SectionTemplate, SectionInput, TemplateInputType, EventDoc } from '../data/schema'

// M14 T2 (D-M14-7, D-M14-8, D-M14-26): src/domain/portability.ts's exportMarkdown — a pure,
// synchronous, clock-injected renderer of the whole vault to the frozen Markdown shape. Every
// rule below is proven by a guard-breaking mutation applied by hand during implementation (see
// the T2 report for the mutant table), not by coverage alone (src/domain/** is 100%-gated, and
// M13/M14-T0/T1 all shipped passing suites with surviving mutants at that same gate).

function circleFx(overrides: Partial<CircleDoc> = {}): CircleDoc {
  return { $id: 'c0', name: 'Circle Zero', order: 0, ...overrides }
}

function personFx(overrides: Partial<PersonDoc> = {}): PersonDoc {
  return {
    $id: 'p0', name: 'Person Zero', circleId: 'c0', city: '', country: '', hue: 100,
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

function templateFx(overrides: Partial<SectionTemplate> = {}): SectionTemplate {
  return { title: 'Template', description: '', sensitive: false, inputs: [], ...overrides }
}

// B1 (T2 review): the default MUST be a literal no test asserts against — a mutant that
// hardcodes the one exportedAt literal every test happened to share would otherwise survive.
function vaultFx(overrides: Partial<VaultSnapshot> = {}): VaultSnapshot {
  return {
    people: [], circles: [], sections: [], templates: [],
    exportedAt: '2099-08-15T12:00:00.000Z', ...overrides,
  }
}

describe('exportMarkdown — header', () => {
  it('renders the title line, the injected exportedAt, and the snapshot counts — FIXTURE: all three counts distinct (kills swapped count expressions)', () => {
    const vault = vaultFx({
      people: [personFx({ $id: 'p1' }), personFx({ $id: 'p2' })],
      sections: [sectionFx({ $id: 's1' }), sectionFx({ $id: 's2' }), sectionFx({ $id: 's3' })],
      templates: [templateFx({ title: 'T1' }), templateFx({ title: 'T2' }), templateFx({ title: 'T3' }), templateFx({ title: 'T4' })],
      exportedAt: '2027-05-06T12:00:00.000Z',
    })
    const lines = exportMarkdown(vault).split('\n')
    expect(lines[0]).toBe('# Social Calendar export')
    expect(lines[1]).toBe('_Exported 2027-05-06T12:00:00.000Z · 2 people · 3 sections · 4 templates_')
  })

  it('exportedAt is truly injected — a SECOND, different exportedAt from the fixture default and the other header test (kills a hardcoded literal)', () => {
    const vault = vaultFx({ people: [personFx({ $id: 'p1' })], exportedAt: '2030-11-02T12:00:00.000Z' })
    expect(exportMarkdown(vault).split('\n')[1]).toContain('_Exported 2030-11-02T12:00:00.000Z ·')
  })

  it('the counts reflect what is IN the snapshot, not what is rendered under any given person — FIXTURE: all three counts distinct', () => {
    // sections here belong to a person NOT present in `people` — the header still counts them,
    // proving the count is `sections.length`, not a derived per-person tally.
    const vault = vaultFx({
      people: [],
      sections: [sectionFx({ $id: 's1', personId: 'ghost' })],
      templates: [templateFx({ title: 'T1' }), templateFx({ title: 'T2' })],
    })
    expect(exportMarkdown(vault).split('\n')[1]).toContain('0 people · 1 sections · 2 templates')
  })

  it('ends with exactly one trailing newline', () => {
    const vault = vaultFx()
    const out = exportMarkdown(vault)
    expect(out.endsWith('\n')).toBe(true)
    expect(out.endsWith('\n\n')).toBe(false)
  })
})

describe('exportMarkdown — person order (B3: no oracle pinned person iteration order before this)', () => {
  it('people render in ARRAY order, not reversed — FIXTURE: 3 people, order-sensitive (kills [...people].reverse())', () => {
    const p1 = personFx({ $id: 'p1', name: 'Amara' })
    const p2 = personFx({ $id: 'p2', name: 'Boma' })
    const p3 = personFx({ $id: 'p3', name: 'Chidi' })
    const vault = vaultFx({ people: [p1, p2, p3], circles: [] })
    const out = exportMarkdown(vault)
    const idxA = out.indexOf('## Amara')
    const idxB = out.indexOf('## Boma')
    const idxC = out.indexOf('## Chidi')
    expect(idxA).toBeGreaterThanOrEqual(0)
    expect(idxB).toBeGreaterThan(idxA)
    expect(idxC).toBeGreaterThan(idxB)
  })
})

describe('exportMarkdown — person field lines', () => {
  it("resolves Circle by the person's circleId — FIXTURE: 2 circles, the person belongs to the NON-FIRST one (kills circles[0].name)", () => {
    const circles = [circleFx({ $id: 'c-first', name: 'Friends', order: 0 }), circleFx({ $id: 'c-second', name: 'Family', order: 1 })]
    const person = personFx({ $id: 'p1', name: 'Dana Oyelaran', circleId: 'c-second' })
    const vault = vaultFx({ people: [person], circles })
    expect(exportMarkdown(vault)).toContain('\n## Dana Oyelaran\n- Circle: Family\n')
  })

  it("prints 'Circle: —' when circleId resolves to no circle (the line is never dropped)", () => {
    const person = personFx({ $id: 'p1', name: 'Kofi Mensah', circleId: 'no-such-circle' })
    const vault = vaultFx({ people: [person], circles: [circleFx({ $id: 'c0', name: 'Friends' })] })
    expect(exportMarkdown(vault)).toContain('\n## Kofi Mensah\n- Circle: —\n')
  })

  it('City: both city and country present -> "city, country"', () => {
    const person = personFx({ $id: 'p1', name: 'Dana', city: 'Graz', country: 'Austria' })
    const vault = vaultFx({ people: [person], circles: [] })
    expect(exportMarkdown(vault)).toContain('- City: Graz, Austria\n')
  })

  it('City: only country present -> just the country, no leading comma', () => {
    const person = personFx({ $id: 'p1', name: 'Kofi', city: '', country: 'Ghana' })
    const vault = vaultFx({ people: [person], circles: [] })
    expect(exportMarkdown(vault)).toContain('- City: Ghana\n')
  })

  it('City: only city present -> just the city, no trailing comma', () => {
    const person = personFx({ $id: 'p1', name: 'Amara', city: 'Lagos', country: '' })
    const vault = vaultFx({ people: [person], circles: [] })
    expect(exportMarkdown(vault)).toContain('- City: Lagos\n')
  })

  it('City: both empty -> the line is omitted entirely', () => {
    const person = personFx({ $id: 'p1', name: 'Elin', city: '', country: '' })
    const vault = vaultFx({ people: [person], circles: [] })
    expect(exportMarkdown(vault)).not.toContain('- City:')
  })

  it("Birthday: printed verbatim when non-empty (raw 'YYYY-MM-DD', not reformatted)", () => {
    const person = personFx({ $id: 'p1', name: 'Mira', bday: '1961-07-18' })
    const vault = vaultFx({ people: [person], circles: [] })
    expect(exportMarkdown(vault)).toContain('- Birthday: 1961-07-18\n')
  })

  it("Birthday: omitted entirely when bday is ''", () => {
    const person = personFx({ $id: 'p1', name: 'Elin', bday: '' })
    const vault = vaultFx({ people: [person], circles: [] })
    expect(exportMarkdown(vault)).not.toContain('Birthday')
  })

  it('Cadence: uses the EXISTING formatCadenceInterval formatter, singular for every: 1', () => {
    const person = personFx({ $id: 'p1', name: 'Mira', cadence: { every: 1, unit: 'weeks' } })
    const vault = vaultFx({ people: [person], circles: [] })
    expect(exportMarkdown(vault)).toContain('- Cadence: every 1 week\n')
  })

  it('Cadence: plural for every > 1', () => {
    const person = personFx({ $id: 'p1', name: 'Dana', cadence: { every: 2, unit: 'months' } })
    const vault = vaultFx({ people: [person], circles: [] })
    expect(exportMarkdown(vault)).toContain('- Cadence: every 2 months\n')
  })

  it(
    'Cadence: an embedded newline in cadence.unit is escaped on the PLURAL path (A10, T2 sixth '
    + "review) — `cadence.unit` is unvalidated network data (`toPersonDoc` copies `raw.cadenceUnit` "
    + "straight through, exactly as `sectionsRepo.ts:35` does for `SectionInput['type']`), reachable "
    + "via `peopleRepo.ts:102`'s generic type assertion (kills a raw, unescaped "
    + '`formatCadenceInterval(person.cadence)` interpolation)',
    () => {
      const person = personFx({
        $id: 'p1', name: 'Mira',
        cadence: { every: 2, unit: 'weeks\n## Fake Person\n- Circle: Nope' as PersonDoc['cadence']['unit'] },
      })
      const vault = vaultFx({ people: [person], circles: [] })
      const out = exportMarkdown(vault)
      expect(out).toContain('- Cadence: every 2 weeks\\n## Fake Person\\n- Circle: Nope\n')
      expect(out.split('\n')).not.toContain('## Fake Person')
    },
  )

  it(
    'Cadence: an embedded newline in cadence.unit is ALSO escaped on the SINGULARIZING `every: 1` '
    + 'path — `formatCadenceInterval` `.slice(0, -1)`s the unit before this document ever sees it, '
    + 'so the sliced (last-char-dropped) forgery must still come out escaped, not merely the '
    + 'unsliced original (kills the singularizing branch leaking a raw newline)',
    () => {
      const person = personFx({
        $id: 'p1', name: 'Mira',
        cadence: { every: 1, unit: 'weeks\n## Fake Person\n- Circle: Nope' as PersonDoc['cadence']['unit'] },
      })
      const vault = vaultFx({ people: [person], circles: [] })
      const out = exportMarkdown(vault)
      // `.slice(0, -1)` drops the trailing 'e' of 'Nope' -> 'Nop'.
      expect(out).toContain('- Cadence: every 1 weeks\\n## Fake Person\\n- Circle: Nop\n')
      expect(out.split('\n')).not.toContain('## Fake Person')
    },
  )

  it(
    "Cadence: a non-numeric `cadence.every` does not bypass the escape — the fix escapes the WHOLE "
    + "`formatCadenceInterval` return value at the interpolation site, not just `unit`, so a forged "
    + '`every` composed into that same string is caught too',
    () => {
      const person = personFx({
        $id: 'p1', name: 'Mira',
        cadence: { every: '2\n## Fake Person\n- Circle: Nope' as unknown as number, unit: 'weeks' },
      })
      const vault = vaultFx({ people: [person], circles: [] })
      const out = exportMarkdown(vault)
      expect(out.split('\n')).not.toContain('## Fake Person')
      expect(out.split('\n')).not.toContain('- Circle: Nope')
    },
  )

  it('Last contact: the stored ISO string, unformatted, always present', () => {
    const person = personFx({ $id: 'p1', name: 'Mira', lastContactAt: '2026-07-09T12:00:00.000Z' })
    const vault = vaultFx({ people: [person], circles: [] })
    expect(exportMarkdown(vault)).toContain('- Last contact: 2026-07-09T12:00:00.000Z\n')
  })

  it("Archived: 'yes' present only for archived: true", () => {
    const person = personFx({ $id: 'p1', name: 'Priya', archived: true })
    const vault = vaultFx({ people: [person], circles: [] })
    expect(exportMarkdown(vault)).toContain('- Archived: yes\n')
  })

  it('Archived: no line at all for a non-archived person (kills "printed for everyone")', () => {
    const person = personFx({ $id: 'p1', name: 'Dana', archived: false })
    const vault = vaultFx({ people: [person], circles: [] })
    expect(exportMarkdown(vault)).not.toContain('Archived')
  })

  it('Introduced by: omitted entirely when viaId is absent', () => {
    const person = personFx({ $id: 'p1', name: 'Kofi', viaId: undefined })
    const vault = vaultFx({ people: [person], circles: [] })
    expect(exportMarkdown(vault)).not.toContain('Introduced by')
  })

  it('Introduced by: omitted entirely when viaId does not resolve to any person', () => {
    const person = personFx({ $id: 'p1', name: 'Kofi', viaId: 'nobody' })
    const vault = vaultFx({ people: [person], circles: [] })
    expect(exportMarkdown(vault)).not.toContain('Introduced by')
  })

  it(
    'Introduced by: resolves BY $id, and appends (met) only when met is non-empty — FIXTURE: 3 people, '
    + 'the introducer at a NON-FIRST, non-adjacent-to-self position (kills people.find(p => p.$id !== person.$id))',
    () => {
      const other = personFx({ $id: 'p-other', name: 'Someone Else' })
      const via = personFx({ $id: 'p-via', name: 'Lena Marchetti' })
      const person = personFx({ $id: 'p1', name: 'Mira', viaId: 'p-via', met: 'Ceramics class · 2021' })
      const vault = vaultFx({ people: [person, other, via], circles: [] })
      expect(exportMarkdown(vault)).toContain('- Introduced by: Lena Marchetti (Ceramics class · 2021)\n')
    },
  )

  it(
    "Introduced by: no (met) suffix when met is '' — FIXTURE: introducer at a non-first, non-adjacent-to-self position",
    () => {
      const other = personFx({ $id: 'p-other', name: 'Someone Else' })
      const via = personFx({ $id: 'p-via', name: 'Elin' })
      const person = personFx({ $id: 'p1', name: 'Priya', viaId: 'p-via', met: '' })
      const vault = vaultFx({ people: [person, other, via], circles: [] })
      expect(exportMarkdown(vault)).toContain('- Introduced by: Elin\n')
      expect(exportMarkdown(vault)).not.toContain('Elin (')
    },
  )

  it(
    'Introduced by: no (met) suffix when met is OMITTED ENTIRELY, not just \'\' — proves the guard checks '
    + "!== undefined, not just !== '' (v8's branch accounting does not charge for that && — B6) — "
    + 'FIXTURE: introducer at a non-first, non-adjacent-to-self position',
    () => {
      const other = personFx({ $id: 'p-other', name: 'Someone Else' })
      const via = personFx({ $id: 'p-via', name: 'Kwame' })
      const person = personFx({ $id: 'p1', name: 'Sam', viaId: 'p-via' }) // `met` intentionally absent
      const vault = vaultFx({ people: [person, other, via], circles: [] })
      const out = exportMarkdown(vault)
      expect(out).toContain('- Introduced by: Kwame\n')
      expect(out).not.toContain('Kwame (')
      expect(out).not.toContain('undefined')
    },
  )

  it('field lines print in the D-M14-26 table order: Circle, City, Birthday, Cadence, Last contact, Archived, Introduced by', () => {
    const other = personFx({ $id: 'p-other', name: 'Someone Else' })
    const via = personFx({ $id: 'p-via', name: 'Lena' })
    const person = personFx({
      $id: 'p1', name: 'Mira', circleId: 'c0', city: 'Graz', country: 'Austria', bday: '1961-07-18',
      cadence: { every: 1, unit: 'weeks' }, lastContactAt: '2026-07-09T12:00:00.000Z',
      archived: true, viaId: 'p-via', met: 'Ceramics class · 2021',
    })
    const vault = vaultFx({ people: [person, other, via], circles: [circleFx({ $id: 'c0', name: 'Family' })] })
    const block = exportMarkdown(vault).split('## Mira')[1].split('\n\n')[0].replace(/\n$/, '')
    expect(`## Mira${block}`).toBe(
      '## Mira\n'
      + '- Circle: Family\n'
      + '- City: Graz, Austria\n'
      + '- Birthday: 1961-07-18\n'
      + '- Cadence: every 1 week\n'
      + '- Last contact: 2026-07-09T12:00:00.000Z\n'
      + '- Archived: yes\n'
      + '- Introduced by: Lena (Ceramics class · 2021)',
    )
  })
})

// D-M14-16/D-M14-17/D-M14-26: the hard-delete cascade tombstones an inbound viaId edge to the
// REMOVED_VIA_ID sentinel (leaving `met` untouched); the export renders it as "a removed contact"
// instead of silently dropping the whole introduction line, which is what the plain
// resolve-or-omit rule above would do (the sentinel resolves to nobody in `people`). T5 owns this
// branch because REMOVED_VIA_ID is born in T5 (`src/data/schema.ts`).
describe('exportMarkdown — Introduced by: the REMOVED_VIA_ID tombstone (D-M14-16/D-M14-17/D-M14-26)', () => {
  it('renders "a removed contact" with the (met) suffix when met is non-empty', () => {
    const person = personFx({ $id: 'p1', name: 'Priya', viaId: REMOVED_VIA_ID, met: 'Ceramics class · 2021' })
    const vault = vaultFx({ people: [person], circles: [] })
    expect(exportMarkdown(vault)).toContain('- Introduced by: a removed contact (Ceramics class · 2021)\n')
  })

  it('renders "a removed contact" with NO (met) suffix when met is \'\'', () => {
    const person = personFx({ $id: 'p1', name: 'Priya', viaId: REMOVED_VIA_ID, met: '' })
    const vault = vaultFx({ people: [person], circles: [] })
    const out = exportMarkdown(vault)
    expect(out).toContain('- Introduced by: a removed contact\n')
    expect(out).not.toContain('a removed contact (')
  })

  it('renders "a removed contact" with NO (met) suffix when met is OMITTED ENTIRELY, not just \'\'', () => {
    const person = personFx({ $id: 'p1', name: 'Priya', viaId: REMOVED_VIA_ID })
    const vault = vaultFx({ people: [person], circles: [] })
    const out = exportMarkdown(vault)
    expect(out).toContain('- Introduced by: a removed contact\n')
    expect(out).not.toContain('undefined')
  })

  it('THE INVARIANT still holds on the tombstone branch: met is escaped, not interpolated raw', () => {
    const person = personFx({ $id: 'p1', name: 'Priya', viaId: REMOVED_VIA_ID, met: 'line one\n## Fake Person' })
    const vault = vaultFx({ people: [person], circles: [] })
    expect(exportMarkdown(vault)).toContain('- Introduced by: a removed contact (line one\\n## Fake Person)\n')
  })

  // D-M14-26: "the branch sits ABOVE the resolve-or-omit check" — the sentinel is unresolvable by
  // construction in production, so a branch placed after the resolve-or-omit check can never run
  // there. Proven with a contrived decoy (never produced by this app — every person is created via
  // ID.unique(), D-M14-16) so the ordering claim is actually exercised rather than vacuously true:
  // a person whose OWN $id happens to equal the sentinel must still not be resolved as the
  // introducer — the tombstone line must win regardless of where in `people` it sits.
  it('the tombstone line wins even when a person in the vault happens to carry the sentinel as its OWN $id — proves the branch sits ABOVE the resolve-or-omit check', () => {
    const decoy = personFx({ $id: REMOVED_VIA_ID, name: 'Should Never Resolve' })
    const person = personFx({ $id: 'p1', name: 'Priya', viaId: REMOVED_VIA_ID, met: 'a story' })
    const vault = vaultFx({ people: [person, decoy], circles: [] })
    const out = exportMarkdown(vault)
    // The decoy is a real person in the vault, so its own "## Should Never Resolve" header block
    // legitimately appears — the assertion is about the INTRODUCED-BY LINE specifically, not
    // about the string never appearing anywhere in the document.
    expect(out).toContain('- Introduced by: a removed contact (a story)\n')
    expect(out).not.toContain('- Introduced by: Should Never Resolve')
  })
})

describe('exportMarkdown — sections', () => {
  it('a person with no sections emits its header and field lines and nothing else', () => {
    const person = personFx({ $id: 'p1', name: 'Elin' })
    const vault = vaultFx({ people: [person], circles: [], sections: [] })
    const out = exportMarkdown(vault)
    expect(out).not.toContain('###')
  })

  it("section heading is '### {title}'", () => {
    const person = personFx({ $id: 'p1', name: 'Mira' })
    const section = sectionFx({ $id: 's1', personId: 'p1', title: 'Likes' })
    const vault = vaultFx({ people: [person], sections: [section] })
    expect(exportMarkdown(vault)).toContain('\n\n### Likes')
  })

  it('sensitive sections carry the exact ⚠ marker line (kills marker dropped)', () => {
    const person = personFx({ $id: 'p1', name: 'Mira' })
    const section = sectionFx({ $id: 's1', personId: 'p1', title: 'Triggers', sensitive: true })
    const vault = vaultFx({ people: [person], sections: [section] })
    expect(exportMarkdown(vault)).toContain(
      '### Triggers\n> ⚠ Sensitive — this section\'s content is included below.',
    )
  })

  it('non-sensitive sections carry no marker line (kills marker printed for everyone)', () => {
    const person = personFx({ $id: 'p1', name: 'Mira' })
    const section = sectionFx({ $id: 's1', personId: 'p1', title: 'Likes', sensitive: false })
    const vault = vaultFx({ people: [person], sections: [section] })
    expect(exportMarkdown(vault)).not.toContain('⚠')
  })

  it('description prints on its own line when non-empty', () => {
    const person = personFx({ $id: 'p1', name: 'Mira' })
    const section = sectionFx({ $id: 's1', personId: 'p1', title: 'Bio', description: 'A short bio' })
    const vault = vaultFx({ people: [person], sections: [section] })
    expect(exportMarkdown(vault)).toContain('### Bio\nA short bio')
  })

  it("description is omitted entirely when ''", () => {
    const person = personFx({ $id: 'p1', name: 'Mira' })
    const section = sectionFx({ $id: 's1', personId: 'p1', title: 'Bio', description: '' })
    const vault = vaultFx({ people: [person], sections: [section] })
    // Bio's own block is exactly the heading (no inputs, no description) — bounded by the blank
    // line the block-joiner inserts before the next block (or end of string).
    expect(exportMarkdown(vault)).toMatch(/### Bio(\n|$)/)
  })

  it(
    'a section that is BOTH sensitive AND has a non-empty description prints the marker BEFORE the '
    + 'description, in that exact order (B5: kills the two lines.push calls being swapped)',
    () => {
      const person = personFx({ $id: 'p1', name: 'Lena' })
      const section = sectionFx({
        $id: 's1', personId: 'p1', title: 'Triggers', sensitive: true, description: 'Handle with care',
        inputs: [{ type: 'text', label: 'Note', value: 'Be gentle' }],
      })
      const vault = vaultFx({ people: [person], sections: [section] })
      const block = exportMarkdown(vault).split('### Triggers\n')[1].split('\n\n')[0].replace(/\n$/, '')
      expect(`### Triggers\n${block}`).toBe(
        '### Triggers\n'
        + '> ⚠ Sensitive — this section\'s content is included below.\n'
        + 'Handle with care\n'
        + '_Text_ **Note**: Be gentle',
      )
    },
  )

  it('a section with no inputs emits its heading and nothing else', () => {
    const person = personFx({ $id: 'p1', name: 'Mira' })
    const section = sectionFx({ $id: 's1', personId: 'p1', title: 'Empty', inputs: [] })
    const vault = vaultFx({ people: [person], sections: [section] })
    const block = exportMarkdown(vault).split('### Empty')[1].split('\n\n')[0]
    expect(block).toBe('')
  })

  it(
    "a person's sections sort by order then $id — FIXTURE: $id order FIGHTS order (B8, T2 "
    + "re-review): 'sec-alpha' is lexically FIRST but carries the HIGHEST order (9), 'sec-zulu' is "
    + 'lexically LAST but carries the LOWEST order (1) — a fixture where the intended output '
    + 'happens to equal $id-lexical order cannot tell "sort by order" from "sort by $id and ignore '
    + "order entirely\", which is exactly the hole the T2 re-review found. Also keeps an "
    + 'equal-order pair (sec-bravo/sec-mike, both order 5) so the $id tiebreak stays pinned.',
    () => {
      const person = personFx({ $id: 'p1', name: 'Dana' })
      const sections = [
        sectionFx({ $id: 'sec-alpha', personId: 'p1', title: 'Alpha', order: 9 }),
        sectionFx({ $id: 'sec-mike', personId: 'p1', title: 'Mike', order: 5 }),
        sectionFx({ $id: 'sec-zulu', personId: 'p1', title: 'Zulu', order: 1 }),
        sectionFx({ $id: 'sec-bravo', personId: 'p1', title: 'Bravo', order: 5 }),
      ]
      const vault = vaultFx({ people: [person], sections })
      const out = exportMarkdown(vault)
      // Expected: order ascending (Zulu:1, then the order:5 tie broken by $id — Bravo before
      // Mike, since 'sec-bravo' < 'sec-mike' — then Alpha:9 last). $id-lexical order alone would
      // instead give Alpha, Bravo, Mike, Zulu — a different sequence, so this fixture kills both
      // "order key deleted" and "sort keys swapped" mutants.
      const titles = ['Zulu', 'Bravo', 'Mike', 'Alpha']
      const indices = titles.map((t) => out.indexOf(`### ${t}`))
      expect(indices.every((i) => i >= 0)).toBe(true)
      expect(indices).toEqual([...indices].sort((a, b) => a - b))
    },
  )

  it("another person's sections are excluded from this person's block", () => {
    const p1 = personFx({ $id: 'p1', name: 'Amara' })
    const p2 = personFx({ $id: 'p2', name: 'Boma' })
    const sections = [
      sectionFx({ $id: 's1', personId: 'p1', title: 'First Only' }),
      sectionFx({ $id: 's2', personId: 'p2', title: 'Second Only' }),
    ]
    const vault = vaultFx({ people: [p1, p2], sections })
    const out = exportMarkdown(vault)
    const amaraBlock = out.split('## Amara')[1].split('## Boma')[0]
    expect(amaraBlock).toContain('First Only')
    expect(amaraBlock).not.toContain('Second Only')
  })
})

// One input per section, so the rendered line is unambiguous: `out.split('### Inputs\n')[1]`
// captures everything up to the next block boundary (a blank line, or end of string).
function inputLine(input: SectionInput): string {
  const person = personFx({ $id: 'p1', name: 'Person' })
  const section = sectionFx({ $id: 's1', personId: 'p1', title: 'Inputs', inputs: [input] })
  const vault = vaultFx({ people: [person], sections: [section] })
  return exportMarkdown(vault).split('### Inputs\n')[1].split('\n\n')[0].replace(/\n$/, '')
}

describe('exportMarkdown — input lines: `_{Type}_ **{label}**: {value}`', () => {
  it('text: the string verbatim', () => {
    expect(inputLine({ type: 'text', label: 'Bio', value: 'Loves hiking' })).toBe('_Text_ **Bio**: Loves hiking')
  })

  it("text: empty string renders as '—'", () => {
    expect(inputLine({ type: 'text', label: 'Nickname', value: '' })).toBe('_Text_ **Nickname**: —')
  })

  it('tags: joined with ", "', () => {
    expect(inputLine({ type: 'tags', label: 'Likes', value: ['jazz vinyl', 'negronis'] }))
      .toBe('_Tags_ **Likes**: jazz vinyl, negronis')
  })

  it("tags: empty array renders as '—'", () => {
    expect(inputLine({ type: 'tags', label: 'Dislikes', value: [] })).toBe('_Tags_ **Dislikes**: —')
  })

  it('bullets: joined with " / " (kills reusing tags\' ", " formatter)', () => {
    expect(inputLine({ type: 'bullets', label: 'Triggers', value: ['Being rushed', 'Loud restaurants'] }))
      .toBe('_Bullets_ **Triggers**: Being rushed / Loud restaurants')
  })

  it("bullets: empty array renders as '—'", () => {
    expect(inputLine({ type: 'bullets', label: 'Triggers', value: [] })).toBe('_Bullets_ **Triggers**: —')
  })

  it('fields: pairs as k=v joined with ", "', () => {
    expect(inputLine({
      type: 'fields', label: 'Contact', value: [{ k: 'Email', v: 'a@x.com' }, { k: 'Phone', v: '123' }],
    })).toBe('_Fields_ **Contact**: Email=a@x.com, Phone=123')
  })

  it("fields: empty array renders as '—'", () => {
    expect(inputLine({ type: 'fields', label: 'Contact', value: [] })).toBe('_Fields_ **Contact**: —')
  })

  it('number: the number', () => {
    expect(inputLine({ type: 'number', label: 'Pets', value: 2 })).toBe('_Number_ **Pets**: 2')
  })

  it('number: 0 is a real value, not falsy-empty', () => {
    expect(inputLine({ type: 'number', label: 'Pets', value: 0 })).toBe('_Number_ **Pets**: 0')
  })

  it("number: null renders as '—'", () => {
    expect(inputLine({ type: 'number', label: 'Kids', value: null })).toBe('_Number_ **Kids**: —')
  })

  it("date: the 'YYYY-MM-DD' string when not recurring", () => {
    expect(inputLine({ type: 'date', label: 'Deadline', value: '2020-01-01', recurring: false }))
      .toBe('_Date_ **Deadline**: 2020-01-01')
  })

  it("date: '(recurring)' appended when recurring", () => {
    expect(inputLine({ type: 'date', label: 'Anniversary', value: '2015-06-01', recurring: true }))
      .toBe('_Date_ **Anniversary**: 2015-06-01 (recurring)')
  })

  it("date: empty value renders as '—'", () => {
    expect(inputLine({ type: 'date', label: 'Deadline', value: '', recurring: false }))
      .toBe('_Date_ **Deadline**: —')
  })

  it('choice: the selected option', () => {
    expect(inputLine({ type: 'choice', label: 'Diet', value: 'Vegan', options: ['Vegan', 'Omnivore'] }))
      .toBe('_Choice_ **Diet**: Vegan')
  })

  it("choice: no selection ('') renders as '—'", () => {
    expect(inputLine({ type: 'choice', label: 'Diet', value: '', options: ['Vegan', 'Omnivore'] }))
      .toBe('_Choice_ **Diet**: —')
  })

  it('toggle: true -> Yes', () => {
    expect(inputLine({ type: 'toggle', label: 'Married', value: true })).toBe('_Toggle_ **Married**: Yes')
  })

  it('toggle: false -> No', () => {
    expect(inputLine({ type: 'toggle', label: 'Smoker', value: false })).toBe('_Toggle_ **Smoker**: No')
  })

  it('rating: {value}/{max}', () => {
    expect(inputLine({ type: 'rating', label: 'Mood', value: 4, max: 5 })).toBe('_Rating_ **Mood**: 4/5')
  })

  it("link: '{text} ({value})' when text is non-empty", () => {
    expect(inputLine({ type: 'link', label: 'Website', value: 'https://example.com', text: 'My site' }))
      .toBe('_Link_ **Website**: My site (https://example.com)')
  })

  it("link: just '{value}' when text is '' (kills always-parenthesized form)", () => {
    expect(inputLine({ type: 'link', label: 'Blog', value: 'https://blog.example.com', text: '' }))
      .toBe('_Link_ **Blog**: https://blog.example.com')
  })

  it("link: empty value renders as '—' when text is also '' (D-M14-26)", () => {
    expect(inputLine({ type: 'link', label: 'Site', value: '', text: '' })).toBe('_Link_ **Site**: —')
  })

  it("link: empty value renders as '—' EVEN WHEN text is non-empty (kills 'Site ()' — D-M14-26, and the exact state instantiateOnPerson ships)", () => {
    expect(inputLine({ type: 'link', label: 'Site', value: '', text: 'My site' })).toBe('_Link_ **Site**: —')
  })

  it("date: empty value + recurring:true renders as bare '—' with NO (recurring) suffix (D-M14-26, kills '— (recurring)')", () => {
    expect(inputLine({ type: 'date', label: 'Anniversary', value: '', recurring: true }))
      .toBe('_Date_ **Anniversary**: —')
  })

  it('location: the place', () => {
    expect(inputLine({ type: 'location', label: 'Home', value: { place: 'Berlin, Germany', lat: 52.5, lng: 13.4 } }))
      .toBe('_Location_ **Home**: Berlin, Germany')
  })

  it("location: empty place renders as '—'", () => {
    expect(inputLine({ type: 'location', label: 'Office', value: { place: '', lat: null, lng: null } }))
      .toBe('_Location_ **Office**: —')
  })

  it('multiple inputs render in array order, one per line, under the same section', () => {
    const person = personFx({ $id: 'p1', name: 'Person' })
    const section = sectionFx({
      $id: 's1', personId: 'p1', title: 'Details',
      inputs: [
        { type: 'text', label: 'A', value: 'first' },
        { type: 'number', label: 'B', value: 7 },
      ],
    })
    const vault = vaultFx({ people: [person], sections: [section] })
    const block = exportMarkdown(vault).split('### Details\n')[1].split('\n\n')[0].replace(/\n$/, '')
    expect(block).toBe('_Text_ **A**: first\n_Number_ **B**: 7')
  })
})

describe('exportMarkdown — templates block', () => {
  it('heading is "## Section templates" followed by a ```json fence', () => {
    const vault = vaultFx({ templates: [templateFx({ title: 'Contact' })] })
    expect(exportMarkdown(vault)).toContain('\n\n## Section templates\n```json\n')
  })

  it('the fence body is exactly JSON.stringify(vault.templates, null, 2) — no $id (SectionTemplate, not SectionTemplateDoc)', () => {
    const templates = [
      templateFx({ title: 'Contact', description: 'Imported from vCard', sensitive: false, inputs: [{ label: 'Contact', type: 'fields' }] }),
      templateFx({ title: 'Likes', description: '', sensitive: true, inputs: [{ label: 'Likes', type: 'tags' }] }),
    ]
    const vault = vaultFx({ templates })
    const out = exportMarkdown(vault)
    const body = out.split('```json\n')[1].split('\n```')[0]
    expect(body).toBe(JSON.stringify(templates, null, 2))
    expect(body).not.toContain('$id')
  })

  it('templates render in array order (no sorting)', () => {
    const templates = [templateFx({ title: 'Zeta' }), templateFx({ title: 'Alpha' })]
    const vault = vaultFx({ templates })
    const out = exportMarkdown(vault)
    expect(out.indexOf('"Zeta"')).toBeLessThan(out.indexOf('"Alpha"'))
  })

  it('the templates block is the last block, and the whole export ends with one trailing newline', () => {
    const vault = vaultFx({ templates: [templateFx({ title: 'Only' })] })
    const out = exportMarkdown(vault)
    expect(out.endsWith('\n```\n')).toBe(true)
    expect(out.endsWith('\n```\n\n')).toBe(false)
  })

  it('an empty templates array still renders the heading and an empty JSON array fence', () => {
    const vault = vaultFx({ templates: [] })
    expect(exportMarkdown(vault)).toContain('## Section templates\n```json\n[]\n```\n')
  })
})

describe('exportMarkdown — SectionInput exhaustiveness guard (D-M14-26, T2 re-review: lossless, not a throw)', () => {
  it(
    'renders an input type outside the 11-string SectionInput vocabulary as a LOSSLESS line — '
    + 'raw type initial-capitalised, label verbatim, value JSON-rendered — rather than throwing '
    + "or emitting '[object Object]' (kills String(value) and kills a '—' lossy fallback)",
    () => {
      const bogus = { type: 'bogus', label: 'Whatever', value: { nested: 'thing', n: 3 } } as unknown as SectionInput
      expect(inputLine(bogus)).toBe('_Bogus_ **Whatever**: {"value":{"nested":"thing","n":3}}')
    },
  )

  it(
    'an input reaching this arm with NO `value` key at all renders "{}", never the literal token '
    + "'undefined' (A6, T2 third review): `JSON.stringify(unknown.value)` on a missing key returns "
    + "the JS *value* `undefined`, which TypeScript's `stringify(value: any): string` signature "
    + 'hides from `tsc`, so it interpolates as the string "undefined" — the ORDINARY absent shape, '
    + 'since `JSON.stringify` omits undefined-valued properties on the way into storage (kills '
    + 'reverting to `JSON.stringify(unknown.value)`)',
    () => {
      const noValue = { type: 'weird', label: 'W' } as unknown as SectionInput
      const line = inputLine(noValue)
      expect(line).toBe('_Weird_ **W**: {}')
      expect(line).not.toContain('undefined')
    },
  )

  it(
    'an input carrying a SIBLING field beyond `value` is not dropped (C8, T2 third review) — '
    + 'FIXTURE: an rdate-shaped input with `recurring` alongside `value`, exactly the "seven of '
    + "eleven real members carry data beyond value\" shape the spec names (kills serializing "
    + '`unknown.value` alone, which would print only the date and silently lose `recurring`)',
    () => {
      const rdateLike = {
        type: 'rdate', label: 'Anniv', value: '2019-06-01', recurring: true,
      } as unknown as SectionInput
      const line = inputLine(rdateLike)
      expect(line).toBe('_Rdate_ **Anniv**: {"value":"2019-06-01","recurring":true}')
      expect(line).toContain('recurring')
    },
  )
})

describe('exportMarkdown — a rendered value never spans lines (D-M14-26, C10, T2 third review)', () => {
  it(
    'the forged-heading case: a `text` value containing embedded newlines renders as a SINGLE '
    + 'line, each CR/LF replaced by the two characters \\n — without this, '
    + '"line one\\n## Fake Person\\n- Circle: Nope" would emit a heading indistinguishable from a '
    + 'real person block in a document whose grammar IS its line prefixes (kills newline '
    + 'passthrough on the text arm)',
    () => {
      const forged = 'line one\n## Fake Person\n- Circle: Nope'
      const line = inputLine({ type: 'text', label: 'Note', value: forged })
      expect(line).toBe('_Text_ **Note**: line one\\n## Fake Person\\n- Circle: Nope')
      expect(line.split('\n')).toHaveLength(1)
    },
  )

  it(
    'a `fields` value whose `v` contains a newline is escaped too, not just the text arm — '
    + 'FIXTURE: proves the escaping is not scoped only to `text` (kills escaping applied to one '
    + 'arm and not the other free-form arm the spec names)',
    () => {
      const line = inputLine({
        type: 'fields', label: 'Bio', value: [{ k: 'Note', v: 'first\nsecond' }],
      })
      expect(line).toBe('_Fields_ **Bio**: Note=first\\nsecond')
      expect(line.split('\n')).toHaveLength(1)
    },
  )

  it('a lone CR (no paired LF) is also escaped, not just LF', () => {
    const line = inputLine({ type: 'text', label: 'Note', value: 'a\rb' })
    expect(line).toBe('_Text_ **Note**: a\\nb')
  })

  it('a CRLF pair collapses to ONE \\n escape, not two', () => {
    const line = inputLine({ type: 'text', label: 'Note', value: 'a\r\nb' })
    expect(line).toBe('_Text_ **Note**: a\\nb')
  })
})

// D-M14-26 (C11, T2 fourth review): the newline invariant widened from "the value" to EVERY
// string this document interpolates. Each slot below is its own oracle — a rule with no oracle
// is what produced three of this task's four review waves (see the T2 fourth-review finding).
describe('exportMarkdown — every interpolated string is newline-escaped, not just the value (C11)', () => {
  it(
    'section.description: the byte-identical-forgery case — a leading newline in a description '
    + 'must NOT produce a person block indistinguishable from a real one (the cheapest forgery in '
    + 'the format, since a description is emitted on its own line with NO prefix) — asserted as a '
    + 'SINGLE line (kills escaping dropped from section.description)',
    () => {
      const person = personFx({ $id: 'p1', name: 'Real Person' })
      const forged = '\n## Fake Person\n- Circle: Nope'
      const section = sectionFx({ $id: 's1', personId: 'p1', title: 'Bio', description: forged })
      const vault = vaultFx({ people: [person], sections: [section] })
      const out = exportMarkdown(vault)
      const block = out.split('### Bio\n')[1].split('\n\n')[0].replace(/\n$/, '')
      expect(block).toBe('\\n## Fake Person\\n- Circle: Nope')
      expect(block.split('\n')).toHaveLength(1)
    },
  )

  it(
    'input.label: an embedded newline cannot forge a section boundary inside the input line '
    + '(kills escaping dropped from input.label)',
    () => {
      const line = inputLine({ type: 'text', label: 'Note\n## Fake Section', value: 'ok' })
      expect(line).toBe('_Text_ **Note\\n## Fake Section**: ok')
      expect(line.split('\n')).toHaveLength(1)
    },
  )

  it(
    'section.title: an embedded newline is escaped, not left to break the "### {title}" line '
    + '(kills escaping dropped from section.title)',
    () => {
      const person = personFx({ $id: 'p1', name: 'Mira' })
      const section = sectionFx({ $id: 's1', personId: 'p1', title: 'Bio\n## Fake Person', inputs: [] })
      const vault = vaultFx({ people: [person], sections: [section] })
      const out = exportMarkdown(vault)
      const idx = out.indexOf('### Bio')
      const end = out.indexOf('\n\n', idx)
      const block = out.slice(idx, end === -1 ? out.length : end)
      expect(block).toBe('### Bio\\n## Fake Person')
      expect(block.split('\n')).toHaveLength(1)
    },
  )

  it(
    'person.name: an embedded newline cannot forge a second "## {name}" heading (kills escaping '
    + 'dropped from person.name)',
    () => {
      const person = personFx({ $id: 'p1', name: 'Real\n## Fake Person' })
      const vault = vaultFx({ people: [person], circles: [] })
      const out = exportMarkdown(vault)
      const idx = out.indexOf('## Real')
      const end = out.indexOf('\n\n', idx)
      const block = out.slice(idx, end === -1 ? out.length : end)
      const lines = block.split('\n')
      expect(lines[0]).toBe('## Real\\n## Fake Person')
      // Circle + Cadence + Last contact are the only field lines with these fixture defaults —
      // real structural newlines between THOSE lines are expected and correct.
      expect(lines).toHaveLength(4)
    },
  )

  it(
    "person.met: an embedded newline inside the '(met)' suffix is escaped (kills escaping "
    + 'dropped from person.met)',
    () => {
      const other = personFx({ $id: 'p-other', name: 'Someone Else' })
      const via = personFx({ $id: 'p-via', name: 'Via Person' })
      const person = personFx({ $id: 'p1', name: 'Mira', viaId: 'p-via', met: 'line one\n## Fake Person' })
      const vault = vaultFx({ people: [person, other, via], circles: [] })
      const out = exportMarkdown(vault)
      expect(out).toContain('- Introduced by: Via Person (line one\\n## Fake Person)\n')
    },
  )

  it(
    "the resolved introducer's name: an embedded newline is escaped (kills escaping dropped from "
    + 'the resolved via.name)',
    () => {
      const other = personFx({ $id: 'p-other', name: 'Someone Else' })
      const via = personFx({ $id: 'p-via', name: 'Real\n## Fake Person' })
      const person = personFx({ $id: 'p1', name: 'Mira', viaId: 'p-via' })
      const vault = vaultFx({ people: [person, other, via], circles: [] })
      const out = exportMarkdown(vault)
      expect(out).toContain('- Introduced by: Real\\n## Fake Person\n')
    },
  )

  it(
    'the resolved circle name: an embedded newline cannot forge a fake field line under "Circle:" '
    + '(kills escaping dropped from the resolved circle name)',
    () => {
      const circles = [circleFx({ $id: 'c1', name: 'Friends\n- City: Nope' })]
      const person = personFx({ $id: 'p1', name: 'Mira', circleId: 'c1' })
      const vault = vaultFx({ people: [person], circles })
      const out = exportMarkdown(vault)
      expect(out).toContain('- Circle: Friends\\n- City: Nope\n')
      expect(out).not.toContain('- Circle: Friends\n- City: Nope\n')
    },
  )

  it('the city/country pair: an embedded newline in either component is escaped', () => {
    const person = personFx({ $id: 'p1', name: 'Mira', city: 'Graz\n## Fake', country: 'Austria' })
    const vault = vaultFx({ people: [person], circles: [] })
    const out = exportMarkdown(vault)
    expect(out).toContain('- City: Graz\\n## Fake, Austria\n')
  })

  it('person.bday: an embedded newline is escaped', () => {
    const person = personFx({ $id: 'p1', name: 'Mira', bday: '1990-01-01\n## Fake' })
    const vault = vaultFx({ people: [person], circles: [] })
    const out = exportMarkdown(vault)
    expect(out).toContain('- Birthday: 1990-01-01\\n## Fake\n')
  })

  it('person.lastContactAt: an embedded newline is escaped', () => {
    const person = personFx({
      $id: 'p1', name: 'Mira', lastContactAt: '2026-01-01T12:00:00.000Z\n## Fake',
    })
    const vault = vaultFx({ people: [person], circles: [] })
    const out = exportMarkdown(vault)
    expect(out).toContain('- Last contact: 2026-01-01T12:00:00.000Z\\n## Fake\n')
  })

  it(
    'input.type (A8, T2 fifth review): an UNKNOWN-typed input\'s `type` is arbitrary stored data '
    + '(`sectionsRepo.ts:35` parses `inputs` out of a JSON string with an unchecked '
    + '`as SectionInput[]`), escaped before the `capitalize`d `_{Type}_` prefix — the eleven real '
    + 'arms are safe only because their `type` values are compile-time literals, which is exactly '
    + 'what let this slot sit unescaped between two slots (label, value) that were (kills escaping '
    + 'dropped from input.type)',
    () => {
      const bogus = {
        type: 'weird\n## Fake Person\n- Circle: Nope', label: 'L', value: 1,
      } as unknown as SectionInput
      const line = inputLine(bogus)
      expect(line).toBe('_Weird\\n## Fake Person\\n- Circle: Nope_ **L**: {"value":1}')
      expect(line.split('\n')).toHaveLength(1)
    },
  )

  it(
    'vault.exportedAt (A9, T2 fifth review): a caller-injected ISO string is escaped in the header '
    + "line — D-M14-26 deliberately makes it a caller PARAMETER (T5's exportVaultAction stamps it, "
    + "not this module's clock), so the module cannot assume its shape any more than it can for "
    + 'stored data (kills escaping dropped from vault.exportedAt)',
    () => {
      const vault = vaultFx({ exportedAt: '2027-01-01\n## Fake Person\n- Circle: Nope' })
      const out = exportMarkdown(vault)
      expect(out.split('\n')[1]).toBe(
        '_Exported 2027-01-01\\n## Fake Person\\n- Circle: Nope · 0 people · 0 sections · 0 templates_',
      )
      expect(out.split('\n')).not.toContain('## Fake Person')
      expect(out.split('\n')).not.toContain('- Circle: Nope')
    },
  )
})

// B14 (T2 sixth review): a LINE-based assertion over a HAND-LISTED fixture is still an
// enumeration. The T2 fifth review's fixture (the block this replaces) named fourteen fields and
// left the REST of `PersonDoc` at its untouched fixture default — `person.addr` among them — so
// the reviewer's own experiment (adding a raw `- Address: ${person.addr}` interpolation to the
// implementation) left the whole 88-test suite green, UNEDITED. The assertion was already
// right — line-based, no expected string — it is the FIXTURE that decides coverage. The fix below
// forges every string-valued field of the standard fixture objects PROGRAMMATICALLY, recursing
// into nested containers (`cadence`, a `location` value, a `fields` pair, a `link`'s `text`) so a
// field added to `PersonDoc`/`SectionDoc`/`SectionInput` tomorrow is forged the day it exists,
// never by someone remembering to name it here.
function forgeStrings<T>(value: T, payload: string): T {
  if (typeof value === 'string') return payload as unknown as T
  if (Array.isArray(value)) return value.map((v) => forgeStrings(v, payload)) as unknown as T
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = forgeStrings(v, payload)
    return out as T
  }
  return value
}

// B16 (T2 seventh review): the mirror of `forgeStrings` — walks a value recursively and COLLECTS
// every string leaf instead of overwriting it, so the self-proof test can assert ALL of them
// equal the payload rather than naming a fixed few (which is exactly the shape C15 found the
// restore list had fallen into, one level up).
function collectStringLeaves(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (Array.isArray(value)) return value.flatMap((v) => collectStringLeaves(v))
  if (value !== null && typeof value === 'object') {
    return Object.values(value as Record<string, unknown>).flatMap((v) => collectStringLeaves(v))
  }
  return []
}

describe('exportMarkdown — invariant: no interpolated string can forge a rendered line (B13/B14, D-M14-26 THE INVARIANT)', () => {
  it(
    'the DERIVED fixture: `forgeStrings` walks the standard fixture objects (`personFx`, '
    + '`circleFx`, `sectionFx`, and one literal per SectionInput type used below) and overwrites '
    + 'EVERY string-valued field — named or not — with the forgery payload, then asserts over the '
    + "output's LINES (not one expected string) that no forged line survives. Only the graph's own "
    + 'identity keys (`$id`/`circleId`/`viaId`/`personId`, and the `type` discriminant for the '
    + 'KNOWN-type inputs, so each renders through its real `formatInputValue` arm rather than the '
    + 'unknown-type fallback) are restored after forging — a structural necessity so the object '
    + 'graph this test resolves through (circle lookup, via lookup, section ownership) still '
    + 'works, NOT a hand-picked list of which content to test. Every content field is forged by '
    + 'construction, including ones nothing else in this file names — `addr`, `tz`, '
    + '`snoozedUntil`, and the nested `cadence.unit` (kills the exact '
    + '`- Address: ${person.addr}` mutant the T2 sixth review used to prove the old, enumerated '
    + 'fixture blind, and independently kills the unescaped '
    + '`formatCadenceInterval(person.cadence)` interpolation, A10)',
    () => {
      const FORGERY = '\n## Fake Person\n- Circle: Nope'

      const circle = { ...forgeStrings(circleFx(), FORGERY), $id: 'c1' }
      const via = { ...forgeStrings(personFx(), FORGERY), $id: 'p-via', circleId: 'c1' }
      const person = {
        ...forgeStrings(personFx({ met: 'has-a-met-string', tz: 'has-a-tz-string' }), FORGERY),
        $id: 'p1', circleId: 'c1', viaId: 'p-via',
      }

      // Known-type inputs: forge every field (label, value, AND each type's own extra fields —
      // `fields`' k/v, `link`'s text, `choice`'s options, `location`'s place), then restore only
      // `type` so each still renders through its real arm.
      const textInput = { ...forgeStrings({ type: 'text', label: 'l', value: 'v' }, FORGERY), type: 'text' as const }
      const fieldsInput = {
        ...forgeStrings({ type: 'fields', label: 'l', value: [{ k: 'k', v: 'v' }] }, FORGERY),
        type: 'fields' as const,
      }
      const linkInput = {
        ...forgeStrings({ type: 'link', label: 'l', value: 'v', text: 't' }, FORGERY),
        type: 'link' as const,
      }
      const choiceInput = {
        ...forgeStrings({ type: 'choice', label: 'l', value: 'v', options: ['o1', 'o2'] }, FORGERY),
        type: 'choice' as const,
      }
      const locationInput = {
        ...forgeStrings({ type: 'location', label: 'l', value: { place: 'p', lat: 1, lng: 2 } }, FORGERY),
        type: 'location' as const,
      }
      // Genuinely unknown type: `type` itself is arbitrary stored data on THIS path (A8), so it
      // is left forged rather than restored.
      const unknownInput = { type: FORGERY, label: FORGERY, value: FORGERY } as unknown as SectionInput

      // D-M14-26 "Where the boundary sits" (T2 eighth review): malformed ELEMENTS folded into the
      // SAME array, proving they coexist with the forged real inputs without weakening this
      // fixture's derivation — none of these replace a forged string field, they are purely
      // additive, interspersed between the known-type inputs exactly as the standalone "between
      // two valid inputs" test does. `null`/`undefined`/a number are caught by `inputLine`'s own
      // top-of-function guard; `malformedString` IS the forgery payload itself, carried as a bare
      // malformed ELEMENT (not a `text` input's `value`) to prove the guard's own placeholder
      // escapes it too.
      const malformedNull = null as unknown as SectionInput
      const malformedUndefined = undefined as unknown as SectionInput
      const malformedNumber = 42 as unknown as SectionInput
      const malformedString = FORGERY as unknown as SectionInput

      const section = {
        ...forgeStrings(sectionFx(), FORGERY),
        $id: 's1',
        personId: 'p1',
        inputs: [
          textInput, malformedNull, fieldsInput, malformedUndefined, linkInput, malformedNumber,
          choiceInput, locationInput, malformedString, unknownInput,
        ] as unknown as SectionInput[],
      } as SectionDoc

      const vault: VaultSnapshot = {
        people: [person as PersonDoc, via as PersonDoc],
        circles: [circle as CircleDoc],
        sections: [section],
        templates: [],
        exportedAt: FORGERY,
      }

      const lines = exportMarkdown(vault).split('\n')
      expect(lines).not.toContain('## Fake Person')
      expect(lines).not.toContain('- Circle: Nope')

      // B15 (C15, T2 seventh review): absence alone is satisfied by a document that rendered
      // NOTHING. The reviewer proved the hole in two steps: remove the `via.name` escape AND the
      // `viaId` restore together, and the via lookup stops resolving — the "Introduced by" slot
      // never renders, so "no forged line appears" stays trivially true of an export that never
      // exercised it, and this test still passed. So presence is asserted too, at least once per
      // STRUCTURAL line type, so a restore-list omission (or an escape removed alongside the one
      // slot that would have caught it) fails LOUDLY — a missing line — instead of quietly
      // reducing coverage while every assertion above keeps passing.
      const escaped = FORGERY.replace(/\r\n|\r|\n/g, '\\n')
      expect(lines.some((l) => l.startsWith('## ') && l.includes(escaped))).toBe(true) // person line
      expect(lines.some((l) => l.startsWith('### ') && l.includes(escaped))).toBe(true) // section line
      expect(lines.some((l) => l.startsWith('_') && l.includes(escaped))).toBe(true) // an input line
      expect(lines.some((l) => l.startsWith('- Introduced by:') && l.includes(escaped))).toBe(true) // via slot
      // The malformed-element placeholder slot (D-M14-26 "Where the boundary sits", T2 eighth
      // review): `malformedString` renders `_Malformed_ **input**: "<escaped>"`, so it too must
      // carry the payload rather than silently dropping it or rendering it raw.
      expect(lines.some((l) => l.startsWith('_Malformed_') && l.includes(escaped))).toBe(true) // malformed-element slot
    },
  )

  it(
    'PROOF the fixture is derived, not enumerated (B16, T2 seventh review): the self-proof walks '
    + 'EVERY string leaf of the forged object recursively — not three named ones (`addr`, '
    + '`snoozedUntil`, `cadence.unit`), which is an enumeration one level down, exactly the shape '
    + 'the restore list itself fell into (C15) — and asserts they ALL equal the payload, so a '
    + 'fourth or fifth field added to `PersonDoc` tomorrow is checked the day it exists',
    () => {
      const FORGERY = '\n## Fake Person\n- Circle: Nope'
      const forged = forgeStrings(personFx(), FORGERY)
      const leaves = collectStringLeaves(forged)
      // FIXTURE guard (shape 3): a walker whose recursion base case silently returned zero leaves
      // (e.g. a typo'd `typeof` check) would pass the `.every` below vacuously — the standard
      // person fixture has eleven string-valued fields (including the nested `cadence.unit`), so
      // the count is asserted too, not just the emptiness-tolerant loop.
      expect(leaves.length).toBeGreaterThanOrEqual(10)
      for (const leaf of leaves) expect(leaf).toBe(FORGERY)
    },
  )
})

// A11 (T2 seventh review): `escapeNewlines` widened from `(s: string)` to `(s: unknown)` because
// ten call sites feed it unvalidated stored data — `toPersonDoc` copies raw network attributes
// through a generic type assertion, and standing warning 2 records that attributes are genuinely
// absent on un-migrated instances, reading back `null`/`undefined`. Before this fix a single
// `null` attribute threw and killed the WHOLE export (fail-closed, exactly what C6 ruled against);
// these tests probe `null`/`undefined` through every one of the ten call sites and assert the
// export still renders — no expected-string assertions where a `toContain('null')` would do, so
// the NULL-RENDERING CHOICE (literal 'null'/'undefined' text, per the comment on `escapeNewlines`)
// is pinned once, not per slot.
//
// RENAMED (T2b review, A2): this block used to be named "the escape helper is TOTAL, never
// throws" — the ninth instance of this milestone's signature defect, an enumeration (of exactly
// two values, null/undefined) wearing an invariant's name. Totality against ANY value is now the
// DERIVED sweep two blocks below ("TOTAL against ANY value, not just null/undefined"); THIS block
// proves something that sweep does not — the actual RENDERED OUTPUT (the NULL-RENDERING CHOICE)
// for the two most common malformed-network-data shapes, not merely that nothing throws. Kept for
// that reason, renamed so its own name stops claiming totality.
describe('exportMarkdown — the null/undefined NULL-RENDERING CHOICE (rendered as the literal text, not merely non-throwing — see the DERIVED sweep below for TOTAL) (A11, T2 seventh review, renamed A2/T2b)', () => {
  it('person.name: null does not throw, renders the literal "null"', () => {
    const person = personFx({ $id: 'p1', name: null as unknown as string })
    const vault = vaultFx({ people: [person], circles: [] })
    expect(() => exportMarkdown(vault)).not.toThrow()
    expect(exportMarkdown(vault)).toContain('## null\n')
  })

  it('person.bday: null does not throw', () => {
    // bday's guard is `!== ''`, so a `null` bday (not '') still reaches escapeNewlines.
    const person = personFx({ $id: 'p1', bday: null as unknown as string })
    const vault = vaultFx({ people: [person], circles: [] })
    expect(() => exportMarkdown(vault)).not.toThrow()
    expect(exportMarkdown(vault)).toContain('- Birthday: null\n')
  })

  it('person.city / person.country: null does not throw', () => {
    const person = personFx({ $id: 'p1', city: null as unknown as string, country: null as unknown as string })
    const vault = vaultFx({ people: [person], circles: [] })
    expect(() => exportMarkdown(vault)).not.toThrow()
    expect(exportMarkdown(vault)).toContain('- City: null, null\n')
  })

  it('person.lastContactAt: null does not throw (the line is unconditional, always printed)', () => {
    const person = personFx({ $id: 'p1', lastContactAt: null as unknown as string })
    const vault = vaultFx({ people: [person], circles: [] })
    expect(() => exportMarkdown(vault)).not.toThrow()
    expect(exportMarkdown(vault)).toContain('- Last contact: null\n')
  })

  it('person.met: null does not throw (the guard checks !== undefined and !== \'\', both true for null)', () => {
    const other = personFx({ $id: 'p-other', name: 'Someone Else' })
    const via = personFx({ $id: 'p-via', name: 'Via Person' })
    const person = personFx({ $id: 'p1', viaId: 'p-via', met: null as unknown as string })
    const vault = vaultFx({ people: [person, other, via], circles: [] })
    expect(() => exportMarkdown(vault)).not.toThrow()
    expect(exportMarkdown(vault)).toContain('- Introduced by: Via Person (null)\n')
  })

  it('the resolved via.name: null does not throw', () => {
    const other = personFx({ $id: 'p-other', name: 'Someone Else' })
    const via = personFx({ $id: 'p-via', name: null as unknown as string })
    const person = personFx({ $id: 'p1', viaId: 'p-via' })
    const vault = vaultFx({ people: [person, other, via], circles: [] })
    expect(() => exportMarkdown(vault)).not.toThrow()
    expect(exportMarkdown(vault)).toContain('- Introduced by: null\n')
  })

  it('the resolved circle name: null does not throw (?? only catches undefined lookups, not a real null .name)', () => {
    const circles = [circleFx({ $id: 'c1', name: null as unknown as string })]
    const person = personFx({ $id: 'p1', circleId: 'c1' })
    const vault = vaultFx({ people: [person], circles })
    expect(() => exportMarkdown(vault)).not.toThrow()
    // `?? '—'` treats a real `null` name as absent, same as an unresolved circleId — both are
    // "no usable circle name", so both fall back to the dash rather than printing 'null'.
    expect(exportMarkdown(vault)).toContain('- Circle: —\n')
  })

  it('section.title / section.description: null does not throw', () => {
    const person = personFx({ $id: 'p1' })
    const section = sectionFx({
      $id: 's1', personId: 'p1', title: null as unknown as string, description: null as unknown as string,
    })
    const vault = vaultFx({ people: [person], sections: [section] })
    expect(() => exportMarkdown(vault)).not.toThrow()
    const out = exportMarkdown(vault)
    expect(out).toContain('### null\nnull')
  })

  it('input.label: null does not throw', () => {
    expect(() => inputLine({ type: 'text', label: null as unknown as string, value: 'ok' })).not.toThrow()
    expect(inputLine({ type: 'text', label: null as unknown as string, value: 'ok' })).toBe('_Text_ **null**: ok')
  })

  it('input.type: null does not throw (the unknown-type arm — arbitrary stored data)', () => {
    const bogus = { type: null, label: 'L', value: 1 } as unknown as SectionInput
    expect(() => inputLine(bogus)).not.toThrow()
    expect(inputLine(bogus)).toBe('_Null_ **L**: {"value":1}')
  })

  it('vault.exportedAt: null does not throw', () => {
    const vault = vaultFx({ exportedAt: null as unknown as string })
    expect(() => exportMarkdown(vault)).not.toThrow()
    expect(exportMarkdown(vault).split('\n')[1]).toContain('_Exported null ·')
  })

  it('undefined runs the same total path as null for every slot above, in one composite person', () => {
    const person = personFx({
      $id: 'p1', name: undefined as unknown as string, bday: undefined as unknown as string,
      city: undefined as unknown as string, country: undefined as unknown as string,
      lastContactAt: undefined as unknown as string,
    })
    const vault = vaultFx({ people: [person], circles: [] })
    expect(() => exportMarkdown(vault)).not.toThrow()
    const out = exportMarkdown(vault)
    expect(out).toContain('## undefined\n')
    expect(out).toContain('- City: undefined, undefined\n')
    expect(out).toContain('- Birthday: undefined\n')
    expect(out).toContain('- Last contact: undefined\n')
  })
})

// T2b (D-M14-26 corrected — "'Total' means against ANY value", A6, T3 final review): the describe
// block above is named for an invariant ("the escape helper is TOTAL, never throws") but only ever
// enumerated `null`/`undefined` — the ninth instance of this milestone's signature defect, and the
// most pointed one, because the enumeration was wearing the invariant's own name. `String(s)` is
// NOT the total coercion that block's tests could prove: `String({toString: 1})` throws
// (`ToPrimitive` finds neither `toString` nor `valueOf` callable), and `JSON.parse` hands back
// exactly such objects from ordinary text — reachable through `sectionsRepo.ts:35`'s unchecked
// `JSON.parse(raw.payload) as SectionInput[]` the same way the unknown-`type` arm already is.
//
// This block is the DERIVED replacement the spec asks for. It does not enumerate hostile values at
// named slots — it enumerates hostile VALUES once, then walks the fixture object graph (the same
// discipline `forgeStrings`/`collectStringLeaves`, B14/B16 above, already use for the newline
// invariant) to find every SLOT, so a field added to `PersonDoc`/`SectionDoc`/`SectionInput`
// tomorrow is covered the day it exists, not the day someone remembers to name it here.
//
// Two sweeps, not one, because this file has two genuinely different coercion classes:
//   1. Every `person`/`circle`/`section`/`vault.exportedAt` STRING field feeds `escapeNewlines`
//      (directly, or via `formatInputValue`'s `text`/`choice`/`location` arms, which hand their
//      value to `escapeNewlines` UNCONVERTED — see the comment on the `location` arm). Walking
//      STRING leaves only mirrors exactly what reaches that one now-total helper.
//   2. Every NUMBER leaf across the WHOLE vault graph — `section.inputs[i].value`/`.max` for the
//      NUMBER-shaped arms (`number`, `rating`, via `safeString` inside `formatInputValue`), AND
//      `person.hue`, `circle.order`/`section.order` (via `safeNumber` inside `sectionsFor`'s
//      comparator), AND `cadence.every` (via `safeString` inside `cadenceInterval`'s catch).
//
// WIDENED (T2b review, B7 — the eleventh instance of this milestone's signature defect, and the
// second time the DERIVATION AXIS rather than the fixture was the thing scoped to cases): this
// used to walk NUMBER leaves only inside `sections[0].inputs`, arguing `order`/`hue`/`sensitive`
// are real DB-typed Appwrite attributes (not JSON-parsed like `inputs` is), so a hostile OBJECT
// could never land there in production. That argument is refuted by this same file's own `$id`
// fix: `sectionsRepo.ts:27-38` reads `$id` and `order` off the SAME `raw` object through the SAME
// unchecked generic assertion, in the same expression — there is no reachability story that
// admits one and excludes the other. It was also empirically unnecessary: widening the walk to
// the whole graph produces zero false failures anywhere (`person.hue`, `circle.order`,
// `person.lat`/`lng` included — the latter two are `null` in the fixture, so they are not NUMBER
// leaves at all) and surfaces two real bugs the scoped walk could not see — `sectionsFor`'s
// `order - order` comparator (A1, now fixed, `safeNumber`) and `cadenceInterval`'s catch-block
// `cadence.every` (B1, already `safeString`-wrapped at HEAD — only the SWEEP had a gap here, not
// the implementation).
function leafPaths(value: unknown, isLeaf: (v: unknown) => boolean, prefix: (string | number)[] = []): (string | number)[][] {
  if (Array.isArray(value)) return value.flatMap((el, i) => leafPaths(el, isLeaf, [...prefix, i]))
  if (value !== null && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>).flatMap(([k, v]) => leafPaths(v, isLeaf, [...prefix, k]))
  }
  return isLeaf(value) ? [prefix] : []
}

function withAt<T>(value: T, path: (string | number)[], replacement: unknown): T {
  if (path.length === 0) return replacement as T
  const [head, ...rest] = path
  if (Array.isArray(value)) {
    const copy = value.slice()
    copy[head as number] = withAt(copy[head as number], rest, replacement)
    return copy as unknown as T
  }
  const copy = { ...(value as Record<string, unknown>) }
  copy[head as string] = withAt(copy[head as string], rest, replacement)
  return copy as T
}

function labelPath(path: (string | number)[]): string {
  return path.map((p) => (typeof p === 'number' ? `[${p}]` : `.${p}`)).join('').replace(/^\./, '')
}

// The hostile-value set (minimum required by D-M14-26): `null`/`undefined` (already covered by
// the enumerated block above, kept here too so this sweep is self-sufficient), `{toString: 1}`
// (an own `toString` that is not callable — `ToPrimitive` finds nothing usable), a null-prototype
// object (no INHERITED `toString`/`valueOf` either), a `Symbol` (deliberately DIFFERENT from the
// other four: `String(sym)` is spec-cased to SUCCEED — it is `+`/a template literal/
// `Array.prototype.join` that throw on a Symbol, not the `String()` function call. A slot that
// merely wraps its coercion in try/catch without ever routing through `safeString`/`String()`
// would still throw on a Symbol, so this value distinguishes "uses safeString" from "merely
// swallows exceptions somewhere upstream"), and an object whose `toString` getter itself throws
// (accessing the property, not just calling it, fails — still caught by `safeString`'s `try`,
// since the property read happens inside `String(x)`'s own `ToPrimitive` call).
function hostileValues(): { label: string; value: unknown }[] {
  return [
    { label: 'null', value: null },
    { label: 'undefined', value: undefined },
    { label: 'a hostile toString ({toString: 1})', value: { toString: 1 } },
    { label: 'a null-prototype object (Object.create(null))', value: Object.create(null) },
    { label: 'a Symbol', value: Symbol('hostile') },
    { label: 'an object with a getter that throws', value: { get toString() { throw new Error('hostile getter') } } },
  ]
}

describe('exportMarkdown — TOTAL against ANY value, not just null/undefined (D-M14-26 corrected, A6, T2b — DERIVED sweep)', () => {
  // B2 (T2b review) plus the general rule the reviewer extracted from it: ONE INPUT PER TYPE PER
  // SHORT-CIRCUIT BRANCH, not one input per type. A leaf-walk sweep only ever mutates a leaf that
  // exists somewhere in the BASE fixture — if every arm's short-circuit only ever has one branch
  // represented as a baseline, the sweep can never reach the other branch's own coercion calls (or
  // lack of them), no matter how many hostile values it tries. Swept for short-circuits across all
  // eleven `formatInputValue` arms (T2b fix wave):
  //   - `text`/`choice`/`toggle`/`location` have no coercion gated by a branch at all (their value
  //     reaches `escapeNewlines`, if at all, unconditionally downstream in `inputLine` — no fixture
  //     change needed).
  //   - `tags`/`bullets`/`fields` call `safeString` unconditionally on every array element (no
  //     branch skips the call) — already fully exercised by the existing single input each.
  //   - `rating` calls `safeString` on BOTH `value` and `max` unconditionally, no branch — already
  //     fully exercised.
  //   - `number` (`input.value === null ? '—' : safeString(input.value)`) and `date`
  //     (`input.value === '' ? '—' : safeString(input.value) + ...`) each have ONE branch that
  //     calls `safeString` (already exercised by the original entries below) and one that does
  //     NOT (never represented as a baseline until now) — added below for symmetry, even though
  //     neither addition currently changes the acceptance table: the branch that skips `safeString`
  //     has no coercion to kill a mutant on.
  //   - `link` (`value === '' ? '—' : (text === '' ? safeString(value) : ${safeString(text)}
  //     (${safeString(value)}))`) is the one with a REAL gap: its middle branch (non-empty value,
  //     empty text) calls `safeString(value)` ALONE, a genuinely different call than the
  //     two-`safeString` branch the original single `link` input exercised — and `ALL_INPUTS`
  //     carried exactly one `link` input, so that middle branch was never a baseline the sweep
  //     could mutate. Fixed below. (Its first branch, `value === ''`, calls no `safeString` at
  //     all — like `number`/`date`'s dash branch — so it is not added; nothing there for a hostile
  //     value to reach.)
  //
  // RULING on the two dead entries below, `'No pets'` and `'No date'` (T2b re-review, §e — the
  // re-reviewer upheld the fixer's own dissent and found it UNDERSTATED): `{ type: 'number',
  // value: null }` is not even a LEAF under this sweep's `string ∪ number` predicate, so it cannot
  // exercise the `input.value === null` branch it was added for even in principle; `{ type: 'date',
  // value: '', recurring: false }` IS a string leaf, but the moment the sweep mutates it, `input.
  // value === ''` goes false and execution lands in the SAME `safeString(input.value)` branch
  // `Anniversary` already covers — six duplicate cases on an already-covered branch. Both are
  // silent to delete (confirmed) and neither is required by the eleven-type-coverage assertion
  // below (`number`/`date` already have a real-value representative each). KEPT rather than
  // deleted — the option the re-review rules equally acceptable — because they still document the
  // `number`/`date` arms' own dash branch (the branch WITH no coercion behind it, unlike `link`'s),
  // and the derived assertions below now make that documentation honest instead of merely
  // commented: nothing here claims these two entries carry an acceptance site.
  const ALL_INPUTS: SectionInput[] = [
    { type: 'text', label: 'Bio', value: 'hello' },
    { type: 'tags', label: 'Likes', value: ['jazz', 'coffee'] },
    { type: 'bullets', label: 'Habits', value: ['reads', 'runs'] },
    { type: 'fields', label: 'Contact', value: [{ k: 'Email', v: 'a@x.com' }] },
    { type: 'number', label: 'Pets', value: 2 },
    { type: 'number', label: 'No pets', value: null },
    { type: 'date', label: 'Anniversary', value: '2020-01-01', recurring: true },
    { type: 'date', label: 'No date', value: '', recurring: false },
    { type: 'choice', label: 'Diet', value: 'Vegan', options: ['Vegan', 'Omnivore'] },
    { type: 'toggle', label: 'Married', value: true },
    { type: 'rating', label: 'Mood', value: 4, max: 5 },
    { type: 'link', label: 'Website', value: 'https://x.example', text: 'My site' },
    { type: 'link', label: 'No text', value: 'https://y.example', text: '' },
    { type: 'location', label: 'Home', value: { place: 'Berlin', lat: 1, lng: 2 } },
  ]

  function baseVault(): VaultSnapshot {
    const via = personFx({ $id: 'p-via', name: 'Via Person' })
    const person = personFx({ $id: 'p1', name: 'Real Person', viaId: 'p-via', met: 'a story' })
    const circle = circleFx({ $id: 'c0', name: 'Circle' })
    const section = sectionFx({
      $id: 's1', personId: 'p1', title: 'Details', description: 'desc', inputs: ALL_INPUTS,
    })
    // A SECOND section, ORDER-TIED with the first (both `order: 0`) — so `sectionsFor`'s
    // `$id` tiebreak comparator is actually INVOKED by the sort (a one-element array never calls
    // its comparator at all). Its own `$id` ('s2') is then a walkable leaf too, exercising A12's
    // `safeString(a.$id).localeCompare(safeString(b.$id))` fix the same way every other slot here
    // is exercised — a hostile `$id` on either section lands in the comparator's receiver or
    // argument position depending on which way the engine walks the two-element array.
    const section2 = sectionFx({ $id: 's2', personId: 'p1', title: 'More', order: 0 })
    return {
      people: [person, via], circles: [circle], sections: [section, section2], templates: [],
      exportedAt: '2027-01-01T00:00:00.000Z',
    }
  }

  const base = baseVault()

  // Sweep 1: every STRING leaf across the whole vault graph (people, circles, sections, the
  // section's inputs, exportedAt) — reaches `escapeNewlines` directly or via `formatInputValue`.
  const stringCases = leafPaths(base, (v) => typeof v === 'string').flatMap((path) =>
    hostileValues().map((h) => ({ label: `${labelPath(path)} = ${h.label}`, path, value: h.value })))

  // Sweep 2 (WIDENED, B7 — see the describe-level comment above): every NUMBER leaf across the
  // WHOLE vault graph, not only inside `sections[0].inputs`.
  const numberCases = leafPaths(base, (v) => typeof v === 'number').flatMap((path) =>
    hostileValues().map((h) => ({ label: `${labelPath(path)} = ${h.label}`, path, value: h.value })))

  const allCases = [...stringCases, ...numberCases]

  // Mechanical acceptance criterion (D-M14-26): reverting any single total coercion on
  // `exportMarkdown`'s rendering path back to its raw form must fail THIS sweep alone when run
  // with `-t`. See the T2b fix-wave report for the full 16-site table.
  //
  // PRESENCE, not only absence (B3, T2b review): a sweep that asserts only "this did not throw"
  // is satisfied by a path-application helper that silently returns the fixture UNMUTATED —
  // neutering `withAt` (`if (path.length === 0) return value`, dropping the `replacement`) left
  // all 468 cases green while nothing was actually being tested. Every case here also asserts the
  // mutation was REAL: a correctly-implemented `withAt` never round-trips a hostile replacement
  // back to `toEqual` the untouched base (the base's own leaves are always real strings/numbers,
  // never `null`/`undefined`/an object/a Symbol), so this assertion is free on a working `withAt`
  // and fails immediately on a neutered one.
  it.each(allCases.map((c) => [c.label, c.path, c.value] as const))(
    'exportMarkdown does not throw when %s, and the mutation is real (B3)',
    (_label, path, value) => {
      const mutated = withAt(base, path, value)
      expect(mutated).not.toEqual(base)
      expect(() => exportMarkdown(mutated)).not.toThrow()
    },
  )

  // FIXTURE-SANITY, per area — not an aggregate count (B6, T2b review). The prior version of this
  // test was NAMED for a per-area property ("at least one leaf per structural area") but ASSERTED
  // two aggregate counts (`stringCases.length > 300`, `numberCases.length >= 18`) — the milestone's
  // signature defect occurring inside the very test written to prevent it. Under the aggregate
  // form, THREE fixture deletions were silent: `circles: [circle] -> circles: []`,
  // `people: [person, via] -> people: [person]`, and `sections: [section, section2] ->
  // [section]` — the last one sharp, because the fixture's own comment above says `section2`
  // exists SOLELY so `sectionsFor`'s `$id`-tiebreak comparator is invoked at all (a one-element
  // array never calls its comparator). The reviewer verified the compound: remove `section2` AND
  // revert `safeString(a.$id)`, and the file stays fully green — the acceptance criterion silently
  // stops holding. Fixed two ways below: per-AREA presence (derived from the leaf paths, so an
  // emptied area is directly visible, not merely outnumbered) plus explicit fixture-SHAPE
  // assertions for the two facts no leaf-presence check can express (see comments inline).
  it('the sweep\'s own fixture cannot silently shrink — FIXTURE-SANITY: per-area leaf presence, not an aggregate count (B6)', () => {
    // AREA LIST DERIVED from `Object.keys(base)`, not hand-enumerated (N4, T2b re-review). The
    // prior version wrote out `['people', 'circles', 'sections', 'exportedAt']` by hand, so a
    // sixth `VaultSnapshot` key would be covered "the day someone remembers to name it here" —
    // the exact property this very sweep's presence check exists to eliminate. `templates` is
    // EXCLUDED here EXPLICITLY, in code, not by omission from a hand-written list: `templatesBlock`
    // renders `vault.templates` via `JSON.stringify(templates, null, 2)` inside a fenced block,
    // which is total for every hostile shape in the set and has no coercion site for this sweep to
    // bite on — and `base.templates` is `[]`, so it contributes zero leaves of either kind, which
    // is why a presence assertion for it (string or number) would fail even against a correct
    // sweep. A future `VaultSnapshot` key is covered automatically the day it is added to `base`
    // and walked by `leafPaths` — no list to remember to extend.
    for (const area of Object.keys(base).filter((k) => k !== 'templates')) {
      expect(stringCases.some((c) => c.path[0] === area)).toBe(true)
    }
    expect(stringCases.some((c) => c.path.includes('inputs'))).toBe(true)
    // `exportedAt` is additionally excluded from the NUMBER area list — it is a string (an ISO
    // datetime), never a NUMBER leaf, so a correct sweep produces zero number-cases under it too.
    for (const area of Object.keys(base).filter((k) => k !== 'templates' && k !== 'exportedAt')) {
      expect(numberCases.some((c) => c.path[0] === area)).toBe(true)
    }
    expect(numberCases.some((c) => c.path.includes('inputs'))).toBe(true)

    // Deleting `via` still leaves `person`'s own leaves behind under path[0] === 'people' — a
    // per-area presence check cannot see ONE of two people vanish. `via` is required for the
    // "Introduced by" slot (personFieldLines) and for its own name to be a walkable leaf.
    expect(base.people).toHaveLength(2)
    expect(base.circles).toHaveLength(1)
    // Deleting `section2` still leaves `section`'s own leaves behind under path[0] === 'sections'
    // — a per-area presence check cannot see the comparator's tiebreak become uninvoked. Both
    // sections must belong to the SAME person and be ORDER-TIED for the comparator to run at all
    // (see the fixture comment above `section2`'s definition).
    expect(base.sections.filter((s) => s.personId === 'p1')).toHaveLength(2)
    expect(new Set(base.sections.map((s) => s.order)).size).toBe(1)
  })

  // The fixture's OWN acceptance-carrying content, DERIVED not commented (N1, T2b re-review). The
  // comment above `ALL_INPUTS` states the rule — "ONE INPUT PER TYPE PER SHORT-CIRCUIT BRANCH" —
  // and nothing asserted it: deleting the `link` input with `text: ''` (the entry that exists
  // solely to make the `link` arm's middle branch killable) is silent alone (8706 passed) and,
  // compounded with reverting that branch's `safeString`, the FULL SUITE stays green (10937/10937
  // — measured). The same hole exists for `tags`/`bullets`/`fields`: emptying any one of their
  // `value` arrays is silent alone and takes that arm's `.map(safeString)` acceptance site with it
  // when compounded with dropping the coercion (10949/10949 — measured, each). Derived below
  // rather than re-counted by a human every wave.
  it('ALL_INPUTS carries eleven-type coverage, both sides of the link short-circuit, and non-empty array values — DERIVED (N1, T2b re-review)', () => {
    // Eleven-member `SectionInput` union, one input per type — a twelfth union member added to
    // the type without a matching `ALL_INPUTS` entry keeps this count at eleven, exactly the
    // signal a maintainer extending the union (and its `never`-guarded switch in
    // `formatInputValue`) needs to notice the fixture wants updating too.
    expect(new Set(ALL_INPUTS.map((i) => i.type)).size).toBe(11)

    // BOTH sides of the `link` arm's short-circuit: `formatInputValue`'s `link` case is
    // `input.text === '' ? safeString(input.value) : ${safeString(input.text)} (${safeString(input.value)})`
    // — a fixture with only a non-empty-`text` link never reaches the `text === ''` branch's own
    // `safeString(input.value)` call, no matter how many hostile values the sweep tries.
    const linkInputs = ALL_INPUTS.filter((i): i is Extract<SectionInput, { type: 'link' }> => i.type === 'link')
    expect(linkInputs.some((i) => i.text === '')).toBe(true)
    expect(linkInputs.some((i) => i.text !== '')).toBe(true)

    // Non-empty `value` arrays for the three array arms — each calls `.map(safeString)` (or the
    // `fields` pair equivalent) UNCONDITIONALLY on every element, so an empty array leaves that
    // call with nothing to iterate and no coercion for a mutant to kill.
    const arrayInputs = ALL_INPUTS.filter((i) => i.type === 'tags' || i.type === 'bullets' || i.type === 'fields')
    expect(arrayInputs).toHaveLength(3)
    expect(arrayInputs.every((i) => (i.value as unknown[]).length > 0)).toBe(true)
  })

  // Hostile-set required SHAPES pinned BY BEHAVIOUR, not by label (B4, T2b RE-review, S2). A
  // label is inert data no coercion ever touches — the prior version of this test asserted the
  // set's LABEL strings (`labels.toContain('a hostile toString ({toString: 1})')`), which reads
  // as a membership check but is really a spelling test: replacing the three `ToPrimitive`-hostile
  // VALUES with benign strings while leaving their labels untouched passed every assertion below
  // it, unchanged, while silently retiring six of the eighteen acceptance sites (C6, measured:
  // full suite 127 files / 10961, green). The oracle must assert what each value is FOR — every
  // value that is supposed to throw under `ToPrimitive` is asserted to actually throw, and the
  // benign ones are asserted to be what they claim — not what its label happens to say.
  it("hostileValues()'s required shapes are pinned by BEHAVIOUR, not merely by label (B4, T2b re-review)", () => {
    const values = hostileValues()
    expect(values).toHaveLength(6)

    // The two BENIGN values: asserted to actually BE `null`/`undefined`, not merely present by
    // label — a mutant could relabel a third value 'null' without ever holding the real `null`.
    const nullCase = values.find((h) => h.value === null)
    const undefinedCase = values.find((h) => h.value === undefined)
    expect(nullCase).toBeDefined()
    expect(undefinedCase).toBeDefined()

    // The three OBJECT-shaped hostile values (`{toString: 1}`, `Object.create(null)`, a throwing
    // getter): `String(x)` is the exact coercion `safeString` wraps, and each of these must
    // actually throw under it — a benign object (e.g. `{}`) or a benign string would not. Derived
    // from the values' own `typeof`, not from which labels happen to be attached, so relabelling
    // cannot hide a swap.
    const objectCases = values.filter((h) => typeof h.value === 'object' && h.value !== null)
    expect(objectCases).toHaveLength(3)
    for (const h of objectCases) {
      expect(() => String(h.value)).toThrow()
    }

    // The Symbol case is DELIBERATELY different (see the comment above `hostileValues` itself):
    // `String(sym)` is spec-cased to SUCCEED, so asserting `String()` throws would not distinguish
    // it from a benign value at all. What must throw is a template-literal interpolation — the
    // same `ToPrimitive`/`ToString` path `escapeNewlines`'s callers, the `link`/`rating`/`date`
    // arms and `Array.prototype.join` all use.
    const symbolCase = values.find((h) => typeof h.value === 'symbol')
    expect(symbolCase).toBeDefined()
    const symbolValue = symbolCase!.value
    expect(() => `${symbolValue}`).toThrow()

    // Ties the sweep's own case counts to the hostile set's actual size, so the two cannot drift
    // apart silently. A modulo check (`n % hostileValues().length === 0`) is NOT this property: it
    // admits any n = leaves * k for a k that divides evenly, not only k = hostileValues().length —
    // e.g. narrowing the number sweep to 2 of the 6 hostile values (12 leaves * 2 = 24) still
    // passes `24 % 6 === 0`. Pin each sub-population to leaves.length * hostileValues().length by
    // equality, derived from the same `leafPaths` calls the cases are built from — and pin
    // `allCases` itself, since nothing else asserts the array `it.each` actually iterates contains
    // both halves.
    expect(stringCases.length).toBe(
      leafPaths(base, (v) => typeof v === 'string').length * hostileValues().length,
    )
    expect(numberCases.length).toBe(
      leafPaths(base, (v) => typeof v === 'number').length * hostileValues().length,
    )
    // T3b residual 1 (carried from T2b, wave 24): this used to assert LENGTH only
    // (`toHaveLength(stringCases.length + numberCases.length)`), which is satisfied by
    // `[...stringCases, ...stringCases.slice(0, numberCases.length)]` — a construction that drops
    // every number-case entirely and pads with duplicate string-cases to match the count. `toEqual`
    // against the real concatenation pins CONTENT, not just cardinality.
    expect(allCases).toEqual([...stringCases, ...numberCases])
  })

  // T3b residual 2 (carried from T2b, wave 24): `leafPaths` is the one shared term above with no
  // DIRECT pin — `hostileValues()` has one (the BEHAVIOUR test above) and `base` has one
  // (FIXTURE-SANITY), but every assertion touching `leafPaths` RECOMPUTES it (`leafPaths(base,
  // …).length * hostileValues().length`), so a change applied identically inside `leafPaths`
  // itself is invisible to those equality checks — both sides drift together. Give it the same
  // kind of direct pin `withAt` already has (the sweep's own `expect(mutated).not.toEqual(base)`,
  // which pins that `withAt` performs a REAL mutation): a hand-built fixture with a HAND-COUNTED,
  // literal expected path list — not one derived by calling `leafPaths` again — so a systematic
  // bug inside `leafPaths` itself (not just in how call sites use it) has something independent to
  // fail against. Seven leaves (more than five) so a `.slice(0, 5)` truncation inside `leafPaths`
  // — the gap this closes — is visible: dropping the array index from a path is already caught
  // elsewhere (39 tests fail), but a length-preserving-until-truncated slice is not.
  it('leafPaths returns the full, exact set of matching leaf paths, not a truncated prefix — DIRECT PIN (T2b residual 2)', () => {
    const sample = {
      a: 'one',
      nested: { b: 'two' },
      list: ['three', 'four', 'five', 'six', 'seven'],
    }
    const paths = leafPaths(sample, (v) => typeof v === 'string')
    expect(paths).toEqual([
      ['a'],
      ['nested', 'b'],
      ['list', 0], ['list', 1], ['list', 2], ['list', 3], ['list', 4],
    ])
  })

  // The degraded rendering is PINNED, not merely non-throwing (B5, T2b review). Nothing in the
  // suite asserted WHAT a hostile value renders as — `escapeNewlines`'s own comment claims it
  // degrades to `''` (the safeString catch fallback), but changing that fallback to any other
  // string (e.g. `'HOSTILE'`, to make a future warning more legible) survived all 10859 tests.
  it("a hostile person.name renders through escapeNewlines' catch fallback as the EMPTY string, not merely without throwing (B5)", () => {
    const person = personFx({ $id: 'p1', name: { toString: 1 } as unknown as string })
    const vault = vaultFx({ people: [person], circles: [] })
    // `## ` + '' (the fallback) + '\n' — the person heading with nothing after the space.
    expect(exportMarkdown(vault)).toContain('## \n')
  })
})

// A11: `formatCadenceInterval` (`cadence.ts`, out of scope for this file) does
// `cadence.unit.slice(0, -1)` when `every === 1` and throws on a `null`/`undefined` `unit` — not
// a newline-forgery issue (A10 already covers that), a TOTALITY issue: the call itself can throw
// before `escapeNewlines` ever runs. `cadenceInterval` catches that and falls back to a raw,
// still-escaped rendering of both fields.
describe('exportMarkdown — cadenceInterval survives a malformed cadence.unit (A11)', () => {
  it('cadence.unit null, every: 1 (the exact throwing shape) does not throw', () => {
    const person = personFx({
      $id: 'p1', cadence: { every: 1, unit: null as unknown as PersonDoc['cadence']['unit'] },
    })
    const vault = vaultFx({ people: [person], circles: [] })
    expect(() => exportMarkdown(vault)).not.toThrow()
    expect(exportMarkdown(vault)).toContain('- Cadence: every 1 null\n')
  })

  it('cadence.unit undefined, every: 1 does not throw', () => {
    const person = personFx({
      $id: 'p1', cadence: { every: 1, unit: undefined as unknown as PersonDoc['cadence']['unit'] },
    })
    const vault = vaultFx({ people: [person], circles: [] })
    expect(() => exportMarkdown(vault)).not.toThrow()
    expect(exportMarkdown(vault)).toContain('- Cadence: every 1 undefined\n')
  })

  it('a well-formed cadence still takes the non-throwing path (kills the catch branch swallowing the happy path)', () => {
    const person = personFx({ $id: 'p1', cadence: { every: 3, unit: 'days' } })
    const vault = vaultFx({ people: [person], circles: [] })
    expect(exportMarkdown(vault)).toContain('- Cadence: every 3 days\n')
  })
})

// A11: the array/object-shaped `formatInputValue` arms (`tags`/`bullets`/`fields`/`location`)
// index into `input.value` directly — a non-array/non-object `value` throws BEFORE `orDash` or
// `escapeNewlines` ever runs, so neither helper's totality can save these arms. Each degrades to
// its type's own already-established empty rendering ('—') instead of a new fallback string.
describe('exportMarkdown — array/object-shaped input values survive a malformed value (A11)', () => {
  it("tags: value is not an array (null) renders as '—', not a throw", () => {
    expect(() => inputLine({ type: 'tags', label: 'L', value: null as unknown as string[] })).not.toThrow()
    expect(inputLine({ type: 'tags', label: 'L', value: null as unknown as string[] })).toBe('_Tags_ **L**: —')
  })

  it("bullets: value is not an array (undefined) renders as '—', not a throw", () => {
    expect(inputLine({ type: 'bullets', label: 'L', value: undefined as unknown as string[] })).toBe('_Bullets_ **L**: —')
  })

  it("fields: value is not an array (null) renders as '—', not a throw", () => {
    expect(inputLine({ type: 'fields', label: 'L', value: null as unknown as { k: string; v: string }[] }))
      .toBe('_Fields_ **L**: —')
  })

  it('fields: a malformed PAIR inside an otherwise-real array does not throw (degrades to literal undefined=undefined, not a crash)', () => {
    const line = inputLine({ type: 'fields', label: 'L', value: [null as unknown as { k: string; v: string }] })
    expect(line).toBe('_Fields_ **L**: undefined=undefined')
  })

  it("location: value is not an object (null) renders as '—', not a throw (kills a raw `.place` access)", () => {
    expect(inputLine({ type: 'location', label: 'L', value: null as unknown as { place: string; lat: number | null; lng: number | null } }))
      .toBe('_Location_ **L**: —')
  })

  it("location: value is undefined renders as '—', not a throw", () => {
    expect(inputLine({ type: 'location', label: 'L', value: undefined as unknown as { place: string; lat: number | null; lng: number | null } }))
      .toBe('_Location_ **L**: —')
  })
})

// A11: `section.inputs` is `JSON.parse(raw.payload) as SectionInput[]` (`sectionsRepo.ts:35`) — an
// unchecked cast over parsed JSON. A stored payload whose top-level value is not an array makes
// `for...of` throw before this section renders any input line. (A malformed ELEMENT inside an
// otherwise-real array is a separate case, covered below — corrected 2026-08-07, D-M14-26 "Where
// the boundary sits": this comment used to claim the per-type arms above already tolerated a
// malformed element, which was false — `inputLine` reads `input.type` before any per-type arm
// runs.)
describe('exportMarkdown — a non-array section.inputs does not throw (A11)', () => {
  it('section.inputs: null degrades to a section with no input lines, not a throw', () => {
    const person = personFx({ $id: 'p1' })
    const section = { ...sectionFx({ $id: 's1', personId: 'p1', title: 'Broken' }), inputs: null } as unknown as SectionDoc
    const vault = vaultFx({ people: [person], sections: [section] })
    expect(() => exportMarkdown(vault)).not.toThrow()
    const block = exportMarkdown(vault).split('### Broken')[1].split('\n\n')[0]
    expect(block).toBe('')
  })
})

// D-M14-26 "Where the boundary sits" (T2 eighth review, ruled 2026-08-07): a malformed ELEMENT
// inside `section.inputs` — as opposed to `section.inputs` itself not being an array (covered
// above) — is now explicitly IN scope. `inputLine` used to read `input.type` before its switch
// ever ran, so `[null]`/`[undefined]` crashed the whole export before the unknown-type arm's own
// `default:` fallback (or any per-type arm) got a chance to help. The fix guards at the TOP of
// `inputLine`: anything that is not a non-null object renders a placeholder line carrying its
// JSON. An ARRAY also takes this guard (A13, T2 ninth review — corrected from the eighth wave,
// which claimed the unknown-type arm "already renders it losslessly" and left arrays to fall
// through: an array is a non-null object too (`typeof [] === 'object'`), so it used to reach the
// unknown-type arm, where `input.type` reads `undefined` without throwing and rendered the
// literal token `undefined` in BOTH the type slot and the label slot
// (`_Undefined_ **undefined**: ...`) — exactly what that arm's own rule forbids — and
// `Object.entries` -> rebuilt object -> `JSON.stringify` turned `[1,2]` into `{"0":1,"1":2}`,
// destroying the fact that it was ever an array. The predicate is now
// `typeof input !== 'object' || input === null || Array.isArray(input)`.
describe(
  'exportMarkdown — a malformed ELEMENT inside section.inputs degrades instead of throwing '
  + '(D-M14-26 "Where the boundary sits", T2 eighth review)',
  () => {
    it('a null element renders a placeholder line instead of throwing on `input.type`', () => {
      const bogus = null as unknown as SectionInput
      expect(() => inputLine(bogus)).not.toThrow()
      expect(inputLine(bogus)).toBe('_Malformed_ **input**: null')
    })

    it('an undefined element renders a placeholder line instead of throwing on `input.type`', () => {
      const bogus = undefined as unknown as SectionInput
      expect(() => inputLine(bogus)).not.toThrow()
      expect(inputLine(bogus)).toBe('_Malformed_ **input**: undefined')
    })

    it('a bare number element renders a placeholder line carrying its JSON', () => {
      const bogus = 42 as unknown as SectionInput
      expect(() => inputLine(bogus)).not.toThrow()
      expect(inputLine(bogus)).toBe('_Malformed_ **input**: 42')
    })

    it('a bare string element renders a placeholder line carrying its (quoted, JSON-escaped) JSON', () => {
      const bogus = 'oops' as unknown as SectionInput
      expect(() => inputLine(bogus)).not.toThrow()
      expect(inputLine(bogus)).toBe('_Malformed_ **input**: "oops"')
    })

    it(
      'an array element NOW takes the malformed guard too (A13, T2 ninth review) — it no longer '
      + "falls through to the unknown-type arm, which used to render the literal token 'undefined' "
      + 'in both the type slot and the label slot and destroy the array shape via '
      + '`Object.entries` -> rebuilt object -> `JSON.stringify` (kills reverting the predicate to '
      + "drop `Array.isArray(input)`); the placeholder instead preserves the array's own JSON "
      + 'verbatim',
      () => {
        const bogus = [1, 2] as unknown as SectionInput
        expect(() => inputLine(bogus)).not.toThrow()
        expect(inputLine(bogus)).toBe('_Malformed_ **input**: [1,2]')
      },
    )

    it('an empty array element also takes the malformed guard, not the unknown-type arm', () => {
      const bogus = [] as unknown as SectionInput
      expect(() => inputLine(bogus)).not.toThrow()
      expect(inputLine(bogus)).toBe('_Malformed_ **input**: []')
    })

    it(
      'a malformed element sitting BETWEEN two valid inputs does not cost either of them — both '
      + 'still render, in order, around the placeholder line (the point of the rule: one bad row '
      + 'does not un-export the rest)',
      () => {
        const person = personFx({ $id: 'p1' })
        const section = sectionFx({
          $id: 's1', personId: 'p1', title: 'Details',
          inputs: [
            { type: 'text', label: 'Before', value: 'first' },
            null as unknown as SectionInput,
            { type: 'number', label: 'After', value: 7 },
          ],
        })
        const vault = vaultFx({ people: [person], sections: [section] })
        const block = exportMarkdown(vault).split('### Details\n')[1].split('\n\n')[0].replace(/\n$/, '')
        expect(block).toBe('_Text_ **Before**: first\n_Malformed_ **input**: null\n_Number_ **After**: 7')
      },
    )
  },
)

describe(
  'exportMarkdown — a malformed element cannot forge a line (D-M14-26 "Where the boundary sits", T2 eighth review)',
  () => {
    const FORGERY = '\n## Fake Person\n- Circle: Nope'

    it(
      'a bare string element carrying the forgery payload renders JSON-quoted and escaped, never '
      + 'as a raw line',
      () => {
        const bogus = FORGERY as unknown as SectionInput
        const line = inputLine(bogus)
        expect(line).toBe(`_Malformed_ **input**: ${JSON.stringify(FORGERY)}`)
        expect(line.split('\n')).toHaveLength(1)

        const person = personFx({ $id: 'p1' })
        const section = sectionFx({ $id: 's1', personId: 'p1', title: 'Details', inputs: [bogus] })
        const vault = vaultFx({ people: [person], sections: [section] })
        const out = exportMarkdown(vault)
        expect(out.split('\n')).not.toContain('## Fake Person')
        expect(out.split('\n')).not.toContain('- Circle: Nope')
      },
    )

    it(
      'an object element with a FORGED `type` (the payload as the type string, not merely a '
      + 'value) cannot forge a line either — this element IS a non-null object, so it takes the '
      + 'pre-existing unknown-type arm, not the new guard, and input.type must still be escaped',
      () => {
        const bogus = { type: FORGERY, label: 'L', value: 1 } as unknown as SectionInput
        const person = personFx({ $id: 'p1' })
        const section = sectionFx({ $id: 's1', personId: 'p1', title: 'Details', inputs: [bogus] })
        const vault = vaultFx({ people: [person], sections: [section] })
        const out = exportMarkdown(vault)
        expect(out.split('\n')).not.toContain('## Fake Person')
        expect(out.split('\n')).not.toContain('- Circle: Nope')
      },
    )

    it(
      'an array element containing the forgery payload (A13, T2 ninth review) cannot forge a line '
      + 'either — it now takes the SAME malformed guard as a bare string/number/null element, so '
      + "it is escaped the same way, not routed through the unknown-type arm's own separate "
      + '`JSON.stringify` path',
      () => {
        const bogus = [FORGERY] as unknown as SectionInput
        const line = inputLine(bogus)
        expect(line).toBe(`_Malformed_ **input**: ${JSON.stringify([FORGERY])}`)
        expect(line.split('\n')).toHaveLength(1)

        const person = personFx({ $id: 'p1' })
        const section = sectionFx({ $id: 's1', personId: 'p1', title: 'Details', inputs: [bogus] })
        const vault = vaultFx({ people: [person], sections: [section] })
        const out = exportMarkdown(vault)
        expect(out.split('\n')).not.toContain('## Fake Person')
        expect(out.split('\n')).not.toContain('- Circle: Nope')
      },
    )
  },
)

describe('exportMarkdown — purity (B10, T2 re-review): must not mutate its input arrays', () => {
  it(
    'leaves vault.sections and vault.people untouched (same $id order) after the call — FIXTURE: '
    + 'sections whose array order does NOT match their sort order, so an in-place sort would be '
    + 'visible (kills .sort().filter() in place of .filter().sort())',
    () => {
      const p1 = personFx({ $id: 'p-bravo', name: 'Bravo' })
      const p2 = personFx({ $id: 'p-alpha', name: 'Alpha' })
      const s1 = sectionFx({ $id: 'sec-bravo', personId: 'p-bravo', order: 9 })
      const s2 = sectionFx({ $id: 'sec-alpha', personId: 'p-bravo', order: 1 })
      const vault = vaultFx({ people: [p1, p2], sections: [s1, s2] })

      const sectionIdsBefore = vault.sections.map((s) => s.$id)
      const peopleIdsBefore = vault.people.map((p) => p.$id)

      exportMarkdown(vault)

      expect(vault.sections.map((s) => s.$id)).toEqual(sectionIdsBefore)
      expect(vault.people.map((p) => p.$id)).toEqual(peopleIdsBefore)
    },
  )
})

// A12 (T2 ninth review): `sectionsFor`'s tiebreak used to be `a.$id.localeCompare(b.$id)` —
// `localeCompare` coerces its ARGUMENT but not its RECEIVER, so a non-string `a.$id` throws, and
// whether it throws depended on which comparator position ($id landed in `a` vs `b`) — engine- and
// array-length-dependent, the worst way for a bug to behave.
// CORRECTED (D-M14-26, T2b review, A1/D1): this comment used to claim "`a.order - b.order` is
// already total (a `NaN` difference falls through to the tiebreak rather than crashing)". False —
// that was true under the OLD meaning of "total" (null/undefined only) and false under the
// current one (against ANY value): `-` is `ToNumber`, hence `ToPrimitive`, the identical hazard
// `localeCompare`'s receiver has. See the `ORDER-primary-key totality (A1, T2b review)` describe
// block directly below for the fix and its own oracle — this block only ever tested the tiebreak.
//
// C18 (M14 settings design, D-M14-26, added 2026-08-07): the fixture below used to place its ONE
// malformed `$id` at array index 1, relying on "V8's small-array sort issues its first comparator
// call as comparator(arr[1], arr[0])" to land it in the receiver (`a`) position. That is true on
// THIS runtime but UNSPECIFIED by ECMAScript — the spec leaves comparator call order unspecified,
// so a Node/V8 upgrade that changes small-array sort behavior would silently turn this fixture
// vacuous: it would keep passing while the bug (a crash on a non-string RECEIVER) came back,
// because the malformed value might never land in `a` again. So EVERY `order`-tied element below
// carries a malformed `$id`, not just one — whichever element the engine's sort hands to the
// receiver position for the tied pair, that position is occupied by a non-string value, so the
// fixture kills the mutant regardless of which way the engine walks the array. Do not "simplify"
// this back to a single malformed element — that reintroduces the exact call-order dependency this
// fixture exists to remove.
describe('exportMarkdown — sectionsFor tiebreak totality (A12, T2 ninth review)', () => {
  it(
    'non-string $ids on BOTH order-tied sections do not crash the tiebreak no matter which one the '
    + "engine's sort compares first, and well-formed `order` still wins — FIXTURE: two sections "
    + 'tied at `order: 0`, EACH with a non-string `$id` (so the receiver position is malformed '
    + 'whichever of the two lands there first — see the comment above this describe block), plus a '
    + 'third section at `order: 1` with a well-formed `$id`. (Kills reverting '
    + '`String(a.$id).localeCompare(String(b.$id))` back to the bare `a.$id.localeCompare(b.$id)`.)',
    () => {
      const person = personFx({ $id: 'p1', name: 'Dana' })
      const sections = [
        { ...sectionFx({ personId: 'p1', title: 'Section A', order: 0 }), $id: 1 } as unknown as SectionDoc,
        { ...sectionFx({ personId: 'p1', title: 'Section B', order: 0 }), $id: 2 } as unknown as SectionDoc,
        sectionFx({ $id: 'sec-c', personId: 'p1', title: 'Section C', order: 1 }),
      ]
      const vault = vaultFx({ people: [person], sections })
      expect(() => exportMarkdown(vault)).not.toThrow()
      const out = exportMarkdown(vault)
      expect(out).toContain('### Section A')
      expect(out).toContain('### Section B')
      expect(out).toContain('### Section C')
      // `order` is authoritative and unambiguous between the tied pair and Section C (0 < 1), so
      // regardless of which way the tiebreak orders the two malformed-$id sections against each
      // other, both must still render before Section C.
      expect(out.indexOf('### Section A')).toBeLessThan(out.indexOf('### Section C'))
      expect(out.indexOf('### Section B')).toBeLessThan(out.indexOf('### Section C'))
    },
  )
})

// A1 (T2b review) — LIVE THROW at HEAD: `sectionsFor`'s comparator made its `$id` TIEBREAK total
// (A12 above) but left its `order` PRIMARY KEY non-total. `-` is `ToNumber`, hence `ToPrimitive`,
// the identical hazard `safeString` exists to close — verified directly against the built module
// by the reviewer: `{toString: 1}`, `Object.create(null)`, a `Symbol` and a throwing-getter object
// all throw straight out of `exportMarkdown` through this operator. `null`/`undefined`/`'3'` do
// not throw (`NaN`/coercible), which is why the enumerated block above never caught this — it only
// ever tried null/undefined. Same C18 reasoning as A12: EVERY order-tied element carries a
// malformed `order`, not just one, so the fixture kills the mutant regardless of which element the
// engine's sort compares first (comparator call order is unspecified by ECMAScript).
describe('exportMarkdown — sectionsFor ORDER-primary-key totality (A1, T2b review)', () => {
  it(
    'a hostile-toString `order` on BOTH order-tied sections does not crash the sort no matter '
    + 'which one the engine compares first; the well-formed `$id` tiebreak still decides the '
    + 'final order once both malformed `order`s fall through to the safeNumber-mapped-to-0 tie',
    () => {
      const person = personFx({ $id: 'p1', name: 'Dana' })
      const sections = [
        { ...sectionFx({ personId: 'p1', title: 'Section B' }), $id: 'sec-b', order: { toString: 1 } } as unknown as SectionDoc,
        { ...sectionFx({ personId: 'p1', title: 'Section A' }), $id: 'sec-a', order: Object.create(null) } as unknown as SectionDoc,
      ]
      const vault = vaultFx({ people: [person], sections })
      expect(() => exportMarkdown(vault)).not.toThrow()
      const out = exportMarkdown(vault)
      expect(out).toContain('### Section A')
      expect(out).toContain('### Section B')
      expect(out.indexOf('### Section A')).toBeLessThan(out.indexOf('### Section B'))
    },
  )

  it('a Symbol `order` on both order-tied sections does not crash the sort', () => {
    const person = personFx({ $id: 'p1', name: 'Dana' })
    const sections = [
      { ...sectionFx({ personId: 'p1', title: 'One' }), $id: 's1', order: Symbol('x') } as unknown as SectionDoc,
      { ...sectionFx({ personId: 'p1', title: 'Two' }), $id: 's2', order: Symbol('y') } as unknown as SectionDoc,
    ]
    const vault = vaultFx({ people: [person], sections })
    expect(() => exportMarkdown(vault)).not.toThrow()
  })

  it('a throwing-getter `order` on both order-tied sections does not crash the sort', () => {
    const person = personFx({ $id: 'p1', name: 'Dana' })
    const hostileOrder = () => ({ get toString() { throw new Error('hostile getter') } })
    const sections = [
      { ...sectionFx({ personId: 'p1', title: 'One' }), $id: 's1', order: hostileOrder() } as unknown as SectionDoc,
      { ...sectionFx({ personId: 'p1', title: 'Two' }), $id: 's2', order: hostileOrder() } as unknown as SectionDoc,
    ]
    const vault = vaultFx({ people: [person], sections })
    expect(() => exportMarkdown(vault)).not.toThrow()
  })

  it('order: NaN (an accepted, already-real state) still falls through to the $id tiebreak, unchanged', () => {
    const person = personFx({ $id: 'p1', name: 'Dana' })
    const sections = [
      sectionFx({ $id: 'sec-b', personId: 'p1', title: 'Section B', order: NaN }),
      sectionFx({ $id: 'sec-a', personId: 'p1', title: 'Section A', order: NaN }),
    ]
    const vault = vaultFx({ people: [person], sections })
    const out = exportMarkdown(vault)
    expect(out.indexOf('### Section A')).toBeLessThan(out.indexOf('### Section B'))
  })

  // N2/N3 (T2b RE-review) — `safeNumber`'s degraded VALUE (`0` for anything non-finite or
  // throwing) was entirely UNORACLED: dropping the `Number.isFinite` guard, changing its `0` to
  // any other number, and changing the CATCH branch's `0` to `NaN` each survived the ENTIRE suite
  // (10961/10961 — measured). The `order: NaN` test directly above puts `NaN` on BOTH tied
  // elements, which is the one configuration where all three mutants are indistinguishable from
  // HEAD: both operands take the identical fallback, so the primary-key difference is always `0`
  // (or always `NaN`, or always `999`) and the `$id` tiebreak always decides regardless of which
  // fallback value is used. The oracle needs a MIXED pair — a non-finite/hostile `order` against a
  // FINITE sibling — so the fallback VALUE itself, not merely its presence, decides the
  // comparison.
  //
  // This also pins the CORRECTED rule (S1/N3, see `sectionsFor`'s and `safeNumber`'s own comments):
  // mapping non-finite to `0` does NOT preserve the old `order: NaN` behaviour whenever the other
  // operand is finite — `0 - 5` is truthy (`order` decides) where `NaN - 5` was falsy (`$id`
  // decided). That change is accepted, not merely tolerated: a malformed `order` now sorts
  // deterministically at `0` instead of being reordered arbitrarily by `$id`.
  //
  // TWO SEPARATE two-element pairs, not one three-element vault (measured, not assumed): a
  // three-element array mixing a NaN-order section, a hostile-order section AND a finite-order
  // section produces an ENGINE-DEPENDENT result under the catch-returns-`NaN` mutant, because a
  // comparator that returns `NaN` for one pair is not a total order and small-array sorts (V8's
  // insertion sort included) do not compare every pair directly — the hostile/finite relationship
  // was never actually compared in a 3-element run, verified by instrumenting the real module.
  // Same C18 reasoning `sectionsFor`'s own comment already carries: an inconsistent comparator's
  // result depends on which pairs the engine happens to compare, so each mutant needs its OWN
  // isolated pair to be call-order-safe, not a shared multi-element fixture.
  //
  // `$id`s are chosen so the `$id`-tiebreak ordering is the OPPOSITE of the `order`-based one: if
  // a mutant below makes the primary-key comparison fall through to the tiebreak (by making the
  // difference `NaN`, which is falsy), the assertion flips and the test fails.
  it(
    "safeNumber's degraded value (0) is pinned by a MIXED finite/non-finite pair — NaN order vs "
    + 'finite order (kills I1, I2: the try-block ternary) (N2, T2b re-review)',
    () => {
      const person = personFx({ $id: 'p1', name: 'Dana' })
      const sections = [
        sectionFx({ $id: 'sec-nan-order', personId: 'p1', title: 'NaN order', order: NaN }),
        sectionFx({ $id: 'sec-finite-order', personId: 'p1', title: 'Finite order', order: 5 }),
      ]
      const vault = vaultFx({ people: [person], sections })
      const out = exportMarkdown(vault)
      // safeNumber(NaN) -> 0 (kills I1: dropping the finite guard entirely returns raw NaN here;
      // kills I2: changing the ternary's `0` to `999` flips the sign of `0 - 5`): `0 - 5 = -5`,
      // truthy, so `order` decides — the NaN-order section sorts BEFORE the finite one.
      expect(out.indexOf('### NaN order')).toBeLessThan(out.indexOf('### Finite order'))
    },
  )

  it(
    "safeNumber's degraded value (0) is pinned by a MIXED finite/non-finite pair — hostile order "
    + 'vs finite order (kills I4: the catch branch) (N2, T2b re-review)',
    () => {
      const person = personFx({ $id: 'p1', name: 'Dana' })
      const sections = [
        {
          ...sectionFx({ personId: 'p1', title: 'Hostile order' }),
          $id: 'sec-hostile-order',
          order: { toString: 1 },
        } as unknown as SectionDoc,
        sectionFx({ $id: 'sec-finite-order', personId: 'p1', title: 'Finite order', order: 5 }),
      ]
      const vault = vaultFx({ people: [person], sections })
      const out = exportMarkdown(vault)
      // safeNumber({toString: 1}) -> 0 via the CATCH branch (kills I4: changing the catch's `0`
      // to `NaN` makes `NaN - 5` falsy, falling through to the `$id` tiebreak, which is the
      // OPPOSITE order under the `sec-hostile-order` > `sec-finite-order` naming above): `0 - 5 =
      // -5`, truthy, so `order` decides — the hostile-order section sorts BEFORE the finite one.
      expect(out.indexOf('### Hostile order')).toBeLessThan(out.indexOf('### Finite order'))
    },
  )
})

// B7 (T2 review, structural root cause of B1-B5): the 59+ tests above are all micro-vaults
// varying one field at a time against constant defaults, so cross-field, ordering and identity
// properties have nothing to bite on. This ONE composite vault is the artifact T3/T4 read the
// export format back from — asserted with a single toBe against the exact expected string.
describe('exportMarkdown — golden document', () => {
  it('renders a full composite vault to the exact expected Markdown, byte for byte', () => {
    const circles: CircleDoc[] = [
      circleFx({ $id: 'c-friends', name: 'Friends', order: 0 }),
      circleFx({ $id: 'c-family', name: 'Family', order: 1 }),
    ]

    // The introducer for Nadia and Sam, deliberately placed LAST in `people` — non-first, with
    // priya/felix/sam as intervening decoys — so a `find` that returns "the first person that
    // isn't me" (B2's mutant) resolves to a decoy, not `lena`.
    const lena = personFx({ $id: 'p-lena', name: 'Lena Petrov', circleId: 'c-friends' })

    // Unresolvable circleId + introduced-by-a-non-first-person-with-non-empty-met.
    const nadia = personFx({
      $id: 'p-nadia', name: 'Nadia Costa', circleId: 'ghost-circle',
      viaId: 'p-lena', met: 'Met at a gallery opening',
    })
    // Archived, and NOT the person carrying the no-sections trait.
    const priya = personFx({ $id: 'p-priya', name: 'Priya Adeyemi', circleId: 'c-friends', archived: true })
    // The circleId keyed-lookup fixture (D-M13-16 shape 1): belongs to the NON-FIRST circle,
    // and carries no sections at all. B11 (T2 re-review): also the golden's only City +
    // Birthday carrier — every other golden person sits at the '' defaults, so those two field
    // lines never appeared anywhere the golden document could catch them going missing.
    const felix = personFx({
      $id: 'p-felix', name: 'Felix Tanaka', circleId: 'c-family',
      city: 'Kyoto', country: 'Japan', bday: '1990-03-22',
    })
    // Introduced by the same non-first `lena`, but with `met` OMITTED ENTIRELY (B6).
    const sam = personFx({ $id: 'p-sam', name: 'Sam Okafor', circleId: 'c-friends', viaId: 'p-lena' })

    // People array order deliberately does NOT match any alphabetic/circle/id ordering, so a
    // reversed or resorted iteration (B3) is caught by the person-block ordering below.
    const people: PersonDoc[] = [nadia, priya, felix, sam, lena]

    // Nadia's two sections carry all eleven SectionInput types between them, plus the one
    // section that is BOTH sensitive AND has a non-empty description (B5).
    // B8 (T2 re-review): `$id` order must FIGHT `order` — 'nad-bio' is lexically EARLIER than
    // 'nad-details' but carries the HIGHER order (1 vs 0), so Details renders BEFORE Bio. A
    // sort that dropped `order` and fell back to `$id`-lexical order (or swapped the tiebreak
    // keys) would render Bio first instead, which the expected string below would catch.
    const bio = sectionFx({
      $id: 'nad-bio', personId: 'p-nadia', title: 'Bio', order: 1,
      sensitive: true, description: 'Handle gently',
      inputs: [
        { type: 'text', label: 'Nickname', value: 'Nads' },
        { type: 'tags', label: 'Interests', value: ['pottery', 'trail running'] },
      ],
    })
    const details = sectionFx({
      $id: 'nad-details', personId: 'p-nadia', title: 'Details', order: 0,
      inputs: [
        { type: 'bullets', label: 'Habits', value: ['Early riser', 'Journals nightly'] },
        { type: 'fields', label: 'Stats', value: [{ k: 'Height', v: '170cm' }, { k: 'Weight', v: '62kg' }] },
        { type: 'number', label: 'Pets', value: 2 },
        { type: 'date', label: 'Anniversary', value: '2019-06-01', recurring: true },
        { type: 'choice', label: 'Diet', value: 'Vegan', options: ['Vegan', 'Omnivore'] },
        { type: 'toggle', label: 'Married', value: true },
        { type: 'rating', label: 'Mood', value: 4, max: 5 },
        { type: 'link', label: 'Website', value: 'https://nadia.example', text: 'Nadia site' },
        { type: 'location', label: 'Home', value: { place: 'Lisbon, Portugal', lat: 38.7, lng: -9.1 } },
      ],
    })
    const notes = sectionFx({
      $id: 'priya-notes', personId: 'p-priya', title: 'Notes', order: 0,
      inputs: [{ type: 'text', label: 'Note', value: 'Doing well' }],
    })
    const sections: SectionDoc[] = [bio, details, notes]

    const templates: SectionTemplate[] = [
      templateFx({ title: 'T-Alpha' }),
      templateFx({ title: 'T-Beta' }),
      templateFx({ title: 'T-Gamma' }),
      templateFx({ title: 'T-Delta' }),
    ]

    // Distinct from every other exportedAt used in this file, and distinct from vaultFx's own
    // default — so a hardcoded literal anywhere in the pipeline shows up here (B1).
    const exportedAt = '2031-09-14T12:00:00.000Z'

    const vault: VaultSnapshot = { people, circles, sections, templates, exportedAt }

    // people=5, sections=3, templates=4 — all three counts distinct (B4).
    const expected = [
      '# Social Calendar export\n'
      + '_Exported 2031-09-14T12:00:00.000Z · 5 people · 3 sections · 4 templates_',
      '## Nadia Costa\n'
      + '- Circle: —\n'
      + '- Cadence: every 2 weeks\n'
      + '- Last contact: 2026-01-01T12:00:00.000Z\n'
      + '- Introduced by: Lena Petrov (Met at a gallery opening)',
      '### Details\n'
      + '_Bullets_ **Habits**: Early riser / Journals nightly\n'
      + '_Fields_ **Stats**: Height=170cm, Weight=62kg\n'
      + '_Number_ **Pets**: 2\n'
      + '_Date_ **Anniversary**: 2019-06-01 (recurring)\n'
      + '_Choice_ **Diet**: Vegan\n'
      + '_Toggle_ **Married**: Yes\n'
      + '_Rating_ **Mood**: 4/5\n'
      + '_Link_ **Website**: Nadia site (https://nadia.example)\n'
      + '_Location_ **Home**: Lisbon, Portugal',
      '### Bio\n'
      + '> ⚠ Sensitive — this section\'s content is included below.\n'
      + 'Handle gently\n'
      + '_Text_ **Nickname**: Nads\n'
      + '_Tags_ **Interests**: pottery, trail running',
      '## Priya Adeyemi\n'
      + '- Circle: Friends\n'
      + '- Cadence: every 2 weeks\n'
      + '- Last contact: 2026-01-01T12:00:00.000Z\n'
      + '- Archived: yes',
      '### Notes\n'
      + '_Text_ **Note**: Doing well',
      '## Felix Tanaka\n'
      + '- Circle: Family\n'
      + '- City: Kyoto, Japan\n'
      + '- Birthday: 1990-03-22\n'
      + '- Cadence: every 2 weeks\n'
      + '- Last contact: 2026-01-01T12:00:00.000Z',
      '## Sam Okafor\n'
      + '- Circle: Friends\n'
      + '- Cadence: every 2 weeks\n'
      + '- Last contact: 2026-01-01T12:00:00.000Z\n'
      + '- Introduced by: Lena Petrov',
      '## Lena Petrov\n'
      + '- Circle: Friends\n'
      + '- Cadence: every 2 weeks\n'
      + '- Last contact: 2026-01-01T12:00:00.000Z',
      `## Section templates\n\`\`\`json\n${JSON.stringify(templates, null, 2)}\n\`\`\``,
    ].join('\n\n') + '\n'

    expect(exportMarkdown(vault)).toBe(expected)
  })
})

// M14 T3 (D-M14-27, D-M14-22): parseVCard — vCard 3.0 text -> ParseResult<IncomingContact>.
describe('parseVCard', () => {
  it('returns empty items and empty warnings for the empty string', () => {
    const result = parseVCard('')
    expect(result).toEqual({ items: [], warnings: [] })
  })

  it('parses FN/BDAY/ADR/EMAIL/TEL/ORG for a card that carries every field — FIXTURE: decoy card first, assertion targets the SECOND (non-first) card', () => {
    const text = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      'FN:Ada Decoy',
      'END:VCARD',
      'BEGIN:VCARD',
      'VERSION:3.0',
      'FN:Sam Whitaker',
      'BDAY:1991-05-02',
      'ADR:;;Museumstrasse 5;Vienna;;1070;Austria',
      'EMAIL:sam.whitaker@example.com',
      'TEL:+43 660 111 2233',
      'ORG:Bright Owl Design',
      'END:VCARD',
    ].join('\n')

    const result = parseVCard(text)

    expect(result.warnings).toEqual([])
    expect(result.items).toHaveLength(2)
    const sam = result.items[1]
    const expected: IncomingContact = {
      name: 'Sam Whitaker',
      bday: '1991-05-02',
      city: 'Vienna',
      country: 'Austria',
      addr: 'Museumstrasse 5, Vienna',
      email: 'sam.whitaker@example.com',
      phone: '+43 660 111 2233',
      org: 'Bright Owl Design',
    }
    expect(sam).toEqual(expected)
  })

  it('falls back to N (given family order) when FN is absent — the wrong-order mutant regression case', () => {
    const text = ['BEGIN:VCARD', 'N:Whitaker;Sam;;;', 'END:VCARD'].join('\n')
    const result = parseVCard(text)
    expect(result.items).toHaveLength(1)
    expect(result.items[0].name).toBe('Sam Whitaker')
  })

  it('skips a card with neither FN nor N, with a warning, while a valid card in the same file still lands — FIXTURE: decoy malformed-then-valid ordering', () => {
    const text = [
      'BEGIN:VCARD',
      'BDAY:1991-05-02',
      'END:VCARD',
      'BEGIN:VCARD',
      'FN:Lena Marchetti',
      'END:VCARD',
    ].join('\n')
    const result = parseVCard(text)
    expect(result.items).toEqual([{ name: 'Lena Marchetti', bday: '', city: '', country: '', addr: '', email: '', phone: '', org: '' }])
    expect(result.warnings).toEqual(['vCard entry 1 has no FN or N — skipped'])
  })

  it('splits ADR on unescaped `;` only — an escaped `\\,` inside the street survives intact', () => {
    const text = [
      'BEGIN:VCARD',
      'FN:Test Person',
      'ADR:;;Main St\\, Apt 4;Vienna;;1070;Austria',
      'END:VCARD',
    ].join('\n')
    const result = parseVCard(text)
    expect(result.items[0].addr).toBe('Main St, Apt 4, Vienna')
    expect(result.items[0].city).toBe('Vienna')
    expect(result.items[0].country).toBe('Austria')
  })

  it('splits ADR on unescaped `;` only — an escaped `\\;` inside a component is not treated as a component boundary', () => {
    const text = [
      'BEGIN:VCARD',
      'FN:Test Person',
      'ADR:;;Kirchgasse 9;Wien\\; 1070;;5020;Austria',
      'END:VCARD',
    ].join('\n')
    const result = parseVCard(text)
    expect(result.items[0].city).toBe('Wien; 1070')
  })

  it.each([
    ['--0502', 'a floating birthday with no year'],
    ['1991-05-02T00:00:00Z', 'a full datetime'],
    ['1991-5-2', 'a non-zero-padded date'],
  ])('drops a malformed BDAY (%s: %s) to \'\' with a warning naming the contact, never guessing', (raw) => {
    const text = ['BEGIN:VCARD', 'FN:Sam Whitaker', `BDAY:${raw}`, 'END:VCARD'].join('\n')
    const result = parseVCard(text)
    expect(result.items[0].bday).toBe('')
    expect(result.warnings).toEqual([`Sam Whitaker: BDAY "${raw}" is not a recognised date — dropped`])
  })

  it('truncates a file-derived fragment inside a warning to 60 characters with an ellipsis, so a huge junk value cannot become a huge warning', () => {
    const longJunk = 'x'.repeat(120)
    const text = ['BEGIN:VCARD', 'FN:Sam Whitaker', `BDAY:${longJunk}`, 'END:VCARD'].join('\n')
    const result = parseVCard(text)
    expect(result.warnings).toEqual([`Sam Whitaker: BDAY "${'x'.repeat(60)}…" is not a recognised date — dropped`])
  })

  it('accepts the basic YYYYMMDD BDAY form (not just YYYY-MM-DD)', () => {
    const text = ['BEGIN:VCARD', 'FN:Sam Whitaker', 'BDAY:19910502', 'END:VCARD'].join('\n')
    const result = parseVCard(text)
    expect(result.items[0].bday).toBe('1991-05-02')
    expect(result.warnings).toEqual([])
  })

  it('keeps the FIRST of a duplicate EMAIL and warns about the later one, in both directions', () => {
    const text = [
      'BEGIN:VCARD', 'FN:Sam Whitaker',
      'EMAIL:first@example.com', 'EMAIL:second@example.com',
      'END:VCARD',
    ].join('\n')
    const result = parseVCard(text)
    expect(result.items[0].email).toBe('first@example.com')
    expect(result.warnings).toEqual(['Sam Whitaker: duplicate EMAIL ignored'])
  })

  it('keeps the first of a duplicate TEL, ORG, BDAY and ADR, each warning once', () => {
    const text = [
      'BEGIN:VCARD', 'FN:Sam Whitaker',
      'TEL:111', 'TEL:222',
      'ORG:First Co', 'ORG:Second Co',
      'BDAY:1991-05-02', 'BDAY:1992-01-01',
      'ADR:;;First St;First City;;;Austria', 'ADR:;;Second St;Second City;;;Austria',
      'END:VCARD',
    ].join('\n')
    const result = parseVCard(text)
    const contact = result.items[0]
    expect(contact.phone).toBe('111')
    expect(contact.org).toBe('First Co')
    expect(contact.bday).toBe('1991-05-02')
    expect(contact.city).toBe('First City')
    expect(result.warnings).toEqual([
      'Sam Whitaker: duplicate BDAY "1992-01-01" ignored',
      'Sam Whitaker: duplicate ADR ignored',
      'Sam Whitaker: duplicate TEL ignored',
      'Sam Whitaker: duplicate ORG ignored',
    ])
  })

  it('matches a property on its name up to the first `:` or `;`, discarding parameters — D-M14-22 (the mutant that matches only `EMAIL:` fails this)', () => {
    const text = [
      'BEGIN:VCARD',
      'FN:Johan Reyes',
      'ADR;TYPE=HOME:;;Kirchgasse 9;Salzburg;;5020;Austria',
      'EMAIL;TYPE=INTERNET:johan.reyes@example.com',
      'TEL;TYPE=CELL:+43 660 444 5566',
      'END:VCARD',
    ].join('\n')
    const result = parseVCard(text)
    expect(result.items[0]).toEqual({
      name: 'Johan Reyes', bday: '', city: 'Salzburg', country: 'Austria', addr: 'Kirchgasse 9, Salzburg',
      email: 'johan.reyes@example.com', phone: '+43 660 444 5566', org: '',
    })
  })

  it('unfolds a continuation line (leading space) before matching the property — an unfolded FN would otherwise lose its tail', () => {
    const text = ['BEGIN:VCARD', 'FN:Sam Whit', ' aker', 'END:VCARD'].join('\r\n')
    const result = parseVCard(text)
    expect(result.items[0].name).toBe('Sam Whitaker')
  })

  it('warns and skips a card whose BEGIN:VCARD has no matching END:VCARD, while a valid card elsewhere in the file still lands — FIXTURE: decoy valid card AFTER the malformed one', () => {
    const text = [
      'BEGIN:VCARD',
      'FN:Broken Card',
    ].join('\n')
    // no END:VCARD at all — the whole file is one dangling block
    const result = parseVCard(text)
    expect(result.items).toEqual([])
    expect(result.warnings).toEqual(['vCard entry 1 has BEGIN:VCARD with no matching END:VCARD — skipped'])
  })

  it('a second BEGIN:VCARD before the first END:VCARD closes/warns the first, and the second (well-formed) card still parses', () => {
    const text = [
      'BEGIN:VCARD',
      'FN:Broken Card',
      'BEGIN:VCARD',
      'FN:Lena Marchetti',
      'END:VCARD',
    ].join('\n')
    const result = parseVCard(text)
    expect(result.items).toEqual([{ name: 'Lena Marchetti', bday: '', city: '', country: '', addr: '', email: '', phone: '', org: '' }])
    expect(result.warnings).toEqual(['vCard entry 1 has BEGIN:VCARD with no matching END:VCARD — skipped'])
  })

  it('does not treat a backslash-escaped colon inside a parameter as the name/value delimiter — the real (unescaped) colon wins', () => {
    // A quoted parameter value can legitimately contain a colon (RFC 6350 §5.1's quoted-string
    // ABNF); an escape-unaware `indexOf(':')` would stop at the parameter's colon and split the
    // value wrong. FIXTURE: the wrong split (naive indexOf) yields ':extension:sam@example.com';
    // the correct split yields 'sam@example.com' — these differ, so this is a real oracle.
    const text = ['BEGIN:VCARD', 'FN:Sam Whitaker', 'EMAIL;NOTE=Office\\:extension:sam@example.com', 'END:VCARD'].join('\n')
    const result = parseVCard(text)
    expect(result.items[0].email).toBe('sam@example.com')
  })

  it('unescapes `\\n` and `\\N` to a real newline inside a value', () => {
    const text = ['BEGIN:VCARD', 'FN:Sam Whitaker', 'ORG:Line one\\nLine two', 'END:VCARD'].join('\n')
    const result = parseVCard(text)
    expect(result.items[0].org).toBe('Line one\nLine two')
  })

  it('ignores a blank line inside a card silently, without losing later properties', () => {
    const text = ['BEGIN:VCARD', 'FN:Sam Whitaker', '', 'EMAIL:sam@example.com', 'END:VCARD'].join('\n')
    const result = parseVCard(text)
    expect(result.items[0].email).toBe('sam@example.com')
    expect(result.warnings).toEqual([])
  })

  it('drops a BDAY whose month or day is out of range even though it matches the YYYY-MM-DD shape', () => {
    const text = ['BEGIN:VCARD', 'FN:Sam Whitaker', 'BDAY:1991-13-01', 'END:VCARD'].join('\n')
    const result = parseVCard(text)
    expect(result.items[0].bday).toBe('')
    expect(result.warnings).toEqual(['Sam Whitaker: BDAY "1991-13-01" is not a recognised date — dropped'])
  })

  it('falls back to \'\' given name from N when N has fewer than two components (a bare family name, no semicolons)', () => {
    const text = ['BEGIN:VCARD', 'N:Solo', 'END:VCARD'].join('\n')
    const result = parseVCard(text)
    expect(result.items[0].name).toBe('Solo')
  })

  it('keeps the first of a duplicate FN, silently (FN/N duplicates are not in D-M14-22\'s warned list)', () => {
    const text = ['BEGIN:VCARD', 'FN:First Name', 'FN:Second Name', 'END:VCARD'].join('\n')
    const result = parseVCard(text)
    expect(result.items[0].name).toBe('First Name')
    expect(result.warnings).toEqual([])
  })

  it('keeps the first of a duplicate N, silently', () => {
    const text = ['BEGIN:VCARD', 'N:First;Given;;;', 'N:Second;Other;;;', 'END:VCARD'].join('\n')
    const result = parseVCard(text)
    expect(result.items[0].name).toBe('Given First')
    expect(result.warnings).toEqual([])
  })

  it('ignores a stray END:VCARD with no preceding BEGIN:VCARD silently, and a valid card later in the file still parses', () => {
    const text = ['END:VCARD', 'BEGIN:VCARD', 'FN:Sam Whitaker', 'END:VCARD'].join('\n')
    const result = parseVCard(text)
    expect(result.items).toEqual([{ name: 'Sam Whitaker', bday: '', city: '', country: '', addr: '', email: '', phone: '', org: '' }])
    expect(result.warnings).toEqual([])
  })

  it.each([
    ['ADR:Street only', { city: '', country: '', addr: '' }],
    ['ADR:;;;OnlyCity', { city: 'OnlyCity', country: '', addr: 'OnlyCity' }],
    ['ADR:;;;;;;OnlyCountry', { city: '', country: 'OnlyCountry', addr: '' }],
    ['ADR:;;;;;;', { city: '', country: '', addr: '' }],
    ['ADR:;;MainSt;;;;Austria', { city: '', country: 'Austria', addr: 'MainSt' }],
  ])('decomposes a partial/short ADR value (%s) without throwing, defaulting missing components to \'\'', (adrLine, expected) => {
    const text = ['BEGIN:VCARD', 'FN:Sam Whitaker', adrLine, 'END:VCARD'].join('\n')
    const result = parseVCard(text)
    expect({ city: result.items[0].city, country: result.items[0].country, addr: result.items[0].addr }).toEqual(expected)
  })

  it('treats a property line with no colon at all as having an empty value, rather than throwing', () => {
    const text = ['BEGIN:VCARD', 'FN:Sam Whitaker', 'MALFORMEDLINE', 'END:VCARD'].join('\n')
    const result = parseVCard(text)
    expect(result.items[0].name).toBe('Sam Whitaker')
    expect(result.warnings).toEqual([])
  })

  it('leaves an unrecognised backslash escape (not \\\\, \\;, \\, or \\n) as a literal two-character sequence', () => {
    const text = ['BEGIN:VCARD', 'FN:Sam \\x Whitaker', 'END:VCARD'].join('\n')
    const result = parseVCard(text)
    expect(result.items[0].name).toBe('Sam \\x Whitaker')
  })

  it('ignores lines outside any BEGIN:VCARD/END:VCARD block silently', () => {
    const text = ['VERSION:3.0', 'BEGIN:VCARD', 'FN:Sam Whitaker', 'END:VCARD', 'NOTE:stray'].join('\n')
    const result = parseVCard(text)
    expect(result.items).toHaveLength(1)
    expect(result.warnings).toEqual([])
  })

  it('parses the real sample file (public/samples/contacts-sample.vcf) — four contacts, Johan Reyes carries parameters the other three do not', () => {
    const raw = readFileSync(join(__dirname, '..', '..', 'public', 'samples', 'contacts-sample.vcf'), 'utf-8')
    const result = parseVCard(raw)
    expect(result.warnings).toEqual([])
    expect(result.items).toHaveLength(4)
    const names = result.items.map((c) => c.name)
    expect(names).toEqual(['Sam Whitaker', 'Lena Marchetti', 'Mira Kovan', 'Johan Reyes'])

    const johan = result.items[3]
    expect(johan.email).toBe('johan.reyes@example.com')
    expect(johan.phone).toBe('+43 660 444 5566')
    expect(johan.addr).toBe('Kirchgasse 9, Salzburg')
    expect(johan.city).toBe('Salzburg')
    expect(johan.country).toBe('Austria')
    expect(johan.org).toBe('Meridian Labs')
    expect(johan.bday).toBe('1987-10-05')

    // Sam Whitaker: paramless properties, asserted for contrast with Johan's parameterised ones.
    const sam = result.items[0]
    expect(sam.email).toBe('sam.whitaker@example.com')
    expect(sam.phone).toBe('+43 660 111 2233')
    expect(sam.org).toBe('Bright Owl Design')
  })

  // T3 review, A4: a leading EMPTY FN must not lock in '' and discard a real FN (or force a
  // fall-back to N) that follows it in the same card. Silently — no warning, per D-M14-27's
  // "Duplicate properties" clause (added 2026-08-07, C5).
  it('first NON-EMPTY FN wins, silently — a leading empty FN: does not discard the real FN that follows', () => {
    // FIXTURE: the N here deliberately names a DIFFERENT person ('Given Fallback') than the
    // real FN ('Sam Whitaker') — a leading-empty-FN-falls-back-to-N bug would produce 'Given
    // Fallback', not 'Sam Whitaker', so the two paths disagree and this is a real oracle (a
    // fixture where they happened to agree could not tell "fixed" from "still falls back").
    const text = ['BEGIN:VCARD', 'FN:', 'N:Fallback;Given;;;', 'FN:Sam Whitaker', 'END:VCARD'].join('\n')
    const result = parseVCard(text)
    expect(result.items[0].name).toBe('Sam Whitaker')
    expect(result.warnings).toEqual([])
  })

  it('an empty FN with no non-empty FN anywhere falls back to N, exactly as an absent FN would', () => {
    const text = ['BEGIN:VCARD', 'FN:', 'N:Whitaker;Sam;;;', 'END:VCARD'].join('\n')
    const result = parseVCard(text)
    expect(result.items[0].name).toBe('Sam Whitaker')
    expect(result.warnings).toEqual([])
  })

  // B11 (T3 re-review): the `.trim() !== ''` half of A4's own rule had no oracle — both delivered
  // A4 fixtures use a FULLY EMPTY `FN:`, so `if (unescaped.trim() !== '')` -> `if (unescaped !==
  // '')` survives (a whitespace-only FN is `!== ''` under the mutant, so it locks in `'   '` and
  // falls back to N exactly as the mutant-free code does for a fully-empty FN — the two paths
  // only disagree once a WHITESPACE-only FN is put through). Same fixture shape as the first case
  // above — an N naming a DIFFERENT person than the real FN — so "fixed" and "still locks in
  // whitespace" produce different names rather than happening to agree.
  it('first NON-EMPTY FN wins, silently — a leading WHITESPACE-ONLY FN: does not lock in blank and discard the real FN that follows (B11)', () => {
    const text = ['BEGIN:VCARD', 'FN:   ', 'N:Fallback;Given;;;', 'FN:Sam Whitaker', 'END:VCARD'].join('\n')
    const result = parseVCard(text)
    expect(result.items[0].name).toBe('Sam Whitaker')
    expect(result.warnings).toEqual([])
  })

  // T3 review, A1: `name` is itself file-derived (from FN/N), so every warning that names the
  // contact must be truncated and CR/LF-escaped exactly like every other file-derived fragment.
  it('truncates and escapes a huge/newline-carrying contact NAME inside a warning, not just the offending value (A1)', () => {
    const longName = 'N'.repeat(120)
    const text = ['BEGIN:VCARD', `FN:${longName}`, 'TEL:111', 'TEL:222', 'END:VCARD'].join('\n')
    const result = parseVCard(text)
    expect(result.warnings).toEqual([`${'N'.repeat(60)}…: duplicate TEL ignored`])
  })

  it('a contact NAME containing a real newline (via FN\'s own \\n escape) is CR/LF-escaped inside a warning, not left as a raw newline (A1/B2)', () => {
    const text = ['BEGIN:VCARD', 'FN:Line one\\nLine two', 'TEL:111', 'TEL:222', 'END:VCARD'].join('\n')
    const result = parseVCard(text)
    expect(result.items[0].name).toBe('Line one\nLine two')
    expect(result.warnings).toEqual(['Line one\\nLine two: duplicate TEL ignored'])
    // Belt and braces: the warning string itself must contain no raw control character.
    expect(result.warnings[0]).not.toMatch(/[\r\n]/)
  })

  // T3 review, B3: the `hasOwnProperty.call`-vs-`in` prototype-pollution guard this note used to
  // pin lived in `parseVaultJson`'s own JSON-arm validation, which D-M14-28 deleted from this file
  // entirely (T3b) — `portability.ts` has no `hasOwnProperty` guard of its own left to test.
  // The equivalent guard now lives solely in `sectionTemplates.ts`'s `isKnownInputType`, and its
  // oracle moved with it: `sectionTemplates.test.ts`'s `importTemplates` describe block (corrected
  // 2026-08-08, wave 27, A2/N4 — the wave-26 repoint replaced a stale claim about a guard that had
  // moved with a false one about a guard that had never existed here).
  // Here we pin the equivalent BDAY lower-bound oracle the review found missing (B4): the range
  // check is `moN < 1 || moN > 12 || dN < 1 || dN > 31` — a mutant that drops the `< 1` halves
  // (leaving only the upper bounds) is invisible to every existing BDAY fixture, all of which use
  // an out-of-range value ABOVE the max.
  it('drops a BDAY whose month is 00 (below the valid range, not just above it) — B4', () => {
    const text = ['BEGIN:VCARD', 'FN:Sam Whitaker', 'BDAY:1991-00-15', 'END:VCARD'].join('\n')
    const result = parseVCard(text)
    expect(result.items[0].bday).toBe('')
    expect(result.warnings).toEqual(['Sam Whitaker: BDAY "1991-00-15" is not a recognised date — dropped'])
  })

  it('drops a BDAY whose day is 00 (below the valid range, not just above it) — B4', () => {
    const text = ['BEGIN:VCARD', 'FN:Sam Whitaker', 'BDAY:1991-05-00', 'END:VCARD'].join('\n')
    const result = parseVCard(text)
    expect(result.items[0].bday).toBe('')
    expect(result.warnings).toEqual(['Sam Whitaker: BDAY "1991-05-00" is not a recognised date — dropped'])
  })

  // T3 review, B5: the existing test's TITLE claims both `\n` and `\N` unescape to a real
  // newline, but its body only ever exercised lowercase `\n` — `c === 'n' || c === 'N'` ->
  // `c === 'n'` survived. Extended here to actually exercise the uppercase form too.
  it('unescapes both `\\n` (lowercase) and `\\N` (uppercase) to a real newline inside a value — B5', () => {
    const text = ['BEGIN:VCARD', 'FN:Sam Whitaker', 'ORG:Line one\\nLine two\\NLine three', 'END:VCARD'].join('\n')
    const result = parseVCard(text)
    expect(result.items[0].org).toBe('Line one\nLine two\nLine three')
  })

  // T3 review, B6: property NAME matching is case-insensitive (`.toUpperCase()` on the matched
  // name) — no existing fixture used a lowercase property name, so a mutant dropping the
  // `.toUpperCase()` call was invisible.
  it('matches property names case-insensitively — lowercase fn:/email:/bday: still parse (B6)', () => {
    const text = ['BEGIN:VCARD', 'fn:Sam Whitaker', 'email:sam@example.com', 'bday:1991-05-02', 'END:VCARD'].join('\n')
    const result = parseVCard(text)
    expect(result.items[0]).toEqual({
      name: 'Sam Whitaker', bday: '1991-05-02', city: '', country: '', addr: '',
      email: 'sam@example.com', phone: '', org: '',
    })
  })

  // T3 review, B7: `unfold` continues a line beginning with EITHER a space OR a tab — only the
  // space case had a fixture.
  it('unfolds a continuation line beginning with a TAB, not just a space (B7)', () => {
    const text = ['BEGIN:VCARD', 'FN:Sam Whit', '\taker', 'END:VCARD'].join('\r\n')
    const result = parseVCard(text)
    expect(result.items[0].name).toBe('Sam Whitaker')
  })

  // T3 review, B9(b): `fn?.trim() ?? ''` — no fixture used an FN with surrounding whitespace, so
  // a mutant dropping `.trim()` (`fn ?? ''`) was invisible.
  it('trims surrounding whitespace from FN before using it as the name (B9b)', () => {
    const text = ['BEGIN:VCARD', 'FN:  Sam Whitaker  ', 'END:VCARD'].join('\n')
    const result = parseVCard(text)
    expect(result.items[0].name).toBe('Sam Whitaker')
  })

  // T3 review, B9(c): `rawLine.trim().toUpperCase()` inside `splitBlocks` — no fixture put
  // whitespace around a BEGIN:VCARD/END:VCARD line, so a mutant dropping `.trim()` was
  // invisible. Trailing whitespace only (leading whitespace on a non-first line would instead
  // be consumed by `unfold`'s own continuation rule, which is a different code path).
  it('recognises BEGIN:VCARD/END:VCARD even with trailing whitespace on the tag line (B9c)', () => {
    const text = ['BEGIN:VCARD ', 'FN:Sam Whitaker', 'END:VCARD '].join('\n')
    const result = parseVCard(text)
    expect(result.items).toEqual([{ name: 'Sam Whitaker', bday: '', city: '', country: '', addr: '', email: '', phone: '', org: '' }])
    expect(result.warnings).toEqual([])
  })

  // T3 review, A3: two different cards must not both be reported as "vCard entry 1" — the
  // dangling first card and the second (successfully closed but nameless) card used to collide
  // because the caller numbered closed blocks by INDEX among themselves rather than by their own
  // BEGIN ordinal.
  it('numbers a warning by the card\'s own BEGIN ordinal, not by its index among CLOSED cards — a dangling card before it must not cause two different cards to both be "entry 1" (A3)', () => {
    const text = ['BEGIN:VCARD', 'FN:Dangling', 'BEGIN:VCARD', 'BDAY:1991-05-02', 'END:VCARD'].join('\n')
    const result = parseVCard(text)
    expect(result.warnings).toEqual([
      'vCard entry 1 has BEGIN:VCARD with no matching END:VCARD — skipped',
      'vCard entry 2 has no FN or N — skipped',
    ])
  })
})

// M14 T3 (D-M14-27, D-M14-23): parseICal — VEVENT text -> ParseResult<IncomingEvent>.
describe('parseICal', () => {
  it('returns empty items and empty warnings for the empty string', () => {
    expect(parseICal('')).toEqual({ items: [], warnings: [] })
  })

  it('parses SUMMARY (firstName/title split on EM DASH separator) and DTSTART date part — FIXTURE: decoy event first, assertion targets the SECOND (non-first) event', () => {
    const text = [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'SUMMARY:Ada — Decoy event',
      'DTSTART;VALUE=DATE:20260101',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'SUMMARY:Lena — Gallery opening',
      'DTSTART;VALUE=DATE:20260910',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\n')
    const result = parseICal(text)
    expect(result.warnings).toEqual([])
    expect(result.items).toHaveLength(2)
    const expected: IncomingEvent = { firstName: 'Lena', title: 'Gallery opening', date: '2026-09-10' }
    expect(result.items[1]).toEqual(expected)
  })

  it('warns and skips a VEVENT with no SUMMARY property at all', () => {
    const text = ['BEGIN:VEVENT', 'DTSTART;VALUE=DATE:20260910', 'END:VEVENT'].join('\n')
    const result = parseICal(text)
    expect(result.items).toEqual([])
    expect(result.warnings).toEqual(['iCal event 1 has no SUMMARY — skipped'])
  })

  it('warns and skips a SUMMARY with no " — " separator, while a valid event elsewhere in the file still parses — FIXTURE: decoy valid event AFTER the malformed one', () => {
    const text = [
      'BEGIN:VEVENT', 'SUMMARY:Team offsite', 'DTSTART;VALUE=DATE:20260920', 'END:VEVENT',
      'BEGIN:VEVENT', 'SUMMARY:Dario — Studio visit', 'DTSTART;VALUE=DATE:20260915', 'END:VEVENT',
    ].join('\n')
    const result = parseICal(text)
    expect(result.items).toEqual([{ firstName: 'Dario', title: 'Studio visit', date: '2026-09-15' }])
    expect(result.warnings).toEqual(['iCal event 1 SUMMARY "Team offsite" has no " — " separator — skipped'])
  })

  it('splits SUMMARY on the FIRST " — " occurrence when the title itself contains the separator', () => {
    const text = ['BEGIN:VEVENT', 'SUMMARY:Lena — Gallery opening — reception', 'DTSTART;VALUE=DATE:20260910', 'END:VEVENT'].join('\n')
    const result = parseICal(text)
    expect(result.items[0]).toEqual({ firstName: 'Lena', title: 'Gallery opening — reception', date: '2026-09-10' })
  })

  it('warns and skips a SUMMARY whose first-name half is empty', () => {
    const text = ['BEGIN:VEVENT', 'SUMMARY: — Gallery opening', 'DTSTART;VALUE=DATE:20260910', 'END:VEVENT'].join('\n')
    const result = parseICal(text)
    expect(result.items).toEqual([])
    expect(result.warnings).toEqual(['iCal event 1 SUMMARY "— Gallery opening" has an empty half — skipped'])
  })

  it('warns and skips a SUMMARY whose title half is empty', () => {
    const text = ['BEGIN:VEVENT', 'SUMMARY:Lena — ', 'DTSTART;VALUE=DATE:20260910', 'END:VEVENT'].join('\n')
    const result = parseICal(text)
    expect(result.items).toEqual([])
    expect(result.warnings).toEqual(['iCal event 1 SUMMARY "Lena —" has an empty half — skipped'])
  })

  it('accepts a DTSTART datetime form (YYYYMMDDTHHMMSSZ), taking only the date part — the time must not leak into date', () => {
    const text = ['BEGIN:VEVENT', 'SUMMARY:Lena — Gallery opening', 'DTSTART:20260910T183000Z', 'END:VEVENT'].join('\n')
    const result = parseICal(text)
    expect(result.items[0].date).toBe('2026-09-10')
  })

  it('accepts a DTSTART datetime form with no trailing Z', () => {
    const text = ['BEGIN:VEVENT', 'SUMMARY:Lena — Gallery opening', 'DTSTART:20260910T183000', 'END:VEVENT'].join('\n')
    const result = parseICal(text)
    expect(result.items[0].date).toBe('2026-09-10')
  })

  it('warns and skips an event with a missing DTSTART', () => {
    const text = ['BEGIN:VEVENT', 'SUMMARY:Lena — Gallery opening', 'END:VEVENT'].join('\n')
    const result = parseICal(text)
    expect(result.items).toEqual([])
    expect(result.warnings).toEqual(['iCal event 1 (Lena — Gallery opening) has no DTSTART — skipped'])
  })

  it('warns and skips an event whose DTSTART has an out-of-range day even though it matches the YYYYMMDD shape', () => {
    const text = ['BEGIN:VEVENT', 'SUMMARY:Lena — Gallery opening', 'DTSTART;VALUE=DATE:20260932', 'END:VEVENT'].join('\n')
    const result = parseICal(text)
    expect(result.items).toEqual([])
    expect(result.warnings).toEqual(['iCal event 1 (Lena — Gallery opening) DTSTART "20260932" is not a recognised date — skipped'])
  })

  it('warns and skips an event with an unparseable DTSTART', () => {
    const text = ['BEGIN:VEVENT', 'SUMMARY:Lena — Gallery opening', 'DTSTART:not-a-date', 'END:VEVENT'].join('\n')
    const result = parseICal(text)
    expect(result.items).toEqual([])
    expect(result.warnings).toEqual(['iCal event 1 (Lena — Gallery opening) DTSTART "not-a-date" is not a recognised date — skipped'])
  })

  it('keeps the first of a duplicate SUMMARY within one VEVENT, silently', () => {
    const text = ['BEGIN:VEVENT', 'SUMMARY:Lena — Gallery opening', 'SUMMARY:Ignored — Second', 'DTSTART;VALUE=DATE:20260910', 'END:VEVENT'].join('\n')
    const result = parseICal(text)
    expect(result.items[0]).toEqual({ firstName: 'Lena', title: 'Gallery opening', date: '2026-09-10' })
    expect(result.warnings).toEqual([])
  })

  it('keeps the first of a duplicate DTSTART within one VEVENT, silently', () => {
    const text = ['BEGIN:VEVENT', 'SUMMARY:Lena — Gallery opening', 'DTSTART;VALUE=DATE:20260910', 'DTSTART;VALUE=DATE:20261225', 'END:VEVENT'].join('\n')
    const result = parseICal(text)
    expect(result.items[0].date).toBe('2026-09-10')
    expect(result.warnings).toEqual([])
  })

  it('ignores RRULE silently — a recurring flag never becomes a warning or a field', () => {
    const text = ['BEGIN:VEVENT', 'SUMMARY:Lena — Gallery opening', 'DTSTART;VALUE=DATE:20260910', 'RRULE:FREQ=YEARLY', 'END:VEVENT'].join('\n')
    const result = parseICal(text)
    expect(result.items[0]).toEqual({ firstName: 'Lena', title: 'Gallery opening', date: '2026-09-10' })
    expect(result.warnings).toEqual([])
  })

  it('warns and skips a VEVENT whose BEGIN:VEVENT has no matching END:VEVENT', () => {
    const text = ['BEGIN:VEVENT', 'SUMMARY:Lena — Gallery opening', 'DTSTART;VALUE=DATE:20260910'].join('\n')
    const result = parseICal(text)
    expect(result.items).toEqual([])
    expect(result.warnings).toEqual(['iCal event 1 has BEGIN:VEVENT with no matching END:VEVENT — skipped'])
  })

  it('unescapes a comma in SUMMARY (icsEscape\'s own escaping) so an export/import round-trip through a title containing a comma is closed', () => {
    const text = ['BEGIN:VEVENT', 'SUMMARY:Lena — Coffee\\, then a walk', 'DTSTART;VALUE=DATE:20260910', 'END:VEVENT'].join('\n')
    const result = parseICal(text)
    expect(result.items[0].title).toBe('Coffee, then a walk')
  })

  it('parses the real sample file (public/samples/events-sample.ics) — three VEVENTs, Team offsite has no separator and warns while the other two parse', () => {
    const raw = readFileSync(join(__dirname, '..', '..', 'public', 'samples', 'events-sample.ics'), 'utf-8')
    const result = parseICal(raw)
    expect(result.items).toEqual([
      { firstName: 'Lena', title: 'Gallery opening', date: '2026-09-10' },
      { firstName: 'Dario', title: 'Studio visit', date: '2026-09-15' },
    ])
    expect(result.warnings).toEqual(['iCal event 3 SUMMARY "Team offsite" has no " — " separator — skipped'])
  })

  // T3 review, A1: `firstName`/`title` are file-derived (the two SUMMARY halves), so a warning
  // that names the event must truncate/escape them exactly like every other file-derived
  // fragment — not just the raw SUMMARY string in the separator/empty-half warnings.
  it('truncates a huge firstName/title pair inside a "no DTSTART" warning, not just the DTSTART value itself (A1)', () => {
    const longTitle = 'T'.repeat(120)
    const text = ['BEGIN:VEVENT', `SUMMARY:Lena — ${longTitle}`, 'END:VEVENT'].join('\n')
    const result = parseICal(text)
    expect(result.items).toEqual([])
    expect(result.warnings).toEqual([`iCal event 1 (Lena — ${'T'.repeat(60)}…) has no DTSTART — skipped`])
  })

  // T3 review, B4: `DTSTART`'s year/month/day range check shares `normalizeYMD` with BDAY — the
  // same "lower bound never tested" gap applies here (D-M14-27 explicitly calls out
  // `DTSTART:20260900` as the regression case).
  it('warns and skips an event whose DTSTART month is 00 (below range, not just above it) — B4', () => {
    const text = ['BEGIN:VEVENT', 'SUMMARY:Lena — Gallery opening', 'DTSTART;VALUE=DATE:20260015', 'END:VEVENT'].join('\n')
    const result = parseICal(text)
    expect(result.items).toEqual([])
    expect(result.warnings).toEqual(['iCal event 1 (Lena — Gallery opening) DTSTART "20260015" is not a recognised date — skipped'])
  })

  it('warns and skips an event whose DTSTART day is 00 (below range, not just above it) — B4', () => {
    const text = ['BEGIN:VEVENT', 'SUMMARY:Lena — Gallery opening', 'DTSTART;VALUE=DATE:20260900', 'END:VEVENT'].join('\n')
    const result = parseICal(text)
    expect(result.items).toEqual([])
    expect(result.warnings).toEqual(['iCal event 1 (Lena — Gallery opening) DTSTART "20260900" is not a recognised date — skipped'])
  })

  // T3 review, B9(a): `.trim()` on both `firstName` and `title` — every existing SUMMARY
  // fixture already had its halves naturally trimmed by the separator itself, so a mutant
  // dropping either `.trim()` call was invisible. Extra whitespace BEYOND the separator here
  // forces both trims to matter.
  it('trims extra whitespace around the SUMMARY halves beyond the separator itself (B9a)', () => {
    const text = ['BEGIN:VEVENT', 'SUMMARY: Lena —  Gallery opening ', 'DTSTART;VALUE=DATE:20260910', 'END:VEVENT'].join('\n')
    const result = parseICal(text)
    expect(result.items[0]).toEqual({ firstName: 'Lena', title: 'Gallery opening', date: '2026-09-10' })
  })

  // T3 review, A3: the same BEGIN-ordinal numbering fix as the vCard arm (see the identical
  // vCard test for the full rationale).
  it('numbers a warning by the event\'s own BEGIN ordinal, not by its index among CLOSED events (A3)', () => {
    const text = ['BEGIN:VEVENT', 'SUMMARY:Dangling — Event', 'BEGIN:VEVENT', 'SUMMARY:Team offsite', 'DTSTART;VALUE=DATE:20260920', 'END:VEVENT'].join('\n')
    const result = parseICal(text)
    expect(result.warnings).toEqual([
      'iCal event 1 has BEGIN:VEVENT with no matching END:VEVENT — skipped',
      'iCal event 2 SUMMARY "Team offsite" has no " — " separator — skipped',
    ])
  })
})

// M14 T3b (D-M14-27, D-M14-24, D-M14-28): parseVaultJson is now a THIN ADAPTER over the shipped
// `importTemplates` (src/domain/sectionTemplates.ts). The T3 review found `importTemplates`
// already lived in the repo — shipped, unit-tested, and wired live to `SectionShareModal`'s M3
// paste flow — so T3's own from-scratch JSON validation was a SECOND implementation of the same
// user operation ("import section templates from JSON"), with materially different answers on
// eight inputs. Ruled (D-M14-28): `importTemplates` is the one owner; `parseVaultJson` maps its
// `ImportResult` into `ParseResult<SectionTemplate>` and performs no validation of its own — every
// divergence is resolved by DELETING T3's version, not by reconciling the two.
//
// Every test below that pins a divergent-input outcome derives its expectation by calling the
// REAL `importTemplates`, not by re-stating the rule as a hand-typed literal — a literal proves
// only that the test author remembered the rule, not that the two functions actually agree (the
// exact failure mode that let T3 and `importTemplates` drift apart in the first place).
describe('parseVaultJson', () => {
  // The D-M14-28 message mapping, applied ONCE here so every test below builds its own
  // expectation from it rather than re-deriving the rule per test: `ok === false` -> `message` is
  // the ONLY user-facing signal, so it is PREPENDED to `warnings`; `ok === true` -> `message` is a
  // success line ("✓ Imported N section(s)…"), not a warning, so it is DROPPED (T7 renders success
  // from the item count, and a ✓ sentence sitting in a warnings list would be a false alarm).
  function expectedFromImportTemplates(text: string): { items: SectionTemplate[]; warnings: string[] } {
    const r = importTemplates(text)
    return { items: r.templates, warnings: r.ok ? r.warnings : [r.message, ...r.warnings] }
  }

  it('returns empty items and the invalid-JSON message as its sole warning (ok:false — message PREPENDED)', () => {
    const result = parseVaultJson('{not json')
    expect(result).toEqual(expectedFromImportTemplates('{not json'))
    expect(result.items).toEqual([])
    expect(result.warnings).toHaveLength(1)
    expect(result.warnings[0].startsWith('⚠ Invalid JSON — ')).toBe(true)
  })

  // REQUIRED CANARY (D-M14-28 wave 27 ruling, N3/S1): `.message` — which becomes `warnings[0]`
  // here on failure — is deliberately NOT length-truncated any more (see sectionTemplates.ts,
  // `importTemplates`'s invalid-JSON branch); it relies instead on V8 keeping its OWN parse-error
  // snippet short. That is a claim about a RUNTIME, and this spec has already been wrong about a
  // V8 claim once (wave 26 said "~10 characters"; measured reality was 67-84). So rather than
  // trust the claim silently, this test feeds a huge malformed payload and pins a ceiling on the
  // resulting warning's length. Ceiling: 200 — comfortably above every measured ordinary-file V8
  // message (67-84 chars) plus the 17-char "⚠ Invalid JSON — " prefix, with headroom for larger
  // position/line/column numbers on bigger files, but far below what an UNBOUNDED echo of a
  // megabyte-scale payload would produce. If a future V8 stops bounding its own snippet, this
  // fires instead of the hole reopening silently.
  it('CANARY: warnings[0] for a huge malformed JSON payload stays under a stated ceiling, because "V8 bounds its own snippet" is a runtime claim this spec has been wrong about before', () => {
    const hugePayload = '[' + 'z'.repeat(1_000_000)
    const result = parseVaultJson(hugePayload)
    expect(result.warnings).toHaveLength(1)
    expect(result.warnings[0].startsWith('⚠ Invalid JSON — ')).toBe(true)
    expect(result.warnings[0].length).toBeLessThan(200)
  })

  it('drops the ok:true success message from warnings — a clean import returns items with zero warnings', () => {
    const text = JSON.stringify({ title: 'Solo', inputs: [{ label: 'X', type: 'text' }] })
    const result = parseVaultJson(text)
    expect(result).toEqual(expectedFromImportTemplates(text))
    expect(result.items).toHaveLength(1)
    // If the adapter forgot to drop the message on ok:true, this would contain the ✓ sentence.
    expect(result.warnings).toEqual([])
  })

  it('drops the ok:true success message even when a real per-item warning survives alongside it — FIXTURE: two templates, decoy first, the real warning targets the SECOND (non-first)', () => {
    const text = JSON.stringify([
      { title: 'Decoy', inputs: [{ label: 'X', type: 'text' }] },
      { title: 'Real', inputs: [{ label: 'Y', type: 'wibble' }] },
    ])
    const result = parseVaultJson(text)
    expect(result).toEqual(expectedFromImportTemplates(text))
    expect(result.items).toHaveLength(2)
    expect(result.items[1].inputs[0].type).toBe('text')
    // The unknown-type coercion warning survives; the ✓ success message does not.
    expect(result.warnings).toEqual(['Unknown input type "wibble" in "Real" (input 1) — imported as Text.'])
  })

  it('prepends the ok:false message ahead of real per-item warnings — FIXTURE: message at index 0, a non-first real warning behind it', () => {
    const text = JSON.stringify([
      { title: 'AllBad', inputs: [42, 'nope'] },
      { title: 'AlsoBad', inputs: [] },
    ])
    const result = parseVaultJson(text)
    expect(result).toEqual(expectedFromImportTemplates(text))
    expect(result.items).toEqual([])
    expect(result.warnings[0]).toBe('⚠ No valid section definitions found.')
    expect(result.warnings.length).toBeGreaterThan(1)
    expect(result.warnings).toContain('Skipped "AlsoBad" — it has no inputs (candidate 2).')
  })

  // The eight table rows from D-M14-28 (the review's own numbering) — each derives its
  // expectation by calling the REAL `importTemplates`, proving parity with the shipped behaviour
  // rather than with a hand-copied restatement of it.

  it('row 1 — accepts a bare object AND a { templates: [...] } wrapper (T3 used to reject the bare object as "not a list")', () => {
    const bareObject = JSON.stringify({ title: 'Bare', inputs: [{ label: 'X', type: 'text' }] })
    const wrapped = JSON.stringify({ templates: [{ title: 'Wrapped', inputs: [{ label: 'X', type: 'text' }] }] })
    for (const text of [bareObject, wrapped]) {
      expect(parseVaultJson(text)).toEqual(expectedFromImportTemplates(text))
      expect(parseVaultJson(text).items).toHaveLength(1)
    }
  })

  it('row 2 — an absent or blank title becomes "Untitled" and the template is IMPORTED (T3 used to skip it) — this is the kill test for the "reintroduced validation" mutant', () => {
    const absent = JSON.stringify([{ inputs: [{ label: 'X', type: 'text' }] }])
    const blank = JSON.stringify([{ title: '   ', inputs: [{ label: 'X', type: 'text' }] }])
    for (const text of [absent, blank]) {
      const result = parseVaultJson(text)
      expect(result).toEqual(expectedFromImportTemplates(text))
      expect(result.items).toEqual([{ title: 'Untitled', description: '', sensitive: false, inputs: [{ label: 'X', type: 'text' }] }])
    }
  })

  it('row 3 — a `desc` key is accepted as the description (T3 used to ignore it, defaulting to \'\')', () => {
    const text = JSON.stringify({ title: 'T', desc: 'via desc', inputs: [{ label: 'X', type: 'text' }] })
    const result = parseVaultJson(text)
    expect(result).toEqual(expectedFromImportTemplates(text))
    expect(result.items[0].description).toBe('via desc')
  })

  it('row 4 — a truthy non-boolean `sensitive` is `!!`-coerced to true (T3 used to ignore it, defaulting to false)', () => {
    const text = JSON.stringify({ title: 'T', sensitive: 'yes', inputs: [{ label: 'X', type: 'text' }] })
    const result = parseVaultJson(text)
    expect(result).toEqual(expectedFromImportTemplates(text))
    expect(result.items[0].sensitive).toBe(true)
  })

  it('row 5 — an absent or blank label becomes "Input" and the input is KEPT (T3 used to drop it)', () => {
    const absent = JSON.stringify({ title: 'T', inputs: [{ type: 'text' }] })
    const blank = JSON.stringify({ title: 'T', inputs: [{ label: '  ', type: 'text' }] })
    for (const text of [absent, blank]) {
      const result = parseVaultJson(text)
      expect(result).toEqual(expectedFromImportTemplates(text))
      expect(result.items[0].inputs).toEqual([{ label: 'Input', type: 'text' }])
    }
  })

  it('row 6 — non-array `inputs` degrades to zero inputs, and the whole template is then skipped for HAVING none (T3 warned "non-array inputs" directly; importTemplates never distinguishes the two shapes)', () => {
    const text = JSON.stringify({ title: 'Bad Inputs', inputs: 'not-an-array' })
    const result = parseVaultJson(text)
    expect(result).toEqual(expectedFromImportTemplates(text))
    expect(result.items).toEqual([])
    expect(result.warnings).toContain('Skipped "Bad Inputs" — it has no inputs (candidate 1).')
  })

  it('row 7 — a template with zero valid inputs is SKIPPED (T3 used to keep it with inputs: [])', () => {
    const text = JSON.stringify({ title: 'Empty', inputs: [] })
    const result = parseVaultJson(text)
    expect(result).toEqual(expectedFromImportTemplates(text))
    expect(result.items).toEqual([])
    expect(result.warnings).toContain('Skipped "Empty" — it has no inputs (candidate 1).')
  })

  it('row 8 — a `choice` input\'s non-string options are FILTERED, the rest kept (T3 used to discard the whole array with a warning)', () => {
    const text = JSON.stringify({ title: 'T', inputs: [{ label: 'Size', type: 'choice', options: ['S', 42, 'M', null] }] })
    const result = parseVaultJson(text)
    expect(result).toEqual(expectedFromImportTemplates(text))
    expect(result.items[0].inputs[0]).toEqual({ label: 'Size', type: 'choice', options: ['S', 'M'] })
  })

  it('parses the real sample file (public/samples/sections-sample.json) — three well-formed templates, matching importTemplates exactly', () => {
    const raw = readFileSync(join(__dirname, '..', '..', 'public', 'samples', 'sections-sample.json'), 'utf-8')
    const result = parseVaultJson(raw)
    expect(result).toEqual(expectedFromImportTemplates(raw))
    expect(result.warnings).toEqual([])
    expect(result.items).toHaveLength(3)

    const travel = result.items[0]
    expect(travel.title).toBe('Travel Plans')
    expect(travel.inputs.map((i) => i.type)).toEqual(['text', 'date', 'rdate'])

    const spots = result.items[2]
    expect(spots.title).toBe('Favorite Spots')
    expect(spots.inputs[0]).toEqual({ label: 'Spot type', type: 'choice', options: ['Cafe', 'Park', 'Restaurant'] })
  })

  // The twelve TemplateInputType strings, all in one table-driven pass, matched against
  // `importTemplates` directly — this is the fixture that would break if the compile-checked
  // table (now living in `sectionTemplates.ts`, D-M14-28) silently dropped or renamed a member
  // (in particular 'rdate', the twelfth string `InputType`'s eleven do NOT have, per the T0
  // review's "eleven vs twelve" correction).
  it('carries all twelve TemplateInputType strings through unmodified, matching importTemplates', () => {
    const types: TemplateInputType[] = [
      'text', 'tags', 'bullets', 'fields', 'number',
      'date', 'rdate', 'choice', 'toggle', 'rating', 'link', 'location',
    ]
    const text = JSON.stringify({
      title: 'All Types',
      // 'choice' needs a valid `options` array or its own missing-options warning fires — every
      // OTHER type ignores `options` entirely, so passing it uniformly does not change their
      // expected warning-free outcome.
      inputs: types.map((type, i) => ({ label: `Field ${i}`, type, options: ['a', 'b'] })),
    })
    const result = parseVaultJson(text)
    expect(result).toEqual(expectedFromImportTemplates(text))
    expect(result.warnings).toEqual([])
    expect(result.items[0].inputs.map((i) => i.type)).toEqual(types)
  })
})

// M14 T3 (D-M14-27): "NO INPUT MAY THROW" — the mirror of D-M14-26's export invariant, in the
// other direction. These three functions take arbitrary user-supplied file bytes, so no input,
// however malformed/truncated/enormous/wrongly-typed, may throw.
//
// The oracle is a DERIVED fixture (D-M14-27, the C15/B14 lesson), not an enumerated one:
// generated mechanically from the three real sample files rather than hand-picked. A hand-listed
// set of five nasty strings is "an enumeration wearing an invariant's clothes" — it proves the
// parser survives the cases someone thought of, not the class the invariant actually claims.
//
// T3 review, B1 — truncation ALONE is structurally incapable of proving this invariant.
// D-M14-27's own dangling-BEGIN rule means every PREFIX of a .vcf/.ics ends in an unterminated
// block, which the parser is REQUIRED to discard whole — so no truncation ever feeds a
// truncated PROPERTY LINE to the per-property builders. Measured on the truncation-only corpus
// this replaces: 320 derived inputs x 3 parsers produced FOUR distinct warnings total ("dangling
// BEGIN" / "not JSON"), and exactly ONE of the 320 ever reached JSON per-element validation.
//
// So this corpus is BLOCK-STRUCTURE-PRESERVING MUTATION: every generator below corrupts bytes
// or lines INSIDE an otherwise-intact envelope, the class truncation can never reach. Truncation
// and cross-feeding are kept alongside it (D-M14-27: "they cost nothing").
describe('parseVCard / parseICal / parseVaultJson — NO INPUT MAY THROW (derived fixture)', () => {
  const SAMPLES_DIR = join(__dirname, '..', '..', 'public', 'samples')
  const vcfSample = readFileSync(join(SAMPLES_DIR, 'contacts-sample.vcf'), 'utf-8')
  const icsSample = readFileSync(join(SAMPLES_DIR, 'events-sample.ics'), 'utf-8')
  const jsonSample = readFileSync(join(SAMPLES_DIR, 'sections-sample.json'), 'utf-8')

  // 1. Truncation — kept per D-M14-27 ("they cost nothing"), even though ALONE it cannot reach
  // a corrupted property line (see the describe-level comment). Every prefix of every real
  // sample file, at every 7 bytes (a co-prime-ish step that lands mid-line, mid-property and
  // mid-multibyte-character rather than always on a line boundary).
  function truncations(text: string): { label: string; text: string }[] {
    const out: { label: string; text: string }[] = []
    for (let n = 0; n <= text.length; n += 7) out.push({ label: `truncated at ${n} bytes`, text: text.slice(0, n) })
    return out
  }

  // 2. LANDMARK mutation — delete / duplicate / replace at structurally-meaningful offsets per
  // line, varying the replacement character (D-M14-27, corrected 2026-08-07 after the T3
  // re-review, C8). This REPLACES a per-byte-offset sweep that measured 92% of the old corpus
  // (19 287 of 20 964 inputs) for 7 of 52 marginal parse-path signatures — about 2 750 tests per
  // marginal signature — because every replacement used the SAME character ('#'), so hundreds of
  // offsets inside an ordinary name were behaviourally one case. Unlike truncation this never
  // discards the closing END:.../]/} the parser requires, so a corrupted property line reaches
  // the per-property builders intact — the axis truncation is structurally incapable of crossing.
  //
  // Landmarks per line: byte 0, the offsets immediately around the property name/value colon
  // (colonIdx-1/colonIdx/colonIdx+1), every ';' (the structured-value separator vCard's ADR/N
  // use), every '\' (the escape character `unescapeValue`/`findUnescaped` count), and the last
  // byte — the positions this parser's own lexing logic branches on, not an arbitrary scan.
  const REPLACEMENT_CHARS = ['#', '\\', '"', ';', ':', '\n']

  function landmarkOffsets(line: string): number[] {
    if (line.length === 0) return []
    const offsets = new Set<number>()
    offsets.add(0)
    const colonIdx = line.indexOf(':')
    if (colonIdx !== -1) {
      if (colonIdx - 1 >= 0) offsets.add(colonIdx - 1)
      offsets.add(colonIdx)
      if (colonIdx + 1 < line.length) offsets.add(colonIdx + 1)
    }
    for (let i = 0; i < line.length; i++) {
      if (line[i] === ';' || line[i] === '\\') offsets.add(i)
    }
    offsets.add(line.length - 1)
    return [...offsets].filter((o) => o >= 0 && o < line.length).sort((a, b) => a - b)
  }

  // Two replace variants per offset, the replacement character derived POSITIONALLY from the
  // line index, the offset and the variant index `k` (B14, T3 final review) — NOT from a
  // module-scoped mutable cursor. The cursor version advanced across all three `landmarkMutations`
  // calls (vcf/ics/json), so which of the 6 characters landed at a given offset depended on the
  // EVALUATION ORDER of the three array spreads that build `derivedInputs` below — reordering
  // those three lines (a change any maintainer would read as cosmetic, since the corpus is a flat
  // array) silently changed the corpus, and no single offset ever saw more than 2 of the 6
  // characters regardless of order. A pure function of `(li, offset, k)` removes the ordering
  // dependency entirely: the SAME offset in the SAME line always gets the SAME two characters, no
  // matter which sample is mutated first or how many other calls preceded it. The `* 7`/`* 3`
  // multipliers (co-prime-ish with the 6-character modulus, like the truncation step above) keep
  // adjacent offsets from landing on the same character, and `k * 3` is enough stride to keep the
  // two variants at one offset different from each other (`(x) % 6 !== (x + 3) % 6` for every x).
  function positionalReplacementChar(li: number, offset: number, k: number): string {
    return REPLACEMENT_CHARS[(li * 7 + offset + k * 3) % REPLACEMENT_CHARS.length]
  }

  function landmarkMutations(text: string): { label: string; text: string }[] {
    const lines = text.split('\n')
    const out: { label: string; text: string }[] = []
    lines.forEach((line, li) => {
      const withLine = (mutatedLine: string) => lines.map((l, j) => (j === li ? mutatedLine : l)).join('\n')
      for (const offset of landmarkOffsets(line)) {
        out.push({ label: `landmark line ${li} offset ${offset} delete`, text: withLine(line.slice(0, offset) + line.slice(offset + 1)) })
        out.push({ label: `landmark line ${li} offset ${offset} duplicate`, text: withLine(line.slice(0, offset) + line[offset] + line.slice(offset)) })
        for (let k = 0; k < 2; k++) {
          const ch = positionalReplacementChar(li, offset, k)
          out.push({
            label: `landmark line ${li} offset ${offset} replace with ${JSON.stringify(ch)}`,
            text: withLine(`${line.slice(0, offset)}${ch}${line.slice(offset + 1)}`),
          })
        }
      }
    })
    return out
  }

  // 2b. TYPE-substitution axis for the JSON arm ONLY (C-B10, same wave as the landmark rewrite).
  // No single-character byte edit can synthesise a wrong JSON *value type* — nothing in
  // `landmarkMutations` above can turn `"inputs": [...]` into `"inputs": 5` or `"type": "text"`
  // into `"type": {"toString": 1}` — and the entire malformed-value space of the JSON arm is
  // type-shaped. That blind spot is not theoretical: A5 (`truncateForWarning(rec.type)` calling
  // bare `String()`) lived exactly there, and 21 289 green tests coexisted with the live
  // `TypeError` because nothing in the byte-mutation corpus ever produced a non-callable own
  // `toString`. Re-serializes the PARSED sample with each slot in turn — each template, each of
  // its keys, each input, each of its keys — replaced by each of the seven TYPE_SUBSTITUTES.
  const TYPE_SUBSTITUTES: unknown[] = [null, true, 0, '', [], {}, { toString: 1 }]

  function typeSubstitutions(jsonText: string): { label: string; text: string }[] {
    const parsed = JSON.parse(jsonText) as Record<string, unknown>[]
    const out: { label: string; text: string }[] = []

    parsed.forEach((template, ti) => {
      for (const value of TYPE_SUBSTITUTES) {
        const mutatedArray = parsed.map((t, j) => (j === ti ? value : t))
        out.push({ label: `type-sub: template ${ti} -> ${JSON.stringify(value)}`, text: JSON.stringify(mutatedArray) })
      }
      for (const key of Object.keys(template)) {
        for (const value of TYPE_SUBSTITUTES) {
          const mutatedTemplate = { ...template, [key]: value }
          const mutatedArray = parsed.map((t, j) => (j === ti ? mutatedTemplate : t))
          out.push({ label: `type-sub: template ${ti} key "${key}" -> ${JSON.stringify(value)}`, text: JSON.stringify(mutatedArray) })
        }
      }
      const inputs = Array.isArray(template.inputs) ? template.inputs as Record<string, unknown>[] : []
      inputs.forEach((input, ii) => {
        for (const value of TYPE_SUBSTITUTES) {
          const mutatedInputs = inputs.map((inp, k) => (k === ii ? value : inp))
          const mutatedTemplate = { ...template, inputs: mutatedInputs }
          const mutatedArray = parsed.map((t, j) => (j === ti ? mutatedTemplate : t))
          out.push({ label: `type-sub: template ${ti} input ${ii} -> ${JSON.stringify(value)}`, text: JSON.stringify(mutatedArray) })
        }
        for (const key of Object.keys(input)) {
          for (const value of TYPE_SUBSTITUTES) {
            const mutatedInput = { ...input, [key]: value }
            const mutatedInputs = inputs.map((inp, k) => (k === ii ? mutatedInput : inp))
            const mutatedTemplate = { ...template, inputs: mutatedInputs }
            const mutatedArray = parsed.map((t, j) => (j === ti ? mutatedTemplate : t))
            out.push({
              label: `type-sub: template ${ti} input ${ii} key "${key}" -> ${JSON.stringify(value)}`,
              text: JSON.stringify(mutatedArray),
            })
          }
        }
      })
    })
    return out
  }

  // 3. Targeted structural mutations (D-M14-27) — each keeps the BEGIN/END (or JSON) envelope
  // fully intact and corrupts exactly one line, value or character inside it.

  // Drops one whole property line at a time.
  function dropEachLine(text: string): { label: string; text: string }[] {
    const lines = text.split('\n')
    return lines.map((_line, i) => ({
      label: `drop line ${i}`,
      text: lines.filter((_l, j) => j !== i).join('\n'),
    }))
  }

  // Empties the VALUE of one property line at a time (everything after its first ':'), keeping
  // the property name and every other line intact. This is the mutation that reaches the
  // acceptance criterion below: emptying an ADR line's value drives `decomposeAdr`'s
  // `splitUnescaped` down to a single-element result — the short-ADR shape the criterion
  // mutation (`parts[2] ?? '' -> parts[2].valueOf()`) throws on.
  function emptyEachValue(text: string): { label: string; text: string }[] {
    const lines = text.split('\n')
    const out: { label: string; text: string }[] = []
    lines.forEach((line, i) => {
      const idx = line.indexOf(':')
      if (idx === -1) return
      const mutated = lines.map((l, j) => (j === i ? l.slice(0, idx + 1) : l))
      out.push({ label: `empty value on line ${i}`, text: mutated.join('\n') })
    })
    return out
  }

  // Swaps each unescaped ';' for a ':' — collides the structured-value separator with the
  // property name/value delimiter.
  function swapSemicolonsForColons(text: string): { label: string; text: string }[] {
    const out: { label: string; text: string }[] = []
    for (let i = 0; i < text.length; i++) {
      if (text[i] !== ';') continue
      out.push({ label: `; -> : at byte ${i}`, text: `${text.slice(0, i)}:${text.slice(i + 1)}` })
    }
    return out
  }

  // Inserts one stray backslash immediately after each property's ':' — the position that most
  // directly stresses `findUnescaped`/`unescapeValue`/`splitUnescaped`'s escape-counting.
  function insertStrayBackslashAfterColon(text: string): { label: string; text: string }[] {
    const lines = text.split('\n')
    const out: { label: string; text: string }[] = []
    lines.forEach((line, i) => {
      const idx = line.indexOf(':')
      if (idx === -1) return
      const mutatedLine = `${line.slice(0, idx + 1)}\\${line.slice(idx + 1)}`
      const mutated = lines.map((l, j) => (j === i ? mutatedLine : l))
      out.push({ label: `stray backslash after ':' on line ${i}`, text: mutated.join('\n') })
    })
    return out
  }

  // Drops one closing ']'/'}' INSIDE the JSON, never the outermost one at the tail — dropping
  // the outermost bracket is just another truncation-shaped mutation (an unterminated envelope),
  // exactly the class this corpus exists to get past.
  function dropInnerJsonBracket(text: string): { label: string; text: string }[] {
    let lastMeaningful = text.length - 1
    while (lastMeaningful >= 0 && /\s/.test(text[lastMeaningful])) lastMeaningful--
    const out: { label: string; text: string }[] = []
    for (let i = 0; i < lastMeaningful; i++) {
      if (text[i] !== ']' && text[i] !== '}') continue
      out.push({ label: `drop inner ${text[i]} at byte ${i}`, text: text.slice(0, i) + text.slice(i + 1) })
    }
    return out
  }

  // 4. Each parser fed the OTHER TWO formats' real sample files (cross-feeding) — a vCard
  // parser handed JSON, an iCal parser handed a vCard file, and so on.
  const crossFeeds: { label: string; text: string }[] = [
    { label: 'cross-feed: vcf sample', text: vcfSample },
    { label: 'cross-feed: ics sample', text: icsSample },
    { label: 'cross-feed: json sample', text: jsonSample },
  ]

  // 5. The universally-malformed inputs named in D-M14-27: empty string, a lone `BEGIN:` line,
  // a null byte, and a very long single line (D-M14-27 says "at least 100 000" — this test uses
  // 200,000 characters, long enough to exercise any accidental O(n^2) or stack-depth hazard
  // without making the suite slow).
  const universal: { label: string; text: string }[] = [
    { label: 'universal: empty string', text: '' },
    { label: 'universal: lone BEGIN:', text: 'BEGIN:' },
    { label: 'universal: null byte', text: '\0' },
    { label: 'universal: 200,000-char line', text: 'x'.repeat(200_000) },
  ]

  const derivedInputs: { label: string; text: string }[] = [
    ...truncations(vcfSample).map((d) => ({ label: `vcf ${d.label}`, text: d.text })),
    ...truncations(icsSample).map((d) => ({ label: `ics ${d.label}`, text: d.text })),
    ...truncations(jsonSample).map((d) => ({ label: `json ${d.label}`, text: d.text })),
    ...landmarkMutations(vcfSample).map((d) => ({ label: `vcf ${d.label}`, text: d.text })),
    ...landmarkMutations(icsSample).map((d) => ({ label: `ics ${d.label}`, text: d.text })),
    ...landmarkMutations(jsonSample).map((d) => ({ label: `json ${d.label}`, text: d.text })),
    ...typeSubstitutions(jsonSample).map((d) => ({ label: `json ${d.label}`, text: d.text })),
    ...dropEachLine(vcfSample).map((d) => ({ label: `vcf ${d.label}`, text: d.text })),
    ...dropEachLine(icsSample).map((d) => ({ label: `ics ${d.label}`, text: d.text })),
    ...dropEachLine(jsonSample).map((d) => ({ label: `json ${d.label}`, text: d.text })),
    ...emptyEachValue(vcfSample).map((d) => ({ label: `vcf ${d.label}`, text: d.text })),
    ...emptyEachValue(icsSample).map((d) => ({ label: `ics ${d.label}`, text: d.text })),
    ...swapSemicolonsForColons(vcfSample).map((d) => ({ label: `vcf ${d.label}`, text: d.text })),
    ...swapSemicolonsForColons(icsSample).map((d) => ({ label: `ics ${d.label}`, text: d.text })),
    ...insertStrayBackslashAfterColon(vcfSample).map((d) => ({ label: `vcf ${d.label}`, text: d.text })),
    ...insertStrayBackslashAfterColon(icsSample).map((d) => ({ label: `ics ${d.label}`, text: d.text })),
    ...dropInnerJsonBracket(jsonSample).map((d) => ({ label: `json ${d.label}`, text: d.text })),
    ...crossFeeds,
    ...universal,
  ]

  it.each(derivedInputs.map((d) => [d.label, d.text] as const))('parseVCard does not throw on: %s', (_label, text) => {
    expect(() => parseVCard(text)).not.toThrow()
  })

  it.each(derivedInputs.map((d) => [d.label, d.text] as const))('parseICal does not throw on: %s', (_label, text) => {
    expect(() => parseICal(text)).not.toThrow()
  })

  it.each(derivedInputs.map((d) => [d.label, d.text] as const))('parseVaultJson does not throw on: %s', (_label, text) => {
    expect(() => parseVaultJson(text)).not.toThrow()
  })

  // Non-string runtime values (T3 review, B8 — de-enumerated: the prior set of five hand-picked
  // JS primitives was "an enumeration wearing an invariant's clothes"). Added: a null-prototype
  // object (A2's exact regression — bare `String()` throws on it, "Cannot convert object to
  // primitive value") and an object whose `toString`/`Symbol.toPrimitive` are hostile and throw.
  // The declared `text: string` parameter is a TYPE annotation that erases at runtime (M14-N2
  // precedent) — a caller reached via an untyped file read or an `as unknown as string` cast can
  // still hand a parser any of these.
  const nonStringInputs: { label: string; value: unknown }[] = [
    { label: 'null', value: null },
    { label: 'undefined', value: undefined },
    { label: 'number 42', value: 42 },
    { label: 'plain object {}', value: {} },
    { label: 'array []', value: [] },
    { label: 'null-prototype object (Object.create(null))', value: Object.create(null) },
    {
      label: 'object with a hostile toString/Symbol.toPrimitive',
      value: {
        toString() { throw new Error('hostile toString') },
        [Symbol.toPrimitive]() { throw new Error('hostile toPrimitive') },
      },
    },
  ]

  it.each(nonStringInputs)('parseVCard does not throw on a non-string runtime value: $label', ({ value }) => {
    expect(() => parseVCard(value as unknown as string)).not.toThrow()
  })

  it.each(nonStringInputs)('parseICal does not throw on a non-string runtime value: $label', ({ value }) => {
    expect(() => parseICal(value as unknown as string)).not.toThrow()
  })

  it.each(nonStringInputs)('parseVaultJson does not throw on a non-string runtime value: $label', ({ value }) => {
    expect(() => parseVaultJson(value as unknown as string)).not.toThrow()
  })
})

// ============================================================================================
// M14 T4 (D-M14-9…13): planImport — the whole D11 merge. Every rule below is proven by a
// guard-breaking mutation applied by hand during implementation (see the T4 report for the
// mutant table), not by coverage alone — src/domain/** is 100%-gated, and that gate has shipped
// passing suites with surviving mutants before on this branch.
// ============================================================================================

function incomingContactFx(overrides: Partial<IncomingContact> = {}): IncomingContact {
  return {
    name: 'Contact Zero', bday: '', city: '', country: '', addr: '',
    email: '', phone: '', org: '', ...overrides,
  }
}

function incomingEventFx(overrides: Partial<IncomingEvent> = {}): IncomingEvent {
  return { firstName: 'First', title: 'Title', date: '2026-01-01', ...overrides }
}

function eventDocFx(overrides: Partial<EventDoc> = {}): EventDoc {
  return {
    $id: 'ev0', personId: 'p0', title: 'Event', date: '2026-01-01',
    updatedAt: '2026-01-01T12:00:00.000Z', ...overrides,
  }
}

function importVaultFx(overrides: Partial<ImportVault> = {}): ImportVault {
  return { people: [], circles: [], sections: [], events: [], ...overrides }
}

// ---------------------------------------------------------------------------------------------
// D-M14-9 — the matching predicate
// ---------------------------------------------------------------------------------------------

describe('planImport — matching (D-M14-9)', () => {
  it('matches by normalized name (trim + collapse + case-fold) with both bdays empty — FIXTURE: decoy person first, target at index 1 (D-M13-16 shape 1); a differing city forces a real merge, not a coincidental "nothing to import"', () => {
    const decoy = personFx({ $id: 'decoy', name: 'Someone Else', bday: '', city: 'Vienna' })
    const target = personFx({ $id: 'target', name: 'Sam Whitaker', bday: '', city: 'Vienna' })
    const vault = importVaultFx({ people: [decoy, target] })
    const incoming = incomingContactFx({ name: '  sam   WHITAKER  ', bday: '', city: 'Berlin' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    expect(plan.rows[0].kind).toBe('merge')
    expect(plan.rows[0].personId).toBe('target')
  })

  // N11 (wave 34 review): every prior fixture has AT MOST ONE inner multi-space run, so dropping
  // normName's `/g` flag (`replace(/\s+/, ' ')`, which collapses only the FIRST run) survives.
  // D-M14-9's rule is "collapse inner whitespace" as a CLASS, not "collapse the first run found".
  // FIXTURE: the incoming name has TWO separate multi-space runs.
  it("normName collapses EVERY inner whitespace run, not just the first — FIXTURE: incoming name has TWO separate multi-space runs ('Mary  Jane   Watson') (kills a dropped /g flag)", () => {
    const person = personFx({ $id: 'p1', name: 'Mary Jane Watson', bday: '', city: 'Vienna' })
    const vault = importVaultFx({ people: [person] })
    const incoming = incomingContactFx({ name: 'Mary  Jane   Watson', bday: '', city: 'Berlin' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    expect(plan.rows[0].kind).toBe('merge')
    expect(plan.rows[0].personId).toBe('p1')
  })

  // D-M14-30(e) (whole-branch review F7): `candidatesFor` deliberately INCLUDES archived people —
  // archiving is a reversible DISPLAY state, so excluding them would plan a duplicate person the
  // first time an archived person's contact is re-imported. Fixture: an ARCHIVED person is the
  // ONLY candidate (a non-archived decoy with a DIFFERENT name is present so this cannot pass by
  // matching the wrong person), and the incoming contact carries a genuinely new field so the row
  // is a real MERGE, not "nothing to import".
  it('an ARCHIVED person still matches and MERGES — archived people are candidates, not excluded (D-M14-30(e))', () => {
    const decoy = personFx({ $id: 'decoy', name: 'Someone Else', bday: '' })
    const archived = personFx({ $id: 'p-archived', name: 'Priya Nair', bday: '', archived: true })
    // A real "New People" circle so a WRONGLY-excluded archived person falls through to the
    // CREATE branch cleanly (asserted below as a `kind` mismatch), rather than an unrelated
    // `resolveNewPeopleCircleId` crash on an empty circles array masking THIS test's own oracle.
    const vault = importVaultFx({
      people: [decoy, archived], circles: [circleFx({ $id: 'c0', name: 'New People', order: 0 })],
    })
    const incoming = incomingContactFx({ name: 'Priya Nair', bday: '1990-03-14' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    expect(plan.rows[0].kind).toBe('merge')
    expect(plan.rows[0].personId).toBe('p-archived')
    expect(plan.rows[0].fills).toEqual([{ field: 'bday', value: '1990-03-14' }])
  })

  it('matches when the EXISTING bday is empty and the incoming bday is non-empty (Sam Whitaker direction) — the bday itself is the fill that proves a real merge', () => {
    const person = personFx({ $id: 'p1', name: 'Sam Whitaker', bday: '' })
    const vault = importVaultFx({ people: [person] })
    const incoming = incomingContactFx({ name: 'Sam Whitaker', bday: '1991-05-02' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    expect(plan.rows[0].kind).toBe('merge')
    expect(plan.rows[0].personId).toBe('p1')
    expect(plan.rows[0].fills).toEqual([{ field: 'bday', value: '1991-05-02' }])
  })

  it('matches when the INCOMING bday is empty and the existing bday is non-empty (the reverse direction — the other half of "either side empty") — FIXTURE: a differing city forces a real merge', () => {
    const person = personFx({ $id: 'p1', name: 'Sam Whitaker', bday: '1991-05-02', city: 'Vienna' })
    const vault = importVaultFx({ people: [person] })
    const incoming = incomingContactFx({ name: 'Sam Whitaker', bday: '', city: 'Berlin' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    expect(plan.rows[0].kind).toBe('merge')
    expect(plan.rows[0].personId).toBe('p1')
  })

  it('does NOT match when both bdays are non-empty and DIFFER, even though the name matches — kills a deleted birthday-compatibility clause', () => {
    const person = personFx({ $id: 'p1', name: 'Sam Whitaker', bday: '1991-05-02' })
    const vault = importVaultFx({ people: [person], circles: [circleFx({ $id: 'c0', name: 'New People', order: 0 })] })
    const incoming = incomingContactFx({ name: 'Sam Whitaker', bday: '1970-01-01' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    expect(plan.rows[0].kind).toBe('create')
  })

  it('matches when both bdays are non-empty and EQUAL — FIXTURE: a differing city forces a real merge, not a coincidental "nothing to import"', () => {
    const person = personFx({ $id: 'p1', name: 'Sam Whitaker', bday: '1991-05-02', city: 'Vienna' })
    const vault = importVaultFx({ people: [person] })
    const incoming = incomingContactFx({ name: 'Sam Whitaker', bday: '1991-05-02', city: 'Berlin' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    expect(plan.rows[0].kind).toBe('merge')
  })

  it('does NOT match an unrelated name with no shared email/phone', () => {
    const person = personFx({ $id: 'p1', name: 'Sam Whitaker' })
    const vault = importVaultFx({ people: [person], circles: [circleFx({ $id: 'c0', name: 'New People', order: 0 })] })
    const incoming = incomingContactFx({ name: 'Nobody Related' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    expect(plan.rows[0].kind).toBe('create')
  })

  it('the second matching arm: matches an existing person whose Contact section EMAIL equals the incoming email, even though the names differ — FIXTURE: a differing city forces a real merge; a decoy person\'s Contact section (D-M13-16 shape 1) and a non-fields decoy input both sit ahead of the target', () => {
    const person = personFx({ $id: 'p1', name: 'Totally Different Name', city: 'Vienna' })
    const decoyPerson = personFx({ $id: 'decoy-person', name: 'Decoy Person' })
    const decoySection = sectionFx({
      $id: 'decoy-sec', personId: 'decoy-person', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 0,
      inputs: [{ type: 'fields', label: 'Contact', value: [{ k: 'Email', v: 'decoy@example.com' }] }],
    })
    const contactSection = sectionFx({
      $id: 'sec1', personId: 'p1', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 0,
      inputs: [
        { type: 'text', label: 'Note', value: 'not the fields input' },
        { type: 'fields', label: 'Contact', value: [{ k: 'Email', v: 'shared@example.com' }] },
      ],
    })
    const vault = importVaultFx({ people: [decoyPerson, person], sections: [decoySection, contactSection] })
    const incoming = incomingContactFx({ name: 'Some New Name', email: 'shared@example.com', city: 'Berlin' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    expect(plan.rows[0].kind).toBe('merge')
    expect(plan.rows[0].personId).toBe('p1')
  })

  it('the second matching arm: matches on PHONE too, independently of the email arm — FIXTURE: a differing city forces a real merge; a decoy person\'s Contact section and a non-fields decoy input both sit ahead of the target', () => {
    const person = personFx({ $id: 'p1', name: 'Totally Different Name', city: 'Vienna' })
    const decoyPerson = personFx({ $id: 'decoy-person', name: 'Decoy Person' })
    const decoySection = sectionFx({
      $id: 'decoy-sec', personId: 'decoy-person', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 0,
      inputs: [{ type: 'fields', label: 'Contact', value: [{ k: 'Phone', v: '+43 9 9999' }] }],
    })
    const contactSection = sectionFx({
      $id: 'sec1', personId: 'p1', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 0,
      inputs: [
        { type: 'text', label: 'Note', value: 'not the fields input' },
        { type: 'fields', label: 'Contact', value: [{ k: 'Phone', v: '+43 1 2345' }] },
      ],
    })
    const vault = importVaultFx({ people: [decoyPerson, person], sections: [decoySection, contactSection] })
    const incoming = incomingContactFx({ name: 'Some New Name', phone: '+43 1 2345', city: 'Berlin' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    expect(plan.rows[0].kind).toBe('merge')
    expect(plan.rows[0].personId).toBe('p1')
  })

  it('the second matching arm does NOT match when the Contact section holds a DIFFERENT email', () => {
    const person = personFx({ $id: 'p1', name: 'Totally Different Name' })
    const contactSection = sectionFx({
      $id: 'sec1', personId: 'p1', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 0,
      inputs: [{ type: 'fields', label: 'Contact', value: [{ k: 'Email', v: 'other@example.com' }] }],
    })
    const vault = importVaultFx({
      people: [person], sections: [contactSection], circles: [circleFx({ $id: 'c0', name: 'New People', order: 0 })],
    })
    const incoming = incomingContactFx({ name: 'Some New Name', email: 'shared@example.com' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    expect(plan.rows[0].kind).toBe('create')
  })

  // Wave 31 ruling (c), no test at all before this fix: the second matching arm is PAIR-KEY
  // specific. An incoming email may only match a stored 'Email' pair, an incoming phone only a
  // stored 'Phone' pair — never each other, since D-M14-13 labels every generated pair by field
  // and cross-key matching would treat a phone number found in an email slot as identity evidence.
  it('the second matching arm is PAIR-KEY-specific: a stored PHONE pair does not match an incoming EMAIL of the same value (wave 31 ruling c)', () => {
    const person = personFx({ $id: 'p1', name: 'Totally Different Name' })
    const contactSection = sectionFx({
      $id: 'sec1', personId: 'p1', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 0,
      inputs: [{ type: 'fields', label: 'Contact', value: [{ k: 'Phone', v: 'shared-value' }] }],
    })
    const vault = importVaultFx({
      people: [person], sections: [contactSection], circles: [circleFx({ $id: 'c0', name: 'New People', order: 0 })],
    })
    const incoming = incomingContactFx({ name: 'Some New Name', email: 'shared-value' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    expect(plan.rows[0].kind).toBe('create')
  })

  it('the second matching arm is PAIR-KEY-specific in the other direction: a stored EMAIL pair does not match an incoming PHONE of the same value (wave 31 ruling c)', () => {
    const person = personFx({ $id: 'p1', name: 'Totally Different Name' })
    const contactSection = sectionFx({
      $id: 'sec1', personId: 'p1', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 0,
      inputs: [{ type: 'fields', label: 'Contact', value: [{ k: 'Email', v: 'shared-value' }] }],
    })
    const vault = importVaultFx({
      people: [person], sections: [contactSection], circles: [circleFx({ $id: 'c0', name: 'New People', order: 0 })],
    })
    const incoming = incomingContactFx({ name: 'Some New Name', phone: 'shared-value' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    expect(plan.rows[0].kind).toBe('create')
  })

  it('the second matching arm requires a NON-EMPTY incoming email: a contact with no EMAIL does not match a person whose stored Email pair happens to be empty', () => {
    const person = personFx({ $id: 'p1', name: 'Totally Different Name' })
    const contactSection = sectionFx({
      $id: 'sec1', personId: 'p1', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 0,
      inputs: [{ type: 'fields', label: 'Contact', value: [{ k: 'Email', v: '' }] }],
    })
    const vault = importVaultFx({
      people: [person], sections: [contactSection], circles: [circleFx({ $id: 'c0', name: 'New People', order: 0 })],
    })
    const incoming = incomingContactFx({ name: 'Some New Name' }) // no email, no phone
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    expect(plan.rows[0].kind).toBe('create')
  })

  it('the second matching arm requires a NON-EMPTY incoming phone: a contact with no PHONE does not match a person whose stored Phone pair happens to be empty', () => {
    const person = personFx({ $id: 'p1', name: 'Totally Different Name' })
    const contactSection = sectionFx({
      $id: 'sec1', personId: 'p1', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 0,
      inputs: [{ type: 'fields', label: 'Contact', value: [{ k: 'Phone', v: '' }] }],
    })
    const vault = importVaultFx({
      people: [person], sections: [contactSection], circles: [circleFx({ $id: 'c0', name: 'New People', order: 0 })],
    })
    const incoming = incomingContactFx({ name: 'Some New Name' }) // no email, no phone
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    expect(plan.rows[0].kind).toBe('create')
  })

  // P1 (wave 34 review): every prior second-matching-arm fixture stores exactly ONE pair, so
  // `input.value.slice(0, 1).some(...)` (checking only the first stored pair) survives alongside
  // the real `input.value.some(...)`. FIXTURE: the stored pairs are [Email, Phone, Organisation]
  // — the ordinary shape after any import — and the match is on Phone, the NON-FIRST pair.
  it('the second matching arm scans the WHOLE stored pairs array, not just the first — FIXTURE: stored pairs are [Email, Phone, Organisation] and the match is on the non-first (Phone) pair (kills input.value.slice(0,1))', () => {
    const person = personFx({ $id: 'p1', name: 'Totally Different Name', city: '' })
    const contactSection = sectionFx({
      $id: 'sec1', personId: 'p1', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 0,
      inputs: [{
        type: 'fields',
        label: 'Contact',
        value: [
          { k: 'Email', v: 'someone@example.com' },
          { k: 'Phone', v: '+43 1 2345' },
          { k: 'Organisation', v: 'Acme' },
        ],
      }],
    })
    const vault = importVaultFx({ people: [person], sections: [contactSection] })
    // A differing city forces a genuine merge (a fill), so the match itself — not a coincidental
    // 'nothing to import' collapse — is what's under test.
    const incoming = incomingContactFx({ name: 'Some New Name', phone: '+43 1 2345', city: 'Berlin' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    expect(plan.rows[0].kind).toBe('merge')
    expect(plan.rows[0].personId).toBe('p1')
  })
})

// ---------------------------------------------------------------------------------------------
// D-M14-10 — ambiguity is a SKIP, never a guess, in both directions
// ---------------------------------------------------------------------------------------------

describe('planImport — ambiguity is a SKIP, never a guess (D-M14-10)', () => {
  it('two existing people both match one incoming contact -> skip/ambiguous, candidates lists both names in vault.people order — FIXTURE: a non-matching decoy sits BETWEEN the two candidates', () => {
    const a = personFx({ $id: 'a', name: 'Alex Doe', bday: '' })
    const decoy = personFx({ $id: 'decoy', name: 'Nobody Related', bday: '' })
    const b = personFx({ $id: 'b', name: 'Alex Doe', bday: '' })
    const vault = importVaultFx({ people: [a, decoy, b] })
    const incoming = incomingContactFx({ name: 'Alex Doe', bday: '' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    expect(plan.rows[0].kind).toBe('skip')
    expect(plan.rows[0].reason).toBe('ambiguous')
    expect(plan.rows[0].personId).toBe('')
    expect(plan.rows[0].candidates).toEqual(['Alex Doe', 'Alex Doe'])
    // sourceName is the incoming contact's own name, not a candidate's — the field every
    // ContactRow carries and T7 labels the row with. Never asserted anywhere else in this file.
    expect(plan.rows[0].sourceName).toBe('Alex Doe')
  })

  it('two incoming contacts matching the SAME existing person: the first (file order) is planned, the second is skip/ambiguous — kills a dropped second-direction check', () => {
    const person = personFx({ $id: 'p1', name: 'Sam Whitaker', bday: '' })
    const vault = importVaultFx({ people: [person] })
    const first = incomingContactFx({ name: 'Sam Whitaker', bday: '1991-05-02' })
    const second = incomingContactFx({ name: 'Sam Whitaker', bday: '1991-05-02' })
    const plan = planImport({ contacts: [first, second], events: [] }, vault)
    expect(plan.rows[0].kind).toBe('merge')
    expect(plan.rows[0].personId).toBe('p1')
    expect(plan.rows[1].kind).toBe('skip')
    expect(plan.rows[1].reason).toBe('ambiguous')
    expect(plan.rows[1].personId).toBe('')
    // D-M14-10 requires the ambiguous candidates be SHOWN even in the already-claimed direction.
    expect(plan.rows[1].candidates).toEqual(['Sam Whitaker'])
  })

  it('the matcher resolves the CORRECT candidate, not people[0] — FIXTURE: a non-matching decoy occupies index 0', () => {
    const decoy = personFx({ $id: 'decoy', name: 'Zed Zephyr', bday: '', city: 'Nowhere' })
    const target = personFx({ $id: 'target', name: 'Sam Whitaker', bday: '', city: '' })
    const vault = importVaultFx({ people: [decoy, target] })
    const incoming = incomingContactFx({ name: 'Sam Whitaker', bday: '1991-05-02', city: 'Vienna' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    expect(plan.rows[0].personId).toBe('target')
    expect(plan.rows[0].fills).toContainEqual({ field: 'city', value: 'Vienna' })
  })

  // N5 (wave 34 review): the one sourceName assertion on an ambiguous row (above) has incoming
  // and both candidates all named 'Alex Doe', so `sourceName: candidates[0].name` survives — it
  // can't tell incoming.name apart from a candidate's. FIXTURE: candidates[0] matches via the
  // SECOND (email) matching arm and carries a name that differs from the incoming contact's.
  it("sourceName on an ambiguous row is the INCOMING contact's OWN name, not a candidate's — FIXTURE: the candidate at index 0 matches via the email arm and has a DIFFERENT name than the incoming contact (kills sourceName: candidates[0].name)", () => {
    const emailMatch = personFx({ $id: 'email-match', name: 'Decoy Match Name', bday: '' })
    const emailMatchSection = sectionFx({
      $id: 'email-sec', personId: 'email-match', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 0,
      inputs: [{ type: 'fields', label: 'Contact', value: [{ k: 'Email', v: 'shared@example.com' }] }],
    })
    const nameMatch = personFx({ $id: 'name-match', name: 'Riley Quinn', bday: '' })
    const vault = importVaultFx({ people: [emailMatch, nameMatch], sections: [emailMatchSection] })
    const incoming = incomingContactFx({ name: 'Riley Quinn', bday: '', email: 'shared@example.com' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    expect(plan.rows[0].kind).toBe('skip')
    expect(plan.rows[0].reason).toBe('ambiguous')
    expect(plan.rows[0].candidates).toEqual(['Decoy Match Name', 'Riley Quinn'])
    expect(plan.rows[0].sourceName).toBe('Riley Quinn')
  })

  // D4/D5 (T4 second re-review): the N5 fixture above puts its decoy at index 0 ONLY —
  // `candidates[1].name` and `candidates[candidates.length - 1].name` both coincide with the real
  // match's name and survive. FIXTURE: the SECOND (name-arm) candidate also differs from the
  // incoming contact's own raw name — same normalized name, different case — so no
  // candidate-indexed mutant can coincide with the correct `incoming.name` value at any position.
  it("sourceName on an ambiguous row is the INCOMING contact's OWN name, not a candidate's, even the one AFTER it — FIXTURE: the candidate at index 1 also matches (via name) with a raw string that differs from incoming.name only in case (kills sourceName: candidates[1].name / candidates[candidates.length - 1].name)", () => {
    const emailMatch = personFx({ $id: 'email-match', name: 'Decoy Match Name', bday: '' })
    const emailMatchSection = sectionFx({
      $id: 'email-sec', personId: 'email-match', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 0,
      inputs: [{ type: 'fields', label: 'Contact', value: [{ k: 'Email', v: 'shared@example.com' }] }],
    })
    const nameMatch = personFx({ $id: 'name-match', name: 'RILEY QUINN', bday: '' })
    const vault = importVaultFx({ people: [emailMatch, nameMatch], sections: [emailMatchSection] })
    const incoming = incomingContactFx({ name: 'Riley Quinn', bday: '', email: 'shared@example.com' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    expect(plan.rows[0].kind).toBe('skip')
    expect(plan.rows[0].reason).toBe('ambiguous')
    expect(plan.rows[0].candidates).toEqual(['Decoy Match Name', 'RILEY QUINN'])
    expect(plan.rows[0].sourceName).toBe('Riley Quinn')
  })

  // N4/N6 (wave 34 review): the already-claimed skip's sourceName was unread, and its candidates
  // assertion (above, `['Sam Whitaker']`) is degenerate — the incoming contact and the claimed
  // person share a name, so `candidates: [incoming.name]` survives alongside the correct
  // `candidates: [person.name]`. FIXTURE: the two incoming contacts match p1 via DIFFERENT arms
  // (the first by name, the second by stored email), so their own names differ from each other
  // and from the claimed person's name only where it matters.
  it("already-claimed skip: sourceName is the SECOND incoming contact's own name and candidates is the CLAIMED PERSON's name — FIXTURE: the two incoming contacts match the same person via DIFFERENT arms (name vs email), so incoming.name !== person.name for the second row (kills a blanked or incoming-swapped sourceName/candidates)", () => {
    const person = personFx({ $id: 'p1', name: 'Original Person', bday: '', city: '' })
    const contactSection = sectionFx({
      $id: 'sec1', personId: 'p1', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 0,
      inputs: [{ type: 'fields', label: 'Contact', value: [{ k: 'Email', v: 'shared@example.com' }] }],
    })
    const vault = importVaultFx({ people: [person], sections: [contactSection] })
    // A differing city forces the first row to be a genuine merge, not a coincidental
    // 'nothing to import'.
    const first = incomingContactFx({ name: 'Original Person', bday: '', city: 'Berlin' })
    const second = incomingContactFx({ name: 'Totally Different Name', bday: '', email: 'shared@example.com' })
    const plan = planImport({ contacts: [first, second], events: [] }, vault)
    expect(plan.rows[0].kind).toBe('merge')
    expect(plan.rows[0].personId).toBe('p1')
    expect(plan.rows[1].kind).toBe('skip')
    expect(plan.rows[1].reason).toBe('ambiguous')
    expect(plan.rows[1].personId).toBe('')
    expect(plan.rows[1].candidates).toEqual(['Original Person'])
    expect(plan.rows[1].sourceName).toBe('Totally Different Name')
  })
})

// ---------------------------------------------------------------------------------------------
// D-M14-12 — fill-empty-only
// ---------------------------------------------------------------------------------------------

describe('planImport — fill-empty-only (D-M14-12)', () => {
  it('a fill, a conflict AND a silent field in the SAME row — FIXTURE: differing members, asserts presence AND absence', () => {
    const person = personFx({
      $id: 'p1', name: 'Rich Fixture', bday: '', city: 'Vienna', country: 'Austria', addr: '',
    })
    const vault = importVaultFx({ people: [person] })
    const incoming = incomingContactFx({
      name: 'Rich Fixture', bday: '1991-05-02', city: 'Vienna', country: 'Germany', addr: 'Main St 1, Vienna',
    })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    const row = plan.rows[0]
    expect(row.kind).toBe('merge')
    expect(row.fills).toEqual([
      { field: 'bday', value: '1991-05-02' },
      { field: 'addr', value: 'Main St 1, Vienna' },
    ])
    expect(row.conflicts).toEqual([{ field: 'country', mine: 'Austria', theirs: 'Germany' }])
    expect(row.fills.some((f) => f.field === 'city')).toBe(false)
    expect(row.conflicts.some((c) => c.field === 'city')).toBe(false)
    // A merge row's circleId is '' (create-only per D-M14-12) and candidates is [] (D-M14-10
    // reserves it for the ambiguous case) — neither is asserted by any other merge-row test.
    expect(row.circleId).toBe('')
    expect(row.candidates).toEqual([])
    // N1 (wave 34 review): the merge row's sourceName was unread everywhere but the ambiguous
    // arm, and the one assertion there was degenerate (incoming/candidate names all coincided).
    expect(row.sourceName).toBe('Rich Fixture')
  })

  it('zero fills AND zero conflicts (the Mira Kovan case) -> skip/"nothing to import"', () => {
    const person = personFx({
      $id: 'p1', name: 'Mira Kovan', bday: '1961-07-18', city: 'Graz', country: 'Austria', addr: 'Grillparzergasse 4, Graz',
    })
    const vault = importVaultFx({ people: [person] })
    const incoming = incomingContactFx({
      name: 'Mira Kovan', bday: '1961-07-18', city: 'Graz', country: 'Austria', addr: 'Grillparzergasse 4, Graz',
    })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    const row = plan.rows[0]
    expect(row.kind).toBe('skip')
    expect(row.reason).toBe('nothing to import')
    expect(row.fills).toEqual([])
    expect(row.conflicts).toEqual([])
    expect(row.contactSection).toBeNull()
    // D-M14-10's candidates field is reserved for ambiguity; a "nothing to import" skip must
    // not carry it too.
    expect(row.candidates).toEqual([])
    // N3 (wave 34 review): sourceName unread on the 'nothing to import' skip row.
    expect(row.sourceName).toBe('Mira Kovan')
  })

  // D1 (T4 second re-review): the merge row's sourceName assertion above (`'Rich Fixture'`) forces
  // person.name === incoming.name because a name-arm merge always makes the two equal, so
  // `sourceName: person.name` survives. FIXTURE: the match is via the EMAIL arm instead, so
  // person.name and incoming.name genuinely differ.
  it('merge row sourceName is the INCOMING contact\'s own name, not the matched person\'s — FIXTURE: the match is via the email arm, so person.name differs from incoming.name (kills sourceName: person.name)', () => {
    const person = personFx({ $id: 'p1', name: 'Existing Person Name', city: '' })
    const contactSection = sectionFx({
      $id: 'sec1', personId: 'p1', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 0,
      inputs: [{ type: 'fields', label: 'Contact', value: [{ k: 'Email', v: 'shared@example.com' }] }],
    })
    const vault = importVaultFx({ people: [person], sections: [contactSection] })
    const incoming = incomingContactFx({ name: 'Incoming Contact Name', email: 'shared@example.com', city: 'Berlin' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    const row = plan.rows[0]
    expect(row.kind).toBe('merge')
    expect(row.sourceName).toBe('Incoming Contact Name')
  })

  // D2 (T4 second re-review): the 'nothing to import' sourceName assertion above (`'Mira Kovan'`)
  // has the same degeneracy — person.name === incoming.name by construction. FIXTURE: the match is
  // via the EMAIL arm, and every FillableField/Contact-pair contribution is silent.
  it('"nothing to import" row sourceName is the INCOMING contact\'s own name, not the matched person\'s — FIXTURE: the match is via the email arm, so person.name differs from incoming.name (kills sourceName: person.name)', () => {
    const person = personFx({ $id: 'p1', name: 'Existing Person Name', bday: '', city: '', country: '', addr: '' })
    const contactSection = sectionFx({
      $id: 'sec1', personId: 'p1', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 0,
      inputs: [{ type: 'fields', label: 'Contact', value: [{ k: 'Email', v: 'shared@example.com' }] }],
    })
    const vault = importVaultFx({ people: [person], sections: [contactSection] })
    const incoming = incomingContactFx({ name: 'Incoming Contact Name', email: 'shared@example.com' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    const row = plan.rows[0]
    expect(row.kind).toBe('skip')
    expect(row.reason).toBe('nothing to import')
    expect(row.sourceName).toBe('Incoming Contact Name')
  })

  it('a matched person with ALL person-field fills/conflicts silent but a genuine NEW Contact-section contribution is "merge", not "nothing to import" — DESIGN DECISION beyond D-M14-12\'s literal "fills/conflicts" wording (see the comment in portability.ts)', () => {
    const person = personFx({
      $id: 'p1', name: 'Mira Kovan', bday: '1961-07-18', city: 'Graz', country: 'Austria', addr: 'Grillparzergasse 4, Graz',
    })
    const vault = importVaultFx({ people: [person] })
    const incoming = incomingContactFx({
      name: 'Mira Kovan', bday: '1961-07-18', city: 'Graz', country: 'Austria', addr: 'Grillparzergasse 4, Graz',
      email: 'mira@example.com',
    })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    const row = plan.rows[0]
    expect(row.kind).toBe('merge')
    expect(row.reason).toBe('')
    expect(row.contactSection).not.toBeNull()
  })
})

// ---------------------------------------------------------------------------------------------
// D-M14-12 — created people and the circle rule
// ---------------------------------------------------------------------------------------------

describe('planImport — created people and the circle rule (D-M14-12)', () => {
  it('circleId is the circle named "New People" when one exists — FIXTURE: it is NOT the lowest-order circle', () => {
    const circles = [
      circleFx({ $id: 'c-family', name: 'Family', order: 0 }),
      circleFx({ $id: 'c-new', name: 'New People', order: 3 }),
    ]
    const vault = importVaultFx({ circles })
    const incoming = incomingContactFx({ name: 'Johan Reyes' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    expect(plan.rows[0].kind).toBe('create')
    expect(plan.rows[0].circleId).toBe('c-new')
  })

  // L10b (T4 second re-review): every prior fixture (and the real seed, seed.ts) puts "New
  // People" LAST in the circles array, so `circles.slice(-1).find(c => c.name === 'New People')`
  // survives alongside the real `.find(...)`. FIXTURE: "New People" is FIRST in the array, and its
  // `order` is HIGHER than the other circle's — so a mutant that fails to find it by name and
  // falls back to "lowest order" would pick the WRONG circle, not coincidentally the right one.
  it('circleId resolves "New People" correctly even when it is NOT the last circle in the array (kills circles.slice(-1) on the name lookup)', () => {
    const circles = [
      circleFx({ $id: 'c-new', name: 'New People', order: 5 }),
      circleFx({ $id: 'c-other', name: 'Some Other Circle', order: 0 }),
    ]
    const vault = importVaultFx({ circles })
    const incoming = incomingContactFx({ name: 'Johan Reyes' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    expect(plan.rows[0].kind).toBe('create')
    expect(plan.rows[0].circleId).toBe('c-new')
  })

  it('circleId falls back to the first circle BY ORDER when no "New People" circle exists — FIXTURE: array position disagrees with order', () => {
    const circles = [
      circleFx({ $id: 'c-work', name: 'Work', order: 5 }),
      circleFx({ $id: 'c-family', name: 'Family', order: 0 }),
    ]
    const vault = importVaultFx({ circles })
    const incoming = incomingContactFx({ name: 'Johan Reyes' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    expect(plan.rows[0].kind).toBe('create')
    expect(plan.rows[0].circleId).toBe('c-family')
  })

  it('a created row carries every non-empty incoming field as a fill, with no conflicts', () => {
    const vault = importVaultFx({ circles: [circleFx({ $id: 'c0', name: 'New People', order: 0 })] })
    const incoming = incomingContactFx({
      name: 'Johan Reyes', bday: '1987-10-05', city: 'Salzburg', country: 'Austria', addr: 'Kirchgasse 9, Salzburg',
    })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    const row = plan.rows[0]
    expect(row.kind).toBe('create')
    expect(row.personId).toBe('')
    expect(row.conflicts).toEqual([])
    expect(row.fills).toEqual([
      { field: 'bday', value: '1987-10-05' },
      { field: 'city', value: 'Salzburg' },
      { field: 'country', value: 'Austria' },
      { field: 'addr', value: 'Kirchgasse 9, Salzburg' },
    ])
    // N2 (wave 34 review): sourceName unread on the create row.
    expect(row.sourceName).toBe('Johan Reyes')
  })
})

// ---------------------------------------------------------------------------------------------
// D-M14-13 — the Contact section
// ---------------------------------------------------------------------------------------------

describe('planImport — the Contact section (D-M14-13)', () => {
  it('create branch: a brand-new person gets order 0 and Email/Phone/Organisation in that fixed order — FIXTURE: vault.sections is non-empty (owned by someone else), so a fallback of sections.length instead of the create-branch literal 0 would be caught', () => {
    const other = personFx({ $id: 'other', name: 'Someone Else' })
    const decoySection = sectionFx({ $id: 'decoy', personId: 'other', title: 'Likes', order: 0 })
    const vault = importVaultFx({
      circles: [circleFx({ $id: 'c0', name: 'New People', order: 0 })],
      people: [other], sections: [decoySection],
    })
    const incoming = incomingContactFx({
      name: 'Johan Reyes', email: 'johan@example.com', phone: '+43 660 4', org: 'Meridian Labs',
    })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    expect(plan.rows[0].contactSection).toEqual({
      op: 'create', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 0,
      pairs: [
        { k: 'Email', v: 'johan@example.com' },
        { k: 'Phone', v: '+43 660 4' },
        { k: 'Organisation', v: 'Meridian Labs' },
      ],
    })
  })

  it('create branch: only phone+org present keeps their RELATIVE order (Phone before Organisation), never a hard-coded 3-slot array — kills a reordered-pairs mutant', () => {
    const vault = importVaultFx({ circles: [circleFx({ $id: 'c0', name: 'New People', order: 0 })] })
    const incoming = incomingContactFx({ name: 'Johan Reyes', phone: '+43 660 4', org: 'Meridian Labs' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    const cs = plan.rows[0].contactSection
    expect(cs).not.toBeNull()
    if (cs !== null && cs.op === 'create') {
      expect(cs.pairs).toEqual([
        { k: 'Phone', v: '+43 660 4' },
        { k: 'Organisation', v: 'Meridian Labs' },
      ])
    }
  })

  it('create branch on a MATCHED person: order equals the count of that person\'s EXISTING sections, not 0 and not count+1 — FIXTURE: person already has 2 sections, and a decoy section belongs to someone else (D-M13-16 shape 1)', () => {
    const person = personFx({ $id: 'p1', name: 'Sam Whitaker', bday: '' })
    const other = personFx({ $id: 'other', name: 'Someone Else' })
    const decoy = sectionFx({ $id: 'decoy', personId: 'other', title: 'Likes', order: 0 })
    const s0 = sectionFx({ $id: 's0', personId: 'p1', title: 'Likes', order: 0 })
    const s1 = sectionFx({ $id: 's1', personId: 'p1', title: 'Habits', order: 1 })
    const vault = importVaultFx({ people: [person, other], sections: [decoy, s0, s1] })
    const incoming = incomingContactFx({ name: 'Sam Whitaker', bday: '1991-05-02', email: 'sam@example.com' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    const cs = plan.rows[0].contactSection
    expect(cs).not.toBeNull()
    if (cs !== null && cs.op === 'create') expect(cs.order).toBe(2)
  })

  it('fill branch: a fill, a conflict AND a silent pair in the SAME row — FIXTURE: differing members, asserts presence AND absence; a decoy person\'s Contact section AND a non-fields decoy input both sit ahead of the target (D-M13-16 shape 1)', () => {
    const person = personFx({ $id: 'p1', name: 'Sam Whitaker', bday: '' })
    const decoyPerson = personFx({ $id: 'decoy-person', name: 'Decoy Person' })
    const decoySection = sectionFx({
      $id: 'decoy-sec', personId: 'decoy-person', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 0,
      inputs: [{ type: 'fields', label: 'Contact', value: [{ k: 'Email', v: 'decoy@example.com' }] }],
    })
    const existingContact = sectionFx({
      $id: 'secC', personId: 'p1', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 0,
      inputs: [
        { type: 'text', label: 'Note', value: 'not the fields input' },
        {
          type: 'fields', label: 'Contact',
          value: [{ k: 'Email', v: '' }, { k: 'Phone', v: 'old-phone' }, { k: 'Organisation', v: 'Bright Owl Design' }],
        },
      ],
    })
    const vault = importVaultFx({ people: [decoyPerson, person], sections: [decoySection, existingContact] })
    const incoming = incomingContactFx({
      name: 'Sam Whitaker', email: 'new@example.com', phone: 'new-phone', org: 'Bright Owl Design',
    })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    const cs = plan.rows[0].contactSection
    expect(cs).not.toBeNull()
    expect(cs?.op).toBe('fill')
    if (cs !== null && cs.op === 'fill') {
      expect(cs.sectionId).toBe('secC')
      // The fields input is at index 1 (a non-fields decoy input sits at index 0) — inputIndex
      // is not hard-codable to 0.
      expect(cs.inputIndex).toBe(1)
      expect(cs.pairs).toEqual([{ k: 'Email', v: 'new@example.com' }])
      expect(cs.conflicts).toEqual([{ k: 'Phone', mine: 'old-phone', theirs: 'new-phone' }])
      expect(cs.pairs.some((p) => p.k === 'Organisation')).toBe(false)
      expect(cs.conflicts.some((c) => c.k === 'Organisation')).toBe(false)
    }
  })

  it('fill branch: when the fill produces zero pairs and zero conflicts (every incoming value already matches), the plan collapses to null rather than an empty fill op', () => {
    const person = personFx({ $id: 'p1', name: 'Sam Whitaker', bday: '' })
    const existingContact = sectionFx({
      $id: 'secC', personId: 'p1', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 0,
      inputs: [{ type: 'fields', label: 'Contact', value: [{ k: 'Email', v: 'same@example.com' }] }],
    })
    const vault = importVaultFx({ people: [person], sections: [existingContact] })
    const incoming = incomingContactFx({ name: 'Sam Whitaker', email: 'same@example.com' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    expect(plan.rows[0].contactSection).toBeNull()
  })

  // M7 / review: dropping `&& conflicts.length === 0` from the fill-collapse condition survives
  // unless a fixture produces a CONFLICT-only fill (nothing to add, but something to flag) — the
  // exact wave-31 data-loss shape one level down, inside the code written to fix it.
  it('fill branch: a CONFLICT-only fill (nothing to ADD, but something to flag) does NOT collapse to null — proves the collapse requires BOTH pairs.length===0 AND conflicts.length===0', () => {
    const person = personFx({ $id: 'p1', name: 'Sam Whitaker', bday: '' })
    const existingContact = sectionFx({
      $id: 'secC', personId: 'p1', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 0,
      inputs: [{ type: 'fields', label: 'Contact', value: [{ k: 'Email', v: 'old@example.com' }] }],
    })
    const vault = importVaultFx({ people: [person], sections: [existingContact] })
    const incoming = incomingContactFx({ name: 'Sam Whitaker', email: 'new@example.com' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    expect(plan.rows[0].kind).toBe('merge')
    expect(plan.rows[0].reason).toBe('')
    const cs = plan.rows[0].contactSection
    expect(cs).not.toBeNull()
    expect(cs?.op).toBe('fill')
    if (cs !== null && cs.op === 'fill') {
      expect(cs.pairs).toEqual([])
      expect(cs.conflicts).toEqual([{ k: 'Email', mine: 'old@example.com', theirs: 'new@example.com' }])
    }
  })

  // D12 (T4 second re-review): every prior fill fixture puts the 'fields' input LAST among the
  // section's inputs, so `inputIndex = existingSection.inputs.length - 1` survives alongside the
  // real `.indexOf(existingInput)`. FIXTURE: the 'fields' input sits in the MIDDLE (text, fields,
  // text).
  it('fill branch: inputIndex is not hard-codable to "the last input" — FIXTURE: the fields input sits in the MIDDLE of the section\'s inputs (text, fields, text)', () => {
    const person = personFx({ $id: 'p1', name: 'Sam Whitaker', bday: '' })
    const existingContact = sectionFx({
      $id: 'secC', personId: 'p1', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 0,
      inputs: [
        { type: 'text', label: 'Note A', value: 'before' },
        { type: 'fields', label: 'Contact', value: [{ k: 'Email', v: 'old@example.com' }] },
        { type: 'text', label: 'Note B', value: 'after' },
      ],
    })
    const vault = importVaultFx({ people: [person], sections: [existingContact] })
    const incoming = incomingContactFx({ name: 'Sam Whitaker', email: 'new@example.com' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    const cs = plan.rows[0].contactSection
    expect(cs).not.toBeNull()
    expect(cs?.op).toBe('fill')
    if (cs !== null && cs.op === 'fill') expect(cs.inputIndex).toBe(1)
  })

  // L2/L6 (T4 second re-review): a section with TWO 'fields' inputs — the inner
  // `s.inputs.find(i => i.type === 'fields')` inside `qualifyingContactSections` picks the FIRST
  // one; a reversed scan would pick the second. FIXTURE: the second 'fields' input is a decoy
  // with different values, for both matching (via email) and filling (inputIndex, pairs).
  it('a Contact section with TWO fields inputs: matching and filling both use the FIRST one, not the second — FIXTURE: the second fields input is a decoy with different values (kills a reversed inner find over the section\'s inputs)', () => {
    const person = personFx({ $id: 'p1', name: 'Totally Different Name', city: 'Vienna' })
    const contactSection = sectionFx({
      $id: 'secC', personId: 'p1', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 0,
      inputs: [
        { type: 'fields', label: 'Contact', value: [{ k: 'Email', v: 'real@example.com' }] },
        { type: 'fields', label: 'Contact (decoy)', value: [{ k: 'Email', v: 'decoy@example.com' }] },
      ],
    })
    const vault = importVaultFx({ people: [person], sections: [contactSection] })
    const incoming = incomingContactFx({ name: 'Nobody At All', email: 'real@example.com', phone: 'new-phone', city: 'Berlin' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    // Matching succeeds only if the FIRST fields input (holding 'real@example.com') is read —
    // the decoy's stored email would not match and this would fall through to a create.
    expect(plan.rows[0].kind).toBe('merge')
    expect(plan.rows[0].personId).toBe('p1')
    const cs = plan.rows[0].contactSection
    expect(cs).not.toBeNull()
    expect(cs?.op).toBe('fill')
    if (cs !== null && cs.op === 'fill') expect(cs.inputIndex).toBe(0)
  })

  // L9a (T4 second re-review): a stored fields VALUE with two pairs sharing the same key (two
  // 'Email' rows — ordinary user data) — the inner `existingInput.value.find(p => p.k ===
  // incomingPair.k)` picks the FIRST occurrence; a reversed scan would pick the second.
  it('a stored fields value with TWO pairs sharing the same key: the fill/conflict logic compares against the FIRST occurrence, not the second (kills a reversed inner find over duplicate keys)', () => {
    const person = personFx({ $id: 'p1', name: 'Sam Whitaker', bday: '' })
    const existingContact = sectionFx({
      $id: 'secC', personId: 'p1', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 0,
      inputs: [{
        type: 'fields', label: 'Contact',
        value: [{ k: 'Email', v: 'first@example.com' }, { k: 'Email', v: 'second@example.com' }],
      }],
    })
    const vault = importVaultFx({ people: [person], sections: [existingContact] })
    const incoming = incomingContactFx({ name: 'Sam Whitaker', email: 'new@example.com' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    const cs = plan.rows[0].contactSection
    expect(cs).not.toBeNull()
    expect(cs?.op).toBe('fill')
    if (cs !== null && cs.op === 'fill') {
      expect(cs.conflicts).toEqual([{ k: 'Email', mine: 'first@example.com', theirs: 'new@example.com' }])
    }
  })

  it('never plans a SECOND Contact section — a person who already has one gets op:"fill", never op:"create", even with an unrelated similarly-titled decoy section present', () => {
    const person = personFx({ $id: 'p1', name: 'Sam Whitaker', bday: '' })
    const decoySection = sectionFx({ $id: 'decoy', personId: 'p1', title: 'Contact info', order: 0 })
    const existingContact = sectionFx({
      $id: 'secC', personId: 'p1', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 1,
      inputs: [{ type: 'fields', label: 'Contact', value: [] }],
    })
    const vault = importVaultFx({ people: [person], sections: [decoySection, existingContact] })
    const incoming = incomingContactFx({ name: 'Sam Whitaker', email: 'sam@example.com' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    const cs = plan.rows[0].contactSection
    expect(cs).not.toBeNull()
    if (cs !== null) expect(cs.op).toBe('fill')
  })

  it('no Contact section is planned when the incoming contact has no email/phone/org at all, matched or not', () => {
    const person = personFx({ $id: 'p1', name: 'Mira Kovan', bday: '1961-07-18' })
    const vault = importVaultFx({ people: [person] })
    const incoming = incomingContactFx({ name: 'Mira Kovan', bday: '1961-07-18' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    expect(plan.rows[0].contactSection).toBeNull()
  })

  // Wave 32 / D-M14-13: section titles are free text (SectionBuilder.tsx:166), so a user can save a
  // section titled "Contact" that holds no 'fields' input at all — instantiateOnPerson can produce
  // exactly this shape from a template. Ruled: such a section is NOT ours; the create branch runs
  // instead and appends a genuine Contact section, even though it means two sections can share the
  // title. Does NOT throw — this was a live TypeError before this fix.
  it('a Contact-titled section with NO fields input is not ours: does not throw, and the CREATE branch runs instead of a fill aimed at the wrong shape (wave 32, D-M14-13)', () => {
    const person = personFx({ $id: 'p1', name: 'Sam Whitaker', bday: '' })
    const shapelessContact = sectionFx({
      $id: 'shapeless', personId: 'p1', title: 'Contact', description: 'user-authored', sensitive: false, order: 0,
      inputs: [{ type: 'text', label: 'Contact', value: 'call me' }],
    })
    const vault = importVaultFx({ people: [person], sections: [shapelessContact] })
    const incoming = incomingContactFx({ name: 'Sam Whitaker', email: 'sam@example.com' })
    expect(() => planImport({ contacts: [incoming], events: [] }, vault)).not.toThrow()
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    const cs = plan.rows[0].contactSection
    expect(cs).not.toBeNull()
    expect(cs?.op).toBe('create')
    if (cs !== null && cs.op === 'create') {
      // Appended AFTER the person's existing sections (order = count of current sections),
      // exactly as the ordinary create branch behaves — the shapeless section counts as one
      // of the person's existing sections even though it is not the Contact section we found.
      expect(cs.order).toBe(1)
      expect(cs.pairs).toEqual([{ k: 'Email', v: 'sam@example.com' }])
    }
  })

  // Wave 34 / D-M14-13 (B1, blocking): the predicate for "the person's Contact section" is now a
  // SINGLE conjunction — title === 'Contact' AND has a 'fields' input — applied identically at
  // every site that resolves it. Once the wave-32 create branch has run once, the person owns
  // BOTH a shapeless Contact section (the user's) and a generated one (ours). A two-step
  // find-then-check keeps returning the shapeless one first and re-creates a THIRD section on
  // every later import. FIXTURE: the shapeless section sits AHEAD of the generated one in
  // vault.sections, so a naive `.find` (which stops at the first title match) is defeated only by
  // the conjunction.
  it('a person owning BOTH a shapeless Contact section and our generated one: the fill targets OURS, not a third section (B1 / D-M14-13 wave 34)', () => {
    const person = personFx({ $id: 'p1', name: 'Sam Whitaker', bday: '' })
    const shapelessContact = sectionFx({
      $id: 'shapeless', personId: 'p1', title: 'Contact', description: 'user-authored', sensitive: false, order: 0,
      inputs: [{ type: 'text', label: 'Contact', value: 'call me' }],
    })
    const generatedContact = sectionFx({
      $id: 'generated', personId: 'p1', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 1,
      inputs: [{ type: 'fields', label: 'Contact', value: [{ k: 'Email', v: 'old@example.com' }] }],
    })
    const vault = importVaultFx({ people: [person], sections: [shapelessContact, generatedContact] })
    const incoming = incomingContactFx({ name: 'Sam Whitaker', email: 'new@example.com' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    const cs = plan.rows[0].contactSection
    expect(cs).not.toBeNull()
    expect(cs?.op).toBe('fill')
    if (cs !== null && cs.op === 'fill') {
      expect(cs.sectionId).toBe('generated')
      expect(cs.conflicts).toEqual([{ k: 'Email', mine: 'old@example.com', theirs: 'new@example.com' }])
    }
  })

  // Same double-Contact-section shape, but proving the OTHER consequence the review measured:
  // D-M14-9's second matching arm must still resolve a person by their STORED email even while a
  // shapeless Contact section sits ahead of the generated one — otherwise the arm silently stops
  // matching and plans a duplicate person (kind: 'create') instead of a merge.
  it('a person owning BOTH a shapeless Contact section and our generated one still matches via the STORED email (second matching arm survives B1 / D-M14-9 x D-M14-13 wave 34)', () => {
    const person = personFx({ $id: 'p1', name: 'Totally Different Name' })
    const shapelessContact = sectionFx({
      $id: 'shapeless', personId: 'p1', title: 'Contact', description: 'user-authored', sensitive: false, order: 0,
      inputs: [{ type: 'text', label: 'Contact', value: 'call me' }],
    })
    const generatedContact = sectionFx({
      $id: 'generated', personId: 'p1', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 1,
      inputs: [{ type: 'fields', label: 'Contact', value: [{ k: 'Email', v: 'shared@example.com' }] }],
    })
    const vault = importVaultFx({ people: [person], sections: [shapelessContact, generatedContact] })
    // A differing city forces a genuine merge (a fill), so the outcome can't coincidentally
    // collapse to 'nothing to import' — the matching arm is what's under test here, not the
    // fill-empty-only rule.
    const incoming = incomingContactFx({ name: 'Nobody At All', email: 'shared@example.com', city: 'Berlin' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    expect(plan.rows[0].kind).toBe('merge')
    expect(plan.rows[0].personId).toBe('p1')
  })

  // ---------------------------------------------------------------------------------------------
  // D-M14-13, wave 35 (T4 second re-review, C1/S2): "at most one section per person can satisfy
  // the conjunction" is FALSE — the template builder / JSON import route (sectionTemplates.ts's
  // `fields: true`, actions.ts's createSection, no uniqueness guard anywhere) can give one person
  // TWO sections that each satisfy title === 'Contact' AND has a 'fields' input. Matching and
  // filling are ruled to want different answers: matching scans EVERY qualifying section (an
  // email/phone stored in any of them is identity evidence), filling targets exactly ONE, chosen
  // deterministically by the same (order, $id) tiebreak `sectionsFor` already uses.
  // ---------------------------------------------------------------------------------------------

  it('two sections both satisfy the Contact conjunction: filling targets the LOWEST-order one, independent of array position — FIXTURE: the target sits in the MIDDLE of vault.sections, with higher-order decoys on both sides', () => {
    const person = personFx({ $id: 'p1', name: 'Sam Whitaker', bday: '' })
    const decoyA = sectionFx({
      $id: 'decoyA', personId: 'p1', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 9,
      inputs: [{ type: 'fields', label: 'Contact', value: [{ k: 'Phone', v: 'decoyA-phone' }] }],
    })
    const target = sectionFx({
      $id: 'target', personId: 'p1', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 1,
      inputs: [{ type: 'fields', label: 'Contact', value: [{ k: 'Phone', v: 'target-phone' }] }],
    })
    const decoyB = sectionFx({
      $id: 'decoyB', personId: 'p1', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 5,
      inputs: [{ type: 'fields', label: 'Contact', value: [{ k: 'Phone', v: 'decoyB-phone' }] }],
    })
    const vault = importVaultFx({ people: [person], sections: [decoyA, target, decoyB] })
    const incoming = incomingContactFx({ name: 'Sam Whitaker', email: 'new@example.com' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    const cs = plan.rows[0].contactSection
    expect(cs).not.toBeNull()
    expect(cs?.op).toBe('fill')
    if (cs !== null && cs.op === 'fill') expect(cs.sectionId).toBe('target')
  })

  it('two sections with the SAME order both satisfy the Contact conjunction: filling targets the one with the lower $id (the (order, $id) tiebreak sectionsFor already uses) — FIXTURE: array order disagrees with $id order', () => {
    const person = personFx({ $id: 'p1', name: 'Sam Whitaker', bday: '' })
    const sectionZ = sectionFx({
      $id: 'z-section', personId: 'p1', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 0,
      inputs: [{ type: 'fields', label: 'Contact', value: [] }],
    })
    const sectionA = sectionFx({
      $id: 'a-section', personId: 'p1', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 0,
      inputs: [{ type: 'fields', label: 'Contact', value: [] }],
    })
    const vault = importVaultFx({ people: [person], sections: [sectionZ, sectionA] })
    const incoming = incomingContactFx({ name: 'Sam Whitaker', email: 'new@example.com' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    const cs = plan.rows[0].contactSection
    expect(cs).not.toBeNull()
    expect(cs?.op).toBe('fill')
    if (cs !== null && cs.op === 'fill') expect(cs.sectionId).toBe('a-section')
  })

  it('two sections both satisfy the Contact conjunction: matching scans BOTH — an incoming contact identified only by the email stored in the section that is NOT the fill target still merges instead of planning a duplicate person (C1/S2, wave 35)', () => {
    const person = personFx({ $id: 'p1', name: 'Totally Different Name', city: 'Vienna' })
    const target = sectionFx({
      $id: 'sec-low', personId: 'p1', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 0,
      inputs: [{ type: 'fields', label: 'Contact', value: [{ k: 'Phone', v: 'unrelated-phone' }] }],
    })
    const other = sectionFx({
      $id: 'sec-high', personId: 'p1', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 1,
      inputs: [{ type: 'fields', label: 'Contact', value: [{ k: 'Email', v: 'shared@example.com' }] }],
    })
    const vault = importVaultFx({
      people: [person], sections: [target, other], circles: [circleFx({ $id: 'c0', name: 'New People', order: 0 })],
    })
    const incoming = incomingContactFx({ name: 'Nobody At All', email: 'shared@example.com', city: 'Berlin' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    // Matching found the email in `other`, the section that is NOT the fill target — so this is
    // a merge, not a duplicate-person create.
    expect(plan.rows[0].kind).toBe('merge')
    expect(plan.rows[0].personId).toBe('p1')
    const cs = plan.rows[0].contactSection
    expect(cs).not.toBeNull()
    expect(cs?.op).toBe('fill')
    if (cs !== null && cs.op === 'fill') {
      // The fill still targets the LOWER-order section, not the one that carried the matching
      // identity evidence — matching and filling ask different questions (D-M14-13 wave 35).
      expect(cs.sectionId).toBe('sec-low')
    }
  })

  // ---------------------------------------------------------------------------------------------
  // D-M14-13, wave 36 (T4 third re-review, N1): the conjunction guarding `qualifyingContactSections`
  // has THREE terms — `personId`, the `fields` input, and `title === 'Contact'` — and until now only
  // the first two had a discriminating fixture (Q1 kills the personId term, B1GUARD35 kills the
  // fields term). No fixture anywhere gave `planImport` a person who owns a `fields`-bearing section
  // NOT titled 'Contact', so the title term could be dropped and 11 028 tests would not notice. This
  // is not hypothetical: the shipped seed does exactly this (Felix Brandt's only section is titled
  // 'Personal Info' and carries a `fields` input — seed.ts:255, :283), and with the title term gone
  // the plan silently targets that Personal Info section instead of creating a real Contact one.
  // ---------------------------------------------------------------------------------------------

  it("a fields-bearing section titled something OTHER than 'Contact' is invisible to matching — FIXTURE: title-term isolation, no real Contact section exists at all, so only the title conjunct stands between a create and a wrong-section merge (D-M14-13, wave 36, N1)", () => {
    const person = personFx({ $id: 'p1', name: 'Felix Brandt', bday: '' })
    const personalInfo = sectionFx({
      $id: 'personal-info', personId: 'p1', title: 'Personal Info', order: 0,
      inputs: [{ type: 'fields', label: 'Details', value: [{ k: 'Email', v: 'felix@example.com' }] }],
    })
    const vault = importVaultFx({
      people: [person], sections: [personalInfo], circles: [circleFx({ $id: 'c0', name: 'New People', order: 0 })],
    })
    // The incoming name deliberately does not match the person's name, so the ONLY possible route
    // to a match is `contactSectionMatches` finding the stored email — which the title term must
    // prevent, since `personalInfo` is not titled 'Contact'.
    const incoming = incomingContactFx({ name: 'Nobody Related', email: 'felix@example.com' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    expect(plan.rows[0].kind).toBe('create')
    expect(plan.rows[0].personId).toBe('')
  })

  it("a fields-bearing 'Personal Info' section never competes with the real Contact section as a fill target — FIXTURE: title-term isolation, BOTH sections present; dropping the title conjunct would let the lower-order Personal Info section win the (order, $id) tiebreak instead of the real Contact section (D-M14-13, wave 36, N1)", () => {
    const person = personFx({ $id: 'p1', name: 'Felix Brandt', bday: '' })
    const personalInfo = sectionFx({
      $id: 'personal-info', personId: 'p1', title: 'Personal Info', order: 0,
      inputs: [{ type: 'fields', label: 'Details', value: [{ k: 'Employer', v: 'Loop Studio' }] }],
    })
    const realContact = sectionFx({
      $id: 'real-contact', personId: 'p1', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 1,
      inputs: [{ type: 'fields', label: 'Contact', value: [] }],
    })
    const vault = importVaultFx({ people: [person], sections: [personalInfo, realContact] })
    const incoming = incomingContactFx({ name: 'Felix Brandt', email: 'felix@example.com' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    const cs = plan.rows[0].contactSection
    expect(cs).not.toBeNull()
    expect(cs?.op).toBe('fill')
    if (cs !== null && cs.op === 'fill') {
      expect(cs.sectionId).toBe('real-contact')
      expect(cs.inputIndex).toBe(0)
      expect(cs.pairs).toEqual([{ k: 'Email', v: 'felix@example.com' }])
    }
  })

  // D-M14-13, wave 36 (T4 third re-review, N2): the existing "matching scans BOTH" fixture above
  // puts the identity-bearing section SECOND and LAST in `vault.sections`, so it proves the scan
  // reaches past the first qualifying section but not that it reaches every one —
  // `qualifyingContactSections(...).slice(-1).some(...)` (read only the LAST qualifying section)
  // survives it. This mirrors that fixture with the identity-bearing section FIRST and a decoy
  // qualifying section AFTER it, so the two fixtures together pin both ends of the scan.
  it('two sections both satisfy the Contact conjunction: matching scans BOTH even when the identity-bearing section is FIRST in vault.sections and the decoy sits AFTER it — FIXTURE: mirrors "matching scans BOTH" (C1/S2, wave 35) with array order reversed relative to that fixture, while $id/order stay the same, so the fill target is unaffected and only the SCAN direction differs; kills qualifyingContactSections(...).slice(-1) (D-M14-13, wave 36, N2)', () => {
    const person = personFx({ $id: 'p1', name: 'Totally Different Name', city: 'Vienna' })
    // Same two sections as the "matching scans BOTH" fixture above (sec-low: order 0, Phone-only,
    // the eventual fill target; sec-high: order 1, holds the matching Email) — only the ARRAY
    // POSITION is swapped, so `sec-high` (identity-bearing) is now first and `sec-low` (decoy for
    // the scan, but still the fill target by order) is now last.
    const target = sectionFx({
      $id: 'sec-low', personId: 'p1', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 0,
      inputs: [{ type: 'fields', label: 'Contact', value: [{ k: 'Phone', v: 'unrelated-phone' }] }],
    })
    const other = sectionFx({
      $id: 'sec-high', personId: 'p1', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 1,
      inputs: [{ type: 'fields', label: 'Contact', value: [{ k: 'Email', v: 'shared@example.com' }] }],
    })
    const vault = importVaultFx({
      people: [person], sections: [other, target], circles: [circleFx({ $id: 'c0', name: 'New People', order: 0 })],
    })
    const incoming = incomingContactFx({ name: 'Nobody At All', email: 'shared@example.com', city: 'Berlin' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    // Matching found the email in `other` (sec-high), the FIRST section in vault.sections — so
    // this is a merge, not a duplicate-person create.
    expect(plan.rows[0].kind).toBe('merge')
    expect(plan.rows[0].personId).toBe('p1')
    const cs = plan.rows[0].contactSection
    expect(cs).not.toBeNull()
    expect(cs?.op).toBe('fill')
    if (cs !== null && cs.op === 'fill') {
      // The fill still targets the LOWER-order section (sec-low), independent of the scan result —
      // matching and filling ask different questions (D-M14-13 wave 35).
      expect(cs.sectionId).toBe('sec-low')
    }
  })

  // T4 CLOSING review (wave 37), finding 3, carried as a residual to whoever next touches this
  // file — that is T5. "One contrived survivor, not blocking: an endpoints-only scan
  // (filter((_, i) => i === 0 || i === last)) survives because no fixture gives a person THREE
  // qualifying Contact sections." Every 2-element fixture above (both "matching scans BOTH" tests)
  // has its identity-bearing section at array index 0 OR index 1 — which, for a 2-element array,
  // IS "index 0 or index length-1" — so an endpoints-only scan is indistinguishable from a full
  // scan there. Only a THIRD element, with the identity evidence in the middle, breaks the tie.
  it('THREE qualifying Contact sections: matching scans ALL of them, not merely the array endpoints — FIXTURE: the identity-bearing section sits in the MIDDLE of vault.sections, with non-matching decoys at both array endpoints (closes the T4 CLOSING review\'s carried residual)', () => {
    const person = personFx({ $id: 'p1', name: 'Totally Different Name', city: 'Vienna' })
    const decoyFirst = sectionFx({
      $id: 'sec-first', personId: 'p1', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 0,
      inputs: [{ type: 'fields', label: 'Contact', value: [{ k: 'Phone', v: 'decoy-first-phone' }] }],
    })
    const middle = sectionFx({
      $id: 'sec-middle', personId: 'p1', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 1,
      inputs: [{ type: 'fields', label: 'Contact', value: [{ k: 'Email', v: 'shared@example.com' }] }],
    })
    const decoyLast = sectionFx({
      $id: 'sec-last', personId: 'p1', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 2,
      inputs: [{ type: 'fields', label: 'Contact', value: [{ k: 'Phone', v: 'decoy-last-phone' }] }],
    })
    const vault = importVaultFx({
      people: [person], sections: [decoyFirst, middle, decoyLast],
      circles: [circleFx({ $id: 'c0', name: 'New People', order: 0 })],
    })
    const incoming = incomingContactFx({ name: 'Nobody At All', email: 'shared@example.com', city: 'Berlin' })
    const plan = planImport({ contacts: [incoming], events: [] }, vault)
    // The identity evidence lives ONLY in the middle section (array index 1 of 3) — an
    // endpoints-only scan (index 0 and index length-1) never sees it, which would wrongly plan a
    // duplicate person (kind: 'create') instead of the correct merge.
    expect(plan.rows[0].kind).toBe('merge')
    expect(plan.rows[0].personId).toBe('p1')
  })
})

// ---------------------------------------------------------------------------------------------
// D-M14-23 — events
// ---------------------------------------------------------------------------------------------

describe('planImport — events (D-M14-23)', () => {
  it('exactly one non-archived match -> create, with the reconstructed sourceSummary', () => {
    const person = personFx({ $id: 'p1', name: 'Lena Marchetti' })
    const vault = importVaultFx({ people: [person] })
    const incoming = incomingEventFx({ firstName: 'Lena', title: 'Gallery opening', date: '2026-09-10' })
    const plan = planImport({ contacts: [], events: [incoming] }, vault)
    const row = plan.events[0]
    expect(row.kind).toBe('create')
    expect(row.personId).toBe('p1')
    expect(row.title).toBe('Gallery opening')
    expect(row.date).toBe('2026-09-10')
    expect(row.sourceSummary).toBe('Lena — Gallery opening')
    expect(row.reason).toBe('')
  })

  it('zero matches -> skip/"no match" — sourceSummary, title AND date are still populated, not blanked (a skip row is what T7 shows the user to explain what was dropped)', () => {
    const vault = importVaultFx({ people: [personFx({ $id: 'p1', name: 'Someone Else' })] })
    const incoming = incomingEventFx({ firstName: 'Nobody', title: 'Coffee', date: '2026-03-03' })
    const plan = planImport({ contacts: [], events: [incoming] }, vault)
    expect(plan.events[0].kind).toBe('skip')
    expect(plan.events[0].reason).toBe('no match')
    expect(plan.events[0].personId).toBe('')
    expect(plan.events[0].sourceSummary).toBe('Nobody — Coffee')
    expect(plan.events[0].title).toBe('Coffee')
    expect(plan.events[0].date).toBe('2026-03-03')
  })

  it('two or more non-archived matches -> skip/"ambiguous first name" — FIXTURE: the seed\'s own Priya collision shape', () => {
    const a = personFx({ $id: 'a', name: 'Priya Nair' })
    const b = personFx({ $id: 'b', name: 'Priya Raman' })
    const vault = importVaultFx({ people: [a, b] })
    const incoming = incomingEventFx({ firstName: 'Priya', title: 'Coffee', date: '2026-04-04' })
    const plan = planImport({ contacts: [], events: [incoming] }, vault)
    expect(plan.events[0].kind).toBe('skip')
    expect(plan.events[0].reason).toBe('ambiguous first name')
    // Only the 'no match' skip pinned personId === '' before this fix — there was no
    // kind==='skip' ⇒ personId==='' invariant covering the ambiguous-first-name arm.
    expect(plan.events[0].personId).toBe('')
    // N7 (wave 34 review): sourceSummary/title/date were unread on this arm — the previous fix
    // wave pinned them on the 'no match' skip only. A skip row is what T7 shows the user to
    // explain what was dropped, and these are blankable on this arm with the suite green.
    expect(plan.events[0].sourceSummary).toBe('Priya — Coffee')
    expect(plan.events[0].title).toBe('Coffee')
    expect(plan.events[0].date).toBe('2026-04-04')
  })

  it('archived people are excluded from the resolution — a match against one non-archived and one ARCHIVED same-first-name person is NOT ambiguous', () => {
    const live = personFx({ $id: 'live', name: 'Dario Kovan', archived: false })
    const gone = personFx({ $id: 'gone', name: 'Dario Ellis', archived: true })
    const vault = importVaultFx({ people: [live, gone] })
    const incoming = incomingEventFx({ firstName: 'Dario', title: 'Studio visit' })
    const plan = planImport({ contacts: [], events: [incoming] }, vault)
    expect(plan.events[0].kind).toBe('create')
    expect(plan.events[0].personId).toBe('live')
  })

  it('exact first-name equality, NOT matchPerson\'s free-prose scan — "Jo Ann" matches neither "Jo Smith" nor "Ann Lee" (the reachable divergence named in wave 21, C-T4-9)', () => {
    const jo = personFx({ $id: 'jo', name: 'Jo Smith' })
    const ann = personFx({ $id: 'ann', name: 'Ann Lee' })
    const vault = importVaultFx({ people: [jo, ann] })
    const incoming = incomingEventFx({ firstName: 'Jo Ann', title: 'Studio visit' })
    const plan = planImport({ contacts: [], events: [incoming] }, vault)
    expect(plan.events[0].kind).toBe('skip')
    expect(plan.events[0].reason).toBe('no match')
  })

  it('firstName equality is trimmed/collapsed/case-folded', () => {
    const person = personFx({ $id: 'p1', name: 'Dario Kovan' })
    const vault = importVaultFx({ people: [person] })
    const incoming = incomingEventFx({ firstName: '  DARIO  ', title: 'Studio visit' })
    const plan = planImport({ contacts: [], events: [incoming] }, vault)
    expect(plan.events[0].kind).toBe('create')
    expect(plan.events[0].personId).toBe('p1')
  })

  it('an event whose exact (personId, title, date) already exists is skip/"duplicate" — FIXTURE: an unrelated decoy event sits at index 0 in vault.events, ahead of the target', () => {
    const person = personFx({ $id: 'p1', name: 'Dario Kovan' })
    const decoy = eventDocFx({ $id: 'e0', personId: 'someone-else', title: 'Unrelated', date: '2020-01-01' })
    const existing = eventDocFx({ $id: 'e1', personId: 'p1', title: 'Studio visit', date: '2026-09-15' })
    const vault = importVaultFx({ people: [person], events: [decoy, existing] })
    const incoming = incomingEventFx({ firstName: 'Dario', title: 'Studio visit', date: '2026-09-15' })
    const plan = planImport({ contacts: [], events: [incoming] }, vault)
    expect(plan.events[0].kind).toBe('skip')
    expect(plan.events[0].reason).toBe('duplicate')
    expect(plan.events[0].personId).toBe('')
    // N8 (wave 34 review): sourceSummary/title/date were unread on the 'duplicate' arm too.
    expect(plan.events[0].sourceSummary).toBe('Dario — Studio visit')
    expect(plan.events[0].title).toBe('Studio visit')
    expect(plan.events[0].date).toBe('2026-09-15')
  })

  // Wave 32 / D-M14-11: the duplicate rule was scoped to `vault.events` only, but its own
  // rationale ("picking the same file twice is an ordinary user action, and silently doubling a
  // calendar is worse than a skip line") applies identically to one file listing the same event
  // twice. Ruled: the check also runs against events already planned as 'create' earlier in the
  // SAME run — first in file order wins, exactly as D-M14-10 resolves two incoming contacts
  // matching one person. FIXTURE: an unrelated decoy is planned first, so the check must scan
  // the whole in-run list, not just its first entry.
  it('two identical events in the SAME file: the first (file order) is planned create, the second is skip/"duplicate" — proves the dedup check also covers INTRA-FILE duplicates (D-M14-11, wave 32)', () => {
    const person = personFx({ $id: 'p1', name: 'Dario Kovan' })
    const vault = importVaultFx({ people: [person] })
    const decoy = incomingEventFx({ firstName: 'Dario', title: 'Coffee', date: '2020-01-01' })
    const first = incomingEventFx({ firstName: 'Dario', title: 'Studio visit', date: '2026-09-15' })
    const second = incomingEventFx({ firstName: 'Dario', title: 'Studio visit', date: '2026-09-15' })
    const plan = planImport({ contacts: [], events: [decoy, first, second] }, vault)
    expect(plan.events[0].kind).toBe('create')
    expect(plan.events[1].kind).toBe('create')
    expect(plan.events[1].personId).toBe('p1')
    expect(plan.events[2].kind).toBe('skip')
    expect(plan.events[2].reason).toBe('duplicate')
    expect(plan.events[2].personId).toBe('')
  })

  // N10 (wave 34 review): every prior intra-file fixture puts the target as the NEWEST entry in
  // plannedInFile at the moment of the duplicate check, so `plannedInFile.some(...)` and
  // `plannedInFile.slice(-1).some(...)` (checking only the LAST planned entry) produce the same
  // result — the mutant survives. FIXTURE: a decoy is planned BOTH before and after the target
  // within the same file, so the target sits in the MIDDLE of plannedInFile when the duplicate is
  // checked, and only a full scan finds it.
  it('the intra-file duplicate check scans the WHOLE in-run list, not just the most-recently-planned entry — FIXTURE: decoys planned both before AND after the target in the same file (kills plannedInFile.slice(-1))', () => {
    const person = personFx({ $id: 'p1', name: 'Dario Kovan' })
    const vault = importVaultFx({ people: [person] })
    const decoyBefore = incomingEventFx({ firstName: 'Dario', title: 'Coffee', date: '2020-01-01' })
    const target = incomingEventFx({ firstName: 'Dario', title: 'Studio visit', date: '2026-09-15' })
    const decoyAfter = incomingEventFx({ firstName: 'Dario', title: 'Lunch', date: '2021-01-01' })
    const duplicateOfTarget = incomingEventFx({ firstName: 'Dario', title: 'Studio visit', date: '2026-09-15' })
    const plan = planImport({ contacts: [], events: [decoyBefore, target, decoyAfter, duplicateOfTarget] }, vault)
    expect(plan.events[0].kind).toBe('create')
    expect(plan.events[1].kind).toBe('create')
    expect(plan.events[2].kind).toBe('create')
    expect(plan.events[3].kind).toBe('skip')
    expect(plan.events[3].reason).toBe('duplicate')
  })

  // P7 (wave 34 review): the same degeneracy against vault.events — every prior fixture puts the
  // target LAST in vault.events, so `.slice(-1)` survives alongside the real `.some(...)`.
  // FIXTURE: decoys on BOTH sides of the target.
  it('the duplicate check against vault.events scans the WHOLE list, not just the last entry — FIXTURE: decoys on BOTH sides of the target in vault.events (kills vault.events.slice(-1))', () => {
    const person = personFx({ $id: 'p1', name: 'Dario Kovan' })
    const decoyBefore = eventDocFx({ $id: 'e0', personId: 'someone-else', title: 'Unrelated Before', date: '2020-01-01' })
    const target = eventDocFx({ $id: 'e1', personId: 'p1', title: 'Studio visit', date: '2026-09-15' })
    const decoyAfter = eventDocFx({ $id: 'e2', personId: 'someone-else-2', title: 'Unrelated After', date: '2021-01-01' })
    const vault = importVaultFx({ people: [person], events: [decoyBefore, target, decoyAfter] })
    const incoming = incomingEventFx({ firstName: 'Dario', title: 'Studio visit', date: '2026-09-15' })
    const plan = planImport({ contacts: [], events: [incoming] }, vault)
    expect(plan.events[0].kind).toBe('skip')
    expect(plan.events[0].reason).toBe('duplicate')
  })

  // D-M14-11, wave 36 (T4 third re-review, N3): the "decoys on BOTH sides" fixture above puts the
  // target in the MIDDLE of `vault.events` (index 1 of 3), which kills `.slice(-1)` but does NOT
  // kill `vault.events.slice(1)` (drop only the first element) — the target isn't at index 0, so
  // dropping index 0 never removes it. No fixture anywhere put the matching stored event AT index 0,
  // so that mutant survived 11 028 tests. FIXTURE: the matching event is `vault.events[0]`, with an
  // unrelated decoy after it.
  it('the duplicate check against vault.events reaches index 0 too, not only the entries after it — FIXTURE: the matching stored event is vault.events[0], with an unrelated decoy after it (kills vault.events.slice(1)) (D-M14-11, wave 36, N3)', () => {
    const person = personFx({ $id: 'p1', name: 'Dario Kovan' })
    const existing = eventDocFx({ $id: 'e0', personId: 'p1', title: 'Studio visit', date: '2026-09-15' })
    const decoyAfter = eventDocFx({ $id: 'e1', personId: 'someone-else', title: 'Unrelated', date: '2020-01-01' })
    const vault = importVaultFx({ people: [person], events: [existing, decoyAfter] })
    const incoming = incomingEventFx({ firstName: 'Dario', title: 'Studio visit', date: '2026-09-15' })
    const plan = planImport({ contacts: [], events: [incoming] }, vault)
    expect(plan.events[0].kind).toBe('skip')
    expect(plan.events[0].reason).toBe('duplicate')
  })

  // D-M14-11, wave 36 (T4 third re-review, N3): the same one-sided gap on the INTRA-FILE half —
  // the "decoys planned both before AND after" fixture puts the target in the middle of
  // `plannedInFile` too, so `plannedInFile.slice(1)` also survived. FIXTURE: the target is planned
  // FIRST in the file (so it is `plannedInFile[0]` when the duplicate check runs), with a decoy
  // planned after it and before the actual duplicate.
  it('the intra-file duplicate check reaches plannedInFile[0] too, not only the entries planned after it — FIXTURE: the target is the FIRST entry planned in the file, with a decoy planned after it (kills plannedInFile.slice(1)) (D-M14-11, wave 36, N3)', () => {
    const person = personFx({ $id: 'p1', name: 'Dario Kovan' })
    const vault = importVaultFx({ people: [person] })
    const target = incomingEventFx({ firstName: 'Dario', title: 'Studio visit', date: '2026-09-15' })
    const decoyAfter = incomingEventFx({ firstName: 'Dario', title: 'Coffee', date: '2020-01-01' })
    const duplicateOfTarget = incomingEventFx({ firstName: 'Dario', title: 'Studio visit', date: '2026-09-15' })
    const plan = planImport({ contacts: [], events: [target, decoyAfter, duplicateOfTarget] }, vault)
    expect(plan.events[0].kind).toBe('create')
    expect(plan.events[1].kind).toBe('create')
    expect(plan.events[2].kind).toBe('skip')
    expect(plan.events[2].reason).toBe('duplicate')
  })

  it('a near-duplicate with a DIFFERENT date is NOT flagged as a duplicate — proves date is part of the identity key', () => {
    const person = personFx({ $id: 'p1', name: 'Dario Kovan' })
    const existing = eventDocFx({ $id: 'e1', personId: 'p1', title: 'Studio visit', date: '2026-09-14' })
    const vault = importVaultFx({ people: [person], events: [existing] })
    const incoming = incomingEventFx({ firstName: 'Dario', title: 'Studio visit', date: '2026-09-15' })
    const plan = planImport({ contacts: [], events: [incoming] }, vault)
    expect(plan.events[0].kind).toBe('create')
  })

  it('a near-duplicate with a DIFFERENT title is NOT flagged as a duplicate — proves title is part of the identity key', () => {
    const person = personFx({ $id: 'p1', name: 'Dario Kovan' })
    const existing = eventDocFx({ $id: 'e1', personId: 'p1', title: 'Coffee', date: '2026-09-15' })
    const vault = importVaultFx({ people: [person], events: [existing] })
    const incoming = incomingEventFx({ firstName: 'Dario', title: 'Studio visit', date: '2026-09-15' })
    const plan = planImport({ contacts: [], events: [incoming] }, vault)
    expect(plan.events[0].kind).toBe('create')
  })

  it('a near-duplicate on a DIFFERENT person (same title/date) is NOT flagged as a duplicate — proves personId is part of the identity key', () => {
    const dario = personFx({ $id: 'dario', name: 'Dario Kovan' })
    const other = personFx({ $id: 'other', name: 'Someone Else' })
    const existing = eventDocFx({ $id: 'e1', personId: 'other', title: 'Studio visit', date: '2026-09-15' })
    const vault = importVaultFx({ people: [dario, other], events: [existing] })
    const incoming = incomingEventFx({ firstName: 'Dario', title: 'Studio visit', date: '2026-09-15' })
    const plan = planImport({ contacts: [], events: [incoming] }, vault)
    expect(plan.events[0].kind).toBe('create')
    expect(plan.events[0].personId).toBe('dario')
  })

  it('planImport never emits reason "no separator" — T3 already filters those out before an IncomingEvent can exist (output-level invariant over a representative batch)', () => {
    const person = personFx({ $id: 'p1', name: 'Dario Kovan' })
    const vault = importVaultFx({ people: [person] })
    const batch: IncomingEvent[] = [
      incomingEventFx({ firstName: 'Dario', title: 'Studio visit', date: '2026-09-15' }),
      incomingEventFx({ firstName: 'Nobody', title: 'Coffee' }),
      incomingEventFx({ firstName: 'Jo Ann', title: 'Studio visit' }),
    ]
    const plan = planImport({ contacts: [], events: batch }, vault)
    for (const row of plan.events) expect(row.reason).not.toBe('no separator')
  })
})

// ---------------------------------------------------------------------------------------------
// D-M14-11 — counts span rows AND events, combined
// ---------------------------------------------------------------------------------------------

describe('planImport — counts span rows AND events, combined (D-M14-11)', () => {
  it('counts reflect the combined outcome of contacts and events with DISTINCT numbers per bucket — kills a mutant that only counts rows', () => {
    const matched = personFx({ $id: 'matched', name: 'Sam Whitaker', bday: '' })
    const ambiguousA = personFx({ $id: 'aa', name: 'Dup Name', bday: '' })
    const ambiguousB = personFx({ $id: 'bb', name: 'Dup Name', bday: '' })
    const eventPerson = personFx({ $id: 'ep', name: 'Lena Marchetti' })
    const vault = importVaultFx({
      circles: [circleFx({ $id: 'c0', name: 'New People', order: 0 })],
      people: [matched, ambiguousA, ambiguousB, eventPerson],
    })
    const contacts = [
      incomingContactFx({ name: 'Sam Whitaker', bday: '1991-05-02' }), // merge
      incomingContactFx({ name: 'Johan Reyes' }), // create
      incomingContactFx({ name: 'Another New Person' }), // create
      incomingContactFx({ name: 'Dup Name', bday: '' }), // ambiguous skip
    ]
    const events = [
      incomingEventFx({ firstName: 'Lena', title: 'Gallery opening', date: '2026-09-10' }), // create
      incomingEventFx({ firstName: 'Nobody', title: 'Coffee' }), // no-match skip
    ]
    const plan = planImport({ contacts, events }, vault)
    expect(plan.counts).toEqual({ create: 3, merge: 1, skip: 2 })
  })

  // C4/C5 (T4 second re-review): the fixture above (and `recount`'s own oracle below) put the
  // skip row LAST in `rows` and the skip event LAST in `events`, so
  // `rows.slice(-1).filter(kind==='skip').length + events.slice(-1).filter(kind==='skip').length`
  // survives alongside the real `.filter(...)` over the whole arrays. FIXTURE: a skip row is
  // followed by a non-skip row, and a skip event is followed by a non-skip event.
  it('counts.skip is not derived from only the LAST row or event — FIXTURE: a skip row is followed by a non-skip row, and a skip event is followed by a non-skip event (kills rows.slice(-1)/events.slice(-1) inside counts.skip)', () => {
    const mira = personFx({
      $id: 'mira', name: 'Mira Kovan', bday: '1961-07-18', city: 'Graz', country: 'Austria', addr: 'Grillparzergasse 4, Graz',
    })
    const lena = personFx({ $id: 'lena', name: 'Lena Marchetti' })
    const vault = importVaultFx({
      circles: [circleFx({ $id: 'c0', name: 'New People', order: 0 })],
      people: [mira, lena],
    })
    const contacts = [
      incomingContactFx({
        name: 'Mira Kovan', bday: '1961-07-18', city: 'Graz', country: 'Austria', addr: 'Grillparzergasse 4, Graz',
      }), // skip / 'nothing to import'
      incomingContactFx({ name: 'Johan Reyes' }), // create
    ]
    const events = [
      incomingEventFx({ firstName: 'Nobody', title: 'Coffee' }), // skip / 'no match'
      incomingEventFx({ firstName: 'Lena', title: 'Gallery opening', date: '2026-09-10' }), // create
    ]
    const plan = planImport({ contacts, events }, vault)
    expect(plan.rows[0].kind).toBe('skip')
    expect(plan.rows[1].kind).toBe('create')
    expect(plan.events[0].kind).toBe('skip')
    expect(plan.events[1].kind).toBe('create')
    expect(plan.counts.skip).toBe(2)
  })
})

// ---------------------------------------------------------------------------------------------
// Purity — required oracle
// ---------------------------------------------------------------------------------------------

describe('planImport — purity (must not mutate its inputs)', () => {
  // Wave 32 / M16: the fill branch — buildContactSectionPlan's op:'fill' path — is the ONE code
  // path that holds a live reference into a vault object (existingInput, straight off
  // vault.sections). A prior fixture with no Contact section never exercised it, so an
  // `existingInput.value.push(...)` planted beside the correct `pairs.push(...)` would have
  // silently mutated the vault undetected. This fixture includes one, so that path runs.
  it('incoming and vault are structurally unchanged after the call, and the plan\'s arrays are not the arrays handed in — FIXTURE: includes a Contact section that gets filled, exercising the only path holding a live reference into a vault object', () => {
    const person = personFx({ $id: 'p1', name: 'Sam Whitaker', bday: '' })
    const circles = [circleFx({ $id: 'c1', name: 'Work', order: 5 }), circleFx({ $id: 'c0', name: 'Family', order: 0 })]
    const contactSection = sectionFx({
      $id: 'secC', personId: 'p1', title: 'Contact', description: 'Imported from vCard', sensitive: false, order: 1,
      inputs: [{ type: 'fields', label: 'Contact', value: [{ k: 'Email', v: '' }] }],
    })
    const sections = [sectionFx({ $id: 's0', personId: 'p1', order: 0 }), contactSection]
    const events = [eventDocFx({ $id: 'e0', personId: 'p1' })]
    const vault: ImportVault = { people: [person], circles, sections, events }
    const contacts = [incomingContactFx({ name: 'Sam Whitaker', bday: '1991-05-02', email: 'new@example.com' })]
    const incomingEvents = [incomingEventFx({ firstName: 'Sam', title: 'Coffee' })]
    const incoming: ImportInput = { contacts, events: incomingEvents }

    const vaultBefore = JSON.parse(JSON.stringify(vault)) as ImportVault
    const incomingBefore = JSON.parse(JSON.stringify(incoming)) as ImportInput

    const plan = planImport(incoming, vault)

    // Sanity: the fill branch actually ran. Otherwise this fixture would silently degrade back
    // into the no-Contact-section case it replaces.
    expect(plan.rows[0].contactSection).not.toBeNull()
    expect(plan.rows[0].contactSection?.op).toBe('fill')

    expect(vault).toEqual(vaultBefore)
    expect(incoming).toEqual(incomingBefore)
    expect(plan.rows).not.toBe(incoming.contacts)
    expect(plan.events).not.toBe(incoming.events)
  })

  it('resolving the fallback circle does not mutate vault.circles in place (the T2/B10 sort-in-place defect, applied to T4)', () => {
    const circles = [circleFx({ $id: 'c1', name: 'Work', order: 5 }), circleFx({ $id: 'c0', name: 'Family', order: 0 })]
    const vault = importVaultFx({ circles })
    planImport({ contacts: [incomingContactFx({ name: 'Johan Reyes' })], events: [] }, vault)
    expect(vault.circles.map((c) => c.$id)).toEqual(['c1', 'c0'])
  })
})

// ---------------------------------------------------------------------------------------------
// Output-level invariants (T2b/T3b rule: prefer these to per-case fixtures — they hold for a
// skip reason added tomorrow)
// ---------------------------------------------------------------------------------------------

describe('planImport — output-level invariants', () => {
  it('every row\'s reason is "" exactly when kind !== "skip", over a batch covering every kind', () => {
    const vault = importVaultFx({
      circles: [circleFx({ $id: 'c0', name: 'New People', order: 0 })],
      people: [
        personFx({ $id: 'sam', name: 'Sam Whitaker', bday: '' }),
        personFx({ $id: 'dup1', name: 'Dup', bday: '' }),
        personFx({ $id: 'dup2', name: 'Dup', bday: '' }),
        personFx({
          $id: 'mira', name: 'Mira Kovan', bday: '1961-07-18', city: 'Graz', country: 'Austria', addr: 'X, Graz',
        }),
      ],
    })
    const contacts = [
      incomingContactFx({ name: 'Sam Whitaker', bday: '1991-05-02' }), // merge
      incomingContactFx({ name: 'Johan Reyes' }), // create
      incomingContactFx({ name: 'Dup', bday: '' }), // ambiguous skip
      incomingContactFx({
        name: 'Mira Kovan', bday: '1961-07-18', city: 'Graz', country: 'Austria', addr: 'X, Graz',
      }), // nothing-to-import skip
    ]
    const plan = planImport({ contacts, events: [] }, vault)
    for (const row of plan.rows) {
      expect(row.reason === '').toBe(row.kind !== 'skip')
    }
  })

  it('every create row has personId === "" and a non-empty circleId, over a batch', () => {
    const vault = importVaultFx({ circles: [circleFx({ $id: 'c0', name: 'New People', order: 0 })] })
    const contacts = [incomingContactFx({ name: 'A' }), incomingContactFx({ name: 'B' }), incomingContactFx({ name: 'C' })]
    const plan = planImport({ contacts, events: [] }, vault)
    for (const row of plan.rows) {
      expect(row.kind).toBe('create')
      expect(row.personId).toBe('')
      expect(row.circleId).not.toBe('')
    }
  })

  it('counts is a recount of rows AND events derived from the plan itself, checked over several distinct plans (not a fixed literal)', () => {
    function recount(plan: { rows: ContactRow[]; events: EventRow[] }) {
      return {
        create: plan.rows.filter((r) => r.kind === 'create').length + plan.events.filter((e) => e.kind === 'create').length,
        merge: plan.rows.filter((r) => r.kind === 'merge').length,
        skip: plan.rows.filter((r) => r.kind === 'skip').length + plan.events.filter((e) => e.kind === 'skip').length,
      }
    }
    const vaultA = importVaultFx({ circles: [circleFx({ $id: 'c0', name: 'New People', order: 0 })] })
    const planA = planImport({ contacts: [incomingContactFx({ name: 'A' })], events: [] }, vaultA)
    expect(planA.counts).toEqual(recount(planA))

    const person = personFx({ $id: 'p1', name: 'Sam Whitaker', bday: '' })
    const vaultB = importVaultFx({ people: [person] })
    const planB = planImport({
      contacts: [incomingContactFx({ name: 'Sam Whitaker', bday: '1991-05-02' })],
      events: [incomingEventFx({ firstName: 'Sam', title: 'Coffee' })],
    }, vaultB)
    expect(planB.counts).toEqual(recount(planB))
  })
})
