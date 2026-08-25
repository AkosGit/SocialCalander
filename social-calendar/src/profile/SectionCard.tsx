// Client Component: owns `useState` for reveal + open/closed and handles click events, so per
// node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md
// ("Use Client Components when you need: State and event handlers ... Browser-only APIs, e.g.
// localStorage") this needs the 'use client' directive — unlike T4's InputRenderer, which is
// pure/stateless and needs none.
'use client'

import { useState } from 'react'
import { tokens } from '@/src/design/tokens'
import { InputRenderer } from '@/src/profile/InputRenderer'
import { InputEditor } from '@/src/profile/InputEditor'
import { NeuButton } from '@/src/ui/NeuButton'
import { readOpenState, writeOpenState } from '@/src/profile/sectionOpenState'
import { SensitiveContentGateway } from '@/src/data/sensitivity'
import type { SensitivitySettings } from '@/src/data/sensitivity'
import { defaultOpen, isComposite, sectionIdFor } from '@/src/domain/sections'
import type { DerivedSection } from '@/src/domain/sections'
import { isOfflineStub } from '@/src/domain/offlineStub'
import type { SectionDoc, SectionInput } from '@/src/data/schema'

type Section = SectionDoc | DerivedSection

function Badge({ label, color }: { label: string; color: string }) {
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '3px 10px',
        borderRadius: tokens.radius.chip,
        fontFamily: tokens.font.body,
        fontSize: 11,
        fontWeight: 600,
        color,
        background: tokens.surface.inset,
        boxShadow: tokens.shadow('inset', 'chip'),
      }}
    >
      {label}
    </span>
  )
}

function MicroLabel({ children }: { children: string }) {
  return (
    <div
      style={{
        color: tokens.text.label,
        textTransform: 'uppercase',
        letterSpacing: '.08em',
        fontSize: 11,
        fontFamily: tokens.font.body,
        marginBottom: 4,
      }}
    >
      {children}
    </div>
  )
}

function SectionInputs({ inputs }: { inputs: SectionInput[] }) {
  // Composite (2+ inputs): each gets an uppercase micro-label above it (the chrome T4
  // deliberately omitted). Simple (exactly 1 input): the section title already labels it, so
  // no micro-label — per the frozen-contract comment on SectionInput in schema.ts.
  if (isComposite({ inputs })) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {inputs.map((input, i) => (
          <div key={i}>
            <MicroLabel>{input.label}</MicroLabel>
            <InputRenderer input={input} />
          </div>
        ))}
      </div>
    )
  }
  return <InputRenderer input={inputs[0]} />
}

// T8 edit body — the write-side mirror of SectionInputs. Composite inputs get an editable
// micro-label (the "input-label rename") above their value editor; simple inputs get only the
// value editor (the section title stands in for the single input's label, as in read mode).
// Below the inputs, a section-level remove control behind a two-step inline confirm (no
// window.confirm — untestable in jsdom). Confirm state is local to this card body (§5.1).
function SectionEditBody({
  inputs,
  onInputChange,
  onRemove,
}: {
  inputs: SectionInput[]
  onInputChange?: (inputIndex: number, next: SectionInput) => void
  onRemove?: () => void
}) {
  const [confirming, setConfirming] = useState(false)
  const composite = isComposite({ inputs })

  const renameStyle = {
    border: 'none',
    padding: '6px 10px',
    borderRadius: tokens.radius.chip,
    fontFamily: tokens.font.body,
    fontSize: 12,
    color: tokens.text.label,
    background: tokens.surface.inset,
    boxShadow: tokens.shadow('inset', 'chip'),
    width: '100%',
    boxSizing: 'border-box',
    marginBottom: 6,
  } as const

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {inputs.map((input, i) => (
          <div key={i}>
            {composite && (
              <input
                aria-label={`Rename ${input.label}`}
                value={input.label}
                onChange={(e) => onInputChange?.(i, { ...input, label: e.target.value })}
                style={renameStyle}
              />
            )}
            <InputEditor input={input} onChange={(next) => onInputChange?.(i, next)} />
          </div>
        ))}
      </div>

      {onRemove &&
        (confirming ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ color: tokens.text.muted, fontFamily: tokens.font.body, fontSize: 12.5 }}>
              Remove this section?
            </span>
            <NeuButton
              type="button"
              onClick={() => {
                setConfirming(false)
                onRemove()
              }}
              style={{ color: tokens.accent.coral }}
            >
              Remove
            </NeuButton>
            <NeuButton type="button" variant="ghost" onClick={() => setConfirming(false)}>
              Cancel
            </NeuButton>
          </div>
        ) : (
          <button
            type="button"
            aria-label="Remove section"
            onClick={() => setConfirming(true)}
            style={{
              alignSelf: 'flex-start',
              background: 'transparent',
              border: 'none',
              color: tokens.accent.coral,
              fontFamily: tokens.font.body,
              fontSize: 12.5,
              cursor: 'pointer',
              padding: 0,
            }}
          >
            Remove
          </button>
        ))}
    </div>
  )
}

export function SectionCard({
  section,
  personId,
  index,
  settings,
  revealed,
  onReveal,
  editMode = false,
  onInputChange,
  onRemove,
  forceOpen,
}: {
  section: Section
  personId: string
  index: number
  settings: SensitivitySettings
  // D11 (optional controlled reveal): when `revealed` is provided, ProfileView owns the reveal
  // state (so it survives layout/tab remounts) and the card calls `onReveal` on the lock click.
  // When omitted, the card keeps its own internal reveal state exactly as before (T5 behavior).
  revealed?: boolean
  onReveal?: () => void
  // T8 (optional edit path — same backward-compat contract as `revealed`/`onReveal`): when
  // `editMode` is on and the section is a real SectionDoc (not the derived Basic Info), the open
  // card renders inline value/label editors instead of the read body. Absent these props the
  // card behaves exactly as T5/T6.
  editMode?: boolean
  onInputChange?: (inputIndex: number, next: SectionInput) => void
  onRemove?: () => void
  // M5 T7: a ?section deep-link opens its target card even if the stored/default state is
  // closed. Only affects the once-only `open` initializer — the forced-open state is never
  // written to localStorage (a deep link must not permanently change the saved preference).
  forceOpen?: boolean
}) {
  const sectionId = sectionIdFor(section)
  const isDerived = !('$id' in section)

  const [open, setOpen] = useState(() => forceOpen || (readOpenState(personId, sectionId) ?? defaultOpen(section, index)))
  const [internalRevealed, setInternalRevealed] = useState(false)

  function toggleOpen() {
    const next = !open
    setOpen(next)
    writeOpenState(personId, sectionId, next)
  }

  const controlled = revealed !== undefined
  const effectiveRevealed = controlled ? revealed : internalRevealed

  function handleReveal() {
    if (controlled) onReveal?.()
    else setInternalRevealed(SensitiveContentGateway.reveal(internalRevealed))
  }

  const hidden = SensitiveContentGateway.isHidden(section, settings, effectiveRevealed)
  // M16.1 T7: this section came from the offline cache, where `sanitizeForCache` replaced its
  // sensitive content with an anonymous stub (ruling (a) — sensitive content is never written to
  // IndexedDB). `'$id' in section` narrows out the derived Basic Info, which has no $id and is
  // never sensitive. Without this the card had no state for a stub and CRASHED: `SectionInputs`
  // takes the non-composite path for `inputs: []` and passes `inputs[0]` — undefined — into
  // `InputRenderer`, which reads `input.type` (InputRenderer.tsx:200). Measured, not argued.
  const offlineStub = '$id' in section && isOfflineStub(section)

  return (
    <div
      data-section-id={sectionId}
      style={{
        background: tokens.surface.base,
        borderRadius: tokens.radius.card,
        boxShadow: tokens.shadow('raised', 'card'),
        padding: 16,
      }}
    >
      <button
        type="button"
        onClick={toggleOpen}
        aria-expanded={open}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          width: '100%',
          background: 'transparent',
          border: 'none',
          padding: 0,
          margin: 0,
          cursor: 'pointer',
          textAlign: 'left',
          font: 'inherit',
        }}
      >
        <span aria-hidden="true" style={{ color: tokens.text.label, fontSize: 12 }}>
          {open ? '▾' : '▸'}
        </span>
        <span style={{ flex: 1, fontFamily: tokens.font.head, color: tokens.text.title, fontSize: 15 }}>
          {/* A stub's title is '' — the sensitive title is protected content and is dropped on the
              way into the cache (see stubSection). Label the slot rather than render nothing. */}
          {offlineStub ? 'Unavailable offline' : section.title}
        </span>
        {isDerived && <Badge label="Default" color={tokens.accent.coral} />}
        {!isDerived && section.sensitive && <Badge label="Sensitive" color={tokens.accent.amber} />}
      </button>

      {section.description !== '' && (
        <div
          style={{
            marginTop: 4,
            color: tokens.text.muted,
            fontFamily: tokens.font.body,
            fontStyle: 'italic',
            fontSize: 12.5,
          }}
        >
          {section.description}
        </div>
      )}

      {open && (
        <div style={{ marginTop: 12 }}>
          {/* Body precedence encodes the privacy invariant (§5.3): `hidden` wins over edit mode,
              so a sensitive+still-hidden section shows ONLY the lock — never the editors — even in
              edit mode. Reveal (D11) flips `hidden`, and only then does the edit body show. The
              derived Basic Info (no `$id`) is never editable (D3), so it falls through to read. */}
          {offlineStub ? (
            /* Precedence: FIRST, ahead of `hidden` and therefore ahead of edit mode too. The lock
               below invites a tap that would reveal nothing — the content is not on this device
               at all — and the edit body has nothing to edit. Claims nothing about encryption or
               security: the cache is plaintext on disk, and this content is absent by RULING, not
               by any cryptographic guarantee (M16.0's copy discipline). */
            <div style={{ color: tokens.text.muted, fontFamily: tokens.font.body, fontSize: 13 }}>
              This section is not saved on this device. Reconnect to see it.
            </div>
          ) : hidden ? (
            <button
              type="button"
              onClick={handleReveal}
              style={{
                background: tokens.surface.inset,
                boxShadow: tokens.shadow('inset', 'chip'),
                color: tokens.accent.amber,
                border: 'none',
                borderRadius: tokens.radius.button,
                padding: '10px 14px',
                fontFamily: tokens.font.body,
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              🔒 Hidden — tap to reveal
            </button>
          ) : editMode && !isDerived ? (
            <SectionEditBody inputs={section.inputs} onInputChange={onInputChange} onRemove={onRemove} />
          ) : (
            <SectionInputs inputs={section.inputs} />
          )}
        </div>
      )}
    </div>
  )
}
