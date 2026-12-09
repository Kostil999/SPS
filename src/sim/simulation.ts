// Runs CPU and machine together: machine -> inputs -> scan -> outputs -> machine.
// Real time is cut into scan cycles of plc.cycleMs; pause and single step work on whole cycles.
import type { Plc } from '../engine'
import type { Plant } from './plant'

export class Simulation {
  running = true
  /** 1 = real time, 0.25 = slow motion */
  speed = 1
  private acc = 0

  constructor(public plc: Plc, public plant: Plant) {}

  /** One cycle: what "step" does in pause. */
  cycle(): void {
    this.plant.writeInputs(this.plc)
    this.plc.scan()
    this.plant.step(this.plc, this.plc.cycleMs)
  }

  /** Feed real elapsed time (from requestAnimationFrame). Returns the number of cycles run. */
  advance(realMs: number): number {
    if (!this.running) return 0
    this.acc += Math.min(realMs, 250) * this.speed
    let n = 0
    while (this.acc >= this.plc.cycleMs) {
      this.acc -= this.plc.cycleMs
      this.cycle()
      n++
    }
    return n
  }

  reset(): void {
    this.acc = 0
    this.plant.reset()
  }
}
