import { tokens } from '@/src/design/tokens'
import type { ReactNode } from 'react'
export function Modal({ open, onClose, title, children }:
  { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  if (!open) return null
  return (
    <div data-testid="modal-backdrop" onClick={onClose}
      style={{ position: 'fixed', inset: 0, zIndex: 100, display: 'flex', alignItems: 'center',
        justifyContent: 'center', background: tokens.surface.scrim }}>
      <div onClick={(e) => e.stopPropagation()}
        style={{ width: 440, maxWidth: '92vw', maxHeight: '86vh', overflow: 'auto', padding: '30px 32px',
          borderRadius: tokens.radius.cardLg, background: tokens.surface.base, boxShadow: tokens.shadow('raised', 'modal'),
          display: 'flex', flexDirection: 'column', gap: 20 }}>
        <h2 style={{ margin: 0, fontFamily: tokens.font.head, fontSize: 19, fontWeight: 600, color: tokens.text.h1 }}>{title}</h2>
        {children}
      </div>
    </div>
  )
}
