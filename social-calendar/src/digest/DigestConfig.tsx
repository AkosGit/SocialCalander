// M11 T4: the digest's config row (§12.1, D-M11-4, D-M11-7, D-M11-12, D-M11-13). Client Component:
// it owns `pending`/`error` local state and every control's event handler, so per
// node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md
// ("Use Client Components when you need: State and event handlers") this needs 'use client' —
// same rationale as CaptureView.tsx:20, MapView.tsx:29, NoteCard.tsx:1-6.
//
// CONTROLLED, NOT OPTIMISTIC: `settings` is owned by the parent (T7's DigestView) so the subtitle
// and the four cards react to a toggle immediately (D-M11-12). This component never constructs its
// own next-settings guess — `apply` below renders only from `res.settings`, the server's own
// response, mirroring CaptureView's `handleToggleAi` (D-M11-7's "re-renders from what the server
// committed, never from the optimistic guess", applied one level down).
//
// ONE GUARD, EVERY AFFORDANCE: `apply`'s `if (pending) return` is the entire double-submit guard.
// All four day chips, the time input and all four toggle chips call `apply` and nothing else
// writes `pending` — the M9-T5 lesson (a guard that covered the button but not the Enter key)
// generalised: route every affordance through the one check, not a second parallel mechanism.
'use client'

import { useState } from 'react'
import { tokens } from '@/src/design/tokens'
import { NeuSurface } from '@/src/ui/NeuSurface'
import { Chip } from '@/src/ui/Chip'
import type { SettingsDoc } from '@/src/data/schema'
import type { SettingsPatch } from '@/src/data/repositories/settingsRepo'

// The prototype's `digestDays` (Social Calendar.dc.html L1900), this exact order — a day is
// single-select, so `settings.digestDay` matches exactly one entry.
const DAYS = ['Friday', 'Saturday', 'Sunday', 'Monday'] as const

// The prototype's `digestBlocks` (Social Calendar.dc.html L1901), this exact order and these
// verbatim labels. A typed array (not four copy-pasted Chips) so a wrong field↔label pairing is
// a compile-time concern: `field` is narrowed to the four SettingsDoc keys D-M11-4 defines.
const TOGGLES: {
  field: keyof Pick<SettingsDoc, 'digestDates' | 'digestOverdue' | 'digestLife' | 'digestThreads'>
  label: string
}[] = [
  { field: 'digestDates', label: '🎂 Dates' },
  { field: 'digestOverdue', label: '⏳ Falling behind' },
  { field: 'digestLife', label: '✦ Life events' },
  { field: 'digestThreads', label: '◷ Open threads' },
]

export interface DigestConfigProps {
  settings: SettingsDoc
  onSetConfig: (patch: SettingsPatch) => Promise<{ settings: SettingsDoc } | { error: string }>
  onSettingsChange: (settings: SettingsDoc) => void
}

export function DigestConfig({ settings, onSetConfig, onSettingsChange }: DigestConfigProps) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  // The single write helper every control funnels through — see the file-header comment for why
  // this one `if (pending) return` is the whole double-submit guard, and why `onSettingsChange`
  // is called with `res.settings` (the SERVER's value) rather than a locally patched copy.
  async function apply(patch: SettingsPatch) {
    if (pending) return
    setPending(true)
    setError('')
    try {
      const res = await onSetConfig(patch)
      if ('error' in res) {
        setError(res.error)
      } else {
        onSettingsChange(res.settings)
      }
    } catch {
      setError('Could not save your digest settings. Please try again.')
    } finally {
      setPending(false)
    }
  }

  return (
    <NeuSurface
      kind="inset"
      style={{
        display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap',
        padding: '14px 20px', borderRadius: tokens.radius.cardLg,
      }}
    >
      <span style={{ fontSize: 11.5, letterSpacing: '.09em', textTransform: 'uppercase', color: tokens.text.label }}>
        Lands
      </span>
      <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
        {DAYS.map((day) => (
          <Chip key={day} active={settings.digestDay === day} onClick={() => apply({ digestDay: day })}>
            {day}
          </Chip>
        ))}
      </div>
      <input
        type="time"
        value={settings.digestTime}
        onChange={(e) => apply({ digestTime: e.target.value })}
        disabled={pending}
        style={{
          border: 'none', padding: '9px 12px', borderRadius: tokens.radius.input,
          fontFamily: tokens.font.body, fontSize: 12.5, color: tokens.text.body,
          background: tokens.surface.inset, boxShadow: tokens.shadow('inset', 'input'),
          colorScheme: 'dark',
        }}
      />
      <span
        style={{
          fontSize: 11.5, letterSpacing: '.09em', textTransform: 'uppercase',
          color: tokens.text.label, marginLeft: 8,
        }}
      >
        Sections
      </span>
      <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
        {TOGGLES.map(({ field, label }) => (
          <Chip key={field} active={settings[field]} onClick={() => apply({ [field]: !settings[field] })}>
            {label}
          </Chip>
        ))}
      </div>
      {error !== '' && (
        <span role="alert" style={{ display: 'block', fontSize: 12, color: tokens.accent.coral, fontFamily: tokens.font.body }}>
          {error}
        </span>
      )}
    </NeuSurface>
  )
}
