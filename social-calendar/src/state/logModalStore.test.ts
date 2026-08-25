import { describe, it, expect, beforeEach } from 'vitest'
import { useLogModalStore } from './logModalStore'

describe('useLogModalStore', () => {
  beforeEach(() => {
    useLogModalStore.setState({ open: false, personId: undefined })
  })

  it('defaults to a closed modal with no person', () => {
    expect(useLogModalStore.getState().open).toBe(false)
    expect(useLogModalStore.getState().personId).toBeUndefined()
  })

  it('openLog(personId) opens the modal pre-scoped to that person', () => {
    useLogModalStore.getState().openLog('lena')
    expect(useLogModalStore.getState()).toMatchObject({ open: true, personId: 'lena' })
  })

  it('openLog() with no arg opens the modal with no scoped person', () => {
    useLogModalStore.getState().openLog()
    expect(useLogModalStore.getState()).toMatchObject({ open: true, personId: undefined })
  })

  it('close() shuts the modal', () => {
    useLogModalStore.getState().openLog('lena')
    useLogModalStore.getState().close()
    expect(useLogModalStore.getState().open).toBe(false)
  })

  it('a second openLog replaces the pre-scoped person', () => {
    useLogModalStore.getState().openLog('a')
    useLogModalStore.getState().openLog('b')
    expect(useLogModalStore.getState()).toMatchObject({ open: true, personId: 'b' })
  })
})
