// M13 T4 (D-M13-8/11/12/14/15/16, §14): the Search view's composition point — a live text input,
// the T2 `chipRow`/`searchAll`/`resultCountLabel` derivations, and one result row per hit.
// InsightsView's derive-and-compose shape (src/insights/InsightsView.tsx), NOT DigestView's
// seed-once shape — with one addition InsightsView doesn't need: `query` and `chip` ARE local
// component state, because unlike every number InsightsView renders, they are USER INPUT, not a
// derivation of props. D-M13-15 draws the line precisely:
//
// - `query`/`chip` — user-owned `useState`, seeded once at mount (`useState('')` /
//   `useState(CHIP_EVERYTHING)`) and NEVER re-seeded from props. The page (T5) subscribes to
//   `logNonce` and refetches on every contact logged anywhere in the app; a refetch that reset
//   mid-typed text or the chosen chip back to defaults would be the exact bug this rule exists to
//   prevent.
// - the chip row AND the results — `useMemo` over the CURRENT props (+ query/chip) on EVERY
//   render, the CadenceCard/InsightsView "render straight from current props, no seed-once copy"
//   discipline (D-M12-8), so a refetch re-syncs both against the fresh data without touching what
//   the user typed or picked. Results are NEVER put in state, and there is NO resync `useEffect` —
//   the useMemo dependency array IS the resync.
//
// Composition discipline (D-M13-16): this file calls `chipRow`/`searchAll`/`resultCountLabel` and
// renders their output verbatim. It does not re-implement matching, truncation, badge formatting
// or the cap — all of that lives in src/domain/search.ts, already covered by search.test.ts.
// `searchAll` (uncapped), not `search` (pre-capped), is what this view calls: capping locally via
// `SEARCH_RESULT_CAP` is what lets `resultCountLabel(total, shown)` see the TRUE total (D-M13-14)
// while only `SEARCH_RESULT_CAP` rows render — calling `search` and trying to recover the total
// from its already-capped output would lose it.
//
// No local '/' key handler: `resolveShortcut` (src/shell/shortcuts.ts) already returns `null`
// while `ctx.typing`, so a '/' typed into the input below is a literal slash. A competing handler
// here would re-navigate away from the very input the user is typing into.
//
// 'use client': owns the input's live value and the chip click handlers, per node_modules/next/
// dist/docs/01-app/01-getting-started/05-server-and-client-components.md — same rationale as
// CadenceCard.tsx.
'use client'

import { useMemo, useState } from 'react'
import { tokens } from '@/src/design/tokens'
import { Chip } from '@/src/ui/Chip'
import { Avatar } from '@/src/ui/Avatar'
import { chipRow, searchAll, resultCountLabel, SEARCH_RESULT_CAP, CHIP_EVERYTHING } from '@/src/domain/search'
import type { SearchData } from '@/src/domain/search'
import type { PersonDoc, SectionDoc, InteractionDoc, CircleDoc, SettingsDoc } from '@/src/data/schema'

export interface SearchViewProps {
  people: PersonDoc[]
  sections: SectionDoc[]
  logs: InteractionDoc[]
  circles: CircleDoc[]
  settings: SettingsDoc | null
  onOpenPerson: (personId: string) => void
}

export function SearchView(props: SearchViewProps): React.JSX.Element {
  const { people, sections, logs, circles, settings, onOpenPerson } = props

  // D-M13-15: user-owned, seeded once, never re-seeded from props.
  const [query, setQuery] = useState('')
  const [chip, setChip] = useState<string>(CHIP_EVERYTHING)

  // D-M13-15: render-from-props — recomputed every render from the CURRENT props, so a refetch
  // (new `people`/`sections`/`logs`/`circles`/`settings`) re-syncs these without a seed-once copy
  // and without touching `query`/`chip` above.
  const data: SearchData = useMemo(
    () => ({ people, sections, logs, circles, settings }),
    [people, sections, logs, circles, settings],
  )
  const chips = useMemo(() => chipRow(data), [data])
  // Uncapped (D-M13-16) — the slice below is the ONLY place the cap is applied in this view, so
  // `resultCountLabel` still sees the true total.
  const allResults = useMemo(() => searchAll(query, data, chip), [query, data, chip])
  const results = allResults.slice(0, SEARCH_RESULT_CAP)
  const hasQuery = query.trim() !== ''

  return (
    <div data-screen-label="Search" style={{ padding: '34px 40px 48px', animation: 'rise .35s ease', maxWidth: 820 }}>
      <h1 style={{ margin: '0 0 6px', fontFamily: tokens.font.head, fontSize: 26, fontWeight: 600, color: tokens.text.h1 }}>
        Search
      </h1>
      <p style={{ margin: '0 0 26px', fontSize: 13.5, color: tokens.text.label }}>
        Free text across every person and section — “who was it that loves jazz?” · press / anywhere to jump here
      </p>

      <input
        aria-label="Search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Try “jazz”, “Prague”, “cilantro”…"
        style={{
          width: '100%', boxSizing: 'border-box', border: 'none', padding: '19px 24px',
          borderRadius: tokens.radius.cardLg, fontFamily: tokens.font.body, fontSize: 16,
          color: tokens.text.body, background: tokens.surface.inset, boxShadow: tokens.shadow('inset', 'input'),
          marginBottom: 18,
        }}
      />

      <div style={{ display: 'flex', gap: 10, marginBottom: 28, flexWrap: 'wrap' }}>
        {chips.map((c) => (
          <Chip key={c} active={c === chip} onClick={() => setChip(c)}>
            {c}
          </Chip>
        ))}
      </div>

      {!hasQuery ? (
        <p style={{ fontSize: 13, color: tokens.text.placeholder }}>
          Start typing — results update as you go. Sensitive sections stay out of results while hidden.
        </p>
      ) : (
        <>
          <p style={{ margin: '0 0 16px', fontSize: 12, letterSpacing: '.08em', textTransform: 'uppercase', color: tokens.text.label }}>
            {resultCountLabel(allResults.length, results.length)}
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {results.map((r, i) => (
              <button
                key={`${r.personId}-${i}`}
                type="button"
                data-testid="search-result-row"
                onClick={() => onOpenPerson(r.personId)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 16, border: 'none', cursor: 'pointer',
                  textAlign: 'left', fontFamily: tokens.font.body, width: '100%', boxSizing: 'border-box',
                  padding: '18px 24px', borderRadius: 18,
                  background: tokens.surface.base, boxShadow: tokens.shadow('raised', 'card'),
                }}
              >
                <Avatar name={r.name} hue={r.hue} size={40} />
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ fontSize: 14, fontWeight: 500, color: tokens.text.body }}>{r.name}</span>
                    <span
                      style={{
                        fontSize: 11, letterSpacing: '.07em', textTransform: 'uppercase', color: tokens.accent.indigo,
                        padding: '3px 10px', borderRadius: 9, background: tokens.surface.inset,
                        boxShadow: tokens.shadow('inset', 'chip'),
                      }}
                    >
                      {r.badge}
                    </span>
                  </div>
                  <span style={{ fontSize: 13, color: tokens.text.muted }}>{r.snippet}</span>
                </div>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
