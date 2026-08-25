// M14 T7 (§15.2, D-M14-6, D-M14-20, D-M14-24/28): the portability panel.
//
// EXPORT (D-M14-6): both exports run on the SERVER and return a plain string — this view calls
// the action, gets text back, and hands it straight to `downloadFile`. NO Blob/anchor dance in
// this component; `downloadFile` (src/shell/downloadFile.ts, D-M14-20) is the ONE owner,
// repo-wide.
//
// EXPORT MODAL (fix wave, D-M14-6/D-M14-7, wave 46): both export buttons route through ONE
// `ExportModal` — clicking a button only opens it (sets `exportModal`); `downloadFile` is called
// ONLY from the modal's confirm (`confirmExport`), never from the button's own click. That is
// what "one mechanism" means.
//
// SAMPLE FILES LINE (T0 review finding 15): `public/**` is served at `/<path>`, and nothing else
// links these three fixtures, so a human running the User Test would otherwise have to know the
// path.
//
// IMPORT: the vCard and iCal arms run through the REAL `parseVCard`/`parseICal` (T3) and the
// REAL `planImport` (T4) — this component performs no matching/merging of its own — and open the
// `ImportPreviewModal` with the resulting plan AND the parser's `ParseResult.warnings`. The JSON
// arm is DIFFERENT (D-M14-24/28): it is D14's section-template import, routed straight through
// `parseVaultJson` -> `onImportTemplates`, with NO `ImportPlan` and NO preview modal — `planImport`
// covers contacts and events only. All three arms are wrapped in `try`/`catch` (D-M14-30(c)); the
// `.vcf` arm additionally pre-checks for an empty `circles` array (the ONLY arm that can reach
// `resolveNewPeopleCircleId`, via `planContactRow`'s create branch) with the specific fixable-cause
// copy — the `.ics` arm never resolves a circle, so it is not pre-checked.
//
// Client Component (owns the picked-file/preview/feedback state and every handler), so per
// node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md this
// needs 'use client'.
'use client'

import { useState } from 'react'
import { tokens } from '@/src/design/tokens'
import { NeuButton } from '@/src/ui/NeuButton'
import { downloadFile } from '@/src/shell/downloadFile'
import { parseVCard, parseICal, parseVaultJson, planImport } from '@/src/domain/portability'
import type { ImportPlan } from '@/src/domain/portability'
import { ImportPreviewModal } from './ImportPreviewModal'
import { ExportModal, type ExportKind } from './ExportModal'
import type { PersonDoc, CircleDoc, SectionDoc, EventDoc, SectionTemplate } from '@/src/data/schema'
import type { ApplyImportSummary } from '@/app/(app)/actions'

export interface PortabilityPanelProps {
  people: PersonDoc[]
  circles: CircleDoc[]
  sections: SectionDoc[]
  events: EventDoc[]
  onExportVault: () => Promise<{ markdown: string } | { error: string }>
  onExportCalendar: () => Promise<{ ics: string } | { error: string }>
  onApplyImport: (plan: ImportPlan) => Promise<ApplyImportSummary | { error: string }>
  onApplied: (summary: ApplyImportSummary) => void
  onImportTemplates: (templates: SectionTemplate[]) => Promise<{ ids: string[] } | { error: string }>
  onTemplatesImported: (ids: string[]) => void
}

// D-M14-30(d): `warnings` was read at exactly one place (the zero-items early return, `[0]`
// only) and never carried by the success path — a JSON file with a good template alongside a
// downgraded/skipped one reported "✓ Imported N sections." with no hint anything was downgraded,
// defeating sectionTemplates.ts's per-input `ordinal` traceability.
type Feedback = { message: string; ok: boolean; warnings: string[] }
type Preview = { plan: ImportPlan; warnings: string[] }

const linkStyle = { color: tokens.accent.indigoBright, fontFamily: tokens.font.body } as const

export function PortabilityPanel({
  people, circles, sections, events,
  onExportVault, onExportCalendar, onApplyImport, onApplied, onImportTemplates, onTemplatesImported,
}: PortabilityPanelProps): React.JSX.Element {
  const [exportError, setExportError] = useState('')
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [exportModal, setExportModal] = useState<ExportKind | null>(null)
  const [exportPending, setExportPending] = useState(false)

  // The ONLY place either export can fire `downloadFile` — invoked from `ExportModal`'s confirm,
  // never from a button's own onClick (F1 / D-M14-6's wave-46 obligation).
  async function confirmExport(kind: ExportKind) {
    if (exportPending) return
    setExportPending(true)
    setExportError('')
    try {
      if (kind === 'md') {
        const res = await onExportVault()
        if ('error' in res) setExportError(res.error)
        else downloadFile('social-calendar-export.md', res.markdown, 'text/markdown;charset=utf-8')
      } else {
        const res = await onExportCalendar()
        if ('error' in res) setExportError(res.error)
        else downloadFile('social-calendar.ics', res.ics, 'text/calendar;charset=utf-8')
      }
    } catch {
      setExportError(
        kind === 'md'
          ? 'Could not export your data. Please try again.'
          : 'Could not export your calendar. Please try again.',
      )
    } finally {
      setExportPending(false)
      setExportModal(null)
    }
  }

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    // Reset the input so picking the SAME file again still fires onChange.
    e.target.value = ''
    if (file === undefined) return

    setFeedback(null)
    setExportError('')
    const text = await file.text()
    const name = file.name.toLowerCase()
    const vault = { people, circles, sections, events }

    if (name.endsWith('.vcf')) {
      // D-M14-30(c): an unmatched contact reaches planContactRow's CREATE branch, which resolves
      // a circle to put them in — resolveNewPeopleCircleId throws on an empty circles array. Two
      // supported, reachable degraded states produce exactly this (a failed signup seed, or a
      // reset that wipes circles before reseeding), so this is checked explicitly, ahead of the
      // parse, with the actual fixable cause named — a generic catch below would say "something
      // went wrong" about a state the user can fix in one click.
      if (circles.length === 0) {
        setFeedback({
          message: 'Your account has no circles yet, so imported contacts have nowhere to go. Load the demo data or add a circle first.',
          ok: false, warnings: [],
        })
        return
      }
      try {
        const result = parseVCard(text)
        const plan = planImport({ contacts: result.items, events: [] }, vault)
        setPreview({ plan, warnings: result.warnings })
      } catch {
        setFeedback({ message: 'Could not import your contacts. Please try again.', ok: false, warnings: [] })
      }
      return
    }

    if (name.endsWith('.ics')) {
      // D-M14-30(c): the .ics arm never resolves a circle (planEventRow matches people only, by
      // first name — no circle involved), so the empty-circles precheck above does not apply
      // here. It still gets the same try/catch shape as every other arm, so a future throw
      // anywhere in the parse/plan chain has a surface instead of an unhandled rejection.
      try {
        const result = parseICal(text)
        const plan = planImport({ contacts: [], events: result.items }, vault)
        setPreview({ plan, warnings: result.warnings })
      } catch {
        setFeedback({ message: 'Could not import your events. Please try again.', ok: false, warnings: [] })
      }
      return
    }

    if (name.endsWith('.json')) {
      const result = parseVaultJson(text)
      if (result.items.length === 0) {
        setFeedback({ message: result.warnings[0] ?? 'No valid section definitions found.', ok: false, warnings: [] })
        return
      }
      try {
        const res = await onImportTemplates(result.items)
        if ('error' in res) {
          setFeedback({ message: res.error, ok: false, warnings: [] })
        } else {
          onTemplatesImported(res.ids)
          // D-M14-30(d): the warnings sectionTemplates.ts already computed for THIS import (a
          // malformed input skipped, an unknown type imported as Text, an empty candidate
          // skipped) travel WITH the success line — carried, never discarded, exactly the way
          // the .vcf/.ics arms already carry theirs into ImportPreviewModal.
          setFeedback({
            message: `✓ Imported ${result.items.length} section${result.items.length > 1 ? 's' : ''}.`,
            ok: true, warnings: result.warnings,
          })
        }
      } catch {
        setFeedback({ message: 'Could not import these sections. Please try again.', ok: false, warnings: [] })
      }
      return
    }

    setFeedback({ message: 'Unrecognized file type — pick a .vcf, .ics or .json file.', ok: false, warnings: [] })
  }

  return (
    <div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
        <NeuButton type="button" variant="soft" onClick={() => setExportModal('md')}>
          Export everything (.md)
        </NeuButton>
        <NeuButton type="button" variant="soft" onClick={() => setExportModal('ics')}>
          Export calendar (iCal)
        </NeuButton>
      </div>
      {exportError !== '' && (
        <div style={{ marginBottom: 14, fontSize: 12.5, color: tokens.accent.coral, fontFamily: tokens.font.body }}>
          {exportError}
        </div>
      )}

      <div style={{ marginBottom: 6 }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={{ fontSize: 11.5, letterSpacing: '.06em', textTransform: 'uppercase', color: tokens.text.label }}>
            Import everything
          </span>
          <input
            type="file"
            aria-label="Import file"
            accept=".vcf,.ics,.json"
            onChange={(e) => void handleFile(e)}
          />
        </label>
      </div>

      <p style={{ fontFamily: tokens.font.body, fontSize: 12, color: tokens.text.muted, margin: '6px 0 14px' }}>
        Sample files:{' '}
        <a href="/samples/contacts-sample.vcf" download style={linkStyle}>contacts-sample.vcf</a>
        {', '}
        <a href="/samples/events-sample.ics" download style={linkStyle}>events-sample.ics</a>
        {', '}
        <a href="/samples/sections-sample.json" download style={linkStyle}>sections-sample.json</a>
      </p>

      {feedback !== null && (
        <div role="alert" style={{ fontSize: 12.5, color: feedback.ok ? tokens.accent.teal : tokens.accent.coral, fontFamily: tokens.font.body }}>
          {feedback.message}
        </div>
      )}
      {feedback !== null && feedback.warnings.length > 0 && (
        <div>
          <div style={{ fontSize: 11.5, letterSpacing: '.06em', textTransform: 'uppercase', color: tokens.text.label, margin: '10px 0 6px' }}>
            Warnings
          </div>
          <ul aria-label="Warnings" style={{ margin: 0, paddingLeft: 18, color: tokens.accent.amber, fontFamily: tokens.font.body, fontSize: 12 }}>
            {feedback.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {exportModal !== null && (
        <ExportModal
          open
          kind={exportModal}
          pending={exportPending}
          onConfirm={() => void confirmExport(exportModal)}
          onClose={() => setExportModal(null)}
        />
      )}

      {preview !== null && (
        <ImportPreviewModal
          open
          plan={preview.plan}
          warnings={preview.warnings}
          onApply={onApplyImport}
          onApplied={(summary) => {
            onApplied(summary)
            setPreview(null)
          }}
          onClose={() => setPreview(null)}
        />
      )}
    </div>
  )
}
