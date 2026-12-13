import { tr } from '../i18n'
// Generic material flow: conveyors (Band, Rollenbahn), light barriers, buttons, lamps, sources, sinks and
// devices (Etikettierer, Kamera, Roboter, ...). Every machine of the game is a Line with its own layout.
// Pure TypeScript: the UI only draws the state.
import type { Plc } from '../engine'
import { type Pt, pathLength, rng } from './geom'
import { type IoPoint, type Plant, Panel } from './plant'

export interface Item {
  id: number
  kind: 'karton' | 'palette'
  /** Length along the conveyor */
  len: number
  /** Position of the front edge on its conveyor */
  pos: number
  size?: 'S' | 'L'
  /** Damaged box (NIO) */
  nio?: boolean
  label?: 'ok' | 'bad'
  /** Cartons on a pallet */
  load?: number
  /** Pallet type, for example EURO EPAL */
  ptype?: string
  /** Article index of a carton (Halle: which pickpoint it belongs to) */
  article?: number
  /** Pallet wrapped with stretch film */
  wrap?: boolean
  /** Time the item could not move while the conveyor ran */
  blockedMs: number
  /** Time the item has been standing at the end of a 'take' conveyor */
  waitMs: number
  /** Visual bump when it hits the item in front */
  bump: number
}

export type NextDef = string | { sel: string; off: string; on: string }

export interface ConvDef {
  id: string
  label: string
  path: Pt[]
  /** units per second */
  speed: number
  /** Motor output. Without it the conveyor always runs (a conveyor outside our program). */
  motor?: string
  /** Tag name of the motor output */
  tag?: string
  /** Optional reverse output (Rücklauf) */
  reverse?: string
  next?: NextDef
  /** What happens at the end when there is no next conveyor */
  end?: 'hold' | 'sink' | 'drop' | 'take'
  takeMs?: number
  /** tag of a switch that locks the robot at the end of a 'take' conveyor (gesperrt) */
  takeLock?: string
  /** robot that takes from the end of this conveyor, drawn on the HMI */
  robot?: string
  /** number shown on the HMI, like 2121 */
  num?: string
  /** Jam fault when an item is blocked too long while the motor runs */
  jam?: boolean
  width?: number
  kind?: 'band' | 'rollen' | 'kette'
}

export interface SensorDef {
  address: string
  tag: string
  label: string
  conv: string
  at: number
  /** short name drawn next to the sensor */
  name?: string
}

export interface ButtonDef {
  address: string
  tag: string
  label: string
  kind: 'taster' | 'schalter'
  nc?: boolean
  color?: 'green' | 'red' | 'black' | 'blue' | 'yellow' | 'nothalt' | 'switch'
}

export interface LampDef {
  address: string
  tag: string
  label: string
  color: string
  /** where the lamp is drawn in the scene (optional) */
  at?: Pt
  name?: string
}

export interface SourceDef {
  conv: string
  every: number
  /** delay of the first item */
  first?: number
  make?: (n: number, rnd: () => number) => Partial<Item>
  /** the line before ours only delivers while this conveyor runs */
  onlyWhenRunning?: boolean
  max?: number
  /** items already standing on the conveyor at the start (a pallet magazine) */
  prefill?: number
}

export interface LineDef {
  id: string
  title: string
  /** scene size */
  view: [number, number, number, number]
  conveyors: ConvDef[]
  sensors?: SensorDef[]
  buttons?: ButtonDef[]
  lamps?: LampDef[]
  /** Extra Q outputs and I inputs without a drawn device (e.g. a Weiche) */
  extraOutputs?: IoPoint[]
  sources?: SourceDef[]
  devices?: (() => Device)[]
  seed?: number
  /** draw like the HMI of the line: flat conveyors with status colors and numbers */
  hmi?: boolean
}

/** A machine part with its own signals: Etikettierer, Kamera, Roboter, Palettenplatz. */
export interface Device {
  id: string
  kind: string
  inputs: IoPoint[]
  outputs: IoPoint[]
  reset(line: Line): void
  writeInputs(plc: Plc, line: Line): void
  step(plc: Plc, line: Line, dt: number): void
  /** Positions on conveyors where items are held (stopper up, ...) */
  stops?(plc: Plc, line: Line): { conv: string; at: number }[]
}

export interface SinkEvent {
  conv: string
  item: Item
  timeMs: number
}

const GAP = 6
const JAM_MS = 2500

export class Line implements Plant {
  id: string
  title: string
  def: LineDef
  panel = new Panel()
  faults: string[] = []
  inputs: IoPoint[] = []
  outputs: IoPoint[] = []
  items = new Map<string, Item[]>()
  lengths = new Map<string, number>()
  devices: Device[] = []
  sunk: SinkEvent[] = []
  dropped: Item[] = []
  /** items waiting in front of each source */
  waiting = new Map<string, number>()
  /** distance each conveyor has moved, for the belt animation */
  travel = new Map<string, number>()
  timeMs = 0
  rnd: () => number = Math.random
  private srcClock: number[] = []
  private prefill(): void {
    for (const [i, s] of (this.def.sources ?? []).entries()) {
      if (!s.prefill) continue
      const len = this.lengths.get(s.conv)!
      let front = len
      for (let k = 0; k < s.prefill; k++) {
        const it = this.newItem(s.make?.(this.srcCount[i], this.rnd) ?? {})
        it.pos = front
        if (front - it.len < 0) { this.nextId--; break }
        this.items.get(s.conv)!.push(it)
        this.srcCount[i]++
        front -= it.len + GAP
      }
    }
  }
  private srcCount: number[] = []
  private nextId = 1
  private lastPlc: Plc | null = null

  constructor(def: LineDef) {
    this.def = def
    this.id = def.id
    this.title = def.title
    for (const c of def.conveyors) this.lengths.set(c.id, pathLength(c.path))
    this.devices = (def.devices ?? []).map(f => f())
    for (const b of def.buttons ?? []) this.inputs.push({ address: b.address, tag: b.tag, label: b.label, kind: b.kind, nc: b.nc })
    for (const s of def.sensors ?? []) this.inputs.push({ address: s.address, tag: s.tag, label: s.label, kind: 'sensor' })
    for (const c of def.conveyors) {
      if (c.motor && !this.outputs.some(o => o.address === c.motor)) this.outputs.push({ address: c.motor, tag: motorTag(def, c), label: `${c.label} Motor`, kind: 'aktor' })
      if (c.reverse) this.outputs.push({ address: c.reverse, tag: `${motorTag(def, c)}_Rueck`, label: `${c.label} Rücklauf`, kind: 'aktor' })
    }
    for (const l of def.lamps ?? []) this.outputs.push({ address: l.address, tag: l.tag, label: l.label, kind: 'lampe' })
    for (const o of def.extraOutputs ?? []) this.outputs.push(o)
    for (const d of this.devices) {
      this.inputs.push(...d.inputs)
      this.outputs.push(...d.outputs)
    }
    this.inputs.sort(byAddress)
    this.outputs.sort(byAddress)
    this.reset()
  }

  reset(): void {
    this.panel = new Panel()
    this.faults = []
    this.items = new Map(this.def.conveyors.map(c => [c.id, []]))
    this.travel = new Map(this.def.conveyors.map(c => [c.id, 0]))
    this.sunk = []
    this.dropped = []
    this.waiting = new Map()
    this.timeMs = 0
    this.nextId = 1
    this.rnd = rng(this.def.seed ?? 7)
    this.srcClock = (this.def.sources ?? []).map(s => s.every - (s.first ?? 0))
    this.srcCount = (this.def.sources ?? []).map(() => 0)
    this.prefill()
    for (const d of this.devices) d.reset(this)
  }

  fault(text: string): void {
    if (!this.faults.includes(text)) this.faults.push(text)
  }

  conv(id: string): ConvDef {
    const c = this.def.conveyors.find(x => x.id === id)
    if (!c) throw new Error(`no conveyor ${id}`)
    return c
  }

  newItem(p: Partial<Item>): Item {
    return { id: this.nextId++, kind: 'karton', len: 40, pos: 0, blockedMs: 0, waitMs: 0, bump: 0, ...p }
  }

  /** Puts an item at the start of a conveyor if there is room. */
  place(convId: string, item: Item): boolean {
    const list = this.items.get(convId)!
    if (list.some(x => x.pos - x.len < item.len + GAP)) return false
    item.pos = item.len
    list.push(item)
    return true
  }

  /** Is the place [a, b] on a conveyor occupied? */
  occupied(convId: string, at: number): Item | undefined {
    return this.items.get(convId)!.find(x => x.pos - x.len <= at && x.pos >= at)
  }

  running(plc: Plc, c: ConvDef): number {
    if (!c.motor) return 1
    if (plc.getOutput(c.motor)) return c.reverse && plc.getOutput(c.reverse) ? 0 : 1
    return c.reverse && plc.getOutput(c.reverse) ? -1 : 0
  }

  writeInputs(plc: Plc): void {
    for (const b of this.def.buttons ?? []) plc.setInput(b.address, this.panel.signal({ ...b }))
    for (const s of this.def.sensors ?? []) plc.setInput(s.address, Boolean(this.occupied(s.conv, s.at)))
    for (const d of this.devices) d.writeInputs(plc, this)
  }

  step(plc: Plc, dt: number): void {
    this.lastPlc = plc
    this.timeMs += dt
    // reverse and forward at once burns the contactor
    for (const c of this.def.conveyors) {
      if (c.motor && c.reverse && plc.getOutput(c.motor) && plc.getOutput(c.reverse)) {
        this.fault(tr('{p0}: вперёд и назад одновременно, защита мотора сработала', { p0: c.label }))
      }
    }
    const stops = this.devices.flatMap(d => d.stops?.(plc, this) ?? [])
    for (const c of this.def.conveyors) this.moveConveyor(plc, c, dt, stops)
    this.feedSources(plc, dt)
    for (const d of this.devices) d.step(plc, this, dt)
  }

  private moveConveyor(plc: Plc, c: ConvDef, dt: number, stops: { conv: string; at: number }[]): void {
    const list = this.items.get(c.id)!
    const dir = this.running(plc, c)
    for (const it of list) it.bump = Math.max(0, it.bump - dt)
    if (c.end === 'take') this.take(c, dt)
    if (!dir) {
      for (const it of list) it.blockedMs = 0
      return
    }
    const len = this.lengths.get(c.id)!
    const dx = (c.speed * dt) / 1000
    this.travel.set(c.id, this.travel.get(c.id)! + dx * dir)
    if (dir < 0) {
      // backwards: items move to the start and stop there
      list.sort((a, b) => a.pos - b.pos)
      let limit = 0
      for (const it of list) {
        const want = it.pos - dx
        const min = limit + it.len
        it.pos = Math.max(want, min)
        limit = it.pos + GAP
      }
      return
    }
    list.sort((a, b) => b.pos - a.pos)
    const myStops = stops.filter(s => s.conv === c.id).map(s => s.at)
    let ahead: Item | null = null
    const remove: Item[] = []
    for (const it of list) {
      let limit = ahead ? ahead.pos - ahead.len - GAP : Infinity
      for (const s of myStops) if (it.pos <= s + 0.01) limit = Math.min(limit, s)
      const want = it.pos + dx
      let newPos = Math.min(want, limit)
      if (newPos >= len && !ahead) {
        const handled = this.atEnd(plc, c, it, newPos - len)
        if (handled === 'gone') { remove.push(it); continue }
        newPos = len
      }
      newPos = Math.min(newPos, len)
      if (newPos < want - 0.01) {
        if (it.blockedMs === 0 && (ahead || newPos >= len)) it.bump = 300
        it.blockedMs += dt
        if (c.jam && it.blockedMs > JAM_MS) this.fault(tr('Stau auf {p0}: коробки упёрлись, а Band продолжает ехать', { p0: c.label }))
      } else it.blockedMs = 0
      it.pos = Math.max(it.pos, newPos)
      ahead = it
    }
    if (remove.length) this.items.set(c.id, list.filter(x => !remove.includes(x)))
  }

  /** Is the robot at the end of this conveyor locked by its switch? */
  locked(c: ConvDef): boolean {
    if (!c.takeLock) return false
    const b = this.def.buttons?.find(x => x.tag === c.takeLock)
    return b ? this.panel.signal({ ...b }) : false
  }

  /** A robot (outside our program) takes the box standing at the end of the conveyor. */
  private take(c: ConvDef, dt: number): void {
    const len = this.lengths.get(c.id)!
    const list = this.items.get(c.id)!
    const front = list.find(x => x.pos >= len - 0.01)
    if (!front || this.locked(c)) return
    front.waitMs += dt
    if (front.waitMs >= (c.takeMs ?? 1500)) {
      this.items.set(c.id, list.filter(x => x !== front))
      this.sunk.push({ conv: c.id, item: front, timeMs: this.timeMs })
    }
  }

  nextOf(plc: Plc, c: ConvDef): string | undefined {
    if (!c.next) return undefined
    if (typeof c.next === 'string') return c.next
    return plc.getOutput(c.next.sel) ? c.next.on : c.next.off
  }

  private atEnd(plc: Plc, c: ConvDef, it: Item, over: number): 'gone' | 'hold' {
    const next = this.nextOf(plc, c)
    if (next) {
      const target = this.items.get(next)!
      if (target.some(x => x.pos - x.len < over + GAP)) return 'hold'
      it.pos = Math.max(over, 0.01)
      it.blockedMs = 0
      target.push(it)
      return 'gone'
    }
    switch (c.end ?? 'hold') {
      case 'sink':
        this.sunk.push({ conv: c.id, item: it, timeMs: this.timeMs })
        return 'gone'
      case 'drop':
        this.dropped.push(it)
        this.fault(tr('{p0} упал с конца {p1}', { p0: it.kind === 'palette' ? 'Palette' : 'Karton', p1: c.label }))
        return 'gone'
      default:
        return 'hold'
    }
  }

  private feedSources(plc: Plc, dt: number): void {
    const srcs = this.def.sources ?? []
    srcs.forEach((s, i) => {
      if (s.max !== undefined && this.srcCount[i] >= s.max) return
      const c = this.conv(s.conv)
      if (s.onlyWhenRunning && this.running(plc, c) <= 0) {
        this.tryPlaceWaiting(s, i)
        return
      }
      this.srcClock[i] += dt
      if (this.srcClock[i] >= s.every) {
        this.srcClock[i] -= s.every
        this.waiting.set(s.conv, (this.waiting.get(s.conv) ?? 0) + 1)
      }
      this.tryPlaceWaiting(s, i)
    })
  }

  private tryPlaceWaiting(s: SourceDef, i: number): void {
    const w = this.waiting.get(s.conv) ?? 0
    if (!w) return
    const item = this.newItem(s.make?.(this.srcCount[i], this.rnd) ?? {})
    if (this.place(s.conv, item)) {
      this.waiting.set(s.conv, w - 1)
      this.srcCount[i]++
    } else this.nextId--
  }

  /** Signal of any output, for devices that need the PLC of the last step. */
  out(address: string): boolean {
    return this.lastPlc ? this.lastPlc.getOutput(address) : false
  }
}

export function motorTag(def: LineDef, c: ConvDef): string {
  void def
  return c.tag ?? `M_${c.id}`
}

function byAddress(a: IoPoint, b: IoPoint): number {
  const k = (s: string) => {
    const m = /%[IQ](\d+)\.(\d)/.exec(s)
    return m ? Number(m[1]) * 8 + Number(m[2]) : 9999
  }
  return k(a.address) - k(b.address) || a.address.localeCompare(b.address)
}
