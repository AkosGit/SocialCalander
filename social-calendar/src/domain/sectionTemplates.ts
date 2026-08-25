import type { SectionInput, SectionTemplate, TemplateInput, TemplateInputType } from '../data/schema'
import type { SectionCreate } from '../data/repositories/sectionsRepo'

// M3 T1: pure domain logic for the section-template system — no React, no I/O.
// See src/data/schema.ts for the TemplateInput / SectionTemplate / SectionTemplateDoc types
// this module bridges into concrete SectionInput values.

// Valid ⇔ title (trimmed) is non-empty AND at least one input has a non-empty trimmed label.
export function validateTemplate(t: Pick<SectionTemplate, 'title' | 'inputs'>): boolean {
  return t.title.trim() !== '' && t.inputs.some((i) => i.label.trim() !== '')
}

// A section-shaped object for the live preview to render via the existing read-view renderer.
export interface SectionTemplatePreview {
  title: string
  description: string
  sensitive: boolean
  inputs: SectionInput[]
}

// Preview SAMPLE options: take input.options ?? [], trim/fallback each to 'Option N', and fall
// back the whole list to ['Oat','Black','Flat white'] when empty. Distinct from the instantiate
// PLACEHOLDER fallback below — the two tables are intentionally different.
function previewChoiceOptions(options: string[] | undefined): string[] {
  const opts = (options ?? []).map((o, i) => o.trim() || 'Option ' + (i + 1))
  return opts.length > 0 ? opts : ['Oat', 'Black', 'Flat white']
}

// Maps one TemplateInput (12-way `type`) to a SAMPLE-valued SectionInput for the live preview.
// Both 'date' and 'rdate' become { type:'date', … } — 'date'→recurring:false, 'rdate'→recurring:true.
function mapPreviewInput(input: TemplateInput): SectionInput {
  const label = input.label.trim() || 'Untitled input'
  switch (input.type) {
    case 'text':
      return { type: 'text', label, value: 'Sample value' }
    case 'tags':
      return { type: 'tags', label, value: ['example', 'another'] }
    case 'bullets':
      return { type: 'bullets', label, value: ['A note you would jot here'] }
    case 'fields':
      return { type: 'fields', label, value: [{ k: 'Label', v: 'Value' }] }
    case 'number':
      return { type: 'number', label, value: 3 }
    case 'date':
      return { type: 'date', label, value: '2026-07-18', recurring: false }
    case 'rdate':
      return { type: 'date', label, value: '2026-07-18', recurring: true }
    case 'choice': {
      const opts = previewChoiceOptions(input.options)
      return { type: 'choice', label, value: opts[0], options: opts }
    }
    case 'toggle':
      return { type: 'toggle', label, value: true }
    case 'rating':
      return { type: 'rating', label, value: 4, max: 5 }
    case 'link':
      return { type: 'link', label, value: 'https://instagram.com/example', text: 'instagram.com/example' }
    case 'location':
      return { type: 'location', label, value: { place: 'Bar Luce, Milan', lat: null, lng: null } }
    default: {
      const _exhaustive: never = input.type
      throw new Error(`Unhandled TemplateInput type: ${String(_exhaustive)}`)
    }
  }
}

export function previewModel(draft: SectionTemplate): SectionTemplatePreview {
  return {
    title: draft.title.trim() || 'Section name',
    description: draft.description,
    sensitive: draft.sensitive,
    inputs: draft.inputs.map(mapPreviewInput),
  }
}

// Maps one TemplateInput (12-way `type`) to a PLACEHOLDER-valued SectionInput for a fresh,
// empty section instance dropped onto a person's profile. Distinct from the preview SAMPLE
// table above — the two tables are intentionally different.
function mapInstantiateInput(input: TemplateInput): SectionInput {
  const label = input.label
  switch (input.type) {
    case 'text':
      return { type: 'text', label, value: 'Tap to add' }
    case 'tags':
      return { type: 'tags', label, value: ['Tap to add'] }
    case 'bullets':
      return { type: 'bullets', label, value: ['Tap to add a note'] }
    case 'fields':
      return { type: 'fields', label, value: [{ k: 'Detail', v: 'Tap to add' }] }
    case 'number':
      return { type: 'number', label, value: 0 }
    case 'date':
      return { type: 'date', label, value: '2026-07-15', recurring: false }
    case 'rdate':
      return { type: 'date', label, value: '2026-07-15', recurring: true }
    case 'choice': {
      const opts = input.options && input.options.length ? input.options : ['Option A', 'Option B', 'Option C']
      return { type: 'choice', label, value: opts[0], options: opts }
    }
    case 'toggle':
      return { type: 'toggle', label, value: false }
    case 'rating':
      return { type: 'rating', label, value: 3, max: 5 }
    case 'link':
      return { type: 'link', label, value: '', text: '' }
    case 'location':
      return { type: 'location', label, value: { place: 'Tap to add', lat: null, lng: null } }
    default: {
      const _exhaustive: never = input.type
      throw new Error(`Unhandled TemplateInput type: ${String(_exhaustive)}`)
    }
  }
}

// Turns a template into a real, empty section instance to drop onto a person's profile.
export function instantiateOnPerson(template: SectionTemplate, personId: string, order: number): SectionCreate {
  return {
    personId,
    title: template.title,
    description: template.description,
    sensitive: template.sensitive,
    order,
    inputs: template.inputs.map(mapInstantiateInput),
  }
}

// Plain { label, type, ...(options?) } — keeps `options` only when the source input carries one.
function toPlainInput(input: TemplateInput): TemplateInput {
  return input.options !== undefined
    ? { label: input.label, type: input.type, options: input.options }
    : { label: input.label, type: input.type }
}

// Strips extra doc fields (like $id) down to the plain definition. Accepts a SectionTemplateDoc
// too — it is structurally a superset of SectionTemplate, so it satisfies this parameter as-is.
export function toJSON(template: SectionTemplate): SectionTemplate {
  return {
    title: template.title,
    description: template.description,
    sensitive: template.sensitive,
    inputs: template.inputs.map(toPlainInput),
  }
}

export function collectionToJSON(templates: SectionTemplate[]): { templates: SectionTemplate[] } {
  return { templates: templates.map(toJSON) }
}

// M3 T2: importTemplates(jsonText) — the D14 forgiving JSON importer. Accepts all three paste
// shapes (bare object, bare array, { templates: [...] }), imports every one of the 12 known
// TemplateInputType values (D14 overrides the prototype's narrow 5-type whitelist), coerces
// genuinely-unknown type strings to 'text' with a warning, and skips malformed definitions
// per-item while valid ones still import. See .superpowers/sdd/m3-task-T2-brief.md.

export interface ImportResult {
  ok: boolean // true iff at least one valid template was parsed
  message: string // the single ✓/⚠ feedback line
  templates: SectionTemplate[] // the valid parsed templates (empty when ok === false)
  warnings: string[] // per-item coercion/skip notes (may be non-empty even when ok === true)
}

// D-M14-27 / D-M14-28 (T3b): a COMPILE-CHECKED table, never a hand-typed array — a
// `Record<TemplateInputType, true>` object literal, so a thirteenth union member missing a key
// here is a compile error (and TS's excess-property check on the literal makes a stray extra key
// a compile error too), not a silently-unvalidated string. This replaces the hand-typed twelve-
// string array `KNOWN_INPUT_TYPES` used to be (M13-N8 is the standing cost of that shape; the T0
// review already caught this exact vocabulary being miscounted as eleven). It also replaces
// `portability.ts`'s own now-deleted copy of the identical pattern (T3b, D-M14-28): once
// `parseVaultJson` becomes a thin adapter over `importTemplates` below, that copy has no reader
// left and moves here with the validation it was written for, rather than importing across files
// in a direction that would make `portability.ts` and `sectionTemplates.ts` depend on each other.
export const TEMPLATE_INPUT_TYPES: Record<TemplateInputType, true> = {
  text: true, tags: true, bullets: true, fields: true, number: true,
  date: true, rdate: true, choice: true, toggle: true, rating: true, link: true, location: true,
}

// `hasOwnProperty.call`, not `in` (T3 review, B3, the same reasoning D-M14-28 carries over): `in`
// also sees INHERITED `Object.prototype` names ('toString', 'constructor', 'valueOf', …), which a
// `Record` literal's own keys do not include but which `in` would still see through the prototype
// chain — a `t in TEMPLATE_INPUT_TYPES` guard would wrongly accept every one of those five strings
// as a valid TemplateInputType.
function isKnownInputType(t: unknown): t is TemplateInputType {
  return typeof t === 'string' && Object.prototype.hasOwnProperty.call(TEMPLATE_INPUT_TYPES, t)
}

// D-M14-28 (T3b): total coercion at the boundary, the same pattern `portability.ts`'s own
// `safeString` uses for the identical hazard — `String(x)` throws when `x` is an object whose own
// `toString` is not callable (`ToPrimitive` finds nothing usable), which an ordinary JSON file can
// hand this function directly (`x.type` is read straight off `JSON.parse`'s output with no cast).
// A private copy rather than an import from `portability.ts`: `parseVaultJson` there is about to
// import `importTemplates` FROM this file, so importing `safeString` the other way would make the
// two modules depend on each other.
function safeString(x: unknown): string {
  try {
    return String(x)
  } catch {
    return ''
  }
}

// D-M14-27/D-M14-28 (T3b review, wave 26 — "no warning embeds unbounded file content" is the
// INVARIANT, not the two-site enumeration wave 25 shipped): every user-facing string
// `importTemplates` emits is bounded and CR/LF-escaped at every point where it interpolates
// file-derived content — a warning, or the `message` `parseVaultJson` turns into `warnings[0]`
// on failure (D-M14-28's adapter rule). Any file-derived fragment is trimmed, its CR/LF replaced
// by the two literal characters `\n`, and truncated to at most 60 characters with an ellipsis —
// the exact rule (and numbers) `portability.ts`'s own `truncateForWarning` already uses for the
// vCard/iCal arms. A PRIVATE copy here, not an import from `portability.ts`, for the identical
// anti-cycle reason `safeString` above gives: `parseVaultJson` imports `importTemplates` FROM
// this file, so importing this helper the other way would make the two modules depend on each
// other.
function truncateForWarning(raw: unknown): string {
  const escaped = safeString(raw).trim().replace(/\r\n|\r|\n/g, '\\n')
  return escaped.length > 60 ? `${escaped.slice(0, 60)}…` : escaped
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function resolveTitle(c: Record<string, unknown>): string {
  return typeof c.title === 'string' && c.title.trim() ? c.title : 'Untitled'
}

function resolveDescription(c: Record<string, unknown>): string {
  const d = c.description ?? c.desc ?? ''
  return typeof d === 'string' ? d : ''
}

function resolveSensitive(c: Record<string, unknown>): boolean {
  return !!(c.sensitive ?? c.sens)
}

// Builds one TemplateInput from a raw candidate input, or undefined if it's malformed
// (pushing the matching warning either way, using the already-resolved template title).
// `ordinal` (D-M14-28, T3b wave 26, D3) is the input's 1-based position within its OWN
// template's `inputs` array — restores the per-item identification T3's deleted parser had and
// `importTemplates` never gained, so two malformed/unknown-type inputs in the same template no
// longer produce indistinguishable warnings.
function importInput(x: unknown, title: string, ordinal: number, warnings: string[]): TemplateInput | undefined {
  if (!isPlainObject(x)) {
    warnings.push(`Skipped a malformed input in "${truncateForWarning(title)}" (input ${ordinal}).`)
    return undefined
  }
  const label = typeof x.label === 'string' && x.label.trim() ? x.label : 'Input'
  let type: TemplateInputType
  if (isKnownInputType(x.type)) {
    type = x.type
  } else {
    type = 'text'
    warnings.push(
      `Unknown input type "${truncateForWarning(x.type)}" in "${truncateForWarning(title)}" (input ${ordinal}) — imported as Text.`,
    )
  }
  if (type === 'choice' && Array.isArray(x.options)) {
    return { label, type, options: x.options.filter((o): o is string => typeof o === 'string') }
  }
  return { label, type }
}

// Builds one SectionTemplate from a raw candidate, or undefined if it's malformed or ends up
// with zero valid inputs (pushing the matching warning either way). `ordinal` (D-M14-28, T3b
// wave 26, D3) is the candidate's 1-based position within the file's own candidate list — same
// restoration as `importInput`'s, one level up.
function importCandidate(c: unknown, ordinal: number, warnings: string[]): SectionTemplate | undefined {
  if (!isPlainObject(c)) {
    warnings.push(`Skipped a malformed section definition (candidate ${ordinal}).`)
    return undefined
  }
  const title = resolveTitle(c)
  const description = resolveDescription(c)
  const sensitive = resolveSensitive(c)
  const rawInputs = Array.isArray(c.inputs) ? c.inputs : []
  const inputs: TemplateInput[] = []
  rawInputs.forEach((x, i) => {
    const input = importInput(x, title, i + 1, warnings)
    if (input) inputs.push(input)
  })
  if (inputs.length === 0) {
    warnings.push(`Skipped "${truncateForWarning(title)}" — it has no inputs (candidate ${ordinal}).`)
    return undefined
  }
  return { title, description, sensitive, inputs }
}

export function importTemplates(jsonText: string): ImportResult {
  let parsed: unknown
  try {
    parsed = JSON.parse(jsonText)
  } catch (e) {
    const reason = e instanceof Error ? e.message : safeString(e)
    // D-M14-28 (wave 27 ruling, N3/S1): `.message`'s reason is escaped but deliberately NOT
    // truncated — unlike every other file-derived fragment this module interpolates (title,
    // input type), `reason` is V8's OWN already-bounded prose ABOUT the file, not a raw fragment
    // OF the file. Cutting it at 60 chars destroys the position/line/column diagnosis, the most
    // useful part of the sentence, to guard against a megabyte-file hazard that a parser-authored
    // message never actually presents. See the required canary in portability.test.ts, which pins
    // the true invariant this exception relies on — that V8 keeps its own snippet short — so a
    // future runtime change would fail loudly here instead of silently reopening the hazard.
    return { ok: false, message: '⚠ Invalid JSON — ' + reason.replace(/\r\n|\r|\n/g, '\\n'), templates: [], warnings: [] }
  }

  const candidates: unknown[] = Array.isArray(parsed)
    ? parsed
    : isPlainObject(parsed) && Array.isArray(parsed.templates)
      ? parsed.templates
      : [parsed]

  const warnings: string[] = []
  const templates: SectionTemplate[] = []
  candidates.forEach((c, i) => {
    const t = importCandidate(c, i + 1, warnings)
    if (t) templates.push(t)
  })

  if (templates.length === 0) {
    return { ok: false, message: '⚠ No valid section definitions found.', templates: [], warnings }
  }

  const n = templates.length
  return {
    ok: true,
    templates,
    warnings,
    message: '✓ Imported ' + n + ' section' + (n > 1 ? 's' : '') + ' into your library.',
  }
}
