// M5 T6 / M14 T7 (D-M14-20): the one browser side effect (§7.4's .ics export, and M14's
// export-panel .md/.ics downloads) — isolated in its own module so every caller stays
// router-/action-/store-free and testable against pure domain functions. Generalised from M5's
// `downloadICS(filename, content)` (which hard-coded the iCal mime) to
// `downloadFile(filename, content, mime)`.
//
// This is the one owner for every path that goes through it (CalendarView's .ics export,
// SettingsView's export panel) — but wave 45 (D-M14-20) found that it is NOT the only Blob/anchor
// dance in the repo: a second, pre-existing one lives at `src/sections/SectionShareModal.tsx:51`
// (M3-era, its own independent Blob -> anchor -> click -> revoke for the section-library JSON
// export). That is a CARRIED RESIDUAL, out of this task's file set — not something this module's
// own callers add to.

/** Triggers a client-side file download of `content` as `filename`, with the given `mime` type.
 *  Isolated in its own module so every caller stays testable. */
export function downloadFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
