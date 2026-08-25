export function gate({ hasSession, pathname }: { hasSession: boolean; pathname: string }): { redirect: string | null } {
  const onLogin = pathname === '/login'
  if (!hasSession) return { redirect: onLogin ? null : '/login' }
  return { redirect: onLogin ? '/calendar' : null }
}
