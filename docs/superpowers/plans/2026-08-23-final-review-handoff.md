# Handoff — final review: the design vs. the finished app

Written 2026-08-23. **[M]** means measured in the session that wrote this. **[J]** is judgement —
argue with it.

This handoff is a different shape from the build handoffs before it. Those said what to BUILD.
This says what to JUDGE, against what, and — the part that decides whether the review is worth
anything — what NOT to spend time on.

Its operational companion is `docs/superpowers/plans/2026-08-21-post-app-lock-handoff.md`. **Read
that for how the repo works** — gates, environment traps, rulings not to relitigate, open items.
**Read this for what the review is.**

---

## 1. The question

**Does the app deliver the product that was specified — and where it doesn't, did someone decide
that, or did it just happen?**

The second clause is the job. Differences that were decided and recorded are not findings. The
review is looking for the ones nobody chose.

---

## 2. The two design sources — and the roadmap is NOT one of them

| | Artefact | Governs |
| --- | --- | --- |
| **1** | **`WORKFLOWS.md`** (git root, 556 lines) | the PRODUCT — every view, every workflow, every cross-cutting behaviour, and §21's build contract |
| **2** | **`neumorphism-design-spec-pages/`** (git root) | the VISUAL design — the Claude Design bundle the product spec was written from |

**[M] `WORKFLOWS.md`'s own header names the bundle as its source**: "Source:
`neumorphism-design-spec-pages/project/Social Calendar.dc.html` (interactive prototype, Claude
Design handoff bundle)". There is also a **companion PRD** at
`neumorphism-design-spec-pages/project/uploads/social-calendar-spec.md` which `WORKFLOWS.md`
references (e.g. "the PRD's requirement 2", "PRD P1 item 19") — **[M] nobody has cited it in any
build session.** Read it at least once; it is the only source that outranks nothing but may
contain requirements neither other document restates.

**[M] The first commit in the repo, `b4ec7c9`, is "Base: WORKFLOWS.md build spec + Claude Design
handoff bundle".** Both sources predate every line of application code.

**Do not grade the app against `docs/superpowers/plans/2026-07-23-social-calendar-v1.md`.** That
roadmap was written by the same process that built the app; agreement between them proves almost
nothing. Use it only as a lookup for *why* something was built a given way — never as the standard.

### How to read `WORKFLOWS.md` correctly

Three rules, all stated in the document itself, and getting any of them wrong produces false
findings:

1. **§21 wins.** Its own words: "These supersede the 'as-built' behavior in §1–20 and the open
   items in §18 wherever they conflict… §21 is the authoritative production contract and wins on
   any disagreement." So where §1–20 describe the prototype and §21 changes it, **§21 is the
   spec.**
2. **§18 is NOT a blanket waiver.** It lists prototype simplifications; most are marked
   **[Resolved → §21 Dn]**, meaning a production decision exists and the app must honour it. **[M]
   Only items 1 and 12 are unresolved-but-required** — the document says they "still need
   implementation but required no decision". Those two are §18.1 **profile inline editing** (the
   PRD's requirement 2) and §18.12 **Timeline scoping**. Both must be built.
3. **§17 is a requirement, lightly worded.** Four prototype knobs — default profile layout,
   default calendar layout, first view on launch, whether sensitive sections start hidden —
   "map to the user-level defaults an implementation should offer." **[J] Check whether any exist;
   I did not.**

---

## 3. Scope — what is deliberately out

**Encryption is out of scope. Do not report it.** M15 was cancelled 2026-08-16 (tag
`archive/m15-encryption-abandoned-2026-08-16` → `b8dc759`). That removes from review:

- **§21 D4** (tiered content-only E2E) and **§21 D5** (password-KDF + recovery key) — undelivered
  by decision.
- **§15.1's "End-to-end encrypted sync" toggle.**
- **§5.4's** "reveal performs a decryption", **§14's** client-side search over decrypted content,
  and every inline *"(Production: … encrypted … → §21 D4/D5)"* aside.

**[M] The consequence was already handled honestly, which is why it stays out.** The E2E row was
removed from the settings UI in M16.0 — see the comment at `src/settings/SettingsToggles.tsx:15`,
"The former e2eSync row was removed in M16.0 when M15 (encryption)…". The field survives as an
unwritable column: `settingsRepo.ts:12-13` records that `e2eSync` "stays UNWRITABLE" with its own
stated reason. **So the UI does not make the false claim.** Verify that in one grep, then move on.

**[J] One thing near this boundary that IS in scope**, and the review should not use the M15
exclusion to dodge it: **whether the app's remaining privacy copy is true.** §15's framing line —
"You're keeping notes about people who never consented to a database. This page is why they can
trust you with it." — is a promise the app still makes. Sensitive content now sits in Appwrite in
plaintext, and three on-disk surfaces on the device are plaintext (IndexedDB read cache, IndexedDB
write queue, Cache Storage). **Whether the shipped copy is honest about that is a design-fidelity
question, not an encryption question.**

### Also out: things §21 deferred on purpose

Reporting these as gaps is a false finding — the spec asks for exactly what was built:

- **D13 — voice transcription.** "Keep the §10.2 recorder UI and the placeholder transcript; build
  no STT… v1 does not persist the audio blob." A recorder with a placeholder **is** compliance.
- **D16 — nameday.** Manual recurring date for v1; the locale engine is P1.
- **§18.9's reset quirk, §18.11's nameday engine** — both carried into the above.

### Not out, but classify separately: known-pending

Two §21 decisions are **not yet built and are not claimed to be** — they are the next build
milestones, not design misses:

- **D7 — digest via server cron + Web Push.** The in-app Digest view is specified as "the
  always-available fallback"; that fallback exists. Push does not.
- **D8's webcal upgrade** — the `.ics` download exists; the subscribable feed behind an
  unguessable revocable token does not.

**[J] Use a four-way classification for every check, and say which one each finding is:**

| Verdict | Meaning |
| --- | --- |
| **matches** | built, and it does what the spec says |
| **diverges** | built, but differs — and nothing records the choice → **this is a finding** |
| **decided** | differs, and a §21 decision or a recorded residual explains it → not a finding, but check the decision is still right and is disclosed where a user would look |
| **pending** | not built, known, sequenced (D7, D8's webcal) → incomplete, not a defect |

---

## 4. What exists — measured

**[M]** at `bdd8146` on `build/social-calendar-m17.0-provisioning-oracle`.

- Nested repo. Git root `/Users/akos/Desktop/Social calander`; the app is `social-calendar/`.
  **Run every `npm`/`npx` command from there.** No git remote.
- **[M] 464 commits; 8 unmerged on this branch. [M] 164 non-test source files, 168 test files.**
- **[M] 170 test files / 11624 tests, exit 0**; `tsc`, `eslint`, coverage, `npm run build` all
  exit 0; `src/domain/**` 100% across 25 files.
- **[M] All eleven §1.1 views exist as routes**, plus login and offline:
  `calendar`, `capture`, `digest`, `insights`, `map`, `profile/[id]`, `search`, `sections`,
  `settings`, `tasks`, `timeline` — with `app/(app)/page.tsx` a bare `redirect('/calendar')`,
  matching §1.1's "The default view on first launch is the **calendar**".
- **Nothing is deployed.**

**[J] So Pass A — "does each view exist" — is already answered: yes.** The review's value is
entirely in depth and fidelity, not inventory.

---

## 5. Verify first (from `social-calendar/`)

Re-measure §4 rather than trusting it. This project's most expensive lesson, re-earned in six
sessions: **a confident claim is not a measurement.**

```bash
npx vitest run
```

```bash
npx tsc --noEmit
```

```bash
npx eslint .
```

```bash
npm run build
```

Capture output to a file. Never pipe vitest through `head` (SIGPIPE → phantom failures). For
coverage, read `coverage-final.json` programmatically — the post-app-lock handoff §2 has the exact
one-liner — and never the terminal table.

**Check the branch first.** `git log --oneline main..HEAD`. If those 8 commits are still unmerged,
**review the branch, not `main`** — `main` is missing a real privacy fix (the map-pin leak).

---

## 6. The checklist — `WORKFLOWS.md` §1–16, section by section

**[J]** This is the spine of the review. Each row: what the spec demands, and where to look. The
"look at" column is measured — these files exist.

| § | What to check | Look at |
| --- | --- | --- |
| **1.1** | eleven views; **default view = calendar**; rail item renders "pressed" when active; rise-in animation on view enter | `app/(app)/*/page.tsx`, `src/shell/NavRail.tsx` |
| **1.2** | **all 8 shortcuts** — `L` log, `C` capture, `E` events, `T` tasks, `M` map, `D` digest, `I` insights, `/` search; inactive while typing; modifiers ignored; advertised in-context | `src/shell/GlobalShortcuts.tsx` |
| **1.3** | persistence of view, scope, and every entity — **now server-authoritative per D3**; 30-second refresh tick for local-time chips; calendar anchored to the real date | `src/state/refreshStore.ts`, repos |
| **2** | Person always owns a non-removable **Basic Info** section; cadence is structured `{every, unit}` (**D6**); stable generated avatar colour per person, used everywhere | `src/data/schema.ts`, `src/domain/people.ts` |
| **3.1** | scope button copy; circle chips with counts; **picking a group scope while on Profile moves the user to Map**; panel stays open; overdue amber glow-dot; group scope lists only that circle until a search widens it; empty state copy | `src/shell/ScopeBar.tsx`, `src/state/scopeStore.ts` |
| **3.3** | scope narrows Events, Tasks, Map, Capture, **Timeline** (§18.12 — required), and adds a Profile rail item; **event labels prefixed with the person's first name when not person-scoped** | `src/domain/scope.ts` and each view |
| **3.4** | circles: inline rename propagates everywhere; delete moves members **to the circle above**; add disabled while empty or duplicate; **blank names auto-named ("Circle 2")** | circles modal |
| **3.5** | name is the only required field; Create disabled until non-empty; default circle **Close Friends**; new person gets cadence "every 2 weeks", last contact today, Basic Info with em-dashes; **lands on Profile with edit mode ON** | `src/shell/NewPersonModal.tsx` |
| **4** | six interaction types; note required; Save disabled until text; **resets cadence, clears overdue, flips every follow-up surface to "contacted"** | `src/shell/LogModal.tsx` |
| **5.1** | **three layout variants** — Stacked (default), Card grid, Tabbed | **[M] present**, `src/profile/ProfileView.tsx:26` |
| **5.2** | header chip row incl. **live local-time chip** — teal 09:00–21:00 "good time to call", gray "probably asleep" | `src/profile/` |
| **5.3** | **§18.1 — profile inline editing is REQUIRED, not waived.** Rename fields, edit values inline, add/remove sections | `src/profile/` |
| **5.4** | per-person remembered open/closed state; **Basic Info red "default" badge**; sensitive amber badge + tap-to-reveal; **every date input feeds the calendar** ("enter it once") | `src/profile/SectionCard.tsx` |
| **5.5** | Timeline tab stat cards — **actual cadence computed, not canned** (D6 + §18.7/8) | `src/domain/cadence.ts` |
| **5.6** | threads as **dateless tasks, per-person** (D12); gifts with sorted?/occasion/remove; **Given** history by year | `src/profile/` |
| **6.1–6.2** | builder; **eleven input types**; Choice options editor; sensitive toggle; Save disabled until named + one named input; **live preview** | `src/sections/` |
| **6.3** | **six starter templates** — Likes, Dislikes, Triggers (sensitive), Personal Info, Health (sensitive), Hobbies | `src/data/seed.ts` |
| **6.4** | export selection mode + counter; **import accepts all 11 types, unknown → Text with warning, malformed skipped (partial success)** (D14); the three feedback strings | `src/sections/` |
| **7.1–7.2** | three colour-coded sources; **pink event click → that person's profile with the owning section expanded**; teal → Tasks; indigo → edit bar | `src/calendar/` |
| **7.3** | **four layouts** — Month/Split/Agenda/List; Monday-first; today inset; recurring dates roll forward | `src/calendar/MonthGrid.tsx` and siblings |
| **7.4** | `.ics` covers **all people, not just scope**; "{FirstName} — {label}"; yearly RRULE. **webcal = pending (D8)** | `src/domain/ics.ts` |
| **8.1–8.2** | three default lists; rename/delete (**tasks move left**)/add; drag + arrow fallback; collapse; person chip hidden when person-scoped; **"On the calendar · {date}"** | `src/tasks/` |
| **9.1** | person pins with amber outline when overdue; auto-fit; focus enlarges + opens popup; **place pins from Location inputs**; missing-address note | `src/domain/map.ts`, `src/map/` |
| **10.1–10.4** | first-name recognition; **D15 — two or more matches must disambiguate, never guess**; recorder + placeholder (D13); the two AI banner strings; **D9 — fill existing non-sensitive fields only, never create**; inbox states | `src/capture/`, `src/domain/aiFiling.ts` |
| **11** | scope-aware (§18.12); two stat cards recounting per scope; empty-state copy | `src/timeline/` |
| **12.1–12.2** | day chips + time; **four section toggles**; the four cards; **Mark contacted logs + resets**; Snooze 1w shows "Snoozed until {date}"; "All caught up" | `src/digest/` |
| **13** | four stat cards; cadence rows with **✓ Contacted / Snooze 1w in sync with the digest**; balance across circles with a narrative takeaway; **introductions graph** | `src/insights/` |
| **14** | results on every keystroke; filter chips per section title + Notes; **sensitive titles excluded from chips while hiding is on**; results capped to a screenful | `src/search/`, `src/domain/search.ts` |
| **15.1** | **three toggles now** (App lock, Hide sensitive, AI off-by-default) — E2E row correctly removed, §3 | `src/settings/SettingsToggles.tsx` |
| **15.2** | export `.md` snapshot incl. embedded template library; **D11 — matched non-destructive merge with create/merge/skip preview, vCard leftovers → generated "Contact" section**; iCal export; reset demo | `src/settings/` |
| **15.3** | **D10 — archive-first promoted; hard delete = confirmed cascade + tombstoned `introduced-by` edge** so Insights never dangles | `REMOVED_VIA_ID` in `schema.ts` |
| **16** | **the five cross-cutting behaviours** — one event pipeline, the cadence loop, the sensitivity model, capture→recall, **colour language**, and **feedback discipline** (disabled-until-valid, inline ✓, dimming, empty states, counts in headers) | everywhere |
| **17** | four user-level defaults offered? **[J] I did not check this — likely a gap** | settings |
| **19** | demo dataset: **eight named people** exercising every feature | `src/data/seed.ts` |

---

## 7. The visual comparison — the least-examined surface

**[J] If budget forces a choice, spend it here.** Every build session worked from the roadmap and
the specs. **[M] Nobody has systematically compared shipped components against the prototypes.**

**[M] The bundle:** `Social Calendar.dc.html` (211 KB — the primary), `map.html` (4.7 KB, separate),
`support.js` (64 KB), `screenshots/` with 12 PNGs, and `uploads/social-calendar-spec.md` (the PRD).

**The bundle's own README tells you how to use it**, and it is worth obeying: *"Read the HTML and
CSS directly; a screenshot won't tell you anything they don't"* — everything needed (dimensions,
colours, layout rules) is in the source. **[J] The screenshots are still useful as an index of
which screens the designer considered finished** — `v2-*` and `v3-*` prefixes suggest revisions,
and the later ones are the ones that shipped.

**Method [J]:** the design tokens are the highest-leverage comparison because they are text on both
sides. The roadmap's Appendix A carries exact tokens; the app has `src/design/tokens.ts`; the
prototype has its CSS. **Three-way agreement is checkable mechanically.** Component geometry —
radii, insets, shadow layering for the neumorphic style — is the next tier and needs reading.

---

## 8. Traps specific to this session

Everything in the post-app-lock handoff §8 applies. These bite reviewers rather than builders:

- **`grep -r` is a ripgrep shim honouring ignore files** — it returns NOTHING over the gitignored
  `.superpowers/`. Use `command grep`. A reviewer who greps for a recorded decision and finds
  nothing may be looking straight through the file that records it.
- **The ledgers are at the GIT ROOT** (`.superpowers/sdd/`), not inside `social-calendar/`.
- **zsh eats unquoted glob args** — quote `--include='*.tsx'`.
- **`WORKFLOWS.md`'s inline asides are the spec too.** The *"(Production: … → §21 Dn)"* parentheticals
  scattered through §1–20 carry binding changes. Reading only the section body misses them.
- **[J] Do not mistake a passing test for fidelity.** 11624 tests prove the app does what its
  builders decided it should. The whole point of this review is to check that against a document
  the tests were not written from.

---

## 9. What the output should be

**[J]** One document in `docs/superpowers/plans/`, dated, containing:

1. **The §1 verdict in the first paragraph**, not buried.
2. **Divergences** — ranked by user-visible harm, each with what the spec says, what the app does,
   and evidence nobody decided otherwise.
3. **Decided differences worth revisiting**, kept separate so they cannot be confused with (2).
4. **Pending work**, listed as incomplete rather than wrong.
5. **A privacy-copy honesty check** (§3's in-scope carve-out): every claim the UI makes about
   privacy, and whether it is true of the system as built.
6. **An explicit statement of what was NOT covered.** A review claiming completeness it did not
   earn is worse than a narrow one that admits its edges. If the visual pass was spot-checked, name
   the components checked.

**Do not modify application code** unless something urgent turns up — and if it does, fix it in its
own commit, separate from the review document.

---

## 10. Index, and one caution

- **Design sources:** `WORKFLOWS.md`; `neumorphism-design-spec-pages/` (incl.
  `project/uploads/social-calendar-spec.md`, the uncited PRD).
- **Operational handoff:** `docs/superpowers/plans/2026-08-21-post-app-lock-handoff.md`.
- **Specs with D-/R- numbered rulings**, `docs/superpowers/specs/` — M6 tasks, M7 gifts, M8 map,
  M9 capture, M10 AI filing, M11 digest, M12 insights, M13 search, M14 settings, M16.1 offline
  cache, M16 PWA shell, M16 write queue, M16 app-lock. **[M] No specs exist for M0–M5.**
- **Ledgers (gitignored, invisible to `grep -r`):** `.superpowers/sdd/` at the git root.

**[J] The caution.** §3's "already decided" list is partly the work of the session that wrote this
handoff, so a reviewer who treats it as a boundary inherits that session's blind spots. Three it
left open in its own work, by its own admission: no spec was written for the `'map'` sensitivity
ruling, the other map surfaces were never swept for section content, and `coverage.include` still
omits 13 directories with no recorded rationale.

**Treat §3 as a starting index, not a fence. The most valuable finding this review could produce is
a gap nobody — including whoever wrote this — thought to record.**
