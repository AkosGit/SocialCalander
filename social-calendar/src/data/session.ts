import { cookies } from 'next/headers'
import type { Databases, Account } from 'node-appwrite'
import { createSessionClient } from '@/src/data/appwrite'

// N11 (whole-branch review): this file header used to be a JSDoc comment sitting directly above
// `SESSION_COOKIE`, so it documented the cookie NAME when its actual subject is `getSessionClient`
// below — the function it describes, and the one T4's route calls.
//
// `app/(app)/actions.ts` is a `'use server'` file, and such a module may only export async server
// actions — so its private cookie → session-client step can't be imported by anything that isn't
// itself a server action. T4's route handler needs that exact step to authenticate, so it lives
// here instead, in a plain module both can import.

export const SESSION_COOKIE = 'sc_session'

/** Reads the session cookie and, if present, builds an authenticated Appwrite client from it.
 *  Returns `null` when there is no cookie — `withSession` and the propose route each map that to
 *  their own auth-failure response (D-M10-9). */
export async function getSessionClient(): Promise<{ databases: Databases; account: Account } | null> {
  const jar = await cookies()
  const secret = jar.get(SESSION_COOKIE)?.value
  if (!secret) return null
  const { databases, account } = createSessionClient(secret)
  return { databases, account }
}
