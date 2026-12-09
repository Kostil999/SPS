// World 1: a push button, a switch and two lamps.
import type { Plc } from '../../engine'
import { type IoPoint, type Plant, Panel } from '../plant'

export class LampePlant implements Plant {
  id = 'lampe'
  title = 'Taster und Lampe'
  panel = new Panel()
  faults: string[] = []
  inputs: IoPoint[] = [
    { address: '%I0.0', tag: 'S1_Taster', label: 'Taster S1', kind: 'taster' },
    { address: '%I0.1', tag: 'S2_Schalter', label: 'Schalter S2', kind: 'schalter' }
  ]
  outputs: IoPoint[] = [
    { address: '%Q0.0', tag: 'H1_Lampe', label: 'Lampe H1', kind: 'lampe' },
    { address: '%Q0.1', tag: 'H2_Lampe', label: 'Lampe H2', kind: 'lampe' }
  ]

  reset() { this.panel = new Panel(); this.faults = [] }

  writeInputs(plc: Plc) {
    for (const p of this.inputs) plc.setInput(p.address, this.panel.signal(p))
  }

  step() {}
}
