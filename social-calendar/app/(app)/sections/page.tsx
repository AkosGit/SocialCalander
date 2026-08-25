// Client Component (Rule #9 / D6): the (app) layout can't derive request state, so this page loads
// its own library data client-side on mount — mirroring app/(app)/profile/[id]/page.tsx (verified
// against node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md,
// "Use Client Components when you need: State and event handlers"). It is the composition root for
// M3: it supplies the real server actions + router push + a library refresh into the two
// router-free / side-effect-injected children (T4 SectionBuilder, T5/T6 SectionLibrary).
'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ViewShell } from '@/src/shell/ViewShell'
import { SegmentedControl } from '@/src/ui/SegmentedControl'
import { SectionBuilder } from '@/src/sections/SectionBuilder'
import { SectionLibrary } from '@/src/sections/SectionLibrary'
import { useScopeStore } from '@/src/state/scopeStore'
import { firstName } from '@/src/domain/scope'
import {
  getLibraryData,
  saveTemplateAction,
  createSection,
  importTemplatesAction,
} from '@/app/(app)/actions'
import { cacheRead } from '@/src/data/cache'
import { tokens } from '@/src/design/tokens'
import type { SectionTemplate, SectionTemplateDoc } from '@/src/data/schema'

// Tab labels are verbatim §10 copy and double as the SegmentedControl option values.
const TABS = ['New section', 'Section library'] as const
type Tab = (typeof TABS)[number]

export default function SectionsPage() {
  const scope = useScopeStore((s) => s.scope)
  const router = useRouter()
  const [tab, setTab] = useState<Tab>('New section')
  // null = still loading the library (Rule #9 mount-load), like the profile page's `loaded`.
  const [templates, setTemplates] = useState<SectionTemplateDoc[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    // Load on mount (Rule #9). getLibraryData returns {error} rather than throwing (Rule #8); the
    // `active` guard drops a resolve that lands after unmount, mirroring the profile page.
    let active = true
    cacheRead('library', getLibraryData).then((res) => {
      if (!active) return
      if ('error' in res) {
        setError(res.error)
        return
      }
      setError(null)
      setTemplates(res.templates)
    })
    return () => {
      active = false
    }
  }, [])

  // Re-runs the mount load after a successful save/import so the library tab reflects the new
  // template. New templates come back prepended by the repo's desc('$createdAt') — never
  // hand-prepended here.
  async function refreshLibrary() {
    const res = await cacheRead('library', getLibraryData)
    if ('error' in res) {
      setError(res.error)
      return
    }
    setError(null)
    setTemplates(res.templates)
  }

  // Only a person scope can receive a section; everyone/circle → null, and SectionLibrary disables
  // add-to-profile + shows its own "Pick a person…" hint (T5 behavior). firstName is the domain
  // helper — reused, never re-derived.
  const scopedPerson =
    scope.kind === 'person' ? { id: scope.id, firstName: firstName(scope.name) } : null

  async function handleSave(template: SectionTemplate) {
    const res = await saveTemplateAction(template)
    if ('id' in res) await refreshLibrary()
    // Return so SectionBuilder shows its own reset/flash on {id} or alert on {error} (T4 behavior).
    return res
  }

  async function handleAdd(template: SectionTemplateDoc) {
    // Defensive: the add button is disabled when scopedPerson is null, so this guard is unreachable
    // through the UI, but keeps the handler total.
    if (!scopedPerson) return { error: 'Pick a person in the scope bar to add a section.' }
    const res = await createSection(scopedPerson.id, template)
    if ('id' in res) router.push('/profile/' + scopedPerson.id)
    return res
  }

  async function handleImport(imported: SectionTemplate[]) {
    const res = await importTemplatesAction(imported)
    if ('ids' in res) await refreshLibrary()
    // Return so the import modal branches on {ids} (✓) vs {error} — its own T2 feedback.
    return res
  }

  return (
    <ViewShell title="Sections">
      <div style={{ marginTop: 20, display: 'flex', flexDirection: 'column', gap: 22 }}>
        <SegmentedControl options={TABS} value={tab} onChange={setTab} />

        {tab === 'New section' ? (
          // The builder needs no library data, so it stays usable while the library loads/errors.
          <SectionBuilder onSave={handleSave} />
        ) : error ? (
          <div role="alert" style={{ color: tokens.accent.coral, fontFamily: tokens.font.body }}>
            {error}
          </div>
        ) : templates === null ? (
          <div style={{ color: tokens.text.muted, fontFamily: tokens.font.body }}>Loading…</div>
        ) : (
          <SectionLibrary
            templates={templates}
            scopedPerson={scopedPerson}
            onAddToProfile={handleAdd}
            onImport={handleImport}
          />
        )}
      </div>
    </ViewShell>
  )
}
