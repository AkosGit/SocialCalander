import { SensitiveContentGateway } from '@/src/data/sensitivity'
import type { PersonDoc, SectionDoc, InteractionDoc, CircleDoc, SettingsDoc, SectionInput } from '@/src/data/schema'

// M13 T2 (D-M13-3, D-M13-5..14, D-M13-16): the whole-vault search engine — pure, synchronous,
// side-effect-free (no I/O, no React, no Date.now()/arg-less `new Date()`; every date it formats
// comes from an `at` string in its inputs). src/domain/** is under the 100% branch-coverage
// gate. Per D-M13-1/§16, sensitivity is enforced ONLY via SensitiveContentGateway.readableContentFor
// — this file never writes `section.sensitive && …` itself.

export const SEARCH_RESULT_CAP = 12 // D-M13-7
export const SNIPPET_MAX = 90 // D-M13-8
export const CHIP_EVERYTHING = 'Everything' // D-M13-12 (reserved)
export const CHIP_NOTES = 'Notes' // D-M13-12 (reserved)

// snoozeLabel's precedent (digest.ts:122-125): a module-local MONTHS_SHORT, not
// toLocaleDateString — no file under src/domain/ calls it, and the locale-formatted variant
// lives only in view code. digest.ts's own MONTHS_SHORT is module-private and stays private
// (StatRow.tsx:13's precedent), so this file declares its own rather than importing it.
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export interface SearchData {
  people: PersonDoc[]
  sections: SectionDoc[]
  logs: InteractionDoc[]
  circles: CircleDoc[]
  settings: SettingsDoc | null // null → { hideSensitive: true } (D-M13-6)
}

export interface SearchResult {
  personId: string
  name: string
  hue: number
  badge: string
  snippet: string
}

// D-M13-6: settings: null (the SeedNotice state) is treated as { hideSensitive: true } — fail
// closed, matching seedNewUser's own default.
function effectiveSettings(settings: SettingsDoc | null): { hideSensitive: boolean } {
  return settings ?? { hideSensitive: true }
}

// D-M13-6: case-insensitive `includes`, no tokenizing, no fuzzy matching. `ql` is already
// trim()med + toLowerCase()d by the caller.
function matchesQuery(value: string, ql: string): boolean {
  return value.toLowerCase().includes(ql)
}

function truncate(s: string): string {
  return s.length > SNIPPET_MAX ? `${s.slice(0, SNIPPET_MAX)}…` : s
}

// D-M13-5: active-person set, computed once, in `people` array order (D-M13-7).
function activePeople(data: SearchData): PersonDoc[] {
  return data.people.filter((p) => !p.archived)
}

// D-M13-7: a person's own sections, sorted by `order` then `$id` as the tie-break.
function sectionsFor(data: SearchData, personId: string): SectionDoc[] {
  return data.sections
    .filter((s) => s.personId === personId)
    .sort((a, b) => a.order - b.order || a.$id.localeCompare(b.$id))
}

// D-M13-7: a person's own interaction notes, in `logs` array order (Array#filter preserves it).
function logsFor(data: SearchData, personId: string): InteractionDoc[] {
  return data.logs.filter((l) => l.personId === personId)
}

// D-M13-9: `Meeting note · {Mon} {D}`, the local calendar day of `new Date(at)` (the snoozeLabel
// precedent). N4: `at` fixtures must be pinned at midday UTC so the local day is zone-stable.
function noteBadge(at: string): string {
  const d = new Date(at)
  return `Meeting note · ${MONTHS_SHORT[d.getMonth()]} ${d.getDate()}`
}

// D-M13-3/D-M10-16 §2: `{circleName} · {city}`, no-dangling-separator — city alone when no
// circle name resolves, circle name alone when city is '', '' when both are missing.
function personSnippet(circles: CircleDoc[], person: PersonDoc): string {
  const circleName = circles.find((c) => c.$id === person.circleId)?.name
  if (circleName && person.city) return `${circleName} · ${person.city}`
  if (circleName) return circleName
  if (person.city) return person.city
  return ''
}

// D-M13-3: name OR city, case-insensitive — byte-for-byte the groupByCircle (scope.ts:44-46)
// precedent. country and addr are deliberately NOT consulted.
function personMatches(person: PersonDoc, ql: string): boolean {
  return matchesQuery(person.name, ql) || matchesQuery(person.city, ql)
}

// F4 (whole-branch sweep, MEDIUM): compile-time exhaustiveness guard for sectionMatches's switch
// below. D-M13-10 calls that switch "the exhaustive 11-member SectionInput walk" — true today,
// but the switch has no `default:` and no `never` assertion, so a 12th SectionInput member added
// in M14+ would become silently unsearchable: no compile error, no failing test. A runtime
// `default:` (or a `const _exhaustive: never = input` inside one) would be unreachable code and
// would break the 100% src/domain/** statement+branch coverage gate, so this guard is type-level
// only — it emits nothing at runtime. If SectionInput gains a member not listed in
// HandledSectionInputType, `_SectionInputExhaustivenessCheck` below fails to satisfy `AssertNever`
// and tsc reports the error against THIS line, naming this guard, not some unrelated symptom.
type HandledSectionInputType =
  | 'text' | 'tags' | 'bullets' | 'fields' | 'number'
  | 'date' | 'choice' | 'toggle' | 'rating' | 'link' | 'location'
type AssertNever<T extends never> = T
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- type-only; existence is the check
type _SectionInputExhaustivenessCheck = AssertNever<Exclude<SectionInput['type'], HandledSectionInputType>>

// D-M13-10: the exhaustive 11-member SectionInput walk. Returns the RAW (untruncated) matching
// content strings, in the table's per-type order — one entry per matching content string
// (D-M13-7), never deduped.
function sectionMatches(section: SectionDoc, ql: string): string[] {
  const hits: string[] = []
  for (const input of section.inputs) {
    switch (input.type) {
      case 'text':
        if (matchesQuery(input.label, ql)) hits.push(input.label)
        if (matchesQuery(input.value, ql)) hits.push(input.value)
        break
      case 'tags':
      case 'bullets':
        if (matchesQuery(input.label, ql)) hits.push(input.label)
        for (const v of input.value) {
          if (matchesQuery(v, ql)) hits.push(v)
        }
        break
      case 'fields':
        if (matchesQuery(input.label, ql)) hits.push(input.label)
        for (const pair of input.value) {
          if (matchesQuery(pair.k, ql)) hits.push(`${pair.k}: ${pair.v}`)
          if (matchesQuery(pair.v, ql)) hits.push(`${pair.k}: ${pair.v}`)
        }
        break
      case 'number':
      case 'date':
      case 'toggle':
      case 'rating':
        // D-M13-10: label only — §14 names none of their values.
        if (matchesQuery(input.label, ql)) hits.push(input.label)
        break
      case 'choice':
        if (matchesQuery(input.label, ql)) hits.push(input.label)
        // '' = no selection → contributes nothing; options are NOT searchable.
        if (input.value !== '' && matchesQuery(input.value, ql)) hits.push(input.value)
        break
      case 'link':
        if (matchesQuery(input.label, ql)) hits.push(input.label)
        // display text only — the URL `value` is NOT searchable.
        if (matchesQuery(input.text, ql)) hits.push(input.text)
        break
      case 'location':
        if (matchesQuery(input.label, ql)) hits.push(input.label)
        if (matchesQuery(input.value.place, ql)) hits.push(input.value.place)
        break
    }
  }
  return hits
}

// The single traversal both `search` and `searchAll` share (D-M13-16: "one traversal
// implementation, two exports"). D-M13-11/12: chip semantics decide which of {person rows,
// section content, notes} are walked at all; a section-title chip additionally restricts which
// section's content is walked. An unknown chip string falls through to "restrict to a title that
// matches no section" → [].
function collect(query: string, data: SearchData, chip: string): SearchResult[] {
  const trimmed = query.trim()
  if (trimmed === '') return [] // D-M13-6: empty after trim → [], never "everything"
  const ql = trimmed.toLowerCase()
  const settings = effectiveSettings(data.settings)

  const includePersonRows = chip === CHIP_EVERYTHING
  const includeNotes = chip === CHIP_EVERYTHING || chip === CHIP_NOTES
  const includeSections = chip !== CHIP_NOTES
  const sectionTitleFilter = chip === CHIP_EVERYTHING || chip === CHIP_NOTES ? null : chip

  const results: SearchResult[] = []

  for (const person of activePeople(data)) {
    if (includePersonRows && personMatches(person, ql)) {
      results.push({
        personId: person.$id,
        name: person.name,
        hue: person.hue,
        badge: 'Person',
        snippet: truncate(personSnippet(data.circles, person)),
      })
    }

    if (includeSections) {
      for (const section of sectionsFor(data, person.$id)) {
        if (sectionTitleFilter !== null && section.title !== sectionTitleFilter) continue
        // D-M13-1: the ONLY sensitivity check in this file — never `section.sensitive && …`.
        const readableTitle = SensitiveContentGateway.readableContentFor('search', section, section.title, settings)
        if (readableTitle === null) continue
        for (const raw of sectionMatches(section, ql)) {
          results.push({
            personId: person.$id,
            name: person.name,
            hue: person.hue,
            badge: section.title,
            snippet: truncate(raw),
          })
        }
      }
    }

    if (includeNotes) {
      for (const log of logsFor(data, person.$id)) {
        // D-M13-13: notes carry no sensitivity dimension — never gateway-filtered.
        if (matchesQuery(log.note, ql)) {
          results.push({
            personId: person.$id,
            name: person.name,
            hue: person.hue,
            badge: noteBadge(log.at),
            snippet: truncate(log.note),
          })
        }
      }
    }
  }

  return results
}

// D-M13-16: uncapped — the view needs the true total for resultCountLabel while rendering only
// the capped rows.
export function searchAll(query: string, data: SearchData, chip: string): SearchResult[] {
  return collect(query, data, chip)
}

// D-M13-7: the capped list — a slice of the already-ordered `searchAll` result.
//
// F3 (whole-branch sweep, LOW): this export has no production consumer. The view calls
// `searchAll` directly and applies `.slice(0, SEARCH_RESULT_CAP)` itself, so `resultCountLabel`
// sees the true total rather than the post-cap count (D-M13-16) — that split is correct and
// deliberate, not an oversight to reconcile. `search()` stays exported and fully tested (its own
// suite in search.test.ts) as a documented CONTRACT SURFACE — the capped shape D-M13-7 defines —
// with no current caller outside its own tests. Recorded so a future reader neither deletes it as
// dead code nor "fixes" the view to call it instead (which would silently reintroduce the double
// cap D-M13-16 exists to avoid).
export function search(query: string, data: SearchData, chip: string): SearchResult[] {
  return searchAll(query, data, chip).slice(0, SEARCH_RESULT_CAP)
}

// D-M13-11: ['Everything', ...distinct readable section titles in D-M13-7 order, 'Notes'],
// deduped by exact string (first appearance wins), empty titles skipped. The gateway is the
// ONLY predicate — this is what makes "a chip can't leak the existence of a hidden section" true
// by construction.
//
// F6 (whole-branch sweep, LOW): a section with `title: ''` is therefore skipped HERE (no chip),
// but its content IS still searchable under 'Everything' in `collect` above — a matching hit
// renders with an empty badge. That asymmetry is INTENDED, not accidental: §14 says "all section
// content" matches under Everything with no title-non-empty caveat, and the chip row's job
// (D-M13-11) is only to list distinct, non-empty titles a user can filter by — an empty title has
// nothing to show as a chip label, but it is not sensitive and there is no rule excluding its
// content from the whole-vault sweep. Unreachable on the seed today (every section has a title),
// recorded so a future reader does not "fix" the mismatch by hiding empty-title content too.
export function chipRow(data: SearchData): string[] {
  const settings = effectiveSettings(data.settings)
  const titles: string[] = []
  for (const person of activePeople(data)) {
    for (const section of sectionsFor(data, person.$id)) {
      const title = SensitiveContentGateway.readableContentFor('search', section, section.title, settings)
      if (title === null || title === '') continue
      if (!titles.includes(title)) titles.push(title)
    }
  }
  return [CHIP_EVERYTHING, ...titles, CHIP_NOTES]
}

// D-M13-14: the count label discloses truncation rather than silently showing 12 of 47.
export function resultCountLabel(total: number, shown: number): string {
  if (total === 1) return '1 result'
  if (total === shown) return `${total} results`
  return `${total} results · showing first ${shown}`
}
