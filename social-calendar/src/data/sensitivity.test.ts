import { describe, it, expect } from 'vitest'
import { SensitiveContentGateway, type SensitivitySettings, type SensitiveSection } from './sensitivity'

function section(sensitive: boolean): SensitiveSection {
  return { sensitive }
}
function settings(hideSensitive: boolean): SensitivitySettings {
  return { hideSensitive }
}

describe('isHidden', () => {
  it('sensitive + hideSensitive + not revealed → true', () => {
    expect(SensitiveContentGateway.isHidden(section(true), settings(true), false)).toBe(true)
  })

  it('sensitive + hideSensitive + revealed → false', () => {
    expect(SensitiveContentGateway.isHidden(section(true), settings(true), true)).toBe(false)
  })

  it('non-sensitive → false, regardless of hideSensitive or revealed', () => {
    expect(SensitiveContentGateway.isHidden(section(false), settings(true), false)).toBe(false)
  })

  it('hideSensitive off → false, even for a sensitive, unrevealed section', () => {
    expect(SensitiveContentGateway.isHidden(section(true), settings(false), false)).toBe(false)
  })
})

describe('reveal', () => {
  it('flips false to true', () => {
    expect(SensitiveContentGateway.reveal(false)).toBe(true)
  })

  it('flips true to false', () => {
    expect(SensitiveContentGateway.reveal(true)).toBe(false)
  })
})

describe('readableContentFor · profile surface', () => {
  it('hidden (sensitive, hideSensitive on, not revealed) → null', () => {
    expect(SensitiveContentGateway.readableContentFor('profile', section(true), 'secret', settings(true), false))
      .toBeNull()
  })

  it('revealed sensitive section → content', () => {
    expect(SensitiveContentGateway.readableContentFor('profile', section(true), 'secret', settings(true), true))
      .toBe('secret')
  })

  it('non-sensitive section → content, regardless of revealed', () => {
    expect(SensitiveContentGateway.readableContentFor('profile', section(false), 'plain', settings(true), false))
      .toBe('plain')
  })

  it('hideSensitive off → content, even when not revealed', () => {
    expect(SensitiveContentGateway.readableContentFor('profile', section(true), 'secret', settings(false), false))
      .toBe('secret')
  })

  // D-M13-1's Test-consequence paragraph (pre-existing gap, fixed in place by T1 because T1 already
  // owns this file): the `revealed = false` default is unpinned by any 'search' assertion, because
  // 'search' ignores `revealed` by construction and so can only ever prove the parameter is optional,
  // never what it defaults to. 'profile' is the only surface where the default is observable — flipping
  // the signature default to `true` makes this exact case return 'secret' instead of null.
  it('defaults revealed to false when omitted — the only surface where the default is observable', () => {
    expect(SensitiveContentGateway.readableContentFor('profile', section(true), 'secret', settings(true)))
      .toBeNull()
  })
})

describe("readableContentFor · 'search' surface — D-M13-1: the sensitivity exclusion STAYS CONDITIONAL", () => {
  // D-M13-1 DISCHARGES the M11/M10 residual — it does not defer it again. The comment that used to
  // sit above the 'search' arm forecast an unconditional ruling matching 'digest'; the ruling went
  // the other way. The digest's D7 server-cron-push reasoning does not transfer to search (search has
  // no cron twin), and D4 names search explicitly in the OTHER direction ("search over revealed
  // sensitive content runs client-side"). A CONDITIONAL rule cannot be proved by a suite that only
  // ever runs one hideSensitive value either — a suite pinned to `true` would pass identically
  // against an unconditional implementation — so this pairs BOTH values against OPPOSITE outcomes in
  // one it.each, so the two halves cannot drift apart.
  // Full 2x2 over hideSensitive x revealed (D-M13-1's Test-consequence paragraph, amended
  // 2026-08-03 after T1's re-review found a second surviving mutant on the `revealed` axis):
  // `(section.sensitive && settings.hideSensitive) || revealed ? null : content` passed the full
  // suite because "revealed makes no difference" was pinned only at (hideSensitive: true,
  // revealed: false/true) — the one quadrant that returns null whatever revealed says. The other
  // two quadrants, (hideSensitive: false, revealed: false) and (hideSensitive: false,
  // revealed: true), had no assertion at all, and that mutant returns null instead of content for
  // the second of those — exactly the "revealed: true gets you null" inversion of the documented
  // contract. All four quadrants are asserted here so none of that surface is unpinned again.
  it.each([
    [true, false, null],
    [true, true, null],
    [false, false, 'secret'],
    [false, true, 'secret'],
  ])('sensitive section, hideSensitive=%s, revealed=%s → %s', (hideSensitive, revealed, expected) => {
    expect(SensitiveContentGateway.readableContentFor('search', section(true), 'secret', settings(hideSensitive), revealed))
      .toBe(expected)
  })

  // Both hideSensitive values, both revealed values, same outcome throughout (D-M13-1's
  // Test-consequence paragraph, tightened 2026-08-03): a suite that only ever runs the
  // non-sensitive case at hideSensitive=true, revealed=false cannot distinguish the correct arm
  // from `section.sensitive === settings.hideSensitive ? null : content` (hides non-sensitive
  // content whenever the toggle is off) or from a mutant that treats `revealed: true` as
  // exclusion. All four quadrants are asserted so neither gap can survive unnoticed.
  it.each([
    [true, false],
    [true, true],
    [false, false],
    [false, true],
  ])(
    'non-sensitive section → content regardless of hideSensitive=%s or revealed=%s',
    (hideSensitive, revealed) => {
      expect(SensitiveContentGateway.readableContentFor('search', section(false), 'plain', settings(hideSensitive), revealed))
        .toBe('plain')
    },
  )

  // Optionality only — NOT a pin of the default's value. 'search' ignores `revealed` by
  // construction (the arm above never reads it), so this can only prove the fourth argument may be
  // omitted, never what it defaults to. The default itself is pinned via 'profile', the one surface
  // where it is observable — see "defaults revealed to false when omitted" in that describe block.
  it('accepts a missing revealed argument without throwing (optionality only, not a default pin — see profile surface)', () => {
    expect(SensitiveContentGateway.readableContentFor('search', section(true), 'secret', settings(true)))
      .toBeNull()
  })
})

describe("readableContentFor · 'search' vs 'digest' contrast — the oracle that protects D-M13-1's ruling", () => {
  // Same inputs, opposite arms, pinned against each other directly. This is the assertion that goes
  // red if someone later "harmonises" search with digest — exactly the mistake the old sensitivity.ts
  // comment invited by forecasting that outcome. D-M13-1 rules the opposite: digest stays
  // unconditional (D7/D4), search stays conditional — D4 names it explicitly, and D-M11-1's own "The
  // counter-argument that is genuinely strong, and why it loses" paragraph names search as the
  // exception (not its "Reach" paragraph, which is only the forecast this ruling overturns).
  it('sensitive section, hideSensitive off → search returns content but digest still returns null', () => {
    expect(SensitiveContentGateway.readableContentFor('search', section(true), 'secret', settings(false), false))
      .toBe('secret')
    expect(SensitiveContentGateway.readableContentFor('digest', section(true), 'secret', settings(false), false))
      .toBeNull()
  })
})

describe("readableContentFor · 'digest' surface — D-M11-1: the sensitivity exclusion is UNCONDITIONAL", () => {
  // D-M11-1's "Test consequence", verbatim: an unconditional rule cannot be proved by a suite
  // that only ever runs one hideSensitive value. Every assertion below runs BOTH values via
  // it.each([true, false]) and asserts the SAME outcome — a single shared settings const is
  // exactly the defect this rule exists to catch.
  it.each([true, false])('sensitive section → null regardless of hideSensitive (hideSensitive=%s)', (hideSensitive) => {
    expect(SensitiveContentGateway.readableContentFor('digest', section(true), 'secret', settings(hideSensitive), false))
      .toBeNull()
  })

  it.each([true, false])('sensitive section + revealed true → still null — there is no reveal path for digest (hideSensitive=%s)', (hideSensitive) => {
    expect(SensitiveContentGateway.readableContentFor('digest', section(true), 'secret', settings(hideSensitive), true))
      .toBeNull()
  })

  it.each([true, false])('non-sensitive section → content regardless of hideSensitive (hideSensitive=%s)', (hideSensitive) => {
    expect(SensitiveContentGateway.readableContentFor('digest', section(false), 'plain', settings(hideSensitive), false))
      .toBe('plain')
  })

  // M13-N4 (fixed in M13 per the whole-branch sweep, superseding the earlier "carry it forward"
  // ruling — see the residual entry in docs/superpowers/specs/2026-08-03-m13-search-design.md):
  // the 'digest' arm has the identical `revealed`-quadrant hole D-M13-1 closes for 'search'.
  // `section.sensitive || revealed ? null : content` passes every OTHER assertion in this
  // describe block — the sensitive+revealed=true case above already expects null either way, and
  // the non-sensitive+revealed=false case never sets `revealed`. This is the one quadrant,
  // non-sensitive AND revealed=true, where the documented contract (revealed makes no difference
  // to digest; there is no reveal path for a pushed notification) and that mutant disagree: the
  // contract says 'plain', the mutant says null. Inert today (no production call site passes
  // `revealed` to 'digest'), but the arm's body does not change here — this pins the behaviour
  // before M15's decryption rewrite makes `revealed` a live input to this module.
  it.each([true, false])('non-sensitive section + revealed true → content regardless of hideSensitive — there is no reveal path for digest (hideSensitive=%s)', (hideSensitive) => {
    expect(SensitiveContentGateway.readableContentFor('digest', section(false), 'plain', settings(hideSensitive), true))
      .toBe('plain')
  })
})

describe("readableContentFor · 'ai' surface — D-M10-11: the sensitivity exclusion is UNCONDITIONAL", () => {
  it('sensitive + hideSensitive on → null', () => {
    expect(SensitiveContentGateway.readableContentFor('ai', section(true), 'secret', settings(true), false))
      .toBeNull()
  })

  it('sensitive + hideSensitive on + revealed true → null (there is no reveal path for ai)', () => {
    expect(SensitiveContentGateway.readableContentFor('ai', section(true), 'secret', settings(true), true))
      .toBeNull()
  })

  // The pin for C1: unlike search/digest, turning hideSensitive OFF must NOT let a sensitive
  // section's content reach the 'ai' surface. Before the fix, this exact case returned 'secret'.
  it('sensitive + hideSensitive OFF → still null (C1 — this is the one case the old code got wrong)', () => {
    expect(SensitiveContentGateway.readableContentFor('ai', section(true), 'secret', settings(false), false))
      .toBeNull()
  })

  it('sensitive + hideSensitive OFF + revealed true → still null (revealed is irrelevant to ai either way)', () => {
    expect(SensitiveContentGateway.readableContentFor('ai', section(true), 'secret', settings(false), true))
      .toBeNull()
  })

  // M13-N7 (fixed here per D-M14-21, the way M13 fixed the identical 'digest' hole, M13-N4): all
  // four *sensitive* quadrants above are pinned, but the non-sensitive assertion used to run only at
  // revealed: false, so `section.sensitive || revealed ? null : content` survived — a non-sensitive
  // section with revealed: true would wrongly return null under that mutant, and nothing here caught
  // it. Both it.each blocks below run BOTH hideSensitive values, split across revealed: false and
  // revealed: true, so that exact quadrant is now asserted.
  it.each([true, false])('non-sensitive section → content, regardless of hideSensitive (hideSensitive=%s)', (hideSensitive) => {
    expect(SensitiveContentGateway.readableContentFor('ai', section(false), 'plain', settings(hideSensitive), false))
      .toBe('plain')
  })

  it.each([true, false])('non-sensitive section + revealed true → content, regardless of hideSensitive — revealed is irrelevant to ai either way (hideSensitive=%s)', (hideSensitive) => {
    expect(SensitiveContentGateway.readableContentFor('ai', section(false), 'plain', settings(hideSensitive), true))
      .toBe('plain')
  })
})
