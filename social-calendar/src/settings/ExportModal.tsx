// M14 T7 fix wave (D-M14-6, D-M14-7, wave 46, after the T7 review): the export disclosure modal.
// Both export buttons route through this ONE modal component — D-M14-6: "Same shape for both
// buttons, so the modal and the download path are one mechanism" — and `downloadFile` is called
// ONLY from this modal's confirm, never from the export button's own click.
//
// The `.md` copy is D-M14-7's sentence VERBATIM: the export deliberately includes sensitive
// section content, so the user is told before the bytes leave. The `.ics` copy is its OWN,
// DIFFERENT sentence, because the `.md`'s claim (sensitive section CONTENT) is false of an iCal
// export (titles/dates only, no section content at all). The two copies differing is itself part
// of the oracle (D-M13-16 shape 2, at the copy level): a single hard-coded string cannot satisfy
// both assertions.
//
// No 'use client': purely presentational (props in, callbacks out, no hooks) — same choice
// `src/ui/Modal.tsx` itself makes; it is only ever mounted inside an already-'use client' subtree
// (PortabilityPanel).
import { tokens } from '@/src/design/tokens'
import { Modal } from '@/src/ui/Modal'
import { NeuButton } from '@/src/ui/NeuButton'

export type ExportKind = 'md' | 'ics'

const EXPORT_TITLE: Record<ExportKind, string> = {
  md: 'Export everything',
  ics: 'Export calendar',
}

// D-M14-7's sentence, verbatim, for the `.md` arm; the `.ics` arm's own sentence, spelled out at
// spec `:184-185` — the two MUST differ, so a single hard-coded copy cannot satisfy both oracles.
const EXPORT_COPY: Record<ExportKind, string> = {
  md: 'This file contains everything, including sections you marked sensitive. Treat it like the notebook it is.',
  ics: "Every person's events — their titles and dates — go into this file.",
}

export interface ExportModalProps {
  open: boolean
  kind: ExportKind
  pending: boolean
  onConfirm: () => void
  onClose: () => void
}

export function ExportModal({ open, kind, pending, onConfirm, onClose }: ExportModalProps): React.JSX.Element | null {
  if (!open) return null
  return (
    <Modal open onClose={onClose} title={EXPORT_TITLE[kind]}>
      <p style={{ margin: 0, fontFamily: tokens.font.body, fontSize: 13, color: tokens.text.body }}>
        {EXPORT_COPY[kind]}
      </p>
      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
        <NeuButton type="button" variant="ghost" disabled={pending} onClick={onClose}>
          Cancel
        </NeuButton>
        <NeuButton type="button" variant="cta" disabled={pending} onClick={onConfirm}>
          Export
        </NeuButton>
      </div>
    </Modal>
  )
}
