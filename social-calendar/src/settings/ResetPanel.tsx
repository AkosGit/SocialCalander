// M14 T7 (§15.2, D-M14-18, D-M14-19): "Reset demo data" — destructive, behind D-M14-19's
// two-step in-place confirm (no `window.confirm` — the codebase has zero calls to it). The
// description is D-M14-18's HONEST copy: "Deletes everything in your account and reloads the
// demo data." — NOT §15.2's prototype copy ("Clears everything saved on this device and reloads
// the demo data"), which describes a local store (IndexedDB) this build does not ship until M16
// — shipping that sentence verbatim would be a lie to the user about what "everywhere" means.
//
// `onReset` is `resetDemoAction` (T5), injected as a prop; `onReloaded` lets the page (T8)
// decide what "reloaded" means (a full reload, a refetch, etc.) — this component has no opinion.
'use client'

import { useState } from 'react'
import { tokens } from '@/src/design/tokens'
import { NeuButton } from '@/src/ui/NeuButton'

export interface ResetPanelProps {
  onReset: () => Promise<{ created: number } | { error: string }>
  onReloaded: () => void
}

export function ResetPanel({ onReset, onReloaded }: ResetPanelProps): React.JSX.Element {
  const [confirming, setConfirming] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function handleConfirm() {
    if (pending) return
    setPending(true)
    setError('')
    try {
      const res = await onReset()
      if ('error' in res) setError(res.error)
      else {
        setConfirming(false)
        onReloaded()
      }
    } catch {
      setError('Could not reset your demo data. Please try again.')
    } finally {
      setPending(false)
    }
  }

  return (
    <div>
      <p style={{ fontFamily: tokens.font.body, fontSize: 12.5, color: tokens.text.muted, margin: '0 0 14px' }}>
        Deletes everything in your account and reloads the demo data.
      </p>

      {confirming ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ color: tokens.accent.coral, fontFamily: tokens.font.body, fontSize: 12.5 }}>
            Reset demo data — this cannot be undone
          </span>
          <NeuButton type="button" disabled={pending} onClick={() => void handleConfirm()} style={{ color: tokens.accent.coral }}>
            Confirm
          </NeuButton>
          <NeuButton type="button" variant="ghost" disabled={pending} onClick={() => setConfirming(false)}>
            Cancel
          </NeuButton>
        </div>
      ) : (
        <NeuButton type="button" disabled={pending} onClick={() => setConfirming(true)} style={{ color: tokens.accent.coral }}>
          Reset demo data
        </NeuButton>
      )}

      {error !== '' && (
        <div role="alert" style={{ marginTop: 12, fontSize: 12.5, color: tokens.accent.coral, fontFamily: tokens.font.body }}>
          {error}
        </div>
      )}
    </div>
  )
}
