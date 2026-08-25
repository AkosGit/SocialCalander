// Header local-time chip. Free of design tokens — returns a `tone` string, not a color;
// the component (T6) maps tone -> color via `tokens`.

export function localHour(tz: string | null, now: Date): number | null {
  if (tz === null) return null
  // An invalid IANA zone throws from Intl.DateTimeFormat — we intentionally let it
  // propagate rather than guard-and-return-null: callers pass real IANA zones sourced
  // from the seed, so a throw here signals a real data bug rather than a UI-hidden one.
  const formatted = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hour: 'numeric', hour12: false,
  }).format(now)
  // Some ICU builds format local midnight as '24' rather than '00' in hour12:false mode.
  // `% 24` normalizes both '24' and '0' to 0 without needing a separate branch.
  return Number(formatted) % 24
}

export function goodTimeToCall(hour: number | null): { label: string; tone: 'good' | 'asleep' } | null {
  if (hour === null) return null
  if (hour >= 9 && hour <= 20) return { label: 'good time to call', tone: 'good' }
  return { label: 'probably asleep', tone: 'asleep' }
}

// M2 T6: the local-time chip's clock string — 24h "HH:MM" in `tz`, or null when tz is null.
// The hour comes from the already-tested `localHour` (reusing its %24 midnight normalization,
// which sidesteps the ICU "24:00" quirk); one Intl formatter supplies the minutes. ICU emits a
// single digit for a lone minute field (e.g. "5"), so the minute is zero-padded too.
export function localClock(tz: string | null, now: Date): string | null {
  if (tz === null) return null
  const hh = String(localHour(tz, now)).padStart(2, '0')
  const mm = new Intl.DateTimeFormat(undefined, { timeZone: tz, minute: '2-digit' }).format(now).padStart(2, '0')
  return `${hh}:${mm}`
}
