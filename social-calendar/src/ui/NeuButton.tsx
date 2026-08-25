import { tokens } from '@/src/design/tokens'
import type { ButtonHTMLAttributes } from 'react'

type Variant = 'cta' | 'ghost' | 'soft'
export function NeuButton({ variant = 'soft', disabled, style, children, ...rest }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  const base = {
    border: 'none', cursor: disabled ? 'default' : 'pointer', fontFamily: tokens.font.body,
    fontSize: 12.5, fontWeight: 600, padding: '10px 16px', borderRadius: tokens.radius.button,
    opacity: disabled ? 0.5 : 1,
  } as const
  const skins: Record<Variant, object> = {
    cta: { color: tokens.text.onGradient, background: tokens.accent.ctaGradient, boxShadow: tokens.shadow('raised', 'cta') },
    soft: { color: tokens.accent.indigoBright, background: tokens.surface.base, boxShadow: tokens.shadow('raised', 'button') },
    ghost: { color: tokens.text.muted, background: 'transparent' },
  }
  return <button disabled={disabled} style={{ ...base, ...skins[variant], ...style }} {...rest}>{children}</button>
}
