const RAISED = {
  chip: '-3px -3px 7px rgba(255,255,255,.04),3px 3px 8px rgba(0,0,0,.42)',
  button: '-4px -4px 9px rgba(255,255,255,.04),4px 4px 10px rgba(0,0,0,.42)',
  cta: '-4px -4px 9px rgba(255,255,255,.04),5px 5px 12px rgba(0,0,0,.5)',
  avatar: '-2px -2px 5px rgba(255,255,255,.05),3px 3px 7px rgba(0,0,0,.45)',
  card: '-6px -6px 13px rgba(255,255,255,.045),6px 6px 14px rgba(0,0,0,.45)',
  cardL: '-7px -7px 15px rgba(255,255,255,.045),7px 7px 17px rgba(0,0,0,.45)',
  cardXL: '-8px -8px 18px rgba(255,255,255,.045),8px 8px 20px rgba(0,0,0,.45)',
  dropdown: '-8px -8px 18px rgba(255,255,255,.05),9px 9px 24px rgba(0,0,0,.65)',
  modal: '-10px -10px 24px rgba(255,255,255,.04),12px 12px 32px rgba(0,0,0,.62)',
} as const
const INSET = {
  chip: 'inset -2px -2px 5px rgba(255,255,255,.035),inset 2px 2px 6px rgba(0,0,0,.45)',
  input: 'inset -3px -3px 7px rgba(255,255,255,.04),inset 3px 3px 8px rgba(0,0,0,.5)',
  navActive: 'inset -3px -3px 7px rgba(255,255,255,.045),inset 3px 3px 8px rgba(0,0,0,.5)',
  track: 'inset -2px -2px 4px rgba(255,255,255,.03),inset 2px 2px 5px rgba(0,0,0,.5)',
} as const

/** The sizes each kind actually defines. The two sets differ, so they are separate types. */
export type RaisedSize = keyof typeof RAISED
export type InsetSize = keyof typeof INSET

// Overloaded so a size is only accepted for the kind that defines it:
// `shadow('inset', 'cardXL')` and `shadow('raised', 'navActive')` used to
// type-check and silently render a *different* shadow.
function shadow(kind: 'raised', size: RaisedSize): string
function shadow(kind: 'inset', size: InsetSize): string
function shadow(kind: 'raised' | 'inset', size: RaisedSize | InsetSize): string {
  return kind === 'raised' ? RAISED[size as RaisedSize] : INSET[size as InsetSize]
}

export const tokens = {
  surface: { base: '#262932', inset: '#23262c', activePill: '#2b2f3a', scrim: 'rgba(14,16,20,.66)' },
  text: {
    onGradient: '#EEF0FF', h1: '#E8EAF2', title: '#DCE0EE', body: '#C9CEDE',
    secondary: '#B7BDD1', root: '#A6ACC0', muted: '#99A0B5', label: '#7C8399', placeholder: '#6A7288',
  },
  accent: {
    indigo: '#8F9CFF', indigoBright: '#9FA9FF', indigoHover: '#AEB9FF',
    teal: '#5FC6C0', amber: '#E8A76B', coral: '#E8837F', pink: '#E284B3', pinkText: '#E9A6C6',
    ctaGradient: 'linear-gradient(145deg,#5a68d8,#7C8CF8)',
  },
  radius: { chip: 11, button: 13, input: 14, card: 20, cardLg: 24, container: 26 },
  font: { head: "'Sora',sans-serif", body: "'Outfit',sans-serif", mono: 'ui-monospace,Menlo,monospace' },
  shadow,
  avatarGradient(hue: number): string {
    return `linear-gradient(145deg,hsl(${hue},30%,40%),hsl(${hue},34%,26%))`
  },
}
