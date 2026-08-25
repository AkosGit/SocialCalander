import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import { ServiceWorkerRegistrar } from './ServiceWorkerRegistrar'

function withServiceWorker(register: ReturnType<typeof vi.fn>) {
  Object.defineProperty(navigator, 'serviceWorker', {
    value: { register }, configurable: true, writable: true,
  })
}

afterEach(() => {
  // Reflect.deleteProperty, not `delete navigator.serviceWorker`: the latter is a type error
  // on a non-optional lib.dom property.
  Reflect.deleteProperty(navigator as unknown as Record<string, unknown>, 'serviceWorker')
})

describe('ServiceWorkerRegistrar', () => {
  it('registers the worker at its root scope when the browser supports it', async () => {
    const register = vi.fn().mockResolvedValue({})
    withServiceWorker(register)

    render(<ServiceWorkerRegistrar />)

    await waitFor(() => expect(register).toHaveBeenCalledWith('/sw.js', { scope: '/' }))
  })

  it('renders nothing', () => {
    withServiceWorker(vi.fn().mockResolvedValue({}))
    const { container } = render(<ServiceWorkerRegistrar />)
    expect(container).toBeEmptyDOMElement()
  })

  // jsdom has no serviceWorker, and neither do some real browsers. A registrar that throws here
  // would take the whole app's root layout down with it.
  it('is a no-op when the browser has no service worker support', () => {
    expect(() => render(<ServiceWorkerRegistrar />)).not.toThrow()
  })

  // A rejected registration — an insecure context, a blocked scope — must not surface as an
  // unhandled rejection.
  //
  // This asserts the rejection HANDLER is attached, rather than asserting no unhandled rejection
  // occurred. The first version of this test only checked that `register` had been called, which
  // an unhandled rejection does not fail — so deleting the `.catch()` left it green, and its name
  // described a behaviour its oracle could not detect. Observing the rejection itself would mean
  // waiting on Node's unhandledRejection checkpoint, i.e. a timing-dependent test, which this
  // project has learned to refuse. Pinning the mechanism is deterministic and does catch the
  // deletion.
  it('attaches a rejection handler, so a failed registration cannot go unhandled', async () => {
    const onCatch = vi.fn()
    const register = vi.fn().mockReturnValue({ catch: onCatch })
    withServiceWorker(register)

    render(<ServiceWorkerRegistrar />)

    await waitFor(() => expect(register).toHaveBeenCalled())
    expect(onCatch).toHaveBeenCalledTimes(1)
  })

  // And the real rejected promise still must not break the render.
  it('renders without throwing when registration rejects', async () => {
    const register = vi.fn().mockRejectedValue(new Error('insecure context'))
    withServiceWorker(register)

    expect(() => render(<ServiceWorkerRegistrar />)).not.toThrow()
    await waitFor(() => expect(register).toHaveBeenCalled())
  })
})
