// Client Component: it embeds LocalTimeChip (which holds state + an interval), so the whole
// header card is a client component.
'use client'

import { tokens } from '@/src/design/tokens'
import { Avatar } from '@/src/ui/Avatar'
import { NeuButton } from '@/src/ui/NeuButton'
import { LocalTimeChip, headerChipStyle } from '@/src/profile/LocalTimeChip'
import { formatCadenceGoal, formatLastContact, isOverdue } from '@/src/domain/cadence'
import { useLogModalStore } from '@/src/state/logModalStore'
import type { PersonDoc } from '@/src/data/schema'

// One textual header chip. All five header chips share `headerChipStyle`; only the text color
// differs (the color language: indigo circle, teal cadence, amber overdue, gray otherwise).
function HeaderChip({ color, children }: { color: string; children: string }) {
  return <span style={{ ...headerChipStyle, color }}>{children}</span>
}

// The person's location as "city · country", or "—" when both are blank. (Distinct from
// deriveBasicInfo's ", " join — the header uses the middot separator.)
function locationText(person: PersonDoc): string {
  const parts = [person.city, person.country].filter((s) => s.trim() !== '')
  return parts.length > 0 ? parts.join(' · ') : '—'
}

// The read-view header card: avatar · name · chip row · right-aligned "Log interaction" button.
// Pure w.r.t. circle name (D-circle): it takes `circleName` as a prop rather than resolving it,
// so it needs no getScopeData mock. The Log button reads logModalStore.openLog directly — the
// store's designed use ("`L` / the profile header / the Timeline button all call openLog in T7")
// — which avoids threading a callback through page→ProfileView→ProfileHeader. No edit button —
// T8 adds the edit control to the ProfileView toolbar, not here.
export function ProfileHeader({
  person,
  circleName,
  now,
}: {
  person: PersonDoc
  circleName: string | null
  now: Date
}) {
  const overdue = isOverdue(person.lastContactAt, person.cadence, now)
  const openLog = useLogModalStore((s) => s.openLog)

  return (
    <div
      style={{
        background: tokens.surface.base,
        borderRadius: 22,
        boxShadow: tokens.shadow('raised', 'cardXL'),
        padding: '26px 28px',
        display: 'flex',
        gap: 22,
        alignItems: 'center',
        flexWrap: 'wrap',
      }}
    >
      <Avatar name={person.name} hue={person.hue} size={72} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h2
          style={{
            fontFamily: tokens.font.head,
            fontSize: 23,
            fontWeight: 600,
            color: tokens.text.h1,
            margin: 0,
          }}
        >
          {person.name}
        </h2>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {circleName !== null && <HeaderChip color={tokens.accent.indigoBright}>{circleName}</HeaderChip>}
          <HeaderChip color={tokens.text.label}>{locationText(person)}</HeaderChip>
          <HeaderChip color={tokens.accent.teal}>{formatCadenceGoal(person.cadence)}</HeaderChip>
          <HeaderChip color={overdue ? tokens.accent.amber : tokens.text.label}>
            {`Last contact ${formatLastContact(person.lastContactAt, now)}`}
          </HeaderChip>
          <LocalTimeChip tz={person.tz} now={now} />
        </div>
      </div>
      <NeuButton
        variant="soft"
        type="button"
        onClick={() => openLog(person.$id)}
        style={{ marginLeft: 'auto' }}
      >
        Log interaction
      </NeuButton>
    </div>
  )
}
