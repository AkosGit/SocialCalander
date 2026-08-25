// M14 T7 (D-M14-9…13, D-M14-11): the import preview modal — renders `planImport`'s `ImportPlan`
// (rows + events + counts) exactly as computed, and separately renders `ParseResult.warnings`
// from BOTH parse arms (vCard + iCal), passed in as `warnings`. `ImportPlan` has NO `warnings`
// field (removed wave 31, D-M14-11) precisely because nothing produces one — reaching for
// `plan.warnings` here would silently drop every parse warning the file produced. There is no
// third place: plan rows/events on one side, `warnings` on the other.
//
// `counts` is READ, never re-derived (D-M14-11: "the plan is data" — the preview the user
// approves and the writes that happen are the SAME object, so this component must not compute
// its own opinion of how many rows will create/merge/skip).
//
// `SkipReason` is a CLOSED vocabulary of six (D-M14-9…13) — `SKIP_REASON_COPY` below is a
// `Record<SkipReason, string>`, so a seventh reason is a compile error, not silently unrendered.
//
// F2/F3 fix wave (D-M14-11, wave 46, after the T7 review): every field of `ContactRow` that
// carries a decision is rendered, not just `fills`/`conflicts`/`reason`/`candidates`. `kind` is
// rendered per contact row AND per event row (a `create` and a `merge` row were otherwise
// visually identical). `contactSection` is rendered in BOTH its `op` arms, and its
// `PairConflict[]` renders on its own line, separate from the person-field `FieldConflict[]`
// line — the "two different places" `PairConflict`'s own type comment always meant.
//
// Whole-branch fix sweep (D-M14-30(b)): a Contact-section `fill` with EMPTY `pairs` is ordinary
// output — an incoming contact whose every Contact field CONFLICTS with what is stored, so
// nothing fills but something conflicts. The "Fills Contact:" line is length-gated on
// `contactSection.pairs.length > 0`, the same way `row.fills` (above) and `row.conflicts` (below
// this) already are — otherwise a conflicts-only fill rendered a dangling "Fills Contact: " with
// nothing after it, directly above a real "Contact conflicts:" line.
//
// Client Component (owns Confirm/Cancel + pending/error), so per node_modules/next/dist/docs/
// 01-app/01-getting-started/05-server-and-client-components.md this needs 'use client'.
'use client'

import { useState } from 'react'
import { tokens } from '@/src/design/tokens'
import { Modal } from '@/src/ui/Modal'
import { NeuButton } from '@/src/ui/NeuButton'
import type { ImportPlan, ContactRow, EventRow, SkipReason } from '@/src/domain/portability'
import type { ApplyImportSummary } from '@/app/(app)/actions'

export interface ImportPreviewModalProps {
  open: boolean
  plan: ImportPlan
  warnings: string[]
  onApply: (plan: ImportPlan) => Promise<ApplyImportSummary | { error: string }>
  onApplied: (summary: ApplyImportSummary) => void
  onClose: () => void
}

// Six members, exactly D-M14-9…13's closed vocabulary. `'no separator'` is unreachable from
// `planImport` itself (T3 filters it out before an IncomingEvent can exist) but stays here
// because a fixture — and, in principle, a future caller — can still carry it, and "render each;
// do not invent copy for a seventh" applies to the type, not to what's reachable today.
const SKIP_REASON_COPY: Record<SkipReason, string> = {
  ambiguous: 'Ambiguous — matches more than one person',
  'nothing to import': 'Nothing new to import',
  'no separator': 'No " — " separator in the event line',
  'no match': 'No matching person found',
  'ambiguous first name': 'Matches more than one person by first name',
  duplicate: 'Already on your calendar',
}

// Fix wave F3 (D-M14-11, wave 46): "every field of ContactRow that carries a decision is
// rendered" — `kind` per contact row and per event row. A `create` row and a `merge` row that are
// otherwise identical must be distinguishable by this label alone.
const CONTACT_KIND_LABEL: Record<ContactRow['kind'], string> = {
  create: 'New contact',
  merge: 'Merge into existing person',
  skip: 'Skipped',
}
const EVENT_KIND_LABEL: Record<EventRow['kind'], string> = {
  create: 'New event',
  skip: 'Skipped',
}

const rowStyle = {
  padding: '10px 0', borderBottom: '1px solid rgba(0,0,0,.2)',
  fontFamily: tokens.font.body, fontSize: 12.5, color: tokens.text.body,
} as const

function ContactRowLine({ row }: { row: ContactRow }) {
  const contactSection = row.contactSection
  return (
    <div data-testid="contact-row" style={rowStyle}>
      <div style={{ fontWeight: 600, color: tokens.text.title }}>{row.sourceName}</div>
      <div style={{ color: tokens.text.label, fontSize: 11, letterSpacing: '.04em', textTransform: 'uppercase' }}>
        {CONTACT_KIND_LABEL[row.kind]}
      </div>
      {row.kind === 'skip' && row.reason !== '' && (
        <div style={{ color: tokens.accent.amber }}>{SKIP_REASON_COPY[row.reason]}</div>
      )}
      {row.candidates.length > 0 && (
        <div style={{ color: tokens.text.muted }}>{row.candidates.join(', ')}</div>
      )}
      {row.fills.length > 0 && (
        <div style={{ color: tokens.text.muted }}>
          Fills: {row.fills.map((f) => `${f.field}: ${f.value}`).join('; ')}
        </div>
      )}
      {row.conflicts.length > 0 && (
        <div style={{ color: tokens.accent.coral }}>
          Conflicts: {row.conflicts.map((c) => `${c.field}: ${c.mine} vs ${c.theirs}`).join('; ')}
        </div>
      )}
      {contactSection !== null && contactSection.op === 'create' && (
        <div style={{ color: tokens.text.muted }}>
          Adds a Contact section: {contactSection.pairs.map((p) => `${p.k}: ${p.v}`).join('; ')}
        </div>
      )}
      {contactSection !== null && contactSection.op === 'fill' && contactSection.pairs.length > 0 && (
        <div style={{ color: tokens.text.muted }}>
          Fills Contact: {contactSection.pairs.map((p) => `${p.k}: ${p.v}`).join('; ')}
        </div>
      )}
      {contactSection !== null && contactSection.op === 'fill' && contactSection.conflicts.length > 0 && (
        <div style={{ color: tokens.accent.coral }}>
          Contact conflicts: {contactSection.conflicts.map((c) => `${c.k}: ${c.mine} vs ${c.theirs}`).join('; ')}
        </div>
      )}
    </div>
  )
}

function EventRowLine({ row }: { row: EventRow }) {
  return (
    <div data-testid="event-row" style={rowStyle}>
      <div style={{ fontWeight: 600, color: tokens.text.title }}>{row.sourceSummary}</div>
      <div style={{ color: tokens.text.label, fontSize: 11, letterSpacing: '.04em', textTransform: 'uppercase' }}>
        {EVENT_KIND_LABEL[row.kind]}
      </div>
      {row.kind === 'create' && (
        <div style={{ color: tokens.text.muted }}>{row.title} — {row.date}</div>
      )}
      {row.kind === 'skip' && row.reason !== '' && (
        <div style={{ color: tokens.accent.amber }}>{SKIP_REASON_COPY[row.reason]}</div>
      )}
    </div>
  )
}

export function ImportPreviewModal({ open, plan, warnings, onApply, onApplied, onClose }: ImportPreviewModalProps): React.JSX.Element | null {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  if (!open) return null

  async function handleImport() {
    if (pending) return
    setPending(true)
    setError('')
    try {
      const res = await onApply(plan)
      if ('error' in res) setError(res.error)
      else {
        onApplied(res)
        onClose()
      }
    } catch {
      setError('Could not import. Please try again.')
    } finally {
      setPending(false)
    }
  }

  return (
    <Modal open onClose={onClose} title="Review import">
      <div style={{ fontFamily: tokens.font.body, fontSize: 13, color: tokens.text.body, fontWeight: 600 }}>
        {plan.counts.create} to create, {plan.counts.merge} to merge, {plan.counts.skip} to skip
      </div>

      {plan.rows.length > 0 && (
        <div>
          {plan.rows.map((row, i) => (
            <ContactRowLine key={i} row={row} />
          ))}
        </div>
      )}

      {plan.events.length > 0 && (
        <div>
          {plan.events.map((row, i) => (
            <EventRowLine key={i} row={row} />
          ))}
        </div>
      )}

      {warnings.length > 0 && (
        <div>
          <div style={{ fontSize: 11.5, letterSpacing: '.06em', textTransform: 'uppercase', color: tokens.text.label, margin: '10px 0 6px' }}>
            Warnings
          </div>
          <ul aria-label="Warnings" style={{ margin: 0, paddingLeft: 18, color: tokens.accent.amber, fontFamily: tokens.font.body, fontSize: 12 }}>
            {warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {error !== '' && (
        <div role="alert" style={{ fontSize: 12.5, color: tokens.accent.coral, fontFamily: tokens.font.body }}>
          {error}
        </div>
      )}

      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
        <NeuButton type="button" variant="ghost" disabled={pending} onClick={onClose}>
          Cancel
        </NeuButton>
        <NeuButton type="button" variant="cta" disabled={pending} onClick={() => void handleImport()}>
          Import
        </NeuButton>
      </div>
    </Modal>
  )
}
