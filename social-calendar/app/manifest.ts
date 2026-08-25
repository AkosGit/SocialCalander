import type { MetadataRoute } from 'next'
import { tokens } from '@/src/design/tokens'

/**
 * Next serves this at /manifest.webmanifest (file convention `app/manifest.ts`). middleware.ts
 * already excludes that path, and swPolicy classifies it cache-first.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Social Calendar',
    short_name: 'Social Calendar',
    description: 'Keep up with the people you care about.',
    // '/' is a bare redirect to /calendar; starting there costs a standalone launch a round trip.
    start_url: '/calendar',
    display: 'standalone',
    background_color: tokens.surface.base,
    theme_color: tokens.surface.base,
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
