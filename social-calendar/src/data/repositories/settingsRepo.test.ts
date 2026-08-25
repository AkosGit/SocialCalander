import { describe, it, expect, vi } from 'vitest'
import { Query, type Databases } from 'node-appwrite'
import { settingsRepo } from './settingsRepo'
import { DB_ID, COLLECTIONS } from '../schema'

type ListDocuments = (
  databaseId: string, collectionId: string, queries?: string[],
) => Promise<{ documents: object[] }>
type UpdateDocument = (
  databaseId: string, collectionId: string, documentId: string, data?: object,
) => Promise<object>

function rawSettings(overrides: Record<string, unknown> = {}) {
  return {
    $id: 's1',
    appLock: false,
    e2eSync: false,
    hideSensitive: false,
    ai: false,
    userTimezone: 'Europe/Vienna',
    digestDay: 'Sunday',
    digestTime: '09:00',
    digestDates: true,
    digestOverdue: true,
    digestLife: true,
    digestThreads: true,
    ...overrides,
  }
}

describe('settingsRepo.get', () => {
  it('issues exactly [Query.orderAsc($id), Query.limit(1)] against COLLECTIONS.settings', async () => {
    const listDocuments = vi.fn<ListDocuments>(async () => ({ documents: [rawSettings()] }))
    const databases = { listDocuments } as unknown as Databases

    await settingsRepo.get(databases)

    expect(listDocuments.mock.calls[0][0]).toBe(DB_ID)
    expect(listDocuments.mock.calls[0][1]).toBe(COLLECTIONS.settings)
    expect(listDocuments.mock.calls[0][2]).toEqual([Query.orderAsc('$id'), Query.limit(1)])
  })

  it('maps a raw row to SettingsDoc with all twelve fields present and correct', async () => {
    const listDocuments = vi.fn<ListDocuments>(async () => ({
      documents: [rawSettings({
        $id: 's9', appLock: true, e2eSync: true, hideSensitive: true, ai: true,
        userTimezone: 'America/New_York', digestDay: 'Monday', digestTime: '18:30',
        digestDates: false, digestOverdue: false, digestLife: false, digestThreads: false,
      })],
    }))
    const databases = { listDocuments } as unknown as Databases

    const result = await settingsRepo.get(databases)

    expect(result).toEqual({
      $id: 's9', appLock: true, e2eSync: true, hideSensitive: true, ai: true,
      userTimezone: 'America/New_York', digestDay: 'Monday', digestTime: '18:30',
      digestDates: false, digestOverdue: false, digestLife: false, digestThreads: false,
    })
  })

  // Residual M9-T4-N1: the mapper test above sets all four booleans to `true`, so `appLock`,
  // `e2eSync`, `hideSensitive` and `ai` are mutually INTERCHANGEABLE in it — a 3-cycle,
  // `hideSensitive ← appLock`, `hideSensitive ← ai`, and a hard-coded `true` all survived every M9
  // assertion that reads a mapped SettingsDoc. Only `ai` and the three strings were really pinned.
  // Four booleans cannot be mutually distinct within one row, so this is the complementary fixture:
  // between the two rows every boolean pair differs in at least one row, which is exactly what a
  // permutation needs to break. `hideSensitive` is a PRIVACY flag and M14 inherits this mapper
  // unchanged, so a silent swap here is the one that costs the most later.
  // It takes THREE rows, and the count is not arbitrary. Two fields can be swapped undetected
  // exactly when their value-vectors across the fixture rows are equal, and a field can be
  // hard-coded to a literal undetected exactly when its vector is constant. Over k rows there are
  // 2^k vectors of which 2 are constant, so four fields need 2^k − 2 ≥ 4, i.e. k ≥ 3. These are:
  //   appLock (T,T,F)   e2eSync (T,F,T)   hideSensitive (F,T,T)   ai (T,F,F)
  // — pairwise distinct, none constant. That kills all six swaps, the 3-cycle, and both literals in
  // all four positions (verified by an exhaustive sweep). Before this, the mapper test set all four
  // to `true`, which made them mutually interchangeable; `hideSensitive` is a PRIVACY flag and M14
  // inherits this mapper unchanged, so a silent swap here is the one that costs the most later.
  it('maps each boolean to its OWN field: three rows whose value-vectors are pairwise distinct and none constant', async () => {
    const listDocuments = vi
      .fn<ListDocuments>()
      .mockResolvedValueOnce({ documents: [rawSettings({ $id: 'sA', appLock: true, e2eSync: true, hideSensitive: false, ai: true })] })
      .mockResolvedValueOnce({ documents: [rawSettings({ $id: 'sB', appLock: true, e2eSync: false, hideSensitive: true, ai: false })] })
      .mockResolvedValueOnce({ documents: [rawSettings({ $id: 'sC', appLock: false, e2eSync: true, hideSensitive: true, ai: false })] })
    const databases = { listDocuments } as unknown as Databases

    expect(await settingsRepo.get(databases)).toMatchObject({
      $id: 'sA', appLock: true, e2eSync: true, hideSensitive: false, ai: true,
    })
    expect(await settingsRepo.get(databases)).toMatchObject({
      $id: 'sB', appLock: true, e2eSync: false, hideSensitive: true, ai: false,
    })
    expect(await settingsRepo.get(databases)).toMatchObject({
      $id: 'sC', appLock: false, e2eSync: true, hideSensitive: true, ai: false,
    })
  })

  it('returns null when documents is []', async () => {
    const listDocuments = vi.fn<ListDocuments>(async () => ({ documents: [] }))
    const databases = { listDocuments } as unknown as Databases

    expect(await settingsRepo.get(databases)).toBeNull()
  })

  it('returns the mapped first document when one is returned', async () => {
    const listDocuments = vi.fn<ListDocuments>(async () => ({ documents: [rawSettings({ $id: 's1', ai: true })] }))
    const databases = { listDocuments } as unknown as Databases

    const result = await settingsRepo.get(databases)

    expect(result?.$id).toBe('s1')
    expect(result?.ai).toBe(true)
  })
})

// M11 D-M11-4: a missing digest boolean attribute (a live instance whose setup:appwrite has not been
// re-run) reads as `true`, not `false` — the honest "show everything" degradation. Both directions
// below are required, and they catch different mutations (verified 2026-07-31, T0 re-review G2 — the
// previous wording claimed the omit-direction test "can't detect the `??` being changed to `??
// false`", which is false: `??` only substitutes on a nullish left side, so the omit test catches
// BOTH the coalesce being deleted and its fallback being changed to anything else, `?? false`
// included). The omit-direction test (each key deleted entirely) catches the `?? true` coalesce being
// removed, and its fallback being changed to any other value. The stored-false test (each key set to
// `false` in an otherwise-complete row) catches a direction the omit test cannot: the mapping being
// replaced by a hardcoded `true` regardless of the raw row, and cross-wiring — e.g. `digestLife:
// raw.digestOverdue ?? true` — where a stored `false` on the correct key would silently not be read.
describe('settingsRepo.get — digest boolean defaults (D-M11-4)', () => {
  const DIGEST_KEYS = ['digestDates', 'digestOverdue', 'digestLife', 'digestThreads'] as const

  it.each(DIGEST_KEYS)('defaults %s to true when the raw row omits it entirely', async (key) => {
    const raw = rawSettings()
    delete (raw as Record<string, unknown>)[key]
    const listDocuments = vi.fn<ListDocuments>(async () => ({ documents: [raw] }))
    const databases = { listDocuments } as unknown as Databases

    const result = await settingsRepo.get(databases)

    expect(result?.[key]).toBe(true)
  })

  it.each(DIGEST_KEYS)('keeps a stored false for %s rather than defaulting it to true', async (key) => {
    const listDocuments = vi.fn<ListDocuments>(async () => ({ documents: [rawSettings({ [key]: false })] }))
    const databases = { listDocuments } as unknown as Databases

    const result = await settingsRepo.get(databases)

    expect(result?.[key]).toBe(false)
  })
})

describe('settingsRepo.update', () => {
  it('calls updateDocument with the settings collection, the given id, and a data object that toEqual({ ai: true }) exactly', async () => {
    const updateDocument = vi.fn<UpdateDocument>(async () => rawSettings({ ai: true }))
    const databases = { updateDocument } as unknown as Databases

    await settingsRepo.update(databases, 's1', { ai: true })

    expect(updateDocument.mock.calls[0][0]).toBe(DB_ID)
    expect(updateDocument.mock.calls[0][1]).toBe(COLLECTIONS.settings)
    expect(updateDocument.mock.calls[0][2]).toBe('s1')
    expect(updateDocument.mock.calls[0][3]).toEqual({ ai: true })
  })

  // M11 D-M11-4: the config form writes day/time/toggles through one narrowed SettingsPatch. This is
  // the §7.3 oracle — it fails if ANY of the seven Pick members (ai, digestDay, digestTime,
  // digestDates, digestOverdue, digestLife, digestThreads) is ever dropped, because the inline
  // literal below is excess-property-checked against SettingsPatch at this exact call site. (T0 fix
  // wave, F3: the prior version of this test only carried digestDay + digestDates, so removing
  // digestTime/digestOverdue/digestLife/digestThreads from the Pick left both tsc and vitest green —
  // neither this file nor any production call site outside this test ever named them.)
  it('passes a patch carrying all seven SettingsPatch members straight through to updateDocument\'s payload, unchanged', async () => {
    const updateDocument = vi.fn<UpdateDocument>(async () => rawSettings({
      ai: true, digestDay: 'Saturday', digestTime: '09:00',
      digestDates: false, digestOverdue: false, digestLife: false, digestThreads: false,
    }))
    const databases = { updateDocument } as unknown as Databases

    await settingsRepo.update(databases, 's1', {
      ai: true, digestDay: 'Saturday', digestTime: '09:00',
      digestDates: false, digestOverdue: false, digestLife: false, digestThreads: false,
    })

    expect(updateDocument.mock.calls[0][3]).toEqual({
      ai: true, digestDay: 'Saturday', digestTime: '09:00',
      digestDates: false, digestOverdue: false, digestLife: false, digestThreads: false,
    })
  })

  it('returns the mapped document from the response, not its input', async () => {
    const updateDocument = vi.fn<UpdateDocument>(async () => rawSettings({ $id: 's1', ai: false }))
    const databases = { updateDocument } as unknown as Databases

    const result = await settingsRepo.update(databases, 's1', { ai: true })

    expect(result.ai).toBe(false)
  })

  // D-M14-1: SettingsPatch widens by exactly one key, hideSensitive. This is the compile-time proof
  // that the widening landed — a caller writing `{ hideSensitive: true }` alone must type-check
  // (it would be a TS excess/mismatched-property error against the pre-M14 seven-key Pick) and must
  // pass straight through to updateDocument's payload unchanged, same as every other patch member.
  it('accepts hideSensitive alone in a patch (D-M14-1) and passes it straight through to updateDocument\'s payload', async () => {
    const updateDocument = vi.fn<UpdateDocument>(async () => rawSettings({ hideSensitive: true }))
    const databases = { updateDocument } as unknown as Databases

    await settingsRepo.update(databases, 's1', { hideSensitive: true })

    expect(updateDocument.mock.calls[0][3]).toEqual({ hideSensitive: true })
  })

  // D-AL-5: the M16 widening. Same compile-time proof shape as hideSensitive above — a caller
  // writing `{ appLock: true }` alone must type-check, and must pass straight through unchanged.
  it('accepts appLock alone in a patch (D-AL-5 — the settings row is live from M16)', async () => {
    const updateDocument = vi.fn<UpdateDocument>(async () => rawSettings({ appLock: true }))
    const databases = { updateDocument } as unknown as Databases

    await settingsRepo.update(databases, 's1', { appLock: true })

    expect(updateDocument.mock.calls[0][3]).toEqual({ appLock: true })
  })

  // D-M14-1's EXCLUSION half (T1 review, Fix 2), NARROWED by M16 sub-project 3: `appLock` LEFT
  // this list when app-lock shipped — D-AL-5, the stored flag records the user's PREFERENCE while
  // the device's own credential decides the gate (D-AL-3), so a `true` here can never lock out a
  // device that never enrolled. The positive half is the test above. `e2eSync` and `userTimezone`
  // stay OUT, each for its own reason — `e2eSync` (D-M14-3: was D4's tiered content encryption
  // for M15, cancelled in M16.0 — now inert), `userTimezone`
  // (signup-owned: written once by `seedNewUser`, no planned write path). This is a compile-time-only
  // property — a wider Pick has no runtime shape a vitest assertion could ever observe — so the
  // oracle is `tsc --noEmit`, not this test's runtime pass/fail. Each inline object literal below is
  // excess-property-checked against SettingsPatch at its own call site, so `@ts-expect-error` is
  // required there; widen the Pick to admit any one of these three keys and that directive becomes
  // an "unused '@ts-expect-error' directive" tsc error, failing DoD gate 2. House precedent for the
  // pattern: src/data/seed.test.ts:646, src/capture/CaptureView.test.tsx:131.
  it('rejects e2eSync and userTimezone in a patch (D-M14-1\'s exclusion half, narrowed by M16) — must not compile', () => {
    const databases = {} as Databases
    function mutatePatch(): void {
      // @ts-expect-error e2eSync stays out of SettingsPatch (D-M14-3: was D4's tiered content encryption for M15, cancelled M16.0; field now inert).
      void settingsRepo.update(databases, 's1', { e2eSync: true })
      // @ts-expect-error userTimezone stays out of SettingsPatch (signup-owned: seedNewUser writes it once; no planned write path).
      void settingsRepo.update(databases, 's1', { userTimezone: 'Europe/Vienna' })
    }
    void mutatePatch
  })
})
