import { describe, it, expect, vi, beforeEach } from 'vitest'
import { requestProposal } from './aiProposeClient'
import type { CaptureNoteDoc } from '@/src/data/schema'

// M10 T7 (D-M10-17 §4, brief §1/§5). The propose transport's own tests — no rendering, no
// `CaptureView`, just `fetch` stubbed globally (the `app/(app)/actions.test.ts` / `gemini.test.ts`
// house pattern) so no test here ever touches the network.

const fetchMock = vi.fn()
vi.stubGlobal('fetch', fetchMock)

beforeEach(() => {
  fetchMock.mockReset()
})

function okJsonResponse(payload: unknown) {
  return { ok: true, json: vi.fn(async () => payload) }
}

function notOkJsonResponse(status: number, payload: unknown) {
  return { ok: false, status, json: vi.fn(async () => payload) }
}

function note(overrides: Partial<CaptureNoteDoc> = {}): CaptureNoteDoc {
  return {
    $id: 'n1', text: 'Felix sent the deck', personId: 'felix', state: 'pending', source: 'text',
    durationSec: 0, capturedAt: '2026-07-30T00:00:00.000Z', proposal: null,
    updatedAt: '2026-07-30T00:00:00.000Z',
    ...overrides,
  }
}

describe('requestProposal', () => {
  it('POSTs to /api/ai/propose with Content-Type application/json and a body of EXACTLY { noteId }', async () => {
    fetchMock.mockResolvedValue(okJsonResponse({ note: note() }))

    await requestProposal('n1')

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/ai/propose')
    expect(init.method).toBe('POST')
    expect(init.headers['Content-Type']).toBe('application/json')
    const parsedBody = JSON.parse(init.body)
    // Exactly one key (D-M10-14 §2) — an assertion that merely checked `noteId` is present would
    // not catch an extra key riding along (e.g. a future edit that also posts note text).
    expect(Object.keys(parsedBody)).toEqual(['noteId'])
    expect(parsedBody.noteId).toBe('n1')
  })

  it('resolves { note } parsed from the body on a 200 response', async () => {
    const returned = note({
      $id: 'n1',
      proposal: {
        sectionId: 's0', sectionTitle: 'Personal Info', label: 'Employer', key: 'Employer',
        value: 'Loop Studio', summary: 'New job → Loop Studio',
      },
    })
    fetchMock.mockResolvedValue(okJsonResponse({ note: returned }))

    const result = await requestProposal('n1')

    expect(result).toEqual({ note: returned })
  })

  it('resolves { error } from the body\'s own error string on a non-2xx response', async () => {
    fetchMock.mockResolvedValue(notOkJsonResponse(403, { error: 'AI auto-filing is turned off.' }))

    const result = await requestProposal('n1')

    expect(result).toEqual({ error: 'AI auto-filing is turned off.' })
  })

  it('resolves a generic { error } on a non-2xx response whose body carries no error string', async () => {
    fetchMock.mockResolvedValue(notOkJsonResponse(500, {}))

    const result = await requestProposal('n1')

    expect(result).toHaveProperty('error')
    expect(typeof (result as { error: string }).error).toBe('string')
    expect((result as { error: string }).error.length).toBeGreaterThan(0)
  })

  it('resolves a generic { error } — not the value itself — when a non-2xx body\'s "error" key is not a string', async () => {
    // I1 (self-audit): `'error' in body` alone would accept a non-string error value (e.g. `{
    // error: 404 }`) and hand a number back to CaptureView as if it were user-facing copy.
    fetchMock.mockResolvedValue(notOkJsonResponse(500, { error: 404 }))

    const result = await requestProposal('n1')

    expect(result).toEqual({ error: expect.any(String) })
    expect((result as { error: string }).error).not.toBe(404)
  })

  it('resolves { error } and never throws when fetch itself rejects (network down)', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'))

    await expect(requestProposal('n1')).resolves.toEqual({ error: expect.any(String) })
  })

  it('resolves { error } and never throws when the 200 response body is not JSON', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: vi.fn(async () => { throw new Error('Unexpected token <') }) })

    await expect(requestProposal('n1')).resolves.toEqual({ error: expect.any(String) })
  })

  it('resolves { error } and never throws when a non-2xx response body is not JSON', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500, json: vi.fn(async () => { throw new Error('bad') }) })

    await expect(requestProposal('n1')).resolves.toEqual({ error: expect.any(String) })
  })

  // I2 (T7 review, D-M10-17 §4). "Never throws" was not total: the 200 branch handed the parsed
  // body straight to the caller with no shape check, unlike the non-2xx branch just above, which
  // already validates its `error` key. T4's route cannot produce either shape today, but the
  // narrowing belongs at the wire (this module), not at a call site that trusts it.
  it('resolves { error } — never throws — when a 200 response body is null (I2, D-M10-17 §4)', async () => {
    // Pre-fix this threw `TypeError: Cannot read properties of null (reading 'note')` from inside
    // `(body as { note }).note` — a thrown exception is worse than a caught { error }: it is not
    // even reachable through requestProposal's own promise-rejection path, since the throw happens
    // synchronously inside the resolved `.then`, so nothing here can degrade to a rejected promise.
    fetchMock.mockResolvedValue(okJsonResponse(null))

    await expect(requestProposal('n1')).resolves.toEqual({ error: expect.any(String) })
  })

  it('resolves { error } — not { note: undefined } — when a 200 response body carries no "note" key (I2, D-M10-17 §4)', async () => {
    // Pre-fix this resolved `{ note: undefined }` — a shape that is NOT `'error' in res`, so
    // CaptureView's maybeProposeFor would read `res.note.$id` and throw from inside a setNotes
    // updater, past the .catch meant to swallow transport failures (verified against CaptureView
    // separately — see the CaptureView.test.tsx propose-trigger block).
    fetchMock.mockResolvedValue(okJsonResponse({}))

    const result = await requestProposal('n1')

    expect(result).toEqual({ error: expect.any(String) })
    expect(result).not.toHaveProperty('note')
  })

  it('resolves { error } when a 200 response body carries a "note" key that is not an object (I2, D-M10-17 §4)', async () => {
    // A string/number "note" would satisfy `'note' in body` but is not a CaptureNoteDoc — the same
    // untrusted-body reasoning extended one level deeper than the bare presence check.
    fetchMock.mockResolvedValue(okJsonResponse({ note: 'not-a-note' }))

    await expect(requestProposal('n1')).resolves.toEqual({ error: expect.any(String) })
  })
})
