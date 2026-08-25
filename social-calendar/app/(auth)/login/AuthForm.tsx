'use client'
import { useActionState, useState } from 'react'
import { signUp, logIn, type AuthState } from '../actions'
import { NeuButton } from '@/src/ui/NeuButton'
import { tokens } from '@/src/design/tokens'

const EMPTY: AuthState = {}

export function AuthForm() {
  // LOGIN, not signup. The route is `/login` and `middleware.ts` redirects every unauthenticated
  // visitor here — returning users included — so opening on a "Create account" button contradicts
  // the URL that produced it. Signup is one click away on the toggle below.
  const [mode, setMode] = useState<'login' | 'signup'>('login')
  // One hook per action so the returned error survives a re-render and the
  // mode toggle keeps working; hooks cannot be called conditionally.
  const [signUpState, signUpAction, signUpPending] = useActionState(signUp, EMPTY)
  const [logInState, logInAction, logInPending] = useActionState(logIn, EMPTY)
  const signup = mode === 'signup'
  const { error } = signup ? signUpState : logInState
  const pending = signup ? signUpPending : logInPending
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
  const input = { border: 'none', padding: '13px 16px', borderRadius: 13, fontFamily: tokens.font.body,
    fontSize: 14, color: tokens.text.body, background: tokens.surface.inset, boxShadow: tokens.shadow('inset', 'input') } as const
  return (
    <form action={signup ? signUpAction : logInAction}
      style={{ display: 'flex', flexDirection: 'column', gap: 14, width: 340 }}>
      {/* The mode needs a name of its own. Without this the submit button's label was the only
          thing on screen saying which mode you were in — and "Create an account" stays visible in
          login mode as the toggle back, so switching read as if nothing had changed. */}
      <h2 style={{ fontFamily: tokens.font.head, color: tokens.text.title, fontSize: 17,
        margin: 0, textAlign: 'center' }}>
        {signup ? 'Create account' : 'Log in'}
      </h2>
      <input type="hidden" name="tz" value={tz} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <label htmlFor="auth-email" style={{ fontSize: 12, fontWeight: 500, color: tokens.text.label }}>
          Email address
        </label>
        <input
          id="auth-email"
          name="email"
          type="email"
          placeholder="you@example.com"
          required
          autoComplete="email"
          style={input}
        />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <label htmlFor="auth-password" style={{ fontSize: 12, fontWeight: 500, color: tokens.text.label }}>
          Password
        </label>
        <input
          id="auth-password"
          name="password"
          type="password"
          placeholder="Password"
          required
          minLength={8}
          autoComplete={signup ? 'new-password' : 'current-password'}
          style={input}
        />
      </div>
      {error && (
        <p role="alert" style={{ fontSize: 12.5, color: tokens.accent.coral, margin: 0 }}>{error}</p>
      )}
      <NeuButton variant="cta" type="submit" disabled={pending}>
        {signup ? (pending ? 'Creating account...' : 'Create account') : (pending ? 'Logging in...' : 'Log in')}
      </NeuButton>
      <button type="button" onClick={() => setMode(signup ? 'login' : 'signup')}
        style={{ border: 'none', background: 'transparent', color: tokens.text.muted, cursor: 'pointer', fontSize: 13 }}>
        {signup ? 'Have an account? Log in' : 'New here? Create an account'}
      </button>
    </form>
  )
}
