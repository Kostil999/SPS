// Input and output terminals with LEDs, like the status LEDs on the S7-1200 front.
import type { Plc } from '../engine'
import type { Plant } from '../sim/plant'

export function IoPanel({ plant, plc }: { plant: Plant; plc: Plc }) {
  return (
    <div className="io">
      <div className="io-group">
        <div className="io-head">Входы (I)</div>
        {plant.inputs.map(p => {
          const on = plc.getInput(p.address)
          return (
            <div key={p.address} className={`io-row${on ? ' on' : ''}`}>
              <span className="led in" />
              <code>{p.address}</code>
              <span className="io-tag">"{p.tag}"</span>
              <span className="io-val">{on ? 1 : 0}</span>
            </div>
          )
        })}
      </div>
      <div className="io-group">
        <div className="io-head">Выходы (Q)</div>
        {plant.outputs.map(p => {
          const on = plc.getOutput(p.address)
          return (
            <div key={p.address} className={`io-row${on ? ' on' : ''}`}>
              <span className="led out" />
              <code>{p.address}</code>
              <span className="io-tag">"{p.tag}"</span>
              <span className="io-val">{on ? 1 : 0}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
