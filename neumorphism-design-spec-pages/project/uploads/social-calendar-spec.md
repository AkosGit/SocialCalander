# Social Calendar — Product Spec (PRD)

**Source:** handwritten notes + UI sketches, `social calander.pdf` (4 pages)
**Status:** Draft v1 — derived from notes; open questions below need answers before build
**Date:** 2026-07-12

---

## Problem Statement

People who care about their relationships have no good place to keep what they know about the people in their lives — birthdays, likes and dislikes, triggers, habits, where they live, when they last met. This knowledge lives scattered across memory, chat threads, and generic notes apps, so birthdays get missed, friendships silently decay from lack of contact, and details that would make interactions more thoughtful get forgotten. Generic contact apps store phone numbers, not relationships; generic calendars store events, not people.

Social Calendar is a **personal relationship manager**: a private database of people with fully customizable profile sections, connected to a calendar that tracks life events and nudges the user to keep in touch at the cadence they choose. The database is the foundation; the durable value comes from two loops the app must own — **frictionless capture** (getting knowledge in without it feeling like homework) and **timely recall** (surfacing the right detail at the moment it matters). A relationship database that the user has to remember to open loses to their own memory; the product has to come to them.

## Goals

1. **Single source of truth for people knowledge** — a user can capture any fact about a person (structured or free-form) and find it again in under 10 seconds via search.
2. **Never miss a life event** — 100% of dates attached to a person (birthdays, anniversaries, life events) automatically appear in the calendar with reminders.
3. **Keep relationships warm** — users can set a contact cadence per person ("meet weekly", "message monthly") and see at a glance who is overdue.
4. **Flexible without being empty** — ship predefined section templates (Likes, Dislikes, Triggers, Personal Info, Habits, Hobbies) so a new user gets value immediately, while power users can define their own sections and categories.
5. **See your social world spatially** — every person with an address can be shown as a dot on a map view.
6. **Capture in seconds, recall at the right moment** — a user can jot a fact from anywhere in one action, and the app proactively surfaces the relevant detail before a meeting and in a weekly digest, rather than waiting to be opened.
7. **Earn trust with private-by-default handling** — because the app stores sensitive information about people who never consented to being in a database, privacy is a headline feature, not a setting.

## Non-Goals

- **Not a messaging app.** The app reminds the user to reach out; it does not send messages or integrate with chat platforms in v1. (Integration is a large surface; reminders deliver most of the value.)
- **Not a shared/team CRM.** Single-user, private data only in v1. No collaboration, no shared contact records. (Multi-user adds auth, permissions, and sync complexity that doesn't serve the core problem.)
- **Not a social network.** No profiles visible to the people being tracked, no invitations, no feeds. The subjects of the notes never interact with the app.
- **No automatic data import/enrichment** (scraping social media, syncing phone contacts) in v1. Manual entry keeps scope tight and avoids a swamp of privacy and API problems.
- **No like/dislike prediction in v1.** The notes call for predicting likes and dislikes — this is explicitly deferred to a future phase (P2) until there is enough structured data to predict from.

**Permanent anti-goals** (not "later" — deliberately never, because they flip the product's character):
- **No scheduling/booking links.** Rebuilds a commodity tool (Calendly et al.) and isn't the job.
- **No in-app messaging or send-on-your-behalf.** The app nudges *you* to reach out; it never becomes the channel. Deep-linking out to a messaging app (P2) is the ceiling.
- **No social feed or anything visible to the people being tracked.** The subjects never see the data or interact with the app.
- **No automated scraping/enrichment of people's social media.** This is the line between "thoughtfulness aid" and "creepy dossier." Manual contacts/calendar *import of the user's own data* (see P1) is fine; harvesting third parties' public profiles is not.

## User Personas

- **The Keeper** — has a large circle of family and friends, wants to remember details and important dates.
- **The Reconnector** — cares about not letting friendships lapse; wants cadence goals and "overdue" visibility.
- **The Networker** — meets many new people, needs fast capture after events and a briefing before the next encounter.
- **The Privacy-conscious user** — will only trust the app with sensitive notes (triggers, health, addresses) if handling is demonstrably private.

## User Stories

Ordered by priority.

**People & profiles**
- As a user, I want to create a person with basic info (name, birthday, address, country, age) so that every contact has a consistent core record.
- As a user, I want to add predefined sections (Likes, Dislikes, Triggers, Personal Info, Habits, Hobbies) to a person so that I can capture common relationship knowledge without setup.
- As a user, I want to define my own sections with a title and a content area composed of input blocks (rich text, tags, dropdown, multi-choice, date, time, address) so that I can track anything that matters to me.
- As a user, I want dates inside a person's profile (like birthdays) to automatically become calendar events so that I never have to enter anything twice.

**Categorization & navigation**
- As a user, I want to group people by relation (Family, Close Friends, …) and define my own categories so that my sidebar reflects how I actually think about my circle.
- As a user, I want my categories to render as a collapsible hierarchical tree with avatars so that I can navigate to any person in a couple of clicks.

**Calendar & meetings**
- As a user, I want to log when I met someone so that I have a history of our contact.
- As a user, I want each meeting-log entry to hold notes on what we talked about so that the app becomes a journal, not just a database.
- As a user, I want to set a recurring goal per person ("meet weekly", "message every two weeks") so that the app reminds me to stay in touch.
- As a user, I want to log different interaction types (in-person, call, video, message, letter, gift) so that "keeping in touch" counts however I actually did it.
- As a user, I want to see how frequently I actually meet someone versus my goal so that I can spot relationships that are drifting.
- As a user, I want a dedicated calendar view of all birthdays, life events, and planned meetings so that I can plan my social time in one place.

**Capture**
- As a user, I want to jot a quick note ("Eva got a new job, hates cilantro") from anywhere in one action and triage it into the right person/section later, so that capturing never requires navigation.
- As a user, I want the app to parse a quick note and propose which person and section it belongs to, so that filing is one tap of approval.
- As a user, I want to dictate a voice note after seeing someone and have it transcribed and filed, so that I can brain-dump while walking home.

**Recall & engagement**
- As a user, I want a briefing card before a planned meeting (last conversation, open threads, kids' names, triggers, time since last contact) so that I show up thoughtful.
- As a user, I want to track open threads and promises ("I said I'd send Beno that book") attached to a person and surfaced when relevant, so that I follow through.
- As a user, I want a weekly digest (upcoming birthdays and namedays, who's overdue, recent life events) so that the app reaches me instead of waiting to be opened.
- As a user, I want nameday reminders alongside birthdays so that I honor a locally important date international apps miss.
- As a user, I want gift ideas and a gift history per person so that I don't repeat a present and always have an idea ready.
- As a user, I want a travel mode ("I'm in Vienna next week → who lives there and who's overdue") so that the map data becomes a reason to reconnect.

**Insight**
- As a user, I want a relationship-health dashboard (overdue list, per-person frequency trend, balance across circles) so that I can see which relationships are drifting.
- As a user, I want the app to suggest a sensible contact cadence from my observed history so that I don't have to guess a number.
- As a user, I want a year-in-review (most-seen people, new people met, streaks) so that the logging habit feels rewarded.
- As a user, I want to ask my database in natural language ("who could I invite to a jazz concert who gets along with Akash?") so that I can act on knowledge I couldn't manually cross-reference.

**Relationships between people**
- As a user, I want to link people to each other (partner-of, child-of, introduced-by, knows) so that I can model households and remember how I know someone.

**Privacy & trust**
- As a user, I want to lock the app behind Face ID / device auth so that a glance at my phone doesn't expose my notes.
- As a user, I want sensitive sections (e.g. Triggers) hidden behind an extra tap so that they aren't shoulder-surfed.
- As a user, I want my data stored locally with end-to-end-encrypted sync so that no one — including the vendor — can read it.
- As a user, I want a full data export so that I'm never locked in.
- As a user, I want any AI processing of sensitive sections to be opt-in so that private notes aren't sent to a cloud model without my say-so.

**Search & discovery**
- As a user, I want free-text search across all people and section content, filterable by section and tags, so that I can answer "who was it that loves jazz?" instantly.
- As a user, I want a map view with a dot for each person at their address (with a list-view toggle) so that I can see who lives near me or near a place I'm travelling to.

**Sharing & portability**
- As a user, I want to export and import section templates as JSON so that useful section designs can be shared and reused.
- As a user, I want to import my phone contacts and calendar so that I don't have to enter 50 people by hand.

**Edge cases**
- As a user, I want a person with no address to simply not appear on the map (no error) so that partial data never blocks me.
- As a user, I want to delete a person and have their events and meeting history removed with them so that my data stays consistent.

## Requirements

### P0 — Must-Have (v1 cannot ship without these)

**1. Person records with a default Basic Info section**
Every person automatically gets a non-removable default section containing the basic properties everyone must have (marked "default" in red in the notes): name (required), birthday, address, country, age (derived from birthday when present). The UI sketches additionally show an avatar per person (sidebar tree and profile header), so include an optional avatar/photo.
- [ ] Creating a person requires only a name; all other fields optional
- [ ] Default section cannot be deleted; its fields are editable
- [ ] Age auto-computes from birthday when birthday is set
- [ ] Person can have an avatar, shown in sidebar and profile header

**2. Custom sections**
A section consists of a **title** and a **content area**. Per the notes' diagram, the content area can contain multiple input blocks of these types: rich-text editor, tags, dropdown (user-defined options), multi-choice input, address, time. Dates are not a separate block — a date can be **attached** to section content (see requirement 4).
- [ ] User can add/rename/reorder/delete sections on any person
- [ ] A section supports multiple blocks of mixed types
- [ ] Dropdown and multi-choice options are user-definable per block
- [ ] Sections are collapsible in the profile view (per the UI sketch)

**3. Predefined section templates**
Ship with templates: **Likes, Dislikes, Triggers, Personal Info, Habits, Hobbies**.
- [ ] User can attach any template to a person in one action
- [ ] Templates are editable after attaching (they are starting points, not locked schemas)

**4. Dates attach to sections and feed the calendar**
Per the notes, "a date can be attached to these (like birthdays) and calendar events": any section entry can carry an attached date, and those dates generate calendar events, recurring annually where appropriate.
- Given a person has a birthday set, when the user opens the calendar view, then the birthday appears as a recurring yearly event linked to the person.
- [ ] Any section entry (not just Basic Info fields) can have a date attached, and it appears in the calendar

**5. People categorization + hierarchical sidebar**
- Relation categories (Family, Friends, …) — predefined set plus user-definable categories of the form *key: list of values* that render as a hierarchical tree.
- [ ] Sidebar shows collapsible category groups with person entries and avatars (per sketch: Family → Eva, Vera; Close Friends → Akash, Beno)
- [ ] A person can belong to a category; uncategorized people appear in a default group
- [ ] User can create, rename, and delete categories; deleting a category never deletes its people

**6. Meeting log + recurring contact goals**
Each log entry carries an interaction **type** and a free-text **notes** field ("what we talked about") — the notes field is what turns the app from a database into a journal and feeds the pre-meeting briefing card and weekly digest (both P1), so it is P0, not an afterthought.
- [ ] User can log an interaction with [person]: date, type (in-person, call, video, message, letter, gift; extensible), and notes
- [ ] User can set a recurrence goal per person: contact every N days/weeks/months
- [ ] Any logged interaction type satisfies the cadence goal (resolves Open Question 3: cadence is by generic "contact", with type recorded per entry)
- [ ] Calendar view shows upcoming/overdue contact goals

**7. Privacy & trust foundation**
Storing triggers, habits, and addresses about non-consenting third parties makes privacy a P0 feature and the answer to blocking Open Question 2. These decisions are architectural — retrofitting encryption or a sensitivity model later is a rewrite.
- [ ] App lock via device biometric / passcode
- [ ] Local-first storage; if sync is offered, it is end-to-end encrypted (vendor cannot read content)
- [ ] Per-section "sensitive" flag; sensitive sections require an extra tap to reveal and are excluded from at-a-glance surfaces
- [ ] Full data export (human-readable + re-importable) at any time
- [ ] No sensitive-section content leaves the device for AI processing without explicit per-feature opt-in

**8. Search**
- [ ] Free-text search across person names and all section content
- [ ] Filter by section type and by tags
- [ ] Search accessible from the sidebar (per sketch) with results navigating to the person

**9. Views: People view + Calendar view**
- [ ] People view: sidebar tree + person profile panel (avatar, name, collapsible sections) — matches sketch page 3
- [ ] Dedicated calendar view: birthdays, life events, meetings, contact-goal reminders

### P1 — Nice-to-Have (fast follow)

*From the source notes:*

**10. Map view** — dedicated map with a dot per person at their address; clicking a dot opens the person; toggle between map and list view; search + filters bar on top (matches sketch page 4). People without addresses are simply omitted.

**11. Dedicated events & meetings view** — chronological feed of past meetings and upcoming events, separate from the calendar grid.

**12. Meeting-frequency monitoring** — per-person stat of actual contact frequency vs. goal ("you meet Akash ~every 3 weeks; goal is weekly"), with an "overdue" indicator in the sidebar.

**13. Section template export/import as JSON** — export any section definition to JSON; import a JSON template shared by others.

**14. Life events beyond birthdays** — first-class event types (moved city, new job, had a baby) attachable to a person and shown on their timeline.

*Capture loop (highest retention leverage — a personal CRM dies when entry feels like homework):*

**15. Quick-capture inbox** — capture a free-text note from anywhere (global shortcut, share sheet, widget) into an inbox, triaged into a person/section later. No navigation required at capture time.
- [ ] Note can be captured and saved in one action without choosing a person first
- [ ] Inbox lists untriaged notes; user can file each into a person + section

**16. AI auto-filing** — parse an inbox note and propose the target person and section(s) as an approvable edit ("Eva → Personal Info: new job; Dislikes: cilantro"). Subject to the sensitive-content opt-in in req 7. This is the practical, present-tense version of the notes' "predict likes and dislikes."
- [ ] Proposed filing is always user-confirmed, never auto-applied silently
- [ ] User can correct the target and the app respects the correction

**17. Voice-note capture** — dictate a note; transcribe and drop it into the capture inbox for filing.

*Recall loop (bring the app to the user):*

**18. Pre-meeting briefing card** — for an upcoming planned meeting, assemble a card: last-conversation notes, open threads, key facts (e.g. kids' names), triggers to avoid, time since last contact.
- [ ] Briefing available from the calendar entry and as a pre-meeting notification
- [ ] Triggers/sensitive items respect the sensitivity flag from req 7

**19. Namedays** — nameday reminders alongside birthdays, from a name→date table (locale-aware; ships with at least a Hungarian nameday table given the source context). Appears in calendar and digest.

**20. Weekly digest** — a single scheduled notification/summary: upcoming birthdays and namedays, who's overdue on cadence, recent life events. This is the delivery channel that makes P0 cadence goals actually land.

**21. Open threads / promises** — track a to-do tied to a person ("send Beno the book link"); surfaced in that person's briefing card and in the digest until marked done.

**22. Gift ideas + gift history** — capture gift ideas per person (auto-suggested from Likes/Dislikes) and record gifts given with dates, so presents aren't repeated.

**23. Travel mode** — enter a location/date range; surface people who live there (reusing map/address data) and who's overdue, to prompt reconnection while travelling.

**24. Contacts & calendar import + duplicate merge** — one-time import of the user's own phone contacts and calendar to seed people and dates. This is the manual-entry cliff; treat as the first thing to revisit after v1. (Distinct from the third-party scraping anti-goal — this is the user's own data.)
- [ ] Import maps contacts → people (name, birthday, address) and calendar → dated events
- [ ] Duplicate detection surfaces likely-same people and offers a merge that preserves both records' sections and history

**25. Archive instead of delete** — archive a drifted-away person to remove them from the tree while preserving their history; complements the P0 hard-delete.

### P2 — Future Considerations (design for, don't build)

**26. Person-to-person relationships** — typed links between people (partner-of, child-of, introduced-by, knows). Enables households (shared address updates), "how do I know this person," and a future graph view. **Decide the data model in Phase 1** even though the UI is later — retrofitting relations into a flat people table is painful.

**27. Relationship-health dashboard** — overdue list, per-person frequency trend, and balance across circles. The grown-up form of the notes' "monitor how frequently you meet them."

**28. Cadence suggestions** — propose a per-person contact cadence from observed history and flag decay, instead of the user hand-setting a number.

**29. Year in review** — most-seen people, new people met this year, streaks. Cheap, rewards the logging habit.

**30. Ask-your-CRM (natural-language query)** — "Who could I invite to a jazz concert who gets along with Akash?" over sections, likes, and relations. High wow-factor; only worthwhile once capture volume is real, and gated by the req 7 sensitive-content opt-in.

**31. Predict likes and dislikes** — suggest probable likes/dislikes from existing structured data. Requires enough tagged data; keep section data structured (tags, multi-choice) so this remains possible. (Note: AI auto-filing in req 16 delivers much of this value earlier.)

**32. Community template gallery** — a shared library of premade sections (the notes' "users can share premade sections"), beyond raw JSON file exchange.

**33. Messaging/calendar integrations** — sync contact goals into the OS calendar, or deep-link into messaging apps from a reminder (deep-link only — see in-app-messaging anti-goal).

## UI Reference (from sketches)

Both sketch pages carry a highlighted **"UI"** label.

- **Page 3:** two-pane desktop layout. Left: search field + hierarchical category tree (Family → Eva, Vera; Close Friends → Akash, Beno) with avatars. Right: person profile — large avatar, name ("Akash"), collapsible sections with expand/collapse chevrons: Basic Info (expanded), Habits, Likes, Dislikes, Hobbies (shown expanded with bullet items), plus room for further sections below.
- **Page 4:** same left sidebar; right pane shows a Search bar with a **Filters** row beneath it, and a body area labeled "map here with dots for people" / "or list view here" (toggleable).

## Success Metrics

**Leading (first 30 days)**
- Activation: ≥70% of new users create ≥3 people and attach ≥1 non-default section
- Data depth: median of ≥2 sections per person among active users
- Search success: ≥80% of searches end in opening a person (proxy for "found what I looked for")
- Capture friction: median time from opening capture to a saved note < 15s; ≥50% of active users capture ≥1 note/week via quick-capture
- Recall reach: ≥40% of weekly digests / briefing cards are opened (the app successfully coming to the user, not waiting to be opened)

**Lagging (90 days)**
- Retention: ≥40% of activated users return weekly (the product only works if it's consulted habitually)
- Contact goals: ≥50% of users with goals log at least one interaction per week
- Missed events: users with birthdays entered report (or telemetry shows) reminder views before the date for ≥90% of birthdays
- Follow-through: ≥50% of open threads are marked done rather than abandoned
- Trust: privacy features (app lock, E2E sync) enabled by ≥60% of users, as a signal that the trust promise is landing

Measurement method, tooling, and exact thresholds to be confirmed once platform is chosen (see Open Questions).

## Open Questions

**Blocking (answer before build)**
1. **Platform** — desktop web, mobile, or both? The sketches imply a wide two-pane desktop layout, but the two highest-value loops (quick capture and nudges/digest) live on the phone. A likely answer is desktop for rich editing + mobile for capture and recall. *(Owner: product)*
2. **Data storage & privacy** — local-only or cloud-synced? Now scoped by req 7 (Privacy & trust foundation): local-first with optional end-to-end-encrypted sync. Remaining decision is whether v1 ships sync at all or local-only first. Drives GDPR posture. *(Owner: product + legal)*
3. ~~**"Meet weekly or message"** — distinct goal types or one generic goal?~~ **Resolved** in req 6: a single generic "contact" cadence goal, with interaction *type* recorded per logged entry; any type satisfies the goal. *(Owner: product)*
8. **AI processing location** — do capture auto-filing (req 16) and ask-your-CRM (req 30) run on-device or via a cloud model? Interacts directly with the req 7 privacy promise and the sensitive-content opt-in. *(Owner: product + engineering)*

**Non-blocking (resolve during implementation)**
4. Map provider and geocoding source for address → pin. *(Owner: engineering)*
5. Does "share premade sections" in v1 mean JSON file export only (assumed here, P1), or an in-app sharing mechanism (deferred to P2)? *(Owner: product)*
6. Notes mention section content "can be exported as JSON" — does full person/vault export belong in v1? *(Owner: product)*
7. The margin note "also give predefined ones" (arrow + brace at the input-type list) reads either as "ship predefined input types" or "ship predefined sections". Both are already in scope (requirements 2 and 3), so this only matters if something narrower was meant. *(Owner: author of the notes)*

## Timeline Considerations

No hard deadlines in the source document. Suggested phasing:

- **Phase 1 (v1):** P0 items 1–9 — people, sections, categories, calendar, meeting log (with notes + types), privacy foundation, search, two core views.
- **Phase 2a (retention loops):** capture + recall — quick-capture inbox (15), weekly digest (20), briefing card (18), open threads (21), namedays (19). These deliver the most retention per unit effort and should lead the P1 wave, ahead of the source-notes P1 items.
- **Phase 2b (source-notes P1):** map view (10), events/meetings view (11), frequency monitoring (12), JSON templates (13), life events (14), contacts/calendar import (24), archive (25), gift ideas (22), travel mode (23), voice capture (17), AI auto-filing (16).
- **Phase 3 (P2):** relationships graph (26), health dashboard (27), cadence suggestions (28), year in review (29), ask-your-CRM (30), prediction (31), template gallery (32), integrations (33).

Dependency notes:
- Map view (10) and travel mode (23) depend on the address block type (P0 req 2) storing geocodable data — decide the address format in Phase 1 so later phases don't require a migration.
- Privacy foundation (7) — encryption and the per-section sensitivity model are architectural; they must land in Phase 1, not be retrofitted.
- Person-to-person relationships (26) is Phase 3 UI but a **Phase 1 data-model decision** — the people schema should allow typed inter-person links from the start.
- Meeting notes + interaction types (6) must exist before the briefing card (18) and digest (20) have anything to show.

---

## Appendix — Transcription of the source notes

Verified against high-resolution renders of the handwriting (the PDF's embedded OCR layer is unusable).

**Page 1 — heading "Specification":**
- Calendar events
  - track birthdays, life events
  - recurring events, like "I want to meet the person" — meet weekly, or message
- Track when did you meet someone
- User-defined sections → a section can contain multiple inputs
  - consists of: title, content area
  - diagram: content area → text editor, tags, dropdown, multi-choice input, address, time
  - margin note with arrow + brace at the input list: "also give predefined ones" (see Open Question 7)
  - side note with arrow to the diagram: "date can be attached to these (like birthdays) and calendar events"
  - users can share premade sections (can be exported as JSON)
  - categories can be: likes, dislikes, triggers, personal info, habits
- Define basic properties that everyone has to have (from the section): like address, birthday, name, country, age — these five are underlined in red with the annotation **"default"** (in red ink)
- Location associated with people can be shown on map view
- Search based on sections, free-text search or tags
- Predict likes and dislikes
- Monitor how frequently you meet the[m]
- Define categories of people

**Page 2:**
- Categorize people:
  - relation: friends, family — with an arrow marking relation as **user-definable**
  - user-definable format *key: list item 1, list item 2* → "turn into a hierarchical view" (confirmed by the sidebar tree in the sketches)
- **Views:** dedicated events and meeting view; dedicated map view; dedicated calendar view

**Pages 3–4:** UI wireframes, both labeled "UI" — described in **UI Reference** above. (The "habits" category is corroborated by the "HABBITS" section header in the page-3 sketch.)
