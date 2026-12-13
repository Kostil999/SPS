// Input and output terminals with LEDs, like the status LEDs on the S7-1200 front.
import { tr } from '../i18n'
import type { Plc } from '../engine'
import type { Plant } from '../sim/plant'

const isBit = (a: string) => /^%[IQ]\d+\.\d$/.test(a)

export function IoPanel({ plant, plc }: { plant: Plant; plc: Plc }) {
  const row = (p: Plant['inputs'][number], input: boolean) => {
    if (!isBit(p.address)) {
      let v = ''
      try { v = String(plc.read(p.address)) } catch { v = '?' }
      return (
        <div key={p.address} className="io-row">
          <span className="led word" />
          <code>{p.address}</code>
          <span className="io-tag" title={p.label}>{p.tag}</span>
          <span className="io-val">{v}</span>
        </div>
      )
    }
    const on = input ? plc.getInput(p.address) : plc.getOutput(p.address)
    return (
      <div key={p.address} className={`io-row${on ? ' on' : ''}`}>
        <span className={`led ${input ? 'in' : 'out'}`} />
        <code>{p.address}</code>
        <span className="io-tag" title={p.label}>{p.tag}</span>
        <span className="io-val">{on ? 1 : 0}</span>
      </div>
    )
  }
  return (
    <div className="io">
      <div className="io-group">
        <div className="io-head">{tr('Входы (I)')}</div>
        {plant.inputs.map(p => row(p, true))}
      </div>
      <div className="io-group">
        <div className="io-head">{tr('Выходы (Q)')}</div>
        {plant.outputs.map(p => row(p, false))}
      </div>
    </div>
  )
}
