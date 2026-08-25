// M5 T5/T6: the calendar's composition (§7.2/§7.3/§7.4) — header + month nav + layout switch +
// the add/edit bar + the source legend + all four layouts (Month/Split/Agenda/List) + the .ics
// export. Client component, but router-free / action-free / store-free (like TimelineView):
// every side effect is an injected callback prop (except the isolated downloadFile Blob dance,
// D-M14-20 — moved to src/shell/downloadFile.ts and generalised so M14's Settings export panel
// reuses the same one implementation instead of a second copy),
// so this stays unit-testable against the REAL domain functions (collect/targetPerson/
// isoLocalDate/toICS) without a store or router in the test tree. T7 wires it to the page.
'use client'

import { useState } from 'react'
import { NeuButton } from '@/src/ui/NeuButton'
import { SegmentedControl } from '@/src/ui/SegmentedControl'
import { tokens } from '@/src/design/tokens'
import { collect, targetPerson, isoLocalDate, toICS, type CalEvent, type CalTask } from '@/src/domain/events'
import { firstName, EVERYONE, type Scope } from '@/src/domain/scope'
import { EventBar } from './EventBar'
import { SourceLegend } from './SourceLegend'
import { MonthGrid } from './MonthGrid'
import { UpcomingList, AgendaList, EventList } from './EventLists'
import { downloadFile } from '@/src/shell/downloadFile'
import type { EventDoc, PersonDoc, SectionDoc } from '@/src/data/schema'

export type CalendarLayout = 'Month' | 'Split' | 'Agenda' | 'List'
const LAYOUTS: readonly CalendarLayout[] = ['Month', 'Split', 'Agenda', 'List']

// I-1 (final review): a mutation callback may fire-and-forget (return void, treated as an
// immediate success — the caller isn't participating in the signal) or report back via a
// resolved boolean (the page's real contract: `false` on a failed server action). Only the
// `false` case means "do not clear the draft" — `undefined` (void) is success by definition.
async function resolveOk(result: void | Promise<boolean>): Promise<boolean> {
  return result === undefined ? true : result
}

export function CalendarView({
  events, people, sections, tasks, scope, now, viewMonth,
  onPrevMonth, onNextMonth, onAddEvent, onUpdateEvent, onDeleteEvent, onOpenProfile, onOpenTasks,
}: {
  events: EventDoc[]
  people: PersonDoc[]
  sections: SectionDoc[]
  tasks: CalTask[]
  scope: Scope
  now: Date
  viewMonth: { year: number; month: number }
  onPrevMonth: () => void
  onNextMonth: () => void
  onAddEvent: (personId: string, title: string, date: string) => void | Promise<boolean>
  onUpdateEvent: (eventId: string, patch: { title: string; date: string }) => void | Promise<boolean>
  onDeleteEvent: (eventId: string) => void | Promise<boolean>
  onOpenProfile: (personId: string, secKey: string) => void
  onOpenTasks: () => void
}) {
  // Recomputed on every render so a scope change re-filters without a refetch.
  const all = collect({ userEvents: events, people, sections, tasks }, scope)

  const [layout, setLayout] = useState<CalendarLayout>('Month')
  const [title, setTitle] = useState('')
  const [date, setDate] = useState(isoLocalDate(now))
  const [editing, setEditing] = useState<CalEvent | null>(null)

  const target = targetPerson(scope, people)
  const personName = target ? firstName(target.name) : null
  const mode = editing ? 'edit' : 'new'

  function resetDraft() {
    setTitle('')
    setDate(isoLocalDate(now))
    setEditing(null)
  }

  // I-1 (final review): resetDraft() only fires once the mutation is confirmed to have
  // succeeded — a failed server action must leave the title/date/edit context in place so the
  // user can retry, instead of silently wiping the draft out from under the error banner.
  async function handleSubmit() {
    if (title.trim() === '') return
    if (editing) {
      if (!editing.eventId) return
      if (await resolveOk(onUpdateEvent(editing.eventId, { title: title.trim(), date }))) resetDraft()
    } else {
      if (!target) return
      if (await resolveOk(onAddEvent(target.$id, title.trim(), date))) resetDraft()
    }
  }

  async function handleDelete() {
    if (editing?.eventId) {
      if (await resolveOk(onDeleteEvent(editing.eventId))) resetDraft()
    } else {
      resetDraft()
    }
  }

  function handlePickEvent(e: CalEvent) {
    if (e.src === 'added') {
      setEditing(e)
      setTitle(e.title)
      setDate(e.date)
    } else if (e.src === 'profile') {
      if (e.secKey) onOpenProfile(e.personId, e.secKey)
    } else {
      onOpenTasks()
    }
  }

  const monthLabel = new Date(viewMonth.year, viewMonth.month, 1)
    .toLocaleDateString('en-US', { month: 'long', year: 'numeric' })

  // M5 T6 (§7.4): a SECOND, separate collect() call under EVERYONE — the .ics export covers
  // all dates for all people regardless of the active scope, so it deliberately does NOT reuse
  // `all` (which is scope-filtered for the rest of the view). T7: now also covers tasks — a
  // dated task is a dated calendar event, so leaving it out of the export would be a silent hole.
  function handleDownloadICS() {
    const everyone = collect({ userEvents: events, people, sections, tasks }, EVERYONE)
    downloadFile('social-calendar.ics', toICS(everyone, people, now), 'text/calendar;charset=utf-8')
  }

  return (
    <div data-screen-label="Events" style={{ padding: '34px 40px 48px', maxWidth: 1100, fontFamily: tokens.font.body }}>
      <div
        style={{
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          gap: 20, flexWrap: 'wrap', marginBottom: 26,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
          <h1 style={{ margin: 0, fontFamily: tokens.font.head, fontSize: 26, fontWeight: 600, color: tokens.text.h1 }}>
            Events
          </h1>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <NeuButton variant="ghost" aria-label="Previous month" onClick={onPrevMonth}>
              ‹
            </NeuButton>
            <span style={{ fontFamily: tokens.font.head, fontSize: 15, fontWeight: 600, color: tokens.text.title, minWidth: 130, textAlign: 'center' }}>
              {monthLabel}
            </span>
            <NeuButton variant="ghost" aria-label="Next month" onClick={onNextMonth}>
              ›
            </NeuButton>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <NeuButton
            variant="soft"
            title="Download every date — birthdays repeat yearly — for Google / Apple Calendar"
            onClick={handleDownloadICS}
          >
            ↧ Sync to calendar (.ics)
          </NeuButton>
          <SegmentedControl options={LAYOUTS} value={layout} onChange={setLayout} />
        </div>
      </div>

      <EventBar
        personName={personName}
        mode={mode}
        title={title}
        date={date}
        onTitleChange={setTitle}
        onDateChange={setDate}
        onSubmit={handleSubmit}
        onDelete={handleDelete}
        onCancel={resetDraft}
      />

      <SourceLegend />

      {layout === 'Month' && (
        <MonthGrid
          year={viewMonth.year}
          month={viewMonth.month}
          now={now}
          events={all}
          scope={scope}
          people={people}
          selectedDate={date}
          onPickDay={setDate}
          onPickEvent={handlePickEvent}
        />
      )}
      {layout === 'Split' && (
        <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div style={{ flex: '2 1 480px', minWidth: 0 }}>
            <MonthGrid
              year={viewMonth.year}
              month={viewMonth.month}
              now={now}
              events={all}
              scope={scope}
              people={people}
              selectedDate={date}
              onPickDay={setDate}
              onPickEvent={handlePickEvent}
            />
          </div>
          <div style={{ flex: '1 1 280px', minWidth: 260 }}>
            <UpcomingList events={all} now={now} scope={scope} people={people} onPick={handlePickEvent} />
          </div>
        </div>
      )}
      {layout === 'Agenda' && (
        <AgendaList events={all} now={now} scope={scope} people={people} onPick={handlePickEvent} />
      )}
      {layout === 'List' && (
        <EventList events={all} now={now} scope={scope} people={people} onPick={handlePickEvent} />
      )}
    </div>
  )
}
