'use server'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { createAdminClient, createSessionClient } from '@/src/data/appwrite'
import { SESSION_COOKIE } from '@/src/data/session'
import { applySeed, seedNewUser } from '@/src/data/seed'
import { ID } from 'node-appwrite'

const AFTER_AUTH = '/calendar'

/**
 * What the auth form renders. Auth failures (wrong password, duplicate email,
 * network blip) are *returned*, never thrown: a thrown error unmounts the form
 * and leaves the user on a crash page with no way back.
 */
export interface AuthState { error?: string }

interface SessionLike { secret: string; expire: string }

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

function messageFor(e: unknown, fallback: string): string {
  if (e instanceof Error && e.message) {
    if (e.message.includes('APPWRITE_API_KEY') || e.message.includes('ENDPOINT')) {
      return fallback
    }
    return e.message
  }
  return fallback
}

/** The single place the session cookie is defined. Session-length, HTTPS-only, same-site. */
async function startSession(session: SessionLike): Promise<void> {
  const jar = await cookies()
  jar.set(SESSION_COOKIE, session.secret, {
    httpOnly: true, secure: true, sameSite: 'strict', path: '/', expires: new Date(session.expire),
  })
}

type SignUpOutcome =
  | { ok: true; session: SessionLike; seeded: boolean }
  | { ok: false; error: string }

async function createAccount(email: string, password: string, tz: string): Promise<SignUpOutcome> {
  try {
    const { account, databases } = createAdminClient()
    const user = await account.create(ID.unique(), email, password)
    const session = await account.createEmailPasswordSession(email, password)
    // Seeding is best-effort. An account that has a session + cookie is
    // recoverable (the user can retry from Settings); one that has neither is
    // an orphan the user cannot even re-register.
    let seeded = true
    try {
      await applySeed(databases, user.$id, seedNewUser(user.$id, tz))
    } catch (e) {
      console.error('[signUp] seeding the new user failed', e)
      seeded = false
    }
    return { ok: true, session, seeded }
  } catch (e) {
    return { ok: false, error: messageFor(e, 'Could not create your account. Please try again.') }
  }
}

export async function signUp(_prev: AuthState | undefined, formData: FormData): Promise<AuthState> {
  const email = String(formData.get('email') || '').trim()
  const password = String(formData.get('password') || '')
  const tz = String(formData.get('tz') || 'UTC')

  if (!email || !isValidEmail(email)) {
    return { error: 'Please enter a valid email address.' }
  }
  if (!password || password.length < 8) {
    return { error: 'Password must be at least 8 characters long.' }
  }

  const outcome = await createAccount(email, password, tz)
  if (!outcome.ok) return { error: outcome.error }
  await startSession(outcome.session)
  // redirect() works by throwing NEXT_REDIRECT — it must stay outside every
  // try/catch above, or the redirect is swallowed and auth silently breaks.
  redirect(outcome.seeded ? AFTER_AUTH : `${AFTER_AUTH}?seed=failed`)
}

async function authenticate(email: string, password: string): Promise<{ session: SessionLike } | { error: string }> {
  try {
    const { account } = createAdminClient()
    return { session: await account.createEmailPasswordSession(email, password) }
  } catch (e) {
    return { error: messageFor(e, 'Could not log you in. Please check your email and password.') }
  }
}

export async function logIn(_prev: AuthState | undefined, formData: FormData): Promise<AuthState> {
  const email = String(formData.get('email') || '').trim()
  const password = String(formData.get('password') || '')

  if (!email || !isValidEmail(email)) {
    return { error: 'Please enter a valid email address.' }
  }
  if (!password) {
    return { error: 'Please enter your password.' }
  }

  const result = await authenticate(email, password)
  if ('error' in result) return { error: result.error }
  await startSession(result.session)
  redirect(AFTER_AUTH)
}

export async function logOut() {
  const c = await cookies(); const secret = c.get(SESSION_COOKIE)?.value
  if (secret) { try { await createSessionClient(secret).account.deleteSession('current') } catch {} }
  c.delete(SESSION_COOKIE); redirect('/login')
}
