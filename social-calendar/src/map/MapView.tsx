// M8 T6 (D-M8-9, §9 Map View): the milestone's composition point. Assembles T1's pure scope
// decisions, T4's MapCanvas and T5's MapList, and owns the view's local state — the Map/List
// mode, the focused/selected pin, and the missing-address editor.
//
// THE SEAM (see the brief): scope is applied exactly ONCE, here, via `personPins`/`placePins`/
// `missingAddress`/`missingAddressNote`/`fitBounds` plus `inScopeActive` for the list. `MapList`'s
// people are deliberately a DIFFERENT set than `personPins` (T5 shows people without coordinates
// too) — but it is the domain module's OWN `inScopeActive` predicate, the very function
// `personPins` and `missingAddress` partition, not a second hand-rolled scope rule. (Whole-branch
// review N4: this used to be a hand-copied `scopedIds.has(p.$id) && !p.archived`, and its
// `!p.archived` half was provably untested — deleting it left the whole suite green. There is now
// one definition, and `MapView.test.tsx`'s archived-under-person-scope test covers it.)
//
// RENDER IDENTITY (whole-branch review I1): every value handed to `MapCanvas` is memoised, and
// `handleSelectPerson` is a `useCallback`. MapCanvas destroys and rebuilds every marker (and, for
// an unmemoised `fit`, re-animates the camera) whenever one of those references changes, so an
// unmemoised recompute meant a full marker teardown per keystroke in the address editor below and
// a camera that snapped back to the auto-fit after any user zoom. `now` is captured once per PAGE
// render (map/page.tsx) and does not change while MapView's own state does, so these memos really
// are stable across the local state updates that used to churn them.
//
// THE NON-OPTIMISTIC MUTATION (D-M8-5/6): `setPersonAddress` geocodes server-side, so there is
// nothing to guess client-side. `saveAddress` below shows a pending state, then applies the
// RETURNED `person` — never a locally-invented one — and reads THREE distinct outcomes off the
// action's result: `placed: true` (pin appears, note entry clears), `placed: false` (the address
// WAS saved — applied to local state — but the person stays in the note with a message that says
// so), and `{ error }` (nothing was saved; the alert renders and the typed value survives). This is
// the M7 I1 lesson (never say more than the server actually committed) applied here.
'use client'

import { useCallback, useMemo, useState } from 'react'
import { tokens } from '@/src/design/tokens'
import { SegmentedControl } from '@/src/ui/SegmentedControl'
import { NeuButton } from '@/src/ui/NeuButton'
import { MapCanvas } from './MapCanvas'
import { MapList } from './MapList'
import { personPins, placePins, missingAddress, missingAddressNote, fitBounds, inScopeActive } from '@/src/domain/map'
import { type Scope } from '@/src/domain/scope'
import type { PersonDoc, SectionDoc, SettingsDoc } from '@/src/data/schema'

type ViewMode = 'Map' | 'List'
const MODES: readonly ViewMode[] = ['Map', 'List']

const SAVED_NOT_PLACED = "Saved, but we couldn't place that address on the map."

type EditorState = {
  open: boolean
  value: string
  pending: boolean
  error: string | null
  note: string | null
}

const CLOSED_EDITOR: EditorState = { open: false, value: '', pending: false, error: null, note: null }

export type MapViewProps = {
  people: PersonDoc[] // RAW — every person, unscoped, straight from the loader
  sections: SectionDoc[] // RAW — every section
  // M17.1: placePins needs this to keep a sensitive section's coordinates off the map. `null`
  // (settings not loaded) means HIDE — see effectiveSettings in src/domain/map.ts.
  settings: SettingsDoc | null
  scope: Scope
  now: Date
  onOpenPerson: (id: string) => void
  onSetPersonAddress: (
    personId: string,
    addr: string,
  ) => Promise<{ person: PersonDoc; placed: boolean } | { error: string }>
}

export function MapView({
  people: initialPeople,
  sections,
  settings,
  scope,
  now,
  onOpenPerson,
  onSetPersonAddress,
}: MapViewProps) {
  // Seeded once, like GiftsCard/TasksBoard's local mirrors of their props — this is where the
  // RETURNED `person` from a successful address save lands, so the pin/list/note all pick it up
  // on the next render without a reload.
  const [people, setPeople] = useState(initialPeople)
  const [mode, setMode] = useState<ViewMode>('Map')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editors, setEditors] = useState<Record<string, EditorState>>({})

  // THE SEAM: every surface below narrows through exactly these calls. Memoised per I1 — see the
  // RENDER IDENTITY note in the file header; these are MapCanvas's props.
  const pins = useMemo(() => personPins(people, scope, now), [people, scope, now])
  const places = useMemo(
    () => placePins(sections, people, scope, settings),
    [sections, people, scope, settings],
  )
  const missing = useMemo(() => missingAddress(people, scope), [people, scope])
  const note = missingAddressNote(missing)
  const fit = useMemo(() => fitBounds([...pins, ...places]), [pins, places])

  // The list's people are NOT `pins` (T5 deliberately includes people with no coordinates) — but
  // they come from the domain module's OWN in-scope/non-archived predicate, the same one
  // `personPins`/`missingAddress` partition. Do not re-implement it here (review N4).
  const listPeople = useMemo(() => inScopeActive(people, scope), [people, scope])

  // D-M8-9: person scope wins over a clicked/selected pin.
  const focusedPersonId = scope.kind === 'person' ? scope.id : selectedId

  const handleSelectPerson = useCallback((id: string) => {
    setSelectedId((prev) => (prev === id ? null : id))
  }, [])

  function editorFor(personId: string): EditorState {
    return editors[personId] ?? CLOSED_EDITOR
  }

  function openEditor(personId: string) {
    // Seed the field with whatever address is already stored (review N5). The commonest reason to
    // reopen this editor is the `placed: false` outcome — "we saved it but couldn't place it" —
    // where the next action is fixing a typo, not retyping the whole line.
    const stored = people.find((p) => p.$id === personId)?.addr ?? ''
    setEditors((prev) => ({ ...prev, [personId]: { ...CLOSED_EDITOR, open: true, value: stored } }))
  }

  function setEditorValue(personId: string, value: string) {
    // Derive from `prev`, never from the render's `editors` (review N6): reading closed-over state
    // inside a functional updater is the shape that drops updates when two setters batch.
    setEditors((prev) => ({ ...prev, [personId]: { ...(prev[personId] ?? CLOSED_EDITOR), value, error: null } }))
  }

  async function saveAddress(personId: string) {
    // Safe to read from the render's `editors` rather than from a functional updater (cf. N6
    // above): the input is `disabled` for the whole `pending` window, so no keystroke can land
    // between this read and the `await` resolving, and this editor's entry cannot change.
    const current = editorFor(personId)
    setEditors((prev) => ({ ...prev, [personId]: { ...current, pending: true, error: null } }))
    try {
      const res = await onSetPersonAddress(personId, current.value)
      if ('error' in res) {
        // Nothing was saved. Keep the editor open with the value the user typed intact.
        setEditors((prev) => ({ ...prev, [personId]: { ...current, pending: false, error: res.error } }))
        return
      }
      // Apply the RETURNED person — never a client-invented guess. This is what moves the pin
      // and/or clears (or updates) the missing-address note.
      setPeople((prev) => prev.map((p) => (p.$id === personId ? res.person : p)))
      setEditors((prev) => ({
        ...prev,
        [personId]: res.placed ? CLOSED_EDITOR : { ...CLOSED_EDITOR, note: SAVED_NOT_PLACED },
      }))
    } catch {
      // Actions never throw by contract (Rule #8) — this is the transport-level belt-and-braces,
      // matching GiftsCard's/TasksBoard's own catch blocks.
      setEditors((prev) => ({
        ...prev,
        [personId]: { ...current, pending: false, error: 'Could not save this address. Please try again.' },
      }))
    }
  }

  return (
    <div data-screen-label="Map view" style={{ padding: '34px 40px 48px', maxWidth: 1460, animation: 'rise .35s ease' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 20,
          marginBottom: 22,
          flexWrap: 'wrap',
        }}
      >
        <h1
          style={{
            margin: 0,
            fontFamily: tokens.font.head,
            fontSize: 26,
            fontWeight: 600,
            color: tokens.text.h1,
          }}
        >
          Map
        </h1>
        <SegmentedControl options={MODES} value={mode} onChange={setMode} />
      </div>

      {mode === 'Map' ? (
        <>
          <div
            style={{
              position: 'relative',
              height: 560,
              borderRadius: tokens.radius.container,
              overflow: 'hidden',
              background: tokens.surface.inset,
              boxShadow: tokens.shadow('inset', 'input'),
            }}
          >
            <MapCanvas
              personPins={pins}
              placePins={places}
              fit={fit}
              focusedPersonId={focusedPersonId}
              onSelectPerson={handleSelectPerson}
              onOpenProfile={onOpenPerson}
            />
          </div>

          {note !== null && (
            <div style={{ marginTop: 16 }}>
              <p style={{ margin: '0 0 10px 4px', fontSize: 12.5, color: tokens.text.placeholder }}>{note}</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {missing.map((missingPerson) => {
                  const editor = editorFor(missingPerson.$id)
                  return (
                    <div
                      key={missingPerson.$id}
                      style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '0 4px' }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span style={{ fontSize: 12.5, color: tokens.text.label }}>{missingPerson.name}</span>
                        {!editor.open && (
                          <NeuButton
                            type="button"
                            variant="ghost"
                            aria-label={`Add address for ${missingPerson.name}`}
                            onClick={() => openEditor(missingPerson.$id)}
                          >
                            Add address
                          </NeuButton>
                        )}
                        {editor.open && (
                          <>
                            <input
                              aria-label={`Address for ${missingPerson.name}`}
                              value={editor.value}
                              disabled={editor.pending}
                              onChange={(e) => setEditorValue(missingPerson.$id, e.target.value)}
                              style={{
                                flex: 1,
                                minWidth: 0,
                                boxSizing: 'border-box',
                                border: 'none',
                                padding: '9px 12px',
                                borderRadius: tokens.radius.chip,
                                fontFamily: tokens.font.body,
                                fontSize: 12.5,
                                color: tokens.text.body,
                                background: tokens.surface.base,
                                boxShadow: tokens.shadow('inset', 'chip'),
                              }}
                            />
                            {/* Disabled on a blank input, which makes `setPersonAddress`'s
                                blank-address branch (persist `{addr:'', lat:null, lng:null}`)
                                unreachable from here. That is correct, not a gap: this editor is
                                only ever rendered for people already IN the missing-address note,
                                i.e. people with no coordinates — there is nothing to clear and no
                                pin to strand. The action's blank branch is defensive behaviour for
                                a future profile-side address editor. Do not "fix" this by enabling
                                Save on empty. (Whole-branch review, T6 triage.) */}
                            <NeuButton
                              type="button"
                              variant="soft"
                              aria-label={`Save address for ${missingPerson.name}`}
                              disabled={editor.pending || editor.value.trim() === ''}
                              onClick={() => void saveAddress(missingPerson.$id)}
                            >
                              {editor.pending ? 'Saving…' : 'Save'}
                            </NeuButton>
                          </>
                        )}
                      </div>
                      {editor.error !== null && (
                        <span role="alert" style={{ color: tokens.accent.coral, fontSize: 12 }}>
                          {editor.error}
                        </span>
                      )}
                      {editor.note !== null && (
                        <span style={{ color: tokens.text.placeholder, fontSize: 12 }}>{editor.note}</span>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </>
      ) : (
        <MapList people={listPeople} now={now} onOpenPerson={onOpenPerson} />
      )}
    </div>
  )
}
