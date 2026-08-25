// Client Component: owns all builder draft state and the save flow (useState + event handlers),
// so per node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md
// ("Use Client Components when you need: State and event handlers") this needs 'use client'.
'use client'

import { useState } from 'react'
import { tokens } from '@/src/design/tokens'
import { NeuButton } from '@/src/ui/NeuButton'
import { NeuSurface } from '@/src/ui/NeuSurface'
import { Toggle } from '@/src/ui/Toggle'
import { validateTemplate } from '@/src/domain/sectionTemplates'
import { SectionPreview } from '@/src/sections/SectionPreview'
import type { SectionTemplate, TemplateInput, TemplateInputType } from '@/src/data/schema'

// The 11 builder input types, label → internal `type`. Deliberately excludes 'fields' (the
// composite key/value type is not offered in the builder UI — see m3-prototype-extract §2).
const BUILDER_TYPES: readonly (readonly [TemplateInputType, string])[] = [
  ['text', 'Text'],
  ['tags', 'Tags'],
  ['bullets', 'Bullets'],
  ['number', 'Number'],
  ['date', 'Date'],
  ['rdate', 'Recurring'],
  ['choice', 'Choice'],
  ['toggle', 'Yes / No'],
  ['rating', 'Rating'],
  ['link', 'Link'],
  ['location', 'Location'],
]

// A builder row carries a stable id (for React keys + targeted updates) on top of a TemplateInput.
type BuilderRow = { id: number; label: string; type: TemplateInputType; options?: string[] }

// The shared inset-input look, matching src/profile/InputEditor.tsx's fieldStyle.
const fieldStyle = {
  border: 'none',
  padding: '10px 13px',
  borderRadius: tokens.radius.button,
  fontFamily: tokens.font.body,
  fontSize: 13.5,
  color: tokens.text.body,
  background: tokens.surface.inset,
  boxShadow: tokens.shadow('inset', 'input'),
  width: '100%',
  boxSizing: 'border-box',
} as const

const labelStyle = {
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  fontSize: 12,
  color: tokens.text.label,
  fontFamily: tokens.font.body,
} as const

const smallLabelStyle = {
  color: tokens.text.label,
  textTransform: 'uppercase',
  letterSpacing: '.08em',
  fontSize: 11,
  fontFamily: tokens.font.body,
} as const

const removeButtonStyle = {
  flexShrink: 0,
  border: 'none',
  background: 'transparent',
  color: tokens.text.muted,
  cursor: 'pointer',
  fontFamily: tokens.font.body,
  fontSize: 14,
  lineHeight: 1,
  padding: '0 6px',
} as const

// Active/inactive type chip — the app's "selected chip" idiom (see InputEditor's ChoiceEditor).
function typeChipStyle(active: boolean) {
  return {
    display: 'inline-flex',
    alignItems: 'center',
    padding: '5px 11px',
    borderRadius: tokens.radius.chip,
    fontFamily: tokens.font.body,
    fontSize: 12.5,
    cursor: 'pointer',
    border: 'none',
    background: active ? tokens.surface.base : tokens.surface.inset,
    boxShadow: active ? tokens.shadow('raised', 'chip') : tokens.shadow('inset', 'chip'),
    color: active ? tokens.accent.indigoBright : tokens.text.label,
  } as const
}

export type SaveResult = { id: string } | { error: string }

export function SectionBuilder({ onSave }: { onSave: (template: SectionTemplate) => Promise<SaveResult> }) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [sensitive, setSensitive] = useState(false)
  const [rows, setRows] = useState<BuilderRow[]>([{ id: 1, label: '', type: 'tags' }])
  const [nextId, setNextId] = useState(2)
  const [flash, setFlash] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  // The live draft drives BOTH the preview and the Save-enabled state (validateTemplate). Row ids
  // are internal only, so they are dropped here — inputs is a plain TemplateInput[].
  const liveDraft: SectionTemplate = {
    title,
    description,
    sensitive,
    inputs: rows.map(({ label, type, options }): TemplateInput =>
      options === undefined ? { label, type } : { label, type, options },
    ),
  }
  const canSave = validateTemplate(liveDraft)

  function updateRow(id: number, patch: (row: BuilderRow) => BuilderRow) {
    setRows((prev) => prev.map((row) => (row.id === id ? patch(row) : row)))
  }

  function addRow() {
    setRows((prev) => [...prev, { id: nextId, label: '', type: 'tags' }])
    setNextId((n) => n + 1)
  }

  function removeRow(id: number) {
    setRows((prev) => prev.filter((row) => row.id !== id))
  }

  function pickType(id: number, type: TemplateInputType) {
    updateRow(id, (row) => {
      // Picking Choice for a row with no options yet seeds two starter options.
      if (type === 'choice' && !(row.options && row.options.length)) {
        return { ...row, type, options: ['Option A', 'Option B'] }
      }
      return { ...row, type }
    })
  }

  function updateOption(id: number, index: number, value: string) {
    updateRow(id, (row) => ({
      ...row,
      options: (row.options ?? []).map((o, i) => (i === index ? value : o)),
    }))
  }

  function addOption(id: number) {
    updateRow(id, (row) => ({ ...row, options: [...(row.options ?? []), ''] }))
  }

  function removeOption(id: number, index: number) {
    updateRow(id, (row) => ({ ...row, options: (row.options ?? []).filter((_, i) => i !== index) }))
  }

  // Builds the SectionTemplate to save: blank-label rows dropped, labels/options trimmed, and a
  // choice input's options blank-defaulted to ['Option A', 'Option B'] if all were blank.
  function buildTemplate(): SectionTemplate {
    const inputs: TemplateInput[] = rows
      .filter((row) => row.label.trim() !== '')
      .map((row): TemplateInput => {
        if (row.type !== 'choice') return { label: row.label.trim(), type: row.type }
        const opts = (row.options ?? []).map((o) => o.trim()).filter((o) => o !== '')
        return { label: row.label.trim(), type: row.type, options: opts.length ? opts : ['Option A', 'Option B'] }
      })
    return { title: title.trim(), description: description.trim(), sensitive, inputs }
  }

  async function handleSave() {
    const template = buildTemplate()
    setSaving(true)
    const result = await onSave(template)
    if ('id' in result) {
      setTitle('')
      setDescription('')
      setSensitive(false)
      setRows([{ id: nextId, label: '', type: 'tags' }])
      setNextId((n) => n + 1)
      setFlash('✓ “' + template.title + '” saved — add it to a profile below')
      setSaveError(null)
    } else {
      setSaveError(result.error)
      setFlash(null)
    }
    setSaving(false)
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, alignItems: 'start' }}>
      {/* Left panel: the builder form. */}
      <NeuSurface style={{ padding: 20 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <label style={labelStyle}>
            Section name
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Coffee order, Kids, Health…"
              style={fieldStyle}
            />
          </label>

          <label style={labelStyle}>
            Description
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="A short hint shown while filling this section…"
              rows={2}
              style={{ ...fieldStyle, resize: 'vertical' }}
            />
          </label>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 12, color: tokens.text.label, fontFamily: tokens.font.body }}>Inputs</span>
              <span style={{ fontSize: 11, color: tokens.text.muted, fontFamily: tokens.font.body }}>
                Each input has its own type
              </span>
            </div>

            {rows.map((row) => (
              <div key={row.id} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input
                    value={row.label}
                    onChange={(e) => updateRow(row.id, (r) => ({ ...r, label: e.target.value }))}
                    placeholder="Input name — e.g. Allergies"
                    style={fieldStyle}
                  />
                  {rows.length > 1 && (
                    <button type="button" title="Remove input" onClick={() => removeRow(row.id)} style={removeButtonStyle}>
                      ✕
                    </button>
                  )}
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {BUILDER_TYPES.map(([type, label]) => {
                    const active = row.type === type
                    return (
                      <button
                        key={type}
                        type="button"
                        data-selected={active}
                        onClick={() => pickType(row.id, type)}
                        style={typeChipStyle(active)}
                      >
                        {label}
                      </button>
                    )
                  })}
                </div>

                {row.type === 'choice' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <span style={smallLabelStyle}>Choice options</span>
                    {(row.options ?? []).map((option, oi) => (
                      // Positional option rows — index key is safe (edits/removes are by index).
                      <div key={oi} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <input
                          value={option}
                          onChange={(e) => updateOption(row.id, oi, e.target.value)}
                          placeholder="Option label"
                          style={fieldStyle}
                        />
                        {(row.options ?? []).length > 1 && (
                          <button
                            type="button"
                            title="Remove option"
                            onClick={() => removeOption(row.id, oi)}
                            style={removeButtonStyle}
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => addOption(row.id)}
                      style={{ ...typeChipStyle(false), alignSelf: 'flex-start' }}
                    >
                      + Add option
                    </button>
                  </div>
                )}
              </div>
            ))}

            <button type="button" onClick={addRow} style={{ ...typeChipStyle(false), alignSelf: 'flex-start' }}>
              + Add input
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 600, color: tokens.text.body, fontFamily: tokens.font.body, fontSize: 13.5 }}>
                Sensitive
              </div>
              <div style={{ color: tokens.text.muted, fontFamily: tokens.font.body, fontSize: 12 }}>
                Hidden behind a tap; kept out of search & digests.
              </div>
            </div>
            <Toggle checked={sensitive} onChange={setSensitive} label="Sensitive" variant="amber" />
          </div>

          <NeuButton
            type="button"
            variant="soft"
            disabled={!canSave || saving}
            onClick={() => void handleSave()}
            style={{ alignSelf: 'flex-start' }}
          >
            Save to library
          </NeuButton>

          {flash && (
            <div style={{ color: tokens.accent.teal, fontFamily: tokens.font.body, fontSize: 12.5 }}>{flash}</div>
          )}
          {saveError && (
            <div role="alert" style={{ color: tokens.accent.coral, fontFamily: tokens.font.body, fontSize: 12.5 }}>
              {saveError}
            </div>
          )}
        </div>
      </NeuSurface>

      {/* Right panel: the live preview. */}
      <SectionPreview draft={liveDraft} />
    </div>
  )
}
