import { tokens } from '@/src/design/tokens'
export function ProgressBar({ pct, fill = tokens.accent.ctaGradient }: { pct: number; fill?: string }) {
  const clamped = Math.max(0, Math.min(100, pct))
  return (
    <div style={{ height: 10, borderRadius: 6, background: tokens.surface.inset, boxShadow: tokens.shadow('inset', 'track'), overflow: 'hidden' }}>
      <div style={{ width: `${clamped}%`, height: '100%', background: fill }} />
    </div>
  )
}
