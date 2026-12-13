// Machine parts with their own signals. Each one is configured with addresses and tag names,
// so the same Etikettierer or Roboter can appear in a lesson and in the big line of world 10.
import { tr } from '../i18n'
import type { Plc } from '../engine'
import type { Device, Item, Line } from './line'
import type { IoPoint } from './plant'

type Sig = { address: string; tag: string; label?: string }
const io = (s: Sig, label: string, kind: IoPoint['kind']): IoPoint => ({ address: s.address, tag: s.tag, label: s.label ?? label, kind })

/** Reads a whole number from an output word (QW) of the CPU. */
function readWord(plc: Plc, address: string): number {
  try { return Number(plc.read(address)) } catch { return 0 }
}

// ---------------------------------------------------------------- Etikettierer

export interface EtikettiererCfg {
  id?: string
  conv: string
  at: number
  stempel: Sig
  oben: Sig
  unten: Sig
  /** stroke time in ms */
  stroke?: number
}

export class Etikettierer implements Device {
  kind = 'etikettierer'
  id: string
  inputs: IoPoint[]
  outputs: IoPoint[]
  /** 0 = up, 1 = down */
  pos = 0
  applied = false
  labels = 0
  /** the cylinder is stuck (no compressed air): used to test the monitoring */
  stuck = false
  constructor(public cfg: EtikettiererCfg) {
    this.id = cfg.id ?? 'etikettierer'
    this.inputs = [io(cfg.oben, 'Stempel oben', 'sensor'), io(cfg.unten, 'Stempel unten', 'sensor')]
    this.outputs = [io(cfg.stempel, 'Stempel ab', 'aktor')]
  }
  reset() { this.pos = 0; this.applied = false; this.labels = 0; this.stuck = false }
  writeInputs(plc: Plc) {
    plc.setInput(this.cfg.oben.address, this.pos <= 0.02)
    plc.setInput(this.cfg.unten.address, this.pos >= 0.98)
  }
  step(plc: Plc, line: Line, dt: number) {
    const down = plc.getOutput(this.cfg.stempel.address)
    const v = dt / (this.cfg.stroke ?? 400)
    if (!this.stuck) this.pos = Math.max(0, Math.min(1, this.pos + (down ? v : -v)))
    else if (down) this.pos = Math.min(0.3, this.pos + v)
    const c = line.conv(this.cfg.conv)
    const under = line.occupied(this.cfg.conv, this.cfg.at)
    if (this.pos > 0.5 && under && line.running(plc, c) !== 0) {
      under.label = 'bad'
      line.fault(tr('Etikett schief: Band ехал, пока Stempel был внизу'))
    }
    if (this.pos >= 1 && !this.applied) {
      this.applied = true
      this.labels++
      if (!under) line.fault(tr('Etikett в пустоту: под Stempel не было коробки'))
      else if (under.label) line.fault(tr('Doppeletikett: коробка уже была с этикеткой'))
      else under.label = 'ok'
    }
    if (this.pos <= 0.02) this.applied = false
  }
}

// ---------------------------------------------------------------- Kamera (Vision)

export interface KameraCfg {
  id?: string
  conv: string
  at: number
  trigger: Sig
  bereit: Sig
  fertig: Sig
  gross: Sig
  nio: Sig
  /** processing time in ms */
  time?: number
}

export class Kamera implements Device {
  kind = 'kamera'
  id: string
  inputs: IoPoint[]
  outputs: IoPoint[]
  busy = 0
  done = false
  gross = false
  nio = false
  flash = 0
  /** number of pictures taken */
  shots = 0
  private prev = false
  private seen: Item | null = null
  constructor(public cfg: KameraCfg) {
    this.id = cfg.id ?? 'kamera'
    this.inputs = [
      io(cfg.bereit, 'Kamera bereit', 'sensor'),
      io(cfg.fertig, 'Ergebnis gültig', 'sensor'),
      io(cfg.gross, 'Karton groß', 'sensor'),
      io(cfg.nio, 'Karton NIO', 'sensor')
    ]
    this.outputs = [io(cfg.trigger, 'Kamera Trigger', 'aktor')]
  }
  reset() { this.busy = 0; this.done = false; this.gross = false; this.nio = false; this.prev = false; this.seen = null; this.flash = 0; this.shots = 0 }
  writeInputs(plc: Plc) {
    plc.setInput(this.cfg.bereit.address, this.busy === 0 && !this.done)
    plc.setInput(this.cfg.fertig.address, this.done)
    plc.setInput(this.cfg.gross.address, this.gross)
    plc.setInput(this.cfg.nio.address, this.nio)
  }
  step(plc: Plc, line: Line, dt: number) {
    const t = plc.getOutput(this.cfg.trigger.address)
    this.flash = Math.max(0, this.flash - dt)
    if (t && !this.prev && this.busy === 0 && !this.done) {
      this.busy = this.cfg.time ?? 300
      this.seen = line.occupied(this.cfg.conv, this.cfg.at) ?? null
      this.flash = 150
      this.shots++
    }
    if (this.busy > 0) {
      this.busy -= dt
      if (this.busy <= 0) {
        this.busy = 0
        this.done = true
        this.gross = this.seen?.size === 'L'
        this.nio = !this.seen || Boolean(this.seen.nio)
      }
    }
    if (!t && this.done) this.done = false
    this.prev = t
  }
}

// ---------------------------------------------------------------- Palettenplatz (pallet at the end of a conveyor)

export interface PalettenplatzCfg {
  id?: string
  /** conveyor whose end is a sink onto the pallet */
  conv: string
  cap: number
  wechsel: Sig
  palDa: Sig
  /** time for a pallet change in ms */
  change?: number
}

export class Palettenplatz implements Device {
  kind = 'palettenplatz'
  id: string
  inputs: IoPoint[]
  outputs: IoPoint[]
  load = 0
  present = true
  pallets = 0
  changing = 0
  /** the pallet conveyor starts a moment after the command, the last box still lands */
  leaving = 0
  private seen = 0
  private prev = false
  constructor(public cfg: PalettenplatzCfg) {
    this.id = cfg.id ?? 'palettenplatz'
    this.inputs = [io(cfg.palDa, 'Palette da', 'sensor')]
    this.outputs = [io(cfg.wechsel, 'Palettenwechsel', 'aktor')]
  }
  reset() { this.load = 0; this.present = true; this.pallets = 0; this.changing = 0; this.leaving = 0; this.seen = 0; this.prev = false }
  writeInputs(plc: Plc) { plc.setInput(this.cfg.palDa.address, this.present) }
  step(plc: Plc, line: Line, dt: number) {
    for (; this.seen < line.sunk.length; this.seen++) {
      const ev = line.sunk[this.seen]
      if (ev.conv !== this.cfg.conv) continue
      if (!this.present) line.fault(tr('Karton упал на пол: Palette не было на месте'))
      else {
        this.load++
        if (this.load > this.cfg.cap) line.fault(tr('Palette перегружена: {p0} коробок, а помещается {p1}', { p0: this.load, p1: this.cfg.cap }))
      }
    }
    const w = plc.getOutput(this.cfg.wechsel.address)
    if (w && !this.prev && this.present && this.changing === 0 && this.leaving === 0) this.leaving = 800
    this.prev = w
    if (this.leaving > 0) {
      this.leaving -= dt
      if (this.leaving <= 0) {
        this.leaving = 0
        if (this.load < this.cfg.cap) line.fault(tr('Palette ушла неполной: {p0} из {p1}', { p0: this.load, p1: this.cfg.cap }))
        this.present = false
        this.changing = this.cfg.change ?? 2000
        this.pallets++
      }
    }
    if (this.changing > 0) {
      this.changing -= dt
      if (this.changing <= 0) { this.changing = 0; this.present = true; this.load = 0 }
    }
  }
}

// ---------------------------------------------------------------- Roboter (Palettierroboter)

export interface RoboterCfg {
  id?: string
  name?: string
  /** pick place: conveyor and position of the box front */
  conv: string
  at: number
  /** pallet slots per pallet (Lagenbild) */
  slots: number
  start: Sig
  /** output word with the slot number 1..slots */
  platz: Sig
  quit: Sig
  wechsel: Sig
  bereit: Sig
  fertig: Sig
  fehler: Sig
  palDa: Sig
  /** Grid of the pallet: columns x rows per layer */
  grid?: [number, number]
  /** where robot base and pallet are drawn */
  base?: [number, number]
  pallet?: [number, number]
}

export type RobPhase = 'idle' | 'toPick' | 'toPlace' | 'back' | 'done' | 'error'

export class Roboter implements Device {
  kind = 'roboter'
  id: string
  inputs: IoPoint[]
  outputs: IoPoint[]
  phase: RobPhase = 'idle'
  t = 0
  holding: Item | null = null
  slots: (Item | null)[] = []
  target = 0
  present = true
  changing = 0
  pallets = 0
  /** boxes placed in total */
  placed = 0
  errorText = ''
  private prevStart = false
  private prevQuit = false
  private prevW = false
  static T = { toPick: 700, toPlace: 900, back: 600 }
  constructor(public cfg: RoboterCfg) {
    this.id = cfg.id ?? 'roboter'
    const n = cfg.name ?? 'Roboter'
    this.inputs = [
      io(cfg.bereit, `${n} bereit`, 'sensor'),
      io(cfg.fertig, `${n} fertig`, 'sensor'),
      io(cfg.fehler, `${n} Fehler`, 'sensor'),
      io(cfg.palDa, 'Palette da', 'sensor')
    ]
    this.outputs = [
      io(cfg.start, `${n} Start`, 'aktor'),
      { address: cfg.platz.address, tag: cfg.platz.tag, label: cfg.platz.label ?? 'Platz (Int)', kind: 'aktor' },
      io(cfg.quit, `${n} Quittieren`, 'aktor'),
      io(cfg.wechsel, 'Palettenwechsel', 'aktor')
    ]
  }
  reset() {
    this.phase = 'idle'; this.t = 0; this.holding = null; this.slots = Array(this.cfg.slots).fill(null)
    this.target = 0; this.present = true; this.changing = 0; this.pallets = 0; this.placed = 0; this.errorText = ''
    this.prevStart = false; this.prevQuit = false; this.prevW = false
  }
  get filled() { return this.slots.filter(Boolean).length }
  writeInputs(plc: Plc) {
    plc.setInput(this.cfg.bereit.address, this.phase === 'idle')
    plc.setInput(this.cfg.fertig.address, this.phase === 'done')
    plc.setInput(this.cfg.fehler.address, this.phase === 'error')
    plc.setInput(this.cfg.palDa.address, this.present)
  }
  /** a fault from outside (gripper lost vacuum), used by lessons about Quittieren */
  injectError(line: Line, text = 'Vakuum am Greifer verloren') {
    this.holding = null
    this.fail(line, text)
  }
  private fail(line: Line, text: string) {
    this.phase = 'error'
    this.errorText = text
    line.fault(`${this.cfg.name ?? 'Roboter'}: ${text}`)
  }
  step(plc: Plc, line: Line, dt: number) {
    const start = plc.getOutput(this.cfg.start.address)
    const quit = plc.getOutput(this.cfg.quit.address)
    const w = plc.getOutput(this.cfg.wechsel.address)
    if (quit && !this.prevQuit && this.phase === 'error') {
      this.phase = 'idle'
      this.errorText = ''
      // a quittierter fault disappears from the screen
      line.faults = line.faults.filter(f => !f.startsWith(`${this.cfg.name ?? 'Roboter'}:`))
    }
    if (w && !this.prevW && this.present && this.changing === 0) {
      if (this.phase !== 'idle' && this.phase !== 'error') this.fail(line, tr('Palettenwechsel во время движения робота'))
      this.present = false
      this.changing = 2000
      this.pallets++
    }
    if (this.changing > 0) {
      this.changing -= dt
      if (this.changing <= 0) { this.changing = 0; this.present = true; this.slots = Array(this.cfg.slots).fill(null) }
    }
    if (start && !this.prevStart && this.phase === 'idle') {
      const p = readWord(plc, this.cfg.platz.address)
      const box = line.occupied(this.cfg.conv, this.cfg.at)
      if (p < 1 || p > this.cfg.slots) this.fail(line, tr('Platz {p0} не существует (есть 1..{p1})', { p0: p, p1: this.cfg.slots }))
      else if (!this.present) this.fail(line, tr('нет Palette'))
      else if (this.slots[p - 1]) this.fail(line, tr('Platz {p0} уже занят', { p0: p }))
      else if (!box) this.fail(line, tr('на Pickplatz нет коробки'))
      else { this.target = p; this.phase = 'toPick'; this.t = 0 }
    }
    this.prevStart = start
    this.prevQuit = quit
    this.prevW = w
    if (this.phase === 'toPick' || this.phase === 'toPlace' || this.phase === 'back') {
      this.t += dt
      const c = line.conv(this.cfg.conv)
      if (this.phase === 'toPick' && line.running(plc, c) !== 0) {
        this.fail(line, tr('Band ехал, когда робот опускался на Pickplatz'))
        return
      }
      const T = Roboter.T[this.phase]
      if (this.t >= T) {
        this.t = 0
        if (this.phase === 'toPick') {
          const box = line.occupied(this.cfg.conv, this.cfg.at)
          if (!box) { this.fail(line, tr('коробка исчезла с Pickplatz')); return }
          line.items.set(this.cfg.conv, line.items.get(this.cfg.conv)!.filter(x => x !== box))
          this.holding = box
          this.phase = 'toPlace'
        } else if (this.phase === 'toPlace') {
          if (!this.present) { this.fail(line, tr('Palette уехала, коробку некуда положить')); return }
          this.slots[this.target - 1] = this.holding
          this.holding = null
          this.placed++
          this.phase = 'back'
        } else this.phase = 'done'
      }
    }
    if (this.phase === 'done' && !start) this.phase = 'idle'
  }
}

// ---------------------------------------------------------------- Palettenauftrag (the robot area asks for an empty pallet)

export const PALETTEN_TYPEN = ['IND CHEP', 'IND EPAL', 'EURO CHEP', 'EURO EPAL']

export interface AuftragCfg {
  id?: string
  /** conveyor whose end delivers the pallet to the robots */
  conv: string
  anf: Sig
  /** input word with the pallet type 1..4 */
  typ: Sig
  /** order of requested types (1..4), repeated */
  order: number[]
  /** pause between two requests in ms */
  pause?: number
}

export class PalettenAuftrag implements Device {
  kind = 'auftrag'
  id: string
  inputs: IoPoint[]
  outputs: IoPoint[] = []
  active = false
  typ = 0
  wait = 0
  idx = 0
  delivered = 0
  private seen = 0
  constructor(public cfg: AuftragCfg) {
    this.id = cfg.id ?? 'auftrag'
    this.inputs = [
      io(cfg.anf, 'Anforderung Leerpalette', 'sensor'),
      { address: cfg.typ.address, tag: cfg.typ.tag, label: cfg.typ.label ?? 'Palettentyp 1..4 (Int)', kind: 'sensor' }
    ]
  }
  reset() { this.active = false; this.typ = 0; this.wait = this.cfg.pause ?? 1000; this.idx = 0; this.delivered = 0; this.seen = 0 }
  get typName() { return this.typ ? PALETTEN_TYPEN[this.typ - 1] : '' }
  writeInputs(plc: Plc) {
    plc.setInput(this.cfg.anf.address, this.active)
    plc.setInputWord(this.cfg.typ.address, this.active ? this.typ : 0)
  }
  step(_plc: Plc, line: Line, dt: number) {
    for (; this.seen < line.sunk.length; this.seen++) {
      const ev = line.sunk[this.seen]
      if (ev.conv !== this.cfg.conv || ev.item.kind !== 'palette') continue
      if (!this.active) line.fault(tr('Palette {p0} без Anforderung: роботам она не нужна', { p0: ev.item.ptype }))
      else if (ev.item.ptype !== this.typName) line.fault(tr('Falscher Palettentyp: нужна {p0}, пришла {p1}', { p0: this.typName, p1: ev.item.ptype }))
      else {
        this.delivered++
        this.active = false
        this.typ = 0
        this.idx++
        this.wait = this.cfg.pause ?? 1000
      }
    }
    if (!this.active) {
      this.wait -= dt
      if (this.wait <= 0) {
        this.active = true
        this.typ = this.cfg.order[this.idx % this.cfg.order.length]
      }
    }
  }
}
