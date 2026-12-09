// World 2: one conveyor (Band) with start, stop, Not-Halt and a light barrier at the end.
import type { Plc } from '../../engine'
import { type IoPoint, type Plant, Panel } from '../plant'

export interface Box { id: number; x: number }

export const BAND = {
  length: 1000,
  box: 120,
  speed: 250,
  lsAt: 860,
  spawnEvery: 2200
}

export class BandPlant implements Plant {
  id = 'band'
  title = 'Band mit Lichtschranke'
  panel = new Panel()
  boxes: Box[] = []
  faults: string[] = []
  /** Boxes waiting before the conveyor */
  queue = 0
  done = 0
  running = false
  /** Distance the belt moved, for the animation of the belt surface */
  travel = 0
  private clock = BAND.spawnEvery
  private nextId = 1

  inputs: IoPoint[] = [
    { address: '%I0.0', tag: 'S1_Start', label: 'Start S1', kind: 'taster' },
    { address: '%I0.1', tag: 'S2_Stop', label: 'Stop S2 (Öffner)', kind: 'taster', nc: true },
    { address: '%I0.2', tag: 'S0_NotHalt', label: 'Not-Halt S0 (Öffner)', kind: 'schalter', nc: true },
    { address: '%I0.3', tag: 'B1_Lichtschranke', label: 'Lichtschranke B1', kind: 'sensor' }
  ]
  outputs: IoPoint[] = [
    { address: '%Q0.0', tag: 'M1_Band', label: 'Band M1', kind: 'aktor' },
    { address: '%Q0.1', tag: 'H1_Stoerung', label: 'Störung H1', kind: 'lampe' }
  ]

  reset() {
    this.panel = new Panel()
    this.boxes = []
    this.faults = []
    this.queue = 0
    this.done = 0
    this.clock = BAND.spawnEvery
    this.nextId = 1
    this.running = false
    this.travel = 0
  }

  /** Light barrier is interrupted while a box is in front of it. */
  lsCovered(): boolean {
    return this.boxes.some(b => b.x <= BAND.lsAt && b.x + BAND.box >= BAND.lsAt)
  }

  writeInputs(plc: Plc) {
    for (const p of this.inputs) {
      if (p.kind === 'sensor') plc.setInput(p.address, this.lsCovered())
      else plc.setInput(p.address, this.panel.signal(p))
    }
  }

  step(plc: Plc, dt: number) {
    if (plc.getOutput('%Q0.0')) this.clock += dt
    this.running = plc.getOutput('%Q0.0')
    const notHalt = this.panel.isPressed('S0_NotHalt')
    if (notHalt && this.running) this.fault('Not-Halt нажат, а Band едет. Not-Halt должен останавливать Band сразу')
    if (this.running) {
      const dx = (BAND.speed * dt) / 1000
      this.travel += dx
      for (const b of this.boxes) b.x += dx
      const before = this.boxes.length
      this.boxes = this.boxes.filter(b => b.x < BAND.length)
      this.done += before - this.boxes.length
    }
    // the line before ours delivers a box every few seconds while our conveyor runs
    if (this.running && this.clock >= BAND.spawnEvery) {
      this.clock -= BAND.spawnEvery
      this.queue++
    }
    if (this.queue > 0 && !this.boxes.some(b => b.x < BAND.box + 10)) {
      this.boxes.unshift({ id: this.nextId++, x: 0 })
      this.queue--
    }
  }

  private fault(text: string) {
    if (!this.faults.includes(text)) this.faults.push(text)
  }
}
