import type { SectionDoc } from '@/src/data/schema'

/**
 * True when this section is the anonymous stub the offline cache stores in place of a sensitive
 * section (see `stubSection` in cacheSanitize.ts). Views use it to render an explicit
 * "unavailable offline" state instead of a blank card.
 *
 * Detects the stub by its SHAPE rather than by the global stale flag: `useOfflineStore.stale`
 * describes the last batch of loads across the whole app, so a stale load on one view could
 * mislabel a freshly loaded section on another. Shape is local and unambiguous.
 *
 * All three conditions are required together. A non-sensitive empty section is a legitimate
 * empty section, not a stub, and must render normally.
 *
 * No false positive is reachable today, and that was MEASURED rather than assumed. Sections are
 * only ever instantiated from a `SectionTemplate` (`createSection`, app/(app)/actions.ts:305), and
 * BOTH producers of a template refuse a zero-input one: `SectionBuilder` gates Save on
 * `validateTemplate` (`sectionTemplates.ts:9` — non-empty title AND at least one labelled input),
 * and the importer drops any candidate whose valid inputs come to zero (`importCandidate`,
 * `sectionTemplates.ts:279`). `stubSection` is therefore the only producer in the codebase of a
 * section with `inputs: []`. That is also why the missing card state was a CRASH and not merely a
 * blank card: `SectionInputs` (SectionCard.tsx:76) takes its non-composite path for an empty array
 * and hands `inputs[0]` — undefined — to `InputRenderer`, which reads `input.type`.
 */
export function isOfflineStub(section: SectionDoc): boolean {
  return section.sensitive && section.title === '' && section.inputs.length === 0
}
