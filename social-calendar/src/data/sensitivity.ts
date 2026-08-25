/**
 * SensitiveContentGateway — the single chokepoint every surface uses to decide whether a
 * section's content may be shown. Pure, no I/O, no React.
 *
 * Cross-cutting and long-lived: M2 uses it for the profile tap-to-reveal; M10 (AI), M11
 * (digest) and M13 (search) call the same three methods to exclude sensitive content. This module
 * was originally designed as the seam M15 would swap for real decryption behind the same three
 * method names; M15 (encryption) was CANCELLED in M16.0, so "sensitive" now means display-tiered
 * only (hidden behind a tap, kept out of search/digests/AI) — nothing cryptographic.
 *
 * Inputs are kept structural (`{ sensitive: boolean }`) rather than importing `SectionDoc`,
 * so the gateway stays decoupled and reusable by every surface.
 */

export type Surface = 'profile' | 'search' | 'digest' | 'ai' | 'map'

export interface SensitivitySettings {
  hideSensitive: boolean
}

export interface SensitiveSection {
  sensitive: boolean
}

export const SensitiveContentGateway = {
  /** Profile-only: is this section's content hidden right now, given the per-section reveal state? */
  isHidden(section: SensitiveSection, settings: SensitivitySettings, revealed: boolean): boolean {
    return section.sensitive && settings.hideSensitive && !revealed
  },

  /** Flip the reveal state (the profile tap-to-reveal). Pure state transition — the component owns the boolean. */
  reveal(revealed: boolean): boolean {
    return !revealed
  },

  /**
   * The central content-access decision for ANY surface. Returns `content` when the surface
   * may read it, else `null`.
   * - 'profile' is interactive: a revealed section is readable → returns content unless `isHidden`.
   * - 'search' STAYS CONDITIONAL (D-M13-1 — this discharges the M11/M10 residual below rather than
   *   deferring it again): excluded only when `section.sensitive && settings.hideSensitive`. The
   *   positive sources say this directly — quote them rather than only arguing from the digest's
   *   negative, so a future reader never needs to open D-M11-1 to know not to "harmonise" this arm
   *   with 'digest' below: §14 "while 'Hide sensitive sections' is on, sensitive content is invisible
   *   to search entirely"; §14 again, on the chip row, "excluded from the chip row while hiding is
   *   on"; §5.4 "With the setting off, sensitive content is always visible"; and the roadmap's own M13
   *   task line, "sensitive sections excluded while `hideSensitive`". Four independent statements of
   *   the conditional — three phrased as a while, §5.4 as its converse ("with the setting off").
   *   The digest's unconditional reasoning does NOT transfer here: D7 makes digest unconditional
   *   because it is a server-cron push computed from server-readable (non-sensitive) data only, and
   *   search has no cron twin to be a preview of. D4 names search explicitly, but not in a way that
   *   forces the unconditional shape D9 forces for 'ai': "§14 search over revealed sensitive content
   *   runs client-side" — D4 CONTEMPLATES search reading sensitive content once a section has been
   *   individually revealed, it does not require it.
   *   `revealed` is deliberately ignored, not overlooked, and the implemented behaviour is therefore
   *   a strict SUBSET of what D4 contemplates: M13 honours the master toggle only, and deliberately
   *   does not honour per-section `revealed` — no vault-wide revealed-set exists anywhere in the
   *   codebase for search to consult (per-section reveal state is component-local to the profile
   *   view's tap-to-reveal), and threading one in would be a new cross-view store §14 never asks for
   *   (parked at M15 as M13-N2). This deliberately OVERRIDES the roadmap User Test's "reveal that
   *   section /" branch, per D-M13-1 as amended — fail-closed (it hides more, never leaks), not an
   *   oversight.
   * - 'ai' is asymmetric (D-M10-11, added M10 T1 review finding C1): sensitivity ALONE decides,
   *   and `hideSensitive` is NOT consulted. `hideSensitive` is a display-friction toggle (§15.1:
   *   "Triggers and flagged sections need an extra tap"), not a data-exfiltration switch — with
   *   the old `section.sensitive && settings.hideSensitive` shape, turning that toggle off would
   *   send a sensitive section's title and input labels to Gemini and let its value get written
   *   back, while every banner still promised sensitive sections were excluded. D9 ("never
   *   target a sensitive section", stated unconditionally) and D4 ("the server … never sends it
   *   to Gemini") both require this to be unconditional; D4 is independently decisive under the
   *   tiered-E2E end state, where sensitive content is client-encrypted and `hideSensitive: false`
   *   cannot make it server-readable regardless of what the toggle says.
   * - 'digest' is unconditional too (D-M11-1, M11): sensitivity ALONE decides, and
   *   `hideSensitive` is NOT consulted; `revealed` is ignored — there is no reveal path for a
   *   pushed notification. D7 is decisive on its own: the delivered digest is "computed from
   *   server-readable (non-sensitive) data only", and §12's Digest view is a live preview of
   *   that same push, so a display toggle cannot change what a server cron is able to compute.
   *   D4 is independently decisive under the tiered-E2E end state, for the same reason it is for
   *   'ai' above — client-side encryption means `hideSensitive: false` cannot make sensitive
   *   content server-readable regardless of what the toggle says.
   * (M15 would have swapped this body to decrypt ciphertext behind the same signature; M15 was
   * cancelled in M16.0. The signature and the unconditional 'ai'/'digest' arms above stand on
   * D9/D7 alone — the tiered-E2E arguments were only ever a second, independent leg.)
   */
  readableContentFor<T>(
    surface: Surface,
    section: SensitiveSection,
    content: T,
    settings: SensitivitySettings,
    revealed = false,
  ): T | null {
    // Reference the singleton directly, not `this`: consumers across M10/M11/M13 may call this as a
    // bare/destructured callback, which would make `this` undefined. The const is fully initialized
    // before any call, so a direct reference is safe and drops the this-binding dependency entirely.
    if (surface === 'profile') {
      return SensitiveContentGateway.isHidden(section, settings, revealed) ? null : content
    }
    if (surface === 'ai') {
      return section.sensitive ? null : content // D9/D4 — never conditional on hideSensitive
    }
    if (surface === 'digest') {
      return section.sensitive ? null : content // D7/D4 — never conditional on hideSensitive (D-M11-1)
    }
    // 'search' and 'map' — conditional by ruling (D-M13-1). Both are on-screen surfaces the
    // user is looking at, where `hideSensitive` is the display-friction toggle (§15.1), unlike
    // 'digest'/'ai' above, which are unconditional because their content LEAVES the screen.
    // 'map' was added by the M17.1 fix: a sensitive section's location input still carries a
    // place string and exact coordinates, and placePins had no sensitivity check of any kind.
    return section.sensitive && settings.hideSensitive ? null : content
  },
}
