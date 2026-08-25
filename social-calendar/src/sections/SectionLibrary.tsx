// Client Component: owns `addingId`/`addError` state and the click handler that awaits
// `onAddToProfile`, so per node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-
// client-components.md ("Use Client Components when you need: State and event handlers") this
// needs 'use client' — matching SectionBuilder's rationale.
'use client'

import { useState } from 'react'
import { tokens } from '@/src/design/tokens'
import { NeuButton } from '@/src/ui/NeuButton'
import { NeuSurface } from '@/src/ui/NeuSurface'
import { EmptyState } from '@/src/ui/EmptyState'
import { SectionShareModal } from '@/src/sections/SectionShareModal'
import type { SectionTemplate, SectionTemplateDoc } from '@/src/data/schema'

type AddResult = { id: string } | { error: string }
type ImportResultOrError = { ids: string[] } | { error: string }

// The per-card selection indicator in the card's own inset-chip idiom (no raw checkbox input —
// the app styles toggles/checks as neu boxes). aria-hidden: the wrapping role="checkbox" button
// already conveys the checked state to assistive tech, so this is purely visual.
function CheckBox({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        width: 20,
        height: 20,
        borderRadius: 6,
        fontSize: 12,
        color: tokens.accent.indigoBright,
        background: tokens.surface.inset,
        boxShadow: tokens.shadow('inset', 'chip'),
      }}
    >
      {checked ? '✓' : ''}
    </span>
  )
}

// The card-level Sensitive/Section badge — same look as SectionCard's Badge (inset chip, amber
// vs indigo), per m3-prototype-extract §5's `badge()` helper.
function Badge({ sensitive }: { sensitive: boolean }) {
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '3px 9px',
        borderRadius: tokens.radius.chip,
        fontFamily: tokens.font.body,
        fontSize: 10,
        fontWeight: 500,
        letterSpacing: '.06em',
        textTransform: 'uppercase',
        color: sensitive ? tokens.accent.amber : tokens.accent.indigo,
        background: tokens.surface.inset,
        boxShadow: tokens.shadow('inset', 'chip'),
      }}
    >
      {sensitive ? 'Sensitive' : 'Section'}
    </span>
  )
}

// One per-input chip: the input's own label, plus the RAW internal type string underneath,
// uppercased only via CSS (the underlying text stays the raw key) — per extract §5's exact note
// that the chip subtext is "lowercase-uppercased via CSS text-transform:uppercase but the
// underlying text is the raw key".
function InputChip({ label, type }: { label: string; type: string }) {
  return (
    <span
      style={{
        display: 'inline-flex',
        flexDirection: 'column',
        padding: '6px 10px',
        borderRadius: tokens.radius.chip,
        background: tokens.surface.inset,
        boxShadow: tokens.shadow('inset', 'chip'),
      }}
    >
      <span style={{ fontFamily: tokens.font.body, fontSize: 12, color: tokens.text.body }}>{label}</span>
      <span
        style={{
          fontFamily: tokens.font.body,
          fontSize: 10,
          color: tokens.text.label,
          textTransform: 'uppercase',
          letterSpacing: '.04em',
        }}
      >
        {type}
      </span>
    </span>
  )
}

function TemplateCard({
  template,
  disabled,
  adding,
  onAdd,
  selectionMode,
  selected,
  onToggleSelect,
}: {
  template: SectionTemplateDoc
  disabled: boolean
  adding: boolean
  onAdd: () => void
  selectionMode: boolean
  selected: boolean
  onToggleSelect: () => void
}) {
  const count = template.inputs.length

  // The card's presentational content, shared between the normal and selection layouts.
  const content = (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        {selectionMode && <CheckBox checked={selected} />}
        <span style={{ flex: 1, fontFamily: tokens.font.head, color: tokens.text.title, fontSize: 15 }}>
          {template.title}
        </span>
        <Badge sensitive={template.sensitive} />
      </div>

      <div style={{ fontFamily: tokens.font.body, fontSize: 11, color: tokens.text.muted }}>
        {count === 1 ? '1 input' : `${count} inputs`}
      </div>

      <div style={{ fontFamily: tokens.font.body, fontSize: 12.5, color: tokens.text.muted, fontStyle: 'italic' }}>
        {template.description || 'No description.'}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {template.inputs.map((input, i) => (
          <InputChip key={i} label={input.label} type={input.type} />
        ))}
      </div>
    </>
  )

  return (
    <NeuSurface style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
      {selectionMode ? (
        // The whole card body is one checkbox: clicking anywhere on it (box or content) toggles
        // selection exactly once, and the native <button> gives Space/Enter for free. The "+ Add
        // to profile" button is intentionally omitted here (pick-to-export mode).
        <button
          type="button"
          role="checkbox"
          aria-checked={selected}
          aria-label={template.title}
          onClick={onToggleSelect}
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            width: '100%',
            padding: 0,
            border: 'none',
            background: 'transparent',
            textAlign: 'left',
            cursor: 'pointer',
          }}
        >
          {content}
        </button>
      ) : (
        <>
          {content}
          <NeuButton
            type="button"
            variant="soft"
            disabled={disabled || adding}
            onClick={onAdd}
            style={{ alignSelf: 'flex-start' }}
          >
            + Add to profile
          </NeuButton>
        </>
      )}
    </NeuSurface>
  )
}

export function SectionLibrary({
  templates,
  scopedPerson,
  onAddToProfile,
  onImport,
}: {
  templates: SectionTemplateDoc[]
  scopedPerson: { id: string; firstName: string } | null
  onAddToProfile: (template: SectionTemplateDoc) => Promise<AddResult>
  onImport: (templates: SectionTemplate[]) => Promise<ImportResultOrError>
}) {
  const [addingId, setAddingId] = useState<string | null>(null)
  const [addError, setAddError] = useState<string | null>(null)
  const [selMode, setSelMode] = useState(false)
  const [sel, setSel] = useState<Record<string, boolean>>({})
  const [modal, setModal] = useState<null | 'export' | 'import'>(null)

  const selectedTemplates = templates.filter((t) => sel[t.$id])
  const selectedCount = selectedTemplates.length

  function startExport() {
    setSel({})
    setSelMode(true)
  }

  function cancelSelection() {
    setSel({})
    setSelMode(false)
  }

  function toggleSelect(id: string) {
    setSel((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  function openExport() {
    // Guard: a 0-selected click is a no-op, so the export pane always has ≥1 template.
    if (selectedCount > 0) setModal('export')
  }

  async function handleAdd(template: SectionTemplateDoc) {
    setAddingId(template.$id)
    setAddError(null)
    try {
      const res = await onAddToProfile(template)
      if ('error' in res) setAddError(res.error)
    } catch {
      // onAddToProfile is documented to never-throw ({id}|{error} always), but this component is
      // reusable and mock-free (T7 supplies the real handler) — a genuine rejection (e.g. a bug
      // upstream) must still clear addingId and surface feedback, not leave the button stuck
      // disabled forever. Copy matches the real `createSection` server action's own `fail`
      // message (app/(app)/actions.ts).
      setAddError('Could not add this section. Please try again.')
    } finally {
      setAddingId(null)
    }
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: 16 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span style={{ fontFamily: tokens.font.head, color: tokens.text.h1, fontSize: 18 }}>Section library</span>
          {!selMode && (
            <span style={{ fontFamily: tokens.font.body, fontSize: 12, color: tokens.text.muted }}>
              {scopedPerson
                ? `Tap add to drop onto ${scopedPerson.firstName}’s profile`
                : 'Pick a person in the scope bar to add a section to their profile.'}
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          {selMode ? (
            <>
              <span style={{ fontFamily: tokens.font.body, fontSize: 12, color: tokens.text.label }}>
                {`${selectedCount} selected`}
              </span>
              <NeuButton type="button" variant="soft" onClick={openExport}>
                Export selected
              </NeuButton>
              <NeuButton type="button" variant="ghost" onClick={cancelSelection}>
                Cancel
              </NeuButton>
            </>
          ) : (
            <>
              <NeuButton type="button" variant="soft" onClick={() => setModal('import')}>
                Import JSON
              </NeuButton>
              <NeuButton type="button" variant="soft" onClick={startExport}>
                Export JSON
              </NeuButton>
            </>
          )}
        </div>
      </div>

      {selMode && (
        <div style={{ marginBottom: 16, fontFamily: tokens.font.body, fontSize: 12, color: tokens.text.muted }}>
          Pick the sections to include, then Export selected.
        </div>
      )}

      {addError && (
        <div
          role="alert"
          style={{ marginBottom: 16, color: tokens.accent.coral, fontFamily: tokens.font.body, fontSize: 12.5 }}
        >
          {addError}
        </div>
      )}

      {templates.length === 0 ? (
        <EmptyState>No section templates yet.</EmptyState>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
            gap: 16,
          }}
        >
          {templates.map((template) => (
            <TemplateCard
              key={template.$id}
              template={template}
              disabled={scopedPerson === null}
              adding={addingId === template.$id}
              onAdd={() => void handleAdd(template)}
              selectionMode={selMode}
              selected={!!sel[template.$id]}
              onToggleSelect={() => toggleSelect(template.$id)}
            />
          ))}
        </div>
      )}

      <SectionShareModal
        open={modal !== null}
        mode={modal ?? 'export'}
        selectedTemplates={selectedTemplates}
        onImport={onImport}
        onClose={() => setModal(null)}
      />
    </div>
  )
}
