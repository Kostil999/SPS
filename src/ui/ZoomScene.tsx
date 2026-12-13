// A big scene (the whole hall) in a scroll box with zoom buttons, so it is readable on a phone.
import { tr } from '../i18n'
import { type ReactNode, useState } from 'react'

const STEPS = [1, 1.5, 2, 3, 4]

export function ZoomScene({ children, initial = 2 }: { children: ReactNode; initial?: number }) {
  const [z, setZ] = useState(initial)
  return (
    <div className="zoom-scene">
      <div className="zoom-box">
        <div style={{ width: `${STEPS[z] * 100}%` }}>{children}</div>
      </div>
      <div className="zoom-ctl">
        <button onClick={() => setZ(Math.max(0, z - 1))} disabled={z === 0} aria-label={tr('Уменьшить')}>−</button>
        <span>{Math.round(STEPS[z] * 100)}%</span>
        <button onClick={() => setZ(Math.min(STEPS.length - 1, z + 1))} disabled={z === STEPS.length - 1} aria-label={tr('Увеличить')}>+</button>
      </div>
    </div>
  )
}
