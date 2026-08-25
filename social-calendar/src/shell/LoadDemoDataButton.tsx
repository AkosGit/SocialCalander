'use client'
import { useState } from 'react'
import { NeuButton } from '@/src/ui/NeuButton'
import { tokens } from '@/src/design/tokens'
import { loadDemoDataAction } from '@/app/(app)/actions'

/**
 * The app's only ADDITIVE demo-data affordance (T7, User Test; restored by D-M14-30(a) after
 * D-M14-29(a) briefly orphaned it — `ResetPanel` is destructive, "this cannot be undone", and
 * stays the only OTHER route to demo data). Seeds the §19 demo dataset into the signed-in user's
 * existing circles. Rendered by `SettingsView` at the end of its Reset section, below
 * `ResetPanel`. `onLoaded` defaults to a full reload because the ScopeBar in the layout won't
 * re-fetch on a client nav from Settings — a reload is the simplest way to surface the newly
 * seeded people when no injected callback is given. Kept injectable so tests (and SettingsView,
 * which wires it to the page's own refetch-and-remount path) can drive it without touching
 * `window.location`. Accepted exception (D-M14-30(a)): this component calls `loadDemoDataAction`
 * itself rather than taking it as a prop, departing from "actions injected as props" — it is
 * pre-existing, self-contained and already has its own tests; prop-injecting it is a later
 * refactor, not this sweep's business.
 */
export function LoadDemoDataButton({ onLoaded = () => window.location.reload() }: { onLoaded?: () => void }) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleClick() {
    setPending(true)
    setError(null)
    const result = await loadDemoDataAction()
    if ('error' in result) {
      setError(result.error)
      setPending(false)
      return
    }
    setPending(false)
    onLoaded()
  }

  return (
    <div style={{ marginTop: 24 }}>
      {error && (
        <p role="alert" style={{ fontSize: 12.5, color: tokens.accent.coral, margin: '0 0 10px' }}>{error}</p>
      )}
      <NeuButton type="button" variant="soft" disabled={pending} onClick={handleClick}>
        Load demo data
      </NeuButton>
    </div>
  )
}
