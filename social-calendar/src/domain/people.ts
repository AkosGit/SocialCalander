export function initials(name: string): string {
  return name.trim().split(/\s+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase()
}
export function avatarHue(name: string): number {
  const c = name.charCodeAt(0) || 0
  return (c * 57 + name.length * 31) % 360
}

// Shared 'YYYY-MM-DD' parser for the birthday helpers below. `''` and any non-matching
// string are treated the same way (unparseable) — the UI renders '—' for both.
function parseYmd(date: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  if (!match) return null
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) }
}

export function ageFromBirthday(bday: string, now: Date): number | null {
  const parsed = parseYmd(bday)
  if (!parsed) return null
  const nowMonthDay = (now.getMonth() + 1) * 100 + now.getDate()
  const bdayMonthDay = parsed.m * 100 + parsed.d
  const age = now.getFullYear() - parsed.y
  return nowMonthDay < bdayMonthDay ? age - 1 : age
}

// "This week" = the birthday's month+day recurs within the next 7 days inclusive of `now`
// (today counts as day 0, so an 8-day window: now .. now+7). We find the next calendar
// occurrence of month/day at-or-after today (rolling into next year if it already passed
// this year — the year-wrap case) and check the day gap is <= 7.
export function isBirthdayThisWeek(bday: string, now: Date): boolean {
  const parsed = parseYmd(bday)
  if (!parsed) return false
  const startOfNow = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  let candidate = new Date(now.getFullYear(), parsed.m - 1, parsed.d)
  if (candidate < startOfNow) {
    candidate = new Date(now.getFullYear() + 1, parsed.m - 1, parsed.d)
  }
  const msPerDay = 24 * 60 * 60 * 1000
  const daysOut = Math.round((candidate.getTime() - startOfNow.getTime()) / msPerDay)
  return daysOut <= 7
}
