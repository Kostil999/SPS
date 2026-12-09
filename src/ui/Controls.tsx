// Momentary push buttons and latching switches. In pause a push button stays pressed until the next tap,
// so a single cycle can be stepped while "holding" it.
import type { Panel } from '../sim/plant'

interface Props {
  panel: Panel
  tag: string
  label: string
  momentary: boolean
  paused: boolean
  className?: string
  onChange: () => void
}

export function PushButton({ panel, tag, label, momentary, paused, className, onChange }: Props) {
  const down = panel.isPressed(tag)
  const hold = momentary && !paused
  const set = (v: boolean) => { panel.press(tag, v); onChange() }
  return (
    <button
      className={`hw-btn ${className ?? ''}${down ? ' down' : ''}`}
      aria-pressed={down}
      onPointerDown={e => { if (hold) { try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId) } catch { /* synthetic event */ } set(true) } }}
      onPointerUp={() => { if (hold) set(false) }}
      onPointerCancel={() => { if (hold) set(false) }}
      onClick={() => { if (!hold) set(!down) }}
      onContextMenu={e => e.preventDefault()}
    >
      <span className="hw-cap" />
      <span className="hw-label">{label}</span>
    </button>
  )
}
