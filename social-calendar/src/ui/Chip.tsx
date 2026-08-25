import { tokens } from '@/src/design/tokens'
import type { ReactNode } from 'react'

export function Chip({ active, onClick, children }: { active?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={!!active}
      onClick={onClick}
      style={{
        border: 'none', cursor: 'pointer', fontFamily: tokens.font.body, fontSize: 12,
        padding: '8px 16px', borderRadius: 20,
        color: active ? tokens.accent.indigoBright : tokens.text.label,
        background: active ? tokens.surface.base : tokens.surface.inset,
        boxShadow: active ? tokens.shadow('raised', 'chip') : tokens.shadow('inset', 'chip'),
      }}
    >
      {children}
    </button>
  )
}
