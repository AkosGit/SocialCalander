import type { ProposalRequest } from '@/src/domain/aiFiling'

// M10 T3 (D-M10-6, and its "Amendment (2026-07-30, found while writing the T3 brief)"). The
// Gemini seam. Server-only. Imported by T4's route (`app/api/ai/propose/route.ts`) and by
// nothing else — enforced at test time by this file's own D-M10-6 risk-guard test in
// `gemini.test.ts`, which builds the transitive reverse-import closure from this module and
// asserts no `'use client'` file is in it.
//
// THE ONE SENTENCE: this module is a transport, not a judge. `proposeFiling` never shape-checks
// or narrows the model's reply — it hands back the parsed JSON `as unknown` and lets
// `src/domain/aiFiling.ts`'s `validateProposal(raw: unknown, …)` be the only place that decides
// whether a reply is real. An adapter that shape-checked here would duplicate that module's
// `isRawProposalShape` and quietly move the safety boundary into the vendor adapter — exactly
// what the spec amendment above exists to forbid.

/**
 * Chosen from a live probe of this project's key (design doc D-M10-6): the only reachable model
 * with zero thinking-token overhead, so it is both the fastest and the cheapest for a structured
 * extraction like this one. Pinned rather than `gemini-flash-latest` so the app's behaviour
 * cannot change under it without a commit.
 *
 * Do NOT "fix" this to `gemini-2.5-flash` (retired for new keys — 404) or to `gemini-2.0-flash` /
 * `gemini-pro-latest` (both quota-blocked on this project's key).
 */
export const GEMINI_MODEL = 'gemini-3.1-flash-lite'

/**
 * Node's `fetch` has no default response timeout (the same trap `setPersonAddress`'s Nominatim
 * call guards against in `app/(app)/actions.ts` — see `GEOCODE_TIMEOUT_MS`), so a stalled Gemini
 * connection would otherwise hang the note-capture flow that triggers this call forever. 10s is
 * comfortably above the model's normal structured-extraction latency (it is the cheapest,
 * zero-thinking-token model chosen specifically for this call) while still resolving well within
 * a user's patience for "did my note get filed".
 */
export const GEMINI_TIMEOUT_MS = 10_000

export interface GeminiClient {
  /** Never throws. Resolves to the parsed reply, or `null` for every failure mode. */
  proposeFiling(request: ProposalRequest): Promise<unknown>
}

/** Builds the v1beta generateContent URL for `model`. Takes no key — the key is a header, never a URL. */
export function geminiUrl(model: string): string {
  return `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`
}

// The six `AiProposal` keys (`src/data/schema.ts`), mirrored here (not imported — `aiFiling.ts`'s
// own `RAW_PROPOSAL_KEYS` is private, and this module must not reach into that file's internals)
// so `buildGeminiBody`'s `responseSchema` asks Gemini for exactly the shape `validateProposal`
// will check the reply against. Gemini's `responseSchema` uses the (uppercase) OpenAPI-style
// `Schema` type names — `'OBJECT'` / `'STRING'` — not JSON Schema's lowercase ones.
const PROPOSAL_KEYS = ['sectionId', 'sectionTitle', 'label', 'key', 'value', 'summary'] as const

// `properties` is derived from PROPOSAL_KEYS (not hand-duplicated) so the two lists cannot drift.
const PROPOSAL_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: Object.fromEntries(PROPOSAL_KEYS.map((key) => [key, { type: 'STRING' }] as const)),
  required: [...PROPOSAL_KEYS],
} as const

/**
 * The prompt sent to Gemini. States the rules `src/domain/aiFiling.ts` enforces anyway (D9/D15) —
 * this is a courtesy to the model, not the safety boundary: a reply that ignores every rule below
 * is caught by `validateProposal`, not by anything in this file. Carries only what `request`
 * itself contains: the note text, the person's name, and — per offered section — the section's id
 * and title plus its offered inputs' label/type (and, for a `fields` input, the specific empty
 * pair keys). No other person, no section content beyond what was already offered, no id beyond
 * what `request.sections` names.
 */
function buildPrompt(request: ProposalRequest): string {
  const sectionsBlock = request.sections
    .map((section) => {
      const inputsBlock = section.inputs
        .map((input) => {
          if (input.type === 'fields') {
            const keys = (input.keys ?? []).map((k) => `"${k}"`).join(', ')
            return `    - label ${JSON.stringify(input.label)}, type "fields" — empty keys you may target: [${keys}]`
          }
          return `    - label ${JSON.stringify(input.label)}, type ${JSON.stringify(input.type)}`
        })
        .join('\n')
      return `  Section id ${JSON.stringify(section.id)}, title ${JSON.stringify(section.title)}:\n${inputsBlock}`
    })
    .join('\n')

  return [
    `A note was just captured about ${request.personName}. Decide whether the note gives a value for`,
    'exactly ONE of the fillable targets listed below, and reply with that one fill — or, if nothing',
    'in the note maps to any of them, decline by returning every field below as an empty string.',
    '',
    `Note: ${JSON.stringify(request.noteText)}`,
    '',
    'Fillable targets (choose at most one; these are the ONLY sections and fields that exist for this',
    'purpose — never invent a section, a field, or a person not listed here):',
    sectionsBlock,
    '',
    'Reply with exactly these six string fields:',
    '- sectionId: the id of the section you filled, copied VERBATIM from above (or "" to decline).',
    '- sectionTitle: that section\'s title, copied VERBATIM from above (or "" to decline).',
    '- label: the input\'s label, copied VERBATIM from above (or "" to decline).',
    '- key: for a "fields" target, ONE of that input\'s offered keys, copied VERBATIM; for every',
    '  other target type, the empty string "".',
    '- value: the proposed value as plain text.',
    '- summary: a short parse summary in the style "New job → Loop Studio".',
    '',
    'Fill only a target that is listed above — every one of them is already confirmed empty and',
    'non-sensitive. Never fill a field the note does not actually support.',
  ].join('\n')
}

/** Pure: the JSON body for the generateContent call. No fetch, no I/O — testable on its own. */
export function buildGeminiBody(request: ProposalRequest): object {
  return {
    contents: [{ role: 'user', parts: [{ text: buildPrompt(request) }] }],
    generationConfig: {
      temperature: 0,
      responseMimeType: 'application/json',
      responseSchema: PROPOSAL_RESPONSE_SCHEMA,
    },
  }
}

/**
 * Reaches defensively into Gemini's success envelope, `candidates[0].content.parts[0].text` —
 * any missing link resolves `null` rather than throwing, since this is untrusted third-party JSON
 * shape, not a contract this file can assume.
 */
function extractReplyText(payload: unknown): string | null {
  if (typeof payload !== 'object' || payload === null) return null
  const candidates = (payload as Record<string, unknown>).candidates
  if (!Array.isArray(candidates) || candidates.length === 0) return null

  const first = candidates[0]
  if (typeof first !== 'object' || first === null) return null
  const content = (first as Record<string, unknown>).content
  if (typeof content !== 'object' || content === null) return null
  const parts = (content as Record<string, unknown>).parts
  if (!Array.isArray(parts) || parts.length === 0) return null

  const firstPart = parts[0]
  if (typeof firstPart !== 'object' || firstPart === null) return null
  const text = (firstPart as Record<string, unknown>).text
  return typeof text === 'string' ? text : null
}

/** The real adapter. `process.env.GEMINI_API_KEY` is read here, inside `proposeFiling`, never at module load. */
export function createGeminiClient(): GeminiClient {
  return {
    async proposeFiling(request: ProposalRequest): Promise<unknown> {
      const key = process.env.GEMINI_API_KEY
      if (!key) return null

      try {
        const res = await fetch(geminiUrl(GEMINI_MODEL), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            // Never a query string, never a URL fragment, never logged.
            'x-goog-api-key': key,
          },
          body: JSON.stringify(buildGeminiBody(request)),
          // See GEMINI_TIMEOUT_MS above — Node's fetch has no default response timeout.
          signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
        })
        if (!res.ok) return null

        const payload = await res.json()
        const text = extractReplyText(payload)
        if (text === null) return null

        // The parsed reply is returned AS-IS — see this file's header comment. Do not shape-check
        // or narrow it here.
        return JSON.parse(text)
      } catch {
        // Any thrown failure — network error, abort/timeout, non-JSON response body, unparseable
        // text part — resolves null. This adapter never throws.
        return null
      }
    },
  }
}

/**
 * A `GeminiClient` for T4's tests: performs no `fetch`, records every request in `calls`, and
 * resolves `reply` (or `reply(request)` when a function is passed). `calls` is what lets a test
 * assert the client was never called — the D-M10-4 hard requirement that a 403 alone can't prove.
 */
export function createFakeGeminiClient(
  reply: unknown | ((request: ProposalRequest) => unknown),
): GeminiClient & { calls: ProposalRequest[] } {
  const calls: ProposalRequest[] = []
  return {
    calls,
    async proposeFiling(request: ProposalRequest): Promise<unknown> {
      calls.push(request)
      return typeof reply === 'function' ? (reply as (request: ProposalRequest) => unknown)(request) : reply
    },
  }
}
