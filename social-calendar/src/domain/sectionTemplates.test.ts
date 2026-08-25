import { describe, it, expect, vi } from 'vitest'
import {
  validateTemplate,
  previewModel,
  instantiateOnPerson,
  toJSON,
  collectionToJSON,
  importTemplates,
  TEMPLATE_INPUT_TYPES,
} from './sectionTemplates'
import type { SectionTemplate, SectionTemplateDoc, TemplateInput, TemplateInputType } from '../data/schema'

function ti(type: TemplateInputType, label: string, options?: string[]): TemplateInput {
  return options !== undefined ? { label, type, options } : { label, type }
}

function template(overrides: Partial<SectionTemplate> = {}): SectionTemplate {
  return { title: 'Template', description: '', sensitive: false, inputs: [], ...overrides }
}

describe('validateTemplate', () => {
  it('is valid when the title is non-empty and at least one input has a label', () => {
    expect(validateTemplate({ title: 'Habits', inputs: [ti('text', 'Coffee order')] })).toBe(true)
  })

  it('is invalid when the title is blank (even with a valid input)', () => {
    expect(validateTemplate({ title: '   ', inputs: [ti('text', 'Coffee order')] })).toBe(false)
  })

  it('is invalid when there are zero inputs', () => {
    expect(validateTemplate({ title: 'Habits', inputs: [] })).toBe(false)
  })

  it('is invalid when the title is present but every input label is blank', () => {
    expect(validateTemplate({ title: 'Habits', inputs: [ti('text', ''), ti('number', '  ')] })).toBe(false)
  })

  it('is valid when at least one of several inputs has a non-blank label', () => {
    expect(validateTemplate({ title: 'Habits', inputs: [ti('text', ''), ti('number', 'Shoe size')] })).toBe(true)
  })
})

describe('previewModel — title/label fallbacks', () => {
  it('falls back the title to "Section name" when the title is blank', () => {
    const result = previewModel(template({ title: '   ' }))
    expect(result.title).toBe('Section name')
  })

  it('keeps the trimmed title, and passes description/sensitive through unchanged', () => {
    const result = previewModel(template({ title: '  Habits  ', description: 'Personal quirks', sensitive: true }))
    expect(result.title).toBe('Habits')
    expect(result.description).toBe('Personal quirks')
    expect(result.sensitive).toBe(true)
  })

  it('falls back a blank input label to "Untitled input"', () => {
    const result = previewModel(template({ inputs: [ti('text', '   ')] }))
    expect(result.inputs[0].label).toBe('Untitled input')
  })

  it('keeps a non-blank input label, trimmed', () => {
    const result = previewModel(template({ inputs: [ti('text', '  Coffee order  ')] }))
    expect(result.inputs[0].label).toBe('Coffee order')
  })
})

describe('previewModel — per-type sample mapping', () => {
  it('maps text to a sample text value', () => {
    const result = previewModel(template({ inputs: [ti('text', 'Nickname')] }))
    expect(result.inputs[0]).toEqual({ type: 'text', label: 'Nickname', value: 'Sample value' })
  })

  it('maps tags to sample tag values', () => {
    const result = previewModel(template({ inputs: [ti('tags', 'Nickname')] }))
    expect(result.inputs[0]).toEqual({ type: 'tags', label: 'Nickname', value: ['example', 'another'] })
  })

  it('maps bullets to a sample bullet note', () => {
    const result = previewModel(template({ inputs: [ti('bullets', 'Nickname')] }))
    expect(result.inputs[0]).toEqual({
      type: 'bullets',
      label: 'Nickname',
      value: ['A note you would jot here'],
    })
  })

  it('maps fields to a sample Label/Value pair', () => {
    const result = previewModel(template({ inputs: [ti('fields', 'Nickname')] }))
    expect(result.inputs[0]).toEqual({
      type: 'fields',
      label: 'Nickname',
      value: [{ k: 'Label', v: 'Value' }],
    })
  })

  it('maps number to sample value 3', () => {
    const result = previewModel(template({ inputs: [ti('number', 'Nickname')] }))
    expect(result.inputs[0]).toEqual({ type: 'number', label: 'Nickname', value: 3 })
  })

  it('maps date to a non-recurring zero-padded sample date', () => {
    const result = previewModel(template({ inputs: [ti('date', 'Nickname')] }))
    expect(result.inputs[0]).toEqual({
      type: 'date',
      label: 'Nickname',
      value: '2026-07-18',
      recurring: false,
    })
  })

  it('maps rdate to a recurring zero-padded sample date', () => {
    const result = previewModel(template({ inputs: [ti('rdate', 'Nickname')] }))
    expect(result.inputs[0]).toEqual({
      type: 'date',
      label: 'Nickname',
      value: '2026-07-18',
      recurring: true,
    })
  })

  it('maps toggle to sample value true', () => {
    const result = previewModel(template({ inputs: [ti('toggle', 'Nickname')] }))
    expect(result.inputs[0]).toEqual({ type: 'toggle', label: 'Nickname', value: true })
  })

  it('maps rating to sample value 4 of max 5', () => {
    const result = previewModel(template({ inputs: [ti('rating', 'Nickname')] }))
    expect(result.inputs[0]).toEqual({ type: 'rating', label: 'Nickname', value: 4, max: 5 })
  })

  it('maps link to the sample Instagram url/text pair', () => {
    const result = previewModel(template({ inputs: [ti('link', 'Nickname')] }))
    expect(result.inputs[0]).toEqual({
      type: 'link',
      label: 'Nickname',
      value: 'https://instagram.com/example',
      text: 'instagram.com/example',
    })
  })

  it('maps location to the sample Bar Luce, Milan place', () => {
    const result = previewModel(template({ inputs: [ti('location', 'Nickname')] }))
    expect(result.inputs[0]).toEqual({
      type: 'location',
      label: 'Nickname',
      value: { place: 'Bar Luce, Milan', lat: null, lng: null },
    })
  })
})

describe('previewModel — exhaustiveness guard', () => {
  it('throws for an input type outside the 12-string TemplateInputType vocabulary', () => {
    const bogus = { label: 'Whatever', type: 'bogus' } as unknown as TemplateInput
    expect(() => previewModel(template({ inputs: [bogus] }))).toThrow(/Unhandled TemplateInput type/)
  })
})

describe('previewModel — choice options fallback', () => {
  it('trims provided options and uses the first as the sample value', () => {
    const result = previewModel(template({ inputs: [ti('choice', 'Order', ['  Oat  ', 'Soy'])] }))
    expect(result.inputs[0]).toEqual({
      type: 'choice',
      label: 'Order',
      value: 'Oat',
      options: ['Oat', 'Soy'],
    })
  })

  it('falls back a blank option within the list to "Option N"', () => {
    const result = previewModel(template({ inputs: [ti('choice', 'Order', ['', 'Soy'])] }))
    expect(result.inputs[0]).toEqual({
      type: 'choice',
      label: 'Order',
      value: 'Option 1',
      options: ['Option 1', 'Soy'],
    })
  })

  it('falls back entirely to Oat/Black/Flat white when no options are given', () => {
    const result = previewModel(template({ inputs: [ti('choice', 'Order')] }))
    expect(result.inputs[0]).toEqual({
      type: 'choice',
      label: 'Order',
      value: 'Oat',
      options: ['Oat', 'Black', 'Flat white'],
    })
  })
})

describe('instantiateOnPerson — top-level fields', () => {
  it('sets personId, order, title, description, and sensitive from the template', () => {
    const t = template({ title: 'Habits', description: 'Personal quirks', sensitive: true, inputs: [ti('text', 'Coffee')] })
    const result = instantiateOnPerson(t, 'person-42', 3)
    expect(result.personId).toBe('person-42')
    expect(result.order).toBe(3)
    expect(result.title).toBe('Habits')
    expect(result.description).toBe('Personal quirks')
    expect(result.sensitive).toBe(true)
  })

  it('keeps the real input label unchanged, with no "Untitled input" fallback for a blank label', () => {
    const t = template({ inputs: [ti('text', '   ')] })
    const result = instantiateOnPerson(t, 'person-42', 0)
    expect(result.inputs[0].label).toBe('   ')
  })
})

describe('instantiateOnPerson — per-type placeholder mapping', () => {
  it('maps text to placeholder "Tap to add"', () => {
    const result = instantiateOnPerson(template({ inputs: [ti('text', 'Nickname')] }), 'p1', 0)
    expect(result.inputs[0]).toEqual({ type: 'text', label: 'Nickname', value: 'Tap to add' })
  })

  it('maps tags to placeholder ["Tap to add"]', () => {
    const result = instantiateOnPerson(template({ inputs: [ti('tags', 'Nickname')] }), 'p1', 0)
    expect(result.inputs[0]).toEqual({ type: 'tags', label: 'Nickname', value: ['Tap to add'] })
  })

  it('maps bullets to placeholder ["Tap to add a note"]', () => {
    const result = instantiateOnPerson(template({ inputs: [ti('bullets', 'Nickname')] }), 'p1', 0)
    expect(result.inputs[0]).toEqual({
      type: 'bullets',
      label: 'Nickname',
      value: ['Tap to add a note'],
    })
  })

  it('maps fields to a placeholder Detail/"Tap to add" pair', () => {
    const result = instantiateOnPerson(template({ inputs: [ti('fields', 'Nickname')] }), 'p1', 0)
    expect(result.inputs[0]).toEqual({
      type: 'fields',
      label: 'Nickname',
      value: [{ k: 'Detail', v: 'Tap to add' }],
    })
  })

  it('maps number to placeholder value 0', () => {
    const result = instantiateOnPerson(template({ inputs: [ti('number', 'Nickname')] }), 'p1', 0)
    expect(result.inputs[0]).toEqual({ type: 'number', label: 'Nickname', value: 0 })
  })

  it('maps date to a non-recurring zero-padded placeholder date', () => {
    const result = instantiateOnPerson(template({ inputs: [ti('date', 'Nickname')] }), 'p1', 0)
    expect(result.inputs[0]).toEqual({
      type: 'date',
      label: 'Nickname',
      value: '2026-07-15',
      recurring: false,
    })
  })

  it('maps rdate to a recurring zero-padded placeholder date', () => {
    const result = instantiateOnPerson(template({ inputs: [ti('rdate', 'Nickname')] }), 'p1', 0)
    expect(result.inputs[0]).toEqual({
      type: 'date',
      label: 'Nickname',
      value: '2026-07-15',
      recurring: true,
    })
  })

  it('maps toggle to placeholder value false', () => {
    const result = instantiateOnPerson(template({ inputs: [ti('toggle', 'Nickname')] }), 'p1', 0)
    expect(result.inputs[0]).toEqual({ type: 'toggle', label: 'Nickname', value: false })
  })

  it('maps rating to placeholder value 3 of max 5', () => {
    const result = instantiateOnPerson(template({ inputs: [ti('rating', 'Nickname')] }), 'p1', 0)
    expect(result.inputs[0]).toEqual({ type: 'rating', label: 'Nickname', value: 3, max: 5 })
  })

  it('maps link to empty url/text placeholders', () => {
    const result = instantiateOnPerson(template({ inputs: [ti('link', 'Nickname')] }), 'p1', 0)
    expect(result.inputs[0]).toEqual({ type: 'link', label: 'Nickname', value: '', text: '' })
  })

  it('maps location to placeholder "Tap to add" place', () => {
    const result = instantiateOnPerson(template({ inputs: [ti('location', 'Nickname')] }), 'p1', 0)
    expect(result.inputs[0]).toEqual({
      type: 'location',
      label: 'Nickname',
      value: { place: 'Tap to add', lat: null, lng: null },
    })
  })
})

describe('instantiateOnPerson — choice options fallback', () => {
  it('uses the provided options as-is, with the first as the value', () => {
    const result = instantiateOnPerson(template({ inputs: [ti('choice', 'Order', ['Oat', 'Soy'])] }), 'p1', 0)
    expect(result.inputs[0]).toEqual({
      type: 'choice',
      label: 'Order',
      value: 'Oat',
      options: ['Oat', 'Soy'],
    })
  })

  it('falls back to Option A/B/C when there is no options key', () => {
    const result = instantiateOnPerson(template({ inputs: [ti('choice', 'Order')] }), 'p1', 0)
    expect(result.inputs[0]).toEqual({
      type: 'choice',
      label: 'Order',
      value: 'Option A',
      options: ['Option A', 'Option B', 'Option C'],
    })
  })

  it('falls back to Option A/B/C when options is an empty array', () => {
    const result = instantiateOnPerson(template({ inputs: [ti('choice', 'Order', [])] }), 'p1', 0)
    expect(result.inputs[0]).toEqual({
      type: 'choice',
      label: 'Order',
      value: 'Option A',
      options: ['Option A', 'Option B', 'Option C'],
    })
  })
})

describe('instantiateOnPerson — exhaustiveness guard', () => {
  it('throws for an input type outside the 12-string TemplateInputType vocabulary', () => {
    const bogus = { label: 'Whatever', type: 'bogus' } as unknown as TemplateInput
    expect(() => instantiateOnPerson(template({ inputs: [bogus] }), 'p1', 0)).toThrow(/Unhandled TemplateInput type/)
  })
})

describe('toJSON', () => {
  it('drops $id and returns only title/description/sensitive/inputs', () => {
    const doc: SectionTemplateDoc = {
      $id: 'tmpl-1',
      title: 'Habits',
      description: 'Personal quirks',
      sensitive: true,
      inputs: [ti('text', 'Coffee order')],
    }
    const result = toJSON(doc)
    expect(result).toEqual({
      title: 'Habits',
      description: 'Personal quirks',
      sensitive: true,
      inputs: [{ label: 'Coffee order', type: 'text' }],
    })
    expect(result).not.toHaveProperty('$id')
  })

  it('keeps options on an input when present', () => {
    const t = template({ inputs: [ti('choice', 'Order', ['Oat', 'Soy'])] })
    const result = toJSON(t)
    expect(result.inputs[0]).toEqual({ label: 'Order', type: 'choice', options: ['Oat', 'Soy'] })
  })

  it('omits the options key entirely on an input with no options', () => {
    const t = template({ inputs: [ti('text', 'Coffee order')] })
    const result = toJSON(t)
    expect('options' in result.inputs[0]).toBe(false)
  })
})

describe('collectionToJSON', () => {
  it('wraps a mapped array of templates under a "templates" key', () => {
    const t1 = template({ title: 'Habits', inputs: [ti('text', 'Coffee order')] })
    const t2 = template({ title: 'Wishlist', inputs: [ti('choice', 'Size', ['S', 'M'])] })
    const result = collectionToJSON([t1, t2])
    expect(result).toEqual({
      templates: [
        { title: 'Habits', description: '', sensitive: false, inputs: [{ label: 'Coffee order', type: 'text' }] },
        {
          title: 'Wishlist',
          description: '',
          sensitive: false,
          inputs: [{ label: 'Size', type: 'choice', options: ['S', 'M'] }],
        },
      ],
    })
  })
})

// M3 T2: importTemplates(jsonText) — the D14 forgiving JSON importer. See
// .superpowers/sdd/m3-task-T2-brief.md for the authoritative spec and exact strings.
describe('importTemplates', () => {
  describe('JSON parsing', () => {
    it('returns ok:false with a message starting with the exact prefix for invalid JSON', () => {
      const result = importTemplates('{bad')
      expect(result.ok).toBe(false)
      expect(result.message.startsWith('⚠ Invalid JSON — ')).toBe(true)
      expect(result.templates).toEqual([])
    })

    it('stringifies a non-Error thrown value in the invalid-JSON message', () => {
      // Exercises the `e instanceof Error ? ... : String(e)` fallback branch, which a real
      // JSON.parse SyntaxError can never take.
      const spy = vi.spyOn(JSON, 'parse').mockImplementation(() => {
        throw 'boom'
      })
      const result = importTemplates('irrelevant')
      expect(result.ok).toBe(false)
      expect(result.message).toBe('⚠ Invalid JSON — boom')
      spy.mockRestore()
    })
  })

  describe('shape normalization', () => {
    it('imports a single bare object', () => {
      const result = importTemplates(JSON.stringify({ title: 'Solo', inputs: [{ label: 'Name', type: 'text' }] }))
      expect(result.ok).toBe(true)
      expect(result.templates).toHaveLength(1)
      expect(result.templates[0]).toEqual({
        title: 'Solo',
        description: '',
        sensitive: false,
        inputs: [{ label: 'Name', type: 'text' }],
      })
    })

    it('imports a bare array of two templates, pluralizing the message', () => {
      const result = importTemplates(
        JSON.stringify([
          { title: 'A', inputs: [{ label: 'X', type: 'text' }] },
          { title: 'B', inputs: [{ label: 'Y', type: 'text' }] },
        ]),
      )
      expect(result.ok).toBe(true)
      expect(result.templates).toHaveLength(2)
      expect(result.message).toBe('✓ Imported 2 sections into your library.')
    })

    it('imports a wrapped { templates: [...] } object', () => {
      const result = importTemplates(
        JSON.stringify({ templates: [{ title: 'A', inputs: [{ label: 'X', type: 'text' }] }] }),
      )
      expect(result.ok).toBe(true)
      expect(result.templates).toHaveLength(1)
      expect(result.message).toBe('✓ Imported 1 section into your library.')
    })

    it('falls back to the single-candidate case when parsed.templates is present but not an array', () => {
      const result = importTemplates(JSON.stringify({ templates: 'x' }))
      expect(result.ok).toBe(false)
      expect(result.message).toBe('⚠ No valid section definitions found.')
    })

    it('treats a bare null as a malformed single candidate', () => {
      const result = importTemplates('null')
      expect(result.ok).toBe(false)
      expect(result.message).toBe('⚠ No valid section definitions found.')
      expect(result.warnings).toContain('Skipped a malformed section definition (candidate 1).')
    })

    it('treats a bare number as a malformed single candidate', () => {
      const result = importTemplates('42')
      expect(result.ok).toBe(false)
      expect(result.message).toBe('⚠ No valid section definitions found.')
      expect(result.warnings).toContain('Skipped a malformed section definition (candidate 1).')
    })

    it('treats a bare string as a malformed single candidate', () => {
      const result = importTemplates('"oops"')
      expect(result.ok).toBe(false)
      expect(result.message).toBe('⚠ No valid section definitions found.')
      expect(result.warnings).toContain('Skipped a malformed section definition (candidate 1).')
    })

    it('skips an array-shaped candidate as malformed (not a plain object)', () => {
      const result = importTemplates(
        JSON.stringify([[1, 2], { title: 'Good', inputs: [{ label: 'X', type: 'text' }] }]),
      )
      expect(result.ok).toBe(true)
      expect(result.templates).toHaveLength(1)
      expect(result.templates[0].title).toBe('Good')
      expect(result.warnings).toContain('Skipped a malformed section definition (candidate 1).')
    })

    it('treats an empty array as zero valid templates', () => {
      const result = importTemplates('[]')
      expect(result.ok).toBe(false)
      expect(result.message).toBe('⚠ No valid section definitions found.')
    })
  })

  describe('input type handling', () => {
    it('preserves every one of the 12 known input types, including choice options', () => {
      const result = importTemplates(
        JSON.stringify({
          title: 'AllTypes',
          inputs: [
            { label: 'A', type: 'text' },
            { label: 'B', type: 'tags' },
            { label: 'C', type: 'bullets' },
            { label: 'D', type: 'fields' },
            { label: 'E', type: 'number' },
            { label: 'F', type: 'date' },
            { label: 'G', type: 'rdate' },
            { label: 'H', type: 'choice', options: ['One', 'Two'] },
            { label: 'I', type: 'toggle' },
            { label: 'J', type: 'rating' },
            { label: 'K', type: 'link' },
            { label: 'L', type: 'location' },
          ],
        }),
      )
      expect(result.ok).toBe(true)
      const types = result.templates[0].inputs.map((i) => i.type)
      expect(types).toEqual([
        'text', 'tags', 'bullets', 'fields', 'number',
        'date', 'rdate', 'choice', 'toggle', 'rating', 'link', 'location',
      ])
      const choiceInput = result.templates[0].inputs.find((i) => i.type === 'choice')
      expect(choiceInput).toEqual({ label: 'H', type: 'choice', options: ['One', 'Two'] })
    })

    // T3b (D-M14-28): `isKnownInputType` moved from an array `.includes()` check (immune to this
    // by construction) to `TEMPLATE_INPUT_TYPES`, a plain-object `Record` literal — which
    // introduces the T3-review B3 hazard array membership never had: `in` sees INHERITED
    // `Object.prototype` names, not just the table's own twelve keys. Every one of these five
    // strings names a real `Object.prototype` member, so a `t in TEMPLATE_INPUT_TYPES` mutant
    // would wrongly accept all five as valid `TemplateInputType`s instead of coercing them.
    it.each(['toString', 'constructor', 'valueOf', 'hasOwnProperty', '__proto__'])(
      'coerces "%s" (an inherited Object.prototype name, not an OWN TEMPLATE_INPUT_TYPES key) to text with a warning — B3',
      (type) => {
        const result = importTemplates(JSON.stringify({ title: 'T', inputs: [{ label: 'L', type }] }))
        expect(result.templates[0].inputs[0].type).toBe('text')
        expect(result.warnings).toEqual([`Unknown input type "${type}" in "T" (input 1) — imported as Text.`])
      },
    )

    it('coerces an unknown input type to text and warns (the D14 headline case)', () => {
      const result = importTemplates(
        JSON.stringify({ templates: [{ title: 'Pets', inputs: [{ label: 'Name', type: 'weird' }] }] }),
      )
      expect(result.ok).toBe(true)
      expect(result.templates).toHaveLength(1)
      expect(result.templates[0].inputs[0].type).toBe('text')
      expect(result.warnings).toContain('Unknown input type "weird" in "Pets" (input 1) — imported as Text.')
    })

    it('shows "undefined" as the raw type when the type key is missing entirely', () => {
      const result = importTemplates(JSON.stringify({ title: 'Ghost', inputs: [{ label: 'Name' }] }))
      expect(result.ok).toBe(true)
      expect(result.templates[0].inputs[0].type).toBe('text')
      expect(result.warnings).toContain('Unknown input type "undefined" in "Ghost" (input 1) — imported as Text.')
    })

    // D-M14-28 (T3b): `importTemplates` is now the ONE owner of the JSON arm, including the file
    // picker's untrusted files — not just the M3 paste flow. `String(x.type)` in the unknown-type
    // warning throws on an ordinary JSON file whose `type` value is an object with a non-callable
    // own `toString` (`ToPrimitive` finds nothing callable): `[{"type":{"toString":1}}]`. Ruled
    // (D-M14-28, "byte-identical except where the shipped parser throws"): the previously-crashing
    // warning now renders as text instead, via the same `safeString` total-coercion pattern
    // `portability.ts` already uses — this is the one INTENDED behaviour change on `importTemplates`
    // itself, everything else about it stays byte-identical.
    it('does not throw on a hostile-toString input type — renders the warning as text instead (D-M14-28 safeString sweep)', () => {
      expect(() => importTemplates(
        JSON.stringify({ title: 'T', inputs: [{ label: 'L', type: { toString: 1 } }] }),
      )).not.toThrow()
      const result = importTemplates(
        JSON.stringify({ title: 'T', inputs: [{ label: 'L', type: { toString: 1 } }] }),
      )
      expect(result.ok).toBe(true)
      expect(result.templates[0].inputs[0].type).toBe('text')
      // `safeString({toString: 1})` degrades to '' (the catch fallback) — the same degraded value
      // `portability.ts`'s own `safeString` produces for the identical hostile shape.
      expect(result.warnings).toEqual(['Unknown input type "" in "T" (input 1) — imported as Text.'])
    })

    it('omits options for a non-choice input even when the source JSON includes an options array', () => {
      const result = importTemplates(
        JSON.stringify({ title: 'T', inputs: [{ label: 'X', type: 'text', options: ['a', 'b'] }] }),
      )
      expect('options' in result.templates[0].inputs[0]).toBe(false)
    })

    it('omits options for a choice input whose options are missing', () => {
      const result = importTemplates(JSON.stringify({ title: 'T', inputs: [{ label: 'Size', type: 'choice' }] }))
      expect('options' in result.templates[0].inputs[0]).toBe(false)
    })

    it('filters non-string entries out of a choice input options array', () => {
      const result = importTemplates(
        JSON.stringify({ title: 'T', inputs: [{ label: 'Size', type: 'choice', options: ['S', 42, 'M', null] }] }),
      )
      expect(result.templates[0].inputs[0]).toEqual({ label: 'Size', type: 'choice', options: ['S', 'M'] })
    })
  })

  describe('malformed inputs and candidates', () => {
    it('skips a non-object input entry, keeping the rest of the template', () => {
      const result = importTemplates(
        JSON.stringify({ title: 'Mixed', inputs: [42, { label: 'Good', type: 'text' }] }),
      )
      expect(result.ok).toBe(true)
      expect(result.templates[0].inputs).toEqual([{ label: 'Good', type: 'text' }])
      expect(result.warnings).toContain('Skipped a malformed input in "Mixed" (input 1).')
    })

    it('skips the whole template when its only input is malformed', () => {
      const result = importTemplates(JSON.stringify({ title: 'AllBad', inputs: [42] }))
      expect(result.ok).toBe(false)
      expect(result.warnings).toContain('Skipped a malformed input in "AllBad" (input 1).')
      expect(result.warnings).toContain('Skipped "AllBad" — it has no inputs (candidate 1).')
    })

    it('skips a template whose inputs key is missing entirely', () => {
      const result = importTemplates(JSON.stringify({ title: 'NoInputsField' }))
      expect(result.ok).toBe(false)
      expect(result.warnings).toContain('Skipped "NoInputsField" — it has no inputs (candidate 1).')
    })

    it('partial success: imports the valid template and warns about the input-less one', () => {
      const result = importTemplates(
        JSON.stringify([
          { title: 'Good', inputs: [{ label: 'X', type: 'text' }] },
          { title: 'Empty', inputs: [] },
        ]),
      )
      expect(result.ok).toBe(true)
      expect(result.templates).toHaveLength(1)
      expect(result.templates[0].title).toBe('Good')
      expect(result.message).toBe('✓ Imported 1 section into your library.')
      expect(result.warnings).toContain('Skipped "Empty" — it has no inputs (candidate 2).')
    })

    it('reports zero valid templates when every candidate has no inputs', () => {
      const result = importTemplates(
        JSON.stringify([
          { title: 'A', inputs: [] },
          { title: 'B', inputs: [] },
        ]),
      )
      expect(result.ok).toBe(false)
      expect(result.message).toBe('⚠ No valid section definitions found.')
    })
  })

  describe('field-name flexibility', () => {
    it('uses "desc" when "description" is absent', () => {
      const result = importTemplates(
        JSON.stringify({ title: 'T', desc: 'via desc', inputs: [{ label: 'X', type: 'text' }] }),
      )
      expect(result.templates[0].description).toBe('via desc')
    })

    it('prefers "description" over "desc" when both are present', () => {
      const result = importTemplates(
        JSON.stringify({ title: 'T', description: 'primary', desc: 'secondary', inputs: [{ label: 'X', type: 'text' }] }),
      )
      expect(result.templates[0].description).toBe('primary')
    })

    it('coerces a non-string description to the empty string', () => {
      const result = importTemplates(
        JSON.stringify({ title: 'T', description: 42, inputs: [{ label: 'X', type: 'text' }] }),
      )
      expect(result.templates[0].description).toBe('')
    })

    it('uses "sens" when "sensitive" is absent', () => {
      const result = importTemplates(
        JSON.stringify({ title: 'T', sens: true, inputs: [{ label: 'X', type: 'text' }] }),
      )
      expect(result.templates[0].sensitive).toBe(true)
    })

    it('respects an explicit sensitive:false even when sens is truthy', () => {
      const result = importTemplates(
        JSON.stringify({ title: 'T', sensitive: false, sens: true, inputs: [{ label: 'X', type: 'text' }] }),
      )
      expect(result.templates[0].sensitive).toBe(false)
    })
  })

  describe('title and label defaults', () => {
    it('defaults a missing title to "Untitled"', () => {
      const result = importTemplates(JSON.stringify({ inputs: [{ label: 'X', type: 'text' }] }))
      expect(result.templates[0].title).toBe('Untitled')
    })

    it('defaults a blank title to "Untitled"', () => {
      const result = importTemplates(JSON.stringify({ title: '   ', inputs: [{ label: 'X', type: 'text' }] }))
      expect(result.templates[0].title).toBe('Untitled')
    })

    it('defaults a missing input label to "Input"', () => {
      const result = importTemplates(JSON.stringify({ title: 'T', inputs: [{ type: 'text' }] }))
      expect(result.templates[0].inputs[0].label).toBe('Input')
    })

    it('defaults a blank input label to "Input"', () => {
      const result = importTemplates(JSON.stringify({ title: 'T', inputs: [{ label: '   ', type: 'text' }] }))
      expect(result.templates[0].inputs[0].label).toBe('Input')
    })
  })

  // T3b3 (D-M14-28, wave 28): converted from a per-site ENUMERATION (three fixtures, one per known
  // construction site) to an OUTPUT-LEVEL invariant — the enumeration is exactly the shape that
  // shipped twice on this milestone and generalises to nothing: a fourth construction site added
  // tomorrow costs a fixture nobody remembers to add. This block instead: (1) derives its twelve
  // input types from a LOCAL compile-checked `Record<TemplateInputType, true>` table — the same
  // pattern `TEMPLATE_INPUT_TYPES` in sectionTemplates.ts uses — so a thirteenth union member is a
  // `tsc` error here too, never a silently-skipped case; (2) for each type builds one input carrying
  // a sentinel extra key (plus a `choice`-shaped `options` array, so the choice-only construction
  // site is actually entered rather than just the type string being right), and a template carrying
  // its own sentinel extra key; (3) WALKS the whole `ImportResult` — every object's own keys and
  // every leaf value, recursively — rather than asserting `Object.keys` at positions a human already
  // decided were where a leak would show up. Subsumes and replaces the three former per-site
  // fixtures (T3b RE-review A1/N1): the template-level leak, the plain-input leak and the choice-
  // input leak are each still exercised, by construction, without the oracle ever counting them.
  describe('extra properties are dropped — output-level invariant (T3b3, D-M14-28 wave 28)', () => {
    const SENTINEL_KEY = '__t3b3_sentinel_key__'
    const SENTINEL_VALUE = '__t3b3_sentinel_value__'

    // The PRODUCTION compile-checked table (T3b FINAL review, item 4): imported straight from
    // `sectionTemplates.ts` rather than hand-duplicated here, so the test exercises the real
    // vocabulary — a thirteenth `TemplateInputType` member missing from THAT literal is `tsc` error
    // TS2741, and a stray extra key is TS2353, exactly as before, but with one list instead of two.
    const templateInputTypes = Object.keys(TEMPLATE_INPUT_TYPES) as TemplateInputType[]

    // The walk: every own key name and every non-container leaf value reachable from `value`.
    function collectKeysAndValues(value: unknown, keys: Set<string>, values: Set<unknown>): void {
      if (Array.isArray(value)) {
        value.forEach((v) => collectKeysAndValues(v, keys, values))
        return
      }
      if (value !== null && typeof value === 'object') {
        for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
          keys.add(k)
          collectKeysAndValues(v, keys, values)
        }
        return
      }
      values.add(value)
    }

    it.each(templateInputTypes)(
      'a sentinel extra key on a %s input, and on its template, appears nowhere in the walked output',
      (type) => {
        const inputJson: Record<string, unknown> = { label: 'L', type, [SENTINEL_KEY]: SENTINEL_VALUE }
        // Only a `choice` input with an `options` array enters `importInput`'s choice-branch return
        // statement — the third construction site — rather than falling through to the plain return
        // every other type also exercises.
        if (type === 'choice') inputJson.options = ['S', 'M']

        const result = importTemplates(
          JSON.stringify({
            title: 'T',
            inputs: [inputJson],
            [SENTINEL_KEY]: SENTINEL_VALUE,
          }),
        )

        expect(result.ok).toBe(true)
        const keys = new Set<string>()
        const values = new Set<unknown>()
        collectKeysAndValues(result, keys, values)
        expect(keys.has(SENTINEL_KEY)).toBe(false)
        expect(values.has(SENTINEL_VALUE)).toBe(false)
      },
    )
  })

  // T3b3 (D-M14-28, wave 28): converted from a per-sentence ENUMERATION (four bounding fixtures plus
  // two CR/LF fixtures, one pair per known interpolation site, plus two more for `.message`) to an
  // OUTPUT-LEVEL invariant. The prose was corrected from a list to an invariant in wave 26 and the
  // TESTS still shipped as a list in the wave-27 fix — two of the three `title` sites survived
  // unedited (T3b RE-review, N2) precisely because the oracle checked the sentences a human
  // enumerated rather than the property the spec states. This block instead builds ONE payload in
  // which every currently-known file-derived slot (title, across every sentence that interpolates
  // it; the unknown input type) carries a single fragment that is simultaneously over-long and
  // CR/LF-bearing, runs `importTemplates` once, and asserts the bound-and-escape property over EVERY
  // entry of `result.warnings` — not over named sentences, so a warning sentence added tomorrow is
  // covered by the same loop the day it exists, as long as it renders into `warnings` at all (which
  // is the whole surface T7's import preview shows). `.message` gets its own test below: it is
  // escaped by the identical rule but explicitly NOT length-bounded (D-M14-28, wave 27 ruling) — a
  // distinct property applied to `.message` instead of `.warnings[i]`, rather than a flat "every
  // string is short" claim that would be false about `.message` by design.
  describe('warning bounding and escaping — output-level invariant (T3b3, D-M14-28 wave 28)', () => {
    // A single fragment that is BOTH over-long and CR/LF-bearing. The two properties must be
    // provably INDEPENDENT (T3b FINAL review, N1; D-M14-28's general rule on two-hostile-property
    // fixtures): the CR/LF has to land INSIDE the 60-character prefix `truncateForWarning` keeps,
    // not past it — otherwise truncation eats the control characters before the escape can ever be
    // observed, and the two halves mutually mask (measured: a fixture with the CR/LF at index
    // 10 000 leaves the escape-removal mutant on `truncateForWarning`'s body at 10960/10960 green).
    // With the CR/LF at index 20 (`'Q'.repeat(20) + '\r\n' + 'R'.repeat(20000)`), removing ONLY the
    // truncation (bound uncapped, escape intact) is caught by the length assertion alone — the
    // escaped, unbounded string is ~20 022 characters; removing ONLY the escaping from the helper's
    // body (truncation intact, escape gone) is caught by the regex assertion alone — the raw `\r\n`
    // at index 20 survives inside the first 60 raw characters the truncated slice keeps. Verified by
    // mutation: both directions fail with exactly one test failing, and it is the bounding oracle.
    const HOSTILE = 'Q'.repeat(20) + '\r\n' + 'R'.repeat(20000)

    // Generous on purpose: the longest real warning sentence today has fixed wording plus at most
    // two interpolated slots, each capped at 61 characters (60 + an ellipsis) by
    // `truncateForWarning`, plus a small ordinal — nowhere near this. An untruncated HOSTILE
    // fragment is ~20 022 characters, forty times past it, so the ceiling only fires when truncation
    // has actually stopped happening.
    const WARNING_CEILING = 500

    function expectBoundedAndEscaped(s: string): void {
      expect(s.length).toBeLessThan(WARNING_CEILING)
      expect(s).not.toMatch(/[\r\n]/)
    }

    it('bounds and escapes every entry of `warnings` when every currently-known file-derived slot is hostile at once', () => {
      const result = importTemplates(
        JSON.stringify([
          // Zero valid inputs after the malformed one is dropped ⇒ hits BOTH the malformed-input
          // sentence AND the "no inputs" sentence, with the same hostile title.
          { title: HOSTILE, inputs: [42] },
          // A well-formed but unknown-typed input ⇒ hits the unknown-type sentence, hostile in its
          // title and type halves; `description` and the input's own `label` are also hostile
          // (D-M14-28's rule that every file-derived slot carries a hostile fragment, not just the
          // two a warning happens to touch today — T3b FINAL review, N3) so a sentence that starts
          // interpolating either of them tomorrow is caught the day it exists.
          { title: HOSTILE, description: HOSTILE, inputs: [{ label: HOSTILE, type: HOSTILE }] },
          // A CHOICE input with a hostile option ⇒ the `options[i]` file-derived slot, exercised
          // through the choice-branch construction site (T3b FINAL review, N3).
          { title: 'Choice template', inputs: [{ label: 'L', type: 'choice', options: [HOSTILE] }] },
          // A non-object candidate ⇒ the one warning sentence with no title at all, included so the
          // loop below also proves the property holds for a warning that interpolates nothing.
          'not-a-candidate',
        ]),
      )
      expect(result.warnings.length).toBeGreaterThan(0)
      result.warnings.forEach(expectBoundedAndEscaped)
      // Pins the REPLACEMENT TEXT, not just the absence of raw control characters (T3b FINAL
      // review, N2): a mutant that substitutes a space for the two literal characters `\n` still
      // passes `expectBoundedAndEscaped` above (a space is neither `\r` nor `\n`), so that assertion
      // alone does not pin what CR/LF gets replaced WITH. At least one warning above interpolated a
      // hostile fragment whose CR/LF sits inside the kept prefix, so its escaped form must contain
      // the literal two-character sequence `\n`.
      expect(result.warnings.some((w) => w.includes('\\n'))).toBe(true)
    })

    it('`.message` is CR/LF-escaped but explicitly NOT length-bounded — the ruled exception (D-M14-28 wave 27), folding in the two former per-sentence `.message` fixtures', () => {
      // Escaping half (former D2 fixture): the reason carries a raw CR/LF straight from the file.
      const crlfResult = importTemplates('[1,\r\n\r\nzz]')
      expect(crlfResult.ok).toBe(false)
      expect(crlfResult.message.startsWith('⚠ Invalid JSON — ')).toBe(true)
      expect(crlfResult.message).not.toMatch(/[\r\n]/)

      // Bound half (former N3/S1 fixture): derive the expectation from the REAL V8 message rather
      // than hand-typing a length, so the test stays correct across V8 versions/wordings — only the
      // LENGTH matters for proving no truncation happened, and it must itself exceed
      // `truncateForWarning`'s 60-character threshold or this test could pass under either ruling.
      const badJson = '[1 1 1 1]'
      let v8Reason = ''
      try {
        JSON.parse(badJson)
      } catch (e) {
        v8Reason = (e as Error).message
      }
      expect(v8Reason.length).toBeGreaterThan(60)
      const boundResult = importTemplates(badJson)
      expect(boundResult.ok).toBe(false)
      expect(boundResult.message).toBe('⚠ Invalid JSON — ' + v8Reason)
      expect(boundResult.message).not.toMatch(/…/)
    })
  })

  // D-M14-28 (T3b, wave 26, D3): per-item identification, restored. T3's deleted parser numbered
  // every candidate/input-identifying warning ("Template N …", "Template "X" input N …");
  // `importTemplates` never gained it, so `importTemplates('["bad","bad","bad"]')` returns three
  // IDENTICAL unnumbered warnings and a user cannot tell which entry failed. Fixed here, in the
  // same sweep that bounds the warning text, per D-M14-28's own ruling.
  describe('per-item identification in warnings (D-M14-28, wave 26, D3)', () => {
    it('numbers otherwise-identical malformed-candidate warnings by their 1-based position in the file', () => {
      const result = importTemplates(JSON.stringify(['bad', 'bad', 'bad']))
      expect(result.warnings).toEqual([
        'Skipped a malformed section definition (candidate 1).',
        'Skipped a malformed section definition (candidate 2).',
        'Skipped a malformed section definition (candidate 3).',
      ])
    })

    it('numbers otherwise-identical "no inputs" warnings by their candidate\'s 1-based position', () => {
      const result = importTemplates(
        JSON.stringify([
          { title: 'Same', inputs: [] },
          { title: 'Same', inputs: [] },
        ]),
      )
      expect(result.warnings).toEqual([
        'Skipped "Same" — it has no inputs (candidate 1).',
        'Skipped "Same" — it has no inputs (candidate 2).',
      ])
    })

    it('numbers otherwise-identical malformed-input warnings by their 1-based position within the template', () => {
      const result = importTemplates(JSON.stringify({ title: 'T', inputs: [42, 42] }))
      expect(result.warnings).toEqual([
        'Skipped a malformed input in "T" (input 1).',
        'Skipped a malformed input in "T" (input 2).',
        'Skipped "T" — it has no inputs (candidate 1).',
      ])
    })

    it('numbers otherwise-identical unknown-type warnings by their 1-based position within the template', () => {
      const result = importTemplates(
        JSON.stringify({ title: 'T', inputs: [{ label: 'X', type: 'weird' }, { label: 'Y', type: 'weird' }] }),
      )
      expect(result.warnings).toEqual([
        'Unknown input type "weird" in "T" (input 1) — imported as Text.',
        'Unknown input type "weird" in "T" (input 2) — imported as Text.',
      ])
    })
  })
})
