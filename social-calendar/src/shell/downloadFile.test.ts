import { describe, it, expect, vi, afterEach } from 'vitest'
import { downloadFile } from './downloadFile'

// M5 T6 / M14 T7 (D-M14-20): the one browser side effect (the Blob/anchor dance) — isolated in
// its own module so every caller (CalendarView's .ics export, SettingsView's export panel) stays
// testable against pure domain functions. Generalised from the M5 `downloadICS(filename, content)`
// to `downloadFile(filename, content, mime)`.
//
// This module is the one owner for every path that goes through it. One pre-existing second copy
// of the dance remains at `src/sections/SectionShareModal.tsx:51` (M3-era), a carried residual per
// D-M14-20 — corrected here (C3, closing review) after F13 fixed the same false "unit-tested
// exactly once" / "a second copy never has to exist" claim in `downloadFile.ts`'s own header and
// JSDoc but left this file's identical claim standing; `SectionShareModal.test.tsx:60-81` unit-
// tests that second copy, so the dance is unit-tested TWICE, not once, and a second copy DOES
// exist.

describe('downloadFile', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('creates a Blob of the PASSED mime type, sets download to the filename, clicks the anchor, removes it, and revokes the object URL', async () => {
    const createObjectURL = vi.fn().mockReturnValue('blob:fake-url')
    const revokeObjectURL = vi.fn()
    URL.createObjectURL = createObjectURL
    URL.revokeObjectURL = revokeObjectURL

    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const appendSpy = vi.spyOn(document.body, 'appendChild')
    const removeSpy = vi.spyOn(document.body, 'removeChild')

    // N9's own fixture ('BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n') is ALL UPPERCASE, so
    // `content.toUpperCase()` is a no-op on it and an exact-text assertion cannot catch that
    // mutation from this content alone (verified: 'BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n'.toUpperCase()
    // === itself). `SUMMARY:Sprint sync` adds lowercase so the mutation actually changes the bytes.
    downloadFile('social-calendar.ics', 'BEGIN:VCALENDAR\r\nSUMMARY:Sprint sync\r\nEND:VCALENDAR\r\n', 'text/calendar;charset=utf-8')

    expect(createObjectURL).toHaveBeenCalledTimes(1)
    const blobArg = createObjectURL.mock.calls[0][0] as Blob
    expect(blobArg).toBeInstanceOf(Blob)
    expect(blobArg.type).toBe('text/calendar;charset=utf-8')
    // N9: `blobArg.size` only pinned the byte LENGTH, not the bytes — `content.toUpperCase()` and
    // a reversed `content` are both length-preserving and both survived the whole suite. Reading
    // the Blob's own bytes back pins the content itself.
    await expect(blobArg.text()).resolves.toBe('BEGIN:VCALENDAR\r\nSUMMARY:Sprint sync\r\nEND:VCALENDAR\r\n')

    expect(clickSpy).toHaveBeenCalledTimes(1)

    // The anchor passed to appendChild/removeChild/click carries the filename and href.
    const appendedAnchor = appendSpy.mock.calls[0][0] as HTMLAnchorElement
    expect(appendedAnchor.tagName).toBe('A')
    expect(appendedAnchor.download).toBe('social-calendar.ics')
    expect(appendedAnchor.href).toBe('blob:fake-url')

    expect(removeSpy).toHaveBeenCalledTimes(1)
    expect(removeSpy.mock.calls[0][0]).toBe(appendedAnchor)

    expect(revokeObjectURL).toHaveBeenCalledWith('blob:fake-url')
  })

  // D-M13-16 shape 2 (differing members): a SECOND, DIFFERENT mime, distinct from the .ics case
  // above, proves the mime argument is actually THREADED through to the Blob rather than
  // hard-coded to 'text/calendar;charset=utf-8' — the one hazard a plain move/rename would not
  // catch, and the exact shape D-M14-20 requires (CalendarView passes the iCal mime, SettingsView
  // passes 'text/markdown;charset=utf-8' for the export panel).
  it('threads a DIFFERENT mime straight through — not hard-coded to the .ics type', () => {
    const createObjectURL = vi.fn().mockReturnValue('blob:fake-url-2')
    URL.createObjectURL = createObjectURL
    URL.revokeObjectURL = vi.fn()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    downloadFile('export.md', '# Social Calendar export', 'text/markdown;charset=utf-8')

    const blobArg = createObjectURL.mock.calls[0][0] as Blob
    expect(blobArg.type).toBe('text/markdown;charset=utf-8')
  })
})
