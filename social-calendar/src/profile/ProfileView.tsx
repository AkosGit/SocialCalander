// Client Component: owns layout state, tab state, and the lifted reveal Set (D11), plus the
// event handlers on the SegmentedControls — so per Next's server/client-components guide this
// needs 'use client'.
'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { SegmentedControl } from '@/src/ui/SegmentedControl'
import { NeuButton } from '@/src/ui/NeuButton'
import { ProfileHeader } from '@/src/profile/ProfileHeader'
import { SectionCard } from '@/src/profile/SectionCard'
import { TimelineTab } from '@/src/profile/TimelineTab'
import { ThreadsCard } from '@/src/profile/ThreadsCard'
import { GiftsCard } from '@/src/profile/GiftsCard'
import { deriveBasicInfo, sectionIdFor } from '@/src/domain/sections'
import { updateSection, deleteSection } from '@/app/(app)/actions'
import { tokens } from '@/src/design/tokens'
import type { DerivedSection } from '@/src/domain/sections'
import type {
  PersonDoc, SectionDoc, SectionInput, InteractionDoc, TaskDoc, GiftDoc, GiftHistoryDoc,
} from '@/src/data/schema'
import type { SensitivitySettings } from '@/src/data/sensitivity'

type Section = SectionDoc | DerivedSection

const LAYOUTS = ['Stacked', 'Card grid', 'Tabbed'] as const
type Layout = (typeof LAYOUTS)[number]

const TABS = ['About', 'Timeline', 'Threads & gifts'] as const
type Tab = (typeof TABS)[number]

export function ProfileView({
  person,
  sections,
  circleName,
  settings,
  now,
  interactions,
  tasks,
  gifts,
  giftHistory,
  focusSectionId,
}: {
  person: PersonDoc
  sections: SectionDoc[]
  circleName: string | null
  settings: SensitivitySettings
  now?: Date
  interactions: InteractionDoc[]
  // T8 (§21 D12): this person's full task set (board cards included) — the Threads & gifts tab
  // filters it to open threads itself via ThreadsCard's own openThreads(tasks, personId) call.
  // Required, not optional: an optional prop is exactly how a wiring omission goes unnoticed.
  tasks: TaskDoc[]
  // T6 (§5.6, D-M7-6): this person's full gift-idea / given-history sets — the Threads & gifts
  // tab passes them straight through to GiftsCard, which filters to this person itself (mirrors
  // `tasks` above). Required, not optional: an optional prop is exactly how a wiring omission
  // goes unnoticed.
  gifts: GiftDoc[]
  giftHistory: GiftHistoryDoc[]
  // M5 T7: from a calendar pink-pill click's `?section=<id>` — reveal, force-open and scroll to
  // the owning section. Additive: omitted, this changes nothing (see the T7 test block).
  focusSectionId?: string
}) {
  const clock = now ?? new Date()
  const [layout, setLayout] = useState<Layout>('Stacked')
  const [tab, setTab] = useState<Tab>('About')
  // D11: reveal state lives here (keyed by section id) so it survives the SectionCard remounts
  // that a layout/tab switch causes — "revealed until reload" (WORKFLOWS.md §5.4). T7: seeded
  // from focusSectionId so a deep link into a sensitive section opens it already revealed.
  const [revealedIds, setRevealedIds] = useState<Set<string>>(() =>
    focusSectionId ? new Set([focusSectionId]) : new Set(),
  )
  const containerRef = useRef<HTMLDivElement>(null)

  // T8 edit mode. `draftSections` is the working copy seeded once from the prop (within M2 the
  // prop only changes on a full remount/browser reload, so no prop→draft resync is needed).
  // Editors read from and write to the draft, so edits show live; `dirtyIds` tracks which
  // sections' inputs changed since load so only those are persisted on finish.
  const [editMode, setEditMode] = useState(false)
  const [draftSections, setDraftSections] = useState<SectionDoc[]>(() => sections)
  const [dirtyIds, setDirtyIds] = useState<Set<string>>(() => new Set())
  const [saveError, setSaveError] = useState<string | null>(null)

  // Basic Info (derived) is always rendered first, then the draft sections in `order`.
  const allSections: Section[] = [deriveBasicInfo(person, clock), ...draftSections]

  function handleInputChange(sectionId: string, inputIndex: number, next: SectionInput) {
    setDraftSections((prev) =>
      prev.map((s) =>
        s.$id === sectionId
          ? { ...s, inputs: s.inputs.map((input, i) => (i === inputIndex ? next : input)) }
          : s,
      ),
    )
    setDirtyIds((prev) => new Set(prev).add(sectionId))
  }

  // Finish-and-persist: both the toolbar toggle turning OFF and "Done editing" call this. Persist
  // every dirty section's inputs via updateSection; only if ALL succeed do we clear dirty + leave
  // edit mode (the drafts now render as the read view → the edits are intact). Any error keeps
  // edit mode on with the drafts untouched (never silently drop an edit). Non-dirty sections are
  // never sent.
  async function finishAndPersist() {
    const dirty = draftSections.filter((s) => dirtyIds.has(s.$id))
    const results = await Promise.all(dirty.map((s) => updateSection(s.$id, { inputs: s.inputs })))
    const firstError = results.find((r) => 'error' in r)
    if (firstError && 'error' in firstError) {
      setSaveError(firstError.error)
      return
    }
    setDirtyIds(new Set())
    setSaveError(null)
    setEditMode(false)
  }

  function handleToggleEdit() {
    if (editMode) void finishAndPersist()
    else setEditMode(true)
  }

  // Remove persists immediately on the card's confirm (it is its own action; the confirm is the
  // safety). On success drop the section from the draft + dirty set; on error keep it and show why.
  async function handleRemove(sectionId: string) {
    const res = await deleteSection(sectionId)
    if ('error' in res) {
      setSaveError(res.error)
      return
    }
    setDraftSections((prev) => prev.filter((s) => s.$id !== sectionId))
    setDirtyIds((prev) => {
      const next = new Set(prev)
      next.delete(sectionId)
      return next
    })
    setSaveError(null)
  }

  function renderSections() {
    return allSections.map((section, index) => {
      const id = sectionIdFor(section)
      // Only real SectionDocs (with `$id`) are editable/removable; the derived Basic Info is
      // read-only in edit mode (D3) — pass editMode=false and no edit callbacks for it.
      const real = '$id' in section ? section : null
      return (
        <SectionCard
          key={id}
          section={section}
          personId={person.$id}
          index={index}
          settings={settings}
          revealed={revealedIds.has(id)}
          onReveal={() => setRevealedIds((prev) => new Set(prev).add(id))}
          editMode={real ? editMode : false}
          onInputChange={real ? (i, next) => handleInputChange(real.$id, i, next) : undefined}
          onRemove={real ? () => void handleRemove(real.$id) : undefined}
          forceOpen={id === focusSectionId}
        />
      )
    })
  }

  // T7: scroll the focused section into view within THIS view's own container (not a global
  // document query — several ProfileViews could theoretically coexist, and this keeps the
  // component self-contained/testable). The optional call is required: jsdom does not
  // implement scrollIntoView, and this must never throw here or in any environment lacking it.
  useEffect(() => {
    if (!focusSectionId) return
    const cards = containerRef.current?.querySelectorAll('[data-section-id]') ?? []
    for (const card of cards) {
      if (card.getAttribute('data-section-id') === focusSectionId) {
        card.scrollIntoView?.({ block: 'center' })
        break
      }
    }
  }, [focusSectionId])

  const stackedList = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>{renderSections()}</div>
  )

  function renderBody() {
    if (layout === 'Stacked') return stackedList
    if (layout === 'Card grid') {
      return (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
            gap: 22,
            alignItems: 'start',
          }}
        >
          {renderSections()}
        </div>
      )
    }
    // Tabbed: a tab bar above the content. About = the section list (stacked); the other two
    // tabs are the real TimelineTab (M5 T7) and the Threads & gifts grid (M6 T8 + M7 T6).
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <SegmentedControl options={TABS} value={tab} onChange={setTab} />
        {tab === 'About' && stackedList}
        {tab === 'Timeline' && <TimelineTab person={person} interactions={interactions} now={clock} />}
        {tab === 'Threads & gifts' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20, alignItems: 'start' }}>
            <ThreadsCard personId={person.$id} tasks={tasks} />
            <GiftsCard personId={person.$id} gifts={gifts} giftHistory={giftHistory} now={clock} />
          </div>
        )}
      </div>
    )
  }

  return (
    // View root — the design-system invariant styling (like ViewShell, minus the <h1>: the
    // header card carries the name). `containerRef` scopes T7's scroll-into-view query to this
    // view's own subtree.
    <div ref={containerRef} style={{ padding: '34px 40px 48px', animation: 'rise .35s ease', maxWidth: 1460 }}>
      {/* Toolbar: the Edit toggle grouped to the LEFT of the layout control, right-aligned. */}
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <NeuButton
            type="button"
            variant="soft"
            aria-pressed={editMode}
            onClick={handleToggleEdit}
            style={{ color: tokens.accent.indigo }}
          >
            Edit profile
          </NeuButton>
          <SegmentedControl options={LAYOUTS} value={layout} onChange={setLayout} />
        </div>
      </div>

      {/* Edit banner: between the toolbar and the header (prototype order). Raised neu card with
          an inset indigo ring; the exact copy; a gradient "Done editing" CTA pushed right. */}
      {editMode && (
        <div
          style={{
            background: tokens.surface.base,
            borderRadius: tokens.radius.card,
            boxShadow: `${tokens.shadow('raised', 'card')}, inset 0 0 0 1.5px rgba(124,140,248,.4)`,
            padding: 16,
            marginBottom: 22,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span aria-hidden="true" style={{ fontSize: 16 }}>
              ✏️
            </span>
            <span style={{ color: tokens.text.body, fontFamily: tokens.font.body, fontSize: 13 }}>
              Editing profile — rename fields, edit section values inline, and add or remove sections.
            </span>
            <NeuButton
              type="button"
              variant="cta"
              onClick={() => void finishAndPersist()}
              style={{ marginLeft: 'auto' }}
            >
              Done editing
            </NeuButton>
          </div>
          {saveError && (
            <div
              role="alert"
              style={{ marginTop: 10, color: tokens.accent.coral, fontFamily: tokens.font.body, fontSize: 12.5 }}
            >
              {saveError}
            </div>
          )}
        </div>
      )}

      <div style={{ marginBottom: 22 }}>
        <ProfileHeader person={person} circleName={circleName} now={clock} />
      </div>
      {renderBody()}

      {/* "+ Add section" is a navigation affordance (not an editor) shown only in edit mode — the
          "add … sections" the banner promises; keeping it out of the read view keeps that clean.
          Adding a NEW section is M3 (D7): this only routes to /sections (an M3 stub today). */}
      {editMode && (
        <div style={{ marginTop: 24 }}>
          <Link
            href="/sections"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              padding: '12px 16px',
              borderRadius: tokens.radius.button,
              background: tokens.surface.base,
              boxShadow: tokens.shadow('raised', 'button'),
              color: tokens.accent.indigoBright,
              fontFamily: tokens.font.body,
              fontSize: 13,
              textDecoration: 'none',
            }}
          >
            + Add section — pick from your library or build a new one
          </Link>
        </div>
      )}
    </div>
  )
}
