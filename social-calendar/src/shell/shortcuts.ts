const MAP: Record<string, string> = {
  l: 'intent:log', c: '/capture', e: '/calendar', t: '/tasks',
  m: '/map', d: '/digest', i: '/insights', '/': '/search',
}
export function resolveShortcut(key: string, ctx: { typing: boolean; modifier: boolean }): string | null {
  if (ctx.typing || ctx.modifier) return null
  return MAP[key.toLowerCase()] ?? null
}
