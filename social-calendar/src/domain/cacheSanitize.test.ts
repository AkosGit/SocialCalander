import { describe, it, expect } from 'vitest'
import { sanitizeForCache, stubSection, stubTemplate } from './cacheSanitize'
import { buildAllArmFixtures } from '@/src/test/sectionInputFixtures'
import type { SectionDoc, SectionTemplateDoc } from '@/src/data/schema'

function sensitiveSection(overrides: Partial<SectionDoc> = {}): SectionDoc {
  return {
    $id: 'sec-sensitive',
    personId: 'person-1',
    title: 'Therapy notes',
    description: 'Handle with care',
    sensitive: true,
    order: 3,
    inputs: Object.values(buildAllArmFixtures()),
    updatedAt: '2026-08-19T10:00:00.000Z',
    ...overrides,
  }
}

function plainSection(overrides: Partial<SectionDoc> = {}): SectionDoc {
  return { ...sensitiveSection(), $id: 'sec-plain', title: 'Hobbies', sensitive: false, order: 1, ...overrides }
}

describe('stubSection', () => {
  it('keeps identity and ordering, drops title, description and every input', () => {
    const stub = stubSection(sensitiveSection())
    expect(stub).toEqual({
      $id: 'sec-sensitive',
      personId: 'person-1',
      title: '',
      description: '',
      sensitive: true,
      order: 3,
      inputs: [],
      updatedAt: '2026-08-19T10:00:00.000Z',
    })
  })
})

describe('stubTemplate', () => {
  it('keeps only the id, dropping title, description and every input definition', () => {
    const template: SectionTemplateDoc = {
      $id: 'tpl-1', title: 'Health', description: 'Health notes', sensitive: true,
      inputs: [{ label: 'Notes', type: 'bullets' }],
    }
    expect(stubTemplate(template)).toEqual({
      $id: 'tpl-1', title: '', description: '', sensitive: true, inputs: [],
    })
  })
})

describe('sanitizeForCache', () => {
  // The whole-union sweep: every one of the eleven SectionInput arms lives on this section, so a
  // sanitizer that dropped only SOME arms would leave a survivor this catches. Uses the rescued
  // M16.0a builder rather than a hand-typed list, so a twelfth arm cannot silently escape.
  it('stubs a sensitive section, leaving no arm of the eleven-arm union behind', () => {
    const out = sanitizeForCache({ sections: [sensitiveSection()] })
    expect(out.sections[0].inputs).toEqual([])
    expect(out.sections[0].title).toBe('')
    expect(out.sections[0].description).toBe('')
  })

  it('passes a NON-sensitive section through completely unchanged', () => {
    const plain = plainSection()
    const out = sanitizeForCache({ sections: [plain] })
    expect(out.sections[0]).toEqual(plain)
  })

  it('stubs sensitive templates too, which a per-loader sanitizer list would have missed', () => {
    const out = sanitizeForCache({
      templates: [
        { $id: 't1', title: 'Triggers', description: 'd', sensitive: true, inputs: [{ label: 'T', type: 'bullets' }] },
        { $id: 't2', title: 'Likes', description: 'd', sensitive: false, inputs: [{ label: 'L', type: 'tags' }] },
      ] as SectionTemplateDoc[],
    })
    expect(out.templates[0].title).toBe('')
    expect(out.templates[0].inputs).toEqual([])
    expect(out.templates[1].title).toBe('Likes')
  })

  // Dispatch is structural: personId present means SectionDoc, absent means SectionTemplateDoc.
  // If dispatch were reversed, a stubbed section would lose personId/order/updatedAt.
  it('dispatches on personId, so a stubbed section keeps the fields a template does not have', () => {
    const out = sanitizeForCache({ sections: [sensitiveSection()] })
    expect(out.sections[0].personId).toBe('person-1')
    expect(out.sections[0].order).toBe(3)
    expect(out.sections[0].updatedAt).toBe('2026-08-19T10:00:00.000Z')
  })

  it('leaves non-array and non-record properties alone', () => {
    const payload = { settings: null, ai: false, person: { $id: 'p1', name: 'Lena' }, sections: [] }
    expect(sanitizeForCache(payload)).toEqual(payload)
  })

  it('returns a non-object payload unchanged', () => {
    expect(sanitizeForCache(null)).toBeNull()
    expect(sanitizeForCache('not-a-payload')).toBe('not-a-payload')
  })

  // Sanitizing must not mutate the caller's payload: cacheRead returns the FRESH object to the
  // page after sanitizing a copy for storage, so an in-place stub would blank the live view.
  it('does not mutate the input payload', () => {
    const section = sensitiveSection()
    const payload = { sections: [section] }
    sanitizeForCache(payload)
    expect(section.title).toBe('Therapy notes')
    expect(section.inputs).toHaveLength(11)
    // Guards against an in-place `value[i] = sanitizeMember(...)` implementation: that variant
    // leaves `section` itself untouched (a fresh stub replaces the array SLOT, not the object's
    // fields) but still corrupts the caller's own array by reassigning its element in place.
    expect(payload.sections[0]).toBe(section)
  })
})
