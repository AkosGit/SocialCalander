// M9 T8: Client Component (Rule #9) mirroring app/(app)/map/page.tsx's structure — a
// scope-subscribed, load-once-on-mount page that injects server actions straight through to its
// view. Per
// node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md
// ("Use Client Components when you need: State and event handlers") this needs 'use client' —
// same rationale as CaptureView.tsx:1-6.
//
// Three deliberate omissions from the MapPage template (T8 brief, Decisions 1-4):
// - No `started` latch. That ref exists solely because getTasksData is the only loader in this
//   app with a write side effect (D-M6-6's default-list bootstrap), which React Strict Mode's
//   simulated remount would double. getCaptureData is read-only — its own doc comment
//   (app/(app)/actions.ts:787) ends "Read-only — no account.get(). Never throws (Rule #8)" — so a
//   Strict-Mode double mount just fires two identical, harmless reads. Adding the latch here would
//   be cargo-culting.
// - No `useRefreshStore` subscription. `logNonce` is the cross-cutting "an interaction was
//   logged" signal (src/state/refreshStore.ts); a capture note is not an interaction, nothing in
//   M9 bumps it, and no logged interaction changes a capture note. Map/Tasks/Calendar all skip it
//   for the same reason.
// - No `useRouter`, no `now` prop. CaptureViewProps has no onOpenPerson or other navigation
//   callback — the capture inbox does not route anywhere, unlike MapView. And CaptureViewProps.now
//   is optional (defaults to Date.now, CaptureView.tsx:94,100 — N9, whole-branch review: M10 added
//   ~34 lines to CaptureViewProps above `now`, moving these off their original :60,:66), which is
//   exactly what production wants — passing `now={new Date()}` would be a type error (MapView's
//   `now` is a Date; CaptureView's is a function returning a number), and passing
//   `now={() => Date.now()}` or `now={Date.now}` would only add a redundant prop.
'use client'

import { useEffect, useRef, useState } from 'react'
import {
  getCaptureData, createCaptureNote, setCaptureNoteState, assignCaptureNote, setAiEnabled,
  applyAiProposal,
} from '@/app/(app)/actions'
import { cacheRead } from '@/src/data/cache'
import { requestProposal } from '@/src/data/aiProposeClient'
import { CaptureView } from '@/src/capture/CaptureView'
import { useScopeStore } from '@/src/state/scopeStore'
import { tokens } from '@/src/design/tokens'
import type { CaptureNoteDoc, PersonDoc } from '@/src/data/schema'

type Loaded = {
  notes: CaptureNoteDoc[]
  people: PersonDoc[]
  ai: boolean
}

const shellStyle = { padding: '34px 40px 48px', fontFamily: tokens.font.body } as const

export default function CapturePage() {
  // Subscribing here means a scope change re-renders and CaptureView re-filters the already-loaded
  // notes through src/domain/capture.ts's inboxScopeFilter — matching Calendar/Tasks/Timeline/Map's
  // no-refetch stance. Selector form only (not the whole store): useScopeStore also exposes
  // showPerson/showCircle/showEveryone, none of which this page needs.
  const scope = useScopeStore((s) => s.scope)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const active = useRef(true)

  useEffect(() => {
    active.current = true
    // Load on mount (Rule #9). getCaptureData returns {error} rather than throwing (Rule #8). No
    // `started` latch here — see the file header; getCaptureData has no write side effect to guard
    // against. Deps stay `[]`, not `[scope]`: a scope change re-renders and re-filters client-side,
    // it never refetches.
    cacheRead('capture', getCaptureData).then((res) => {
      if (!active.current) return
      if ('error' in res) {
        setError(res.error)
        setLoaded(null)
        return
      }
      setError(null)
      setLoaded(res)
    })
    return () => {
      active.current = false
    }
  }, [])

  if (error) {
    return (
      <div style={shellStyle}>
        <div role="alert" style={{ color: tokens.accent.coral }}>
          {error}
        </div>
      </div>
    )
  }

  if (!loaded) {
    return (
      <div style={{ ...shellStyle, color: tokens.text.muted }}>Loading…</div>
    )
  }

  return (
    <CaptureView
      notes={loaded.notes}
      people={loaded.people}
      ai={loaded.ai}
      scope={scope}
      onCreateNote={createCaptureNote}
      onSetNoteState={setCaptureNoteState}
      onAssignNote={assignCaptureNote}
      onSetAi={setAiEnabled}
      onApplyNote={applyAiProposal}
      onProposeFiling={requestProposal}
    />
  )
}
