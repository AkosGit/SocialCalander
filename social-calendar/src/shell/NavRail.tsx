'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { tokens } from '@/src/design/tokens'
import { NAV_ITEMS } from './navItems'
import { Avatar } from '@/src/ui/Avatar'
import { useScopeStore } from '@/src/state/scopeStore'

const ICON_PROPS = { width: 19, height: 19, viewBox: '0 0 20 20', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6 } as const

// Inline SVGs ported shape-for-shape from the prototype's nav rail
// (neumorphism-design-spec-pages/project/Social Calendar.dc.html, lines 35-44),
// keyed by the route each rail item points to. Each icon is `aria-hidden` and
// carries no <title>, so a link's accessible name stays its label text alone.
const NAV_ICONS: Record<string, React.ReactNode> = {
  '/sections': (
    <svg aria-hidden {...ICON_PROPS}>
      <rect x={3} y={4} width={14} height={4} rx={1.5} />
      <rect x={3} y={12} width={14} height={4} rx={1.5} />
    </svg>
  ),
  '/calendar': ( // Events
    <svg aria-hidden {...ICON_PROPS}>
      <rect x={3} y={4} width={14} height={13} rx={3} />
      <line x1={3} y1={8.5} x2={17} y2={8.5} />
    </svg>
  ),
  '/tasks': (
    <svg aria-hidden {...ICON_PROPS}>
      <rect x={3} y={4} width={3.6} height={12} rx={1.3} />
      <rect x={8.2} y={4} width={3.6} height={8} rx={1.3} />
      <rect x={13.4} y={4} width={3.6} height={10} rx={1.3} />
    </svg>
  ),
  '/map': (
    <svg aria-hidden {...ICON_PROPS}>
      <circle cx={10} cy={8} r={3} />
      <path d="M10 17 L10 11" />
    </svg>
  ),
  '/capture': (
    <svg aria-hidden {...ICON_PROPS}>
      <line x1={4} y1={5} x2={16} y2={5} />
      <line x1={4} y1={10} x2={16} y2={10} />
      <line x1={4} y1={15} x2={11} y2={15} />
    </svg>
  ),
  '/timeline': (
    <svg aria-hidden {...ICON_PROPS}>
      <circle cx={10} cy={10} r={7} />
      <path d="M10 6 L10 10 L13 12" />
    </svg>
  ),
  '/digest': (
    <svg aria-hidden {...ICON_PROPS}>
      <path d="M10 3 C13 3 15 5.5 15 8.5 L15 12 L16.5 14.5 L3.5 14.5 L5 12 L5 8.5 C5 5.5 7 3 10 3 Z" />
    </svg>
  ),
  '/insights': (
    <svg aria-hidden {...ICON_PROPS}>
      <line x1={5} y1={16} x2={5} y2={10} />
      <line x1={10} y1={16} x2={10} y2={5} />
      <line x1={15} y1={16} x2={15} y2={8} />
    </svg>
  ),
  '/search': (
    <svg aria-hidden {...ICON_PROPS}>
      <circle cx={9} cy={9} r={5} />
      <line x1={13} y1={13} x2={17} y2={17} />
    </svg>
  ),
  '/settings': (
    <svg aria-hidden {...ICON_PROPS}>
      <line x1={4} y1={6} x2={16} y2={6} />
      <circle cx={8} cy={6} r={2} fill={tokens.surface.base} />
      <line x1={4} y1={13} x2={16} y2={13} />
      <circle cx={13} cy={13} r={2} fill={tokens.surface.base} />
    </svg>
  ),
}

// The active route is derived client-side. A layout cannot supply it: App Router
// layouts do not re-render on client-side navigation between routes that share
// them, so anything the layout computes from the request freezes at the last
// hard load. `activePath` stays available as an override for tests/storybook.
//
// `personScope` follows the same symmetry (Rule #9): the layout can't supply it
// either, so when omitted it's derived from the scope store. An explicitly-passed
// value (including `null`) still wins as a test/storybook override — only
// `undefined` (the prop left off) reads the store.
export function NavRail({ activePath, personScope }:
  { activePath?: string; personScope?: { id: string; name: string } | null }) {
  const pathname = usePathname()
  const current = activePath ?? pathname
  const scope = useScopeStore((s) => s.scope)
  const derived = scope.kind === 'person' ? { id: scope.id, name: scope.name } : null
  const effective = personScope !== undefined ? personScope : derived
  const item = (label: string, path: string, glyph: React.ReactNode) => {
    const active = current === path
    return (
      <Link key={path} href={path} aria-current={active ? 'page' : undefined}
        style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5, width: 76, padding: '11px 4px',
          borderRadius: 15, textDecoration: 'none', fontSize: 10, fontFamily: tokens.font.body,
          color: active ? tokens.accent.indigoBright : tokens.text.label,
          boxShadow: active ? tokens.shadow('inset', 'navActive') : 'none' }}>
        {glyph}<span>{label}</span>
      </Link>
    )
  }
  return (
    <nav style={{ width: 96, flex: 'none', display: 'flex', flexDirection: 'column', alignItems: 'center',
      gap: 4, padding: '20px 10px 16px', overflowY: 'auto' }}>
      <div style={{ width: 46, height: 46, borderRadius: 15, marginBottom: 14, display: 'flex', alignItems: 'center',
        justifyContent: 'center', fontFamily: tokens.font.head, fontWeight: 700, fontSize: 15,
        color: tokens.accent.indigoBright, background: tokens.surface.base, boxShadow: tokens.shadow('raised', 'cta') }}>SC</div>
      {effective && item('Profile', `/profile/${effective.id}`, <Avatar name={effective.name} size={22} />)}
      {NAV_ITEMS.map((n) => item(n.label, n.path, NAV_ICONS[n.path] ?? <span aria-hidden style={{ fontSize: 15 }}>•</span>))}
    </nav>
  )
}
