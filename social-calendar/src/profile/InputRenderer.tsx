import { tokens } from '@/src/design/tokens'
import { formatBday } from '@/src/domain/sections'
import type { FieldPair, LocationValue, SectionInput } from '@/src/data/schema'
import type { CSSProperties, ReactNode } from 'react'

// Roadmap Appendix A — not in tokens.ts (shared file, avoid touching it for one local use).
const RATING_ON_GRADIENT = 'linear-gradient(145deg,#E0A65F,#E8B978)'

// Global empty/blank rule (matches deriveBasicInfo's convention): em-dash in tokens.text.muted.
function EmDash() {
  return <span style={{ color: tokens.text.muted, fontFamily: tokens.font.body }}>—</span>
}

// Shared non-interactive chip span for the chip-shaped types (tags, date, choice, location).
function DisplayChip({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        padding: '5px 11px',
        borderRadius: tokens.radius.chip,
        fontFamily: tokens.font.body,
        fontSize: 12.5,
        background: tokens.surface.inset,
        boxShadow: tokens.shadow('inset', 'chip'),
        color: tokens.text.body,
        ...style,
      }}
    >
      {children}
    </span>
  )
}

function TextValue({ value }: { value: string }) {
  if (value === '') return <EmDash />
  return (
    <span style={{ color: tokens.text.body, fontFamily: tokens.font.body, whiteSpace: 'pre-wrap' }}>{value}</span>
  )
}

function TagsValue({ value }: { value: string[] }) {
  if (value.length === 0) return <EmDash />
  return (
    <div style={{ display: 'inline-flex', flexWrap: 'wrap', gap: 8 }}>
      {value.map((tag, i) => (
        <DisplayChip key={i}>{tag}</DisplayChip>
      ))}
    </div>
  )
}

function BulletsValue({ value }: { value: string[] }) {
  if (value.length === 0) return <EmDash />
  return (
    <ul style={{ margin: 0, paddingLeft: 20, color: tokens.text.body, fontFamily: tokens.font.body }}>
      {value.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  )
}

function FieldsValue({ value }: { value: FieldPair[] }) {
  if (value.length === 0) return <EmDash />
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {value.map((field, i) => (
        <div key={i}>
          <div
            style={{
              color: tokens.text.label,
              textTransform: 'uppercase',
              letterSpacing: '.08em',
              fontSize: 11,
              fontFamily: tokens.font.body,
            }}
          >
            {field.k}
          </div>
          {/* v may already be '—' from deriveBasicInfo — render as-is, do not re-blank. */}
          <div style={{ color: tokens.text.body, fontFamily: tokens.font.body }}>{field.v}</div>
        </div>
      ))}
    </div>
  )
}

function NumberValue({ value }: { value: number | null }) {
  if (value === null) return <EmDash />
  return <span style={{ color: tokens.text.h1, fontFamily: tokens.font.head }}>{value}</span>
}

function DateValue({ value, recurring }: { value: string; recurring: boolean }) {
  if (value === '') return <EmDash />
  const formatted = formatBday(value)
  return (
    <DisplayChip style={{ color: tokens.accent.pinkText }}>
      {formatted}
      {recurring ? ' · yearly' : ''}
    </DisplayChip>
  )
}

function ChoiceValue({ value, options }: { value: string; options: string[] }) {
  return (
    <div style={{ display: 'inline-flex', flexWrap: 'wrap', gap: 8 }}>
      {options.map((option) => {
        const selected = value !== '' && option === value
        return (
          <span
            key={option}
            data-selected={selected}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              padding: '5px 11px',
              borderRadius: tokens.radius.chip,
              fontFamily: tokens.font.body,
              fontSize: 12.5,
              background: selected ? tokens.surface.base : tokens.surface.inset,
              boxShadow: selected ? tokens.shadow('raised', 'chip') : tokens.shadow('inset', 'chip'),
              color: selected ? tokens.accent.indigoBright : tokens.text.label,
            }}
          >
            {option}
          </span>
        )
      })}
    </div>
  )
}

function ToggleValue({ value }: { value: boolean }) {
  return (
    <span style={{ color: value ? tokens.accent.teal : tokens.text.body, fontFamily: tokens.font.body }}>
      {value ? 'Yes' : 'No'}
    </span>
  )
}

function RatingValue({ value, max }: { value: number; max: number }) {
  const dots = Array.from({ length: max }, (_, i) => i < value)
  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
      <div style={{ display: 'inline-flex', gap: 5 }}>
        {dots.map((filled, i) => (
          <span
            key={i}
            data-filled={filled}
            style={{
              display: 'inline-block',
              width: 10,
              height: 10,
              borderRadius: '50%',
              background: filled ? RATING_ON_GRADIENT : tokens.surface.inset,
              boxShadow: filled ? undefined : tokens.shadow('inset', 'chip'),
            }}
          />
        ))}
      </div>
      <span style={{ color: tokens.text.body, fontFamily: tokens.font.body, fontSize: 12.5 }}>
        {value} / {max}
      </span>
    </div>
  )
}

function LinkValue({ value, text }: { value: string; text: string }) {
  if (value === '') return <EmDash />
  return (
    <a
      href={value}
      target="_blank"
      rel="noopener noreferrer"
      style={{ color: tokens.accent.indigo, fontFamily: tokens.font.body }}
    >
      {text === '' ? value : text}
    </a>
  )
}

function LocationChip({ value }: { value: LocationValue }) {
  if (value.place === '') return <EmDash />
  return (
    <DisplayChip>
      <span aria-hidden="true">📍</span>
      {value.place}
    </DisplayChip>
  )
}

// Pure presentational: turns one SectionInput value into its read display. No hooks, no
// event handlers, no state — matches src/ui/*.tsx and needs no 'use client' directive
// (per node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md,
// 'use client' is only required for state/effects/handlers/browser APIs).
export function InputRenderer({ input }: { input: SectionInput }) {
  switch (input.type) {
    case 'text':
      return <TextValue value={input.value} />
    case 'tags':
      return <TagsValue value={input.value} />
    case 'bullets':
      return <BulletsValue value={input.value} />
    case 'fields':
      return <FieldsValue value={input.value} />
    case 'number':
      return <NumberValue value={input.value} />
    case 'date':
      return <DateValue value={input.value} recurring={input.recurring} />
    case 'choice':
      return <ChoiceValue value={input.value} options={input.options} />
    case 'toggle':
      return <ToggleValue value={input.value} />
    case 'rating':
      return <RatingValue value={input.value} max={input.max} />
    case 'link':
      return <LinkValue value={input.value} text={input.text} />
    case 'location':
      return <LocationChip value={input.value} />
    default: {
      const _exhaustive: never = input
      return _exhaustive
    }
  }
}
