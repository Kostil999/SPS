// Geometry of conveyor paths (polylines), pure math.
export type Pt = [number, number]

export function pathLength(path: Pt[]): number {
  let l = 0
  for (let i = 1; i < path.length; i++) l += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1])
  return l
}

/** Point and direction (degrees) at distance d along the path. */
export function pointAt(path: Pt[], d: number): { x: number; y: number; angle: number } {
  let rest = Math.max(0, d)
  for (let i = 1; i < path.length; i++) {
    const [x0, y0] = path[i - 1]
    const [x1, y1] = path[i]
    const seg = Math.hypot(x1 - x0, y1 - y0)
    if (rest <= seg || i === path.length - 1) {
      const t = seg ? Math.min(1, rest / seg) : 0
      return { x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t, angle: (Math.atan2(y1 - y0, x1 - x0) * 180) / Math.PI }
    }
    rest -= seg
  }
  return { x: path[0][0], y: path[0][1], angle: 0 }
}

/** Small deterministic random generator, so checks run the same every time. */
export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1
  return () => {
    s ^= s << 13; s >>>= 0
    s ^= s >> 17
    s ^= s << 5; s >>>= 0
    return s / 4294967296
  }
}
