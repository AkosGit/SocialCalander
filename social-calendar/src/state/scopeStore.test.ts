import { describe, it, expect, beforeEach } from 'vitest'
import { useScopeStore } from './scopeStore'
import { EVERYONE } from '../domain/scope'

describe('useScopeStore', () => {
  beforeEach(() => {
    useScopeStore.setState({ scope: EVERYONE })
  })

  it('defaults to EVERYONE', () => {
    expect(useScopeStore.getState().scope).toEqual(EVERYONE)
  })

  it('showEveryone sets the scope to everyone', () => {
    useScopeStore.getState().showCircle('work', 'Work')
    useScopeStore.getState().showEveryone()
    expect(useScopeStore.getState().scope).toEqual(EVERYONE)
  })

  it('showCircle sets a circle scope carrying the given id and name', () => {
    useScopeStore.getState().showCircle('work', 'Work')
    expect(useScopeStore.getState().scope).toEqual({ kind: 'circle', id: 'work', name: 'Work' })
  })

  it('showPerson sets a person scope carrying the given id and name', () => {
    useScopeStore.getState().showPerson('lena', 'Lena Marchetti')
    expect(useScopeStore.getState().scope).toEqual({ kind: 'person', id: 'lena', name: 'Lena Marchetti' })
  })

  it('onCircleRenamed updates the cached name when the active scope is that exact circle', () => {
    useScopeStore.getState().showCircle('work', 'Work')
    useScopeStore.getState().onCircleRenamed('work', 'Career')
    expect(useScopeStore.getState().scope).toEqual({ kind: 'circle', id: 'work', name: 'Career' })
  })

  it('onCircleRenamed is a no-op when the active scope is a different circle', () => {
    useScopeStore.getState().showCircle('family', 'Family')
    useScopeStore.getState().onCircleRenamed('work', 'Career')
    expect(useScopeStore.getState().scope).toEqual({ kind: 'circle', id: 'family', name: 'Family' })
  })

  it('onCircleRenamed is a no-op when the active scope is a person', () => {
    useScopeStore.getState().showPerson('lena', 'Lena Marchetti')
    useScopeStore.getState().onCircleRenamed('work', 'Career')
    expect(useScopeStore.getState().scope).toEqual({ kind: 'person', id: 'lena', name: 'Lena Marchetti' })
  })

  it('onCircleRenamed is a no-op when the active scope is everyone', () => {
    useScopeStore.getState().onCircleRenamed('work', 'Career')
    expect(useScopeStore.getState().scope).toEqual(EVERYONE)
  })

  it('onCircleDeleted resets the scope to EVERYONE when the active scope is that circle', () => {
    useScopeStore.getState().showCircle('work', 'Work')
    useScopeStore.getState().onCircleDeleted('work')
    expect(useScopeStore.getState().scope).toEqual(EVERYONE)
  })

  it('onCircleDeleted is a no-op when the active scope is a different circle', () => {
    useScopeStore.getState().showCircle('family', 'Family')
    useScopeStore.getState().onCircleDeleted('work')
    expect(useScopeStore.getState().scope).toEqual({ kind: 'circle', id: 'family', name: 'Family' })
  })

  it('onCircleDeleted is a no-op when the active scope is a person', () => {
    useScopeStore.getState().showPerson('lena', 'Lena Marchetti')
    useScopeStore.getState().onCircleDeleted('work')
    expect(useScopeStore.getState().scope).toEqual({ kind: 'person', id: 'lena', name: 'Lena Marchetti' })
  })

  it('onCircleDeleted is a no-op when the active scope is everyone', () => {
    useScopeStore.getState().onCircleDeleted('work')
    expect(useScopeStore.getState().scope).toEqual(EVERYONE)
  })
})
