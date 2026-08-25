import { describe, it, expect } from 'vitest'
import { gate } from './authGate'

describe('gate', () => {
  it('redirects an unauthenticated visitor to /login', () => {
    expect(gate({ hasSession: false, pathname: '/calendar' })).toEqual({ redirect: '/login' })
  })
  it('lets an authenticated visitor through', () => {
    expect(gate({ hasSession: true, pathname: '/calendar' })).toEqual({ redirect: null })
  })
  it('sends a logged-in user off /login to /calendar', () => {
    expect(gate({ hasSession: true, pathname: '/login' })).toEqual({ redirect: '/calendar' })
  })
  it('allows /login for an unauthenticated visitor', () => {
    expect(gate({ hasSession: false, pathname: '/login' })).toEqual({ redirect: null })
  })
})
