import { Suspense } from 'react'
import { NavRail } from '@/src/shell/NavRail'
import { GlobalShortcuts } from '@/src/shell/GlobalShortcuts'
import { LogModalHost } from '@/src/shell/LogModalHost'
import { SeedNotice } from '@/src/shell/SeedNotice'
import { ScopeBar } from '@/src/shell/ScopeBar'
import { OfflineBanner } from '@/src/shell/OfflineBanner'
import { PendingWritesBanner } from '@/src/shell/PendingWritesBanner'
import { QueueDrainer } from '@/src/shell/QueueDrainer'
import { AppLockGate } from '@/src/shell/AppLockGate'
import { tokens } from '@/src/design/tokens'

// Architectural rule (M0 final review): this layout may NOT derive state from the
// request. App Router layouts do not re-render on client-side navigation between
// routes that share them, so any request-derived value freezes at the last hard
// load. Anything URL-dependent belongs in a client component (`usePathname` /
// `useSearchParams`) or in the page. That is why the scope bar and the nav rail's
// Profile item are driven client-side (ScopeBar loads its own data; NavRail reads
// the scope store) rather than from props the layout would compute here.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    // Sub-project 3 (spec §4): the gate wraps the WHOLE body, not just `{children}` — the nav
    // rail and the scope bar render people's names, so a gate around `{children}` alone would
    // leak exactly what it exists to hide. A Client Component wrapping server-rendered children
    // keeps those children server-rendered, so this layout stays a Server Component and still
    // derives nothing from the request (the M0 rule above).
    <AppLockGate>
      <div style={{ display: 'flex', height: '100vh', overflow: 'hidden',
        background: tokens.surface.base, fontFamily: tokens.font.body, color: tokens.text.root }}>
        <NavRail />
        <main style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden' }}>
          <ScopeBar />
          <GlobalShortcuts />
          {/* Mounted in the (app) group, not the root layout: the write queue only exists for a
              signed-in session. Renders nothing; drains on mount and on every `online` event. */}
          <QueueDrainer />
          {/* T7: the Log-interaction modal is mounted ONCE here (not inside a page) so `L` — and
              the profile-header / Timeline openers — resolve to it on every app route. */}
          <LogModalHost />
          <Suspense fallback={null}><SeedNotice /></Suspense>
          {/* T5 (M16.1): mounted once here — not inside any one page — so a view served from the
              offline cache reports staleness from a single place rather than 13 separate copies. */}
          <OfflineBanner />
          {/* Sub-project 2: writes held on the device, mounted once beside the offline banner for
              the same reason — one place reports the queue, not 13. */}
          <PendingWritesBanner />
          {children}
        </main>
      </div>
    </AppLockGate>
  )
}
