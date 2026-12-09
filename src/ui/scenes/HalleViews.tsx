// Drawings of the hall devices: transfer car on its rail, robot cells, destackers, wrappers,
// the scanner at 2131, the forklift exit. Same HMI style as the rest of the scene.
import { pointAt } from '../../sim/geom'
import { atEnd, Ausgang, Entstapler, Tracking, Transferwagen, Wickler, Zelle } from '../../sim/halle'
import type { Item, Line } from '../../sim/line'

function MiniPallet({ it, x, y, w = 54 }: { it: Item; x: number; y: number; w?: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x={-w / 2} y={-w / 2} width={w} height={w} rx="3" fill="#b98c55" stroke="#6e4a1f" />
      {(it.load ?? 0) > 0 && <rect x={-w / 2 + 5} y={-w / 2 + 5} width={w - 10} height={w - 10} fill="#c9955a" stroke="#6e4a1f" />}
      {it.wrap && <rect x={-w / 2 + 2} y={-w / 2 + 2} width={w - 4} height={w - 4} fill="#cfe9ff" opacity="0.45" stroke="#9cd2ff" />}
      <text y="5" textAnchor="middle" className="sc-tiny dark">{(it.load ?? 0) > 0 ? it.load : it.ptype?.replace('IND ', 'I-').replace('EURO ', 'E-')}</text>
    </g>
  )
}

export function TcView({ d }: { d: Transferwagen }) {
  const { y, x0, x1, stations } = d.cfg
  const st = d.station()
  return (
    <g>
      <rect x={x0 - 20} y={y - 44} width={x1 - x0 + 40} height="88" rx="6" fill="#efe3bf" opacity="0.55" />
      <line x1={x0} y1={y - 16} x2={x1} y2={y - 16} className="tc-rail" />
      <line x1={x0} y1={y + 16} x2={x1} y2={y + 16} className="tc-rail" />
      {stations.map(s => (
        <g key={s.num}>
          <line x1={s.x} y1={y + 22} x2={s.x} y2={y + 34} stroke="#5d6873" strokeWidth="3" />
          <text x={s.x} y={y - 30} textAnchor="middle" className={`sc-tiny dark${st?.num === s.num ? ' tc-here' : ''}`}>{s.num}</text>
        </g>
      ))}
      <g transform={`translate(${d.x} ${y})`}>
        <rect x="-66" y="-36" width="132" height="72" rx="6" fill={d.busy > 0 ? '#ffe08a' : d.moving ? '#7fd3ff' : '#e6eaee'} stroke="#3c4650" strokeWidth="3" />
        <rect x="-60" y="-30" width="56" height="60" fill="#c8ccd1" stroke="#7b858f" />
        <rect x="4" y="-30" width="56" height="60" fill="#c8ccd1" stroke="#7b858f" />
        {d.leer && <MiniPallet it={d.leer} x={-32} y={0} w={48} />}
        {d.voll && <MiniPallet it={d.voll} x={32} y={0} w={48} />}
        <text x="-32" y="48" textAnchor="middle" className="sc-tiny dark">5112</text>
        <text x="32" y="48" textAnchor="middle" className="sc-tiny dark">5113</text>
        <text x="0" y="-42" textAnchor="middle" className="sc-small dark">TC 5111{d.busy > 0 ? (d.op === 'auf' ? ' · aufnehmen' : ' · abgeben') : ''}</text>
      </g>
    </g>
  )
}

export function ZelleView({ d, line }: { d: Zelle; line: Line }) {
  const [bx, by] = d.cfg.base
  const home = { x: bx, y: by - 10 }
  const lane = d.cfg.lanes[d.lane]
  const pickPt = () => {
    const c = line.conv(lane.pick)
    const p = pointAt(c.path, (line.lengths.get(c.id) ?? 0) - 28)
    return { x: p.x, y: p.y }
  }
  const palPt = () => {
    const c = line.conv(lane.pal)
    const e = c.path[c.path.length - 1]
    return { x: e[0], y: e[1] - 40 }
  }
  let target = home
  const T = Zelle.T
  if (d.phase === 'grab') target = lerp(home, pickPt(), d.t / T.grab)
  else if (d.phase === 'place') target = lerp(pickPt(), palPt(), d.t / T.place)
  else if (d.phase === 'back') target = lerp(palPt(), home, d.t / T.back)
  const elbow = { x: (bx + target.x) / 2 + 30, y: (by + target.y) / 2 }
  return (
    <g>
      {d.cfg.lanes.map(l => {
        const c = line.conv(l.pick)
        const e = c.path[c.path.length - 1]
        const p = atEnd(line, l.pal)
        return (
          <g key={l.pick}>
            <g transform={`translate(${e[0] - 30} ${e[1] - 14})`}>
              <rect width="60" height="20" rx="4" className="art-tag" />
              <text x="30" y="15" textAnchor="middle" className="sc-tiny">Art. {l.article}</text>
            </g>
            {p && <text x={e[0]} y={300} textAnchor="middle" className="sc-tiny dark">{p.load ?? 0}/{d.cfg.cap}</text>}
          </g>
        )
      })}
      <circle cx={bx} cy={by} r="26" fill="#ffcf1f" stroke="#7a5d00" strokeWidth="3" />
      <polyline points={`${bx},${by} ${elbow.x},${elbow.y} ${target.x},${target.y}`} fill="none" stroke="#ffd84d" strokeWidth="14" strokeLinecap="round" strokeLinejoin="round" />
      <polyline points={`${bx},${by} ${elbow.x},${elbow.y} ${target.x},${target.y}`} fill="none" stroke="#7a5d00" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      {d.holding && <rect x={target.x - 22} y={target.y - 26} width="44" height="52" rx="3" fill="#c9955a" stroke="#6e4a1f" />}
      <rect x={target.x - 12} y={target.y - 12} width="24" height="24" rx="4" fill="#3c4650" stroke="#ffd84d" strokeWidth="2" />
      <text x={bx} y={by + 5} textAnchor="middle" className="sc-tiny dark">{d.cfg.name.replace('Roboter ', 'R')}</text>
      <text x={bx} y={by + 44} textAnchor="middle" className="sc-tiny dark">{d.cfg.id}</text>
    </g>
  )
}

export function EntstaplerView({ d }: { d: Entstapler }) {
  const [x, y] = d.cfg.at
  const n = Math.min(d.stack, 8)
  const lift = d.busy > 0 ? 10 : 0
  return (
    <g>
      <rect x={x - 46} y={y - 50} width="92" height="150" rx="6" fill="#f3c9c9" opacity="0.7" />
      {Array.from({ length: n }, (_, i) => (
        <rect key={i} x={x - 36} y={y + 30 - i * 9 - lift} width="72" height="7" fill="#b98c55" stroke="#6e4a1f" />
      ))}
      {d.stack === 0 && <text x={x} y={y + 20} textAnchor="middle" className="sc-tiny bad-t">leer</text>}
      <text x={x} y={y - 34} textAnchor="middle" className="sc-tiny dark">{d.cfg.num}</text>
      <text x={x} y={y + 62} textAnchor="middle" className="sc-tiny dark">{d.cfg.ptype}</text>
      <text x={x} y={y + 80} textAnchor="middle" className="sc-tiny dark">×{d.stack}</text>
    </g>
  )
}

export function WicklerView({ d, line }: { d: Wickler; line: Line }) {
  const c = line.conv(d.cfg.conv)
  const p = pointAt(c.path, d.cfg.at - 40)
  return (
    <g transform={`translate(${p.x} ${p.y})`}>
      <circle r="66" fill="none" stroke="#9aa5b0" strokeWidth="3" />
      <circle r="58" fill="none" stroke={d.busy > 0 ? '#38c5ff' : '#c3cad1'} strokeWidth="6" strokeDasharray="30 14" transform={`rotate(${(d.turns * 360) % 360})`} />
      <text x="74" y="-40" className="sc-small dark">{d.cfg.num}</text>
      <text x="74" y="-20" className="sc-tiny dark">Strema</text>
      {d.busy > 0 && <text x="74" y="0" className="sc-tiny dark">wickelt…</text>}
    </g>
  )
}

export function TrackingView({ d, line }: { d: Tracking; line: Line }) {
  const c = line.conv(d.cfg.scanConv)
  const p = pointAt(c.path, d.cfg.scanAt)
  return (
    <g transform={`translate(${p.x} ${p.y})`}>
      <path d="M-40 -30 L0 0 L-40 30 Z" fill="#ff4b3e" opacity={d.flash > 0 ? 0.6 : 0.12} />
      <rect x="-70" y="-16" width="30" height="32" rx="4" fill="#1d232a" stroke="#9fb4c8" />
      <text x="-80" y="-22" textAnchor="end" className="sc-tiny dark">Scanner</text>
      {d.last !== null && <text x="-80" y="6" textAnchor="end" className={`sc-chip ${d.last ? 'ok' : 'bad'}`}>{d.last ? `Art. ${d.last}` : 'No-Read'}</text>}
    </g>
  )
}

export function AusgangView({ d, line }: { d: Ausgang; line: Line }) {
  const e = line.conv(d.cfg.conv).path.at(-1)!
  const n = line.conv(d.cfg.nio).path.at(-1)!
  return (
    <g>
      <g transform={`translate(${e[0] + 50} ${e[1] - 20})`}>
        <text className="sc-small dark">Stapler</text>
        <text y="22" className="sc-chip ok">✓ {d.good}</text>
        {d.bad > 0 && <text x="60" y="22" className="sc-chip bad">✗ {d.bad}</text>}
      </g>
      <text x={n[0]} y={n[1] + 62} className="sc-tiny dark">NOT OK: {d.nio}</text>
    </g>
  )
}

/** Area plates like on the safety layout */
export function HalleDecor() {
  const plate = (x: number, y: number, w: number, h: number, fill: string, text: string) => (
    <g>
      <rect x={x} y={y} width={w} height={h} rx="8" fill={fill} opacity="0.45" />
      <text x={x + 10} y={y + 22} className="sc-small dark">{text}</text>
    </g>
  )
  return (
    <g>
      {plate(1400, 300, 700, 300, '#e3f1e3', 'Roboter 1-3 · Ebene unten (2x2)')}
      {plate(2140, 300, 410, 300, '#ece6f5', 'Roboter 4-6 · Ebene oben (1x1)')}
      {plate(800, 330, 480, 330, '#f6dede', 'Entstapler')}
      {plate(380, 150, 400, 540, '#eef0f2', 'Strema-Wickler')}
      {plate(20, 130, 110, 600, '#dde9f7', 'G1')}
      {plate(1170, 1050, 160, 40, '#eef0f2', 'Ebene oben →')}
    </g>
  )
}

const lerp = (a: { x: number; y: number }, b: { x: number; y: number }, t: number) => {
  const k = Math.max(0, Math.min(1, t))
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }
}
