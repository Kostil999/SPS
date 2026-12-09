import type { Plc } from '../../engine'
import type { LampePlant } from '../../sim/plants/lampe'

function Lamp({ on, label, color }: { on: boolean; label: string; color: string }) {
  return (
    <g>
      {on && <circle r="58" fill={color} opacity="0.25" className="pulse" />}
      <circle r="38" fill="#2b3138" stroke="#8a96a3" strokeWidth="6" />
      <circle r="28" fill={on ? color : '#3a2f22'} />
      {on && <circle r="12" cx="-8" cy="-8" fill="#fff" opacity="0.6" />}
      <text y="74" textAnchor="middle" className="sc-label">{label}</text>
    </g>
  )
}

export function LampeScene({ plc }: { plant: LampePlant; plc: Plc }) {
  return (
    <svg className="scene lampe-scene" viewBox="0 0 600 260" role="img" aria-label="Schaltschrank mit zwei Lampen">
      <rect x="20" y="20" width="560" height="220" rx="14" fill="#c9ced3" stroke="#8f979f" strokeWidth="4" />
      <rect x="36" y="36" width="528" height="188" rx="8" fill="#b8bec4" />
      <text x="300" y="66" textAnchor="middle" className="sc-plate">Schaltschrank =A1</text>
      <g transform="translate(200 140)"><Lamp on={plc.getOutput('%Q0.0')} label="H1 %Q0.0" color="#ffcc33" /></g>
      <g transform="translate(400 140)"><Lamp on={plc.getOutput('%Q0.1')} label="H2 %Q0.1" color="#4fd36b" /></g>
    </svg>
  )
}
