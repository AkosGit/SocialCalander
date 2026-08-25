'use client'
import { useEffect } from 'react'

/**
 * Registers the generated worker (D-PWA-10). Mounted once in the ROOT layout rather than the
 * (app) one, so the shell is also cached for /login and /offline.
 *
 * Renders nothing and never throws: jsdom has no service worker, some browsers have none, and
 * registration rejects outright in an insecure context. None of that may take the root layout
 * down with it.
 */
export function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
      // See above. There is nothing the user can do about it and nothing to show them.
    })
  }, [])
  return null
}
