import { tokens } from '@/src/design/tokens'
import { initials as toInitials, avatarHue } from '@/src/domain/people'
export function Avatar({ name, hue, size = 40 }: { name: string; hue?: number; size?: number }) {
  const h = hue ?? avatarHue(name)
  return (
    <div aria-hidden style={{ width: size, height: size, borderRadius: '50%', flex: 'none',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontFamily: tokens.font.body, fontWeight: 600, fontSize: size * 0.36, color: '#E3E7F7',
      background: tokens.avatarGradient(h), boxShadow: tokens.shadow('raised', 'avatar') }}>
      {toInitials(name)}
    </div>
  )
}
