import { tokens } from '@/src/design/tokens'
export function ViewShell({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div data-screen-label={title} style={{ padding: '34px 40px 48px', animation: 'rise .35s ease', maxWidth: 1460 }}>
      <h1 style={{ margin: 0, fontFamily: tokens.font.head, fontSize: 26, fontWeight: 600, color: tokens.text.h1 }}>{title}</h1>
      {children}
    </div>
  )
}
