import { tokens } from '@/src/design/tokens'
const TONE = { neutral: tokens.text.h1, positive: tokens.accent.teal, warning: tokens.accent.amber, accent: tokens.accent.indigoBright }
export function StatTile({ label, value, tone = 'neutral' }:
  { label: string; value: string; tone?: keyof typeof TONE }) {
  return (
    <div style={{ flex: 1, minWidth: 0, padding: '20px 24px', borderRadius: tokens.radius.card,
      background: tokens.surface.base, boxShadow: tokens.shadow('raised', 'cardL') }}>
      <div style={{ fontSize: 11.5, letterSpacing: '.09em', textTransform: 'uppercase', color: tokens.text.label, marginBottom: 8 }}>{label}</div>
      <div style={{ fontFamily: tokens.font.head, fontSize: 26, fontWeight: 700, color: TONE[tone] }}>{value}</div>
    </div>
  )
}
