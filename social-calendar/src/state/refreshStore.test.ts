import { describe, it, expect, beforeEach } from 'vitest'
import { useRefreshStore } from './refreshStore'

// M4 T7: the cross-cutting "an interaction was logged" refresh signal. Each mount-load
// surface (ScopeBar / profile page / global Timeline) subscribes to `logNonce` and includes
// it in its loader effect deps, so a `bumpLog()` (fired once after a SUCCESSFUL saveLog)
// re-runs those effects and refetches.
describe('useRefreshStore', () => {
  beforeEach(() => {
    useRefreshStore.setState({ logNonce: 0 })
  })

  it('starts at logNonce 0', () => {
    expect(useRefreshStore.getState().logNonce).toBe(0)
  })

  it('bumpLog increments the nonce (0 → 1 → 2)', () => {
    useRefreshStore.getState().bumpLog()
    expect(useRefreshStore.getState().logNonce).toBe(1)
    useRefreshStore.getState().bumpLog()
    expect(useRefreshStore.getState().logNonce).toBe(2)
  })
})
