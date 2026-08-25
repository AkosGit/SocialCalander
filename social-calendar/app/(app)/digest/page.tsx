// M11 T7: Client Component mirroring app/(app)/map/page.tsx's load-once shape exactly.
// Deliberately drops what map/page.tsx keeps for OTHER reasons: no `useScopeStore` (D-M11-3 —
// the digest is scope-independent, never filtered by the ScopeBar's selection) and no
// `useRefreshStore`/`logNonce` subscription (D-M11-13 — the page loads once and never refetches,
// so an acted-on row's confirmation is never clobbered by a refresh). No `started` latch either,
// for the same reason map/page.tsx has none: `getDigestData` is read-only, so a Strict-Mode
// double mount just fires two identical, harmless calls. The `active` ref stays, to drop a
// resolve that lands after unmount.
'use client'

import { useEffect, useRef, useState } from 'react'
import { getDigestData, setDigestConfig, snoozePerson, saveLog, updateTask } from '@/app/(app)/actions'
import { cacheRead } from '@/src/data/cache'
import { DigestView } from '@/src/digest/DigestView'
import { tokens } from '@/src/design/tokens'
import type { PersonDoc, SectionDoc, TaskDoc, CaptureNoteDoc, SettingsDoc } from '@/src/data/schema'

type Loaded = {
  people: PersonDoc[]
  sections: SectionDoc[]
  tasks: TaskDoc[]
  notes: CaptureNoteDoc[]
  settings: SettingsDoc | null
}

const shellStyle = { padding: '34px 40px 48px', fontFamily: tokens.font.body } as const

export default function DigestPage() {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const active = useRef(true)

  useEffect(() => {
    active.current = true
    // Load on mount (Rule #9). getDigestData returns {error} rather than throwing (Rule #8). No
    // `started` latch here — see the file header; getDigestData has no write side effect to
    // guard against.
    cacheRead('digest', getDigestData).then((res) => {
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

  // Captured once per render pass — not a fresh `new Date()` per child, and this page never
  // re-renders post-load anyway, since it subscribes to nothing (D-M11-13).
  const now = new Date()

  // D-M11-6: the digest's ✓ Mark contacted IS `saveLog` — no new action, the verbatim literals
  // live HERE, at the one call site.
  const markContacted = (personId: string) => saveLog(personId, 'Message', 'Quick check-in — logged from the digest.')
  // D-M11-10: "checking one here checks it everywhere" because this writes the exact same row
  // through the exact same action §5.6's own threads card uses.
  const toggleThread = (id: string, done: boolean) => updateTask(id, { done })

  return (
    <DigestView
      people={loaded.people}
      sections={loaded.sections}
      tasks={loaded.tasks}
      notes={loaded.notes}
      settings={loaded.settings}
      now={now}
      onSetConfig={setDigestConfig}
      onMarkContacted={markContacted}
      onSnooze={snoozePerson}
      onToggleThread={toggleThread}
    />
  )
}
