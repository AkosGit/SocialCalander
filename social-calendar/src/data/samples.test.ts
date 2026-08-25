import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { demoPeopleInputs, seedNewUser } from './seed'
import type { CircleDoc, PersonDoc, SectionTemplate, TemplateInputType } from './schema'
import { firstName } from '@/src/domain/scope'
import { parseVCard, planImport } from '@/src/domain/portability'

// M14 T0 (D-M14-0): this file lives at social-calendar/src/data/samples.test.ts, so ROOT two
// levels up is social-calendar/. Must be `fileURLToPath(import.meta.url)` first, then plain path
// math — NOT `new URL('../..', import.meta.url)` — mirroring gemini.test.ts's own note: Vite
// rewrites that syntactic pattern into a dev-server `/@fs/...` URL, which then makes
// `fileURLToPath` throw because it is no longer a `file:` URL.
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const SAMPLES_DIR = join(ROOT, 'public', 'samples')

const VCF_PATH = join(SAMPLES_DIR, 'contacts-sample.vcf')
const ICS_PATH = join(SAMPLES_DIR, 'events-sample.ics')
const JSON_PATH = join(SAMPLES_DIR, 'sections-sample.json')

// M14 T0 review fix 10: circle names were hand-typed here — the brief's "never re-type the
// seed's values" rule applies to circles just as much as to people/templates. Derived from the
// real seed instead, so a future circle rename in seed.ts breaks this test rather than silently
// drifting out of sync with it.
const SEED_PLAN = seedNewUser('sample-probe-user')
const CIRCLES: CircleDoc[] = SEED_PLAN.circles.map((c, i) => ({ $id: `c-${i}`, name: c.name, order: c.order }))
const NOW = new Date('2026-08-06T00:00:00.000Z')

// ---------------------------------------------------------------------------
// Small local helpers — a property-line scan, not a general parser. T3 owns
// parseVCard/parseICal; a second parser written here would be the thing T3's own
// tests then quietly agree with (see the brief).
// ---------------------------------------------------------------------------

/** True only when every line break in `content` is a CRLF pair — no bare `\n`. */
function isCRLF(content: string): boolean {
  if (!content.includes('\r\n')) return false
  for (let i = 0; i < content.length; i++) {
    if (content[i] === '\n' && content[i - 1] !== '\r') return false
  }
  return true
}

/** Splits a vCard file into per-entry line arrays (the lines strictly between BEGIN:VCARD/END:VCARD). */
function parseVcardEntries(raw: string): string[][] {
  const lines = raw.split('\r\n')
  const entries: string[][] = []
  let current: string[] | null = null
  for (const line of lines) {
    if (line === 'BEGIN:VCARD') { current = []; continue }
    if (line === 'END:VCARD') { if (current) entries.push(current); current = null; continue }
    if (current) current.push(line)
  }
  return entries
}

function findProp(entry: string[], prefix: string): string | undefined {
  const line = entry.find((l) => l.startsWith(prefix))
  return line === undefined ? undefined : line.slice(prefix.length)
}

/**
 * True when `entry` contains a property whose NAME (the part up to the first `:` or `;`) matches
 * `prefix` (a trailing `:` on `prefix` is stripped, so existing call sites like `hasProp(e,
 * 'EMAIL:')` keep working unchanged). Per D-M14-22's "property parameters are parsed and ignored"
 * paragraph: real exporters write `EMAIL;TYPE=INTERNET:...`, and a naive `startsWith('EMAIL:')`
 * check is blind to that form.
 */
function hasProp(entry: string[], prefix: string): boolean {
  const name = prefix.endsWith(':') ? prefix.slice(0, -1) : prefix
  return entry.some((l) => {
    const sepIdx = l.search(/[:;]/)
    const lineName = sepIdx === -1 ? l : l.slice(0, sepIdx)
    return lineName === name
  })
}

/** Splits an iCal file into per-VEVENT line arrays (the lines strictly between BEGIN:VEVENT/END:VEVENT). */
function parseIcsEvents(raw: string): string[][] {
  const lines = raw.split('\r\n')
  const events: string[][] = []
  let current: string[] | null = null
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') { current = []; continue }
    if (line === 'END:VEVENT') { if (current) events.push(current); current = null; continue }
    if (current) current.push(line)
  }
  return events
}

// ---------------------------------------------------------------------------
// contacts-sample.vcf
// ---------------------------------------------------------------------------

describe('contacts-sample.vcf', () => {
  const raw = readFileSync(VCF_PATH, 'utf8')
  const entries = parseVcardEntries(raw)
  const plans = demoPeopleInputs(CIRCLES, NOW)
  const seedPersonByName = new Map(plans.map((p) => [p.input.name.toLowerCase(), p.input]))

  it('is non-empty, ends with a newline, and uses CRLF line endings', () => {
    expect(raw.length).toBeGreaterThan(0)
    expect(raw.endsWith('\n')).toBe(true)
    expect(isCRLF(raw)).toBe(true)
  })

  it('parses into exactly 4 entries with the 4 expected FN values, in file order', () => {
    expect(entries).toHaveLength(4)
    expect(entries.map((e) => findProp(e, 'FN:'))).toEqual([
      'Sam Whitaker', 'Lena Marchetti', 'Mira Kovan', 'Johan Reyes',
    ])
  })

  it('every entry carries a VERSION:3.0 and an N property', () => {
    for (const entry of entries) {
      expect(findProp(entry, 'VERSION:')).toBe('3.0')
      expect(findProp(entry, 'N:')).toBeDefined()
    }
  })

  it('Sam Whitaker: seeded person exists with bday/city/country/addr all empty — the fill-empty-only claim, checked against the seed', () => {
    const sam = seedPersonByName.get('sam whitaker')
    expect(sam).toBeDefined()
    expect(sam!.bday).toBe('')
    expect(sam!.city).toBe('')
    expect(sam!.country).toBe('')
    expect(sam!.addr).toBe('')

    const entry = entries.find((e) => findProp(e, 'FN:') === 'Sam Whitaker')!
    expect(findProp(entry, 'BDAY:')).toBe('1991-05-02')
    expect(hasProp(entry, 'EMAIL:')).toBe(true)
    expect(hasProp(entry, 'TEL:')).toBe(true)
    expect(hasProp(entry, 'ORG:')).toBe(true)

    // D-M14-0 also credits this row with filling city/country/addr — that claim is carried by the
    // ADR property, so it must be asserted, not merely present in the raw file as a comment.
    expect(hasProp(entry, 'ADR:')).toBe(true)
    const adr = findProp(entry, 'ADR:')!
    const parts = adr.split(';')
    expect(parts[2]).not.toBe('') // street
    expect(parts[3]).not.toBe('') // locality (-> city)
    expect(parts[6]).not.toBe('') // country
  })

  it('Lena Marchetti: BDAY equals her seeded bday, and the sample ADR yields TWO conflicts — city AND addr, checked in both halves (corrected 2026-08-08, wave 32: this claim previously named city alone, the same defect wave 21 fixed in the Sam Whitaker row directly above it)', () => {
    const lena = seedPersonByName.get('lena marchetti')
    expect(lena).toBeDefined()
    expect(lena!.city).not.toBe('')
    expect(lena!.addr).not.toBe('')

    const entry = entries.find((e) => findProp(e, 'FN:') === 'Lena Marchetti')!
    const bday = findProp(entry, 'BDAY:')
    expect(bday).toBe(lena!.bday)

    const adr = findProp(entry, 'ADR:')!
    const street = adr.split(';')[2]
    const locality = adr.split(';')[3]
    // Pin the locality component POSITIVELY (not just "differs from Milan") — split(';')[2]
    // (street) and split(';')[6] (country, 'Italy' — a MATCH, not a conflict) both differ from
    // 'Milan' too, so the seed-relative check alone can't tell a correct index from a wrong one.
    expect(locality).toBe('Rome')
    expect(locality).not.toBe(lena!.city)
    expect(locality).not.toBe('')

    // D-M14-22 derives `addr` as `street, locality` when both are non-empty. Pin the street
    // component POSITIVELY too, and confirm the derived addr — the value planImport would
    // actually compare against the seed — is itself a genuine conflict, not merely "some field
    // differs somewhere in the raw ADR line".
    expect(street).toBe('Via Nazionale 12')
    expect(street).not.toBe('')
    const derivedAddr = `${street}, ${locality}`
    expect(derivedAddr).not.toBe(lena!.addr)
  })

  it('Mira Kovan: BDAY and ADR locality both match the seed, and the entry has no EMAIL/TEL/ORG — nothing to fill, nothing to conflict', () => {
    const mira = seedPersonByName.get('mira kovan')
    expect(mira).toBeDefined()

    const entry = entries.find((e) => findProp(e, 'FN:') === 'Mira Kovan')!
    expect(findProp(entry, 'BDAY:')).toBe(mira!.bday)
    const adr = findProp(entry, 'ADR:')!
    const parts = adr.split(';')
    expect(parts[3]).toBe(mira!.city)
    // D-M14-22: pin BOTH halves of the "skip" claim against the real seed (never retyped) — the
    // locality-only check above lets the country or the street drift into a silent conflict.
    expect(parts[6]).toBe(mira!.country)
    expect(`${parts[2]}, ${parts[3]}`).toBe(mira!.addr)
    expect(hasProp(entry, 'EMAIL:')).toBe(false)
    expect(hasProp(entry, 'TEL:')).toBe(false)
    expect(hasProp(entry, 'ORG:')).toBe(false)
  })

  it('Johan Reyes: no seeded person carries that name (case-insensitively)', () => {
    expect(seedPersonByName.has('johan reyes')).toBe(false)
    const entry = entries.find((e) => findProp(e, 'FN:') === 'Johan Reyes')!
    expect(hasProp(entry, 'EMAIL:')).toBe(true)
    expect(hasProp(entry, 'TEL:')).toBe(true)
    expect(hasProp(entry, 'ORG:')).toBe(true)
  })

  it('every FN meant to match a seeded person resolves to EXACTLY one seeded person', () => {
    for (const name of ['Sam Whitaker', 'Lena Marchetti', 'Mira Kovan']) {
      const matches = plans.filter((p) => p.input.name.toLowerCase() === name.toLowerCase())
      expect(matches).toHaveLength(1)
    }
  })
})

// ---------------------------------------------------------------------------
// D-M14-30(f) (whole-branch review F6): the D-M14-0 fixture table's headline claim — Sam merges,
// Lena merges with two conflicts, Mira skips, Johan creates — is the milestone's own contract, and
// every other test above (deliberately, per this file's own rationale) hand-scans the RAW file
// rather than calling T3/T4's real parser, so nothing anywhere actually runs
// `parseVCard(committed fixture) -> planImport(real-seed vault)` end to end. This is that missing
// join: the REAL parseVCard (T3) and the REAL planImport (T4), against a REAL PersonDoc[] built
// from `demoPeopleInputs` (never hand-retyped — the same "never re-type the seed's values" rule
// the tests above already follow), fed the actual committed file via `readFileSync`.
// ---------------------------------------------------------------------------

describe('D-M14-0 composition oracle: parseVCard(committed fixture) -> planImport(real-seed vault) (D-M14-30(f))', () => {
  const raw = readFileSync(VCF_PATH, 'utf8')
  const plans = demoPeopleInputs(CIRCLES, NOW)
  // A REAL PersonDoc[], never hand-retyped: every field except `$id`/`updatedAt` (which
  // `demoPeopleInputs` never computes — those are assigned only once a document is actually
  // created) comes straight from the plan `applyDemoSeed` itself would create people from.
  const people: PersonDoc[] = plans.map((p, i) => ({ $id: `seed-p-${i}`, updatedAt: NOW.toISOString(), ...p.input }))
  const newPeopleCircle = CIRCLES.find((c) => c.name === 'New People')!

  it("parses with NO warnings and plans exactly {create: 1, merge: 2, skip: 1} against the real seed", () => {
    const { items, warnings } = parseVCard(raw)
    expect(warnings).toEqual([])
    const plan = planImport({ contacts: items, events: [] }, { people, circles: CIRCLES, sections: [], events: [] })
    expect(plan.counts).toEqual({ create: 1, merge: 2, skip: 1 })
  })

  it('Sam Whitaker MERGES, filling all four empty FillableFields, and gets a CREATE Contact section (EMAIL/TEL/ORG)', () => {
    const { items } = parseVCard(raw)
    const plan = planImport({ contacts: items, events: [] }, { people, circles: CIRCLES, sections: [], events: [] })
    const sam = plan.rows.find((r) => r.sourceName === 'Sam Whitaker')!

    expect(sam.kind).toBe('merge')
    expect(sam.personId).toBe(people.find((p) => p.name === 'Sam Whitaker')!.$id)
    expect(sam.fills.map((f) => f.field).sort()).toEqual(['addr', 'bday', 'city', 'country'])
    expect(sam.conflicts).toEqual([])
    expect(sam.contactSection).not.toBeNull()
    if (sam.contactSection !== null) {
      expect(sam.contactSection.op).toBe('create')
      expect(sam.contactSection.pairs.map((p) => p.k)).toEqual(['Email', 'Phone', 'Organisation'])
    }
  })

  it('Lena Marchetti MERGES with EXACTLY the two conflicts city and addr — country is silent (a real match, not a coincidence)', () => {
    const { items } = parseVCard(raw)
    const plan = planImport({ contacts: items, events: [] }, { people, circles: CIRCLES, sections: [], events: [] })
    const lena = plan.rows.find((r) => r.sourceName === 'Lena Marchetti')!

    expect(lena.kind).toBe('merge')
    expect(lena.fills).toEqual([])
    expect(lena.conflicts.map((c) => c.field).sort()).toEqual(['addr', 'city'])
    expect(lena.conflicts.some((c) => c.field === 'country')).toBe(false)
  })

  it('Mira Kovan SKIPS as "nothing to import" — BDAY and ADR both already match the seed', () => {
    const { items } = parseVCard(raw)
    const plan = planImport({ contacts: items, events: [] }, { people, circles: CIRCLES, sections: [], events: [] })
    const mira = plan.rows.find((r) => r.sourceName === 'Mira Kovan')!

    expect(mira.kind).toBe('skip')
    expect(mira.reason).toBe('nothing to import')
  })

  it('Johan Reyes CREATES a new person in the NAMED "New People" circle, with a CREATE Contact section', () => {
    const { items } = parseVCard(raw)
    const plan = planImport({ contacts: items, events: [] }, { people, circles: CIRCLES, sections: [], events: [] })
    const johan = plan.rows.find((r) => r.sourceName === 'Johan Reyes')!

    expect(johan.kind).toBe('create')
    expect(johan.circleId).toBe(newPeopleCircle.$id)
    expect(johan.contactSection).not.toBeNull()
    if (johan.contactSection !== null) expect(johan.contactSection.op).toBe('create')
  })
})

// ---------------------------------------------------------------------------
// events-sample.ics
// ---------------------------------------------------------------------------

describe('events-sample.ics', () => {
  const raw = readFileSync(ICS_PATH, 'utf8')
  const events = parseIcsEvents(raw)
  const plans = demoPeopleInputs(CIRCLES, NOW)

  it('is non-empty, ends with a newline, and uses CRLF line endings', () => {
    expect(raw.length).toBeGreaterThan(0)
    expect(raw.endsWith('\n')).toBe(true)
    expect(isCRLF(raw)).toBe(true)
  })

  it('is a VCALENDAR: first line BEGIN:VCALENDAR, last line END:VCALENDAR, VERSION:2.0 present', () => {
    const rawLines = raw.split('\r\n').filter((l) => l.length > 0)
    expect(rawLines[0]).toBe('BEGIN:VCALENDAR')
    expect(rawLines[rawLines.length - 1]).toBe('END:VCALENDAR')
    expect(rawLines).toContain('VERSION:2.0')
  })

  it('contains exactly 3 VEVENTs, each with a UID, a DTSTAMP and a SUMMARY', () => {
    expect(events).toHaveLength(3)
    for (const event of events) {
      expect(findProp(event, 'UID:')).toBeDefined()
      expect(findProp(event, 'DTSTAMP:')).toBeDefined()
      expect(findProp(event, 'SUMMARY:')).toBeDefined()
    }
  })

  it("the two attachable summaries' first-name halves each match exactly one non-archived seeded person", () => {
    const summaries = events.map((e) => findProp(e, 'SUMMARY:')!)
    const attachable = summaries.filter((s) => s.includes(' — '))
    expect(attachable).toHaveLength(2)
    for (const summary of attachable) {
      const incomingFirstName = summary.split(' — ')[0]
      const matches = plans.filter((p) => !p.input.archived && firstName(p.input.name) === incomingFirstName)
      expect(matches).toHaveLength(1)
    }
  })

  it('the third summary (Team offsite) contains no " — " separator — the skipped-with-a-warning case', () => {
    const summaries = events.map((e) => findProp(e, 'SUMMARY:')!)
    const unattachable = summaries.filter((s) => !s.includes(' — '))
    expect(unattachable).toEqual(['Team offsite'])
  })

  it('every DTSTART is a valid YYYY-MM-DD date in 2026 that collides with no seeded bday month-day', () => {
    const seededMonthDays = new Set(
      plans.map((p) => p.input.bday).filter((b) => b !== '').map((b) => b.slice(5)),
    )
    expect(seededMonthDays.size).toBeGreaterThan(0)

    for (const event of events) {
      const raw8 = findProp(event, 'DTSTART;VALUE=DATE:')!
      expect(raw8).toMatch(/^\d{8}$/)
      const iso = `${raw8.slice(0, 4)}-${raw8.slice(4, 6)}-${raw8.slice(6, 8)}`
      expect(iso).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(iso.slice(0, 4)).toBe('2026')
      expect(seededMonthDays.has(iso.slice(5))).toBe(false)
    }
  })
})

// ---------------------------------------------------------------------------
// sections-sample.json
// ---------------------------------------------------------------------------

// Exhaustiveness both ways: this object literal must supply exactly one key per member of
// TemplateInputType — a missing key fails to compile (Record requires every key), and an extra
// key fails to compile too (excess-property checking on a literal assigned to a Record). If
// schema.ts's TemplateInputType union ever gains or loses a member, this line — not a
// hand-copied array — is what breaks, per the brief's "satisfies-checked const" instruction.
const TEMPLATE_INPUT_TYPE_MEMBERSHIP: Record<TemplateInputType, true> = {
  text: true, tags: true, bullets: true, fields: true, number: true,
  date: true, rdate: true, choice: true, toggle: true, rating: true, link: true, location: true,
}
const ALL_TEMPLATE_INPUT_TYPES = Object.keys(TEMPLATE_INPUT_TYPE_MEMBERSHIP) as TemplateInputType[]

function isSectionTemplateShaped(value: unknown): value is SectionTemplate {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  if (typeof v.title !== 'string' || typeof v.description !== 'string' || typeof v.sensitive !== 'boolean') return false
  // A template with zero inputs is not a usable template — require at least one.
  if (!Array.isArray(v.inputs) || v.inputs.length === 0) return false
  return v.inputs.every((inp: unknown) => {
    if (typeof inp !== 'object' || inp === null) return false
    const i = inp as Record<string, unknown>
    if (typeof i.label !== 'string' || typeof i.type !== 'string') return false
    if (i.type === 'choice') {
      // A choice input with no options key (or an empty options array) has nothing to choose
      // between — require a non-empty array.
      if (!Array.isArray(i.options) || i.options.length === 0) return false
    } else if (i.options !== undefined && !Array.isArray(i.options)) {
      return false
    }
    return true
  })
}

describe('sections-sample.json', () => {
  const raw = readFileSync(JSON_PATH, 'utf8')
  const parsed: unknown = JSON.parse(raw)
  const templates = parsed as SectionTemplate[]
  const seedTitles = new Set(SEED_PLAN.templates.map((t) => t.title.toLowerCase()))

  it('is non-empty and ends with a newline', () => {
    expect(raw.length).toBeGreaterThan(0)
    expect(raw.endsWith('\n')).toBe(true)
  })

  it('parses as an array of exactly 3 objects that structurally satisfy SectionTemplate', () => {
    expect(Array.isArray(parsed)).toBe(true)
    expect(templates).toHaveLength(3)
    for (const t of templates) {
      expect(isSectionTemplateShaped(t)).toBe(true)
    }
  })

  it('covers at least 5 distinct real TemplateInputTypes, and every type string is a member of the union', () => {
    const usedTypes = new Set<string>()
    for (const t of templates) {
      for (const input of t.inputs) {
        expect(ALL_TEMPLATE_INPUT_TYPES).toContain(input.type)
        usedTypes.add(input.type)
      }
    }
    expect(usedTypes.size).toBeGreaterThanOrEqual(5)
  })

  it('covers rdate specifically — the one member that distinguishes TemplateInputType (twelve) from InputType (eleven)', () => {
    const usedTypes = new Set<string>()
    for (const t of templates) {
      for (const input of t.inputs) usedTypes.add(input.type)
    }
    expect(usedTypes.has('rdate')).toBe(true)
  })

  it('contains both a sensitive:true and a sensitive:false template', () => {
    expect(templates.some((t) => t.sensitive === true)).toBe(true)
    expect(templates.some((t) => t.sensitive === false)).toBe(true)
  })

  it('no template title collides with a seeded template title', () => {
    expect(seedTitles.size).toBeGreaterThan(0)
    for (const t of templates) {
      expect(seedTitles.has(t.title.toLowerCase())).toBe(false)
    }
  })

  it("the sample's own titles are unique", () => {
    const titles = templates.map((t) => t.title)
    expect(new Set(titles).size).toBe(titles.length)
  })
})
