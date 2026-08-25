# Milestone 0 — Foundation, Design System, Auth & App Shell (Detailed TDD Plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.
> **Parent roadmap:** `2026-07-23-social-calendar-v1.md` (read its *Global Constraints* and *Milestone Rules* first — they bind every task here).

**Goal:** A runnable, auth-gated Next.js PWA skeleton with the neumorphic design system, all eleven routes stubbed, and Appwrite email/password signup that seeds a new user's defaults. Ends with a real signup User Test.

**Runnable guarantee:** after every task `npm run dev` still boots and the app renders. The milestone ends at a signup→shell→logout flow you can click through (Milestone Rule #2).

**Working directory:** the Next.js app is scaffolded at the worktree root: `/Users/akos/Desktop/Social calander/.worktrees/social-calendar-v1/social-calendar/`. All paths below are relative to that `social-calendar/` app dir unless noted.

---

## Task 0.1 — Scaffold Next.js + TypeScript + test tooling

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.ts`, `vitest.config.ts`, `vitest.setup.ts`, `.env.example`, `.eslintrc.json`, `app/layout.tsx`, `app/page.tsx` (temporary), `src/test/smoke.test.ts`

**Interfaces:** Produces the toolchain every later task consumes: `npm run dev`, `npm run test`, `npm run test:cov`.

- [ ] **Step 1: Create the app scaffold**

Run (from the worktree root):
```bash
cd "/Users/akos/Desktop/Social calander/.worktrees/social-calendar-v1"
npx create-next-app@latest social-calendar --ts --app --eslint --no-tailwind --no-src-dir --import-alias "@/*" --use-npm
cd social-calendar
```
When prompted for Turbopack, accept the default. This creates `app/`, `package.json`, `tsconfig.json`, `next.config.ts`.

- [ ] **Step 2: Add test + runtime dependencies**

```bash
npm install appwrite node-appwrite zustand
npm install -D vitest @vitejs/plugin-react jsdom @testing-library/react @testing-library/user-event @testing-library/jest-dom @vitest/coverage-v8 tsx
```

- [ ] **Step 3: Configure Vitest**

Create `vitest.config.ts`:
```ts
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': fileURLToPath(new URL('./', import.meta.url)) } },
  test: {
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.ts'],
    globals: true,
    coverage: {
      provider: 'v8',
      include: ['src/domain/**', 'src/data/**', 'src/design/**', 'src/ui/**', 'src/shell/**'],
      thresholds: { 'src/domain/**': { branches: 100, functions: 100, lines: 100, statements: 100 } },
    },
  },
})
```

Create `vitest.setup.ts`:
```ts
import '@testing-library/jest-dom/vitest'
```

- [ ] **Step 4: Add scripts to `package.json`**

Merge into `"scripts"`:
```json
{
  "dev": "next dev",
  "build": "next build",
  "start": "next start",
  "test": "vitest run",
  "test:watch": "vitest",
  "test:cov": "vitest run --coverage",
  "setup:appwrite": "tsx scripts/setup-appwrite.ts"
}
```

- [ ] **Step 5: Create `.env.example`**

```bash
NEXT_PUBLIC_APPWRITE_ENDPOINT=https://cloud.appwrite.io/v1
NEXT_PUBLIC_APPWRITE_PROJECT=your_project_id
APPWRITE_API_KEY=your_server_api_key
APPWRITE_DATABASE_ID=social_calendar
GEMINI_API_KEY=unused_until_m10
```

- [ ] **Step 6: Write the smoke test**

Create `src/test/smoke.test.ts`:
```ts
import { describe, it, expect } from 'vitest'

describe('toolchain', () => {
  it('runs vitest', () => {
    expect(1 + 1).toBe(2)
  })
})
```

- [ ] **Step 7: Run the smoke test — expect PASS**

Run: `npm run test`
Expected: `1 passed`.

- [ ] **Step 8: Verify the dev server boots**

Run: `npm run dev` then open `http://localhost:3000` — the default Next.js page renders. Stop the server (Ctrl-C).

- [ ] **Step 8b: Replace the create-next-app boilerplate** *(added 2026-07-23, M0 final
review — I6; no task owned this, and all four leftovers shipped to the branch)*
  - `app/layout.tsx`: set `metadata` to the real title/description (it shipped as
    **"Create Next App"**, visible in the browser tab on every route), and **delete the
    `Geist`/`Geist_Mono` `next/font/google` setup** — the design system uses Sora + Outfit
    via `globals.css`, so those were two font requests and two CSS variables per page load
    that nothing consumed (Rule #6).
  - `README.md`: rewrite. It must document the Appwrite prerequisites, `.env` setup,
    `npm run setup:appwrite`, `npm run dev`, `npm run test:cov` and the route map.
  - Delete the unreferenced `public/{next,vercel,file,globe,window}.svg` (keep
    `app/favicon.ico`); they are also gated behind the middleware, so
    `/file.svg` unauthenticated 307s to `/login`.

- [ ] **Step 9: Commit**

```bash
git add -A && git commit -m "feat(m0): scaffold Next.js app + Vitest toolchain"
```

---

## Task 0.2 — Design tokens

**Files:** Create `src/design/tokens.ts`, `src/design/tokens.test.ts`

**Interfaces produced:** `tokens` object with `surface`, `text`, `accent`, `shadow(kind,size)`, `radius`, `font`, `avatarGradient(hue)`; consumed by every `Neu*` primitive and view.

- [ ] **Step 1: Write the failing test**

`src/design/tokens.test.ts`:
```ts
import { describe, it, expect } from 'vitest'
import { tokens } from './tokens'

describe('tokens', () => {
  it('exposes the surface + accent palette from the prototype', () => {
    expect(tokens.surface.base).toBe('#262932')
    expect(tokens.surface.inset).toBe('#23262c')
    expect(tokens.accent.indigo).toBe('#8F9CFF')
    expect(tokens.accent.teal).toBe('#5FC6C0')
    expect(tokens.accent.amber).toBe('#E8A76B')
    expect(tokens.accent.coral).toBe('#E8837F')
    expect(tokens.accent.pink).toBe('#E284B3')
  })
  it('builds a raised shadow that differs from inset', () => {
    expect(tokens.shadow('raised', 'card')).toContain('rgba(0,0,0')
    expect(tokens.shadow('inset', 'input')).toContain('inset')
    expect(tokens.shadow('raised', 'card')).not.toContain('inset')
  })
  it('builds an avatar gradient for a hue', () => {
    expect(tokens.avatarGradient(248)).toBe(
      'linear-gradient(145deg,hsl(248,30%,40%),hsl(248,34%,26%))',
    )
  })
})
```

- [ ] **Step 2: Run — expect FAIL** (`Cannot find module './tokens'`). Run: `npm run test -- tokens`

- [ ] **Step 3: Implement `src/design/tokens.ts`**

> **Rule #4 amendment (2026-07-23, M0 final review — I5):** the tables are `as const` and
> `shadow()` is **overloaded per kind**, because the two tables define different sizes:
> `ShadowSize` allowed 12 sizes × 2 kinds = 24 type-valid calls while only 13 exist, so
> `shadow('inset','cardXL')` type-checked, threw nothing, and silently rendered a
> *different* shadow (Rule #6 fidelity bug waiting for a typo). The `?? fallback` is
> deleted — it is now unreachable. `src/design/**` also joins `coverage.include`
> (Task 0.1, Step 3); it stays **un-gated** — only `src/domain/**` carries a threshold.

```ts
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

export type RaisedSize = keyof typeof RAISED
export type InsetSize = keyof typeof INSET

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
```

- [ ] **Step 4: Run — expect PASS.** Run: `npm run test -- tokens`
- [ ] **Step 5: Commit.** `git add -A && git commit -m "feat(m0): neumorphic design tokens"`

---

## Task 0.3 — Domain helpers: `initials`, `avatarHue`

**Files:** Create `src/domain/people.ts`, `src/domain/people.test.ts`

**Interfaces produced:** `initials(name: string): string`, `avatarHue(name: string): number` — consumed by `Avatar`, NavRail, PersonPicker, seed data (M1).

- [ ] **Step 1: Write the failing test** (`src/domain/people.test.ts`):
```ts
import { describe, it, expect } from 'vitest'
import { initials, avatarHue } from './people'

describe('initials', () => {
  it('takes first letters of the first two words', () => {
    expect(initials('Lena Marchetti')).toBe('LM')
    expect(initials('Sam Whitaker')).toBe('SW')
  })
  it('handles a single name', () => { expect(initials('Cher')).toBe('C') })
  it('returns empty string for empty input', () => { expect(initials('   ')).toBe('') })
})

describe('avatarHue', () => {
  it('is deterministic and within 0..359', () => {
    const h = avatarHue('Test Person')
    expect(h).toBe(avatarHue('Test Person'))
    expect(h).toBeGreaterThanOrEqual(0)
    expect(h).toBeLessThan(360)
  })
})
```

- [ ] **Step 2: Run — expect FAIL.** Run: `npm run test -- people`
- [ ] **Step 3: Implement `src/domain/people.ts`**
```ts
export function initials(name: string): string {
  return name.trim().split(/\s+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase()
}
export function avatarHue(name: string): number {
  const c = name.charCodeAt(0) || 0
  return (c * 57 + name.length * 31) % 360
}
```
- [ ] **Step 4: Run — expect PASS.** Run: `npm run test -- people`
- [ ] **Step 5: Commit.** `git add -A && git commit -m "feat(m0): initials + avatarHue domain helpers"`

---

## Task 0.4 — Neu primitives (part 1): `NeuSurface`, `NeuButton`, `Chip`

**Files:** Create `src/ui/NeuSurface.tsx`, `src/ui/NeuButton.tsx`, `src/ui/Chip.tsx`, `src/ui/primitives.test.tsx`

**Interfaces produced:** `<NeuSurface kind="raised|inset" size={ShadowSize}>`, `<NeuButton variant="cta|ghost|soft" disabled>`, `<Chip active onClick>` — consumed by every view.

- [ ] **Step 1: Write the failing test** (`src/ui/primitives.test.tsx`):
```tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NeuButton } from './NeuButton'
import { Chip } from './Chip'

describe('NeuButton', () => {
  it('renders children and fires onClick', async () => {
    const onClick = vi.fn()
    render(<NeuButton onClick={onClick}>Save</NeuButton>)
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onClick).toHaveBeenCalledOnce()
  })
  it('does not fire when disabled', async () => {
    const onClick = vi.fn()
    render(<NeuButton disabled onClick={onClick}>Save</NeuButton>)
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onClick).not.toHaveBeenCalled()
  })
})

describe('Chip', () => {
  it('marks the active chip with aria-pressed', () => {
    render(<Chip active onClick={() => {}}>Family</Chip>)
    expect(screen.getByRole('button', { name: 'Family' })).toHaveAttribute('aria-pressed', 'true')
  })
})
```

- [ ] **Step 2: Run — expect FAIL.** Run: `npm run test -- primitives`
- [ ] **Step 3: Implement the three primitives**

`src/ui/NeuSurface.tsx` (amended with Task 0.2's I5 fix — `kind` and `size` are one choice,
and the rendered output is unchanged: an inset surface still uses the `input` recipe, which
is what the old `card` default silently fell back to):
```tsx
import { tokens, type RaisedSize, type InsetSize } from '@/src/design/tokens'
import type { CSSProperties, HTMLAttributes, ReactNode } from 'react'

type Shape = { kind?: 'raised'; size?: RaisedSize } | { kind: 'inset'; size?: InsetSize }
type Props = Shape & { style?: CSSProperties; children: ReactNode } & HTMLAttributes<HTMLDivElement>

export function NeuSurface({ kind = 'raised', size, style, children, ...rest }: Props) {
  // Props guarantee `size` belongs to `kind`; destructuring is what loses that
  // correlation, so the casts below are safe and the call sites stay checked.
  const boxShadow = kind === 'inset'
    ? tokens.shadow('inset', (size ?? 'input') as InsetSize)
    : tokens.shadow('raised', (size ?? 'card') as RaisedSize)
  return (
    <div
      style={{
        background: kind === 'inset' ? tokens.surface.inset : tokens.surface.base,
        borderRadius: tokens.radius.card,
        boxShadow,
        ...style,
      }}
      {...rest}
    >
      {children}
    </div>
  )
}
```

`src/ui/NeuButton.tsx`:
```tsx
import { tokens } from '@/src/design/tokens'
import type { ButtonHTMLAttributes } from 'react'

type Variant = 'cta' | 'ghost' | 'soft'
export function NeuButton({ variant = 'soft', disabled, style, children, ...rest }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  const base = {
    border: 'none', cursor: disabled ? 'default' : 'pointer', fontFamily: tokens.font.body,
    fontSize: 12.5, fontWeight: 600, padding: '10px 16px', borderRadius: tokens.radius.button,
    opacity: disabled ? 0.5 : 1,
  } as const
  const skins: Record<Variant, object> = {
    cta: { color: tokens.text.onGradient, background: tokens.accent.ctaGradient, boxShadow: tokens.shadow('raised', 'cta') },
    soft: { color: tokens.accent.indigoBright, background: tokens.surface.base, boxShadow: tokens.shadow('raised', 'button') },
    ghost: { color: tokens.text.muted, background: 'transparent' },
  }
  return <button disabled={disabled} style={{ ...base, ...skins[variant], ...style }} {...rest}>{children}</button>
}
```

`src/ui/Chip.tsx`:
```tsx
import { tokens } from '@/src/design/tokens'
import type { ReactNode } from 'react'

export function Chip({ active, onClick, children }: { active?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      aria-pressed={!!active}
      onClick={onClick}
      style={{
        border: 'none', cursor: 'pointer', fontFamily: tokens.font.body, fontSize: 12,
        padding: '8px 16px', borderRadius: 20,
        color: active ? tokens.accent.indigoBright : tokens.text.label,
        background: active ? tokens.surface.base : tokens.surface.inset,
        boxShadow: active ? tokens.shadow('raised', 'chip') : tokens.shadow('inset', 'chip'),
      }}
    >
      {children}
    </button>
  )
}
```

- [ ] **Step 4: Run — expect PASS.** Run: `npm run test -- primitives`
- [ ] **Step 5: Commit.** `git add -A && git commit -m "feat(m0): NeuSurface + NeuButton + Chip primitives"`

---

## Task 0.5 — Neu primitives (part 2): `Toggle`, `SegmentedControl`, `Avatar`

**Files:** Create `src/ui/Toggle.tsx`, `src/ui/SegmentedControl.tsx`, `src/ui/Avatar.tsx`, `src/ui/controls.test.tsx`

**Interfaces produced:** `<Toggle checked onChange variant="indigo|amber">`, `<SegmentedControl options value onChange>`, `<Avatar name size>` (uses `initials`/`avatarHue`).

- [ ] **Step 1: Write the failing test** (`src/ui/controls.test.tsx`):
```tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Toggle } from './Toggle'
import { SegmentedControl } from './SegmentedControl'
import { Avatar } from './Avatar'

describe('Toggle', () => {
  it('exposes checked state and flips on click', async () => {
    const onChange = vi.fn()
    render(<Toggle checked={false} onChange={onChange} label="App lock" />)
    const sw = screen.getByRole('switch', { name: 'App lock' })
    expect(sw).toHaveAttribute('aria-checked', 'false')
    await userEvent.click(sw)
    expect(onChange).toHaveBeenCalledWith(true)
  })
})

describe('SegmentedControl', () => {
  it('marks the selected option and reports changes', async () => {
    const onChange = vi.fn()
    render(<SegmentedControl options={['Month','Split','Agenda','List']} value="Month" onChange={onChange} />)
    expect(screen.getByRole('button', { name: 'Month' })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'Agenda' }))
    expect(onChange).toHaveBeenCalledWith('Agenda')
  })
})

describe('Avatar', () => {
  it('shows initials for the name', () => {
    render(<Avatar name="Lena Marchetti" />)
    expect(screen.getByText('LM')).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Run — expect FAIL.** Run: `npm run test -- controls`
- [ ] **Step 3: Implement the three controls**

`src/ui/Toggle.tsx`:
```tsx
import { tokens } from '@/src/design/tokens'
export function Toggle({ checked, onChange, label, variant = 'indigo' }:
  { checked: boolean; onChange: (v: boolean) => void; label: string; variant?: 'indigo' | 'amber' }) {
  const onGrad = variant === 'amber'
    ? 'linear-gradient(145deg,#c88a52,#E8A76B)'
    : tokens.accent.ctaGradient
  return (
    <button role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
      style={{ position: 'relative', width: 54, height: 31, border: 'none', cursor: 'pointer', borderRadius: 16,
        background: checked ? onGrad : tokens.surface.inset,
        boxShadow: checked ? 'inset 2px 2px 5px rgba(0,0,0,.35)' : tokens.shadow('inset', 'track') }}>
      <span style={{ position: 'absolute', top: 4, left: checked ? 27 : 4, width: 23, height: 23, borderRadius: '50%',
        transition: 'left .25s', background: 'linear-gradient(145deg,#3a3e4a,#2c2f38)',
        boxShadow: '2px 2px 5px rgba(0,0,0,.45),-1px -1px 3px rgba(255,255,255,.07)' }} />
    </button>
  )
}
```

`src/ui/SegmentedControl.tsx`:
```tsx
import { tokens } from '@/src/design/tokens'
export function SegmentedControl<T extends string>({ options, value, onChange }:
  { options: readonly T[]; value: T; onChange: (v: T) => void }) {
  return (
    <div style={{ display: 'flex', gap: 8, padding: 6, borderRadius: 16, background: tokens.surface.inset,
      boxShadow: tokens.shadow('inset', 'track'), alignSelf: 'flex-start' }}>
      {options.map((o) => {
        const active = o === value
        return (
          <button key={o} aria-pressed={active} onClick={() => onChange(o)}
            style={{ border: 'none', cursor: 'pointer', fontFamily: tokens.font.body, fontSize: 12.5,
              fontWeight: active ? 600 : 400, padding: '8px 16px', borderRadius: 12,
              color: active ? tokens.accent.indigoBright : tokens.text.label,
              background: active ? tokens.surface.activePill : 'transparent',
              boxShadow: active ? tokens.shadow('raised', 'chip') : 'none' }}>
            {o}
          </button>
        )
      })}
    </div>
  )
}
```

`src/ui/Avatar.tsx`:
```tsx
import { tokens } from '@/src/design/tokens'
import { initials as toInitials, avatarHue } from '@/src/domain/people'
export function Avatar({ name, hue, size = 40 }: { name: string; hue?: number; size?: number }) {
  const h = hue ?? avatarHue(name)
  return (
    <div aria-hidden style={{ width: size, height: size, borderRadius: '50%', flex: 'none',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontFamily: tokens.font.body, fontWeight: 600, fontSize: size * 0.36, color: '#E3E7F7',
      background: tokens.avatarGradient(h), boxShadow: tokens.shadow('raised', 'avatar') }}>
      {toInitials(name)}
    </div>
  )
}
```

- [ ] **Step 4: Run — expect PASS.** Run: `npm run test -- controls`
- [ ] **Step 5: Commit.** `git add -A && git commit -m "feat(m0): Toggle + SegmentedControl + Avatar"`

---

## Task 0.6 — Neu primitives (part 3): `Modal`, `StatTile`, `ProgressBar`, `EmptyState`

**Files:** Create `src/ui/Modal.tsx`, `src/ui/StatTile.tsx`, `src/ui/ProgressBar.tsx`, `src/ui/EmptyState.tsx`, `src/ui/surfaces.test.tsx`

**Interfaces produced:** `<Modal open onClose title>`, `<StatTile label value tone>`, `<ProgressBar pct tone>`, `<EmptyState>`.

- [ ] **Step 1: Write the failing test** (`src/ui/surfaces.test.tsx`):
```tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Modal } from './Modal'

describe('Modal', () => {
  it('renders nothing when closed', () => {
    const { container } = render(<Modal open={false} onClose={() => {}} title="X"><p>body</p></Modal>)
    expect(container).toBeEmptyDOMElement()
  })
  it('closes on backdrop click but not on content click', async () => {
    const onClose = vi.fn()
    render(<Modal open onClose={onClose} title="New person"><p>body</p></Modal>)
    await userEvent.click(screen.getByText('body'))
    expect(onClose).not.toHaveBeenCalled()
    await userEvent.click(screen.getByTestId('modal-backdrop'))
    expect(onClose).toHaveBeenCalledOnce()
  })
})
```

- [ ] **Step 2: Run — expect FAIL.** Run: `npm run test -- surfaces`
- [ ] **Step 3: Implement the four surfaces**

`src/ui/Modal.tsx`:
```tsx
import { tokens } from '@/src/design/tokens'
import type { ReactNode } from 'react'
export function Modal({ open, onClose, title, children }:
  { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  if (!open) return null
  return (
    <div data-testid="modal-backdrop" onClick={onClose}
      style={{ position: 'fixed', inset: 0, zIndex: 100, display: 'flex', alignItems: 'center',
        justifyContent: 'center', background: tokens.surface.scrim }}>
      <div onClick={(e) => e.stopPropagation()}
        style={{ width: 440, maxWidth: '92vw', maxHeight: '86vh', overflow: 'auto', padding: '30px 32px',
          borderRadius: tokens.radius.cardLg, background: tokens.surface.base, boxShadow: tokens.shadow('raised', 'modal'),
          display: 'flex', flexDirection: 'column', gap: 20 }}>
        <h2 style={{ margin: 0, fontFamily: tokens.font.head, fontSize: 19, fontWeight: 600, color: tokens.text.h1 }}>{title}</h2>
        {children}
      </div>
    </div>
  )
}
```

`src/ui/StatTile.tsx`:
```tsx
import { tokens } from '@/src/design/tokens'
const TONE = { neutral: tokens.text.h1, positive: tokens.accent.teal, warning: tokens.accent.amber, accent: tokens.accent.indigoBright }
export function StatTile({ label, value, tone = 'neutral' }:
  { label: string; value: string; tone?: keyof typeof TONE }) {
  return (
    <div style={{ flex: 1, minWidth: 0, padding: '20px 24px', borderRadius: tokens.radius.card,
      background: tokens.surface.base, boxShadow: tokens.shadow('raised', 'cardL') }}>
      <div style={{ fontSize: 11.5, letterSpacing: '.09em', textTransform: 'uppercase', color: tokens.text.label, marginBottom: 8 }}>{label}</div>
      <div style={{ fontFamily: tokens.font.head, fontSize: 26, fontWeight: 700, color: TONE[tone] }}>{value}</div>
    </div>
  )
}
```

`src/ui/ProgressBar.tsx`:
```tsx
import { tokens } from '@/src/design/tokens'
export function ProgressBar({ pct, fill = tokens.accent.ctaGradient }: { pct: number; fill?: string }) {
  const clamped = Math.max(0, Math.min(100, pct))
  return (
    <div style={{ height: 10, borderRadius: 6, background: tokens.surface.inset, boxShadow: tokens.shadow('inset', 'track'), overflow: 'hidden' }}>
      <div style={{ width: `${clamped}%`, height: '100%', background: fill }} />
    </div>
  )
}
```

`src/ui/EmptyState.tsx`:
```tsx
import { tokens } from '@/src/design/tokens'
export function EmptyState({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ padding: '16px 20px', borderRadius: tokens.radius.card, textAlign: 'center',
      background: tokens.surface.inset, boxShadow: tokens.shadow('inset', 'input'),
      fontSize: 13.5, color: tokens.text.label }}>{children}</div>
  )
}
```

- [ ] **Step 4: Run — expect PASS.** Run: `npm run test -- surfaces`
- [ ] **Step 5: Commit.** `git add -A && git commit -m "feat(m0): Modal + StatTile + ProgressBar + EmptyState"`

---

## Task 0.7 — Appwrite SDK factories + schema + setup script

**Files:** Create `src/data/appwrite.ts`, `src/data/schema.ts`, `scripts/setup-appwrite.ts`, `src/data/appwrite.test.ts`

**Interfaces produced:** `createAdminClient()`, `createSessionClient(sessionSecret)`, `createBrowserClient()`; `DB_ID`, `COLLECTIONS` (ids), typed doc shapes; `setup-appwrite.ts` (idempotent bootstrap).

- [ ] **Step 1: Write the failing test** (`src/data/appwrite.test.ts`):
```ts
import { describe, it, expect, beforeEach } from 'vitest'
import { COLLECTIONS } from './schema'

describe('schema', () => {
  it('declares every v1 collection id', () => {
    expect(COLLECTIONS).toMatchObject({
      people: 'people', circles: 'circles', sections: 'sections', sectionTemplates: 'sectionTemplates',
      events: 'events', interactions: 'interactions', tasks: 'tasks', taskLists: 'taskLists',
      gifts: 'gifts', giftHistory: 'giftHistory', captureNotes: 'captureNotes', settings: 'settings',
    })
  })
})

describe('createAdminClient', () => {
  beforeEach(() => { delete process.env.APPWRITE_API_KEY })
  it('throws without a server API key', async () => {
    const { createAdminClient } = await import('./appwrite')
    expect(() => createAdminClient()).toThrow(/APPWRITE_API_KEY/)
  })
})
```
> Note (D12): there is intentionally **no** `threads` collection — threads are `looseEnd` tasks.

- [ ] **Step 2: Run — expect FAIL.** Run: `npm run test -- appwrite`
- [ ] **Step 3: Implement schema + factories**

`src/data/schema.ts`:
```ts
export const DB_ID = process.env.APPWRITE_DATABASE_ID ?? 'social_calendar'
export const COLLECTIONS = {
  people: 'people', circles: 'circles', sections: 'sections', sectionTemplates: 'sectionTemplates',
  events: 'events', interactions: 'interactions', tasks: 'tasks', taskLists: 'taskLists',
  gifts: 'gifts', giftHistory: 'giftHistory', captureNotes: 'captureNotes', settings: 'settings',
} as const
export type CollectionId = keyof typeof COLLECTIONS

export type CadenceUnit = 'days' | 'weeks' | 'months'
export interface Cadence { every: number; unit: CadenceUnit }
// `updatedAt` is OPTIONAL until a milestone provisions and writes it (M0 final review, I7):
// this script creates `circles` with `name` + `order` only, so a required `string` promises
// M1 a value the runtime never delivers. M1 makes it required when it provisions it.
export interface CircleDoc { $id: string; name: string; order: number; updatedAt?: string }
export interface SettingsDoc {
  $id: string; appLock: boolean; e2eSync: boolean; hideSensitive: boolean; ai: boolean;
  userTimezone: string; digestDay: string; digestTime: string
}
```

`src/data/appwrite.ts`:
```ts
import { Client as ServerClient, Databases, Account, ID } from 'node-appwrite'

const endpoint = process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT!
const project = process.env.NEXT_PUBLIC_APPWRITE_PROJECT!

export function createAdminClient() {
  const key = process.env.APPWRITE_API_KEY
  if (!key) throw new Error('APPWRITE_API_KEY is required for the admin client')
  const client = new ServerClient().setEndpoint(endpoint).setProject(project).setKey(key)
  return { client, databases: new Databases(client), account: new Account(client), ID }
}

export function createSessionClient(sessionSecret: string) {
  const client = new ServerClient().setEndpoint(endpoint).setProject(project).setSession(sessionSecret)
  return { client, databases: new Databases(client), account: new Account(client) }
}
```
> The browser client lives in a `'use client'` module (`src/data/browserClient.ts`) built in Task 0.8 to avoid importing `node-appwrite` into client bundles.

- [ ] **Step 4: Write the idempotent setup script** `scripts/setup-appwrite.ts`

> **Rule #4 amendment (2026-07-23, M0 final review — I2):** the idempotency contract
> below now has to cover the **403 quota** case as well as 409. Appwrite evaluates the
> plan quota *before* the id conflict, so re-creating an existing database (or
> collection) on a maxed-out plan returns `403 additional_resource_not_allowed`, which
> `ensure()` rethrows — aborting the script on the first line of `main()` and making the
> bootstrap un-re-runnable (which is what blocked the C1 remediation). Plan-limited
> resources are therefore **read first, created only when absent** (`ensureOnce`).
>
> **Rule #4 amendment (2026-07-23, M0 re-review — Important 1):** "Attributes keep the
> 409 path" (the sentence that used to close the paragraph above) stopped being true, and
> the verbatim block below still showed the abandoned approach —
> `await ensure(() => databases.createStringAttribute(...))` for every attribute, unchanged
> since before `0319935`, even though `bbf63b3` (which landed *after* `0319935`) rewrote the
> attribute path entirely. An M1 executor adding `people`/`circles` attributes from this
> block would have re-broken the bootstrap.
>
> Attributes have the identical before-the-conflict-check ordering problem `ensureOnce`
> solves for databases and collections, but Appwrite surfaces it as a different status
> code: it validates a collection's attribute count/row-size limit **before** checking
> whether the attribute key already exists, so re-creating an existing attribute on a
> fully-provisioned collection fails with `400 attribute_limit_exceeded` — not the 409
> `ensure()` watches for — aborting `main()` the same way the untreated 403 used to. There
> is no cheap per-attribute existence probe the way `databases.get()`/`getCollection()`
> gives `ensureOnce` one for db/collection, so rather than adding a third status-code
> special case, the shipped script reads a collection's current attribute keys **once**
> (`attributeKeysOf`) and `ensureAttribute` skips creation outright for any key already
> present — no API call, no error code, on the common (already-provisioned) path at all.
> The block below is the script exactly as shipped, comments included.
>
> **Rule #4 amendment (2026-07-23, M0 re-review — Important 2):** this block never
> provisioned `digestDay` / `digestTime`, even though both are part of `SettingsDoc`
> (above) and the seed plan (Task 0.8) — that omission is the root cause of **C1**:
> `signUp` writes the settings doc, containing both fields, as its *last* seeding write,
> and Appwrite rejected the unrecognized attribute with `400 document_invalid_structure:
> Unknown attribute: "digestDay"`, so signup died after creating an account the user
> couldn't re-register but could still log into, with no settings doc. The block below
> provisions both (`settings.digestDay`, `settings.digestTime`).

```ts
import 'dotenv/config'
import { createAdminClient } from '../src/data/appwrite'
import { DB_ID, COLLECTIONS } from '../src/data/schema'
import { Permission, Role } from 'node-appwrite'

async function ensure(fn: () => Promise<unknown>, label: string) {
  try { await fn(); console.log('created', label) }
  catch (e) { if ((e as { code?: number })?.code === 409) console.log('exists ', label); else throw e }
}

/**
 * Idempotency for plan-limited resources (databases, collections). Appwrite
 * evaluates the plan quota BEFORE the id conflict, so re-creating one that
 * already exists on a maxed-out plan fails with 403
 * `additional_resource_not_allowed` — not the 409 `ensure()` swallows — which
 * aborted this script on the first line of main() and made the whole bootstrap
 * un-re-runnable. So: ask whether it exists, and only create when it does not.
 */
async function ensureOnce(read: () => Promise<unknown>, create: () => Promise<unknown>, label: string) {
  try {
    await read()
    console.log('exists ', label)
    return
  } catch (e) {
    if ((e as { code?: number })?.code !== 404) throw e
  }
  await ensure(create, label)
}

/**
 * Attributes have the same ordering problem as ensureOnce, but with yet
 * another status code: Appwrite validates a collection's attribute
 * count/row-size limit BEFORE checking whether the attribute key already
 * exists, so re-creating an attribute that's already there on a
 * fully-provisioned collection fails with 400 `attribute_limit_exceeded`
 * rather than the 409 `ensure()` watches for — which aborted main() the same
 * way the untreated 403 used to (see ensureOnce above), just one step further
 * in. There's no cheap per-attribute existence probe the way
 * databases.get()/getCollection() gives ensureOnce one for db/collection, so
 * rather than adding yet another status-code special case, read a
 * collection's current attribute keys ONCE and skip creation outright for any
 * key already present — no API call, no error code, on the common
 * (already-provisioned) path at all.
 */
async function attributeKeysOf(read: () => Promise<{ attributes: { key: string }[] }>): Promise<Set<string>> {
  const { attributes } = await read()
  return new Set(attributes.map((a) => a.key))
}

async function ensureAttribute(existingKeys: Set<string>, key: string, create: () => Promise<unknown>, label: string) {
  if (existingKeys.has(key)) { console.log('exists ', label); return }
  await ensure(create, label)
}

async function main() {
  const { databases } = createAdminClient()
  await ensureOnce(() => databases.get(DB_ID), () => databases.create(DB_ID, 'Social Calendar'), `db ${DB_ID}`)
  for (const id of Object.values(COLLECTIONS)) {
    await ensureOnce(
      () => databases.getCollection(DB_ID, id),
      () => databases.createCollection(DB_ID, id, id, [Permission.create(Role.users())], true /* documentSecurity */),
      `collection ${id}`,
    )
  }
  // Attributes are added per-collection in the milestone that first uses each collection.
  // M0 needs `circles`, `sectionTemplates`, and `settings` attributes for signup seeding:
  const circleKeys = await attributeKeysOf(() => databases.getCollection(DB_ID, COLLECTIONS.circles))
  await ensureAttribute(circleKeys, 'name', () => databases.createStringAttribute(DB_ID, COLLECTIONS.circles, 'name', 64, true), 'circles.name')
  await ensureAttribute(circleKeys, 'order', () => databases.createIntegerAttribute(DB_ID, COLLECTIONS.circles, 'order', true), 'circles.order')

  const settingsKeys = await attributeKeysOf(() => databases.getCollection(DB_ID, COLLECTIONS.settings))
  await ensureAttribute(settingsKeys, 'userTimezone', () => databases.createStringAttribute(DB_ID, COLLECTIONS.settings, 'userTimezone', 64, false), 'settings.userTimezone')
  for (const b of ['appLock', 'e2eSync', 'hideSensitive', 'ai']) {
    await ensureAttribute(settingsKeys, b, () => databases.createBooleanAttribute(DB_ID, COLLECTIONS.settings, b, false), `settings.${b}`)
  }
  await ensureAttribute(settingsKeys, 'digestDay', () => databases.createStringAttribute(DB_ID, COLLECTIONS.settings, 'digestDay', 16, false), 'settings.digestDay')
  await ensureAttribute(settingsKeys, 'digestTime', () => databases.createStringAttribute(DB_ID, COLLECTIONS.settings, 'digestTime', 16, false), 'settings.digestTime')

  const sectionTemplateKeys = await attributeKeysOf(() => databases.getCollection(DB_ID, COLLECTIONS.sectionTemplates))
  await ensureAttribute(sectionTemplateKeys, 'title', () => databases.createStringAttribute(DB_ID, COLLECTIONS.sectionTemplates, 'title', 128, true), 'sectionTemplates.title')
  await ensureAttribute(sectionTemplateKeys, 'payload', () => databases.createStringAttribute(DB_ID, COLLECTIONS.sectionTemplates, 'payload', 8192, true), 'sectionTemplates.payload')
  console.log('done')
}
main().catch((e) => { console.error(e); process.exit(1) })
```
> Install `dotenv` for the script: `npm i -D dotenv`.

- [ ] **Step 5: Run — expect PASS (unit).** Run: `npm run test -- appwrite`
- [ ] **Step 6: Run the bootstrap against your Appwrite project** (needs `.env.local`, see roadmap *Appwrite Setup*). Run: `npm run setup:appwrite` → prints `created`/`exists` per collection, ends `done`.
- [ ] **Step 7: Commit.** `git add -A && git commit -m "feat(m0): Appwrite factories, schema + idempotent setup script"`

---

## Task 0.8 — Auth actions + new-user seeding

**Files:** Create `src/data/browserClient.ts`, `src/data/seed.ts`, `app/(auth)/actions.ts`, `src/data/seed.test.ts`

**Interfaces produced:** `seedNewUser(userId): SeedPlan` (pure) + `applySeed(databases, userId, plan)`; server actions `signUp`, `logIn`, `logOut`.

- [ ] **Step 1: Write the failing test** (`src/data/seed.test.ts`) — pure seed plan:
```ts
import { describe, it, expect } from 'vitest'
import { seedNewUser } from './seed'

describe('seedNewUser', () => {
  const plan = seedNewUser('user123', 'Europe/Vienna')
  it('creates the four default circles in order', () => {
    expect(plan.circles.map((c) => c.name)).toEqual(['Family', 'Close Friends', 'Work', 'New People'])
    expect(plan.circles.map((c) => c.order)).toEqual([0, 1, 2, 3])
  })
  it('creates the six starter templates with the two sensitive ones flagged', () => {
    expect(plan.templates.map((t) => t.title)).toEqual(['Likes', 'Dislikes', 'Triggers', 'Personal Info', 'Health', 'Hobbies'])
    expect(plan.templates.find((t) => t.title === 'Triggers')!.sensitive).toBe(true)
    expect(plan.templates.find((t) => t.title === 'Health')!.sensitive).toBe(true)
    expect(plan.templates.find((t) => t.title === 'Likes')!.sensitive).toBe(false)
  })
  it('creates one settings doc with the spec defaults', () => {
    expect(plan.settings).toMatchObject({
      appLock: true, e2eSync: true, hideSensitive: true, ai: false, userTimezone: 'Europe/Vienna',
      digestDay: 'Sunday', digestTime: '18:00',
    })
  })
})
```

- [ ] **Step 2: Run — expect FAIL.** Run: `npm run test -- seed`
- [ ] **Step 3: Implement `src/data/seed.ts`**
```ts
import type { CircleDoc, SettingsDoc } from './schema'

export interface TemplateSeed { title: string; description: string; sensitive: boolean; inputs: { label: string; type: string }[] }
export interface SeedPlan {
  circles: Pick<CircleDoc, 'name' | 'order'>[]
  templates: TemplateSeed[]
  settings: Omit<SettingsDoc, '$id'>
}

export function seedNewUser(_userId: string, timezone = 'UTC'): SeedPlan {
  return {
    circles: [
      { name: 'Family', order: 0 }, { name: 'Close Friends', order: 1 },
      { name: 'Work', order: 2 }, { name: 'New People', order: 3 },
    ],
    templates: [
      { title: 'Likes', description: 'Things they enjoy', sensitive: false, inputs: [{ label: 'Likes', type: 'tags' }] },
      { title: 'Dislikes', description: 'Things to avoid', sensitive: false, inputs: [{ label: 'Dislikes', type: 'tags' }] },
      { title: 'Triggers', description: 'Handle with care', sensitive: true, inputs: [{ label: 'Triggers', type: 'bullets' }] },
      { title: 'Personal Info', description: 'Key facts', sensitive: false, inputs: [{ label: 'Details', type: 'fields' }] },
      { title: 'Health', description: 'Health notes', sensitive: true, inputs: [{ label: 'Notes', type: 'bullets' }] },
      { title: 'Hobbies', description: 'What they do for fun', sensitive: false, inputs: [{ label: 'Hobbies', type: 'bullets' }] },
    ],
    settings: { appLock: true, e2eSync: true, hideSensitive: true, ai: false, userTimezone: timezone, digestDay: 'Sunday', digestTime: '18:00' },
  }
}

// Added by the Rule #4 amendment in Step 4 (I3): the document writes belong in the
// data layer, and the settings doc goes first.
export function ownerPermissions(userId: string): string[] {
  return [Permission.read(Role.user(userId)), Permission.update(Role.user(userId)), Permission.delete(Role.user(userId))]
}

export async function applySeed(databases: Databases, userId: string, plan: SeedPlan): Promise<void> {
  const owner = ownerPermissions(userId)
  await databases.createDocument(DB_ID, COLLECTIONS.settings, ID.unique(), plan.settings, owner)
  for (const c of plan.circles) {
    await databases.createDocument(DB_ID, COLLECTIONS.circles, ID.unique(), c, owner)
  }
  for (const t of plan.templates) {
    await databases.createDocument(DB_ID, COLLECTIONS.sectionTemplates, ID.unique(), { title: t.title, payload: JSON.stringify(t) }, owner)
  }
}
```

- [ ] **Step 4: Implement the browser client + server actions**

> **Rule #4 amendment (2026-07-23, M0 final review — I3 + I4, both human-ratified):**
> this step originally read *"no dedicated unit test — exercised by the User Test; keep
> them thin"*. Both halves of that are overruled.
>
> 1. **The test exemption is REMOVED** (I4). Its stated rationale — "server actions can't
>    run in jsdom" — does not cover what is actually worth testing here: the `owner`
>    permission array and the session-cookie options are literal data structures, and
>    they are the whole per-user-isolation + session-security story. `app/(auth)/actions.test.ts`
>    mocks `@/src/data/appwrite`, `next/headers` and `next/navigation`, calls `signUp`
>    with a real `FormData`, and asserts both. **M1–M17 do not inherit the exemption:**
>    a task-level "no test" note does not survive when its rationale does not cover the
>    testable surface (same ruling as 0.10).
> 2. **"Keep them thin" is overruled for seeding order + failure handling** (I3).
>    `signUp` writes the **settings doc first** — "a settings doc exists from M0" is the
>    invariant M11/M14/M15 are built on, and it was the *last* write, so the C1 failure
>    left accounts with 10 documents and no settings. Seeding is then wrapped so that a
>    seeding failure **still sets the session cookie** and redirects to
>    `/calendar?seed=failed`, where `src/shell/SeedNotice.tsx` explains it. An account
>    with a session is recoverable; one with neither session nor cookie is an orphan the
>    user cannot even re-register. The document writes live in `applySeed(databases,
>    userId, plan)` in `src/data/seed.ts` — the interface this task always declared, and
>    the layer Appwrite access belongs in.
> 3. **No `ensureSeed`-on-login.** The reviewer's optional third suggestion (self-healing
>    seed on every login) is explicitly **deferred to M1**, where it can share the "Load
>    demo data" path.

`src/data/browserClient.ts`:
```ts
'use client'
import { Client, Account } from 'appwrite'
export function browserAccount() {
  const client = new Client()
    .setEndpoint(process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT!)
    .setProject(process.env.NEXT_PUBLIC_APPWRITE_PROJECT!)
  return new Account(client)
}
```

`app/(auth)/actions.ts` (amended — `signUp`/`logIn` take `(prevState, formData)` and return
`AuthState` so the form can render the failure; see Task 0.10's house-style note):
```ts
'use server'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { createAdminClient, createSessionClient } from '@/src/data/appwrite'
import { applySeed, seedNewUser } from '@/src/data/seed'
import { ID } from 'node-appwrite'

const COOKIE = 'sc_session'
const AFTER_AUTH = '/calendar'

export interface AuthState { error?: string }
interface SessionLike { secret: string; expire: string }

function messageFor(e: unknown, fallback: string): string {
  return e instanceof Error && e.message ? e.message : fallback
}

async function startSession(session: SessionLike): Promise<void> {
  const jar = await cookies()
  jar.set(COOKIE, session.secret, {
    httpOnly: true, secure: true, sameSite: 'strict', path: '/', expires: new Date(session.expire),
  })
}

type SignUpOutcome = { ok: true; session: SessionLike; seeded: boolean } | { ok: false; error: string }

async function createAccount(email: string, password: string, tz: string): Promise<SignUpOutcome> {
  try {
    const { account, databases } = createAdminClient()
    const user = await account.create(ID.unique(), email, password)
    const session = await account.createEmailPasswordSession(email, password)
    let seeded = true
    try { await applySeed(databases, user.$id, seedNewUser(user.$id, tz)) }
    catch (e) { console.error('[signUp] seeding the new user failed', e); seeded = false }
    return { ok: true, session, seeded }
  } catch (e) {
    return { ok: false, error: messageFor(e, 'Could not create your account. Please try again.') }
  }
}

export async function signUp(_prev: AuthState | undefined, formData: FormData): Promise<AuthState> {
  const email = String(formData.get('email')), password = String(formData.get('password'))
  const tz = String(formData.get('tz') || 'UTC')
  const outcome = await createAccount(email, password, tz)
  if (!outcome.ok) return { error: outcome.error }
  await startSession(outcome.session)
  // redirect() works by throwing NEXT_REDIRECT — it must stay outside every try/catch.
  redirect(outcome.seeded ? AFTER_AUTH : `${AFTER_AUTH}?seed=failed`)
}

async function authenticate(email: string, password: string): Promise<{ session: SessionLike } | { error: string }> {
  try {
    const { account } = createAdminClient()
    return { session: await account.createEmailPasswordSession(email, password) }
  } catch (e) {
    return { error: messageFor(e, 'Could not log you in. Please check your email and password.') }
  }
}

export async function logIn(_prev: AuthState | undefined, formData: FormData): Promise<AuthState> {
  const result = await authenticate(String(formData.get('email')), String(formData.get('password')))
  if ('error' in result) return { error: result.error }
  await startSession(result.session)
  redirect(AFTER_AUTH)
}

export async function logOut() {
  const c = await cookies(); const secret = c.get(COOKIE)?.value
  if (secret) { try { await createSessionClient(secret).account.deleteSession('current') } catch {} }
  c.delete(COOKIE); redirect('/login')
}
```

`src/shell/SeedNotice.tsx` (the non-fatal seeding surface; mounted in the `(app)` layout
inside `<Suspense fallback={null}>` because it reads `useSearchParams`):
```tsx
'use client'
import { useSearchParams } from 'next/navigation'
export function SeedNotice() {
  const failed = useSearchParams().get('seed') === 'failed'
  if (!failed) return null
  return <p role="status">Your account is ready, but your default circles and section templates could not be created. You can retry from Settings.</p>
}
```

- [ ] **Step 5: Run — expect PASS (seed + actions).** Run: `npm run test -- seed actions`
- [ ] **Step 6: Commit.** `git add -A && git commit -m "feat(m0): auth actions + pure new-user seeding"`

---

## Task 0.9 — Middleware route gate

**Files:** Create `middleware.ts`, `src/domain/authGate.ts`, `src/domain/authGate.test.ts`

**Interfaces produced:** `gate({ hasSession, pathname }): { redirect: string | null }` — pure, fully tested; `middleware.ts` wires it to the `sc_session` cookie.

- [ ] **Step 1: Write the failing test** (`src/domain/authGate.test.ts`):
```ts
import { describe, it, expect } from 'vitest'
import { gate } from './authGate'

describe('gate', () => {
  it('redirects an unauthenticated visitor to /login', () => {
    expect(gate({ hasSession: false, pathname: '/calendar' })).toEqual({ redirect: '/login' })
  })
  it('lets an authenticated visitor through', () => {
    expect(gate({ hasSession: true, pathname: '/calendar' })).toEqual({ redirect: null })
  })
  it('sends a logged-in user off /login to /calendar', () => {
    expect(gate({ hasSession: true, pathname: '/login' })).toEqual({ redirect: '/calendar' })
  })
  it('allows /login for an unauthenticated visitor', () => {
    expect(gate({ hasSession: false, pathname: '/login' })).toEqual({ redirect: null })
  })
})
```

- [ ] **Step 2: Run — expect FAIL.** Run: `npm run test -- authGate`
- [ ] **Step 3: Implement**

`src/domain/authGate.ts`:
```ts
export function gate({ hasSession, pathname }: { hasSession: boolean; pathname: string }): { redirect: string | null } {
  const onLogin = pathname === '/login'
  if (!hasSession) return { redirect: onLogin ? null : '/login' }
  return { redirect: onLogin ? '/calendar' : null }
}
```

`middleware.ts`:
```ts
import { NextRequest, NextResponse } from 'next/server'
import { gate } from '@/src/domain/authGate'

export function middleware(req: NextRequest) {
  const hasSession = Boolean(req.cookies.get('sc_session')?.value)
  const { redirect } = gate({ hasSession, pathname: req.nextUrl.pathname })
  if (redirect) return NextResponse.redirect(new URL(redirect, req.url))
  return NextResponse.next()
}
export const config = { matcher: ['/((?!api|_next/static|_next/image|favicon.ico|manifest.webmanifest|icons).*)'] }
```

> **Rule #4 amendment (2026-07-23, M0 final review — C2):** this file originally forwarded
> the path as an `x-pathname` request header for the `(app)` layout to read. That is
> deleted: App Router layouts do not re-render on client-side navigation, so the header's
> only consumer froze at the last hard load (see Task 0.11). It had zero consumers left,
> and dead wiring reserved "for M1" is worse than none.

- [ ] **Step 4: Run — expect PASS.** Run: `npm run test -- authGate`
- [ ] **Step 5: Commit.** `git add -A && git commit -m "feat(m0): pure auth gate + middleware"`

---

## Task 0.10 — Login / signup page + recovery-key onboarding stub

**Files:** Create `app/(auth)/login/page.tsx`, `app/(auth)/login/AuthForm.tsx`

**Interfaces:** Consumes `signUp`/`logIn` server actions. Recovery-key step is a UI stub (real KDF/recovery lands in M15) so the flow reads correctly now.

- [ ] **Step 1: Implement the auth page**

> **Rule #4 amendment (2026-07-23, M0 final review — I1). This is now the house style for
> every server action in M1–M17.** The plan never specified an error path: `signUp`/`logIn`
> threw, there was no `error.tsx` anywhere, and so every wrong password, duplicate-email
> signup and network blip replaced the login screen with Next's opaque "A server error
> occurred" page — the form gone, no way back. The pattern, in three parts:
>
> 1. **Actions return failures, they do not throw.** `(prevState, formData) => Promise<State>`
>    with a `{ error }` shape; the Appwrite call sits in a `try`/`catch`.
> 2. **`redirect()` is called OUTSIDE every try/catch.** It works by throwing
>    `NEXT_REDIRECT`; a naive catch swallows it and silently breaks the happy path. (If a
>    catch must wrap it, re-throw when the digest starts with `NEXT_REDIRECT`.)
> 3. **The form drives the action with `useActionState`** and renders `state.error` in an
>    element with `role="alert"`; `app/error.tsx` is the last-resort boundary for anything
>    still thrown by a server component or action.
>
> The step's original "no unit test — server actions can't run in jsdom" note is dropped:
> the mode-toggle branches are covered by `AuthForm.test.tsx` (Rule #3, added in 0.10's
> review) and the error branch is covered there too, by mocking `../actions`.

> **Rule #4 note (resolved 2026-07-23):** the verbatim `you'll` in the amber recovery-key notice below trips ESLint `react/no-unescaped-entities` (1 error, breaking `npm run lint`). Per a human decision, that cosmetic rule (no correctness value; it would recur for every apostrophe/quote in UI copy across M1–M17) is **disabled project-wide** in `eslint.config.mjs` — so this verbatim code block stays authoritative as written, no escaping needed. Full rationale in the SDD ledger `.superpowers/sdd/progress.md`.

`app/(auth)/login/AuthForm.tsx` (amended per the note above):
```tsx
'use client'
import { useActionState, useState } from 'react'
import { signUp, logIn, type AuthState } from '../actions'
import { NeuButton } from '@/src/ui/NeuButton'
import { tokens } from '@/src/design/tokens'

const EMPTY: AuthState = {}

export function AuthForm() {
  const [mode, setMode] = useState<'login' | 'signup'>('signup')
  // One hook per action so the returned error survives a re-render and the mode
  // toggle keeps working; hooks cannot be called conditionally.
  const [signUpState, signUpAction, signUpPending] = useActionState(signUp, EMPTY)
  const [logInState, logInAction, logInPending] = useActionState(logIn, EMPTY)
  const signup = mode === 'signup'
  const { error } = signup ? signUpState : logInState
  const pending = signup ? signUpPending : logInPending
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
  const input = { border: 'none', padding: '13px 16px', borderRadius: 13, fontFamily: tokens.font.body,
    fontSize: 14, color: tokens.text.body, background: tokens.surface.inset, boxShadow: tokens.shadow('inset', 'input') } as const
  return (
    <form action={signup ? signUpAction : logInAction}
      style={{ display: 'flex', flexDirection: 'column', gap: 14, width: 340 }}>
      <input type="hidden" name="tz" value={tz} />
      <input name="email" type="email" placeholder="you@example.com" required style={input} />
      <input name="password" type="password" placeholder="Password" required minLength={8} style={input} />
      {signup && (
        <p style={{ fontSize: 12, color: tokens.accent.amber, margin: 0 }}>
          After signup you'll be shown a recovery key to save. (Encryption arrives in M15.)
        </p>
      )}
      {error && (
        <p role="alert" style={{ fontSize: 12.5, color: tokens.accent.coral, margin: 0 }}>{error}</p>
      )}
      <NeuButton variant="cta" type="submit" disabled={pending}>{signup ? 'Create account' : 'Log in'}</NeuButton>
      <button type="button" onClick={() => setMode(signup ? 'login' : 'signup')}
        style={{ border: 'none', background: 'transparent', color: tokens.text.muted, cursor: 'pointer', fontSize: 13 }}>
        {signup ? 'Have an account? Log in' : 'New here? Create an account'}
      </button>
    </form>
  )
}
```

`app/error.tsx` (new — the boundary for anything a server component or action still throws):
```tsx
'use client'
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  // "Something went wrong" + a Try again button wired to reset(); full styling in the repo.
}
```

`app/(auth)/login/page.tsx`:
```tsx
import { AuthForm } from './AuthForm'
import { tokens } from '@/src/design/tokens'
export default function LoginPage() {
  return (
    <main style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center',
      justifyContent: 'center', gap: 24, background: tokens.surface.base, fontFamily: tokens.font.body }}>
      <h1 style={{ fontFamily: tokens.font.head, color: tokens.text.h1, fontSize: 26 }}>Social Calendar</h1>
      <AuthForm />
    </main>
  )
}
```

- [ ] **Step 2: Verify it renders.** Run `npm run dev`, open `/login` → the form shows. (Full signup verified in the milestone User Test.)
- [ ] **Step 3: Commit.** `git add -A && git commit -m "feat(m0): login/signup page + recovery-key notice"`

---

## Task 0.11 — App shell: nav rail, scope-bar placeholder, gated layout

**Files:** Create `app/(app)/layout.tsx`, `src/shell/NavRail.tsx`, `src/shell/navItems.ts`, `src/shell/riseStyle.ts`, `src/shell/navItems.test.ts`, `src/shell/NavRail.test.tsx`, `app/(app)/layout.test.tsx`, `app/globals.css` (append)

**Interfaces produced:** `NAV_ITEMS` (label→path map preserving the prototype's routing), `<NavRail personScope>` (client; `activePath` is a test-only override).

> **ARCHITECTURAL RULE (2026-07-23, M0 final review — C2). Binds M1–M17.**
> **The `(app)` layout may not derive state from the request.** App Router layouts do not
> re-render on client-side navigation between routes that share them, so anything the
> layout computes from the request (headers, pathname, search params) freezes at the last
> hard load while the view underneath keeps changing. Anything URL-dependent goes in a
> **client component** (`usePathname` / `useSearchParams`) or in the **page**.
> M1's scope bar lives in this same layout and would inherit the identical staleness bug.
>
> Corollary for every milestone (Rule #3 is not enough on its own): **add at least one
> composition test per milestone.** All twelve M0 tasks passed their own review; the two
> cross-task defects that survived were both "component A is correct, component B is
> correct, the wire between them is not". `app/(app)/layout.test.tsx` renders the real
> shell and navigates it (link-style and via the keyboard shortcut), asserting that
> `aria-current` *moves* — a prop-drilled unit test stays green forever while the app is
> broken.

- [ ] **Step 1: Write the failing tests**

`src/shell/navItems.test.ts`:
```ts
import { describe, it, expect } from 'vitest'
import { NAV_ITEMS } from './navItems'

describe('NAV_ITEMS', () => {
  it('preserves the prototype routing quirk (Events→/calendar, Capture→/capture)', () => {
    const byLabel = Object.fromEntries(NAV_ITEMS.map((i) => [i.label, i.path]))
    expect(byLabel['Events']).toBe('/calendar')
    expect(byLabel['Capture']).toBe('/capture')
    expect(byLabel['Sections']).toBe('/sections')
    expect(byLabel['Timeline']).toBe('/timeline')
  })
  it('lists the ten always-on rail items', () => {
    expect(NAV_ITEMS.map((i) => i.label)).toEqual(
      ['Sections','Events','Tasks','Map','Capture','Timeline','Digest','Insights','Search','Settings'])
  })
})
```

`src/shell/NavRail.test.tsx` (plus the composition test in `app/(app)/layout.test.tsx` — see
the architectural rule above; these prop-based cases cannot catch a stale active route):
```tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { NavRail } from './NavRail'

vi.mock('next/navigation', () => ({ usePathname: () => '/calendar' }))

describe('NavRail', () => {
  it('marks the active item pressed via aria-current', () => {
    render(<NavRail activePath="/tasks" personScope={null} />)
    expect(screen.getByRole('link', { name: /Tasks/ })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: /Map/ })).not.toHaveAttribute('aria-current')
  })
  it('hides Profile with no person scope and shows it when scoped', () => {
    const { rerender } = render(<NavRail activePath="/calendar" personScope={null} />)
    expect(screen.queryByRole('link', { name: /Profile/ })).toBeNull()
    rerender(<NavRail activePath="/calendar" personScope={{ id: 'lena', name: 'Lena Marchetti' }} />)
    expect(screen.getByRole('link', { name: /Profile/ })).toHaveAttribute('href', '/profile/lena')
  })
})
```

- [ ] **Step 2: Run — expect FAIL.** Run: `npm run test -- navItems NavRail`
- [ ] **Step 3: Implement**

`src/shell/navItems.ts`:
```ts
export interface NavItem { label: string; path: string }
export const NAV_ITEMS: NavItem[] = [
  { label: 'Sections', path: '/sections' },
  { label: 'Events', path: '/calendar' },   // prototype quirk: "Events" → calendar
  { label: 'Tasks', path: '/tasks' },
  { label: 'Map', path: '/map' },
  { label: 'Capture', path: '/capture' },
  { label: 'Timeline', path: '/timeline' },
  { label: 'Digest', path: '/digest' },
  { label: 'Insights', path: '/insights' },
  { label: 'Search', path: '/search' },
  { label: 'Settings', path: '/settings' },
]
```

`src/shell/NavRail.tsx` (client component — it derives the active route itself):
```tsx
'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { tokens } from '@/src/design/tokens'
import { NAV_ITEMS } from './navItems'
import { Avatar } from '@/src/ui/Avatar'

export function NavRail({ activePath, personScope }:
  { activePath?: string; personScope: { id: string; name: string } | null }) {
  const pathname = usePathname()
  const current = activePath ?? pathname   // `activePath` is a test-only override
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
      {personScope && item('Profile', `/profile/${personScope.id}`, <Avatar name={personScope.name} size={22} />)}
      {NAV_ITEMS.map((n) => item(n.label, n.path, <span aria-hidden style={{ fontSize: 15 }}>•</span>))}
    </nav>
  )
}
```
> Icons: the `•` glyph is a placeholder — swap in the prototype's exact inline SVGs (Appendix A / the `.dc.html` nav block, lines 35–44) during this task. Test asserts on labels, not glyphs, so SVGs won't break it.

`app/(app)/layout.tsx`:
```tsx
import { Suspense } from 'react'
import { NavRail } from '@/src/shell/NavRail'
import { GlobalShortcuts } from '@/src/shell/GlobalShortcuts'
import { SeedNotice } from '@/src/shell/SeedNotice'
import { logOut } from '../(auth)/actions'
import { tokens } from '@/src/design/tokens'

// Architectural rule (M0 final review): this layout may NOT derive state from the
// request. App Router layouts do not re-render on client-side navigation between
// routes that share them, so any request-derived value freezes at the last hard
// load. Anything URL-dependent belongs in a client component (`usePathname` /
// `useSearchParams`) or in the page.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', height: '100vh', overflow: 'hidden',
      background: tokens.surface.base, fontFamily: tokens.font.body, color: tokens.text.root }}>
      <NavRail personScope={null} />
      <main style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden' }}>
        <div style={{ position: 'sticky', top: 0, zIndex: 30, display: 'flex', alignItems: 'center', gap: 14,
          padding: '13px 40px', background: tokens.surface.base, borderBottom: '1px solid rgba(0,0,0,.32)' }}>
          <span style={{ fontSize: 11.5, letterSpacing: '.11em', textTransform: 'uppercase', color: tokens.text.placeholder }}>Viewing</span>
          <span style={{ color: tokens.text.body }}>Everyone</span>
          <form action={logOut} style={{ marginLeft: 'auto' }}>
            <button style={{ border: 'none', background: 'transparent', color: tokens.text.muted, cursor: 'pointer' }}>Log out</button>
          </form>
        </div>
        <GlobalShortcuts />
        <Suspense fallback={null}><SeedNotice /></Suspense>
        {children}
      </main>
    </div>
  )
}
```
> The layout passes **no** active path: the rail derives it from `usePathname()` (see the
> architectural rule above). The layout also mounts `<GlobalShortcuts />` (Task 0.12) and
> `<Suspense fallback={null}><SeedNotice /></Suspense>` (Task 0.8) just before `{children}`.

`app/globals.css` (append the rise keyframe + fonts + resets from Appendix A):
```css
@import url('https://fonts.googleapis.com/css2?family=Sora:wght@400;600;700&family=Outfit:wght@300;400;500;600&display=swap');
@keyframes rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
html, body { margin: 0; padding: 0; background: #262932; }
* { box-sizing: border-box; }
a { color: #8F9CFF; text-decoration: none; } a:hover { color: #AEB9FF; }
input, textarea, button { outline: none; }
::placeholder { color: #6A7288; }
::-webkit-scrollbar { width: 10px; height: 10px; }
::-webkit-scrollbar-thumb { background: #31353f; border-radius: 6px; border: 3px solid #262932; }
```

- [ ] **Step 4: Run — expect PASS.** Run: `npm run test -- navItems NavRail`
- [ ] **Step 5: Commit.** `git add -A && git commit -m "feat(m0): app shell — nav rail, scope-bar placeholder, gated layout"`

---

## Task 0.12 — Eleven stub views + keyboard shortcuts

**Files:** Create the stub `page.tsx` for each route + `src/shell/ViewShell.tsx`; `src/shell/shortcuts.ts`, `src/shell/shortcuts.test.ts`, `src/shell/GlobalShortcuts.tsx`

**Interfaces produced:** `resolveShortcut(key, { typing, modifier }): string | null` (pure, tested); each route renders a titled stub with the `rise` animation.

- [ ] **Step 1: Write the failing test** (`src/shell/shortcuts.test.ts`):
```ts
import { describe, it, expect } from 'vitest'
import { resolveShortcut } from './shortcuts'

describe('resolveShortcut', () => {
  it('maps navigation keys to routes (prototype mapping)', () => {
    expect(resolveShortcut('c', { typing: false, modifier: false })).toBe('/capture')
    expect(resolveShortcut('e', { typing: false, modifier: false })).toBe('/calendar')
    expect(resolveShortcut('t', { typing: false, modifier: false })).toBe('/tasks')
    expect(resolveShortcut('m', { typing: false, modifier: false })).toBe('/map')
    expect(resolveShortcut('d', { typing: false, modifier: false })).toBe('/digest')
    expect(resolveShortcut('i', { typing: false, modifier: false })).toBe('/insights')
    expect(resolveShortcut('/', { typing: false, modifier: false })).toBe('/search')
  })
  it('maps L to the log-interaction intent', () => {
    expect(resolveShortcut('l', { typing: false, modifier: false })).toBe('intent:log')
  })
  it('is inert while typing or with a modifier held, and for unknown keys', () => {
    expect(resolveShortcut('c', { typing: true, modifier: false })).toBeNull()
    expect(resolveShortcut('c', { typing: false, modifier: true })).toBeNull()
    expect(resolveShortcut('z', { typing: false, modifier: false })).toBeNull()
  })
})
```

- [ ] **Step 2: Run — expect FAIL.** Run: `npm run test -- shortcuts`
- [ ] **Step 3: Implement**

`src/shell/shortcuts.ts`:
```ts
const MAP: Record<string, string> = {
  l: 'intent:log', c: '/capture', e: '/calendar', t: '/tasks',
  m: '/map', d: '/digest', i: '/insights', '/': '/search',
}
export function resolveShortcut(key: string, ctx: { typing: boolean; modifier: boolean }): string | null {
  if (ctx.typing || ctx.modifier) return null
  return MAP[key.toLowerCase()] ?? null
}
```

`src/shell/GlobalShortcuts.tsx`:
```tsx
'use client'
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { resolveShortcut } from './shortcuts'
export function GlobalShortcuts() {
  const router = useRouter()
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement
      const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName) || t.isContentEditable
      const r = resolveShortcut(e.key, { typing, modifier: e.metaKey || e.ctrlKey || e.altKey })
      if (!r) return
      if (r.startsWith('/')) { e.preventDefault(); router.push(r) }
      // 'intent:log' opens the Log modal — wired in M4.
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [router])
  return null
}
```
Mount `<GlobalShortcuts />` inside `app/(app)/layout.tsx` (just before `{children}`).

`src/shell/ViewShell.tsx`:
```tsx
import { tokens } from '@/src/design/tokens'
export function ViewShell({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div data-screen-label={title} style={{ padding: '34px 40px 48px', animation: 'rise .35s ease', maxWidth: 1460 }}>
      <h1 style={{ margin: 0, fontFamily: tokens.font.head, fontSize: 26, fontWeight: 600, color: tokens.text.h1 }}>{title}</h1>
      {children}
    </div>
  )
}
```

- [ ] **Step 4: Create the eleven stub routes**

Each file is one-liner-thin. Example `app/(app)/calendar/page.tsx`:
```tsx
import { ViewShell } from '@/src/shell/ViewShell'
export default function Page() { return <ViewShell title="Events" /> }
```
Create the same pattern for: `sections/page.tsx` (title "Sections"), `tasks/page.tsx` ("Tasks"), `map/page.tsx` ("Map"), `capture/page.tsx` ("Capture"), `timeline/page.tsx` ("Timeline"), `digest/page.tsx` ("Weekly digest"), `insights/page.tsx` ("Insights"), `search/page.tsx` ("Search"), `settings/page.tsx` ("Privacy"), and `profile/[id]/page.tsx` ("Profile"). Add a root redirect `app/(app)/page.tsx` → `redirect('/calendar')` and delete the temporary `app/page.tsx` from Task 0.1.

- [ ] **Step 5: Run — expect PASS.** Run: `npm run test -- shortcuts`
- [ ] **Step 6: Full suite + coverage green.** Run: `npm run test:cov` → all pass; `src/domain/**` at 100% branches.
- [ ] **Step 7: Commit.** `git add -A && git commit -m "feat(m0): eleven stub views + global keyboard shortcuts"`

---

## Milestone 0 — User Test (acceptance gate)

**Prerequisite:** Appwrite project set up and `npm run setup:appwrite` run once (roadmap → *Appwrite Setup*), with `.env.local` filled.

> **Use Chrome, Edge or Firefox** (M0 final review). The session cookie is set with
> `Secure`; Chromium and Firefox treat `http://localhost` as a secure context and accept
> it, Safari historically does not — in Safari the cookie is dropped and every step after
> signup fails for a reason that has nothing to do with the app.

```bash
cd "/Users/akos/Desktop/Social calander/.worktrees/social-calendar-v1/social-calendar"
npm run dev
```

1. Open `http://localhost:3000` → you are redirected to **`/login`** (the middleware gate).
2. On the login screen, stay in **Create account**, enter an email + a password (≥8 chars), and note the recovery-key notice. Submit.
3. You land in the app shell at **Events** (the default view): a 96px dark **nav rail** on the left (SC logo + Sections/Events/Tasks/Map/Capture/Timeline/Digest/Insights/Search/Settings), a sticky **"Viewing Everyone"** scope-bar placeholder on top, and the "Events" heading fading in with the **rise** animation.
4. Click each nav item in turn → the main area swaps to that view's stub title, the heading re-plays the rise fade, and the clicked rail item shows the **pressed / inset** neumorphic look while the others are flat. Confirm **Events** goes to the calendar route and **Capture** goes to the capture route (the intended prototype mapping).
5. Press **`e`**, then **`t`**, then **`/`** on the keyboard (not focused in a field) → the view jumps to Events, Tasks, then Search respectively. *(The second half of this step — "focus the placeholder; typing a letter must NOT navigate" — was **struck at the M0 final review**: the M0 shell contains no text input, so the branch cannot be exercised by hand. It is covered by unit tests (`resolveShortcut(..., { typing: true })`) and is **deferred to M1's User Test**, where the scope bar's people-search input makes it executable.)*
6. Reload the page → you're still logged in and on the same view (session cookie).
7. Click **Log out** (top-right) → you're returned to `/login`; trying to visit `/calendar` directly redirects back to `/login`.
8. In your Appwrite console, open the database → the new user's `circles` collection has **Family / Close Friends / Work / New People**, `sectionTemplates` has the **six** starters (Triggers & Health flagged sensitive in their payload), and `settings` has one doc with `hideSensitive=true`, `ai=false`.

**Expected result:** the app is a runnable, auth-gated neumorphic shell; a brand-new account is seeded with its circles, templates, and settings; navigation, active-state, keyboard shortcuts, session persistence, and logout all work. (The **Profile** rail item stays hidden until M1 scopes a person.)

---

## Milestone 0 — Definition of Done

- [ ] `npm run test:cov` green; `src/domain/**` at 100% branch coverage.
- [ ] `npm run dev` boots; the User Test passes end-to-end by hand.
- [ ] No secrets committed (`.env.local` is git-ignored; only `.env.example` is tracked).
- [ ] Every task committed with a `feat(m0):`/`test(m0):` message.
- [ ] Next up: expand **Milestone 1** (`2026-07-23-milestone-1-people-circles.md`) before implementing it.
