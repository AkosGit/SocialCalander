// M5 T7: Client Component (Rule #9 / D6) mirroring app/(app)/timeline/page.tsx — the (app)
// layout may not derive request state, so this page loads its own data client-side on mount.
// Like the timeline page, getCalendarData is the view's ONLY data source, so its {error} is
// FATAL here. Unlike the timeline page, a successful mutation (add/update/delete event) does
// NOT touch `refreshStore` — an added event only changes THIS view (ledger contract), so the
// refetch trigger is a local `reloadNonce` rather than a global store subscription.
'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { getCalendarData, saveEvent, updateEvent, deleteEvent } from '@/app/(app)/actions'
import { cacheRead } from '@/src/data/cache'
import { CalendarView } from '@/src/calendar/CalendarView'
import { datedTasksToEvents } from '@/src/domain/tasks'
import { useScopeStore } from '@/src/state/scopeStore'
import { tokens } from '@/src/design/tokens'
import type { EventDoc, PersonDoc, SectionDoc, TaskDoc } from '@/src/data/schema'

type Loaded = {
  events: EventDoc[]
  people: PersonDoc[]
  sections: SectionDoc[]
  tasks: TaskDoc[]
}

const shellStyle = { padding: '34px 40px 48px', maxWidth: 1100, fontFamily: tokens.font.body } as const

export default function CalendarPage() {
  const router = useRouter()
  // Subscribing here means a scope change (via ScopeBar) re-renders and re-filters the
  // already-loaded data — matching TimelinePage/CalendarView's stance (no refetch needed).
  const scope = useScopeStore((s) => s.scope)
  const showPerson = useScopeStore((s) => s.showPerson)
  // One stable clock per mount (Rule per brief) — a bare `new Date()` in the render body would
  // produce a new Date every render, breaking referential stability the child relies on.
  const [now] = useState(() => new Date())
  const [viewMonth, setViewMonth] = useState(() => ({ year: now.getFullYear(), month: now.getMonth() }))
  // The LOCAL refetch trigger (§ KEY CONTRACT DECISIONS "Calendar mutations refresh the
  // calendar only"). Do NOT use refreshStore: an added/updated/deleted event only changes this
  // view, unlike saveLog which has to reach sibling surfaces via logNonce.
  const [reloadNonce, setReloadNonce] = useState(0)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  // A non-fatal banner for a failed mutation (mirrors ProfileView's saveError stance: never
  // silently swallow a failed write). Cleared on the next successful mutation.
  const [actionError, setActionError] = useState<string | null>(null)

  useEffect(() => {
    // Load on mount (Rule #9). getCalendarData returns {error} rather than throwing (Rule #8);
    // the `active` guard drops a resolve that lands after unmount, like TimelinePage.
    let active = true
    cacheRead('calendar', getCalendarData).then((res) => {
      if (!active) return
      if ('error' in res) {
        setError(res.error)
        setLoaded(null)
        return
      }
      setError(null)
      setLoaded(res)
    })
    return () => {
      active = false
    }
  }, [reloadNonce])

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

  // Narrowed once here (M-7, final review) so downstream handlers never need a `loaded!.`
  // non-null assertion — mirrors TimelinePage's stance of using the already-narrowed value
  // directly rather than re-deriving it inside a closure.
  const people = loaded.people
  // T7 (M6, D-M6-8): the dated-task mapping belongs to the page, not CalendarView or the
  // loader — pure and cheap, so no useMemo. datedTasksToEvents already drops threads
  // (looseEnd) and dateless tasks; the page performs no filtering of its own.
  const calTasks = datedTasksToEvents(loaded.tasks)

  // I-1 (final review): each handler now reports back whether the mutation succeeded, so
  // CalendarView can decide whether to clear the draft (only on success — see CalendarView.tsx).
  async function handleAddEvent(personId: string, title: string, date: string): Promise<boolean> {
    const res = await saveEvent(personId, title, date)
    if ('error' in res) {
      setActionError(res.error)
      return false
    }
    setActionError(null)
    // §7.2 "The calendar jumps to that event's month" — parse the ISO date's parts directly
    // (never a Date round-trip, which would reintroduce timezone drift).
    setViewMonth({ year: +date.slice(0, 4), month: +date.slice(5, 7) - 1 })
    setReloadNonce((n) => n + 1)
    return true
  }

  async function handleUpdateEvent(eventId: string, patch: { title: string; date: string }): Promise<boolean> {
    const res = await updateEvent(eventId, patch)
    if ('error' in res) {
      setActionError(res.error)
      return false
    }
    setActionError(null)
    setReloadNonce((n) => n + 1)
    return true
  }

  async function handleDeleteEvent(eventId: string): Promise<boolean> {
    const res = await deleteEvent(eventId)
    if ('error' in res) {
      setActionError(res.error)
      return false
    }
    setActionError(null)
    setReloadNonce((n) => n + 1)
    return true
  }

  function handlePrevMonth() {
    setViewMonth(({ year, month }) => (
      month === 0 ? { year: year - 1, month: 11 } : { year, month: month - 1 }
    ))
  }

  function handleNextMonth() {
    setViewMonth(({ year, month }) => (
      month === 11 ? { year: year + 1, month: 0 } : { year, month: month + 1 }
    ))
  }

  function handleOpenProfile(personId: string, secKey: string) {
    // Mirrors PersonPicker/TimelinePage's onOpenPerson: scope first, then push. If the person
    // isn't in the loaded set, still push (empty name) rather than dropping the navigation.
    const name = people.find((p) => p.$id === personId)?.name ?? ''
    showPerson(personId, name)
    router.push('/profile/' + personId + '?section=' + encodeURIComponent(secKey))
  }

  return (
    <>
      {actionError && (
        <div
          role="alert"
          style={{
            margin: '20px 40px 0', padding: '11px 14px', borderRadius: tokens.radius.input,
            background: tokens.surface.inset, boxShadow: tokens.shadow('inset', 'input'),
            fontSize: 12.5, color: tokens.accent.coral, fontFamily: tokens.font.body,
          }}
        >
          {actionError}
        </div>
      )}
      <CalendarView
        events={loaded.events}
        people={people}
        sections={loaded.sections}
        tasks={calTasks}
        scope={scope}
        now={now}
        viewMonth={viewMonth}
        onPrevMonth={handlePrevMonth}
        onNextMonth={handleNextMonth}
        onAddEvent={handleAddEvent}
        onUpdateEvent={handleUpdateEvent}
        onDeleteEvent={handleDeleteEvent}
        onOpenProfile={handleOpenProfile}
        onOpenTasks={() => router.push('/tasks')}
      />
    </>
  )
}
