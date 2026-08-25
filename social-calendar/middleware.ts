import { NextRequest, NextResponse } from 'next/server'
import { gate } from '@/src/domain/authGate'

export function middleware(req: NextRequest) {
  // Deliberately not `SESSION_COOKIE` from '@/src/data/session': this file runs in the
  // Edge runtime, and that module imports node-appwrite, which the Edge bundle can't
  // carry (D-M10-9 amendment). Keep this literal in sync with src/data/session.ts by hand.
  const hasSession = Boolean(req.cookies.get('sc_session')?.value)
  const { redirect } = gate({ hasSession, pathname: req.nextUrl.pathname })
  if (redirect) return NextResponse.redirect(new URL(redirect, req.url))
  return NextResponse.next()
}
// D-PWA-7. `sw.js` and `offline` join the exclusions: the worker script is fetched without a
// session on a first visit, and a redirect to /login would break registration silently; the
// offline page must stay reachable regardless of session state, because it is what the worker
// serves when there is no network to check a session against.
export const config = { matcher: ['/((?!api|_next/static|_next/image|favicon.ico|manifest.webmanifest|icons|sw.js|offline).*)'] }
