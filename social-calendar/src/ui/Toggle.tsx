import { tokens } from '@/src/design/tokens'
export function Toggle({ checked, onChange, label, variant = 'indigo' }:
  { checked: boolean; onChange: (v: boolean) => void; label: string; variant?: 'indigo' | 'amber' }) {
  const onGrad = variant === 'amber'
    ? 'linear-gradient(145deg,#c88a52,#E8A76B)'
    : tokens.accent.ctaGradient
  return (
    <button role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
      style={{ position: 'relative', width: 54, height: 31, border: 'none', cursor: 'pointer', borderRadius: 16,
        background: checked ? onGrad : tokens.surface.inset,
        boxShadow: checked ? 'inset 2px 2px 5px rgba(0,0,0,.35)' : tokens.shadow('inset', 'track') }}>
      <span style={{ position: 'absolute', top: 4, left: checked ? 27 : 4, width: 23, height: 23, borderRadius: '50%',
        transition: 'left .25s', background: 'linear-gradient(145deg,#3a3e4a,#2c2f38)',
        boxShadow: '2px 2px 5px rgba(0,0,0,.45),-1px -1px 3px rgba(255,255,255,.07)' }} />
    </button>
  )
}
