import { Query, type Databases, type Models } from 'node-appwrite'
import { DB_ID, COLLECTIONS } from '../schema'
import type { SettingsDoc } from '../schema'

/** M9 narrowed this to `ai`; M11 (D-M11-4) adds the digest config — the day, the time and the four
 *  §12.1 section toggles; M14 (D-M14-1) adds `hideSensitive`. **M16 sub-project 3 adds `appLock`**
 *  (D-AL-5), fulfilling the "ships in M16" note this comment used to carry: the stored flag records
 *  the user's PREFERENCE — it is what tells a NEWLY enrolled device that the user wants app-lock,
 *  and it stops `appLock` being a second permanently-inert field beside `e2eSync`. It does NOT
 *  decide the gate; that is the device's own WebAuthn credential (D-AL-3), so a `true` here can
 *  never lock out a device that never enrolled — the lockout D-AL-2 forbids.
 *  `e2eSync` and `userTimezone` stay UNWRITABLE, and each has its own reason, not one shared
 *  excuse: `e2eSync` was D4's tiered content encryption for M15 (D-M14-3), but M15 was CANCELLED in
 *  M16.0 — the field is now inert stored data with no write path and no UI; `userTimezone`
 *  is populated at signup by `seedNewUser` and, as of M14's `resetDemoAction` (`app/(app)/actions.ts`),
 *  on a demo reset too — both population sites go through `seedNewUser`/`applySeed`, never through this
 *  repo's `update`, so the operative rule below still holds: `SettingsPatch` excludes `userTimezone`,
 *  and there is still no write path to it through `settingsRepo`. Making both unrepresentable is
 *  cheaper than reviewing for them. */
export type SettingsPatch = Partial<Pick<SettingsDoc,
  'appLock' | 'ai' | 'hideSensitive' | 'digestDay' | 'digestTime' | 'digestDates' | 'digestOverdue' | 'digestLife' | 'digestThreads'>>

interface SettingsRow {
  appLock: boolean
  e2eSync: boolean
  hideSensitive: boolean
  ai: boolean
  userTimezone: string
  digestDay: string
  digestTime: string
  digestDates: boolean
  digestOverdue: boolean
  digestLife: boolean
  digestThreads: boolean
}

// Divergence from every other repo in this project: `settings` has NO `updatedAt` attribute
// (scripts/setup-appwrite.ts:98-104 provisions userTimezone, the four booleans, digestDay and
// digestTime — nothing else) and `SettingsDoc` has NO `updatedAt` field (schema.ts:34-37). So,
// deliberately: no `Clock` type, no `defaultClock`, no `now` parameter, no `updatedAt` key written
// anywhere below. Writing one would be a document write against an unprovisioned attribute — that
// only fails against a live Appwrite instance, and this project's `setup:appwrite` has never been
// run live, so nothing in tsc or the test suite would ever catch it. Do not "fix" this by copying
// circlesRepo's clock plumbing.
function toSettingsDoc(raw: Models.Document & SettingsRow): SettingsDoc {
  return {
    $id: raw.$id,
    appLock: raw.appLock,
    e2eSync: raw.e2eSync,
    hideSensitive: raw.hideSensitive,
    ai: raw.ai,
    userTimezone: raw.userTimezone,
    digestDay: raw.digestDay,
    digestTime: raw.digestTime,
    // M11 D-M11-4: a live instance whose setup:appwrite has not been re-run has these attributes
    // absent → undefined. Defaulting to `true` degrades to "show everything", which is both the
    // intended default and the honest failure mode — NOT defensive noise, do not "tidy" to `raw.x`.
    digestDates: raw.digestDates ?? true,
    digestOverdue: raw.digestOverdue ?? true,
    digestLife: raw.digestLife ?? true,
    digestThreads: raw.digestThreads ?? true,
  }
}

export const settingsRepo = {
  /** The signed-in user's settings row, or `null` when there is none. `null` is reachable, not
   *  paranoid: `applySeed` writes `settings` first (it's the row that must not be lost) and can
   *  still fail on a later write, landing a user in the app with zero settings rows — the exact
   *  state `src/shell/SeedNotice.tsx` exists to surface. Callers must not treat `null` as an error.
   *
   *  A SINGLETON read, not a paged list like `circlesRepo.list`/`captureNotesRepo.listAll`: the
   *  `settings` collection has `documentSecurity` and `applySeed` writes `ownerPermissions(userId)`,
   *  so the session client only ever sees its own row, and there is exactly one such row — nothing
   *  here can grow past a page.
   *
   *  `Query.orderAsc('$id'), Query.limit(1)`: `limit(1)` because one row is all there is.
   *  `orderAsc('$id')` because *if* a row were ever duplicated (a retried signup — `applySeed` is
   *  the only creation site, but it is not guarded), an unordered "take documents[0]" could return a
   *  different row on different calls, and `getCaptureData` reading one row while `setAiEnabled`
   *  writes the other would be a banner that flips back after every toggle. One deterministic query
   *  argument buys read/write agreement. */
  async get(databases: Databases): Promise<SettingsDoc | null> {
    const res = await databases.listDocuments<Models.Document & SettingsRow>(
      DB_ID, COLLECTIONS.settings, [Query.orderAsc('$id'), Query.limit(1)],
    )
    return res.documents.length === 0 ? null : toSettingsDoc(res.documents[0])
  },

  async update(databases: Databases, id: string, patch: SettingsPatch): Promise<SettingsDoc> {
    const raw = await databases.updateDocument<Models.Document & SettingsRow>(
      DB_ID, COLLECTIONS.settings, id, patch,
    )
    return toSettingsDoc(raw)
  },
}
