import { BAND, type BandPlant } from '../../sim/plants/band'
import type { Plc } from '../../engine'

const X0 = 60

export function BandScene({ plant, plc }: { plant: BandPlant; plc: Plc }) {
  const ls = plc.getInput('%I0.3')
  const motor = plc.getOutput('%Q0.0')
  const stoer = plc.getOutput('%Q0.1')
  const shift = -(plant.travel % 40)
  const lsX = X0 + BAND.lsAt
  return (
    <svg className="scene band-scene" viewBox="0 0 1160 320" role="img" aria-label="Band mit Lichtschranke">
      <defs>
        <pattern id="belt" width="40" height="26" patternUnits="userSpaceOnUse" patternTransform={`translate(${shift} 0)`}>
          <rect width="40" height="26" fill="#2a3038" />
          <path d="M0 0 L14 26" stroke="#3b444f" strokeWidth="6" />
        </pattern>
        <linearGradient id="carton" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#d6a462" />
          <stop offset="1" stopColor="#a87538" />
        </linearGradient>
        <radialGradient id="glowRed">
          <stop offset="0" stopColor="#ff6a5a" stopOpacity="0.9" />
          <stop offset="1" stopColor="#ff2a1a" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* floor */}
      <rect x="0" y="262" width="1160" height="58" fill="#14181d" />
      <path d="M0 262 H1160" stroke="#f2c200" strokeWidth="4" strokeDasharray="24 16" />

      {/* infeed chute with waiting boxes */}
      <path d="M0 150 H60 V200 H0 Z" fill="#232a31" />
      {plant.queue > 0 && <text x="8" y="140" className="sc-small">+{plant.queue}</text>}

      {/* frame and legs */}
      {[X0 + 40, X0 + 360, X0 + 680, X0 + 960].map(x => <rect key={x} x={x} y="200" width="14" height="62" fill="#59636e" />)}
      <rect x={X0 - 8} y="194" width={BAND.length + 16} height="10" rx="3" fill="#6b7682" />

      {/* belt */}
      <rect x={X0} y="170" width={BAND.length} height="26" fill="url(#belt)" rx="13" />
      {[X0 + 13, X0 + BAND.length - 13].map(x => (
        <g key={x} transform={`translate(${x} 183)`}>
          <circle r="13" fill="#8a96a3" />
          <g transform={`rotate(${(plant.travel * 4) % 360})`}><path d="M-10 0 H10 M0 -10 V10" stroke="#3b444f" strokeWidth="3" /></g>
        </g>
      ))}

      {/* boxes */}
      {plant.boxes.map(b => (
        <g key={b.id} transform={`translate(${X0 + b.x} 100)`}>
          <rect width={BAND.box} height="70" rx="3" fill="url(#carton)" stroke="#7a5426" />
          <rect x={BAND.box / 2 - 7} width="14" height="70" fill="#c9b48a" opacity="0.7" />
          <rect x="12" y="40" width="34" height="18" fill="#f4f1ea" />
        </g>
      ))}

      {/* light barrier B1 */}
      <g className={`ls${ls ? ' blocked' : ''}`}>
        <rect x={lsX - 6} y="60" width="12" height="110" fill="#3c4650" />
        <rect x={lsX - 12} y="60" width="24" height="22" rx="4" fill="#1d2329" stroke="#7d8a96" />
        <circle cx={lsX} cy="71" r="5" className="ls-led" />
        <line x1={lsX} y1="84" x2={lsX} y2="168" className="ls-beam" />
        <text x={lsX + 18} y="76" className="sc-label">B1</text>
      </g>

      {/* motor M1 */}
      <g transform={`translate(${X0 + BAND.length - 60} 230)`} className={`motor${motor ? ' on' : ''}`}>
        <rect x="-30" y="-20" width="60" height="40" rx="6" fill="#2d6cdf" />
        <g transform={`rotate(${motor ? (plant.travel * 6) % 360 : 0})`}>
          <path d="M0 -12 L4 0 L0 12 L-4 0 Z M-12 0 L0 4 L12 0 L0 -4 Z" fill="#cfe0ff" />
        </g>
        <text x="40" y="6" className="sc-label">M1</text>
      </g>

      {/* fault beacon H1 */}
      <g transform="translate(1110 60)">
        {stoer && <circle r="44" fill="url(#glowRed)" className="pulse" />}
        <rect x="-4" y="20" width="8" height="190" fill="#59636e" />
        <rect x="-14" y="-18" width="28" height="40" rx="10" fill={stoer ? '#ff3b2f' : '#5a1f1b'} />
        <text x="-20" y="-28" className="sc-label">H1</text>
      </g>

      {/* outfeed */}
      <text x={X0 + BAND.length - 4} y="150" textAnchor="end" className="sc-small">к Palettierer: {plant.done}</text>

      {plant.faults.length > 0 && (
        <g className="fault-banner">
          <rect x="140" y="12" width="860" height="40" rx="6" />
          <text x="570" y="39" textAnchor="middle">Störung: {plant.faults[0]}</text>
        </g>
      )}
    </svg>
  )
}
