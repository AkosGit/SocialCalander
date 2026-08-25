# Social Calendar — Feature & Workflow Document

**Source:** `neumorphism-design-spec-pages/project/Social Calendar.dc.html` (interactive prototype, Claude Design handoff bundle)
**Companion PRD:** `neumorphism-design-spec-pages/project/uploads/social-calendar-spec.md`
**Status:** Documents every feature and user workflow as actually built in the prototype. No implementation code — behavior only.
**Date:** 2026-07-22

Social Calendar is a private, single-user personal relationship manager: a database of people (with fully customizable profile sections) connected to a calendar, a task board, a map, a capture inbox, and a set of recall surfaces (digest, insights, timeline) that nudge the user to keep relationships warm. The prototype is a desktop web app in a dark neumorphic visual style. *(Production target: responsive web + installable PWA — → §21 D2.)*

---

## 1. Information Architecture

The app is a single-window shell: a fixed **navigation rail** on the left, a sticky **global scope bar** on top, and one of eleven **views** filling the rest. Three global **modals** (New person, Manage circles, Log interaction) and one **export/import modal** overlay everything.

### 1.1 Views

| Nav label | View | Purpose |
|---|---|---|
| Profile *(only when a person is in scope)* | Profile | The selected person's record: sections, timeline, threads & gifts |
| Sections | Section builder & library | Create custom section templates; browse, attach, import/export them |
| Events | Calendar | Month/Split/Agenda/List calendar of all dates; add & edit events; iCal export |
| Tasks | Task board | Kanban of person-linked tasks; dated tasks feed the calendar |
| Map | Map | One pin per person with an address, plus saved places; list alternative |
| Capture | Capture inbox | Frictionless note capture (text & voice) with optional AI filing |
| Timeline | Global timeline | Every logged interaction across everyone, newest first |
| Digest | Weekly digest | Preview and configure the weekly notification |
| Insights | Relationship health | Cadence drift, balance across circles, introduction graph |
| Search | Search | Free-text search across people, sections, and meeting notes |
| Settings | Privacy & data | Privacy toggles, full export/import, calendar export, demo reset |

The default view on first launch is the **calendar** (configurable — see §17). Every view enters with a short rise-in animation; the active rail item renders "pressed" (inset).

### 1.2 Global keyboard shortcuts

Active anywhere except while typing in a field; modifier keys are ignored.

| Key | Action |
|---|---|
| `L` | Open the **Log an interaction** modal |
| `C` | Go to **Capture** |
| `E` | Go to **Events** (calendar) |
| `T` | Go to **Tasks** |
| `M` | Go to **Map** |
| `D` | Go to **Digest** |
| `I` | Go to **Insights** |
| `/` | Go to **Search** |

Shortcuts are advertised in-context ("Press C anywhere · L logs an interaction", "press / anywhere to jump here").

### 1.3 Persistence

All user changes (current view, scope, circles, people, added sections, events, tasks, task lists, section library, inbox, threads, gifts, digest configuration, settings, contacted/snoozed flags, layout choices) persist in browser local storage and are restored on reload. *(Production: server-authoritative Appwrite with an IndexedDB offline cache replaces local storage as the source of truth — → §21 D3.)* A 30-second refresh tick keeps live elements (local-time chips) current. The calendar is anchored to the real current date, not a frozen demo date.

---

## 2. Core Concepts

- **Person** — the central record. Always owns a non-removable **Basic Info** section (Name, Birthday, Age, Address, Country) plus any number of additional sections. Each person carries: a circle, an auto-generated avatar (initials on a per-person color), a contact-cadence goal (e.g. "Meet every 2 weeks"; production stores this as a structured recurring interval `{every: N, unit}`, not free text — → §21 D6), a last-contact stamp, an overdue flag, and optionally a timezone, address with coordinates, and "introduced by" lineage.
- **Circle** — a user-definable category (defaults: Family, Close Friends, Work, New People). Every person belongs to exactly one circle. Circles drive grouping in the person picker, scoping, and the Insights balance chart.
- **Section** — a titled block of content on a profile. A section is composed of one or more **typed inputs** (see §6.2 for the 11 types). Sections can be flagged **sensitive**, which hides them behind a tap and keeps them out of search, briefings, and digests. Reusable section definitions live in a **library** and are shareable as JSON.
- **Event** — anything with a date. Three sources, color-coded everywhere:
  - **From a profile** (pink) — a date input stored on someone's profile (birthday, nameday, a fair they mentioned). Birthdays and namedays recur yearly.
  - **Added here** (indigo) — a one-off event created in the calendar view.
  - **Task** (teal) — a task from the board that has a due date.
- **Interaction (log entry)** — a dated record of contact with a person: a type (In person, Call, Video, Message, Letter, Gift) and a free-text note. Logging an interaction resets that person's cadence clock and clears their overdue state.
- **Task** — a person-linked to-do card on the kanban board, with optional description and due date.
- **Open thread** — a lightweight promise/loose end ("Send Lena the book link"), checkable from the profile and the digest. *(Production: modeled as a dateless task, not a separate entity — → §21 D12.)*
- **Gift idea / gift history** — per-person list of ideas (optionally tied to an occasion) plus a record of gifts already given.
- **Capture note** — a free-text or voice note in the inbox, waiting to be filed to a person/section.
- **Scope** — a global filter (Everyone / one circle / one person) that narrows the calendar, tasks, map, and capture inbox. See §3.

---

## 3. Global Scope Bar

A sticky bar at the top of every view. It reads: **"Viewing [scope]"**.

### 3.1 Scope selector & person picker

The scope button shows either a group glyph with "Everyone · 8 people", a circle name with its member count, or a specific person (avatar, name, "circle · city"). Clicking it opens a dropdown panel:

- **Circle chips row** — "Everyone" plus one chip per circle, each with a member count. Clicking a chip sets the scope to that group. If the user was on the Profile view when they picked a group scope, they are moved to the Map view (a group has no single profile). The panel stays open so a person can still be picked.
- **✎ Manage circles** button — opens the circles modal (§3.4).
- **Grouped people list** — people grouped under circle headers with per-group counts. Each row: avatar, name, "circle · city · local time" subtitle, and an amber glow-dot if the person is overdue. Clicking a person sets **person scope**, jumps to their Profile, closes the panel, and focuses their map pin.
- With a **group scope** active, only that circle's members are listed (until the user searches, which widens to everyone).
- **Empty state:** "No people match that search."

### 3.2 People search

A "Search people…" field beside the selector. Focusing it opens the picker panel; typing filters the people list live by name or city.

### 3.3 Scope effects

A hint on the right of the bar states the current effect, e.g. "Events, map & capture scoped to Lena", "Showing everyone · 8 people", "Scoped to Work · 2 people". Scope narrows:

- **Events/calendar** — only events belonging to people in scope; when not person-scoped, event labels are prefixed with the person's first name ("Mira · Birthday").
- **Tasks** — only tasks whose person is in scope; new tasks are assigned to the scoped person.
- **Map** — only pins/rows for people in scope; person scope focuses that person's pin.
- **Capture inbox** — only notes matched to people in scope (unmatched notes appear only under Everyone).
- **Timeline** — only interactions logged with people in scope; under person scope, the Timeline shows just that person's history (matching the per-person Timeline tab), and the stat cards recount for the scope.
- **Nav rail** — person scope adds a "Profile" item showing that person's mini avatar.

### 3.4 Manage circles (modal)

Subtitle: "Rename them inline · people in a deleted circle move to the one above it."

- **Rename** — each circle is an inline-editable text field; renaming updates every member, the active scope, and the new-person default instantly.
- **Delete** (✕, shown only while more than one circle exists) — members move to the circle above the deleted one; if the deleted circle was the active scope, scope resets to Everyone.
- **Add** — "New circle — e.g. Neighbours" input + "+ Add" button (disabled while empty or duplicate; Enter also submits).
- **Done** closes the modal; any circle left with a blank name is auto-named ("Circle 2") so no unnamed groups can exist.

### 3.5 New person (modal)

Opened from the "+ New person" button (always visible in the bar). Subtitle: "A name and a circle is enough — fill in the rest on their profile."

Workflow:
1. Enter a **name** (the only required field; the Create button stays disabled until it's non-empty; Enter submits).
2. Pick a **circle** from chips (defaults to Close Friends).
3. **Create person** — the person is created with: a generated avatar color, cadence goal "Follow up in 2 weeks" (production: a structured recurring interval defaulting to "every 2 weeks"; a genuine one-shot follow-up is a dated task instead — → §21 D6), last contact "today", and a default Basic Info section with Name filled and Birthday/Age/Address/Country as em-dashes (the Address placeholder notes "won't appear on the map").
4. The app switches to that person's Profile **with edit mode already on**, ready for filling in details.

Cancel or clicking the backdrop closes without creating.

---

## 4. Log an Interaction (global modal)

The single write-path for contact history. Opened by the `L` key from anywhere, the "Log interaction" button on a profile header, or "✎ Log an interaction" on the Timeline view. Subtitle: "Feeds their timeline and resets the cadence clock."

Workflow:
1. **Who** — one chip per person; pre-selected to the current/scoped person.
2. **How** — one of six interaction types: In person, Call, Video, Message, Letter, Gift.
3. **Note** — "What happened? One line is plenty…" (required; Save is disabled until text is entered).
4. **Save to timeline** — the entry is stamped with today's date and prepended to that person's history. Side effects: the person's last-contact becomes "today", their overdue state clears, and every surface that tracks follow-ups (digest "Falling behind", Insights cadence list) flips that person to "contacted".

---

## 5. Profile View

The full record of the person in scope. Header: "Profile — Viewing {name} · switch anyone from the top bar."

### 5.1 Layout variants

A segmented control offers three arrangements of the same content:

- **Stacked** (default) — sections in a single column.
- **Card grid** — sections flow into a responsive multi-column card grid.
- **Tabbed** — sections live under an **About** tab, with two more tabs: **Timeline** and **Threads & gifts** (in the other two layouts those live only as data surfaced elsewhere).

### 5.2 Header card

- Large avatar (initials on the person's color) and name.
- Chip row: circle · "city · country" · cadence goal (teal) · "Last contact {X}" (amber when overdue, gray otherwise) · and, when a timezone is known, a **live local-time chip**: "14:32 there — good time to call" (teal between 9:00 and 21:00 local) or "— probably asleep" (gray outside it).
- **Log interaction** button → opens the modal of §4 pre-set to this person.

### 5.3 Edit mode

An **Edit** button toggles editing. While on, a banner explains the mode: "Editing profile — rename fields, edit section values inline, and add or remove sections," with a "Done editing" button. (In the prototype the banner and toggle represent the mode; inline field editing itself is indicated rather than fully wired — see §18.) New-person creation lands here with edit mode pre-enabled.

### 5.4 Sections

Each section is a collapsible card (chevron ▾/▸). Basic Info, composite sections, Likes, Hobbies and Personal Info start open; the rest start collapsed. Open/closed state is remembered per person.

- **Basic Info** carries a red **default** badge: it exists on every person and cannot be removed. It renders as a label/value grid: Name, Birthday, Age (derived from birthday in the data), Address, Country. A missing address renders as "— (won't appear on the map)".
- **Simple content kinds** (used by the built-in templates): tag chips (Likes, Dislikes), bullet lists (Habits, Hobbies), label/value grids (Personal Info).
- **Sensitive sections** (e.g. Triggers) carry an amber **sensitive** badge. While the "Hide sensitive sections" setting is on, their body is replaced by a "🔒 Hidden — tap to reveal" button; one tap reveals that section for that person (remembered until reload). *(Production: sensitive content is client-side encrypted, so "reveal" performs a decryption, not just a UI unhide — → §21 D4.)* With the setting off, sensitive content is always visible.
- **Composite sections** are the general form: a stack of typed inputs, each with a small uppercase label. Rendering per input type: plain text; label/value grid; tag chips; bullets; large number; **date chip** (pink, with a "· yearly" marker when recurring); **choice** chips with the selected option highlighted; **yes/no** pill; **rating** as five dots plus "n / 5"; **link** chip that opens in a new tab; **location** chip with a pin icon. Demo examples: a "Key dates" section holding birthday/nameday/one-off dates, and a "Details" section holding coffee order (choice), closeness (rating), Instagram (link), favourite café (location), "okay with surprise visits" (toggle).
- **Date inputs are live calendar feeds:** every date input on any profile section automatically appears in the calendar (recurring ones yearly). This is the "enter it once" contract. *(Production: derivation is server-side, and Date/Recurring inputs are NOT encrypted even inside a sensitive section so the server can read them — → §21 D8.)*
- Footer control: **"+ Add section — pick from your library or build a new one"** → opens the Sections view.

### 5.5 Timeline tab (Tabbed layout)

- Three stat cards: **Actual cadence** (observed, e.g. "~ every 19 days"), **Goal** (the cadence chip), **Status** ("On track" teal / "Drifting" amber). *(Production: actual cadence and status are computed server-side from interaction timestamps, not canned — → §21 D6.)*
- Below, the person's interaction history: date chip, interaction type, and the note for each logged entry, newest first.

### 5.6 Threads & gifts tab (Tabbed layout)

Two cards side by side:

- **Open threads** — a checklist of promises/loose ends. Clicking an item toggles it done (checkmark + strikethrough). The same list powers the digest's "Still open" card. *(Production: threads are dateless tasks, so this card is a filtered task query and is per-person, not one shared list — → §21 D12.)*
- **Gift ideas** — per-person list. Each idea has: a "sorted?" checkbox (pink check when handled), optional occasion chip ("✦ Birthday · Mar 14"), and a remove ✕. New ideas are added via an input ("New idea — e.g. that ceramics book", Enter or "+ Add"). Empty state: "No ideas yet — jot one when they mention something." Below, **Given** — a year-by-year history of gifts already given (guards against repeats).

---

## 6. Sections View (builder + library)

Two tabs: **New section** and **Section library**.

### 6.1 New section — builder workflow

Left panel, a form:

1. **Section name** ("e.g. Coffee order, Kids, Health…").
2. **Description** — "A short hint shown while filling this section…".
3. **Inputs** — one or more rows; "Each input has its own type." Per row:
   - an input name ("Input name — e.g. Allergies"),
   - a type chip picker (see §6.2),
   - if the type is **Choice**: an options editor appears — editable option rows, remove ✕ (disabled at one option), "+ Add option" (new choice inputs start with two placeholder options),
   - a remove ✕ for the row (shown while more than one input exists).
   - "+ Add input" appends another row (new rows default to the Tags type).
4. **Sensitive** toggle — "Hidden behind a tap; kept out of search & digests." (amber when on).
5. **Save to library** — disabled until the section has a name and at least one named input. Saving prepends the template to the library, resets the form, and flashes: "✓ "{Name}" saved — add it to a profile below".

Right panel, a **live preview** ("How it looks on a profile"): the section rendered exactly as it will appear on a profile card, using sample values per input type; if Sensitive is on, the preview shows the lock button instead; the description renders in italics beneath.

### 6.2 Input types

Eleven types are offered in the builder: **Text, Tags, Bullets, Number, Date, Recurring** (a yearly date), **Choice** (single pick from user-defined options), **Yes / No** (toggle), **Rating** (1–5), **Link, Location**. Date and Recurring inputs are what feed the calendar; Location inputs (with coordinates) additionally appear as place pins on the map.

### 6.3 Section library

A card grid of every template. Ships with six starters: **Likes, Dislikes, Triggers** (sensitive), **Personal Info, Health** (sensitive), **Hobbies** — plus anything the user builds or imports. Each card shows: title, a "Section"/"Sensitive" badge, input count, description, and one chip per input (label + type).

- **"+ Add to profile"** — instantiates the template onto the currently scoped person's profile as a composite section pre-filled with tap-to-add placeholder values per type, then jumps to the Profile view to fill it in. (Hint text: "Tap add to drop onto {Name}'s profile.")

### 6.4 Sharing sections as JSON

- **Export:** "Export JSON" switches the library to selection mode — every card grows a checkbox and "Tap to select for export"; a counter shows "{n} selected"; **Export selected** opens the export modal with the chosen definitions serialized as a templates collection, where each definition carries a title, description, sensitive flag, and its inputs. Actions: **Download .json** or **Copy to clipboard**. Cancel exits selection mode.
- **Import:** "Import JSON" opens the same modal on its Import tab. The user pastes one definition, an array of them, or a wrapped templates block, then **Import to library**. Feedback: "✓ Imported {n} section(s) into your library.", "⚠ No valid section definitions found.", or "⚠ Invalid JSON — {reason}". Imported definitions join the top of the library. (The prototype's import validator accepts only the simple input types and coerces the rest to Text; production accepts all eleven, coercing genuinely unknown types to Text with a warning and skipping malformed definitions per-item — → §21 D14.)

---

## 7. Events View (calendar)

The home view. Header "Events", with a quick add/edit bar, month navigation, an iCal export, and a four-way layout switch.

### 7.1 Event sources & legend

A permanent legend explains the three colors (see §2): pink "From a profile — a date on someone's profile", indigo "Added here — a one-off event", teal "Task — a dated task from the board". All three sources are merged into every calendar layout, filtered by the global scope.

### 7.2 Add / edit workflow

The bar reads **"New event · {FirstName}"** — new events attach to the scoped person (or the first person in scope for group scopes).

- **Add:** type a title ("What's happening?"), pick a date (either with the date field or by clicking a day cell in the grid, which highlights that cell), press **Add event**. The calendar jumps to that event's month.
- **Edit:** clicking any indigo event pill loads it into the bar, which switches to "Edit event" mode with **Save changes**, **Delete**, and **Cancel**.
- Clicking a **pink** (profile) event does not open the bar — it navigates to that person's profile and expands the owning section (helper text: "dates from a profile open that section").
- Clicking a **teal** (task) event jumps to the Tasks board.

### 7.3 Layouts

Segmented control: **Month / Split / Agenda / List**.

- **Month** — Monday-first grid; today's cell is inset-highlighted; the selected add-date cell gets an indigo ring; each day lists its event pills (truncated, color-coded).
- **Split** — the month grid plus a "Next 30 days" side list (date chip, label, source tag).
- **Agenda** — the next month of events grouped by day, each day with a large date card and its events as rows.
- **List** — every event in scope in date order (including past ones). Empty state: "No events in scope yet — add one above."

Recurring dates that already passed this year roll forward to next year in the upcoming/agenda lists. Month navigation is unlimited via ‹ › with a "{Month} {Year}" label.

### 7.4 Sync to calendar (.ics)

"↧ Sync to calendar (.ics)" (tooltip: "Download every date — birthdays repeat yearly — for Google / Apple Calendar") downloads an iCalendar file containing **all** dates across **all** people (not just current scope): each event titled "{FirstName} — {label}", with yearly recurrence rules on recurring dates. The same export is also offered from Settings ("Export calendar (iCal)"). *(Production: server-derived, and the one-time download is upgraded to a subscribable `webcal` feed behind an unguessable, revocable token — → §21 D8.)*

---

## 8. Tasks View (kanban board)

Subtitle reflects scope ("Tasks for Lena" / "Tasks across everyone" / "Tasks · Work") plus the hint: "drag ⠿ to move a card between lists · a dated task shows on the calendar."

### 8.1 Lists

Default lists: **To do, Doing, Done**.

- **Rename** — list titles are inline-editable; tasks follow the rename.
- **Delete** — ✕ on the list header (shown while more than one list exists); its tasks move to the neighboring list to the left.
- **Add** — a dedicated "New list" panel at the end of the board: name input ("e.g. Blocked, Waiting…") + "+ Add list" (must be non-empty and unique).

### 8.2 Cards

Each card:

- **Drag handle ⠿** — HTML drag-and-drop between lists; while dragging, the card dims and the hovered list shows a drop ring. Arrow buttons ‹ › offer click-based moving as an alternative (hidden at the board edges).
- **Collapse/expand chevron** — collapsed cards show a one-line summary (person + due date); expanded cards show everything.
- **Title** — inline-editable.
- **Person chip** — which person the task belongs to (hidden when the board is person-scoped, since it's implied).
- **Description** — free-text area ("Add a description…").
- **Due date** — a date picker; once set, a ✕ clears it and a confirmation line appears: "On the calendar · {date}". Dated tasks surface in every calendar layout as teal events.
- **Delete** 🗑.
- **"+ Add task"** at the bottom of each list creates a card titled "New task", assigned to the scoped person.

---

## 9. Map View

Toggle: **Map / List**.

### 9.1 Map mode

An embedded interactive world map (dark-styled street tiles, zoom controls):

- **Person pins** — a circular avatar (initials, the person's color) at their home address. Overdue people get an amber outline. The map auto-fits to show all pins (single pin: city-level zoom; no pins: a continental overview).
- **Focus** — when a person is scoped or selected, their pin enlarges, glows indigo, and its popup opens automatically.
- **Person popup** — name, "{city} · last contact {X}", and an **Open profile** button that jumps into that person's profile view.
- **Place pins** — teal teardrop markers for every Location input saved on any in-scope profile (e.g. "Favourite café — Bar Luce, Milan", "Running route — Stromovka Park"). Their popup shows the place, the input label, and whose profile it came from.
- **Missing-address note** below the map: "{n} people without an address aren't shown — add addresses to place them." (with a single person, they're named). People without an address are simply omitted — never an error.

### 9.2 List mode

The same in-scope people as rows: avatar, name, full address, last-contact stamp. Clicking a row opens that person's profile (and marks their pin as selected for when the user returns to the map).

---

## 10. Capture View

Purpose line: "Jot a loose thought now, file it to a profile later — no need to pick a person first."

### 10.1 Quick capture

- A single input ("e.g. "Eva got a new job, hates cilantro"") + **Capture** button (Enter also submits). The note lands at the top of the inbox instantly.
- On capture, the app tries to recognize a person by first name in the text; recognized notes are pre-associated with that person (proposal shown only if AI filing is on). *(Production: when a first name matches two or more people, the proposal disambiguates with a picker and never auto-guesses — → §21 D15.)*

### 10.2 Voice capture

- A 🎙 button starts recording: it turns into ⏹, and a red indicator with a live timer appears — "Recording 0:07 — tap ⏹ to stop; the note lands in the inbox below."
- Stopping drops a voice note into the inbox with its duration and a placeholder for the transcript (transcription itself is out of prototype scope). *(Production v1: transcription stays deferred — the recorder shows a placeholder and the audio blob is not persisted; no STT is built — → §21 D13.)*

### 10.3 AI auto-filing (opt-in)

A status banner reflects the AI setting (§15):

- **Off (default):** "AI auto-filing is off — notes stay in the inbox for manual filing." + "Turn on AI autofilling" button.
- **On:** "AI auto-filing is on — proposals are never applied without your approval. Sensitive sections are excluded." + turn-off button.

With AI on, recognized notes show a proposal strip: "**AI proposes** {Person} → {Section}" with a short parse summary (e.g. "New job → Loop Studio (Jul 2026)"). Nothing is ever filed without an explicit user action. *(Production: Gemini may only fill existing non-sensitive fields on an existing person — never create sections or people — and the raw note is sent to Gemini whenever AI is on — → §21 D9.)*

### 10.4 Inbox triage

Header: "Inbox · {n} to file". Each note card shows the captured text and, depending on state:

- **Pending** — action row: **Fill out with AI** (only when AI is on; approves the proposed filing), **Mark as processed** (manual path: the user has transferred the content themselves), **Dismiss** (removes the note).
- **Filed** — "✓ Filed to {Person} · {Section}" (card dims).
- **Processed** — "✓ Marked as processed" (card dims).

The inbox respects the global scope: under a person/circle scope only notes matched to in-scope people are listed; unmatched notes appear under Everyone.

---

## 11. Timeline View

The interaction journal: every interaction logged, newest first. It **respects the global scope** (§3.3): under Everyone it shows all interactions across everyone; under a circle scope, only that circle's people; under person scope, only the selected person's history — the same entries as their per-person Timeline tab (§5.5).

- Two stat cards: **Interactions logged** and **People reached** (distinct people) — both recount for the current scope.
- The feed: each entry shows its date chip, the person (avatar + name — clickable, opens their profile), the interaction type chip, and the note.
- "✎ Log an interaction" button opens the global modal (§4); the header reminds "Press L anywhere to add one."
- Empty state: "Nothing logged yet. Hit "Log an interaction" after your next call, coffee or message."

Under person scope this view lists the same entries as the per-person Timeline tab (§5.5); the tab additionally shows the cadence stat cards (actual vs. goal) in the profile context.

---

## 12. Digest View

A live preview of the weekly notification. Subtitle: "{Day} {time} · the app comes to you — this is what lands as one notification." *(Production: delivered via a server cron + Web Push in the user's own timezone, computed from non-sensitive data; this in-app view is the fallback. Requires a new "user's own timezone" field — the model stores only contacts' timezones today — → §21 D7.)*

### 12.1 Delivery configuration

- **Lands** — day chips (Friday / Saturday / Sunday / Monday; default Sunday) and a time picker (default 18:00).
- **Sections** — four toggle chips choose which cards the digest includes: 🎂 Dates, ⏳ Falling behind, ✦ Life events, ◷ Open threads. Toggling hides/shows the corresponding preview card immediately.

### 12.2 Digest cards

- **🎂 This week** — every profile-sourced date landing in the coming week ("Sat Jul 18 — **Mira** — Birthday"). Empty state: "No dates in the next 7 days."
- **⏳ Falling behind** — overdue people, each with an actionable context line (e.g. "5 weeks since contact · goal monthly — he's training for the Prague half, an easy opener"). Per person:
  - **✓ Mark contacted** — logs a quick check-in on their history, resets their cadence/overdue state everywhere, and confirms "✓ Logged just now — cadence reset".
  - **Snooze 1w** — suppresses the nag; shows "Snoozed until {date}".
  - When everyone is handled: "All caught up — nobody is drifting."
- **✦ Recent life events** — recent changes worth acting on ("Priya started at Loop Studio — ask how week one went", "Sam — you met 5 days ago at the design meetup — follow up while it's warm").
- **◷ Still open** — the open-threads checklist (same items as §5.6; checking one here checks it everywhere).

---

## 13. Insights View

"Relationship health at a glance — who's drifting, and where your time actually goes."

- **Stat row:** Interactions this month · Logging streak · Overdue now · New people this year.
- **Cadence — actual vs goal:** one row per tracked person: avatar, name, a status word (On track / Slipping / Drifting — or ✓ Contacted / Snoozed 1w once acted on), a color-coded progress bar (teal on-track, amber slipping, red drifting), and a detail line ("Actual ~5 weeks · goal monthly"). Rows that need attention carry the same **✓ Contacted** / **Snooze 1w** quick actions as the digest, and the two views stay in sync.
- **Balance across circles (last 90 days):** a bar per circle with its interaction count, plus a narrative takeaway ("Work contacts got 3× more of your time than Family this quarter — Mira's birthday Saturday is a good rebalance.").
- **Introductions — who brought whom:** "{n} of {m} people came through someone you already know." Each row draws introducer → introduced (avatars and names) with where/when they met; clicking opens the introduced person's profile.

---

## 14. Search View

"Free text across every person and section — "who was it that loves jazz?""

- One large input ("Try "jazz", "Prague", "cilantro"…"). Results update on every keystroke; before typing: "Start typing — results update as you go. Sensitive sections stay out of results while hidden."
- **Filter chips:** Everything · one chip per section title existing anywhere in the vault · Notes (meeting-log notes). Sensitive section titles are excluded from the chip row while hiding is on.
- **What matches:** person names; all section content — tags, bullets, field labels+values, and every composite input's label, text, place, selected choice, and link text; and interaction notes (under Everything or the Notes chip). A section chip restricts matching to that section only.
- **Results** (capped to a screenful): avatar, person name, a source badge ("Person", the section title, or "Meeting note · {date}"), and a truncated snippet. Clicking a result opens that person's profile.
- **Privacy:** while "Hide sensitive sections" is on, sensitive content is invisible to search entirely.

---

## 15. Settings / Privacy View

Framing copy: "You're keeping notes about people who never consented to a database. This page is why they can trust you with it."

### 15.1 Privacy toggles

| Toggle | Default | Meaning |
|---|---|---|
| App lock | On | "Require Face ID / passcode to open — a glance at your phone exposes nothing." *(Production: WebAuthn platform authenticator / device passcode — → §21 D2.)* |
| End-to-end encrypted sync | On | "Local-first. When sync is on, the vendor cannot read your content. Off = this device only." **⚠ Production correction:** under the server-authoritative model this blanket claim is false. It becomes **content-only tiered E2E** — sensitive-section *content* is end-to-end encrypted (vendor stores only ciphertext), while non-sensitive content and *all dates* stay server-readable so search, reminders, and the digest work — → §21 D4, D8. |
| Hide sensitive sections | On | "Triggers and flagged sections need an extra tap, and stay out of search, briefings, and digests." Drives the reveal flow (§5.4) and search exclusion (§14). |
| AI processing (opt-in) | **Off** | "Lets AI propose filing for captured notes. Sensitive sections are never sent. Off by default." Drives the Capture proposals (§10.3). |

> **Dates are not end-to-end encrypted** so the server can build your calendar, reminders, and digest — even dates inside sensitive sections; only the rest of a sensitive section's content is encrypted. This exemption is disclosed to the user (full copy in → §21 D8).

### 15.2 Your data, portable

"Everything is stored on this device. Export at any time — human-readable and re-importable. No lock-in."

- **Export everything (.md)** — opens a modal with a complete Markdown snapshot: every person, every section (sensitive ones marked), every composite input with its type and value, followed by the full section-template library embedded as JSON. Actions: **Download .md** / **Copy to clipboard**.
- **Import everything** — file picker accepting JSON, iCal, and vCard files; confirms "✓ Imported everything from {file} — contacts, sections, events & tasks merged." *(Production: a matched non-destructive merge with a create/merge/skip preview — fill empty fields only, flag conflicts, never overwrite silently; vCard email/phone/org, which have no schema home, land in a generated "Contact" section — → §21 D11.)*
- **Export calendar (iCal)** — same .ics download as §7.4.
- **Reset demo data** — destructive; "Clears everything saved on this device and reloads the demo data," then reloads the app.

### 15.3 Delete a person

An informational panel establishing the deletion contract: deleting removes the profile, their calendar events, and their meeting history together — nothing orphaned — and recommends **Archive** to keep history without the clutter. *(Production: archive-first is the default and promoted path; hard delete is a separate, confirmed, irreversible cascade that tombstones any "introduced-by" edge so the Insights introduction graph never dangles — → §21 D10.)*

---

## 16. Cross-Cutting Behaviors

- **One event pipeline.** Profile date inputs, calendar-created events, and dated tasks flow into a single normalized stream that powers all four calendar layouts, the digest's week card, and the iCal export. Each event keeps a link back to its origin (section, editor form, or task card) and clicking it returns there. *(Production: this pipeline is derived server-side, and all Date inputs are server-readable per → §21 D8.)*
- **The cadence loop.** Goal per person → last-contact tracking → overdue flag → surfaced simultaneously as the amber dot in the person picker, the amber "Last contact" chip on the profile, the amber pin outline on the map, the "Falling behind" digest card, and the Insights drift list → resolved by logging an interaction anywhere (modal, digest, insights) → clock resets everywhere at once. Snoozing suppresses a nag for a week without logging contact. *(Production: overdue derives from the structured recurring interval vs. last-contact — → §21 D6.)*
- **The sensitivity model.** One flag per section governs: an amber badge, tap-to-reveal on profiles, exclusion from search results and chips, exclusion from digests/briefings, and exclusion from AI processing. One master toggle (Hide sensitive sections) enforces or relaxes the whole model.
- **The capture→recall loop.** Capture is deliberately upstream of structure (no person required); triage (manual or AI-proposed, always user-approved) moves knowledge into sections; recall surfaces (digest, insights, local-time chips, briefing-style context lines) push it back to the user at the right moment.
- **Color language.** Indigo = interactive/primary and "added here" events; pink = profile dates and gift occasions; teal = tasks, cadence goals, success states; amber = overdue and sensitive; red = destructive and recording. Every person has a stable generated avatar color used consistently across all views and the map.
- **Feedback discipline.** Every mutating action responds in place: disabled-until-valid primary buttons, inline "✓ …" confirmations, dimming of completed items, empty states with a next step, and counts in headers ("Inbox · 2 to file", "{n} results", per-list task counts).

---

## 17. Prototype Configuration (design-time props)

The prototype exposes four knobs to whoever embeds it: default profile layout (stacked / cards / tabs), default calendar layout (month / split / agenda), the first view shown on launch (calendar / digest / people / tasks / map / capture / insights), and whether sensitive sections start hidden. These map to the user-level defaults an implementation should offer.

## 18. Prototype Simplifications (notes for implementation)

Faithful to the demo, the following are intentionally shallow. Items tagged **[Resolved → §21]** now carry a production decision from the build-decision grill; items 1 and 12 still need implementation but required no decision (the intended behavior is already specified):

1. **Profile inline editing** — edit mode shows the banner/toggle; actual in-place editing of fields, section renaming, reordering, and removal must be built (the PRD's requirement 2).
2. **Open threads are one shared list** — the same three demo threads appear on every profile's Threads & gifts tab; production threads must be per-person. **[Resolved → §21 D12: threads become dateless tasks, so per-person falls out for free.]**
3. **AI parsing/filing is simulated** — person recognition is a first-name text match; the proposal content and "Fill out with AI" result are canned. Real NLP filing (with the sensitive-section exclusion and mandatory user approval already designed in) is needed. **[Resolved → §21 D9 + D15: fill existing non-sensitive fields only; disambiguate first-name clashes, never guess.]**
4. **Voice transcription is a placeholder** — recording UX exists; the note says "transcript will land here". **[Resolved → §21 D13: deferred for v1 — recorder + placeholder only, no STT, audio not persisted.]**
5. **"Import everything" is simulated** — the file picker and success message exist; actual parsing/merging (contacts, iCal, vCard, duplicate handling) is not implemented. **[Resolved → §21 D11: matched non-destructive merge with preview; homeless vCard fields → a generated "Contact" section.]**
6. **Delete / Archive person** are described in Settings but not executable. **[Resolved → §21 D10: archive-first default; hard delete = confirmed cascade + tombstoned introduction edges.]**
7. **Insights numbers are partly hard-coded** — stat cards, drift percentages, balance bars, and life events use demo values; production should compute them from logs. **[Resolved → §21 D6 + carried rec: compute from interaction logs, no hard-coded stats.]**
8. **Cadence math** — "actual cadence" values are canned for two people; overdue detection should derive from last-contact vs. goal. **[Resolved → §21 D6: structured recurring interval; overdue and actual computed server-side.]**
9. **Reset quirk** — the demo-reset button clears an outdated storage key, so it doesn't actually wipe the current saved state; implementations should reset whatever store they use. **[Resolved → §21 carried rec: reset the real store (Appwrite + IndexedDB), not the stale key.]**
10. **Section-JSON import whitelist** — the importer accepts only the five simple input types (text, tags, bullets, number, date) and downgrades the richer ones (choice, toggle, rating, link, location, recurring) to text, although the builder and export can produce all eleven. Align both ends. **[Resolved → §21 D14: importer accepts all 11 types; unknowns → Text with a warning, malformed skipped (partial success).]**
11. **Nameday support** exists as data (a recurring "Nameday" date input on one demo person), not as a locale-aware nameday engine (PRD P1 item 19). **[Resolved → §21 D16: manual recurring date for v1; locale name→date engine deferred to P1.]**
12. **Timeline is not yet scoped** — the prototype's global Timeline view always lists everyone. The intended behavior (§3.3, §11) is for it to respect the global scope like Events, Tasks, Map, and Capture; this needs wiring.

## 19. Demo Dataset (for orientation)

Eight people across the four default circles: Mira Kovan (Family, Graz — birthday Jul 18, weekly-call goal), Dario Kovan (Family, Berlin — overdue), Lena Marchetti (Close Friends, Milan — the richest profile: likes/dislikes/triggers/habits/hobbies, key dates, coffee-order choice, closeness rating, Instagram link, favourite-café location, gifts, threads), Tomas Rehak (Close Friends, Prague — most overdue, half-marathon date), Priya Nair (Close Friends, Vienna — new job life event, introduced by Lena), Felix Brandt (Work, Vienna — introduced by Nadia), Nadia Osei (Work, London — nameday Jul 25), and Sam Whitaker (New People — no address, so absent from the map; introduced by Priya). The dataset deliberately exercises every feature: overdue states, recurring and one-off dates, all eleven input types, sensitive sections, introductions, gifts, threads, tasks in all three lists, and two pre-seeded capture notes.

---

## 20. Implementation Stack

The prototype is a self-contained client-side demo. The production build targets the following stack.

### 20.1 Framework & hosting

- **Next.js** (App Router) is the application framework — it renders the eleven views as routes/segments and hosts the API routes that broker the LLM and any server-side Appwrite calls. It ships as an **installable PWA**: Web Push powers the digest, IndexedDB powers the offline cache, and WebAuthn/passcode powers the app-lock — → §21 D2, D3, D7.
- **Vercel** is the deployment target. Environment variables (Appwrite endpoint/project, Gemini API key) are configured in the Vercel project settings, not committed to the repo.

### 20.2 Data & backend — Appwrite

**Appwrite** is the backend: database, authentication, and (optionally) storage for avatars/voice notes.

- **Database** — the app's entities become Appwrite collections, each scoped to the owning user:
  - `people` (name, circle, avatar hue, cadence goal, last-contact, overdue, timezone, address + lat/lng, "introduced-by" reference) — *note: `cadenceGoal` is a structured interval (→ §21 D6); there is no email/phone/org field, so vCard imports route those to a generated "Contact" section (→ §21 D11); the user's own timezone lives on the `settings` doc, not here (→ §21 D7)*
  - `circles`
  - `sections` (per-person section instances) and `sectionTemplates` (the reusable library)
  - `events` (one-off calendar events) — profile date inputs and dated tasks are derived server-side, not stored twice (→ §21 D8)
  - `interactions` (the log entries)
  - `tasks` and `taskLists`
  - `gifts` / `giftHistory` — *note: there is no `threads` collection; an open thread is a dateless `task` with a "loose end" flag (→ §21 D12)*
  - `captureNotes` (the inbox)
  - `settings` / digest configuration (one document per user) — *includes the user's own timezone and the digest day/time schedule the cron reads (→ §21 D7); also holds the wrapped encryption key material (→ §21 D5)*
- **Per-user isolation** — every document is owned by its user via Appwrite document-level permissions, so a user only ever reads and writes their own data. This is what makes the PRD's "private-by-default" promise real on the server side.
- The prototype's local-storage persistence (§1.3) is replaced by **server-authoritative Appwrite reads/writes with an IndexedDB offline cache** — a read cache plus an offline write queue that replays on reconnect (last-write-wins on `updatedAt`). Appwrite is the source of truth, not the device (→ §21 D3).

### 20.3 Authentication — Appwrite

A **basic authentication** flow using Appwrite's account API:

- **Email/password sign-up and login** as the baseline. On sign-up, seed the new user's default circles (Family, Close Friends, Work, New People) and the six starter section templates.
- Appwrite manages the session; Next.js middleware (or a server-side session check) gates every view — an unauthenticated visitor is redirected to the login screen, and all data queries run as the logged-in user.
- **Logout** clears the Appwrite session.
- The privacy toggles in §15.1 (app lock, E2E sync) layer on top of this auth; basic email/password is the v1 requirement, biometric app-lock is a client-side enhancement. *(Production: the sensitive-section encryption key is derived from the password via Argon2id and wrapped by a one-time recovery key issued at signup — → §21 D4, D5.)*

### 20.4 LLM — Gemini

The **Gemini API** powers the AI features, called from a Next.js server-side API route (never from the browser) so the **Gemini API key stays server-only**.

- **Capture auto-filing (§10.3)** — Gemini parses an inbox note and proposes a target person + section(s) with a short parse summary. Proposals are returned to the client and **always require the user's explicit approval** before anything is written. *(Production: Gemini may only fill existing non-sensitive fields — never create sections or people; the raw inbox note is sent to Gemini whenever AI is on — → §21 D9, D15.)*
- **Privacy guardrails** — content from **sensitive** sections is never sent to Gemini (§16 sensitivity model), and AI processing runs only while the opt-in "AI processing" setting is on (§15.1, off by default). The Next.js route enforces both server-side.
- Future NL features (the PRD's ask-your-CRM, like/dislike prediction) use the same server-side Gemini route.

---

## 21. Resolved Build Decisions

**These supersede the "as-built" behavior in §1–20 and the open items in §18 wherever they conflict.** §1–20 remain the behavior record; this section is the authoritative production contract and wins on any disagreement. Established as the production build contract; each entry gives the decision, the reason, and the sections it changes. Inline `→ §21 Dn` pointers throughout the document link back here.

### Major

**D1 — This document is a build spec.** The grill's purpose is to make WORKFLOWS.md buildable without guesswork. §1–20 are the behavior record; §21 is the authoritative production contract and wins on conflict.

**D2 — Platform: responsive web + installable PWA.** One Next.js codebase, installable to the home screen. "Face ID / passcode" (§15.1) → WebAuthn platform authenticator or device passcode; the weekly digest (§12) → Web Push; offline persistence (§1.3) → IndexedDB. *Why:* reconciles the phone-centric copy with the Next.js / Vercel / Appwrite stack (§20) without a native app. *Caveat:* iOS delivers Web Push only when the PWA is installed to the home screen.

**D3 — Source of truth: server-authoritative Appwrite + IndexedDB offline cache.** Appwrite holds the canonical data and runs queries; IndexedDB is a read cache plus an offline write queue that replays on reconnect (last-write-wins on `updatedAt`). Resolves §20.2's "if kept". *Why:* Appwrite's document-permission isolation (§20.2) is inherently a server-trust model, so matching the store to it keeps search, insights, and derived events server-side.

**D4 — Encryption: tiered, content-only E2E.** Sensitive-section *content* (text, values, tags, fields) is encrypted client-side; the server stores ciphertext, never indexes it, and never sends it to Gemini. Everything non-sensitive — and, per D8, all dates — stays server-readable. *This replaces the §15.1 "the vendor cannot read your content" claim*, which is false under a server-authoritative model (D3). *Why:* the sensitive carve-out already excludes those sections from search, digests, and AI (§14, §16, §20.4), so it is the natural crypto boundary; it yields a true, defensible privacy claim while keeping server features working. Consequences: §5.4 "tap to reveal" becomes a client-side decryption; §14 search over revealed sensitive content runs client-side.

**D5 — Encryption key: password-KDF + recovery key.** The key is derived from the login password (Argon2id) and wrapped by a one-time recovery key shown at signup. Password reset re-wraps via the recovery key; losing both is unrecoverable by design (the vendor never holds the key). Adds a "save your recovery key" onboarding step.

**D6 — Cadence: structured recurring interval.** The contact goal becomes `{ every: N, unit: days | weeks | months }`, not free text. Overdue = `now − lastContact > interval`; actual cadence = mean gap between logged interactions — both computed server-side from (non-sensitive) interaction timestamps. A one-shot "follow up in 2 weeks" is no longer a cadence; it is a dated **task**. Resolves §18.8; reword §2, §3.5 (new-person default = "every 2 weeks"), §5.2 / §5.5, and §12's "Falling behind".

**D7 — Digest delivery: server cron + Web Push.** A scheduled function evaluates each user's configured day/time in the user's own timezone and pushes the digest, computed from server-readable (non-sensitive) data only; the in-app Digest view (§12) is the always-available fallback. *New data-model field required:* the user's own timezone — the model stores only contacts' timezones today. iOS caveat per D2.

**D8 — Calendar: server-only derivation; dates exempt from encryption.** The merged event stream and the `.ics` / webcal feed are derived server-side. To make that possible, Date and Recurring inputs are **not** encrypted even inside a sensitive section — only that section's other content is (this narrows D4). The exemption is disclosed on the privacy page (copy below). *Residual, accepted:* the title + date of an otherwise-sensitive event is visible to the vendor; a user who needs even the title private must name it blandly. §7.4's one-time download is upgraded to a subscribable `webcal` feed behind an unguessable, revocable token (not `/calendar/{userId}.ics`).

> **Why your dates aren't end-to-end encrypted.** Your calendar, reminders, birthday/nameday feed, the weekly digest, and the subscribable calendar feed are computed on our server. For those to work, the dates themselves and their titles (e.g. "Mira — Birthday") are stored server-readable — even inside a section you've marked sensitive. What stays encrypted is the rest of that sensitive section: its notes, values, tags, and fields.

**D9 — AI filing: fill existing fields only.** Gemini may only propose values for existing, non-sensitive sections/fields on a recognized existing person — never create sections or people, never target sensitive sections. An unknown name → the note stays unmatched in the inbox. The raw inbox note is sent to Gemini whenever "AI processing" is on; the privacy copy must state this. Resolves §18.3.

**D10 — Person removal: archive-first.** Archive (soft-delete) is the default and the promoted path — hides the person everywhere active, keeps history and edges. Hard delete is a separate, confirmed, irreversible cascade (sections, interactions, tasks, one-off events, gifts, matched capture notes) that tombstones any `introduced-by` edge → "introduced by a removed contact", so the Insights introduction graph (§13) never dangles. Wires §15.3; resolves §18.6.

**D11 — Import: matched non-destructive merge.** Match incoming to existing by name + birthday (plus vCard email/phone when present); show a create / merge / skip preview; fill only empty fields, flag conflicts, never overwrite silently. vCard fields with no schema home (email, phone, org) land in an auto-generated "Contact" section rather than widening the person schema. Resolves §18.5.

### Minor

**D12 — Threads are dateless tasks.** Drop the separate `threads` collection (§20.2). An open thread is a `task` with a "loose end" flag (no due date, no board list); the profile "Open threads" card (§5.6) and the digest "Still open" card (§12.2) are filtered task queries. Fixes §18.2 — per-person falls out for free.

**D13 — Voice transcription deferred (v1).** Keep the §10.2 recorder UI and the placeholder transcript; build no STT (no Gemini audio, no on-device, no cloud). v1 does not persist the audio blob. Confirms §18.4 as out of scope for v1.

**D14 — Section-JSON import accepts all 11 types, forgivingly.** Align the importer to the builder / export (§6.2): accept all eleven input types. Unknown type → coerce to Text with a warning; malformed definition → skip with a per-item warning while valid ones import (partial success). Resolves §18.10.

**D15 — Duplicate first name → disambiguate, never guess.** When a captured note matches two or more people by first name, the proposal shows a "which one?" picker with nothing pre-selected; nothing files until the user picks (§10.1 / §10.3).

**D16 — Nameday: manual for v1.** "Nameday" stays a user-entered recurring date fed by the normal date pipeline; the locale-aware name→date engine is deferred to P1 (the person's Country field is the future hook). Confirms §18.11's P1 ranking.

### Carried recommendations (not separately grilled)

- **Insights numbers (§18.7):** compute from logs — falls out of D6 plus interaction data; no hard-coded stats in production.
- **Reset-demo (§18.9):** reset the real store (Appwrite + IndexedDB), not the stale key.

