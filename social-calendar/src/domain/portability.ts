import type {
  PersonDoc, CircleDoc, SectionDoc, SectionTemplate, SectionInput, Cadence, EventDoc, FieldPair,
} from '../data/schema'
import { REMOVED_VIA_ID } from '../data/schema'
import { formatCadenceInterval } from './cadence'
import { importTemplates } from './sectionTemplates'
import { firstName } from './scope'

// M14 T2 (D-M14-7, D-M14-8, D-M14-26): the whole-vault Markdown export. Pure and synchronous —
// `exportedAt` is INJECTED by the caller (T5's `exportVaultAction`), never read from the clock
// here, the same `demoSections(now)` / `weekDates(…, now)` precedent every other domain module
// follows.
export interface VaultSnapshot {
  people: PersonDoc[]
  circles: CircleDoc[]
  sections: SectionDoc[]
  templates: SectionTemplate[]
  exportedAt: string
}

function header(vault: VaultSnapshot): string {
  return [
    '# Social Calendar export',
    `_Exported ${escapeNewlines(vault.exportedAt)} · ${vault.people.length} people · ${vault.sections.length} sections · ${vault.templates.length} templates_`,
  ].join('\n')
}

// D-M14-26 (C11, T2 fourth review): every string this document interpolates is escaped, not just
// the value — see `escapeNewlines` below for the full rule. `circleName` owns the resolved name,
// so it escapes its own return rather than leaving the call site in `personFieldLines` to remember.
function circleName(circles: CircleDoc[], circleId: string): string {
  return escapeNewlines(circles.find((c) => c.$id === circleId)?.name ?? '—')
}

// City line: whichever of city/country is non-empty when only one is; '' (omit the line
// entirely) when both are empty — the caller decides whether to push it. Each component is
// escaped BEFORE the emptiness filter — escaping a raw '' is still '', so the filter's behaviour
// (and the "only one present" / "both absent" rules) is unaffected.
function cityValue(city: string, country: string): string {
  return [city, country].map(escapeNewlines).filter((s) => s !== '').join(', ')
}

// D-M14-26 (A11, T2 seventh review — "every helper on a rendering path must be total"):
// `formatCadenceInterval` (`cadence.ts`, out of scope for this file — T2 may touch ONLY
// `portability.ts`/`portability.test.ts`) does `cadence.unit.slice(0, -1)` when `every === 1`, and
// throws on a `null`/`undefined` `unit` — a real state, since `person.cadence.unit` is unvalidated
// network data exactly like `input.type` (see the A10 comment above). `every === 1` is not a rare
// case: it is the seeded default for several demo people ("every 1 week"). Rather than editing the
// shared formatter (used by the digest and the profile UI too — the same reason THE INVARIANT
// escapes at this document's own interpolation sites instead of inside `cadence.ts`), the call is
// guarded HERE: a throw falls back to a raw, still-total rendering of the two fields (escaped by
// the caller like every other slot), so a malformed cadence degrades instead of failing the whole
// export.
function cadenceInterval(cadence: Cadence): string {
  try {
    return formatCadenceInterval(cadence)
  } catch {
    // T2b (D-M14-26 corrected, A6): `String(...)` inside a `catch` block is not merely
    // non-total, it is WORSE than non-total here — a second throw inside a catch handler is
    // never caught by that same handler and propagates straight out of `cadenceInterval`,
    // un-exporting the vault. `safeString` (reused, not a second helper) closes it.
    return `${safeString(cadence?.every)} ${safeString(cadence?.unit)}`
  }
}

function personFieldLines(person: PersonDoc, people: PersonDoc[], circles: CircleDoc[]): string[] {
  const lines: string[] = [`- Circle: ${circleName(circles, person.circleId)}`]

  const city = cityValue(person.city, person.country)
  if (city !== '') lines.push(`- City: ${city}`)

  if (person.bday !== '') lines.push(`- Birthday: ${escapeNewlines(person.bday)}`)

  // A10 (T2 sixth review): `person.cadence.unit` is unvalidated network data (`toPersonDoc` copies
  // `raw.cadenceUnit` straight through, the same shape `sectionsRepo.ts:35` has for
  // `SectionInput['type']`) reachable via `peopleRepo.ts:102`'s generic type assertion, and both
  // `every` and `unit` reach this document through `formatCadenceInterval` — escaped HERE, at the
  // interpolation site, not inside `cadence.ts`: that formatter is shared with the digest and the
  // profile UI, and THE INVARIANT is a property of this document, not of that shared formatter.
  lines.push(`- Cadence: every ${escapeNewlines(cadenceInterval(person.cadence))}`)
  lines.push(`- Last contact: ${escapeNewlines(person.lastContactAt)}`)

  if (person.archived) lines.push('- Archived: yes')

  // D-M14-16/D-M14-17: hardDeletePerson tombstones an inbound viaId edge to REMOVED_VIA_ID and
  // deliberately preserves `met` — the story of how they met survives the person. Checked ABOVE
  // the ordinary resolve-or-omit branch below (D-M14-26): the sentinel is unresolvable by
  // construction (no real person is ever created with this $id — D-M14-16), so a check placed
  // after the resolve-or-omit branch could never run; born here as its own top-level branch
  // instead, so the ordering is structural rather than a fact anyone has to remember.
  if (person.viaId === REMOVED_VIA_ID) {
    const metSuffix = person.met !== undefined && person.met !== '' ? ` (${escapeNewlines(person.met)})` : ''
    lines.push(`- Introduced by: a removed contact${metSuffix}`)
  } else {
    const via = person.viaId !== undefined ? people.find((p) => p.$id === person.viaId) : undefined
    if (via !== undefined) {
      const metSuffix = person.met !== undefined && person.met !== '' ? ` (${escapeNewlines(person.met)})` : ''
      lines.push(`- Introduced by: ${escapeNewlines(via.name)}${metSuffix}`)
    }
  }

  return lines
}

function personBlock(person: PersonDoc, people: PersonDoc[], circles: CircleDoc[]): string {
  return [`## ${escapeNewlines(person.name)}`, ...personFieldLines(person, people, circles)].join('\n')
}

// D-M13-7 shape: a person's own sections, sorted by `order` then `$id` — the house tie-break
// (digest.ts:112, gifts.ts:23, search.ts:62) — so two exports of the same vault are byte-stable.
// PURITY (D-M14-26): `.filter()` runs first and returns a fresh array, so `.sort()` reorders that
// copy, never the caller's `vault.sections` — `exportMarkdown` must not mutate its input. Do not
// reorder this chain to `.sort().filter()`: that sorts `sections` (the caller's own array) in
// place before the copy is made.
function sectionsFor(sections: SectionDoc[], personId: string): SectionDoc[] {
  return sections
    .filter((s) => s.personId === personId)
    // A12 (T2 ninth review): `localeCompare` coerces its ARGUMENT but not its RECEIVER — a
    // non-string `a.$id` throws here, and whether a bad `$id` crashes depends on which comparator
    // position it lands in (engine- and array-length-dependent). `safeString(...)` on both sides
    // (T2b, D-M14-26 corrected, A6 — `String(...)` alone is not total, see `escapeNewlines`'s own
    // comment) makes the tiebreak total.
    //
    // A1 (T2b review, D-M14-26 corrected, D1): the PRIMARY key was left non-total. `-` is
    // `ToNumber`, hence `ToPrimitive`, the identical hazard `safeString` exists to close —
    // `{toString: 1}`, `Object.create(null)`, a `Symbol` and a throwing getter all threw straight
    // out of `exportMarkdown` through this operator. `Number(x)` does NOT fix it — `Number(Symbol())`
    // throws too — so the coercion itself must be wrapped: `safeNumber` (below) returns `0` for
    // anything non-finite or throwing.
    //
    // CORRECTED (D-M14-26, "What that does to ordering, stated correctly", S1, T2b RE-review): this
    // comment used to claim mapping non-finite to `0` PRESERVES the existing `order: NaN` behaviour
    // "because `NaN || x` and `0 || x` both fall through to the tiebreak". That is false whenever
    // the OTHER operand is finite — `NaN - 5` is `NaN` (falsy, so `$id` decides) but `0 - 5` is `-5`
    // (TRUTHY, so `order` decides): a `NaN`-order section now renders BEFORE an `order: 5` sibling,
    // where the old `a.order - b.order` comparator rendered it AFTER (`$id`-arbitrary). The rule is:
    // a non-finite or hostile `order` sorts as `0`, which CHANGES its position relative to
    // finite-`order` siblings. Accepted, not merely tolerated — sorting a malformed row
    // deterministically at `0` beats letting `$id` reorder it arbitrarily. See the MIXED-pair
    // oracle in `portability.test.ts` (N2, T2b re-review) that pins this rather than the two
    // both-`NaN` tests above, which cannot distinguish the fallback VALUE from its mere presence.
    .sort((a, b) => safeNumber(a.order) - safeNumber(b.order) || safeString(a.$id).localeCompare(safeString(b.$id)))
}

// An empty string or empty array value renders as '—' (D-M14-26). Shared by every per-type
// formatter below, so the branch is exercised once, regardless of which type calls it.
function orDash(s: string): string {
  return s === '' ? '—' : s
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

// D-M14-26: `SectionInput` is an eleven-member discriminated union — switch on `type` with a
// `const _exhaustive: never = input` default arm, so a twelfth union member is still a COMPILE
// error here (M13-N8 is the standing example of what a hand-maintained parallel list costs — do
// not build a second one; bind to the union itself). But the arm does NOT throw: `sectionsRepo.ts:35`
// parses `inputs` out of a JSON string with an unchecked `as SectionInput[]`, so a stored row of
// an unrecognised type IS reachable here at runtime, and a throw would un-export the ENTIRE vault
// over one strange row — the exact lock-in §15.2's no-lock-in claim exists to prevent. So the
// fallback is lossless instead — but (T2 third review, A6/C8) NOT via `JSON.stringify(value)`:
// `JSON.stringify(undefined)` returns the JS *value* `undefined`, not a string, and this file's
// own `stringify(value: any): string` signature hides that from `tsc`, so a stored row with no
// `value` key at all (the ordinary absent shape — `JSON.stringify` omits undefined-valued
// properties on the way in) rendered the literal token `undefined` into the export. And `value`
// alone drops siblings: seven of the eleven real union members carry data beyond `value`
// (`date.recurring`, `choice.options`, `rating.max`, `link.text`, `location`'s composite), so a
// twelfth almost certainly would too. The fix serializes every field EXCEPT `type` and `label`
// (both are already printed by the line itself) — total, because `JSON.stringify({})` is `"{}"`,
// so the `undefined` hole closes with it — under the input's own raw `type`, initial-capitalised
// exactly like every other line (see `inputLine` below — it derives `{Type}` from `input.type`
// with no second unhandled path of its own).
function formatInputValue(input: SectionInput): string {
  switch (input.type) {
    case 'text':
      return orDash(input.value)
    // A11 (T2 seventh review): `.join`/`.map`/`.place` are property accesses on `input.value`,
    // not string replaces — `orDash`/`escapeNewlines` cannot make them total, because they throw
    // BEFORE either helper ever runs. Same unvalidated-network-data reachability as every other
    // slot on this page (`sectionsRepo.ts:35`'s unchecked `as SectionInput[]` cast covers the
    // whole stored row, `value` included, not just `type`). A non-array/non-object `value`
    // degrades to that type's own ALREADY-established "empty" rendering ('—') rather than
    // introducing a new fallback string — `tags`/`bullets`/`fields` each already render '—' for a
    // genuinely empty array; a malformed one reads the same way.
    //
    // T2b (D-M14-26 corrected, A6): the ARRAY/ELEMENT-shape guards above were never the whole
    // story — `Array.prototype.join` calls `ToString` on EVERY element it joins, and a hostile
    // element (`{toString: 1}`) throws INSIDE `join`, same failure as bare `String(...)` (see
    // `escapeNewlines`'s comment for why). `.map(safeString)` runs the same total coercion this
    // whole file now shares before `join` ever sees the element, so `join` itself only ever
    // touches already-safe strings. Likewise the `fields` pair template literal below: this
    // comment used to (wrongly) claim template-literal interpolation "coerces via String, same
    // total shape as escapeNewlines" — a template literal's interpolation uses the SAME
    // ToPrimitive-based ToString as `+`/bare `String()` calls, NOT the Symbol-accepting
    // special-case the `String()` FUNCTION gets, and both throw identically on `{toString: 1}`. So
    // `p?.k`/`p?.v` are wrapped in `safeString` too, not left to the template literal's own
    // coercion — for a malformed PAIR (e.g. a `null` element) this still degrades to the literal
    // text 'undefined=undefined', unchanged from before.
    case 'tags':
      return orDash((Array.isArray(input.value) ? input.value : []).map(safeString).join(', '))
    case 'bullets':
      return orDash((Array.isArray(input.value) ? input.value : []).map(safeString).join(' / '))
    case 'fields':
      return orDash(
        (Array.isArray(input.value) ? input.value : [])
          .map((p) => `${safeString(p?.k)}=${safeString(p?.v)}`)
          .join(', '),
      )
    // T2b: `String(input.value)` was the exact live throw the T3 final review verified directly —
    // `safeString` reused, not re-derived.
    case 'number':
      return input.value === null ? '—' : safeString(input.value)
    case 'date':
      // D-M14-26: an empty value renders as bare '—' — the (recurring) suffix never appends
      // to it, so this branches ahead of the generic orDash + suffix concatenation.
      // T2b: `input.value + (...)` is string CONCATENATION, which invokes `ToPrimitive` on
      // `input.value` exactly like a bare `String()` call would — a hostile `input.value` throws
      // here even though `input.value === ''` (a strict-equality check, never a coercion) already
      // ran without incident. `safeString(input.value)` first, then concatenate onto an
      // already-safe string.
      return input.value === '' ? '—' : safeString(input.value) + (input.recurring ? ' (recurring)' : '')
    case 'choice':
      return orDash(input.value)
    case 'toggle':
      return input.value ? 'Yes' : 'No'
    // T2b: both `input.value` and `input.max` are unchecked (`sectionsRepo.ts:35`) — the template
    // literal throws on either if hostile, for the same ToPrimitive reason as `fields` above.
    case 'rating':
      return `${safeString(input.value)}/${safeString(input.max)}`
    case 'link':
      // D-M14-26: an empty value (the URL) renders as bare '—' whatever `text` holds — checked
      // ahead of the text branch so `{ text: 'Site', value: '' }` never prints 'Site ()'.
      // T2b: `input.text === ''`/`input.value === ''` are strict-equality checks, never a
      // coercion — so a hostile `text`/`value` sails past them unchanged and only throws once the
      // template literal (or the bare `input.value` return) tries to stringify it. Both interpolations
      // and the bare-value return now go through `safeString`.
      return input.value === '' ? '—' : (input.text === '' ? safeString(input.value) : `${safeString(input.text)} (${safeString(input.value)})`)
    case 'location':
      // A11: `input.value` itself (not just `.place`) can be a malformed non-object — guarded the
      // same way as tags/bullets/fields above, reusing the type's own established '—' for "no
      // place". No coercion happens in THIS arm — `place` (whatever it is) is handed to `orDash`
      // unconverted, and the eventual `escapeNewlines(formatInputValue(input))` call in
      // `inputLine` is what makes it total (T2b), the same as the `text`/`choice` arms above.
      return orDash(input.value?.place ?? '')
    default: {
      const _exhaustive: never = input
      void _exhaustive // the compile guard above is the point of this binding; this keeps it a
      // real reference (not a suppression) so `@typescript-eslint/no-unused-vars` stays silent —
      // a twelfth SectionInput member is still a build-breaking type error at this assignment.
      const unknown = input as unknown as Record<string, unknown>
      const rest: Record<string, unknown> = {}
      for (const [k, v] of Object.entries(unknown)) if (k !== 'type' && k !== 'label') rest[k] = v
      return JSON.stringify(rest)
    }
  }
}

// D-M14-26 — THE INVARIANT (rewritten as an invariant after the T2 fifth review, C13): no
// rendered line may contain a CR/LF except the ones this grammar emits itself, over EVERY string
// this document interpolates — full stop, not an enumerated list. Two prior waves each narrowed
// the rule to the case in front of them (C10: "the input value" only; C11: ten named strings) and
// each time the narrowing was the defect — the fourth review found six more slots the "value-only"
// wording missed, and the fifth found two more (`input.type`, `vault.exportedAt`) the ten-string
// list itself omitted. A new interpolation is covered by the invariant on the day it is written,
// not on the day someone remembers to add it to a list — see the invariant-shaped oracle in
// `portability.test.ts` for why an enumeration of per-slot oracles cannot substitute for this.
// The export's grammar IS its line prefixes (`##` person, `###` section, `- ` field, no prefix at
// all for a section description), so a raw CR/LF inside ANY interpolated string could forge a
// line the reader cannot tell from a real one — `section.description` is the cheapest case: it is
// emitted on its own line with NO prefix, so a description beginning with a newline produces a
// person block that is byte-identical to a real one, not merely similar.
//
// As of this writing the interpolated strings are (descriptive, not normative — see above):
// `person.name` (`personBlock`), the resolved circle name (`circleName`), the city/country pair
// (`cityValue`), `person.bday`, `person.lastContactAt`, the resolved introducer's name and
// `person.met` (`personFieldLines`), the formatted cadence interval (`personFieldLines` — A10, T2
// sixth review: `cadence.unit` reaches this document exactly like `input.type` does, through an
// unvalidated network read, and `cadence.every` rides along in the same composed string),
// `section.title` and `section.description` (`sectionBlock`), `input.label` and `input.type`
// (`inputLine` — `input.type` is arbitrary stored data on the unknown-input path; the eleven real
// arms are safe only because their `type` values are compile-time literals), the input value
// (already escaped inside `formatInputValue`'s callers), and `vault.exportedAt` (`header` — a
// caller-injected parameter this module may not assume the shape of).
//
// Not injective (C12): a string containing the two literal characters `\` `n` and a string
// containing a real newline both render as `\n`. Accepted only because no M14 import arm parses
// the Markdown export back (D-M14-24 takes `SectionTemplate[]`; the vCard/iCal arms take contacts
// and events) — a future importer must backslash-escape (`\` → `\\`) BEFORE relying on this.
//
// The unknown-type arm's own `JSON.stringify` output already contains no raw CR/LF — it escapes
// them to the same two-character `\n` itself — so escaping it again in `inputLine` is a genuine
// no-op there, not a double-escape.
//
// D-M14-26 (A11, T2 seventh review): TOTAL, not partial. Ten call sites feed this unvalidated
// stored data — `toPersonDoc` (`peopleRepo.ts:41-49`) copies raw attributes through a generic
// type assertion over network data, and standing warning 2 records that `scripts/setup-appwrite.ts`
// is broken, so attributes are genuinely absent on existing instances and read back `null` or
// `undefined`. A `string`-typed parameter let `s.replace` throw on either, which reintroduced the
// exact fail-closed export C6 ruled against two paragraphs above these call sites — before the
// escaping waves a `null` attribute rendered `- Birthday: null` (ugly, but the file opened); after
// them it killed the whole export.
//
// CORRECTED (D-M14-26, "'Total' means against ANY value", A6, T3 final review, T2b): `String(s)`
// is NOT the total coercion this comment used to claim. `String({toString: 1})` throws
// `TypeError: Cannot convert object to primitive value` — `ToPrimitive` finds neither `toString`
// nor `valueOf` callable — and `JSON.parse` produces exactly such objects from ordinary text,
// reachable here the same way `section.inputs` already is (`sectionsRepo.ts:35`'s unchecked
// `JSON.parse(raw.payload) as SectionInput[]`). This function now reuses `safeString` (T3, defined
// below — one coercion helper, not two): `try { return String(x) } catch { return '' }`. For
// every value that used to succeed under bare `String()` (a real string, `null`, `undefined`, a
// number, a Symbol — `String()` is spec-cased to accept Symbols even though `+`/a template
// literal/`Array.join` are not), `safeString` returns the IDENTICAL result, so the
// NULL-RENDERING CHOICE below is unchanged. Only the genuinely hostile shapes (`{toString: 1}`, a
// null-prototype object, an object whose `toString`/`valueOf` getter throws) newly degrade to `''`
// instead of crashing the whole export — silent, not visibly-malformed like the null case, but the
// alternative is exactly the fail-closed export C6 ruled against, so degrading is the export's
// existing choice for a malformed *type* (the unknown-SectionInput arm) applied here too.
// NULL-RENDERING CHOICE: `null`/`undefined` render as the LITERAL strings 'null'/
// 'undefined' (what `String()` produces), not as empty. This matches the pre-escaping-wave
// behaviour every other loader in this app already exhibits for a missing attribute (the app never
// silently blanks out a corrupt field elsewhere), and it keeps a malformed record visibly
// malformed in the exported artifact — a human reading `- Birthday: null` can tell something is
// wrong with that person's row; `- Birthday:` with nothing after it reads as a rendering bug, not
// a data problem. (Silently substituting '' was equally spec-compliant — D-M14-26 says either
// satisfies it — this is the one this fix chose.)
function escapeNewlines(s: unknown): string {
  return safeString(s).replace(/\r\n|\r|\n/g, '\\n')
}

// D-M14-26 fifth review (A8): `input.type` is escaped too, not only `input.label` and the value.
// The eleven real arms are safe only because their `type` values are compile-time literals; the
// unknown-input arm's `type` is arbitrary stored data (`sectionsRepo.ts:35` parses `inputs` with
// an unchecked `as SectionInput[]`), so it is reachable exactly like every other forgeable slot.
//
// D-M14-26 "Where the boundary sits" (T2 eighth review, ruled 2026-08-07): a malformed ELEMENT
// inside `section.inputs` is IN scope and must not throw — `sectionsRepo.ts:35`'s unchecked
// `JSON.parse(raw.payload) as SectionInput[]` makes a stored `[null]` exactly as reachable as the
// unknown `type` string the switch below already tolerates. But THIS function reads `input.type`
// before the switch (or even its own `default:` fallback) ever runs, so a `null`/`undefined`
// element crashed the whole export before either could help it — the guard has to sit here, at the
// top, not inside `formatInputValue`, which leaves that arm's `never` exhaustiveness binding
// (hardened across four review waves) untouched, exactly as the spec asks.
//
// The check is JS's own object/primitive line — "not a non-null object" — not a SectionInput-shape
// check: `null`, `undefined`, a number, a string and a boolean are all caught here, because every
// one of them either throws on `.type` (`null`/`undefined`) or would otherwise fall through to the
// unknown-type arm's `Object.entries`, which walks a bare primitive's own enumerable properties
// (none for a number, one per character for a string) into a confusing, inconsistent line.
//
// An ARRAY also takes this guard (A13, T2 ninth review — corrected from the eighth wave's comment
// here, which claimed the unknown-type arm "already renders it losslessly"; that claim was false).
// An array IS a non-null object (`typeof [] === 'object'`), so it used to
// fall through to the unknown-type arm: `input.type` on an array reads `undefined` without
// throwing, so the arm rendered `_Undefined_ **undefined**: {...}` — the literal token `undefined`
// in BOTH the type slot and the label slot, which is exactly what that arm's own rule (never
// `[object Object]`, never a bare `undefined`) forbids. And `Object.entries` walks the array's
// numeric indices into a plain object, so `JSON.stringify` turned `[1, 2]` into `{"0":1,"1":2}`,
// destroying the fact that it was ever an array — not lossless. So the predicate adds
// `Array.isArray(input)`, and an array now renders through this same placeholder, carrying its own
// JSON (which, unlike the rebuilt-object path, preserves its array shape: `[1,2]` stays `[1,2]`).
//
// The placeholder carries the malformed element's own JSON, exactly as the unknown-type arm does
// for a malformed OBJECT — and for the same reason `JSON.stringify` is piped through
// `escapeNewlines` rather than interpolated raw: `JSON.stringify(undefined)` is the JS *value*
// `undefined`, not a string (the same `stringify(value: any): string` signature hole the T2 third
// review, A6, found on the unknown-input arm), so `escapeNewlines` — which takes `unknown` and
// coerces via `String()` (A11) — is what makes this total rather than a second `undefined`-shaped
// landmine. Routing through `escapeNewlines` also means the placeholder cannot forge a line any
// more than any other slot on this page can: the same escaping, not a special case.
function inputLine(input: SectionInput): string {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return `_Malformed_ **input**: ${escapeNewlines(JSON.stringify(input))}`
  }
  return `_${capitalize(escapeNewlines(input.type))}_ **${escapeNewlines(input.label)}**: ${escapeNewlines(formatInputValue(input))}`
}

function sectionBlock(section: SectionDoc): string {
  const lines: string[] = [`### ${escapeNewlines(section.title)}`]
  if (section.sensitive) lines.push('> ⚠ Sensitive — this section\'s content is included below.')
  if (section.description !== '') lines.push(escapeNewlines(section.description))
  // A11 (T2 seventh review): `section.inputs` is `JSON.parse(raw.payload) as SectionInput[]`
  // (`sectionsRepo.ts:35`) — an unchecked cast over parsed JSON, the same reachability argument
  // this file already makes for `input.type`. This guard covers the ARRAY itself being malformed:
  // a stored payload whose top-level value is not an array would make `for...of` throw "is not
  // iterable" before any per-input line ever rendered, so one corrupt `inputs` field degrades to a
  // sectionless block instead of un-exporting the person (and the rest of the vault behind them).
  //
  // A malformed ELEMENT inside an otherwise-real array is a SEPARATE case — corrected 2026-08-07
  // (D-M14-26, "Where the boundary sits", T2 eighth review) after this comment claimed each
  // per-type arm above already tolerated it. That claim was false: `inputLine` reads `input.type`
  // before any per-type arm — or even the switch's own `default:` fallback — ever runs, so an
  // element like `null` crashed the export before either could help it. That case is now guarded
  // inside `inputLine` itself, at its own top, before its switch.
  for (const input of Array.isArray(section.inputs) ? section.inputs : []) lines.push(inputLine(input))
  return lines.join('\n')
}

// D-M14-26: plain `SectionTemplate[]` — no `$id` — an id from one account means nothing in
// another, so the export never carries `SectionTemplateDoc`.
function templatesBlock(templates: SectionTemplate[]): string {
  return ['## Section templates', '```json', JSON.stringify(templates, null, 2), '```'].join('\n')
}

export function exportMarkdown(vault: VaultSnapshot): string {
  const blocks: string[] = [header(vault)]
  for (const person of vault.people) {
    blocks.push(personBlock(person, vault.people, vault.circles))
    for (const section of sectionsFor(vault.sections, person.$id)) {
      blocks.push(sectionBlock(section))
    }
  }
  blocks.push(templatesBlock(vault.templates))
  return `${blocks.join('\n\n')}\n`
}

// ============================================================================================
// M14 T3 (D-M14-27): import parsing — parseVCard / parseICal / parseVaultJson.
//
// Pure, synchronous, no I/O, no clock, no browser API. All three take the file's TEXT (reading
// a File into a string is T7's job) and are FORGIVING PER ITEM (D14): one malformed entry warns
// and is skipped, valid entries in the same file still land. NO INPUT MAY THROW (D-M14-27's
// mirror of D-M14-26's export invariant) — every helper on a parse path is total.
//
// T3/T4 BOUNDARY: this file knows nothing about the vault. No matching, no ambiguity, no
// fill-vs-conflict, no person ids. `parseICal` returns `firstName`; resolving it is T4's job.
// ============================================================================================

export interface IncomingContact {
  name: string
  bday: string
  city: string
  country: string
  addr: string
  email: string
  phone: string
  org: string
}

export interface IncomingEvent {
  firstName: string
  title: string
  date: string
}

export interface ParseResult<T> { items: T[]; warnings: string[] }

// D-M14-27 "NO INPUT MAY THROW" starts before any of the three parsers even reach their own
// body (T3 review, A2): `String(x)` itself throws when `x` is an object with neither an
// inherited nor own `toString`/`valueOf` (`Object.create(null)`) or when either is hostile and
// throws. The `text: string` parameter each entry point declares is a TYPE annotation that
// erases at runtime (M14-N2 precedent) — a caller reached through an `as unknown as string` cast,
// or an untyped file read, can still hand a parser something that is not a string at all.
//
// This same hazard reaches `truncateForWarning` below, not only the three entry points (A5, T3
// re-review): `parseVaultJson`'s per-input validation reads `rec.type` straight off
// `JSON.parse`'s output with no cast at all — an ordinary JSON file, e.g.
// `[{"title":"T","inputs":[{"label":"L","type":{"toString":1}}]}]`, produces an object whose own
// `toString` is the non-callable number `1`, and `String()` throws
// ("Cannot convert object to primitive value") because `ToPrimitive` finds nothing callable. So
// `safeString` is defined here, ABOVE `truncateForWarning`, and every raw coercion downstream of
// a parse boundary — the three entry points AND `truncateForWarning` — goes through it.
//
// T2b (D-M14-26 corrected, A6): this function is no longer T3-exclusive. `exportMarkdown`'s own
// `escapeNewlines`/`cadenceInterval`/`sectionsFor`/`formatInputValue` (all above, in the T2
// section of this file) reuse it too — a JS function declaration is hoisted, so the earlier
// call sites work even though this definition sits below them textually. One coercion helper for
// the whole file, per the task's own instruction not to write a second one.
function safeString(x: unknown): string {
  try {
    return String(x)
  } catch {
    return ''
  }
}

// A1 (T2b review, D-M14-26 corrected, D1): the numeric-arithmetic sibling of `safeString`, for
// `sectionsFor`'s comparator (above, in the T2 section of this file — hoisting makes this earlier
// call site legal even though this definition sits below it textually, same as `safeString`
// itself). `-` is `ToNumber`, hence `ToPrimitive`, the identical hazard `safeString` closes for
// `ToString` — and `Number(x)` alone does NOT fix it: `Number(Symbol())` throws exactly like `x -
// y` does. Non-finite (including a throwing coercion) maps to `0`.
//
// CORRECTED (D-M14-26, S1, T2b RE-review): this comment used to claim that fallback PRESERVES the
// already-accepted `order: NaN` behaviour "like `NaN` before it, falling through `0 || x` / `NaN
// || x` to the tiebreak". False whenever the OTHER operand is finite: `NaN - 5` is falsy (`$id`
// decides) but `0 - 5` is truthy (`order` decides) — see `sectionsFor`'s own comment above for the
// full correction and the demonstration. The degraded VALUE `0` is deliberate, not merely a stand-
// in for "didn't crash": it sorts a malformed `order` deterministically instead of leaving it to
// an arbitrary `$id` reorder, and it is pinned by a MIXED finite/non-finite oracle (N2,
// `portability.test.ts`), not by a both-`NaN` fixture that cannot see the fallback's actual value.
function safeNumber(x: unknown): number {
  try {
    const n = Number(x)
    return Number.isFinite(n) ? n : 0
  } catch {
    return 0
  }
}

// D-M14-27 "Warnings never embed unbounded file content": any file-derived fragment inside a
// warning is trimmed, its CR/LF replaced by the two characters `\n` (same rule as this file's
// own `escapeNewlines`, for the same forgery/size reason), and truncated to at most 60
// characters with an ellipsis. `safeString`, not bare `String()` (A5) — see that function's own
// comment: `raw` here reaches this from `JSON.parse`'d data with no cast guaranteeing a string,
// and a non-callable own `toString` throws under bare `String()`.
function truncateForWarning(raw: unknown): string {
  const escaped = safeString(raw).trim().replace(/\r\n|\r|\n/g, '\\n')
  return escaped.length > 60 ? `${escaped.slice(0, 60)}…` : escaped
}

// RFC 6350 §3.2 (vCard) / RFC 5545 §3.1 (iCal) line unfolding: a line beginning with a space or
// tab continues the previous physical line, and the single leading whitespace character is
// dropped. Both formats fold identically, so one function serves both parse arms — this is the
// exact inverse of `events.ts`'s `foldLine`. Total: an empty/whitespace-only text yields no
// lines to iterate, never a throw.
function unfold(text: string): string[] {
  const rawLines = text.split(/\r\n|\r|\n/)
  const lines: string[] = []
  for (const raw of rawLines) {
    if (lines.length > 0 && (raw.startsWith(' ') || raw.startsWith('\t'))) {
      lines[lines.length - 1] += raw.slice(1)
    } else {
      lines.push(raw)
    }
  }
  return lines
}

// Scans `s` for the first occurrence of `target` that is not itself escaped (an odd number of
// immediately-preceding backslashes means the char is escaped). Shared by the property
// name/value split and by `splitUnescaped` below — both need "is this delimiter real" logic.
function findUnescaped(s: string, target: string): number {
  for (let i = 0; i < s.length; i++) {
    if (s[i] !== target) continue
    let backslashes = 0
    let j = i - 1
    while (j >= 0 && s[j] === '\\') { backslashes++; j-- }
    if (backslashes % 2 === 0) return i
  }
  return -1
}

// D-M14-27/D-M14-22 vCard lexing, shared by the iCal arm too (DTSTART;VALUE=DATE: needs the
// same "name up to the first `:` or `;`" rule `ADR;TYPE=HOME:` does). A property line matches
// on its name up to the first `:` or `;` (whichever is earlier), upper-cased for comparison;
// parameters between the name and the `:` are discarded.
function propertyName(line: string): string {
  const colonIdx = line.indexOf(':')
  const semiIdx = line.indexOf(';')
  const candidates = [colonIdx, semiIdx].filter((i) => i !== -1)
  const end = candidates.length > 0 ? Math.min(...candidates) : line.length
  return line.slice(0, end).toUpperCase()
}

// The value is everything after the first UNESCAPED `:` — a line with no colon at all (a stray
// malformed line) has no value.
function propertyValue(line: string): string {
  const idx = findUnescaped(line, ':')
  return idx === -1 ? '' : line.slice(idx + 1)
}

// Unescapes `\\`, `\;`, `\,` and `\n`/`\N` (-> real newline) — the exact set `icsEscape`
// (events.ts:197) writes on export, so vCard values and iCal values share one unescaper.
// Total: a lone trailing backslash (no following char) is left as a literal backslash by the
// regex simply not matching it, never a throw.
function unescapeValue(s: string): string {
  return s.replace(/\\(.)/g, (whole, c: string) => {
    if (c === 'n' || c === 'N') return '\n'
    if (c === '\\' || c === ';' || c === ',') return c
    return whole
  })
}

// Splits `s` on unescaped occurrences of a single-character `sep` (used for vCard's structured
// `ADR`/`N` values) — an escaped separator (`\;`) stays inside its component and is unescaped
// later by the caller, not treated as a boundary.
function splitUnescaped(s: string, sep: string): string[] {
  const parts: string[] = []
  let current = ''
  for (let i = 0; i < s.length; i++) {
    if (s[i] === sep) {
      let backslashes = 0
      let j = i - 1
      while (j >= 0 && s[j] === '\\') { backslashes++; j-- }
      if (backslashes % 2 === 0) {
        parts.push(current)
        current = ''
        continue
      }
    }
    current += s[i]
  }
  parts.push(current)
  return parts
}

interface RawProperty { name: string; value: string }

// A blank line needs no explicit skip (T3 review, B9d — the guard that used to live here was an
// EQUIVALENT mutant, not a real branch): `propertyName('')` is `''`, which matches none of the
// `case` arms either `buildContact` or `buildEvent` switches on, so it already falls through to
// their own no-op `default:` — deleting the special case changes nothing observable.
function parseProperties(lines: string[]): RawProperty[] {
  return lines.map((line) => ({ name: propertyName(line), value: propertyValue(line) }))
}

// `ordinal` (T3 review, A3) is the 1-based BEGIN occurrence that opened this block — carried on
// the block itself so a caller numbering a "vCard entry N"/"iCal event N" warning uses the SAME
// counting scheme `warnFor`'s dangling-BEGIN warning already does. Before this fix the caller
// numbered a closed block by its INDEX among successfully-closed blocks, which drifts from the
// BEGIN ordinal the moment any earlier block dangles — two different cards could both be
// reported as "entry 1".
interface Block { lines: string[]; ordinal: number }

// Shared BEGIN:TAG / END:TAG block splitter for both vCard (VCARD) and iCal (VEVENT). A BEGIN
// with no matching END warns (via `warnFor`) and the incomplete block is skipped; lines outside
// any block are ignored silently. `warnFor` receives the 1-based ordinal of the BEGIN that never
// closed, counted by BEGIN occurrence — so a truncated file's dangling final block is still
// named correctly even when earlier blocks closed normally.
function splitBlocks(lines: string[], beginTag: string, endTag: string, warnings: string[], warnFor: (ordinal: number) => string): Block[] {
  const blocks: Block[] = []
  let current: string[] | null = null
  let currentOrdinal = 0
  let started = 0
  for (const rawLine of lines) {
    const upper = rawLine.trim().toUpperCase()
    if (upper === beginTag) {
      if (current !== null) warnings.push(warnFor(currentOrdinal))
      started++
      current = []
      currentOrdinal = started
      continue
    }
    if (upper === endTag) {
      if (current !== null) {
        blocks.push({ lines: current, ordinal: currentOrdinal })
        current = null
      }
      continue
    }
    if (current !== null) current.push(rawLine)
  }
  if (current !== null) warnings.push(warnFor(currentOrdinal))
  return blocks
}

// Validates a 4-digit-year/2-digit-month/2-digit-day triple (month 01-12, day 01-31 — no
// per-month day-count check, exactly as D-M14-27 specifies) and formats it 'YYYY-MM-DD'.
// Shared by BDAY and DTSTART normalisation below — both need the identical range check.
function normalizeYMD(y: string, mo: string, d: string): string | null {
  const moN = Number(mo)
  const dN = Number(d)
  if (moN < 1 || moN > 12 || dN < 1 || dN > 31) return null
  return `${y}-${mo}-${d}`
}

const BDAY_ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const BDAY_BASIC_RE = /^(\d{4})(\d{2})(\d{2})$/

// D-M14-22 BDAY normalisation: accepts 'YYYY-MM-DD' and basic 'YYYYMMDD'; everything else
// (a '--MMDD' floating birthday, a datetime, a partial date) is null (dropped with a warning by
// the caller, never guessed).
function normalizeBday(raw: string): string | null {
  const m = BDAY_ISO_RE.exec(raw) ?? BDAY_BASIC_RE.exec(raw)
  return m ? normalizeYMD(m[1], m[2], m[3]) : null
}

// vCard N component order is Family;Given;Additional;Prefix;Suffix (RFC 6350 §6.2.2) — index 0
// is family, index 1 is given. The mutant table's own regression case: `N:Whitaker;Sam;;;` must
// give 'Sam Whitaker', not 'Whitaker Sam'.
function nameFromN(value: string): { given: string; family: string } {
  // `splitUnescaped` always returns at least one element (even for '') — index 0 is never
  // undefined, so only the SECOND component needs the `?? ''` default for a bare N value with
  // no semicolons at all.
  const parts = splitUnescaped(value, ';').map(unescapeValue)
  return { family: parts[0], given: parts[1] ?? '' }
}

// D-M14-22 ADR decomposition: PO Box;Extended;Street;Locality;Region;PostalCode;Country
// (RFC 6350 §6.3.1) — city is component 4 (index 3, "locality"), country is component 7
// (index 6). addr is 'street, locality' when both are non-empty, else whichever is, else ''.
function decomposeAdr(value: string): { city: string; country: string; addr: string } {
  const parts = splitUnescaped(value, ';').map(unescapeValue)
  const street = parts[2] ?? ''
  const city = parts[3] ?? ''
  const country = parts[6] ?? ''
  const addr = street !== '' && city !== '' ? `${street}, ${city}` : (street || city)
  return { city, country, addr }
}

// Builds one IncomingContact from one card's already-lexed properties, or null when the card
// has no usable name (D-M14-27: "a card with neither [FN nor N] is skipped"). Duplicate
// EMAIL/TEL/ORG/BDAY/ADR: first occurrence wins, each later one warns and is dropped
// (D-M14-22) — collected into arrays here so the warning can name the FINAL resolved contact
// name even when the duplicate property appears before FN/N in file order.
function buildContact(props: RawProperty[], ordinal: number, warnings: string[]): IncomingContact | null {
  let fn: string | undefined
  let given = ''
  let family = ''
  let nSeen = false
  const bdays: string[] = []
  const adrs: string[] = []
  const emails: string[] = []
  const phones: string[] = []
  const orgs: string[] = []

  for (const p of props) {
    switch (p.name) {
      case 'FN':
        // D-M14-27 "Duplicate properties" (added 2026-08-07, C5; T3 review, A4): first
        // NON-EMPTY FN wins, silently. A leading empty `FN:` (real exporters occasionally emit
        // one before the populated line) must not lock in '' and discard a real FN — or a real
        // N — that follows.
        if (fn === undefined) {
          const unescaped = unescapeValue(p.value)
          if (unescaped.trim() !== '') fn = unescaped
        }
        break
      case 'N':
        if (!nSeen) {
          nSeen = true
          const n = nameFromN(p.value)
          given = n.given
          family = n.family
        }
        break
      case 'BDAY':
        bdays.push(p.value)
        break
      case 'ADR':
        adrs.push(p.value)
        break
      case 'EMAIL':
        emails.push(unescapeValue(p.value))
        break
      case 'TEL':
        phones.push(unescapeValue(p.value))
        break
      case 'ORG':
        orgs.push(unescapeValue(p.value))
        break
      default:
        break
    }
  }

  const fnTrimmed = fn?.trim() ?? ''
  const name = fnTrimmed !== '' ? fnTrimmed : `${given} ${family}`.trim()
  if (name === '') {
    warnings.push(`vCard entry ${ordinal} has no FN or N — skipped`)
    return null
  }
  // D-M14-27 "Warnings never embed unbounded file content" (T3 review, A1): `name` is itself a
  // file-derived fragment (FN/N property values, unescaped — `unescapeValue` turns a literal
  // `\n` into a real newline BEFORE it lands here), so every warning that names the contact
  // truncates and CR/LF-escapes it exactly like every other file-derived fragment on this path.
  // Computed once — every warning below reuses the same truncated/escaped form.
  const safeName = truncateForWarning(name)

  let bday = ''
  if (bdays.length > 0) {
    const normalized = normalizeBday(unescapeValue(bdays[0]))
    if (normalized === null) {
      warnings.push(`${safeName}: BDAY "${truncateForWarning(bdays[0])}" is not a recognised date — dropped`)
    } else {
      bday = normalized
    }
    for (let i = 1; i < bdays.length; i++) {
      warnings.push(`${safeName}: duplicate BDAY "${truncateForWarning(bdays[i])}" ignored`)
    }
  }

  let city = ''
  let country = ''
  let addr = ''
  if (adrs.length > 0) {
    const decomposed = decomposeAdr(adrs[0])
    city = decomposed.city
    country = decomposed.country
    addr = decomposed.addr
    for (let i = 1; i < adrs.length; i++) warnings.push(`${safeName}: duplicate ADR ignored`)
  }

  let email = ''
  if (emails.length > 0) {
    email = emails[0]
    for (let i = 1; i < emails.length; i++) warnings.push(`${safeName}: duplicate EMAIL ignored`)
  }

  let phone = ''
  if (phones.length > 0) {
    phone = phones[0]
    for (let i = 1; i < phones.length; i++) warnings.push(`${safeName}: duplicate TEL ignored`)
  }

  let org = ''
  if (orgs.length > 0) {
    org = orgs[0]
    for (let i = 1; i < orgs.length; i++) warnings.push(`${safeName}: duplicate ORG ignored`)
  }

  return { name, bday, city, country, addr, email, phone, org }
}

export function parseVCard(text: string): ParseResult<IncomingContact> {
  // Total coercion at the boundary (T3 review, A2): `safeString`, not a bare `String(text)` —
  // see its own comment for why `String()` alone is not total.
  const safeText = safeString(text)
  const warnings: string[] = []
  const lines = unfold(safeText)
  const cards = splitBlocks(
    lines, 'BEGIN:VCARD', 'END:VCARD', warnings,
    (ordinal) => `vCard entry ${ordinal} has BEGIN:VCARD with no matching END:VCARD — skipped`,
  )
  const items: IncomingContact[] = []
  // T3 review, A3: numbered by the card's own BEGIN ordinal, not by its index among
  // successfully-closed cards — the two schemes diverge the moment an earlier BEGIN dangles.
  cards.forEach((card) => {
    const contact = buildContact(parseProperties(card.lines), card.ordinal, warnings)
    if (contact !== null) items.push(contact)
  })
  return { items, warnings }
}

// D-M14-23: the exact separator `evDisplay` emits (events.ts:74) and `toICS` writes —
// SPACE, EM DASH (U+2014), SPACE — so an export/import round-trip is closed.
const SUMMARY_SEPARATOR = ' — '

const DTSTART_BASIC_RE = /^(\d{4})(\d{2})(\d{2})$/
const DTSTART_DATETIME_RE = /^(\d{4})(\d{2})(\d{2})T\d{6}Z?$/

// D-M14-23 DTSTART normalisation: accepts 'YYYYMMDD' and 'YYYYMMDDTHHMMSS[Z]' (the date part is
// taken) — anything else is null (missing/unparseable DTSTART warns and skips the event).
function normalizeDtstart(raw: string): string | null {
  const m = DTSTART_BASIC_RE.exec(raw) ?? DTSTART_DATETIME_RE.exec(raw)
  return m ? normalizeYMD(m[1], m[2], m[3]) : null
}

// Builds one IncomingEvent from one VEVENT's already-lexed properties, or null when the event
// is unusable (no SUMMARY, no separator, an empty half, or no/unparseable DTSTART) — each case
// warns and the event is skipped, D15's "never guess" house rule. RRULE and every other
// property are ignored silently (D-M14-23) — not read here at all.
function buildEvent(props: RawProperty[], ordinal: number, warnings: string[]): IncomingEvent | null {
  let summary: string | undefined
  let dtstart: string | undefined
  for (const p of props) {
    switch (p.name) {
      case 'SUMMARY':
        if (summary === undefined) summary = unescapeValue(p.value)
        break
      case 'DTSTART':
        if (dtstart === undefined) dtstart = p.value
        break
      default:
        break
    }
  }

  if (summary === undefined) {
    warnings.push(`iCal event ${ordinal} has no SUMMARY — skipped`)
    return null
  }

  // "first occurrence" of the separator (D-M14-27): a title containing the separator itself
  // must still split on the FIRST ' — ', not the last.
  const sepIdx = summary.indexOf(SUMMARY_SEPARATOR)
  if (sepIdx === -1) {
    warnings.push(`iCal event ${ordinal} SUMMARY "${truncateForWarning(summary)}" has no " — " separator — skipped`)
    return null
  }
  const firstName = summary.slice(0, sepIdx).trim()
  const title = summary.slice(sepIdx + SUMMARY_SEPARATOR.length).trim()
  if (firstName === '' || title === '') {
    warnings.push(`iCal event ${ordinal} SUMMARY "${truncateForWarning(summary)}" has an empty half — skipped`)
    return null
  }

  // D-M14-27 "Warnings never embed unbounded file content" (T3 review, A1): `firstName`/`title`
  // are file-derived (the two SUMMARY halves, unescaped), so the same truncation/CR-LF-escaping
  // every other file-derived warning fragment gets applies here too.
  if (dtstart === undefined) {
    warnings.push(`iCal event ${ordinal} (${truncateForWarning(firstName)} — ${truncateForWarning(title)}) has no DTSTART — skipped`)
    return null
  }
  const date = normalizeDtstart(dtstart)
  if (date === null) {
    warnings.push(`iCal event ${ordinal} (${truncateForWarning(firstName)} — ${truncateForWarning(title)}) DTSTART "${truncateForWarning(dtstart)}" is not a recognised date — skipped`)
    return null
  }

  return { firstName, title, date }
}

export function parseICal(text: string): ParseResult<IncomingEvent> {
  // Total coercion at the boundary (T3 review, A2) — see `safeString`'s own comment.
  const safeText = safeString(text)
  const warnings: string[] = []
  const lines = unfold(safeText)
  const blocks = splitBlocks(
    lines, 'BEGIN:VEVENT', 'END:VEVENT', warnings,
    (ordinal) => `iCal event ${ordinal} has BEGIN:VEVENT with no matching END:VEVENT — skipped`,
  )
  const items: IncomingEvent[] = []
  // T3 review, A3: numbered by the event's own BEGIN ordinal — see the vCard arm's identical
  // fix above.
  blocks.forEach((block) => {
    const event = buildEvent(parseProperties(block.lines), block.ordinal, warnings)
    if (event !== null) items.push(event)
  })
  return { items, warnings }
}

// D-M14-28 (T3b): `parseVaultJson` is a THIN ADAPTER over the shipped `importTemplates`
// (sectionTemplates.ts) — the JSON arm's one owner. T3's own from-scratch JSON validation used to
// live here (a `TEMPLATE_INPUT_TYPES` compile-checked table, `buildTemplateInput`, `buildTemplate`
// and their own JSON.parse/array-shape handling); it was a SECOND implementation of the same user
// operation "import section templates from JSON" that `importTemplates` already shipped, unit-
// tested, and served live to `SectionShareModal`'s M3 paste flow — with materially different
// answers on eight inputs (see the D-M14-28 ruling for the full table: a bare object, an absent/
// blank title, a `desc` key, a truthy non-boolean `sensitive`, an absent/blank label, a non-array
// `inputs`, a template with zero valid inputs, and a `choice` whose options contain a non-string).
// Deleted rather than reconciled — the paste flow's behaviour stays byte-identical, and there is
// one parser. `KNOWN_INPUT_TYPES`'s compile-checked-table pattern moved to `sectionTemplates.ts`
// with the validation it served: once this function stops validating anything of its own, keeping
// the table here would mean either an unused duplicate or `sectionTemplates.ts` importing it back
// FROM here — which, combined with this file importing `importTemplates` FROM `sectionTemplates.ts`
// below, would make the two modules depend on each other in both directions.
export function parseVaultJson(text: string): ParseResult<SectionTemplate> {
  // Total coercion at the boundary (T3 review, A2) — see `safeString`'s own comment. Symmetric
  // with `parseVCard`/`parseICal` above: `importTemplates` also coerces internally (its own
  // `JSON.parse(jsonText)` call performs `ToString` and is wrapped in its own try/catch), so this
  // is a belt-and-braces match to its two siblings rather than a load-bearing second guard.
  const safeText = safeString(text)
  const result = importTemplates(safeText)
  // D-M14-28's message mapping, pinned in both directions: `ok === false` -> `message` is the
  // ONLY signal the user gets, so it is PREPENDED to `warnings`; `ok === true` -> `message` is a
  // success line ("✓ Imported N section(s)…"), not a warning, so it is DROPPED — T7 renders
  // success from the item count, and a ✓ sentence sitting in a warnings list would be a false
  // alarm.
  const warnings = result.ok ? result.warnings : [result.message, ...result.warnings]
  return { items: result.templates, warnings }
}

// ============================================================================================
// M14 T4 (D-M14-9…13): planImport — the whole D11 merge. Pure and synchronous: reads `incoming`
// (T3's already-parsed output) and `vault` (the caller's read of the repos) and returns data.
// No repo calls, no `Date.now()`, no network, no geocoding (D-M14-22 forbids it outright).
//
// T3/T4 BOUNDARY (D-M14-27): T3 knows nothing about the vault — no matching, no ambiguity, no
// fill-vs-conflict, no person ids. Every vault-relative decision (D-M14-9's predicate, D-M14-10's
// ambiguity skip, D-M14-12's fill-empty-only, D-M14-13's Contact section, D-M14-23's "which
// person is this event's") is decided HERE, not in the parse functions above.
//
// It covers contacts and events, and NOT templates: D-M14-24/D-M14-28 route section templates
// straight to `importTemplatesAction` / `sectionTemplatesRepo.createMany`, because that arm has
// no vault-relative decision to make.
// ============================================================================================

export interface ImportInput { contacts: IncomingContact[]; events: IncomingEvent[] }

// NOT VaultSnapshot (T2's export input): this needs `events` (for the D-M14-11 duplicate rule)
// and needs neither `templates` nor `exportedAt`.
export interface ImportVault {
  people: PersonDoc[]
  circles: CircleDoc[]
  sections: SectionDoc[]
  events: EventDoc[]
}

// A closed vocabulary (D-M14-11) — T7 renders these, so free text is not a contract. Six
// members; 'no separator' is deliberately UNREACHABLE from planImport itself — parseICal (T3,
// above) already filters a no-separator SUMMARY out before an IncomingEvent can exist, so no
// well-typed input to this function can ever produce it. It stays in the union because T7 also
// renders parseICal's own ParseResult.warnings, where that case DOES surface.
export type SkipReason =
  | 'ambiguous' | 'nothing to import' | 'no separator' | 'no match'
  | 'ambiguous first name' | 'duplicate'

// D-M14-12 (narrowed wave 21): exactly these four — `tz`/`lat`/`lng` are unreachable by
// construction (D-M14-22 maps no vCard property to `tz`, and geocoding is forbidden), so writing
// code for them would be dead code under the `src/domain/**` 100% gate.
export type FillableField = 'bday' | 'city' | 'country' | 'addr'
export interface FieldFill { field: FillableField; value: string }
export interface FieldConflict { field: FillableField; mine: string; theirs: string }
// The Contact section's conflicts are keyed by PAIR KEY ('Email'/'Phone'/'Organisation'), not by
// a person field — a separate type rather than widening FieldConflict['field'] into a union of a
// closed set and an open string.
export interface PairConflict { k: string; mine: string; theirs: string }

// D-M14-13 has TWO branches and the plan carries both, as data the write path (T5) replays
// verbatim — D-M14-11: "the plan is data, and the write path re-derives nothing."
export type ContactSectionPlan =
  | { op: 'create'; title: 'Contact'; description: string; sensitive: false; order: number; pairs: FieldPair[] }
  | { op: 'fill'; sectionId: string; inputIndex: number; pairs: FieldPair[]; conflicts: PairConflict[] }
  | null

export interface ContactRow {
  kind: 'create' | 'merge' | 'skip'
  sourceName: string
  personId: string          // '' for create and for skip
  circleId: string          // create only; '' otherwise — D-M14-12's New-People-else-first rule
  fills: FieldFill[]
  conflicts: FieldConflict[]
  contactSection: ContactSectionPlan
  reason: SkipReason | ''   // '' when kind !== 'skip'
  candidates: string[]      // D-M14-10 requires the ambiguous candidates be SHOWN; [] otherwise
}

export interface EventRow {
  kind: 'create' | 'skip'
  sourceSummary: string     // `${firstName} — ${title}` as reconstructed, for the preview
  personId: string          // '' for skip
  title: string
  date: string
  reason: SkipReason | ''
}

export interface ImportPlan {
  rows: ContactRow[]
  events: EventRow[]
  counts: { create: number; merge: number; skip: number }  // over rows AND events, combined
  // NO `warnings` field — removed 2026-08-08, wave 31. No rule in D-M14-9…13 ever populated it:
  // parse warnings belong to T3's ParseResult per arm, which T7 renders separately. A field that
  // is `[]` in every test is untestable by construction (D-M13-16 shape 3), and it was an active
  // trap for T7, whose author could render `plan.warnings`, believe warnings were covered, and
  // silently drop every parse warning the file produced.
}

const FILLABLE_FIELDS: readonly FillableField[] = ['bday', 'city', 'country', 'addr']

// D-M14-9: trim + collapse inner whitespace + case-fold. No existing owner — `circles.ts:40` and
// `tasks.ts:107` lowercase and trim but do not collapse inner whitespace, and the brief
// explicitly forbids widening this task into a cross-module refactor of those two.
function normName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase()
}

// D-M14-9: birthdays are compatible when equal, OR EITHER side is empty — a birthday is a
// confirmer, never a requirement.
function bdayCompatible(a: string, b: string): boolean {
  return a === '' || b === '' || a === b
}

// D-M14-13, wave 35 (corrected after the T4 SECOND re-review, which TESTED wave 34's premise
// instead of accepting it — wave 34 assumed "at most one section per person can satisfy the
// conjunction", and that is FALSE). The reachable route: the template builder / JSON template
// import (NOT the section editor, which patches `{ inputs }` only — `ProfileView.tsx:105` — and
// cannot rename a section) calls `createSection` (`actions.ts:292`), which reads existing sections
// only for `order` and has NO uniqueness guard; `TEMPLATE_INPUT_TYPES` includes `fields`
// (`sectionTemplates.ts:172`), so a template titled `Contact` carrying a `fields` input, added
// twice, yields TWO sections that each satisfy title === 'Contact' AND has a 'fields' input.
//
// Matching and filling want different answers to "which section(s) count", so they are separated
// rather than sharing one resolver that picks a single section for both: an email or phone stored
// in ANY qualifying section is identity evidence (missing it plans a duplicate person — the exact
// failure D-M14-9's second matching arm exists to prevent), but a WRITE can only target one
// section. Both halves below still route through this ONE conjunction, so a shapeless
// 'Contact'-titled section (no 'fields' input — the wave-32 case) stays uniformly invisible to
// both, and it returns the 'fields' input alongside its section so neither caller re-derives
// "does this section actually have one" a second time.
interface QualifyingContactSection {
  section: SectionDoc
  input: Extract<SectionInput, { type: 'fields' }>
}

function qualifyingContactSections(sections: SectionDoc[], personId: string): QualifyingContactSection[] {
  const result: QualifyingContactSection[] = []
  for (const s of sections) {
    if (s.personId !== personId || s.title !== 'Contact') continue
    const input = s.inputs.find((i): i is Extract<SectionInput, { type: 'fields' }> => i.type === 'fields')
    if (input !== undefined) result.push({ section: s, input })
  }
  return result
}

// D-M14-13 wave 35's FILLING half — ruled, not guessed: exactly ONE qualifying section, chosen
// deterministically — the first by the same (order, $id) tiebreak `sectionsFor` already uses
// (D-M13-7 shape). REWORDED 2026-08-09 (T5, closing a residual the T4 CLOSING review accepted
// with the reason corrected — wave 37, finding 2): this used to say the pick is "independent of
// array order", which OVERSTATES what holds. The comparator below is a strict WEAK order, not a
// total one — it returns 0 when both `order` AND `$id` tie — and `Array.prototype.sort` is
// spec-stable, so a genuine tie falls through to INPUT (array) order, not a further tiebreak.
// What actually makes the pick observably independent of array order is that `$id` is UNIQUE at
// the data source (every section is created via `ID.unique()`, D-M14-16's own collision
// argument), so the tie case this comparator can't resolve never actually arises — not that the
// comparator itself is total. Nothing marks "ours" (D-M14-16 forbids adding a new attribute), so
// determinism is the only rule available that isn't merely clever.
function pickContactSectionTarget(sections: SectionDoc[], personId: string): QualifyingContactSection | undefined {
  const qualifying = qualifyingContactSections(sections, personId)
  if (qualifying.length === 0) return undefined
  return [...qualifying].sort((a, b) =>
    safeNumber(a.section.order) - safeNumber(b.section.order)
    || safeString(a.section.$id).localeCompare(safeString(b.section.$id)))[0]
}

// D-M14-9's second matching arm — D-M14-13 wave 35's MATCHING half: scans EVERY qualifying
// section, not only the one filling targets. An email or phone stored in any of them is identity
// evidence; stopping at a single resolved section (even the deterministic fill target) can
// silently miss it and plan a duplicate person. Matched by PAIR KEY (an incoming email is only
// ever compared against a stored 'Email' pair, never a 'Phone' one) since D-M14-13's pairs are
// always labelled by field.
function contactSectionMatches(person: PersonDoc, incoming: IncomingContact, sections: SectionDoc[]): boolean {
  return qualifyingContactSections(sections, person.$id).some(({ input }) =>
    input.value.some((p) =>
      (incoming.email !== '' && p.k === 'Email' && p.v === incoming.email)
      || (incoming.phone !== '' && p.k === 'Phone' && p.v === incoming.phone)))
}

// D-M14-9's whole predicate: every person the incoming contact matches, in `vault.people` order
// (D-M14-10 needs this order for the ambiguous-candidates list).
//
// D-M14-30(e): DELIBERATELY INCLUDES archived people — pinned, not an oversight. Archiving is a
// reversible DISPLAY state (D-M14-15), so excluding archived people here would plan a duplicate
// person for someone the user archived last week, the first time that person's contact was
// re-imported. This is the opposite of `planEventRow`'s stance below (which DOES exclude
// archived people): an imported EVENT attached to an archived person would appear on a calendar
// that no longer shows them, which `collect`'s own archived exclusion already treats as wrong —
// but an imported CONTACT match has no such display inconsistency to avoid. The asymmetry
// between the two is intentional; see `planEventRow`'s own comment for its half.
function candidatesFor(incoming: IncomingContact, vault: ImportVault): PersonDoc[] {
  return vault.people.filter((p) => {
    const nameMatch = normName(p.name) === normName(incoming.name) && bdayCompatible(p.bday, incoming.bday)
    return nameMatch || contactSectionMatches(p, incoming, vault.sections)
  })
}

// D-M14-12: fill-empty-only over exactly the four FillableFields. `person: null` represents a
// not-yet-created person (every field reads as empty), so a created row's non-empty incoming
// fields all become fills and it can never produce a conflict — the SAME loop as the merge case,
// not a second copy of it.
function fillEmptyOnly(
  incoming: IncomingContact, person: PersonDoc | null,
): { fills: FieldFill[]; conflicts: FieldConflict[] } {
  const fills: FieldFill[] = []
  const conflicts: FieldConflict[] = []
  for (const field of FILLABLE_FIELDS) {
    const incomingValue = incoming[field]
    if (incomingValue === '') continue
    const existingValue = person === null ? '' : person[field]
    if (existingValue === '') {
      fills.push({ field, value: incomingValue })
    } else if (existingValue !== incomingValue) {
      conflicts.push({ field, mine: existingValue, theirs: incomingValue })
    }
    // else: equal, non-empty -> silence (neither fill nor conflict).
  }
  return { fills, conflicts }
}

// D-M14-13: the incoming contact's EMAIL/TEL/ORG as Contact-section pairs, in the FIXED order
// Email/Phone/Organisation and only when present — never a hard-coded 3-slot array, so a contact
// missing one property still preserves the relative order of the ones it has.
function contactPairsFromIncoming(incoming: IncomingContact): FieldPair[] {
  const pairs: FieldPair[] = []
  if (incoming.email !== '') pairs.push({ k: 'Email', v: incoming.email })
  if (incoming.phone !== '') pairs.push({ k: 'Phone', v: incoming.phone })
  if (incoming.org !== '') pairs.push({ k: 'Organisation', v: incoming.org })
  return pairs
}

// D-M14-13's whole rule, both branches. `matchedPersonId: null` means "creating a brand-new
// person" — there is no existing Contact section to find, so the only possible outcome is a
// fresh 'create' (order 0) or null (nothing to import). For a matched person, `sections` is
// searched for their existing Contact section: absent -> 'create' at `order = count` of their
// CURRENT sections (never `count + 1`); present -> 'fill' pair-by-pair under D-M14-12's
// fill/conflict/silence semantics, never a second Contact section (D-M14-13's own rule).
//
// A fill that produces zero pairs AND zero conflicts (every incoming value already matches the
// stored one) collapses to `null` rather than an empty-arrays 'fill' op — nothing would be
// written, so nothing is planned, mirroring D-M14-12's own "equal -> silence" choice for person
// fields.
function buildContactSectionPlan(
  incoming: IncomingContact, matchedPersonId: string | null, sections: SectionDoc[],
): ContactSectionPlan {
  const incomingPairs = contactPairsFromIncoming(incoming)
  // Wave 35 / D-M14-13: the same conjunction `contactSectionMatches` scans in full, via
  // `qualifyingContactSections` — title === 'Contact' AND has a 'fields' input — but FILLING
  // targets exactly the one `pickContactSectionTarget` deterministically picks (the (order, $id)
  // tiebreak), not every qualifying section. A shapeless 'Contact'-titled section (a user can
  // save one with no 'fields' input, and `instantiateOnPerson` can produce exactly that shape
  // from a template) is simply not a candidate here, so it is invisible rather than merely
  // "checked and rejected" — the two-step version kept finding it first and re-triggering the
  // create branch on every later import.
  const target = matchedPersonId === null
    ? undefined
    : pickContactSectionTarget(sections, matchedPersonId)

  if (target === undefined) {
    if (incomingPairs.length === 0) return null
    const order = matchedPersonId === null
      ? 0
      : sections.filter((s) => s.personId === matchedPersonId).length
    return {
      op: 'create', title: 'Contact', description: 'Imported from vCard', sensitive: false,
      order, pairs: incomingPairs,
    }
  }

  const { section: existingSection, input: existingInput } = target
  const inputIndex = existingSection.inputs.indexOf(existingInput)

  const pairs: FieldPair[] = []
  const conflicts: PairConflict[] = []
  for (const incomingPair of incomingPairs) {
    const existingPair = existingInput.value.find((p) => p.k === incomingPair.k)
    if (existingPair === undefined || existingPair.v === '') {
      pairs.push(incomingPair)
    } else if (existingPair.v !== incomingPair.v) {
      conflicts.push({ k: incomingPair.k, mine: existingPair.v, theirs: incomingPair.v })
    }
    // else: equal, non-empty -> silence.
  }
  if (pairs.length === 0 && conflicts.length === 0) return null
  return { op: 'fill', sectionId: existingSection.$id, inputIndex, pairs, conflicts }
}

// D-M14-12: "New People" by name if it exists, else the first circle by `order` — never guessed.
// `[...circles].sort(...)` copies before sorting so the caller's own array is never reordered in
// place (purity — the exact T2/B10 defect this task's brief names as already having shipped once).
function resolveNewPeopleCircleId(circles: CircleDoc[]): string {
  const named = circles.find((c) => c.name === 'New People')
  if (named !== undefined) return named.$id
  return [...circles].sort((a, b) => a.order - b.order)[0].$id
}

// D-M14-9/D-M14-10/D-M14-12/D-M14-13, for ONE incoming contact. `claimed` is threaded across the
// whole contacts array (mutated by the caller's loop) so D-M14-10's second direction — two
// incoming contacts matching the SAME person — skips the second one, first-file-order wins.
//
// `resolveNewPeopleCircleId(vault.circles)` is called lazily, only inside the create branch below
// — an events-only import (or an all-merge/all-skip contacts import) never touches `vault.circles`
// at all, so a caller reading events out of a fresh account with no circles yet provisioned does
// not spuriously fail resolving a circle nothing in that call needs.
function planContactRow(incoming: IncomingContact, vault: ImportVault, claimed: Set<string>): ContactRow {
  const candidates = candidatesFor(incoming, vault)

  if (candidates.length >= 2) {
    return {
      kind: 'skip', sourceName: incoming.name, personId: '', circleId: '',
      fills: [], conflicts: [], contactSection: null, reason: 'ambiguous',
      candidates: candidates.map((c) => c.name),
    }
  }

  if (candidates.length === 1) {
    const person = candidates[0]
    if (claimed.has(person.$id)) {
      return {
        kind: 'skip', sourceName: incoming.name, personId: '', circleId: '',
        fills: [], conflicts: [], contactSection: null, reason: 'ambiguous',
        candidates: [person.name],
      }
    }
    claimed.add(person.$id)
    const { fills, conflicts } = fillEmptyOnly(incoming, person)
    const contactSection = buildContactSectionPlan(incoming, person.$id, vault.sections)
    // D-M14-12 (wave 21): a matched row with zero fills AND zero conflicts is
    // skip/'nothing to import' — the Mira Kovan case. Extended here (a design decision beyond
    // the rule's literal "fills/conflicts" wording, since those two arrays cover only the four
    // person FillableFields) to also require the Contact section contribute nothing: a matched
    // person whose OTHER fields already match in full, but whose vCard carries a genuinely new
    // email/phone/org, still has something to import and must not be silently discarded as
    // 'nothing to import' — see the T4 report for the full reasoning.
    if (fills.length === 0 && conflicts.length === 0 && contactSection === null) {
      return {
        kind: 'skip', sourceName: incoming.name, personId: '', circleId: '',
        fills: [], conflicts: [], contactSection: null, reason: 'nothing to import', candidates: [],
      }
    }
    return {
      kind: 'merge', sourceName: incoming.name, personId: person.$id, circleId: '',
      fills, conflicts, contactSection, reason: '', candidates: [],
    }
  }

  // Zero candidates -> a new person. D-M14-12: created through peopleRepo.createPerson (T5) then
  // filled, so every non-empty incoming FillableField becomes a fill and there is never a
  // conflict (fillEmptyOnly's `person: null` path — every existing value reads as '').
  const { fills } = fillEmptyOnly(incoming, null)
  const contactSection = buildContactSectionPlan(incoming, null, vault.sections)
  return {
    kind: 'create', sourceName: incoming.name, personId: '', circleId: resolveNewPeopleCircleId(vault.circles),
    fills, conflicts: [], contactSection, reason: '', candidates: [],
  }
}

// An (personId, title, date) triple, for the intra-file duplicate check below — deliberately not
// EventDoc (no `$id`/`updatedAt`): these are events already PLANNED this run, not written ones.
interface PlannedEventKey { personId: string; title: string; date: string }

// D-M14-23's separator, reused (not re-derived) from the parseICal arm above — the exact shape
// `evDisplay` emits and `toICS` writes.
// D-M14-23: exact first-name equality against NON-ARCHIVED people, trimmed/collapsed/case-folded
// — `normName` reused, not a second normaliser. Deliberately NOT `matchPerson` (capture.ts) — see
// the T4 report for the reachable divergence this ruling (wave 21, C-T4-9) turns on.
//
// D-M14-30(e): this EXCLUDES archived people — the deliberate opposite of `candidatesFor` above,
// which INCLUDES them. An imported event attached to an archived person would land on a calendar
// that no longer shows them (consistent with `collect`'s own archived exclusion); see
// `candidatesFor`'s comment for why a contact match makes the opposite call.
//
// `plannedInFile` is threaded across the whole events array (mutated by the caller's loop), the
// exact same shape as `claimed` above for contacts — D-M14-10's "first in file order wins" rule,
// applied here to D-M14-11's intra-file duplicate rule (wave 32).
function planEventRow(incoming: IncomingEvent, vault: ImportVault, plannedInFile: PlannedEventKey[]): EventRow {
  const sourceSummary = `${incoming.firstName}${SUMMARY_SEPARATOR}${incoming.title}`
  const nonArchived = vault.people.filter((p) => !p.archived)
  const matches = nonArchived.filter((p) => normName(firstName(p.name)) === normName(incoming.firstName))

  if (matches.length === 0) {
    return {
      kind: 'skip', sourceSummary, personId: '', title: incoming.title, date: incoming.date, reason: 'no match',
    }
  }
  if (matches.length >= 2) {
    return {
      kind: 'skip', sourceSummary, personId: '', title: incoming.title, date: incoming.date,
      reason: 'ambiguous first name',
    }
  }

  const person = matches[0]
  // D-M14-11 (wave 21, widened wave 32): a planned event that already exists (exact
  // personId/title/date), EITHER against `vault.events` OR against an event already planned as
  // 'create' earlier in this same run, is skip/'duplicate' — re-picking the same file, or one
  // file listing the same event twice, are both ordinary user actions, and silently doubling a
  // calendar is worse than a skip line either way.
  const isDuplicate = vault.events.some(
    (e) => e.personId === person.$id && e.title === incoming.title && e.date === incoming.date,
  ) || plannedInFile.some(
    (e) => e.personId === person.$id && e.title === incoming.title && e.date === incoming.date,
  )
  if (isDuplicate) {
    return {
      kind: 'skip', sourceSummary, personId: '', title: incoming.title, date: incoming.date, reason: 'duplicate',
    }
  }

  plannedInFile.push({ personId: person.$id, title: incoming.title, date: incoming.date })
  return { kind: 'create', sourceSummary, personId: person.$id, title: incoming.title, date: incoming.date, reason: '' }
}

export function planImport(incoming: ImportInput, vault: ImportVault): ImportPlan {
  const claimed = new Set<string>()
  const rows = incoming.contacts.map((c) => planContactRow(c, vault, claimed))
  const plannedInFile: PlannedEventKey[] = []
  const events = incoming.events.map((e) => planEventRow(e, vault, plannedInFile))
  const counts = {
    create: rows.filter((r) => r.kind === 'create').length + events.filter((e) => e.kind === 'create').length,
    merge: rows.filter((r) => r.kind === 'merge').length,
    skip: rows.filter((r) => r.kind === 'skip').length + events.filter((e) => e.kind === 'skip').length,
  }
  return { rows, events, counts }
}
