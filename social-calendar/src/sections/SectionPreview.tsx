// Part of the client-side Sections "New section" tab (the brief labels both this and
// SectionBuilder "(client)"). It is presentational — no state, no handlers — so like
// InputRenderer it would run fine without the directive, but it is only ever rendered inside the
// client SectionBuilder and the directive keeps the src/sections module boundary explicit.
'use client'

import { tokens } from '@/src/design/tokens'
import { previewModel } from '@/src/domain/sectionTemplates'
import { isComposite } from '@/src/domain/sections'
import { InputRenderer } from '@/src/profile/InputRenderer'
import { NeuSurface } from '@/src/ui/NeuSurface'
import type { SectionTemplate } from '@/src/data/schema'

// Small uppercase section heading — the same letter-spaced label idiom used across the app.
function SmallHeading({ children }: { children: string }) {
  return (
    <div
      style={{
        color: tokens.text.label,
        textTransform: 'uppercase',
        letterSpacing: '.08em',
        fontSize: 11,
        fontFamily: tokens.font.body,
        marginBottom: 10,
      }}
    >
      {children}
    </div>
  )
}

// Mirrors SectionCard's MicroLabel: the uppercase per-input label composite sections show above
// each value (implemented locally rather than coupling to SectionCard's stateful internals).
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

// The title-row "sensitive" badge — SectionCard's Badge look (inset chip, amber, weight 600),
// uppercased per the prototype (text reads "sensitive", rendered SENSITIVE).
function SensitiveBadge() {
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '3px 10px',
        borderRadius: tokens.radius.chip,
        fontFamily: tokens.font.body,
        fontSize: 10,
        fontWeight: 600,
        letterSpacing: '.06em',
        textTransform: 'uppercase',
        color: tokens.accent.amber,
        background: tokens.surface.inset,
        boxShadow: tokens.shadow('inset', 'chip'),
      }}
    >
      sensitive
    </span>
  )
}

// The sensitive lock placeholder — the EXACT surface/copy of SectionCard's reveal button
// (src/profile/SectionCard.tsx ~283–296). Non-interactive here: a preview mock never reveals, so
// it is a static element rather than a real <button>.
function LockPlaceholder() {
  return (
    <div
      style={{
        display: 'inline-block',
        background: tokens.surface.inset,
        boxShadow: tokens.shadow('inset', 'chip'),
        color: tokens.accent.amber,
        border: 'none',
        borderRadius: tokens.radius.button,
        padding: '10px 14px',
        fontFamily: tokens.font.body,
        fontSize: 13,
      }}
    >
      🔒 Hidden — tap to reveal
    </div>
  )
}

// Right-panel live preview: renders the builder draft the way it will look on a profile, reusing
// the real previewModel (sample values) and the profile's InputRenderer (visual parity).
export function SectionPreview({ draft }: { draft: SectionTemplate }) {
  const preview = previewModel(draft)
  const composite = isComposite({ inputs: preview.inputs })

  return (
    <div>
      <SmallHeading>How it looks on a profile</SmallHeading>
      <NeuSurface style={{ padding: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ flex: 1, fontFamily: tokens.font.head, color: tokens.text.title, fontSize: 15 }}>
            {preview.title}
          </span>
          {preview.sensitive && <SensitiveBadge />}
        </div>

        <div style={{ marginTop: 12 }}>
          {preview.sensitive ? (
            // Sensitive: show ONLY the lock, never the sample inputs.
            <LockPlaceholder />
          ) : composite ? (
            // Composite (>1 input): each value under its uppercase micro-label.
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {preview.inputs.map((input, i) => (
                <div key={i}>
                  <MicroLabel>{input.label}</MicroLabel>
                  <InputRenderer input={input} />
                </div>
              ))}
            </div>
          ) : (
            // Simple (exactly 1 input): the section title already labels it → no micro-label.
            <InputRenderer input={preview.inputs[0]} />
          )}
        </div>

        {preview.description.trim() !== '' && (
          <div
            style={{
              marginTop: 12,
              color: tokens.text.muted,
              fontFamily: tokens.font.body,
              fontStyle: 'italic',
              fontSize: 12.5,
            }}
          >
            {preview.description}
          </div>
        )}
      </NeuSurface>
    </div>
  )
}
