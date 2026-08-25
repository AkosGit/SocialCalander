import { tokens } from '@/src/design/tokens'
export function EmptyState({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ padding: '16px 20px', borderRadius: tokens.radius.card, textAlign: 'center',
      background: tokens.surface.inset, boxShadow: tokens.shadow('inset', 'input'),
      fontSize: 13.5, color: tokens.text.label }}>{children}</div>
  )
}
