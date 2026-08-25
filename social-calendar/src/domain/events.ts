import type { EventDoc, PersonDoc, SectionDoc } from '../data/schema'
import { firstName, scopeIds, EVERYONE, type Scope } from './scope'

// M5: the calendar's pure event core (§7), built across T1/T2/T3/T5 — every export here is a
// pure function, and this file is the primary test surface for the whole calendar. T1 —
// the CalEvent model + collect() (merges the three event sources: profile date inputs, added
// events, dated tasks) into one scope-filtered list, plus evDisplay/colorFor for display and
// evDate to roll recurring dates forward. T5 — isoLocalDate/targetPerson/localDateFromISO, the
// small date helpers the add/edit bar (and the calendar/ components) need. T2 — the layout
// derivations: monthGrid/occursOn for the Month grid, upcoming/agenda/eventList for the
// Split/Agenda/List bodies. T3 — toICS, the .ics export (§7.4).

export type EventSrc = 'profile' | 'added' | 'task'
export type AccentColor = 'pink' | 'indigo' | 'teal'

// One merged in-memory event (NOT a stored doc). `date` is the SOURCE date (pre-roll-forward);
// callers roll recurring dates via evDate. Back-links are per-source and drive click behaviour.
export interface CalEvent {
  key: string          // stable, unique across all sources (React key)
  src: EventSrc
  personId: string
  title: string        // raw label — the date-input label / event title / task title
  date: string         // 'YYYY-MM-DD' (source date, unrolled)
  recurring: boolean   // true ONLY for recurring profile dates; added + task are always false
  secKey?: string      // src==='profile': owning section $id → profile expand
  eventId?: string     // src==='added': EventDoc $id → edit/update/delete
  taskId?: string      // src==='task': task id (unused in M5, wired for M6)
}

// Minimal structural task shape (real TaskDoc arrives in M6). collect accepts these so M6 can pass tasks.
export interface CalTask {
  $id: string
  personId: string
  title: string
  date: string         // 'YYYY-MM-DD'
}

export function collect(
  input: { userEvents: EventDoc[]; people: PersonDoc[]; sections: SectionDoc[]; tasks?: CalTask[] },
  scope: Scope,
): CalEvent[] {
  const ids = new Set(scopeIds(scope, input.people))
  const profile: CalEvent[] = []
  for (const section of input.sections) {
    if (!ids.has(section.personId)) continue
    section.inputs.forEach((inp, i) => {
      if (inp.type === 'date' && inp.value !== '') {
        profile.push({
          key: `profile:${section.$id}:${i}`, src: 'profile', personId: section.personId,
          title: inp.label, date: inp.value, recurring: inp.recurring, secKey: section.$id,
        })
      }
    })
  }
  const added: CalEvent[] = input.userEvents
    .filter((ev) => ids.has(ev.personId))
    .map((ev) => ({
      key: `added:${ev.$id}`, src: 'added', personId: ev.personId, title: ev.title, date: ev.date,
      recurring: false, eventId: ev.$id,
    }))
  const task: CalEvent[] = (input.tasks ?? [])
    .filter((t) => ids.has(t.personId))
    .map((t) => ({
      key: `task:${t.$id}`, src: 'task', personId: t.personId, title: t.title, date: t.date,
      recurring: false, taskId: t.$id,
    }))
  return [...profile, ...added, ...task]
}

export function evDisplay(e: CalEvent, scope: Scope, people: PersonDoc[]): string {
  if (scope.kind === 'person') return e.title
  const person = people.find((p) => p.$id === e.personId)
  if (!person) return e.title
  return `${firstName(person.name)} — ${e.title}`
}

const ACCENT_BY_SRC: Record<EventSrc, AccentColor> = { profile: 'pink', added: 'indigo', task: 'teal' }

export function colorFor(src: EventSrc): AccentColor {
  return ACCENT_BY_SRC[src]
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || (year % 400 === 0)
}

function safeDateString(year: number, mm: string, dd: string): string {
  if (mm === '02' && dd === '29' && !isLeapYear(year)) {
    return `${year}-02-28`
  }
  return `${year}-${mm}-${dd}`
}

export function evDate(e: CalEvent, now: Date): string {
  if (!e.recurring) return e.date
  const parts = e.date.split('-')
  const MM = parts[parts.length - 2]
  const DD = parts[parts.length - 1]
  const y = now.getFullYear()
  const candidate = safeDateString(y, MM, DD)
  const today = isoLocalDate(now)
  const year = candidate < today ? y + 1 : y
  return safeDateString(year, MM, DD)
}

// Local calendar date as 'YYYY-MM-DD' (NOT UTC — the calendar is a wall-clock grid).
// M5 T5: exported — the add bar (and T7's page) both need "today" in this exact form.
export function isoLocalDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// The inverse of isoLocalDate: parses an ISO 'YYYY-MM-DD' string's y/m/d PARTS into a local
// Date. Deliberately not `new Date(iso)`, which parses a plain 'YYYY-MM-DD' as UTC midnight and
// can render the previous day in western timezones. Canonical home for this parse (mirrors the
// `formatBday` rule in sections.ts: one 'YYYY-MM-DD' parser, no third copy) — hoisted here from
// EventLists.tsx (roll-up finding M-3) since every calendar/* component already depends on this
// module for its date logic.
export function localDateFromISO(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}

// M5 T5: the add bar's target person (§7.2 "new events attach to the scoped person, or the
// first person in scope for group scopes"). Reuses scopeIds — do NOT re-derive circle
// membership or the archived filter here.
export function targetPerson(scope: Scope, people: PersonDoc[]): PersonDoc | null {
  // Person scope: scopeIds echoes scope.id unconditionally (no archived check for a direct
  // pin), but the add bar must never attach to an archived person — check it here.
  if (scope.kind === 'person') {
    const p = people.find((x) => x.$id === scope.id)
    return p && !p.archived ? p : null
  }
  // Group scope: scopeIds already preserves `people` order, so the first PersonDoc in
  // `people` whose id is in that set IS the first-in-scope person.
  const ids = new Set(scopeIds(scope, people))
  return people.find((p) => ids.has(p.$id)) ?? null
}

// M5 T2: Month-grid layout. `month` is 0-based (matches JS Date / viewMonth.month).
export interface MonthCell { date: string | null; today: boolean }

export function monthGrid(year: number, month: number, now: Date): MonthCell[] {
  const firstDay = new Date(year, month, 1).getDay()
  const lead = (firstDay + 6) % 7
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const todayStr = isoLocalDate(now)
  const cells: MonthCell[] = []
  for (let c = 0; c < 42; c++) {
    const dayNum = c - lead + 1
    const date = dayNum >= 1 && dayNum <= daysInMonth
      ? `${year}-${String(month + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`
      : null
    cells.push({ date, today: date !== null && date === todayStr })
  }
  return cells
}

// M5 T2: Month-grid placement predicate — does `e` occur on `isoDate`? Pure; no `now`.
export function occursOn(e: CalEvent, isoDate: string): boolean {
  if (!e.recurring) return e.date === isoDate
  const evParts = e.date.split('-')
  const dateParts = isoDate.split('-')
  const evMD = `${evParts[evParts.length - 2]}-${evParts[evParts.length - 1]}`
  const dateMD = `${dateParts[dateParts.length - 2]}-${dateParts[dateParts.length - 1]}`
  return evMD === dateMD
}

// M5 T2: an event resolved to a concrete display date (post roll-forward).
export interface DatedEvent { event: CalEvent; date: string }

// Events landing within [today, today+days] inclusive, sorted by date ascending.
export function upcoming(events: CalEvent[], now: Date, days = 31): DatedEvent[] {
  const todayStr = isoLocalDate(now)
  const endStr = isoLocalDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days))
  return events
    .map((event) => ({ event, date: evDate(event, now) }))
    .filter((d) => d.date >= todayStr && d.date <= endStr)
    .sort((a, b) => a.date.localeCompare(b.date))
}

// upcoming() grouped by day, groups in ascending date order.
export function agenda(events: CalEvent[], now: Date): { date: string; events: CalEvent[] }[] {
  const dated = upcoming(events, now, 31)
  const groups: { date: string; events: CalEvent[] }[] = []
  for (const d of dated) {
    const last = groups[groups.length - 1]
    if (last && last.date === d.date) last.events.push(d.event)
    else groups.push({ date: d.date, events: [d.event] })
  }
  return groups
}

// Every event (no window filter), sorted by date ascending — includes past ones.
export function eventList(events: CalEvent[], now: Date): DatedEvent[] {
  return events
    .map((event) => ({ event, date: evDate(event, now) }))
    .sort((a, b) => a.date.localeCompare(b.date))
}

// M5 T3: `.ics` export (§7.4). toICS is pure — no scope filtering (the caller runs
// collect(fullData, EVERYONE) first) and no Date round-trip on e.date (would reintroduce
// timezone drift). DTSTART always comes from e.date as-is; RRULE:FREQ=YEARLY is what
// expresses recurrence, so the anchor date must survive unrolled.
const ICS_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

// RFC 5545 §3.3.11 TEXT escaping — backslash FIRST (or the escapes just added get
// double-escaped), then ;/,/newline. A \r\n pair collapses to one \n escape, not two.
function icsEscape(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n')
}

// RFC 5545 §3.1 line folding — a complete property line over 75 UTF-8 octets splits so
// the first physical line is <=75 octets and each continuation is a leading space + <=74
// octets, joined with CRLF+space. Iterates by code point so a multi-byte char (e.g. the
// SUMMARY prefix's —) is never split across a fold.
function foldLine(line: string): string {
  const enc = new TextEncoder()
  if (enc.encode(line).length <= 75) return line
  const chunks: string[] = []
  let current = ''
  let limit = 75
  for (const ch of line) {
    if (enc.encode(current).length + enc.encode(ch).length > limit) {
      chunks.push(current)
      current = ch
      limit = 74
    } else {
      current += ch
    }
  }
  chunks.push(current)
  return chunks.map((c, i) => (i === 0 ? c : ` ${c}`)).join('\r\n')
}

// `now` in ICS UTC form YYYYMMDDTHHMMSSZ, via UTC getters — used for nothing but DTSTAMP,
// which keeps toICS deterministic under a fixed `now` in tests.
function icsStamp(now: Date): string {
  const p2 = (n: number): string => String(n).padStart(2, '0')
  const date = `${now.getUTCFullYear()}${p2(now.getUTCMonth() + 1)}${p2(now.getUTCDate())}`
  const time = `${p2(now.getUTCHours())}${p2(now.getUTCMinutes())}${p2(now.getUTCSeconds())}`
  return `${date}T${time}Z`
}

export function toICS(events: CalEvent[], people: PersonDoc[], now: Date): string {
  const stamp = icsStamp(now)
  const lines: string[] = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Social Calendar//Social Calendar v1//EN', 'CALSCALE:GREGORIAN',
  ]
  for (const e of events) {
    if (!ICS_DATE_RE.test(e.date)) continue
    lines.push('BEGIN:VEVENT')
    lines.push(foldLine(`UID:${icsEscape(e.key)}@social-calendar`))
    lines.push(`DTSTAMP:${stamp}`)
    lines.push(`DTSTART;VALUE=DATE:${e.date.replace(/-/g, '')}`)
    lines.push(foldLine(`SUMMARY:${icsEscape(evDisplay(e, EVERYONE, people))}`))
    if (e.recurring) lines.push('RRULE:FREQ=YEARLY')
    lines.push('END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  return `${lines.join('\r\n')}\r\n`
}
