export const DB_ID = process.env.APPWRITE_DATABASE_ID ?? 'social_calendar'

// M14 D-M14-16: the hard-delete cascade's tombstone sentinel. A removed person's inbound `viaId`
// edges are rewritten to this literal (never deleted) so `introGraph`/`exportMarkdown` can render
// "a removed contact" while `met` survives. A SENTINEL STRING, not a new attribute: `viaId` is
// already a provisioned optional string, so nothing here touches `scripts/setup-appwrite.ts` (a
// live-deploy write hazard with no test — standing warning 2). It cannot collide with a real
// `$id`: every person is created via `ID.unique()` (`peopleRepo.create`, the single creation
// site), which never yields a literal underscore-prefixed word — a fact about THIS codebase's own
// creation site, not a platform guarantee.
export const REMOVED_VIA_ID = '__removed__'

export const COLLECTIONS = {
  people: 'people', circles: 'circles', sections: 'sections', sectionTemplates: 'sectionTemplates',
  events: 'events', interactions: 'interactions', tasks: 'tasks', taskLists: 'taskLists',
  gifts: 'gifts', giftHistory: 'giftHistory', captureNotes: 'captureNotes', settings: 'settings',
} as const
export type CollectionId = keyof typeof COLLECTIONS

export type CadenceUnit = 'days' | 'weeks' | 'months'
export interface Cadence { every: number; unit: CadenceUnit }
// `updatedAt` is optional until a milestone actually provisions and writes it:
// M0's setup script creates `circles` with `name` + `order` only, so a
// non-optional `string` here promises a value the runtime never delivers.
export interface CircleDoc { $id: string; name: string; order: number; updatedAt?: string }
export interface PersonDoc {
  $id: string
  name: string
  circleId: string
  city: string          // '' when unknown
  country: string       // '' when unknown
  hue: number
  cadence: Cadence      // nested { every, unit } — reuse the existing Cadence type
  lastContactAt: string // ISO datetime string
  addr: string          // '' when unknown
  lat: number | null
  lng: number | null
  bday: string          // 'YYYY-MM-DD' or '' when unknown
  tz: string | null
  viaId?: string
  met?: string
  archived: boolean
  snoozedUntil: string  // M11 D-M11-5: 'YYYY-MM-DD' (LOCAL calendar date) the digest nag resumes
                        // on, or '' when not snoozed. Active while isoLocalDate(now) < snoozedUntil
                        // — "Snoozed until Aug 7" means the person reappears ON Aug 7.
                        // Deliberately NOT a datetime: the only question ever asked of it is
                        // "is that date still in the future", and the rendered label is a date.
                        // A snooze suppresses the digest's ⏳ card ONLY — it never feeds
                        // `isOverdue`, so the picker dot, the profile chip and the map pin are
                        // untouched (§16: snoozing suppresses a nag WITHOUT logging contact).
  createdAt?: string   // M12 D-M12-3: Appwrite's SYSTEM $createdAt (ISO datetime), mapped read-only
                        // by peopleRepo. Appwrite auto-stamps it at insert; the app NEVER writes it,
                        // so it is Omitted from PersonInput/PersonPatch. OPTIONAL because it is
                        // absent only in untyped test fixtures (a real doc always has $createdAt);
                        // `undefined` reads as "creation year unknown" to newThisYear (T2).
  updatedAt: string     // ISO datetime string
}
export interface SettingsDoc {
  $id: string; appLock: boolean; e2eSync: boolean; hideSensitive: boolean; ai: boolean;
  userTimezone: string; digestDay: string; digestTime: string
  // M11 D-M11-4: §12.1's four "Sections" toggles — which cards the digest includes.
  // Four typed booleans rather than one JSON blob: `settings` already stores four booleans as
  // four attributes, the set is closed, and a card whose toggle is missing is then a compile
  // error rather than a silent `undefined`.
  digestDates: boolean      // 🎂 Dates
  digestOverdue: boolean    // ⏳ Falling behind
  digestLife: boolean       // ✦ Life events
  digestThreads: boolean    // ◷ Open threads
}

// M2 T1: section data types. Frozen inter-task contract — T3 (repo), T4 (renderers) and
// T8 (editors) all consume this verbatim. The 11 input types are the canonical renderers
// ('date' covers both one-off and recurring dates via a `recurring` flag).
export type InputType =
  | 'text' | 'tags' | 'bullets' | 'fields' | 'number'
  | 'date' | 'choice' | 'toggle' | 'rating' | 'link' | 'location'

export type FieldPair = { k: string; v: string }
export type LocationValue = { place: string; lat: number | null; lng: number | null }

// Discriminated union on `type`. Every input carries a `label` (shown as the
// uppercase micro-label above composite inputs, and used as the section's single
// value when the section has exactly one input).
export type SectionInput =
  | { type: 'text'; label: string; value: string }
  | { type: 'tags'; label: string; value: string[] }
  | { type: 'bullets'; label: string; value: string[] }
  | { type: 'fields'; label: string; value: FieldPair[] }
  | { type: 'number'; label: string; value: number | null }
  | { type: 'date'; label: string; value: string; recurring: boolean } // value = 'YYYY-MM-DD' or ''
  | { type: 'choice'; label: string; value: string; options: string[] } // value = selected option ('' = none)
  | { type: 'toggle'; label: string; value: boolean }
  | { type: 'rating'; label: string; value: number; max: number } // value 0..max, max defaults to 5 at seed time
  | { type: 'link'; label: string; value: string; text: string } // value = url, text = display ('' → show url)
  | { type: 'location'; label: string; value: LocationValue }

// Public shape (like PersonDoc): `inputs` is the PARSED array. The repo (T3) is the
// JSON<->object boundary — Appwrite stores inputs as a JSON string `payload`, exactly
// as sectionTemplates already does (see scripts/setup-appwrite.ts sectionTemplates.payload).
export interface SectionDoc {
  $id: string
  personId: string
  title: string
  description: string
  sensitive: boolean
  order: number
  inputs: SectionInput[]
  updatedAt: string
}

// M3 T1: section TEMPLATE types (the reusable library). Distinct from SectionInput (the render
// union): a template stores input DEFINITIONS — a label + a type string + optional choice options —
// with no value yet. `type` here is a 12-string vocabulary that includes a distinct 'rdate'
// (recurring date) and 'fields'; previewModel/instantiateOnPerson (domain/sectionTemplates.ts) map
// these to concrete SectionInput values.
export type TemplateInputType =
  | 'text' | 'tags' | 'bullets' | 'fields' | 'number'
  | 'date' | 'rdate' | 'choice' | 'toggle' | 'rating' | 'link' | 'location'

export interface TemplateInput {
  label: string
  type: TemplateInputType
  options?: string[] // present only for type 'choice'
}

// The logical template definition (what export/import serialize, and the payload the repo stores).
export interface SectionTemplate {
  title: string
  description: string
  sensitive: boolean
  inputs: TemplateInput[]
}

// The persisted template (Appwrite doc). Stored as { title, payload: JSON.stringify(SectionTemplate) }
// by the repo (T3) — same JSON-string boundary sectionsRepo uses. Parsed shape adds $id.
export interface SectionTemplateDoc extends SectionTemplate {
  $id: string
}

// M4: interaction (log entry) data types (§4, D6). One row per logged contact. `at` (ISO datetime)
// is the interaction's date — BOTH the timeline sort key and the cadence timestamp actualCadence reads
// (a seeded historical interaction can pre-date its $createdAt), so it is stored, not derived.
// The six kinds are stored as their display labels (rendered directly as the timeline type chip);
// INTERACTION_TYPES is the ordered canonical list the Log modal (T4) maps over for its type picker.
export const INTERACTION_TYPES = ['In person', 'Call', 'Video', 'Message', 'Letter', 'Gift'] as const
export type InteractionType = (typeof INTERACTION_TYPES)[number]

export interface InteractionDoc {
  $id: string
  personId: string
  type: InteractionType
  note: string
  at: string          // ISO datetime — the interaction's date (sort key + cadence timestamp)
  updatedAt: string   // ISO datetime — stamped by interactionsRepo on write (like SectionDoc.updatedAt)
}

// M5: one-off "added here" calendar event (§7.1 indigo). `date` ('YYYY-MM-DD') is the event day.
// The merged calendar stream + `.ics` are DERIVED client-side from these + profile date inputs
// (domain/events.ts), so nothing computed is stored. `updatedAt` is stamped by eventsRepo (T4) on write.
export interface EventDoc {
  $id: string
  personId: string
  title: string
  date: string        // 'YYYY-MM-DD'
  updatedAt: string   // ISO datetime — repo-stamped on write (like InteractionDoc.updatedAt)
}
export type EventCreate = Omit<EventDoc, '$id' | 'updatedAt'>

// M6 T0 (§8 board, §21 D12 threads are dateless tasks). Frozen inter-task contract: T1 (domain),
// T2 (repos) and T3 (actions) all consume these two types verbatim.
export interface TaskListDoc {
  $id: string
  name: string
  order: number
  updatedAt: string
}
export type TaskListCreate = Omit<TaskListDoc, '$id' | 'updatedAt'>

export interface TaskDoc {
  $id: string
  personId: string   // '' = unassigned — a task added under Everyone/circle scope has no person yet
  listId: string     // keys the owning list by $id (not name), so renaming a list needs no cascade
                      // write; '' = a thread (D12: a thread has no board list)
  title: string
  desc: string       // '' when unset
  date: string       // 'YYYY-MM-DD', or '' when undated
  looseEnd: boolean  // true = an open thread, rendered on the profile, never on the board
  done: boolean      // threads only; the board expresses doneness via list membership, not this flag
  order: number      // position within its list; append-only in M6 (no intra-list reordering)
  updatedAt: string
}
export type TaskCreate = Omit<TaskDoc, '$id' | 'updatedAt'>

// M7 T0 (WORKFLOWS §5.6 Threads & gifts tab, §2 gift idea / gift history). Frozen inter-task
// contract: T1 (domain), T2 (repos) and T3 (actions) all consume these two types verbatim.
export interface GiftDoc {
  $id: string
  personId: string   // ALWAYS a real person — unlike TaskDoc, '' is never valid here. A gift idea
                      // has exactly one creation site, a person's own profile card, so it can never
                      // exist unassigned; no unassigned branch is written anywhere in M7.
  title: string
  occasion: string   // '' = no chip; otherwise rendered as "✦ {occasion}" (free text, D-M7-2)
  sorted: boolean    // §5.6's "sorted?" — handled/bought, NOT given (D-M7-3): pink ✓, dimmed title,
                      // no strike-through — that's the visible difference from a done thread.
  order: number      // append-only position within that person's list
  updatedAt: string  // stamped by giftsRepo on write, like TaskDoc.updatedAt above
}
export type GiftCreate = Omit<GiftDoc, '$id' | 'updatedAt'>

export interface GiftHistoryDoc {
  $id: string
  personId: string
  title: string
  givenAt: string    // 'YYYY-MM-DD' — the Given list groups on its YEAR, descending (D-M7-5)
  updatedAt: string  // stamped by giftHistoryRepo on write
}
export type GiftHistoryCreate = Omit<GiftHistoryDoc, '$id' | 'updatedAt'>
// A gift idea is PROMOTED into giftHistory by the "Mark as given" action (D-M7-4): one history
// row is created and the idea row is deleted. Nothing copies both ways.

// M9 T0 (§10 Capture view, D-M9-1). Frozen inter-task contract: T1 (domain), T2 (repo) and T4
// (actions) all consume these two types verbatim.
export type CaptureNoteState = 'pending' | 'processed' | 'dismissed' | 'filed'
export type CaptureNoteSource = 'text' | 'voice'

export interface CaptureNoteDoc {
  $id: string
  text: string              // the captured thought, or the voice placeholder transcript
  personId: string          // '' = unmatched — following TaskDoc's D-M6-4 precedent, NOT GiftDoc's
                             // "never ''" rule above. Capture exists precisely so a thought can be
                             // recorded before it has an owner: an unmatched note is the feature,
                             // not an error state.
  state: CaptureNoteState    // 'filed' is included although NO M9 code path writes it: §10.4 defines
                             // three terminal displays (Filed / Processed / Dismissed) and only AI
                             // filing (M10) reaches 'filed'. It's here now so M10 doesn't have to
                             // widen a stored enum after rows already exist — do not invent a writer
                             // for it to "complete" the feature.
  source: CaptureNoteSource
  durationSec: number       // 0 for text notes; the recorded length for voice (§10.2)
  capturedAt: string        // ISO datetime — the inbox orders on this, newest first
  proposal: AiProposal | null // M10 D-M10-1: the one Gemini proposal for this note, ever. null = no
                             // proposal (not yet proposed, nothing eligible to propose, or the model
                             // declined). Required like every other field — see captureNotesRepo for
                             // the JSON-string boundary this is stored through.
  updatedAt: string
}
export type CaptureNoteCreate = Omit<CaptureNoteDoc, '$id' | 'updatedAt'>

// M10 T0 (D-M10-1). The parsed shape of a stored AI filing proposal — one existing, empty,
// non-sensitive field on the note's matched person. `captureNotesRepo` is the JSON<->object
// boundary (Appwrite stores it as a string), exactly as `sectionsRepo` already does for `inputs`.
export interface AiProposal {
  sectionId: string      // the EXISTING section the value goes into
  sectionTitle: string   // resolved server-side at proposal time — a SNAPSHOT (see the spec's residual)
  label: string          // the EXISTING input's label within that section
  key: string            // for a 'fields' input, the EXISTING pair's k; '' for every other type
  value: string          // the proposed value, always a string
  summary: string        // §10.3's short parse summary, e.g. "New job → Loop Studio"
}
