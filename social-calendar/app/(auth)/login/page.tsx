import { AuthForm } from './AuthForm'
import { tokens } from '@/src/design/tokens'
export default function LoginPage() {
  return (
    <main style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center',
      justifyContent: 'center', gap: 24, background: tokens.surface.base, fontFamily: tokens.font.body }}>
      <h1 style={{ fontFamily: tokens.font.head, color: tokens.text.h1, fontSize: 26 }}>Social Calendar</h1>
      <AuthForm />
    </main>
  )
}
