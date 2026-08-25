import { describe, it, expect, vi } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SectionShareModal } from './SectionShareModal'
import { importTemplates } from '@/src/domain/sectionTemplates'
import type { SectionTemplate, SectionTemplateDoc } from '@/src/data/schema'

const HEALTH: SectionTemplateDoc = {
  $id: 't-health',
  title: 'Health',
  description: 'Allergies and notes.',
  sensitive: true,
  inputs: [
    { label: 'Allergies', type: 'tags' },
    { label: 'Notes', type: 'bullets' },
  ],
}

const EXPORT_INTRO =
  'The sections you selected from the library, as JSON — an array of { title, description, sensitive, inputs } definitions. Share them or drop them into another vault.'

const IMPORT_INTRO =
  'Paste one or more section definitions — a single { title, description, sensitive, inputs } object, an array of them, or a { templates: [ … ] } block. They join your library.'

describe('SectionShareModal — export mode', () => {
  it('renders the modal title, the verbatim intro, and the selected templates serialized as pretty { templates: [...] } JSON', () => {
    render(<SectionShareModal open mode="export" selectedTemplates={[HEALTH]} onImport={vi.fn()} onClose={vi.fn()} />)

    expect(screen.getByRole('heading', { name: 'Section definition' })).toBeInTheDocument()
    expect(screen.getByText(EXPORT_INTRO)).toBeInTheDocument()

    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement
    const parsed = JSON.parse(textarea.value)
    expect(Array.isArray(parsed.templates)).toBe(true)
    expect(parsed.templates[0].title).toBe('Health')
    // collectionToJSON strips the doc's $id from the wire shape.
    expect(parsed.templates[0]).not.toHaveProperty('$id')
    // 2-space indent (matches JSON.stringify(x, null, 2)).
    expect(textarea.value).toContain('\n  "templates"')

    expect(screen.getByRole('button', { name: 'Download .json' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy to clipboard' })).toBeInTheDocument()
    // Export mode shows NO import affordance.
    expect(screen.queryByRole('button', { name: 'Import to library' })).not.toBeInTheDocument()
  })

  it('Copy to clipboard writes the exact export text via navigator.clipboard.writeText', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })

    render(<SectionShareModal open mode="export" selectedTemplates={[HEALTH]} onImport={vi.fn()} onClose={vi.fn()} />)
    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement

    await user.click(screen.getByRole('button', { name: 'Copy to clipboard' }))
    expect(writeText).toHaveBeenCalledTimes(1)
    expect(writeText).toHaveBeenCalledWith(textarea.value)
  })

  it('Download .json builds an application/json Blob URL and clicks the download anchor', async () => {
    const user = userEvent.setup()
    let capturedBlob: Blob | undefined
    const createObjectURL = vi.fn((blob: Blob) => {
      capturedBlob = blob
      return 'blob:mock'
    })
    const revokeObjectURL = vi.fn()
    Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, configurable: true })
    Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectURL, configurable: true })
    // Stub the anchor click so jsdom doesn't log "Not implemented: navigation" for the blob: href.
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    render(<SectionShareModal open mode="export" selectedTemplates={[HEALTH]} onImport={vi.fn()} onClose={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: 'Download .json' }))

    expect(createObjectURL).toHaveBeenCalledTimes(1)
    expect(capturedBlob).toBeInstanceOf(Blob)
    expect(capturedBlob?.type).toBe('application/json')
    expect(clickSpy).toHaveBeenCalledTimes(1)
    clickSpy.mockRestore()
  })
})

describe('SectionShareModal — import mode', () => {
  it('renders the modal title, the verbatim intro, and the paste target', () => {
    render(<SectionShareModal open mode="import" selectedTemplates={[]} onImport={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByRole('heading', { name: 'Section definition' })).toBeInTheDocument()
    expect(screen.getByText(IMPORT_INTRO)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Import to library' })).toBeInTheDocument()
    // Import mode shows NO export affordance.
    expect(screen.queryByRole('button', { name: 'Download .json' })).not.toBeInTheDocument()
  })

  it('malformed JSON surfaces the ⚠ importTemplates message and does NOT call onImport', async () => {
    const user = userEvent.setup()
    const onImport = vi.fn()
    render(<SectionShareModal open mode="import" selectedTemplates={[]} onImport={onImport} onClose={vi.fn()} />)

    const textarea = screen.getByRole('textbox')
    await user.click(textarea)
    await user.paste('not json at all')
    await user.click(screen.getByRole('button', { name: 'Import to library' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('⚠ Invalid JSON')
    expect(alert).not.toHaveTextContent('✓')
    expect(onImport).not.toHaveBeenCalled()
  })

  it('valid JSON (incl. an unknown type plus real rdate/choice inputs) calls onImport with the D14-parsed templates; on { ids } shows ✓ + coercion warning and clears the textarea', async () => {
    const user = userEvent.setup()
    let captured: SectionTemplate[] | undefined
    const onImport = vi.fn(async (templates: SectionTemplate[]) => {
      captured = templates
      return { ids: ['n1', 'n2'] }
    })
    render(<SectionShareModal open mode="import" selectedTemplates={[]} onImport={onImport} onClose={vi.fn()} />)

    const json = JSON.stringify({
      templates: [
        {
          title: 'Reminders',
          sensitive: false,
          inputs: [
            { label: 'Anniversary', type: 'rdate' }, // D14 keeps rdate — a 5-type whitelist would coerce to text
            { label: 'Preferred', type: 'choice', options: ['A', 'B'] }, // D14 keeps choice + its options
          ],
        },
        {
          title: 'Weird',
          sensitive: false,
          inputs: [{ label: 'Mystery', type: 'quantum' }], // genuinely unknown → coerced to text with a warning
        },
      ],
    })

    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement
    await user.click(textarea)
    await user.paste(json)
    await user.click(screen.getByRole('button', { name: 'Import to library' }))

    expect(onImport).toHaveBeenCalledTimes(1)
    // The persisted templates are the real 12-type importTemplates output: rdate + choice (and its
    // options) survive intact — a thin 5-type whitelist would have coerced both to text — while the
    // genuinely-unknown "quantum" type is coerced to text.
    expect(captured).toEqual([
      {
        title: 'Reminders',
        description: '',
        sensitive: false,
        inputs: [
          { label: 'Anniversary', type: 'rdate' },
          { label: 'Preferred', type: 'choice', options: ['A', 'B'] },
        ],
      },
      {
        title: 'Weird',
        description: '',
        sensitive: false,
        inputs: [{ label: 'Mystery', type: 'text' }],
      },
    ])

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('✓ Imported 2 sections into your library.')
    expect(alert).toHaveTextContent('Unknown input type "quantum"')

    expect(textarea.value).toBe('')
  })

  it('when onImport resolves { error }, surfaces the error, shows no ✓ line, and keeps the pasted text', async () => {
    const user = userEvent.setup()
    const onImport = vi.fn(async () => ({ error: 'nope' }))
    render(<SectionShareModal open mode="import" selectedTemplates={[]} onImport={onImport} onClose={vi.fn()} />)

    const json = JSON.stringify({ templates: [{ title: 'X', inputs: [{ label: 'A', type: 'tags' }] }] })
    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement
    await user.click(textarea)
    await user.paste(json)
    await user.click(screen.getByRole('button', { name: 'Import to library' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('nope')
    expect(alert).not.toHaveTextContent('✓')
    expect(onImport).toHaveBeenCalledTimes(1)
    // Persist failed → keep the text so the user can retry.
    expect(textarea.value).toBe(json)
  })

  it('disables Import to library while an onImport await is in flight, then re-enables', async () => {
    const user = userEvent.setup()
    let resolve: (r: { ids: string[] }) => void = () => {}
    const onImport = vi.fn(() => new Promise<{ ids: string[] }>((r) => { resolve = r }))
    render(<SectionShareModal open mode="import" selectedTemplates={[]} onImport={onImport} onClose={vi.fn()} />)

    const json = JSON.stringify({ templates: [{ title: 'X', inputs: [{ label: 'A', type: 'tags' }] }] })
    const textarea = screen.getByRole('textbox')
    await user.click(textarea)
    await user.paste(json)

    const btn = screen.getByRole('button', { name: 'Import to library' })
    await user.click(btn)
    expect(btn).toBeDisabled()

    await act(async () => {
      resolve({ ids: ['n1'] })
    })
    expect(btn).toBeEnabled()
  })
})

// Guards that the import feedback is really the domain importer's output, not a hardcoded string.
describe('SectionShareModal — import feedback is importTemplates output', () => {
  it('the ✓ message matches importTemplates(...).message for the same input', async () => {
    const user = userEvent.setup()
    const onImport = vi.fn(async () => ({ ids: ['a'] }))
    render(<SectionShareModal open mode="import" selectedTemplates={[]} onImport={onImport} onClose={vi.fn()} />)

    const json = JSON.stringify({ title: 'Solo', inputs: [{ label: 'One', type: 'text' }] })
    const expected = importTemplates(json).message // '✓ Imported 1 section into your library.'

    const textarea = screen.getByRole('textbox')
    await user.click(textarea)
    await user.paste(json)
    await user.click(screen.getByRole('button', { name: 'Import to library' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(expected)
  })
})
