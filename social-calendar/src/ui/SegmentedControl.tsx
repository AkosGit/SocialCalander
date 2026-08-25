import { tokens } from '@/src/design/tokens'
export function SegmentedControl<T extends string>({ options, value, onChange }:
  { options: readonly T[]; value: T; onChange: (v: T) => void }) {
  return (
    <div style={{ display: 'flex', gap: 8, padding: 6, borderRadius: 16, background: tokens.surface.inset,
      boxShadow: tokens.shadow('inset', 'track'), alignSelf: 'flex-start' }}>
      {options.map((o) => {
        const active = o === value
        return (
          <button key={o} aria-pressed={active} onClick={() => onChange(o)}
            style={{ border: 'none', cursor: 'pointer', fontFamily: tokens.font.body, fontSize: 12.5,
              fontWeight: active ? 600 : 400, padding: '8px 16px', borderRadius: 12,
              color: active ? tokens.accent.indigoBright : tokens.text.label,
              background: active ? tokens.surface.activePill : 'transparent',
              boxShadow: active ? tokens.shadow('raised', 'chip') : 'none' }}>
            {o}
          </button>
        )
      })}
    </div>
  )
}
