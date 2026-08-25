# Milestone 11 — Weekly digest (view + config) — Design

**Date:** 2026-07-31
**Roadmap:** `docs/superpowers/plans/2026-07-23-social-calendar-v1.md` §"Milestone 11"
**Spec:** `WORKFLOWS.md` §12 (Digest view) / §12.1 (delivery config) / §12.2 (the four cards),
§13 (Insights — shares two actions, M12), §15.1 (privacy toggles), §16 (cross-cutting: the
sensitivity model, the cadence loop), §21 **D4** (tiered E2E) / **D6** (structured cadence) /
**D7** (digest delivery) / **D8** (dates exempt from encryption) / **D12** (threads are dateless tasks)
**Prototype:** `neumorphism-design-spec-pages/project/Social Calendar.dc.html` L914-990 (the view),
L1868-1902 (the derivations), L1550-1556 (`threadRows`)
**Branch:** `build/social-calendar-m11` — base `467b20e` (main HEAD after the M10 merge)

---

## Goal

Build the in-app Digest: a live preview of the weekly notification, with its delivery config
(day / time / four section toggles) persisted on `settings`, and four cards computed from real
stored data.

M11's point is **the preview is the notification**. Every rule below follows from that one
sentence: a card may not show something the delivered digest could not carry, and a card may not
be empty-by-construction, because a preview of nothing is not a preview.

## What M11 builds on (existing interfaces — do NOT re-create)

- `src/domain/cadence.ts` — `isOverdue`, `intervalToDays`, `formatCadenceGoal`, `formatLastContact`.
  **The one owner of every cadence computation**; M11 extracts from it (D-M11-11), never
  re-derives beside it.
- `src/domain/events.ts` — `collect` (**THE SEAM**: the one merge of the three event sources),
  `evDate` (recurring roll-forward), `isoLocalDate`, `localDateFromISO`. Do not write a second
  date parser or a second roll-forward.
- `src/domain/tasks.ts` — `openThreads(tasks, personId)`, `nextOrder`.
- `src/domain/scope.ts` — `firstName`. (`scopeIds` is deliberately **not** used — see D-M11-3.)
- `src/data/sensitivity.ts` — `SensitiveContentGateway.readableContentFor('digest', …)` is
  **already the named `'digest'` surface** and is gated at 100 %. Do not write a second
  sensitivity predicate. M11 changes this arm's *body* (D-M11-1) and nothing else about it.
- `app/(app)/actions.ts` — `withSession` (Rule #8), **`saveLog`** (D-M11-6), **`updateTask`**
  (D-M11-10), `getTasksData`/`getMapData` as the multi-collection loader precedent.
- `src/state/refreshStore.ts` — `bumpLog()` / `logNonce`, M4's cross-surface refresh signal.
- `src/ui/` — `NeuButton`, `NeuSurface`, `Chip`, `EmptyState`, `Avatar`.

---

## KEY CONTRACT DECISIONS

### D-M11-1 — The `'digest'` surface's sensitivity exclusion is UNCONDITIONAL (discharges M10 residual M10-T1-N6)

M10 changed `readableContentFor`'s `'ai'` arm from `section.sensitive && settings.hideSensitive`
to `section.sensitive` alone, and recorded that `'search'` and `'digest'` carry the same
conditional shape and "deserve the same scrutiny under D4 — that is M11's and M13's call". This
is M11's call, and it is required to be made explicitly rather than inherited.

**Ruling: for `surface === 'digest'`, sensitivity alone decides. `hideSensitive` is not
consulted.**

```ts
if (surface === 'profile') return SensitiveContentGateway.isHidden(section, settings, revealed) ? null : content
if (surface === 'ai')      return section.sensitive ? null : content   // D9/D4  — never conditional
if (surface === 'digest')  return section.sensitive ? null : content   // D7/D4  — never conditional
return section.sensitive && settings.hideSensitive ? null : content    // 'search' — M13's call
```

**Three independent reasons, any one of which is sufficient.**

1. **D7 is decisive on its own, and does not depend on the encryption model at all.** "A scheduled
   function evaluates each user's configured day/time … and pushes the digest, **computed from
   server-readable (non-sensitive) data only**; the in-app Digest view (§12) is the always-available
   fallback." The delivered notification therefore *cannot* contain sensitive content under any
   setting. §12's own framing of this view is "A live preview of the weekly notification … this is
   what lands as one notification." A preview that shows more than the notification can carry is
   not a preview; it is a different document wearing the same title. Turning off a **display**
   toggle cannot change what a server cron is able to compute.

2. **D4 is independently decisive under the end state.** Sensitive-section content is encrypted
   client-side and the server stores ciphertext, so `hideSensitive: false` *cannot* make it
   server-readable. This is the same argument D-M10-11 made for `'ai'`, and it lands identically
   here — with the difference that for AI the concern was exfiltration to a vendor, and here it is
   that the server simply has nothing to read.

3. **§16 states the exclusion as a property of the flag, not of the toggle:** "One flag per section
   governs: an amber badge, tap-to-reveal on profiles, exclusion from search results and chips,
   **exclusion from digests/briefings**, and exclusion from AI processing."

**The text that supports the old shape, named so it is not re-derived as a finding.** §15.1's
toggle copy — and the prototype's own settings row (L2284) — reads "Hide sensitive sections:
Triggers and flagged sections need an extra tap, **and stay out of search, briefings, and
digests**", which does bind digest exclusion to the master toggle. So does §16's "One master toggle
… enforces or relaxes the whole model." This is exactly the conflict D-M10-11 resolved, and it
resolves the same way: **§21 D1 makes §21 win on conflict**, and D7 is §21.

**The counter-argument that is genuinely strong, and why it loses.** Unlike AI, the digest *view*
is the user's own screen, and D4 explicitly contemplates a client-side surface decrypting sensitive
content when the user asks for it ("§14 search over revealed sensitive content runs client-side").
A user who turns off "Hide sensitive sections" is saying "stop hiding my own notes from me." That
argument would win for a *pull* surface. It loses here because the digest is not a pull surface: it
is a preview of a **push** artifact, and its whole value is fidelity to what will be pushed. The
right place to honour that user intent is §14's search (M13's call), not here.

**Reach.** M11 changes the `'digest'` arm only. `'search'` keeps the conditional shape; **M13 owes
the same ruling** and the residual is carried forward unchanged.

**Test consequence, and it is the same trap D-M10-11 named.** An unconditional rule cannot be
proved by a suite that only ever runs one `hideSensitive` value. Every sensitivity assertion that
reaches the digest — in `sensitivity.test.ts` **and** in `digest.test.ts` — must run **both**
values and assert the same outcome. An `it.each([true, false])` over the settings value is the
shape; a single shared `SETTINGS` const is the defect.

### D-M11-2 — D8's date exemption does NOT put sensitive dates in the digest

This is the one clause in §21 that reads against D-M11-1, so it is ruled here rather than
discovered in review.

D8 exempts Date and Recurring inputs from encryption **even inside a sensitive section**, and its
own disclosure copy names the digest among the surfaces that motivates the exemption: "Your
calendar, reminders, birthday/nameday feed, **the weekly digest**, and the subscribable calendar
feed are computed on our server. For those to work, the dates themselves and their titles (e.g.
'Mira — Birthday') are stored server-readable — even inside a section you've marked sensitive."

**Ruling: the 🎂 Dates card excludes every date whose owning section is sensitive, unconditionally.**

- **D8 establishes readability, not display.** It makes sensitive-section dates *available* to the
  server. Availability is necessary for the calendar and the `.ics` feed — which genuinely do
  render them today (`events.ts`'s `collect` applies no sensitivity filter, correctly) — but it is
  not an instruction to display them everywhere they are readable. Nothing in D8 is defeated by the
  digest declining to show them; the calendar and the feed still work.
- **The digest is the one surface where the harm is concrete.** It lands on a lock screen. "Sat Aug
  2 — Priya — Specialist appointment" pushed to a lock screen is precisely what the sensitivity
  flag exists to prevent, and it is why §16 singles out *digests/briefings* while saying nothing
  about the calendar.
- **The pull/push line explains the whole model in one sentence, and it is the line M11 adopts:**
  the calendar is a screen the user opens; the digest is a notification that arrives. §16's list of
  excluded surfaces is exactly the derived-and-pushed ones.
- **It is the reversible choice.** Excluding can be widened later, with disclosure, by M14 or M16.
  Including cannot be un-pushed.
- **It keeps ONE rule for the whole digest.** Every card asks `readableContentFor('digest', …)`.
  "All cards exclude sensitive content, except the dates card, which includes it because of the
  encryption model" is a second convention, and a second convention on a cross-cutting rule is the
  shape this project has been repeatedly punished for.

The consequence is deliberate and must be **visible in the demo**, not merely unit-tested: the seed
carries a dated **sensitive** section whose date lands inside the digest's window, so the same date
appears on the Calendar and is absent from the Digest (Reachability step 6). That contrast is the
proof this ruling is real.

### D-M11-3 — The digest is scope-independent

Every other view in this app is scope-aware. The digest is not: it always covers **everyone**, and
the ScopeBar's selection has no effect on it.

The prototype settles this in code — `collect(() => true)` passes a predicate that admits every
person, where every other prototype view passes the real scope test — and §12 never mentions scope.
The reason it is right: the weekly digest is a single notification about the user's whole life,
delivered by a cron (D7) that has no UI and therefore no scope at all. A scope-filtered preview
would diverge from the artifact it previews the moment the user pinned a person, which is exactly
the failure D-M11-1 exists to prevent.

Concretely: `weekDates` is fed `collect(input, EVERYONE)`, and `fallingBehind` / `lifeEvents` /
`stillOpen` take the full collections. **`scopeIds` is never called in `digest.ts`**, and the page
does **not** subscribe to `scopeStore`. This is a deviation from the M6/M8 page template and is
stated here so a reviewer does not read its absence as an omission.

### D-M11-4 — The digest config lives on `settings`: four booleans, day and time; `userTimezone` is READ, never written by M11

`SettingsDoc` gains four booleans mirroring the prototype's `digestCfg` (L1219,
`{ week, overdue, life, threads }`):

```ts
digestDates: boolean     // 🎂 Dates
digestOverdue: boolean   // ⏳ Falling behind
digestLife: boolean      // ✦ Life events
digestThreads: boolean   // ◷ Open threads
```

Four booleans rather than one JSON blob: `settings` already stores four booleans as four
attributes, the toggles are a fixed closed set, and a typed field per card means a card whose
toggle is missing is a compile error rather than a silent `undefined`.

`digestDay` (string), `digestTime` (string) and `userTimezone` (string) **already exist** on
`SettingsDoc` and are **already provisioned** by `scripts/setup-appwrite.ts` (L99-104) — M0 put them
there. Only the four booleans are new attributes.

**`SettingsPatch` widens to exactly what M11 writes**, continuing M9's narrowing discipline
(`SettingsPatch` is currently `Partial<Pick<SettingsDoc, 'ai'>>`):

```ts
export type SettingsPatch = Partial<Pick<SettingsDoc,
  'ai' | 'digestDay' | 'digestTime' | 'digestDates' | 'digestOverdue' | 'digestLife' | 'digestThreads'>>
```

`appLock`, `e2eSync`, `hideSensitive` and `userTimezone` stay **unwritable** — they are M14's, and
making them unrepresentable is cheaper than reviewing for them.

**`userTimezone` is read and displayed, never written.** D7 requires the field so the cron can
deliver in the user's own zone; `seedNewUser(userId, tz)` (`seed.ts:17,31`) **already populates it
at signup** from the browser's zone, so nothing in M11 needs to create it. The subtitle names it
(see D-M11-12) because a preview of a notification should say which clock it lands on. M11 adds no
control for changing it — that is M14's Settings view — and adds **no heal-on-load write**, because
a write-bearing loader is precisely the defect M6 shipped (Strict Mode double-fired the only
write-bearing loader and gave brand-new accounts six columns). Recorded as a residual for M14.

**A missing boolean attribute reads as `true`, not `false`.** `settingsRepo.toSettingsDoc` maps
each new boolean as `raw.digestDates ?? true`. On a live instance that has not yet had
`setup:appwrite` re-run, the attribute is absent → `undefined` → without the default, **all four
cards would be hidden and the Digest would look broken**. Defaulting to `true` degrades to "show
everything", which is both the intended default and the honest failure mode. This is a *read*
degradation and does not change the standing rule that the script must be run (see Reachability
step 0); it is the M10-T0-N2 lesson applied before it bites.

`seedNewUser`'s settings row writes all four as `true` explicitly, so a new account's stored row is
complete rather than relying on the read default.

### D-M11-5 — `snoozedUntil` is stored on the person, and snooze suppresses the NAG surfaces only — never `isOverdue`

Snooze must persist: §13 requires the digest and Insights to "stay in sync", and M12 renders the
same two actions on the same people. A component-local snooze would desync the moment the user
switched views, and would be gone on reload.

**`PersonDoc` gains `snoozedUntil: string`** — a local calendar date `'YYYY-MM-DD'`, or `''` when
not snoozed. It is a date rather than an ISO datetime because the only thing anyone asks of it is
"is it still today-or-earlier", and because the rendered label is a date. `PersonPatch` is already
`Partial<Omit<PersonDoc, '$id' | 'updatedAt'>>`, so it needs no widening; the guard against a stray
write is that exactly one action writes it (D-M11-7).

**Active while `isoLocalDate(now) < snoozedUntil`.** "Snoozed until Aug 7" ends *at* Aug 7: the
person reappears on Aug 7, not Aug 8. `snooze` sets `snoozedUntil = isoLocalDate(now + 7 days)`.

**`toPersonDoc` maps it as `raw.snoozedUntil ?? ''` (added 2026-07-31, T0 review, M4).**
`setup-appwrite.ts` provisions the attribute *optional with no default*, so on a live instance every
person row that predates this milestone reads back `null`, and `PersonDoc.snoozedUntil` would be
`null` at runtime while its declared type says `string`. The comparison above happens to be benign
under `null` (`'2026-07-31' < null` → `NaN < NaN` → `false`, i.e. "not snoozed"), and `bday`/`addr`
are mapped without a coalesce today — but that safety is a property of *this* predicate, not of the
field. It would break the moment T2 wrote the more natural emptiness test, `snoozedUntil !== ''` or
`snoozedUntil.length > 0`, or passed the value to `snoozeLabel`, which would render
`Snoozed until Invalid Date`.

Warning T2 in prose is the shape this project rejects. **Make the declared type true at runtime
instead**, exactly as `toSettingsDoc`'s `?? true` does one file over for the same reason, and give it
a two-direction oracle: an absent raw value maps to `''`, and a stored value is preserved unchanged.

*Corrected 2026-07-31 (T0 fix wave, implementer pushback) — my first statement of why both
directions are needed was wrong.* It said "a test that only ever omits the key cannot detect the
coalesce being changed", which is false: `??` substitutes only on a nullish left side, so the
**absent**-direction test catches both deleting the `??` *and* changing its fallback to anything
else. The two directions guard genuinely different mutations, and this is the accurate statement:

- **absent → `''`** catches the coalesce being removed, and its fallback being changed.
- **stored value preserved** catches `raw.snoozedUntil` being replaced by the literal `''` — the one
  literal the absent-direction test cannot see, because `''` is exactly what that test expects.

*Corrected again 2026-07-31 (T0 re-review, M4).* The line above first read "replaced by **a**
literal", which is over-general: replacing the mapping with `'x'` fails the absent-direction test
too. Only `''` slips past it. **Twice now this one justification has been stated too broadly, in a
clause whose whole subject is what a test can and cannot detect** — which is itself the evidence for
why the rule exists. State the exact mutation a test catches, not the family it belongs to.

The implementer ran the second mutation unprompted after finding the brief's label wrong, and
confirmed the pair discriminates. Recorded because a wrong justification for a right test is exactly
what M10's lesson 3 is about, and this one was mine.

**Ruling: a snooze removes the person from the digest's ⏳ card (and from M12's drift-action rows).
It does NOT change `isOverdue`, and therefore does not touch the picker dot, the profile
last-contact chip, or the map pin.**

§16's cadence loop names five surfaces for overdue, then says "Snoozing suppresses **a nag** for a
week **without logging contact**." The whole distinction between snooze and Mark-contacted is that
snooze does not reset the clock — the person really is still drifting. If snooze also cleared the
dot everywhere, it would be indistinguishable from a week-long cadence reset, which is the thing
§16 says it is not. D6 states the predicate literally — "Overdue = now − lastContact > interval" —
and `isOverdue` stays exactly that pure function of cadence and last contact.

The roadmap's own User Test agrees: it says Mark contacted makes them "drop off overdue everywhere
(picker dot, Insights)" and says nothing of the sort about Snooze.

**Accepted consequence, recorded so it is not re-derived as a defect.** `markContacted` does not
clear `snoozedUntil` (it cannot — see D-M11-6, it is `saveLog`, which M11 must not widen). A person
snoozed on Monday and contacted on Tuesday keeps a future `snoozedUntil`; if a short cadence made
them overdue again before it expired, they would stay suppressed for the remainder of that week.
Reachable only with a cadence shorter than the snooze remainder. **M12 owns the same two actions
and should revisit it**; the honest fix is for the snooze write and the contact write to share one
owner, which M11 deliberately does not build because `saveLog` is M4's and is used by the Log modal.

### D-M11-6 — `markContacted` IS `saveLog` + `bumpLog` — there is no second write path

The roadmap task reads "`markContacted(personId)` side-effects (log + cadence reset +
`contacted`)". All three already exist:

```ts
// app/(app)/actions.ts:318 — M4, unchanged by M11
export async function saveLog(personId, type, note) {
  … const at = new Date().toISOString()
  const entry = await interactionsRepo.create(databases, userId, { personId, type, note, at })
  await peopleRepo.update(databases, personId, { lastContactAt: at })
  return { entry }
}
```

That is *log* + *cadence reset*, already in the correct order (the interaction lands before the
clock is reset, so a step-2 failure leaves a logged check-in with a stale clock — honest and
retryable — rather than a reset clock with no history), already server-stamping `at` for the
clock-skew reason `createCaptureNote` documents, and already the Log modal's path.

**Ruling: the digest's ✓ Mark contacted calls `saveLog(personId, 'Message', 'Quick check-in —
logged from the digest.')` and then `bumpLog()`. M11 adds no new action, and does not widen
`saveLog`.** The type and note are the prototype's verbatim (L1879).

`bumpLog()` is what discharges the User Test's "they drop off overdue **everywhere** (picker dot,
Insights)": `ScopeBar` (`ScopeBar.tsx:24,50`) already subscribes to `logNonce` and refetches
`getScopeData`, so its PersonPicker's amber dot clears without M11 writing a line of refresh
plumbing. M12's Insights will subscribe to the same nonce.

**The third side-effect, `contacted`, is deliberately NOT persisted.** It is the confirmation line
"✓ Logged just now — cadence reset", which is true only for this session — after a reload the
person is simply no longer overdue, which is the durable record. It lives in component state
(D-M11-13), exactly as the prototype's `S.contacted` map does.

### D-M11-7 — `snoozePerson(personId)` is M11's ONE new write action, and the server computes the date

```ts
export async function snoozePerson(personId: string): Promise<{ person: PersonDoc } | { error: string }>
```

The client does **not** send the date. `saveLog` server-stamps `at` and `createCaptureNote`
server-stamps `capturedAt`, both for the same stated reason — a client with a skewed clock would
otherwise write a value the rest of the app reasons about. A snooze is the same kind of value.
Omitting it from the parameter list makes a client-supplied date a compile error rather than a code
review question (D-M10-14 §2's move, applied one layer down).

It returns the **updated person**, so the "Snoozed until {date}" label is formatted from the value
the server actually committed — D-M10-7's "re-renders from what the server committed, never from
the optimistic guess". Nothing on this path is optimistic.

The other two config writes are `setDigestConfig(patch: SettingsPatch)` — one action for the day
chips, the time input and the four toggles, since they are one form writing one row through one
narrowed patch type — returning `{ settings: SettingsDoc }`.

### D-M11-8 — `src/domain/digest.ts` owns every derivation, and `weekDates` owns its own sensitivity exclusion

Pure, no I/O, no React, under the 100 % `src/domain/**` gate.

```ts
export interface WeekRow { date: string; day: string; text: string }   // day: 'Sat Aug 2'; text: 'Mira — Birthday'
export function weekDates(events: CalEvent[], sections: SectionDoc[], people: PersonDoc[], settings: SensitivitySettings, now: Date): WeekRow[]

export interface OverdueRow { personId: string; name: string; detail: string }
export function fallingBehind(people: PersonDoc[], now: Date): OverdueRow[]

export interface LifeRow { key: string; name: string; text: string }
export function lifeEvents(notes: CaptureNoteDoc[], people: PersonDoc[], now: Date): LifeRow[]

export function stillOpen(tasks: TaskDoc[]): TaskDoc[]

export function snoozeLabel(snoozedUntil: string): string        // 'Snoozed until Aug 7'
export function snoozeTarget(now: Date): string                  // isoLocalDate(now + 7d)
export function isSnoozed(person: PersonDoc, now: Date): boolean
export function digestSubtitle(settings: SettingsDoc): string
```

**`weekDates` takes `sections` and performs the gateway call itself, and fails closed.** The
alternative — filtering sections upstream and passing `collect`'s output straight in — was
considered and rejected: the exclusion would then live in the page, where the 100 % `src/domain/**`
gate does not reach and where no domain test can observe it, and a wiring slip would silently
restore sensitive dates with every gate green. That is lesson 2 of M10 ("enumerate every path the
guarded value reaches") and the T6 pass-through defect ("a prop wired from state has two candidate
sources that type-check identically") in one. The rule the milestone's most important decision
depends on must be enforced where its oracle can see it.

Mechanically: keep `src === 'profile'` rows only (the card is "every profile-sourced date", §12.2),
resolve each row's `secKey` against `sections`, and admit it only when
`readableContentFor('digest', section, row, settings) !== null`. **A `secKey` that resolves to no
section is excluded** — fail closed, and it is a real branch that needs its own oracle, not a
defensive nicety. Each admitted row's `text` is `` `${firstName(person.name)} — ${row.title}` `` —
the prototype's `firstName(e.who) + ' — ' + e.label` (L1870) — so **`weekDates` also resolves
`personId` against `people`, and a row whose `personId` resolves to no person is likewise excluded**
(the same "`{who} — {what}` has no honest rendering without the who" fail-closed rule `lifeEvents`
uses in D-M11-9); that branch needs its own oracle too.

*Corrected 2026-07-31, before the T2 dispatch — the signature above first read
`weekDates(events, sections, settings, now)`, omitting `people`.* `WeekRow.text` is the prototype's
`firstName(who) — label`, but the real `CalEvent` carries `personId`, not the name, and `SectionDoc`
carries no name either, so the row text cannot be built without `people`. This is the same class of
error as D-M11-5's first draft — a signature `tsc` would accept but that could not produce the
documented output — caught while writing the T2 brief rather than in review. The page's call becomes
`weekDates(collect(input, EVERYONE), sections, people, settings, now)` (D-M11-3, D-M11-14 unchanged
otherwise).

**The window is `[today, today+7]` inclusive** — 8 distinct days, the prototype's
`dt >= today0 && dt < addD(today0, 8)`, and the roadmap's "profile dates within 8 days". Dates are
rolled through `evDate` first, so a recurring date shows on its next occurrence. Sorted by rolled
date ascending; ties broken by `key` ascending so the order is total and testable.

*Recorded so it is not re-derived:* §12.2's empty-state copy is "No dates in the next 7 days." and
the window is 8 days. The copy is spec-verbatim and stays; the window is the prototype's and stays.
Colloquially "the next 7 days" is the coming week, and the two do not need to be reconciled.

**`fallingBehind`** returns people who are `isOverdue` **and not** `isSnoozed`, **and not
archived**, ordered by **days since last contact, descending**, ties broken by **name ascending**
for a total order. On the demo seed that is Tomas (35d) → Lena (19d) → Dario (16d), which is the
prototype's own `overdueCfg` order (L1886-1890) — the derivation reproduces the hand-written list
rather than replacing it.

**The context line is derived and nothing else.** `detail` is
**`{n} days since contact · goal every {interval}`** — e.g. `35 days since contact · goal every 1
month`. The prototype's trailing narrative ("— he's training for the Prague half, an easy opener")
is **not** produced: it has no data source in v1, and inventing one would mean either fabricating
text or reading section content into a card that D-M11-1 just excluded sensitive content from. The
roadmap's own signature settles it — `fallingBehind(people, now)` receives nothing but people, so
nothing but people can be in the line. Recorded as a residual for M12/M16.

**`lifeEvents`** — see D-M11-9. **`stillOpen`** — see D-M11-10.

### D-M11-9 — ✦ Life events is sourced from FILED capture notes, and the "you met" row is deferred with reasons

The prototype hard-codes two rows (L967-970):
`Priya — started at Loop Studio — ask how week one went` and
`Sam — you met 5 days ago at the design meetup — follow up while it's warm`.

**Row 1 has an exact stored source, and it is M10's.** A capture note with `state === 'filed'`
carries an `AiProposal` whose `summary` is §10.3's "short parse summary" — literally a recorded
change to a person, with a timestamp (`updatedAt`). "Priya started at Loop Studio" is precisely
what the seeded note plus M10's filing produces.

**Ruling: `lifeEvents(notes, people, now)` = capture notes with `state === 'filed'` whose
`updatedAt` is within the last 14 days, newest first, rendered `{firstName} — {proposal.summary}`.**
A note whose `personId` resolves to nobody is skipped (not rendered person-less), because
"{who} — {what}" has no honest rendering without the who. *Unreachable through the UI today* —
nothing in this app deletes a person, and the paging cap that used to make it reachable is gone (see
D-M11-14) — so it is a defensive branch with a unit oracle, and **D10's person-delete cascade (M14)
is what makes it live**. Recorded so a reviewer does not re-derive it as dead code.

**Sensitivity needs no second check here, and the reason is structural rather than incidental**, so
it is stated rather than assumed: M10 guarantees a proposal can never name a sensitive section
(D9 + D-M10-11 + `applyProposal`'s apply-time re-check), so a filed note's summary describes a fill
into a non-sensitive section by construction. `digest.ts` therefore does not call the gateway for
this card. *If a later milestone adds a second writer of `state: 'filed'`, this clause is void* —
D-M10-2 makes `applyAiProposal` the only writer, and that is the invariant being leaned on.

**Row 2 is deferred, and the reason is that v1 has no data for it.** "You met 5 days ago at the
design meetup" needs a *when* for the meeting. `PersonDoc` carries `met` — but it is free text
(`'Design meetup · Jul 2026'`, `'Ceramics class · 2021'`), not a date — and carries no creation
timestamp at all (`$createdAt` is not mapped by `peopleRepo`). Producing that row means either
adding a schema field to satisfy a hard-coded prototype string, or mining `interactions` for a
first contact and pairing it with a label that is not about that contact. Both are worse than not
shipping the row. **Deferred to M12**, which owns the introduction graph and "New people this year"
and will already be reading `viaId` / `met`. Recorded as a residual.

### D-M11-10 — ◷ Still open lists every loose-end thread across all people, and toggles through `updateTask`

§12.2: "the open-threads checklist (**same items as §5.6**; checking one here checks it
everywhere)." §5.6's card is `openThreads(tasks, personId)` — `looseEnd && personId === X`, with
**no `done` filter**, rendering a done thread as ✓ + strike-through (`ThreadsCard.tsx`, prototype
`threadRows` L1550).

**Ruling: `stillOpen(tasks)` = `tasks.filter((t) => t.looseEnd)`, ordered by `order` ascending then
`$id` ascending** — the same total order `ThreadsCard` already applies — **across all people**
(D-M11-3), with the done state rendered exactly as §5.6 renders it. Clicking a row calls the
existing **`updateTask(id, { done: !done })`**; M11 adds no action, and "checking one here checks it
everywhere" is then true because both cards write the same row through the same action.

Done threads are **not** filtered out despite the card's title. That is §5.6's behaviour and the
prototype's, and it is the better one: a row that vanishes the instant you check it gives no
confirmation that the check landed — the same failure mode D-M11-13 pins the ⏳ rows for.
`stillOpen` deliberately does not take `personId`; a `personId` parameter would be `openThreads`,
which already exists.

### D-M11-11 — Two extractions in `cadence.ts`, so the digest re-derives nothing

`digest.ts` needs a *number* of days since contact and a *singularized interval*. Both already
exist inside `cadence.ts`, inlined:

- `formatLastContact` computes the whole-local-day difference (both sides normalized to local
  midnight, rounded — the tz-portable rule roll-up T1-M2 established) and then formats it.
  **Extract `daysSinceContact(lastContactAt, now): number`**; `formatLastContact` calls it.
- `formatCadenceGoal` singularizes the unit by slicing the trailing `'s'` when `every === 1`.
  **Extract `formatCadenceInterval(cadence): string`** → `'1 month'` / `'2 weeks'`;
  `formatCadenceGoal` becomes `` `Follow up in ${formatCadenceInterval(cadence)}` ``.

Both are pure extractions within one file, with no `try` boundary to move and no behaviour change —
unlike M10's T2, where "pure move" turned out not to be implementable as written. Every existing
`cadence.test.ts` assertion must pass **untouched**; that is the extraction's own oracle.

The alternative — `digest.ts` computing days-since and singularization itself — puts a second owner
on a cadence rule, and this project has one owner for each by policy (the `formatBday` /
`localDateFromISO` precedent: one 'YYYY-MM-DD' parser, no third copy).

### D-M11-12 — Card gating is config; the empty state is data; both render, and they are not the same thing

Two independent reasons a card shows nothing, and conflating them is the defect to avoid:

| | toggle off | toggle on, no rows |
|---|---|---|
| 🎂 Dates | card absent entirely | card present, "No dates in the next 7 days." |
| ⏳ Falling behind | card absent entirely | card present, "All caught up — nobody is drifting." |
| ✦ Life events | card absent entirely | card present, "No recent updates to act on." |
| ◷ Open threads | card absent entirely | card present, "No open threads right now." |

A toggle removes the card from the notification; an empty result is a *finding* the notification
reports. §12.1 is explicit that "Toggling hides/shows the corresponding preview card immediately",
and §12.2 gives two of the four an empty string precisely because the card is still there.

*Added 2026-07-31, before the T5/T6 dispatch — the two empty-state strings for ✦ Life events and
◷ Open threads.* §12.2 and the prototype both leave them unspecified (the prototype hard-codes rows
into both cards, so it never renders their empty state), so the controller pins them here rather than
letting T5/T6 each invent one. **"No recent updates to act on."** mirrors 🎂's factual "No X …" shape
(and ✦'s own "recent changes worth acting on" framing). **"No open threads right now."** deliberately
drops §5.6's `ThreadsCard` tail "— add one when you promise something.": the digest's ◷ card has **no
add affordance** (it is a read-only cross-person checklist, D-M11-10), so promising an add the card
cannot honour would be the false-affordance defect. Both are verbatim contracts for T5/T6.

The gating decision is **one computed value per card**, read from `settings`, and the card and its
contents are gated by the same value — M9's F3 / D-M10-16 §1 rule ("a strip without its button is
that defect again") applied to a card and its body.

**The subtitle** is §12's verbatim `"{Day} {time} · the app comes to you — this is what lands as
one notification."`, with the timezone appended when `userTimezone !== ''`:
`"Sunday 18:00 · Europe/Vienna · the app comes to you — …"`. When it is `''` the clause is omitted
rather than guessed — the same "no dangling separator" rule D-M10-16 §2 set for the `'filed'` line.

**"All caught up — nobody is drifting."** renders when `fallingBehind` is empty **and** no row is
pinned by this session's actions (D-M11-13). Showing "All caught up" above three rows that are
still on screen would be the contradiction D-M10-11 was written about.

### D-M11-13 — The page loads ONCE; acted-on rows stay put; the digest does not subscribe to `logNonce`

The ⏳ card's two actions both remove their subject from `fallingBehind`: Mark contacted resets
`lastContactAt` (so `isOverdue` goes false) and Snooze sets `snoozedUntil` (so `isSnoozed` goes
true). If the view re-derived its rows from refetched data, **the row would vanish at the instant
its confirmation was supposed to appear** — "✓ Logged just now — cadence reset" would never be
seen, and the honest reading of that screen is "nothing happened".

**Ruling: `app/(app)/digest/page.tsx` loads `getDigestData()` once on mount and does NOT subscribe
to `logNonce`.** The view owns its local state end to end and applies each write's result to that
state — the `TasksPage` stance (D-M6-7), verbatim, and for a sharper reason. `bumpLog()` is still
called after a successful `saveLog` so **sibling** surfaces refresh (D-M11-6); the digest simply is
not one of its own subscribers.

A row acted on this session therefore stays exactly where it was, in its original position, and
swaps its two buttons for its confirmation line:

- Mark contacted → `✓ Logged just now — cadence reset` (§12.2 verbatim)
- Snooze 1w → `Snoozed until {date}` (§12.2 verbatim), formatted from the **returned** person

Both are the prototype's `o.done` / `o.snoozedShow` branches (L954-955), and both replace the
action buttons rather than sitting beside them (`o.active = !done && !snz`).

**A double-submit guard covers every affordance, not one of them.** Both buttons are disabled while
either write is in flight for that row. M9-T5's review found a guard that covered the button and
not the Enter key; the lesson generalises — the guard is per-row state, and both controls read it.

### D-M11-14 — `getDigestData` is one loader over five collections, and it does not re-read what it does not need

```ts
export async function getDigestData(): Promise<
  { people: PersonDoc[]; sections: SectionDoc[]; tasks: TaskDoc[]; notes: CaptureNoteDoc[]; settings: SettingsDoc | null }
  | { error: string }
>
```

Loaded in one `Promise.all` inside `withSession`, mirroring `getTasksData` / `getMapData`.
`settings: null` is reachable (`settingsRepo.get`'s documented case, the state `SeedNotice` exists
to surface) and is **not** an error: the view falls back to every card on with `digestDay: 'Sunday'`
/ `digestTime: '18:00'` / `userTimezone: ''`, which is `seedNewUser`'s own default row and the
precedent `getCaptureData` set with `settings?.ai ?? false`.

*Corrected 2026-08-01 (before the T7 dispatch, controller pre-flight).* The clause above — and the
T7 brief's `FALLBACK_SETTINGS` literal it feeds — call the fallback "`seedNewUser`'s own default
row". **That gloss is wrong, though the values that matter are right.** `seedNewUser`'s actual
settings row (`seed.ts:33`) is
`{ appLock: true, e2eSync: true, hideSensitive: true, ai: false, userTimezone: timezone,
digestDay: 'Sunday', digestTime: '18:00', digestDates: true, digestOverdue: true, digestLife: true,
digestThreads: true }` — `appLock`/`e2eSync`/`hideSensitive` are `true`, `userTimezone` is the
browser zone (not `''`), and it carries no `$id`. The fallback deliberately differs. Its **only**
load-bearing values are the digest ones: all four `digest*` toggles `true` (every card renders),
`digestDay: 'Sunday'`, `digestTime: '18:00'`, and `userTimezone: ''` (so the subtitle carries no
timezone clause — D-M11-12). The remaining fields (`$id`/`appLock`/`e2eSync`/`hideSensitive`/`ai`)
are present only to satisfy the `SettingsDoc` type and are digest-irrelevant — `hideSensitive` in
particular is **ignored** by the `'digest'` arm (D-M11-1), so its value in the fallback is
immaterial. State the correct fallback rather than pointing at a row whose non-digest fields differ:
this is M10's lesson 3 (a right value with a wrong justification, and a wrong justification
propagates) landing on the controller's own text again, so it is struck here before it reaches the
implementer as an instruction to "fix" a correct literal.

**`hideSensitive` is loaded and passed to `weekDates` even though the `'digest'` arm ignores it.**
That is on purpose: it keeps `readableContentFor`'s signature honest at the call site, and it is
what lets a test prove the arm ignores it by running the same fixture under both values and
asserting the identical result. A call site that passed a hard-coded `{ hideSensitive: true }`
would make D-M11-1's central claim untestable from the outside.

**`sections` is a full read through the EXISTING `sectionsRepo.listAll`.** The digest needs
every person's dated inputs, so it reads sections once rather than looping `listByPerson` over
people (which would be N+1 reads for the same rows). `sectionsRepo.listAll` already exists and
already pages to exhaustion.

*Corrected 2026-07-31, before the T0 dispatch — this clause first said T3 must ADD `listAll`, and
that `peopleRepo.list` / `circlesRepo.list` / `sectionsRepo.listByPerson` still cap at 25 documents.*
**Both claims are false, and they are false because I inherited them from the M10 handoff without
checking the code.** M8 commit `20fed7f` ("fix(m8): T3.5 paginate peopleRepo.list, circlesRepo.list,
sectionsRepo.listByPerson") paginated all three and added `sectionsRepo.listAll`; every repo this
milestone touches pages to exhaustion today. Follow-up `task_d1934ffd` has therefore been carried as
open through M9's and M10's handoffs while already being closed. **M11 adds no repo read**, and the
stale residual is struck rather than propagated a fourth time. This is M10's lesson 3 — a wrong
justification propagates — landing on the controller's own text again.

---

## Reachability — the exact clicks (Rule #2)

**Traced against the real seed while writing this design, not assumed.** Three of the four cards
are **empty by construction on a fresh account today**, which is the same class of blocker M10
found twice and M7/M8/M9 each shipped once. T1 fixes all three.

0. **`npm run setup:appwrite`** — unchanged in character from M10's step 0 and still outstanding.
   M11 adds `people.snoozedUntil` and the four `settings.digest*` booleans to the pending backlog
   (which already carries M3/M4/M5/M7/M9's attributes and M10's `captureNotes.proposal`).

   *Corrected 2026-07-31 (T0 review, M3) — this clause first said only that `snoozePerson` patches an
   attribute a live instance would not have.* **The write blast radius is much larger than one new
   action.** `PersonInput = Omit<PersonDoc, '$id' | 'updatedAt'>` and `snoozedUntil` is **required**,
   so `peopleRepo.create` now sends the attribute on **every** person create. On an un-provisioned
   live instance that means **adding any person fails, and Load demo data fails** — not just
   snoozing.

   *Corrected again 2026-07-31 (T0 round-3 review, Important 1) — the sentence that stood here said
   "the four settings booleans degrade a **read** only, and D-M11-4's `?? true` default makes that
   degradation benign". **That is false, and T0's own two deliverables are what made it false.***

   - **`seedNewUser`'s settings row is a WRITE, and it is signup's FIRST write.** T0 put all four
     booleans into it (`seed.ts:31`), and `applySeed` (`seed.ts:56`) `createDocument`s that object
     verbatim — deliberately first, because that file's own comment calls "a settings doc exists" the
     invariant "M11, M14 and M15 are built on … a partial failure must never be the one that loses
     it". Against an un-provisioned instance **signup itself fails at write #1**, and every new user
     lands in the `SeedNotice` state with no settings row at all.
   - **`setDigestConfig` is a WRITE too.** T0 widened `SettingsPatch` to carry the four booleans, and
     D-M11-7 gives T3 `setDigestConfig(patch: SettingsPatch)`. That is an `updateDocument` against
     the same unprovisioned attributes, so T4's toggle row 400s for existing users.

   The `?? true` default (D-M11-4) is still correct and still worth having — it protects the **read**
   path, which is a different path. It does not make the write path benign, and this paragraph
   conflated the two. So **both halves of M11's schema addition are write hazards**, and the settings
   half is the worse one: `people.snoozedUntil` breaks adding a person, `settings.digest*` breaks
   *creating an account*.

   **Do not deploy this milestone to an existing instance before the script runs.**
1. `npm run dev`, log in, load demo data if needed.
2. **Digest** → subtitle reads "Sunday 18:00 · {your timezone} · the app comes to you — this is what
   lands as one notification."
3. **🎂 This week** lists the two seeded in-window dates (T1). Toggle **🎂 Dates** off → the card
   disappears; on → it is back.
4. **⏳ Falling behind** lists **Tomas Rehak** (35 days since contact · goal every 1 month), **Lena
   Marchetti** (19 · every 2 weeks), **Dario Kovan** (16 · every 2 weeks), in that order. *(Verified
   against `DEMO_ROWS`' `daysAgo` and `cadence` — these three and only these three are overdue.)*
5. Click **✓ Mark contacted** on Tomas → the row keeps its place and reads **✓ Logged just now —
   cadence reset**. Open the person picker in the ScopeBar → **Tomas's amber overdue dot is gone**
   (this is `bumpLog`, D-M11-6). His profile shows a new "Quick check-in — logged from the digest."
   interaction. Click **Snooze 1w** on Lena → **Snoozed until {date}**; reload the Digest → Lena is
   absent from the card, Tomas is absent, **Dario remains**, and his dot in the picker is still amber
   (D-M11-5: snooze and contact are different things, and neither of them is a global mute).
6. **The sensitivity proof.** Priya Nair's **Health** section (sensitive) carries a dated input
   landing inside the same window (T1). It is **absent** from 🎂 This week, and **present** on the
   **Calendar** — the same date, two surfaces, one rule (D-M11-2). Now turn **Hide sensitive
   sections** off — it is still absent from the digest (D-M11-1). *(M14 owns the Settings toggle;
   until it exists this half of the step is unit-tested only and is called out as such.)*
7. **✦ Recent life events** shows the seeded filed note's summary (T1). **◷ Still open** lists the
   seeded threads; check one → it strikes through; open that person's profile → **it is checked
   there too** (D-M11-10).
8. Change **Lands** to **Saturday 09:00** → the subtitle updates immediately; reload → it persisted.

### What T1 must seed for any of this to be reachable

Verified against the current `seed.ts`:

- **🎂 Dates is empty today.** The only seeded profile date inputs are Lena's `Birthday`
  `2026-03-14` (recurring → rolls to 2027-03-14), Lena's `Ceramics fair` `2026-07-28` (past,
  non-recurring) and Nadia's `Nameday` `2026-07-25` (recurring → rolls to 2027-07-25). **None lands
  in `[today, today+7]`, and none ever will**, because they are hard-coded absolute dates while the
  window moves. T1 seeds **three dates computed from the injected `now`** — the mechanism
  `lastContactAt` already uses (`seed.ts:147`) — so the card stays reachable as real time passes.

  *Amended 2026-07-31, before the T1 dispatch: three, not two.* Two are non-sensitive and on
  **different people** (Lena's and Nadia's existing `Key dates`), at `now + 2d` and `now + 5d`, so
  the card renders as a digest — two rows, two names, an order — rather than as a single row that
  could be a fluke. The third is inside **Priya Nair's existing sensitive `Health` section** at
  `now + 4d`, which is what makes Reachability step 6 demonstrable by a human rather than only by a
  unit test.

  **The `+4d` placement is the point, and it is not decoration:** the excluded date sorts
  **between** the two included ones. A regression that leaked it therefore inserts a row in the
  *middle* of the card, where no truncation-shaped bug and no "it only ever appended" reading can
  hide it. A sensitive fixture placed last would be indistinguishable from a card that simply
  stopped early.

  This requires the dated part of `DEMO_SECTIONS` to be resolved at seed time rather than being a
  static const — `DEMO_SECTIONS` becomes `demoSections(now)`, mirroring the existing
  `demoPeopleInputs(circles, now)` in the same file. It is used in exactly two places (`seed.ts`
  and `seed.test.ts`), so the restructure is contained; `seed.test.ts`'s section and input
  assertions change with it, disclosed and mechanical.
- **✦ Life events is empty today.** Zero notes are seeded `filed`. T1 seeds **one filed note plus
  the filled section its proposal names**, so D-M10-2's invariant (`state === 'filed'` ⟺ an applied
  proposal) holds in the demo data instead of being contradicted by it. Felix Brandt is the subject
  (Priya's pending note must stay pending — it is M10's User Test).
- **◷ Still open is empty today.** The seed creates no tasks at all. T1 seeds **two loose-end
  threads** (the prototype's own, L1264-1268: the book link for Lena, the hiking weekend for Tomas),
  which also gives §5.6's profile card demo content it has never had.
- **⏳ Falling behind already works** — three overdue people, no seed change needed. It is the only
  card that does.

---

## Task breakdown

| Task | Deliverable |
|---|---|
| **T0** | `snoozedUntil` on `PersonDoc`; four `digest*` booleans on `SettingsDoc`; `peopleRepo` + `settingsRepo` mapping; `SettingsPatch` widening + the `?? true` read defaults; `setup-appwrite.ts` attributes; `seedNewUser`'s settings row; **the whole type ripple** (D-M11-4, D-M11-5) |
| **T1** | The four demo-seed additions: two dates **computed from `now`** (one in a sensitive section), one `filed` note + the filled section its proposal names, two loose-end threads; `seed.test.ts` (Reachability) |
| **T2** | `src/domain/digest.ts` — `weekDates`, `fallingBehind`, `lifeEvents`, `stillOpen`, the snooze helpers, `digestSubtitle`; **`sensitivity.ts`'s `'digest'` arm (D-M11-1)**; `cadence.ts`'s two extractions (D-M11-11). 100 % gated |
| **T3** | `sectionsRepo.listAll`; `getDigestData`, `setDigestConfig`, `snoozePerson` (D-M11-7, D-M11-14) |
| **T4** | `DigestConfig` — the Lands row: day chips, time input, four section toggles (§12.1) |
| **T5** | `WeekCard` + `LifeCard` — read-only, both empty states (§12.2) |
| **T6** | `FallingBehindCard` (both actions, both confirmations, the in-flight guard, "All caught up") + the digest's threads card (§12.2, D-M11-10, D-M11-13) |
| **T7** | `DigestView` composition + `app/(app)/digest/page.tsx` + the Rule #7 composition test |

**Why the schema, the repo mapping and the read defaults are one task.** `snoozedUntil` is a
**required** field on `PersonDoc` (every other field on that type is), so adding it makes every
`PersonDoc` fixture in the suite a type error until the repo maps it — the same reason M10 folded
its schema and repo into T0. Every task commit must keep all gates green, so a task that leaves
`tsc` red is not a valid stopping point.

**Why the seed content is a SECOND task (amended 2026-07-31, before the T0 dispatch).** The ripple
alone reaches ~48 files that build `PersonDoc` literals — `grep -rln 'lastContactAt:'` over `src`
and `app` — and it is entirely mechanical. The seed additions are the opposite: four small edits
that each encode a design decision (a date computed from `now` rather than hard-coded, a `'filed'`
note that must not violate D-M10-2's `state === 'filed'` ⟺ applied-proposal invariant, a threads
pass `applyDemoSeed` does not have yet). Folding them together would bury four judgment calls
inside a 48-file diff, where neither a reviewer nor a mutation battery can see them. M10-T0 paid for
this exact shape: its diff had "uncertain provenance" and the reviewer had to treat every hunk as
unvetted.

**`npm run build` is a sixth gate for T7** (and any task that touches a `route.ts` or `page.tsx`) —
M10-T4-N4's rule, earned when a stale `.next/types` let `tsc --noEmit` skip the route-segment export
contract.

## Risks this design is deliberately guarding

- **A sensitivity rule that only one test value can see.** D-M10-11's exact trap. Every assertion
  touching `'digest'` runs both `hideSensitive` values (D-M11-1).
- **A filter that lives where no oracle can see it.** `weekDates` owns its own exclusion and fails
  closed, rather than trusting a caller to pre-filter (D-M11-8).
- **A confirmation nobody sees.** The ⏳ card's two actions each delete their own subject from the
  derivation; the row is pinned instead (D-M11-13).
- **A card that is empty by construction.** Three of four are today. T1 seeds them, with dates
  computed from `now` so they do not silently expire (Reachability).
- **A write-bearing loader.** M6 shipped one and gave new accounts six columns. M11's loader is
  read-only, and `userTimezone` is displayed rather than healed (D-M11-4).
- **The ungated surfaces.** `vitest.config.ts` gates neither `app/**` nor the new `src/digest/**`,
  so T3's actions and T4–T7's UI have **no coverage gate at all** (systemic residual N9 — do not
  edit the config). Every implementer on those tasks must break each guard, watch a **named** test
  fail, restore, and **capture the output to a file and quote the file**.
- **Assertions that name a behaviour they cannot detect.** This project's dominant defect, found in
  every milestone from M8 on, repeatedly inside code that had already passed a mutation round.
  Hand-trace the load-bearing oracles; a passing suite is not evidence.

## Known residuals, accepted

- **`userTimezone` has no writer.** Populated at signup and never editable. M14 (Settings) owns the
  control; M16's cron owns the consequence.
- **The ⏳ context line has no narrative tail.** The prototype's "— he's training for the Prague
  half" has no data source in v1 (D-M11-8). M12/M16 may add one from Insights data.
- **✦ Life events has one source, not two.** The "you met N days ago at {met}" row needs a person
  creation timestamp the schema does not carry (D-M11-9). Deferred to M12.
- **A stale `snoozedUntil` survives a Mark contacted** (D-M11-5). M12 owns the same two actions and
  should revisit.
- **`'search'` still carries the conditional shape.** M13 owes the same ruling D-M11-1 makes here;
  M10-T1-N6 is discharged for the digest half only.
- **`task_d1934ffd` is CLOSED and should be struck from the project's carried residuals.**
  M8's `20fed7f` paginated `peopleRepo.list`, `circlesRepo.list` and `sectionsRepo.listByPerson`
  and added `sectionsRepo.listAll`. It has been repeated as open in the M9 and M10 handoffs
  regardless; M11 verified it against the source (D-M11-14). Two consequences the M10 handoff
  derived from it are void with it: `NoteCard` does not render Case B for "person #26+", and
  `matchPerson`'s candidate list is not capped. Case B itself is still correct and still reachable
  by other means (a note whose person no longer resolves).
- **The four cards disagree on archived people — an M14 OBLIGATION, unreachable in M11.** (Surfaced
  by the whole-branch review, 2026-08-01, as F-NEW-1.) `weekDates` (via `collect(EVERYONE)` →
  `scopeIds`, which drops `archived`) and `fallingBehind` (explicit `!p.archived`) **exclude**
  archived people; `lifeEvents` and `stillOpen` apply **no** archived filter, so an archived person's
  filed note / thread would surface in ✦ / ◷ while they are absent from 🎂 / ⏳. **Unreachable in
  M11 and violating no D-M11 contract:** archiving has no write path anywhere in the tree (grep for
  `archived: true` / `archivePerson` / `setArchived` is empty), no demo person is seeded archived
  (`seed.test.ts`), so no card ever encounters an archived person. Deliberately NOT fixed: adding an
  `!archived` guard to two `src/domain/**` (100 %-gated) functions for an unreachable state would
  require tests asserting behaviour the app cannot produce — speculative branch-coverage this project
  rejects. **M14 owns the archive write path and its "hidden everywhere active" guarantee, and MUST
  extend that guarantee to `lifeEvents` and `stillOpen` (and re-check `weekDates`/`fallingBehind`)
  when it lands.**
- **`lifeEvents` sorts by `updatedAt` alone, with no secondary tiebreak** (whole-branch review
  F-NEW-2, 2026-08-01) — unlike the other three derivations, which carry a total order. Spec-compliant
  (D-M11-9 specifies only "newest first"); two filed notes sharing a millisecond `updatedAt` is
  near-nil in practice and each still renders once. Cosmetic; recorded for any future caller that
  needs a deterministic tie order.
