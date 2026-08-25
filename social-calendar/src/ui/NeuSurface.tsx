import { tokens, type RaisedSize, type InsetSize } from '@/src/design/tokens'
import type { CSSProperties, HTMLAttributes, ReactNode } from 'react'

// `kind` and `size` are one choice, not two: the raised and inset shadow tables
// define different sizes, so pairing them keeps `<NeuSurface kind="inset"
// size="cardXL">` from compiling. The defaults preserve the rendered output —
// raised surfaces use the card recipe, inset ones the input recipe.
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
