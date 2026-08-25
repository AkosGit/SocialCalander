import type { AiProposal, CaptureNoteDoc, FieldPair, InputType, PersonDoc, SectionDoc, SectionInput } from '../data/schema'
import { SensitiveContentGateway, type SensitivitySettings } from '../data/sensitivity'

// M10 T1 (§21 D9/D15, design doc D-M10-5): the pure core AI auto-filing is built on. Gemini only
// ever *proposes*; this module is what makes "the model is not the safety boundary" true in code
// rather than in a comment. Every rule D9 states is enforced here — once when the request is
// built (so the model is never even shown an ineligible field), once when the model's reply is
// parsed (so a malformed or dishonest reply can't become a stored proposal), and once again when
// the proposal is applied against freshly loaded data (so a proposal that was valid when made but
// has since gone stale — the section renamed, deleted, hand-filled, or turned sensitive — still
// refuses). No I/O, no React, no Gemini SDK. src/domain/** is gated at 100% coverage.
//
// Sensitivity is never re-implemented here: every check below goes through
// SensitiveContentGateway.readableContentFor('ai', …) (src/data/sensitivity.ts), the project's one
// chokepoint for "may this surface see this section's content". This file does not read
// `section.sensitive` directly anywhere.

// The five input types M10 can fill, and why the other six can't (the design doc's table):
// - `date` is excluded because §21 D8 makes dates a server-derived pipeline with its own format
//   rules — a free-text-derived date is the wrong place to start.
// - `choice`, `toggle`, `rating`, `link` and `location` are excluded because each carries
//   structure (a fixed option set, a boolean, a 0..max scale, a url+display-text pair, a
//   place+lat+lng triple) that a single proposed string cannot honestly fill.
export type FillableInputType = 'text' | 'tags' | 'bullets' | 'number' | 'fields'
export type FillableInput = Extract<SectionInput, { type: FillableInputType }>

const FILLABLE_TYPES: ReadonlySet<InputType> = new Set<InputType>(['text', 'tags', 'bullets', 'number', 'fields'])

function isFillableInput(input: SectionInput): input is FillableInput {
  return FILLABLE_TYPES.has(input.type)
}

// What the server sends Gemini (T3/T4's contract). Deliberately minimal: only the note text, the
// person's name, and — per eligible section — the section's identity plus its eligible inputs'
// label/type (and, for a `fields` input, the specific pair keys that are actually empty). No
// section content, no other people, no ids beyond what's needed to name the target back.
export interface ProposalRequestInput {
  label: string
  type: FillableInputType
  keys?: string[] // present only when type === 'fields': the pair keys with v === '', i.e. fillable
}
export interface ProposalRequestSection {
  id: string
  title: string
  inputs: ProposalRequestInput[]
}
export interface ProposalRequest {
  noteText: string
  personName: string
  sections: ProposalRequestSection[]
}

export type ApplyResult =
  | { ok: true; inputs: SectionInput[] }
  | {
      ok: false
      // 'invalid-value' (D-M10-12 / F2): the named input's TYPE is fillable, but the value itself
      // was refused — blank/whitespace, or a tags/bullets value that splits to nothing, or an
      // unparseable number. 'unsupported-type' keeps exactly one meaning: !isFillableInput(input).
      reason: 'missing-section' | 'sensitive' | 'missing-field' | 'not-empty' | 'unsupported-type' | 'invalid-value'
    }

// The `captureNotes.proposal` Appwrite attribute is a 2048-character string (T0), storing the
// whole JSON-serialized AiProposal — `value` plus five other fields. An unclamped `value` derived
// from a note that is itself up to 2048 characters (plus `summary` and the rest of the object)
// can overflow that limit on its own, turning a successful capture into a failed Appwrite write on
// a path whose entire contract (design doc D-M10-6) is "a failed proposal is never a failed
// capture". Clamping here, before a proposal is ever returned let alone stored, keeps that true no
// matter what the model sends back.
const MAX_VALUE_LEN = 500
const MAX_SUMMARY_LEN = 200

// N1: `MAX_VALUE_LEN`/`MAX_SUMMARY_LEN` bound `value`/`summary` by their own UTF-16 `.length`, but
// that does not bound `JSON.stringify(proposal).length` — the thing that actually has to fit in
// the 2048-char attribute. Two ways the per-field clamps alone are not enough: (1) JSON-string
// escaping can expand a single code unit into a longer escape sequence (a control character can
// serialize to a 6-character backslash-u escape), so even a value clamped to 500 chars of control
// characters can serialize past 2048 on its own; (2) `label` and `key` are never clamped at all —
// they come from the section's own (untrusted-length) data, bounded only by `sections.payload`'s
// 16384-char cap, with no input in this app setting a `maxLength`. This final guard checks the
// actual serialized size directly rather than trusting the sum of per-field promises.
const MAX_PROPOSAL_JSON_LEN = 2048

function clamp(value: string, maxLen: number): string {
  return value.length > maxLen ? value.slice(0, maxLen) : value
}

// M1 (T1 second re-review): trimming BEFORE clamp (D-M10-12 part 3) is not enough on its own —
// clamping a trim-stable string can still cut at a point that reintroduces trailing whitespace the
// trim already removed. Concretely: `'x'.repeat(499) + ' y'` is 501 characters and already
// trim-stable (starts 'x', ends 'y'), but `clamp(value, 500)` slices at index 500, landing exactly
// on the space at index 499 — so `clamp(value.trim(), 500)` alone stores a value ending in a space.
// The fill sites then trim AGAIN when they write the value (fillSimpleInput's `text` arm,
// applyProposal's `fields` arm), so the stored proposal and the filled field disagree by exactly
// that trailing character. Trimming a second time, after the clamp, makes the stored value
// trim-stable at whatever length it ends up — matching what every fill site's own trim will produce
// downstream, so the proposal strip and the filled field always show the same string.
function trimAndClamp(value: string, maxLen: number): string {
  return clamp(value.trim(), maxLen).trim()
}

// Shared by validateProposal (reject an unparseable number up front) and applyProposal (fail
// closed if it somehow gets one anyway — see that call site). `Number(...)` rather than
// `Number.parseFloat`: `Number('12abc')` is NaN (rejected), where `parseFloat('12abc')` is `12`
// (silently, wrongly accepted) — a model reply that isn't cleanly numeric must never partially
// parse into a number that looks legitimate. The blank-string guard (I2) exists because
// `Number('')` and `Number('   ')` are both `0`, not `NaN` — without it, a model reply that is
// just whitespace would validate and FABRICATE a `0` the note never supported, rather than being
// rejected the way every other unparseable reply is.
function parseFiniteNumber(raw: string): number | null {
  if (raw.trim() === '') return null
  const n = Number(raw)
  return Number.isFinite(n) ? n : null
}

// Whether a fillable, non-'fields' input currently holds no value (the design doc's table).
// 'fields' is excluded on purpose: its emptiness is per-PAIR, keyed by `k`, not per-input, so
// every caller branches on `input.type === 'fields'` before reaching here. The parameter type
// already narrows to exactly the four cases below (TS proves the switch exhaustive from that
// alone), so there is deliberately no `default: never` fallback here the way NoteCard's
// stateDisplay has one for the full CaptureNoteState union — that branch would be unreachable by
// construction and the 100% branch-coverage gate would fail on dead code no test could ever hit.
function isEmptySimpleValue(input: Exclude<FillableInput, { type: 'fields' }>): boolean {
  switch (input.type) {
    case 'text':
      return input.value === ''
    case 'tags':
      return input.value.length === 0
    case 'bullets':
      return input.value.length === 0
    case 'number':
      return input.value === null
  }
}

function findFieldPair(input: Extract<SectionInput, { type: 'fields' }>, key: string): FieldPair | undefined {
  return input.value.find((p) => p.k === key)
}

// D-M10-13: every input on `inputs` whose `label` equals `label` — counted over ALL of the
// section's inputs regardless of type or fillability, because a `text` input sharing a label with a
// `date` input is still not unambiguously nameable by label alone (what a fill MEANS is
// type-dependent). Shared by all three exported functions below so the three enforcement points
// this design mandates can't drift out of sync with each other: exactly one match is a valid
// target; zero or more-than-one is not.
function inputsWithLabel(inputs: SectionInput[], label: string): SectionInput[] {
  return inputs.filter((i) => i.label === label)
}

// The empty (v === '') pair keys on a `fields` input — what buildProposalRequest offers the model
// as fillable targets, and what makes the input eligible at all (an input with zero empty pairs
// has nothing to propose).
function emptyFieldKeys(input: Extract<SectionInput, { type: 'fields' }>): string[] {
  return input.value.filter((p) => p.v === '').map((p) => p.k)
}

// Splits on `separator`, trims each piece, and drops anything that trims to '' — so
// "Coffee, , Hiking ,  " -> ['Coffee', 'Hiking'], not ['Coffee', '', 'Hiking', '', '']. Shared by
// the tags (',') and bullets ('\n') fill paths in applyProposal.
function splitList(value: string, separator: string): string[] {
  return value.split(separator).map((s) => s.trim()).filter((s) => s !== '')
}

// Builds the one new SectionInput for the fill, for the four non-'fields' fillable types ('fields'
// is handled inline in applyProposal, since replacing one pair needs the proposal's `key` in a way
// the other four don't). Returns null for the defenses described at its one call site (I2:
// applyProposal's own fail-closed backstop for a caller that bypasses validateProposal) — every
// other branch always succeeds. As in isEmptySimpleValue above, the parameter type already narrows
// to exactly these four cases, so there is no unreachable `default: never` arm.
//
// I2: a blank/whitespace-only `rawValue`, or a tags/bullets value that splits down to nothing (e.g.
// `' , ,  '`), must fail closed rather than "successfully" filling in an empty string / empty list
// — that would burn the note's one-shot Gemini call and mark it 'filed' with nothing actually
// filed, and it can never be re-proposed. `text` has no split step, so it needs its own trim check;
// `tags`/`bullets` reject when their own split produces zero items (subsumes the trim case, since
// an all-whitespace string with no separators also splits to nothing after trimming/filtering).
// F4 (D-M10-12 part 3): the `text` arm also trims the value it writes — `tags`/`bullets` already
// trim every element via `splitList` below, so `text` was the one simple type that filled with its
// padding intact, showing a different string than the (trimmed, at construction) proposal strip.
function fillSimpleInput(input: Exclude<FillableInput, { type: 'fields' }>, rawValue: string): SectionInput | null {
  switch (input.type) {
    case 'text':
      return rawValue.trim() === '' ? null : { ...input, value: rawValue.trim() }
    case 'tags': {
      const items = splitList(rawValue, ',')
      return items.length === 0 ? null : { ...input, value: items }
    }
    case 'bullets': {
      const items = splitList(rawValue, '\n')
      return items.length === 0 ? null : { ...input, value: items }
    }
    case 'number': {
      const parsed = parseFiniteNumber(rawValue)
      if (parsed === null) return null
      return { ...input, value: parsed }
    }
  }
}

// A NEW inputs array with `oldInput` swapped for `newInput`, matched by reference (not by label —
// so even if two inputs somehow shared a label, only the one `find` actually resolved earlier is
// replaced). Every other input is the SAME object, not a clone: gifts.ts's toggleSorted/
// setOccasion convention. Never mutates `inputs`.
function replaceInput(inputs: SectionInput[], oldInput: SectionInput, newInput: SectionInput): SectionInput[] {
  return inputs.map((i) => (i === oldInput ? newInput : i))
}

// ---------------------------------------------------------------------------------------------
// 1. buildProposalRequest — what gets sent to Gemini, or null for "don't call it at all"
// ---------------------------------------------------------------------------------------------

// Eligible section = belongs to THIS person (I1 — see below) AND is readable for the 'ai' surface
// (readableContentFor is the ONLY sensitivity check in this file — see the file-level comment) AND
// has at least one eligible input. Eligible input = a fillable type that is currently empty (for
// `fields`, "empty" means "has at least one empty pair" — the request carries exactly those pair
// keys, nothing else). A caller gets `null` when there is nothing worth asking about, so it can
// skip the Gemini call entirely rather than spend a round-trip (and bill a request) on a note with
// nothing fillable.
//
// I1: `sections` is filtered to `section.personId === person.$id` defensively — a caller that
// passes a mixed section list (e.g. a wiring slip, or a future call site that queries more broadly
// than one person) must not have another person's section title/labels shown to Gemini under this
// person's name. This is a belt-and-suspenders check: real callers are expected to already scope
// `sections` to one person, but this function does not trust that on faith.
export function buildProposalRequest(
  note: CaptureNoteDoc,
  person: PersonDoc,
  sections: SectionDoc[],
  settings: SensitivitySettings,
): ProposalRequest | null {
  const eligibleSections: ProposalRequestSection[] = []

  for (const section of sections) {
    if (section.personId !== person.$id) continue
    if (SensitiveContentGateway.readableContentFor('ai', section, section, settings) === null) continue

    const inputs: ProposalRequestInput[] = []
    for (const input of section.inputs) {
      // D-M10-13: a label the model can't unambiguously name is never offered as a target — checked
      // against ALL of the section's inputs, not just the fillable ones (see inputsWithLabel).
      if (inputsWithLabel(section.inputs, input.label).length !== 1) continue
      if (!isFillableInput(input)) continue

      if (input.type === 'fields') {
        const keys = emptyFieldKeys(input)
        if (keys.length === 0) continue
        inputs.push({ label: input.label, type: input.type, keys })
      } else {
        if (!isEmptySimpleValue(input)) continue
        inputs.push({ label: input.label, type: input.type })
      }
    }

    if (inputs.length === 0) continue
    eligibleSections.push({ id: section.$id, title: section.title, inputs })
  }

  if (eligibleSections.length === 0) return null
  return { noteText: note.text, personName: person.name, sections: eligibleSections }
}

// ---------------------------------------------------------------------------------------------
// 2. validateProposal — is the model's reply a real, eligible target on THIS person?
// ---------------------------------------------------------------------------------------------

const RAW_PROPOSAL_KEYS = ['sectionId', 'sectionTitle', 'label', 'key', 'value', 'summary'] as const
type RawProposalKey = (typeof RAW_PROPOSAL_KEYS)[number]

// `raw` is `unknown` because it is a parsed Gemini reply — this function must be total (never
// throw) whatever shape it turns out to be, so the very first check is a structural one, not a
// property access.
function isRawProposalShape(raw: unknown): raw is Record<RawProposalKey, string> {
  if (typeof raw !== 'object' || raw === null) return false
  const obj = raw as Record<string, unknown>
  return RAW_PROPOSAL_KEYS.every((key) => typeof obj[key] === 'string')
}

// Total and pure: every rejection is a plain `return null`, never a thrown error, so a caller
// (T4's route) can call this directly on whatever JSON the model returned without a try/catch of
// its own. `sectionTitle` on the RETURNED AiProposal always comes from the section this function
// looked up — never from `raw.sectionTitle` — so the model cannot dictate what title the "Fill out
// with AI" strip displays for a section it may not even be honest about.
export function validateProposal(
  raw: unknown,
  sections: SectionDoc[],
  settings: SensitivitySettings,
): AiProposal | null {
  if (!isRawProposalShape(raw)) return null

  const section = sections.find((s) => s.$id === raw.sectionId)
  if (!section) return null
  if (SensitiveContentGateway.readableContentFor('ai', section, section, settings) === null) return null

  // D-M10-13: a label that names more than one input on this section is not a valid target.
  // `AiProposal` carries no `type` to disambiguate which of two same-labelled inputs was meant, and
  // what a fill MEANS is type-dependent — buildProposalRequest can offer both duplicates to the
  // model as two entries differing only in `type` (label-uniqueness is a request-time filter, not
  // something this function may assume the model's reply respects), the model can name the shared
  // label once, and a first-match resolution can then silently pick the WRONG one of the two while
  // every other check still passes. `inputsWithLabel` returning anything other than exactly one
  // match rejects both the "no match" and the "ambiguous match" case in one check.
  const matches = inputsWithLabel(section.inputs, raw.label)
  if (matches.length !== 1) return null
  const [input] = matches
  if (!isFillableInput(input)) return null

  // F1 (D-M10-12 part 1): the blank-value refusal is type-independent, so it sits ABOVE the type
  // branch below — it must reach the 'fields' arm too, not just the non-fields `else` (I2's
  // original fix only ever touched the latter, leaving 'fields' — the type the whole milestone demo
  // targets — able to validate a blank model value into a stored, permanently-unfileable proposal).
  // Applying a blank value would "succeed" vacuously (the field stays empty, or an empty list gets
  // written) while the note is marked 'filed' forever, since a note gets exactly one Gemini call in
  // its lifetime and re-proposal is gated on `proposal === null`.
  if (raw.value.trim() === '') return null

  if (input.type === 'fields') {
    const pair = findFieldPair(input, raw.key)
    if (!pair) return null
    if (pair.v !== '') return null
  } else {
    if (raw.key !== '') return null
    if (!isEmptySimpleValue(input)) return null
    // A tags value can be non-blank yet still split down to nothing (e.g. `' , ,  '` has no real
    // content once each piece is trimmed) — the same vacuous-fill risk as a literal blank. `bullets`
    // needs no equivalent check here: its separator, `'\n'`, is itself whitespace, so the hoisted
    // `.trim()` guard above already guarantees `splitList(raw.value, '\n')` is non-empty whenever
    // it's reached — any non-whitespace character that keeps `raw.value.trim()` non-empty
    // necessarily survives inside whichever line it falls on, so a `bullets`-specific version of
    // this check would be unreachable dead code (the 100% branch-coverage gate proved this
    // directly: v8 reported it 0/7). `tags`'s separator, `','`, is NOT whitespace, so the same
    // argument does not apply there — this is exactly why only `tags` needs the extra check and
    // `bullets` does not.
    if (input.type === 'tags' && splitList(raw.value, ',').length === 0) return null
    // A malformed number is a malformed PROPOSAL, not a type problem: reject it up front so
    // applyProposal never has to see an unparseable value at all (its own defensive branch is
    // there only for a caller that bypasses this function). This also catches a whitespace-only
    // number value defensively (`parseFiniteNumber` rejects it), on top of the blank check above.
    if (input.type === 'number' && parseFiniteNumber(raw.value) === null) return null
  }

  // F4 (D-M10-12 part 3) / M1: trim, clamp, then trim AGAIN — at this one construction site, for
  // every type including 'fields' — `tags`/`bullets` already trim every element via `splitList`
  // downstream in applyProposal, so `text` and `fields` (which write the raw string verbatim) were
  // the two types whose stored value could show padding the proposal strip and the filled field
  // disagreed on. The second trim (trimAndClamp, above) closes M1: a clamp that lands mid-string can
  // reintroduce trailing whitespace the first trim already removed. M4: `summary` gets the identical
  // discipline — it is rendered verbatim in the proposal strip and was previously clamped but never
  // trimmed at all.
  const proposal: AiProposal = {
    sectionId: section.$id,
    sectionTitle: section.title,
    label: input.label,
    key: raw.key,
    value: trimAndClamp(raw.value, MAX_VALUE_LEN),
    summary: trimAndClamp(raw.summary, MAX_SUMMARY_LEN),
  }
  // N1: the per-field clamps above bound `value`/`summary` individually, but not the SERIALIZED
  // size Appwrite actually enforces (see the const's comment). Check that directly as the final
  // gate, rather than trust the sum of per-field promises.
  if (JSON.stringify(proposal).length > MAX_PROPOSAL_JSON_LEN) return null
  return proposal
}

// ---------------------------------------------------------------------------------------------
// 3. applyProposal — the enforcement point, re-checked against freshly loaded data
// ---------------------------------------------------------------------------------------------

// Run against a `section` loaded fresh at apply time, not the one the proposal was built against:
// a proposal that was valid when made can be invalid now — the section may have been renamed,
// deleted (`section` is then `null`), hand-filled, or flagged sensitive in between. This function
// re-derives every one of D9's rules from that fresh data; it never trusts anything about the
// proposal's own provenance. It can only replace one existing input's value — it cannot add an
// input, append a `fields` pair, add a section, or touch a person, which makes D9's "never create
// sections or people" structural rather than merely documented. It never mutates `section.inputs`
// or anything reachable from it; every returned array/object is new.
//
// I1: the caller passes `section` separately from `proposal.sectionId` (it is whatever the caller
// freshly loaded by id), so this function also checks that `section.$id === proposal.sectionId`
// before doing anything else. Without that check, a caller wiring bug that loads the wrong section
// for the right *shape* is invisible here — and the M10 starter template (Personal Info, same
// title, same `Details` label, same `Employer` field) is instantiated identically on every person,
// so a wiring slip would silently fill a DIFFERENT person's field while the note reports success
// for the intended one.
export function applyProposal(proposal: AiProposal, section: SectionDoc | null, settings: SensitivitySettings): ApplyResult {
  if (section === null) return { ok: false, reason: 'missing-section' }
  if (section.$id !== proposal.sectionId) return { ok: false, reason: 'missing-section' }
  if (SensitiveContentGateway.readableContentFor('ai', section, section, settings) === null) {
    return { ok: false, reason: 'sensitive' }
  }

  // D-M10-13: same refusal as validateProposal's matching check above, re-checked here because a
  // section can acquire a colliding label (e.g. a rename) between propose-time and apply-time even
  // when it didn't have one when the proposal was made — apply-time re-check against fresh data is
  // the whole point of this function. 'missing-field' is the honest reason: after this rule, the
  // label names no SINGLE field.
  const matches = inputsWithLabel(section.inputs, proposal.label)
  if (matches.length !== 1) return { ok: false, reason: 'missing-field' }
  const [input] = matches

  if (input.type === 'fields') {
    const pair = findFieldPair(input, proposal.key)
    if (!pair) return { ok: false, reason: 'missing-field' }
    if (pair.v !== '') return { ok: false, reason: 'not-empty' }
    // F1 (D-M10-12 part 1): the 'fields' arm has no `fillSimpleInput` to fall through to, so it
    // needs its own blank-value refusal — this is exactly the gap the re-review found: I2's
    // original fix reached only the non-'fields' path below, leaving a hand-built, stale, or
    // otherwise-bypassed proposal free to write a blank `v` here and report ok:true.
    if (proposal.value.trim() === '') return { ok: false, reason: 'invalid-value' }

    // F4 (D-M10-12 part 3): trim at this fill site too, matching validateProposal's construction-
    // time trim — a value could reach here untrimmed via the same bypass path the guard above
    // defends against.
    const filled: SectionInput = {
      ...input,
      value: input.value.map((p) => (p === pair ? { k: p.k, v: proposal.value.trim() } : p)),
    }
    return { ok: true, inputs: replaceInput(section.inputs, input, filled) }
  }

  if (!isFillableInput(input)) return { ok: false, reason: 'unsupported-type' }
  // N4: mirrors validateProposal's `if (raw.key !== '') return null` on the non-fields path. Data
  // can change under a stored proposal between propose-time and apply-time — including the input
  // being re-typed from `fields` to something else — so a non-'' `key` here means the pairing the
  // proposal promised (a specific `fields` pair, named by key) no longer exists on this input, even
  // though the label still resolves. Apply time is exactly the case "the data changed under the
  // proposal" exists to catch; failing it the same way validateProposal would keeps the two checks
  // in sync rather than silently accepting what validate would have rejected.
  if (proposal.key !== '') return { ok: false, reason: 'missing-field' }
  if (!isEmptySimpleValue(input)) return { ok: false, reason: 'not-empty' }

  const filled = fillSimpleInput(input, proposal.value)
  if (filled === null) {
    // Defensive only: validateProposal already rejects a blank/whitespace value, a tags/bullets
    // value that splits to nothing, and an unparseable number before an AiProposal is ever
    // constructed, so this path is reachable only if a caller invokes applyProposal directly with a
    // hand-built or stale proposal (as several of this file's own tests do, to prove the defense is
    // real). Failing closed here — rather than writing an empty/NaN value or throwing — keeps
    // applyProposal total, matching validateProposal's own "never throw" contract.
    // F2 (D-M10-12 part 2): every reason `fillSimpleInput` returns null is a VALUE rejection, never
    // a type rejection (the type itself already passed `isFillableInput` above) — 'invalid-value'
    // names the rule that was actually violated; 'unsupported-type' would name the wrong one.
    return { ok: false, reason: 'invalid-value' }
  }
  return { ok: true, inputs: replaceInput(section.inputs, input, filled) }
}
