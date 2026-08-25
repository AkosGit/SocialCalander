import type { SectionDoc, SectionTemplateDoc } from '@/src/data/schema'

/**
 * Reduces a sensitive record to an anonymous stub for the offline cache (M16.1, ruling (a)).
 *
 * Sensitivity is carried by exactly two declared shapes: `SectionDoc.sensitive`
 * (schema.ts:105) and `SectionTemplate.sensitive` (schema.ts:130, inherited by
 * `SectionTemplateDoc`). Nothing else in the schema carries a sensitivity marker.
 *
 * The title is dropped, not kept: `src/domain/search.ts:192` and `:264` pass `section.title`
 * THROUGH `SensitiveContentGateway.readableContentFor`, so this codebase already treats a
 * sensitive section's title as protected content rather than metadata.
 *
 * Both stubs below construct a COMPLETE object literal of their declared return type. That is
 * load-bearing: add a field to either interface and the literal stops satisfying the type, so
 * `tsc --noEmit` fails. A new field cannot reach the cache by being silently carried through.
 */
export function stubSection(section: SectionDoc): SectionDoc {
  return {
    $id: section.$id,
    personId: section.personId,
    title: '',
    description: '',
    sensitive: true,
    order: section.order,
    inputs: [],
    updatedAt: section.updatedAt,
  }
}

export function stubTemplate(template: SectionTemplateDoc): SectionTemplateDoc {
  return {
    $id: template.$id,
    title: '',
    description: '',
    sensitive: true,
    inputs: [],
  }
}

function isSensitiveRecord(value: unknown): value is Record<string, unknown> & { sensitive: boolean } {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { sensitive?: unknown }).sensitive === 'boolean'
  )
}

function sanitizeMember(member: unknown): unknown {
  if (!isSensitiveRecord(member) || member.sensitive !== true) return member
  // Structural dispatch: only SectionDoc carries personId. See the residual in the spec (R2) for
  // what happens if a THIRD sensitive-bearing type is ever added to the schema.
  return 'personId' in member
    ? stubSection(member as unknown as SectionDoc)
    : stubTemplate(member as unknown as SectionTemplateDoc)
}

/**
 * Walks a loader payload's TOP-LEVEL array properties and stubs any sensitive member.
 *
 * Top-level is sufficient and checked: all 13 view loaders return a flat object whose
 * section/template arrays sit at the top level. It is deliberately not a deep recursive walk —
 * recursing arbitrary objects risks mangling shapes this function has no business touching.
 * Returns a fresh object; never mutates its argument.
 */
export function sanitizeForCache<T>(payload: T): T {
  if (typeof payload !== 'object' || payload === null) return payload
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(payload)) {
    out[key] = Array.isArray(value) ? value.map(sanitizeMember) : value
  }
  return out as T
}
