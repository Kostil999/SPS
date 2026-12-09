import type { PaletteKind } from '../../engine'

/** Small symbols of the palette, drawn like in TIA Portal. */
export function PaletteIcon({ kind }: { kind: PaletteKind }) {
  const contact = (mark?: string) => (
    <svg viewBox="0 0 40 20" className="pal-ico">
      <path d="M0 10H15M25 10H40M15 2V18M25 2V18" />
      {mark === '/' && <path d="M17 17L23 3" />}
      {mark && mark !== '/' && <text x="20" y="14" textAnchor="middle">{mark}</text>}
    </svg>
  )
  const coil = (mark?: string) => (
    <svg viewBox="0 0 40 20" className="pal-ico">
      <path d="M0 10H13M27 10H40M16 2Q11 10 16 18M24 2Q29 10 24 18" />
      {mark === '/' && <path d="M17 16L23 4" />}
      {mark && mark !== '/' && <text x="20" y="14" textAnchor="middle">{mark}</text>}
    </svg>
  )
  const box = (t: string) => (
    <svg viewBox="0 0 40 20" className="pal-ico">
      <rect x="6" y="1" width="28" height="18" rx="2" />
      <text x="20" y="14" textAnchor="middle" className="t">{t}</text>
    </svg>
  )
  switch (kind) {
    case 'NO': return contact()
    case 'NC': return contact('/')
    case 'P': return contact('P')
    case 'N': return contact('N')
    case 'COIL': return coil()
    case 'NCOIL': return coil('/')
    case 'S': return coil('S')
    case 'R': return coil('R')
    case 'CMP': return box('==')
    default: return box(kind)
  }
}
