// A machine (Anlage) connected to the CPU terminals. Pure TypeScript: the UI only draws its state.
import type { Plc } from '../engine'

/** One terminal on the machine: what is wired to which address. */
export interface IoPoint {
  address: string
  /** Name in the tag table */
  tag: string
  /** What it is on the machine, in German as on the shop floor */
  label: string
  /** How a person uses it: a push button springs back, a switch stays */
  kind?: 'taster' | 'schalter' | 'sensor' | 'aktor' | 'lampe'
  /** Normally closed contact (Öffner): the input is 1 while nobody presses it, like Stop and Not-Halt */
  nc?: boolean
}

export interface Plant {
  id: string
  title: string
  inputs: IoPoint[]
  outputs: IoPoint[]
  /** Machine faults that the player sees on screen (box jam, conveyor stopped, ...) */
  faults: string[]
  reset(): void
  /** Called before every scan: the machine sets its sensors and buttons on the input terminals. */
  writeInputs(plc: Plc): void
  /** Called after every scan: the machine moves according to the outputs for dt milliseconds. */
  step(plc: Plc, dtMs: number): void
}

/** Shared state of buttons and switches that the player presses on screen. */
export class Panel {
  pressed = new Set<string>()
  press(tag: string, on: boolean) {
    if (on) this.pressed.add(tag)
    else this.pressed.delete(tag)
  }
  toggle(tag: string) { this.press(tag, !this.pressed.has(tag)) }
  isPressed(tag: string) { return this.pressed.has(tag) }
  /** Signal on the terminal: a normally closed button gives 1 when it is not pressed. */
  signal(p: IoPoint) { return p.nc ? !this.pressed.has(p.tag) : this.pressed.has(p.tag) }
}
