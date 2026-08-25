import { type CalEvent, evDate, isoLocalDate, localDateFromISO } from '@/src/domain/events'
import { firstName } from '@/src/domain/scope'
import { isOverdue, daysSinceContact, formatCadenceInterval } from '@/src/domain/cadence'
import { SensitiveContentGateway, type SensitivitySettings } from '@/src/data/sensitivity'
import type { PersonDoc, SectionDoc, CaptureNoteDoc, TaskDoc, SettingsDoc } from '@/src/data/schema'

// M11 (D-M11-8): the weekly digest's pure derivation core. Every export here is a pure,
// synchronous, side-effect-free function — src/domain/** is coverage-gated at 100%. D-M11-3:
// the digest is scope-independent (every function here takes the FULL collection, never a
// scope-filtered one) — scopeIds is never called in this file.

// sections.ts has a private MONTHS array, but formatBday's format ('2 Aug 2026') differs from
// what the digest needs ('Sat Aug 2', 'Aug 7'), and day-of-week short names exist nowhere else —
// defined locally here rather than widening sections.ts's export surface for a fourth file.
const DOW_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MS_PER_DAY = 86_400_000

// D-M11-8: 'Sat Aug 2'; text: 'Mira — Birthday'.
export interface WeekRow { date: string; day: string; text: string }

// D-M11-1, D-M11-2, D-M11-8: the 🎂 Dates card. Owns its OWN sensitivity exclusion and fails
// closed, rather than trusting a caller to pre-filter — the exclusion must live where the 100%
// src/domain/** gate (and a domain test) can see it, per the design doc's rationale.
export function weekDates(
  events: CalEvent[], sections: SectionDoc[], people: PersonDoc[],
  settings: SensitivitySettings, now: Date,
): WeekRow[] {
  const todayStr = isoLocalDate(now)
  const endStr = isoLocalDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7))

  return events
    .filter((e) => e.src === 'profile')
    .map((e) => ({ e, rolled: evDate(e, now) }))
    .filter(({ rolled }) => rolled >= todayStr && rolled <= endStr)
    .flatMap(({ e, rolled }) => {
      // Fail closed: a secKey that resolves to no section is excluded (not a defensive
      // nicety — a real branch under the 100% gate, with its own oracle).
      const section = sections.find((s) => s.$id === e.secKey)
      if (!section) return []
      if (SensitiveContentGateway.readableContentFor('digest', section, e, settings) === null) return []
      // Fail closed: a personId that resolves to no person is excluded — "{who} — {what}" has
      // no honest rendering without the who (the same rule lifeEvents uses, D-M11-9).
      const person = people.find((p) => p.$id === e.personId)
      if (!person) return []
      return [{ e, rolled, person }]
    })
    .sort((a, b) => a.rolled.localeCompare(b.rolled) || a.e.key.localeCompare(b.e.key))
    .map(({ e, rolled, person }) => {
      const d = localDateFromISO(rolled)
      return {
        date: rolled,
        day: `${DOW_SHORT[d.getDay()]} ${MONTHS_SHORT[d.getMonth()]} ${d.getDate()}`,
        text: `${firstName(person.name)} — ${e.title}`,
      }
    })
}

// D-M11-5: active while isoLocalDate(now) < person.snoozedUntil — "Snoozed until Aug 7" ends AT
// Aug 7 (the person reappears ON that date, not the day after). An empty string or a past date
// both compare as false here, so no separate empty-string branch is needed.
export function isSnoozed(person: PersonDoc, now: Date): boolean {
  return isoLocalDate(now) < person.snoozedUntil
}

export interface OverdueRow { personId: string; name: string; detail: string }

// D-M11-8, D-M11-5: the ⏳ Falling behind card. Snooze suppresses this card ONLY — it never
// touches isOverdue, so a snoozed person still shows as overdue everywhere else (the picker
// dot, the profile chip, the map pin).
export function fallingBehind(people: PersonDoc[], now: Date): OverdueRow[] {
  return people
    .filter((p) => !p.archived && isOverdue(p.lastContactAt, p.cadence, now) && !isSnoozed(p, now))
    .sort((a, b) => (
      daysSinceContact(b.lastContactAt, now) - daysSinceContact(a.lastContactAt, now)
      || a.name.localeCompare(b.name)
      || a.$id.localeCompare(b.$id)
    ))
    .map((p) => ({
      personId: p.$id,
      name: firstName(p.name),
      detail: `${daysSinceContact(p.lastContactAt, now)} days since contact · goal every ${formatCadenceInterval(p.cadence)}`,
    }))
}

export interface LifeRow { key: string; name: string; text: string }

// D-M11-9: the ✦ Life events card, sourced from FILED capture notes. No gateway call here: M10
// guarantees a proposal can never name a sensitive section (D9 + D-M10-11 + applyProposal's
// apply-time re-check), so a filed note's summary describes a fill into a non-sensitive section
// by construction — this is not a missing check, it is a structural invariant this card leans on.
export function lifeEvents(notes: CaptureNoteDoc[], people: PersonDoc[], now: Date): LifeRow[] {
  return notes
    .flatMap((n) => {
      if (n.state !== 'filed') return []
      if (n.proposal === null) return [] // D-M10-2's defensive guard, and the narrowing that
      // lets `n.proposal.summary` below type-check without an assertion.
      if (new Date(n.updatedAt).getTime() < now.getTime() - 14 * MS_PER_DAY) return []
      // Fail closed: "{who} — {what}" has no honest rendering without the who.
      const person = people.find((p) => p.$id === n.personId)
      if (!person) return []
      // D-M14-14: an archived person's life event no longer belongs in the digest.
      if (person.archived) return []
      return [{ key: n.$id, name: firstName(person.name), text: n.proposal.summary, updatedAt: n.updatedAt }]
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map(({ key, name, text }) => ({ key, name, text }))
}

// D-M11-10: every loose-end thread across ALL people (D-M11-3) — the SAME total order
// ThreadsCard.tsx:32 already applies. Done threads are NOT filtered out (the card strikes them
// through, §5.6). No `personId` parameter: that would be `openThreads`, which already exists.
// D-M14-14: gains `people` and drops a task whose `personId` resolves to an archived person.
// `people.find(...)` returning undefined (an unassigned task's `personId === ''`, or any
// unresolved id) is honest silence here, not a rendering gap (unlike lifeEvents' "{who} — {what}"
// line, this card never renders a person name) — so "unresolved" reads as "not archived" rather
// than failing closed, which is exactly what keeps an unassigned task in the list.
export function stillOpen(tasks: TaskDoc[], people: PersonDoc[]): TaskDoc[] {
  return [...tasks]
    .filter((t) => t.looseEnd && !people.find((p) => p.$id === t.personId)?.archived)
    .sort((a, b) => a.order - b.order || a.$id.localeCompare(b.$id))
}

// D-M11-7: the server computes the date, not the client — `snoozePerson` calls this, not the
// other way around. A week out, expressed as a local calendar date (matches `snoozedUntil`).
export function snoozeTarget(now: Date): string {
  return isoLocalDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7))
}

// D-M11-5: the ⏳ card's "Snoozed until {date}" confirmation label.
export function snoozeLabel(snoozedUntil: string): string {
  const d = localDateFromISO(snoozedUntil)
  return `Snoozed until ${MONTHS_SHORT[d.getMonth()]} ${d.getDate()}`
}

// D-M11-12: §12's verbatim subtitle copy, with the timezone clause appended only when
// `userTimezone` is non-empty — omitted rather than guessed, so an unset zone never leaves a
// dangling " · " (the same no-dangling-separator rule D-M10-16 §2 set for the 'filed' line).
export function digestSubtitle(settings: SettingsDoc): string {
  const tz = settings.userTimezone !== '' ? ` · ${settings.userTimezone}` : ''
  return `${settings.digestDay} ${settings.digestTime}${tz} · the app comes to you — this is what lands as one notification.`
}
