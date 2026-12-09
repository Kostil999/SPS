import { useEffect, useReducer, useRef } from 'react'
import type { Simulation } from '../sim/simulation'

/** Drives the simulation from requestAnimationFrame and redraws on every frame with new cycles. */
export function useSimLoop(sim: Simulation | null): () => void {
  const [, bump] = useReducer((x: number) => x + 1, 0)
  const last = useRef(0)
  useEffect(() => {
    if (!sim) return
    let raf = 0
    last.current = performance.now()
    const frame = (t: number) => {
      const dt = t - last.current
      last.current = t
      if (sim.advance(dt) > 0) bump()
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [sim])
  return bump
}
