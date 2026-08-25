// Client Component: every sub-editor owns onChange/onClick event handlers, so per
// node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md
// ("Use Client Components when you need: State and event handlers") this needs 'use client' —
// the write-side twin of T4's InputRenderer (which is pure/stateless and needs none). It is only
// ever imported by SectionCard (already a Client Component), so the boundary is a formality, but
// declared for clarity and to match SectionCard's precedent.
'use client'

import { tokens } from '@/src/design/tokens'
import { Toggle } from '@/src/ui/Toggle'
import type { FieldPair, LocationValue, SectionInput } from '@/src/data/schema'
import type { CSSProperties } from 'react'

// The NewPersonModal inset-input look (its `input` const), sized down for inline profile editors.
const fieldStyle: CSSProperties = {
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
}

function TextEditor({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <textarea
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      style={{ ...fieldStyle, minHeight: 60, resize: 'vertical' }}
    />
  )
}

function NumberEditor({
  label,
  value,
  onChange,
}: {
  label: string
  value: number | null
  onChange: (v: number | null) => void
}) {
  return (
    <input
      type="number"
      aria-label={label}
      value={value === null ? '' : String(value)}
      onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
      style={fieldStyle}
    />
  )
}

function DateEditor({
  label,
  value,
  recurring,
  onChange,
}: {
  label: string
  value: string
  recurring: boolean
  onChange: (value: string, recurring: boolean) => void
}) {
  // A native date picker natively emits zero-padded, valid 'YYYY-MM-DD' and structurally rejects
  // the '2020-13-99' shapes parseYmd would let through (T1-M5 guard) — never a free-text field.
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <input
        type="date"
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value, recurring)}
        style={fieldStyle}
      />
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
        <Toggle checked={recurring} onChange={(v) => onChange(value, v)} label={`${label} recurring`} />
        <span style={{ fontSize: 12.5, color: tokens.text.label, fontFamily: tokens.font.body }}>Recurring yearly</span>
      </div>
    </div>
  )
}

function ChoiceEditor({
  value,
  options,
  onChange,
}: {
  value: string
  options: string[]
  onChange: (v: string) => void
}) {
  // options are FIXED in M2 (editing the option list is M3's builder); only the selection changes.
  return (
    <div style={{ display: 'inline-flex', flexWrap: 'wrap', gap: 8 }}>
      {options.map((option) => {
        const selected = value !== '' && option === value
        return (
          <button
            key={option}
            type="button"
            data-selected={selected}
            onClick={() => onChange(option)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              padding: '5px 11px',
              borderRadius: tokens.radius.chip,
              fontFamily: tokens.font.body,
              fontSize: 12.5,
              cursor: 'pointer',
              border: 'none',
              background: selected ? tokens.surface.base : tokens.surface.inset,
              boxShadow: selected ? tokens.shadow('raised', 'chip') : tokens.shadow('inset', 'chip'),
              color: selected ? tokens.accent.indigoBright : tokens.text.label,
            }}
          >
            {option}
          </button>
        )
      })}
    </div>
  )
}

function RatingEditor({
  label,
  value,
  max,
  onChange,
}: {
  label: string
  value: number
  max: number
  onChange: (v: number) => void
}) {
  // max is FIXED in M2 (the scale is authored in M3's builder); clicking dot n sets value = n.
  const dots = Array.from({ length: max }, (_, i) => i + 1)
  return (
    <div style={{ display: 'inline-flex', gap: 6 }}>
      {dots.map((n) => {
        const filled = n <= value
        return (
          <button
            key={n}
            type="button"
            aria-label={`Set ${label} to ${n}`}
            data-filled={filled}
            onClick={() => onChange(n)}
            style={{
              width: 16,
              height: 16,
              padding: 0,
              borderRadius: '50%',
              cursor: 'pointer',
              border: 'none',
              background: filled ? 'linear-gradient(145deg,#E0A65F,#E8B978)' : tokens.surface.inset,
              boxShadow: filled ? undefined : tokens.shadow('inset', 'chip'),
            }}
          />
        )
      })}
    </div>
  )
}

function LinkEditor({
  label,
  value,
  text,
  onChange,
}: {
  label: string
  value: string
  text: string
  onChange: (value: string, text: string) => void
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <input
        aria-label={`${label} URL`}
        value={value}
        placeholder="https://…"
        onChange={(e) => onChange(e.target.value, text)}
        style={fieldStyle}
      />
      <input
        aria-label={`${label} text`}
        value={text}
        placeholder="Display text"
        onChange={(e) => onChange(value, e.target.value)}
        style={fieldStyle}
      />
    </div>
  )
}

function LocationEditor({
  label,
  value,
  onChange,
}: {
  label: string
  value: LocationValue
  onChange: (v: LocationValue) => void
}) {
  // Only the place text is editable in M2 — lat/lng are preserved as-is (geocoding is a later milestone).
  return (
    <input
      aria-label={`${label} place`}
      value={value.place}
      onChange={(e) => onChange({ ...value, place: e.target.value })}
      style={fieldStyle}
    />
  )
}

function ListEditor({
  label,
  value,
  onChange,
}: {
  label: string
  value: string[]
  onChange: (v: string[]) => void
}) {
  // One text input per existing item (never a joined single field, which would corrupt on a
  // separator char). Item add/remove is out of scope for T8 (§7).
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {value.map((item, i) => (
        <input
          // Positional list — index key is safe here; T8 does not add/remove items.
          key={i}
          aria-label={`${label} item ${i + 1}`}
          value={item}
          onChange={(e) => {
            const next = value.slice()
            next[i] = e.target.value
            onChange(next)
          }}
          style={fieldStyle}
        />
      ))}
    </div>
  )
}

function FieldsEditor({
  label,
  value,
  onChange,
}: {
  label: string
  value: FieldPair[]
  onChange: (v: FieldPair[]) => void
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {value.map((pair, i) => (
        // Positional rows — index key is safe here; T8 does not add/remove rows.
        <div key={i} style={{ display: 'flex', gap: 8 }}>
          <input
            aria-label={`${label} key ${i + 1}`}
            value={pair.k}
            onChange={(e) => {
              const next = value.slice()
              next[i] = { ...pair, k: e.target.value }
              onChange(next)
            }}
            style={fieldStyle}
          />
          <input
            aria-label={`${label} value ${i + 1}`}
            value={pair.v}
            onChange={(e) => {
              const next = value.slice()
              next[i] = { ...pair, v: e.target.value }
              onChange(next)
            }}
            style={fieldStyle}
          />
        </div>
      ))}
    </div>
  )
}

// The write-side twin of InputRenderer: an exhaustive switch(input.type) with a `never` default,
// each case a controlled sub-editor that emits a valid, same-`type` SectionInput via onChange.
export function InputEditor({ input, onChange }: { input: SectionInput; onChange: (next: SectionInput) => void }) {
  switch (input.type) {
    case 'text':
      return <TextEditor label={input.label} value={input.value} onChange={(value) => onChange({ ...input, value })} />
    case 'tags':
      return <ListEditor label={input.label} value={input.value} onChange={(value) => onChange({ ...input, value })} />
    case 'bullets':
      return <ListEditor label={input.label} value={input.value} onChange={(value) => onChange({ ...input, value })} />
    case 'fields':
      return <FieldsEditor label={input.label} value={input.value} onChange={(value) => onChange({ ...input, value })} />
    case 'number':
      return <NumberEditor label={input.label} value={input.value} onChange={(value) => onChange({ ...input, value })} />
    case 'date':
      return (
        <DateEditor
          label={input.label}
          value={input.value}
          recurring={input.recurring}
          onChange={(value, recurring) => onChange({ ...input, value, recurring })}
        />
      )
    case 'choice':
      return (
        <ChoiceEditor value={input.value} options={input.options} onChange={(value) => onChange({ ...input, value })} />
      )
    case 'toggle':
      return <ToggleEditor label={input.label} value={input.value} onChange={(value) => onChange({ ...input, value })} />
    case 'rating':
      return (
        <RatingEditor
          label={input.label}
          value={input.value}
          max={input.max}
          onChange={(value) => onChange({ ...input, value })}
        />
      )
    case 'link':
      return (
        <LinkEditor
          label={input.label}
          value={input.value}
          text={input.text}
          onChange={(value, text) => onChange({ ...input, value, text })}
        />
      )
    case 'location':
      return <LocationEditor label={input.label} value={input.value} onChange={(value) => onChange({ ...input, value })} />
    default: {
      const _exhaustive: never = input
      return _exhaustive
    }
  }
}

function ToggleEditor({
  label,
  value,
  onChange,
}: {
  label: string
  value: boolean
  onChange: (v: boolean) => void
}) {
  return <Toggle checked={value} onChange={onChange} label={label} />
}
