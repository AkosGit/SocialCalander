// M12 T5 (D-M12-13): the Introductions card (prototype L1062-1077) — renders the T2 `IntroGraph`
// (src/domain/insights.ts) with zero computation of its own: `intro.line` and `intro.pairs` are
// rendered exactly as the domain produced them. This file imports only the `IntroGraph` TYPE, no
// function. Each row's avatar reuses `src/ui/Avatar` fed the FULL `introducerName`/`introducedName`
// (D-M12-13) so its initials are correct; `firstName` (src/domain/scope.ts) derives the visible
// label text only — the two derivations serve different consumers (avatar vs label) and neither
// substitutes for the other (a firstName-fed Avatar would render a single letter).
//
// 'use client': each row is a <button> whose onClick calls the injected `onOpenPerson` prop — per
// node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md ("State
// and event handlers. E.g. onClick, onChange"). MapList.tsx is the applicable precedent here (a
// pure card with no local state whose row `onClick` only forwards to an injected callback, and
// still carries 'use client') — not WeekCard/LifeCard, which have no event handler at all.
'use client'

import { Avatar } from '@/src/ui/Avatar'
import { NeuSurface } from '@/src/ui/NeuSurface'
import { tokens } from '@/src/design/tokens'
import { firstName } from '@/src/domain/scope'
import type { IntroGraph } from '@/src/domain/insights'

export function IntroCard({ intro, onOpenPerson }: {
  intro: IntroGraph
  onOpenPerson: (personId: string) => void
}): React.JSX.Element {
  return (
    <NeuSurface size="cardXL" style={{ padding: '26px 30px', borderRadius: tokens.radius.cardLg }}>
      <h3
        style={{
          margin: '0 0 6px',
          fontFamily: tokens.font.head,
          fontSize: 14.5,
          fontWeight: 600,
          color: tokens.text.title,
        }}
      >
        Introductions — who brought whom
      </h3>

      <p style={{ margin: '0 0 20px', fontSize: 12.5, color: tokens.text.label }}>{intro.line}</p>

      {intro.pairs.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {intro.pairs.map((pair) => (
            <button
              key={`${pair.introducerId}-${pair.introducedId}`}
              type="button"
              data-testid="intro-row"
              // D-M12-13: routes to the INTRODUCED person, not the introducer — the User Test's
              // "click it → opens Priya".
              onClick={() => onOpenPerson(pair.introducedId)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                border: 'none',
                cursor: 'pointer',
                textAlign: 'left',
                fontFamily: tokens.font.body,
                padding: 0,
                background: 'transparent',
              }}
            >
              {pair.introducerId === '' ? (
                // D-M14-17: the tombstone row — 'a removed contact' is a sentence, not a name.
                // Routing it through Avatar (initials) or firstName ('a') is exactly the
                // single-letter defect the brief names, so this side renders a neutral
                // placeholder instead of reusing either derivation.
                <div
                  aria-hidden
                  style={{
                    width: 34, height: 34, borderRadius: '50%', flex: 'none',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontFamily: tokens.font.body, fontWeight: 600, fontSize: 34 * 0.36,
                    color: tokens.text.placeholder, background: tokens.surface.inset,
                    boxShadow: tokens.shadow('inset', 'track'),
                  }}
                >
                  —
                </div>
              ) : (
                <Avatar name={pair.introducerName} hue={pair.introducerHue} size={34} />
              )}
              <span style={{ fontSize: 13, color: tokens.text.body, fontWeight: 500 }}>
                {pair.introducerId === '' ? pair.introducerName : firstName(pair.introducerName)}
              </span>
              <span style={{ color: tokens.accent.indigo, fontSize: 13 }}>→</span>
              <Avatar name={pair.introducedName} hue={pair.introducedHue} size={34} />
              <span style={{ fontSize: 13, color: tokens.text.body, fontWeight: 500 }}>
                {firstName(pair.introducedName)}
              </span>
              <span style={{ marginLeft: 'auto', fontSize: 11.5, color: tokens.text.placeholder }}>
                {pair.met}
              </span>
            </button>
          ))}
        </div>
      )}
    </NeuSurface>
  )
}
