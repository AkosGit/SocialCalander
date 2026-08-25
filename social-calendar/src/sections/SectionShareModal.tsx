// Client Component: the import pane owns paste/feedback/submitting state and the export pane runs
// browser-only side-effects (Blob download, clipboard). Per node_modules/next/dist/docs/01-app/
// 01-getting-started/05-server-and-client-components.md ("Use Client Components when you need: State
// and event handlers") this needs 'use client' — matching SectionLibrary/SectionBuilder.
'use client'

import { useState } from 'react'
import { tokens } from '@/src/design/tokens'
import { Modal } from '@/src/ui/Modal'
import { NeuButton } from '@/src/ui/NeuButton'
import { collectionToJSON, importTemplates } from '@/src/domain/sectionTemplates'
import type { SectionTemplate, SectionTemplateDoc } from '@/src/data/schema'

// Injected persist step (wired to T3's importTemplatesAction by T7, which also bundles the
// library refresh). This component never imports the action itself — same seam as T5's
// onAddToProfile.
type ImportPersist = (templates: SectionTemplate[]) => Promise<{ ids: string[] } | { error: string }>

const introStyle = {
  margin: 0,
  fontFamily: tokens.font.body,
  fontSize: 12.5,
  lineHeight: 1.5,
  color: tokens.text.muted,
} as const

// The shared inset JSON textarea look — SectionBuilder's fieldStyle in the mono font, taller and
// scrollable, since both panes render/accept a JSON blob.
const jsonFieldStyle = {
  border: 'none',
  padding: '12px 14px',
  borderRadius: tokens.radius.button,
  fontFamily: tokens.font.mono,
  fontSize: 12,
  lineHeight: 1.5,
  color: tokens.text.body,
  background: tokens.surface.inset,
  boxShadow: tokens.shadow('inset', 'input'),
  width: '100%',
  minHeight: 180,
  boxSizing: 'border-box',
  resize: 'vertical',
} as const

function ExportPane({ selectedTemplates }: { selectedTemplates: SectionTemplateDoc[] }) {
  // The wire shape: collectionToJSON strips $id and remaps to { title, description, sensitive,
  // inputs }; pretty-printed with a 2-space indent (T1 + prototype §8).
  const text = JSON.stringify(collectionToJSON(selectedTemplates), null, 2)

  function handleDownload() {
    const blob = new Blob([text], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'sections.json'
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1500)
  }

  function handleCopy() {
    try {
      // navigator.clipboard is undefined outside secure contexts (and in some jsdom setups), so
      // the whole call is guarded — matching the prototype's try/catch. The .catch swallows a
      // rejected write (e.g. permission denied), which the try/catch alone can't trap since
      // writeText's promise rejects asynchronously.
      void navigator.clipboard.writeText(text).catch(() => {})
    } catch {
      // No clipboard available — silently no-op, exactly as the prototype does.
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <p style={introStyle}>
        {'The sections you selected from the library, as JSON — an array of { title, description, sensitive, inputs } definitions. Share them or drop them into another vault.'}
      </p>
      <textarea readOnly value={text} aria-label="Section definitions JSON" style={jsonFieldStyle} />
      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
        <NeuButton type="button" variant="soft" onClick={handleDownload}>
          Download .json
        </NeuButton>
        <NeuButton type="button" variant="soft" onClick={handleCopy}>
          Copy to clipboard
        </NeuButton>
      </div>
    </div>
  )
}

type Feedback = { message: string; warnings: string[]; ok: boolean }

function ImportPane({ onImport }: { onImport: ImportPersist }) {
  const [value, setValue] = useState('')
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleImport() {
    // Real client-side D14 parse (all 12 known types, coercion + skip warnings) — its
    // message/warnings ARE the feedback strings.
    const result = importTemplates(value)
    if (!result.ok) {
      // Nothing valid parsed → show the ⚠ line + any per-item warnings; never persist.
      setFeedback({ message: result.message, warnings: result.warnings, ok: false })
      return
    }
    setSubmitting(true)
    try {
      const res = await onImport(result.templates)
      if ('error' in res) {
        // Persist failed → surface the error only (no ✓ line); keep the text so the user can retry.
        setFeedback({ message: res.error, warnings: [], ok: false })
      } else {
        // Persisted → show the ✓ line + coercion warnings and clear the paste target. T7's
        // onImport refreshes the library behind the modal; the user closes via the backdrop.
        setFeedback({ message: result.message, warnings: result.warnings, ok: true })
        setValue('')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <p style={introStyle}>
        {'Paste one or more section definitions — a single { title, description, sensitive, inputs } object, an array of them, or a { templates: [ … ] } block. They join your library.'}
      </p>
      <textarea
        value={value}
        onChange={(e) => setValue(e.target.value)}
        aria-label="Paste section definitions"
        placeholder={'{ "templates": [ { "title": "Health", "sensitive": true, "inputs": [ { "label": "Allergies", "type": "tags" } ] } ] }'}
        style={jsonFieldStyle}
      />
      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
        <NeuButton type="button" variant="soft" disabled={submitting} onClick={() => void handleImport()}>
          Import to library
        </NeuButton>
      </div>
      {feedback && (
        <div
          role="alert"
          style={{
            fontFamily: tokens.font.body,
            fontSize: 12.5,
            color: feedback.ok ? tokens.accent.teal : tokens.accent.coral,
          }}
        >
          <div>{feedback.message}</div>
          {feedback.warnings.length > 0 && (
            <ul style={{ margin: '8px 0 0', paddingLeft: 18, color: tokens.accent.amber }}>
              {feedback.warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

// The export/import modal. Opened in a FIXED `mode` from its entry point (no in-modal Export↔Import
// switch — deliberate deviation from the prototype); the library guards export to ≥1 selected, so
// the export pane never needs an empty-selection branch.
export function SectionShareModal({
  open,
  mode,
  selectedTemplates,
  onImport,
  onClose,
}: {
  open: boolean
  mode: 'export' | 'import'
  selectedTemplates: SectionTemplateDoc[]
  onImport: ImportPersist
  onClose: () => void
}) {
  return (
    <Modal open={open} onClose={onClose} title="Section definition">
      {mode === 'export' ? (
        <ExportPane selectedTemplates={selectedTemplates} />
      ) : (
        <ImportPane onImport={onImport} />
      )}
    </Modal>
  )
}
