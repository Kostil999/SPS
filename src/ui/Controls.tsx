// Push buttons and switches of the operator panel. In pause a push button stays pressed until the next tap,
// so a single cycle can be stepped while "holding" it.
import type { ButtonDef, Line } from '../sim/line'

export function PushButton({ line, b, paused, onChange }: { line: Line; b: ButtonDef; paused: boolean; onChange(): void }) {
  const panel = line.panel
  const down = panel.isPressed(b.tag)
  const hold = b.kind === 'taster' && !paused
  const set = (v: boolean) => { panel.press(b.tag, v); onChange() }
  return (
    <button
      className={`hw-btn ${b.color ?? (b.kind === 'schalter' ? 'switch' : 'black')}${down ? ' down' : ''}`}
      aria-pressed={down}
      onPointerDown={e => { if (hold) { try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId) } catch { /* synthetic event */ } set(true) } }}
      onPointerUp={() => { if (hold) set(false) }}
      onPointerCancel={() => { if (hold) set(false) }}
      onClick={() => { if (!hold) set(!down) }}
      onContextMenu={e => e.preventDefault()}
    >
      <span className="hw-cap" />
      <span className="hw-label">{b.label}</span>
    </button>
  )
}

export function ButtonPanel({ line, paused, onChange }: { line: Line; paused: boolean; onChange(): void }) {
  const buttons = line.def.buttons ?? []
  if (!buttons.length) return null
  return (
    <div className="hw-panel">
      {buttons.map(b => <PushButton key={b.tag} line={line} b={b} paused={paused} onChange={onChange} />)}
    </div>
  )
}
