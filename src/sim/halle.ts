// Devices of the whole hall (Zentrale Palettierung 270077, CSi): tracking of the cartons on the sorter,
// robot cells LINEx with pickpoints and endpoints, the transfer car on its rail, pallet destackers,
// Strema wrappers, the exit to the forklift. Pure TypeScript, the UI only draws the state.
import { tr } from '../i18n'
import type { Plc } from '../engine'
import type { Pt } from './geom'
import type { Device, Item, Line } from './line'
import type { IoPoint } from './plant'

export type Sig = { address: string; tag: string; label?: string }
const io = (s: Sig, label: string, kind: IoPoint['kind']): IoPoint => ({ address: s.address, tag: s.tag, label: s.label ?? label, kind })

function readWord(plc: Plc, address: string): number {
  try { return Number(plc.read(address)) } catch { return 0 }
}

/** Item standing at the end of a conveyor. */
export function atEnd(line: Line, conv: string, tol = 1): Item | undefined {
  const len = line.lengths.get(conv) ?? 0
  return line.items.get(conv)?.find(x => x.pos >= len - tol)
}

// ---------------------------------------------------------------- Tracking (identification at 2131 and the data at each pusher)

export interface TrackPoint {
  /** sorter segment; the pusher sits at its end */
  conv: string
  word: Sig
  /** pusher number on the HMI, like 2142 */
  num: string
}

export interface TrackingCfg {
  /** where the scanner reads the code */
  scanConv: string
  scanAt: number
  points: TrackPoint[]
  /** zone before the segment end in which the article is reported */
  zone?: number
}

export class Tracking implements Device {
  kind = 'tracking'
  id = 'tracking'
  inputs: IoPoint[]
  outputs: IoPoint[] = []
  /** last read: article or 0 = No-Read / NIO */
  last: number | null = null
  flash = 0
  reads = 0
  noReads = 0
  private seen = new Set<number>()
  constructor(public cfg: TrackingCfg) {
    this.inputs = cfg.points.map(p => ({ address: p.word.address, tag: p.word.tag, label: p.word.label ?? `Artikel vor Pusher ${p.num} (Int, 0 = keiner)`, kind: 'sensor' }))
  }
  reset() { this.last = null; this.flash = 0; this.reads = 0; this.noReads = 0; this.seen.clear() }
  writeInputs(plc: Plc, line: Line) {
    const zone = this.cfg.zone ?? 40
    for (const p of this.cfg.points) {
      const len = line.lengths.get(p.conv) ?? 0
      const it = line.items.get(p.conv)?.find(x => x.pos >= len - zone)
      plc.setInputWord(p.word.address, it && !it.nio ? it.article ?? 0 : 0)
    }
  }
  step(_plc: Plc, line: Line, dt: number) {
    this.flash = Math.max(0, this.flash - dt)
    const it = line.occupied(this.cfg.scanConv, this.cfg.scanAt)
    if (it && !this.seen.has(it.id)) {
      this.seen.add(it.id)
      if (this.seen.size > 200) this.seen = new Set([...this.seen].slice(-100))
      this.last = it.nio ? 0 : it.article ?? 0
      this.flash = 200
      this.reads++
      if (it.nio) this.noReads++
    }
  }
}

// ---------------------------------------------------------------- Roboterzelle LINEx (outside our program)

export interface ZelleLane {
  /** pickpoint conveyor, the robot takes the carton at its end */
  pick: string
  /** endpoint conveyor with the pallet */
  pal: string
  article: number
  ptype: string
  voll: Sig
  belegt: Sig
}

export interface ZelleCfg {
  id: string
  name: string
  base: Pt
  lanes: ZelleLane[]
  /** cartons per pallet */
  cap: number
}

export type ZellePhase = 'idle' | 'grab' | 'place' | 'back'

export class Zelle implements Device {
  kind = 'zelle'
  id: string
  inputs: IoPoint[]
  outputs: IoPoint[] = []
  phase: ZellePhase = 'idle'
  lane = 0
  t = 0
  holding: Item | null = null
  placed = 0
  static T = { grab: 600, place: 750, back: 450 }
  private turn = 0
  constructor(public cfg: ZelleCfg) {
    this.id = cfg.id
    this.inputs = cfg.lanes.flatMap(l => [
      io(l.voll, `Palette ${l.pal} voll (${cfg.name} ruft den Transferwagen)`, 'sensor'),
      io(l.belegt, `Palette auf Endpunkt ${l.pal}`, 'sensor')
    ])
  }
  reset() { this.phase = 'idle'; this.lane = 0; this.t = 0; this.holding = null; this.placed = 0; this.turn = 0 }
  pallet(line: Line, k: number) { return atEnd(line, this.cfg.lanes[k].pal) }
  writeInputs(plc: Plc, line: Line) {
    this.cfg.lanes.forEach((l, k) => {
      const p = this.pallet(line, k)
      plc.setInput(l.voll.address, Boolean(p && (p.load ?? 0) >= this.cfg.cap))
      plc.setInput(l.belegt.address, Boolean(p))
    })
  }
  step(plc: Plc, line: Line, dt: number) {
    const n = this.cfg.lanes.length
    if (this.phase === 'idle') {
      for (let i = 0; i < n; i++) {
        const k = (this.turn + i) % n
        const l = this.cfg.lanes[k]
        const box = atEnd(line, l.pick, 14)
        const p = this.pallet(line, k)
        if (box && p && (p.load ?? 0) < this.cfg.cap && line.running(plc, line.conv(l.pick)) === 0) {
          this.phase = 'grab'
          this.lane = k
          this.t = 0
          this.turn = k + 1
          break
        }
      }
      return
    }
    const l = this.cfg.lanes[this.lane]
    this.t += dt
    if (this.phase === 'grab' && line.running(plc, line.conv(l.pick)) !== 0) {
      line.fault(tr('{p0}: Band {p1} поехал, пока робот брал коробку', { p0: this.cfg.name, p1: l.pick }))
      this.phase = 'idle'
      return
    }
    if (this.t < Zelle.T[this.phase]) return
    this.t = 0
    if (this.phase === 'grab') {
      const box = atEnd(line, l.pick, 14)
      if (!box) { this.phase = 'idle'; return }
      line.items.set(l.pick, line.items.get(l.pick)!.filter(x => x !== box))
      if (box.nio) line.fault(tr('Pickpoint {p0}: NIO-Karton дошёл до робота, его надо было ausschleusen', { p0: l.pick }))
      else if (box.article !== l.article) line.fault(tr('Falscher Artikel auf Pickpoint {p0}: пришёл Art. {p1}, назначен Art. {p2}', { p0: l.pick, p1: box.article, p2: l.article }))
      this.holding = box
      this.phase = 'place'
    } else if (this.phase === 'place') {
      const p = this.pallet(line, this.lane)
      if (!p) {
        line.fault(tr('{p0}: Palette {p1} уехала, коробку некуда положить', { p0: this.cfg.name, p1: l.pal }))
        this.holding = null
        this.phase = 'idle'
        return
      }
      p.load = (p.load ?? 0) + 1
      this.holding = null
      this.placed++
      this.phase = 'back'
    } else this.phase = 'idle'
  }
}

// ---------------------------------------------------------------- Transferwagen (TC 5111 with 5112 leer and 5113 voll)

export interface TcStation {
  /** number on the HMI, the PLC writes it into TC_Ziel */
  num: number
  x: number
  conv: string
  /** quelle = Entstapler output, ziel = robot endpoint, wickler = to the wrapper */
  kind: 'quelle' | 'ziel' | 'wickler'
  ptype?: string
}

export interface TransferwagenCfg {
  y: number
  x0: number
  x1: number
  stations: TcStation[]
  ziel: Sig
  fahren: Sig
  aufnehmen: Sig
  abgeben: Sig
  inPos: Sig
  pos: Sig
  leer: Sig
  voll: Sig
  bereit: Sig
  speed?: number
  transferMs?: number
}

export class Transferwagen implements Device {
  kind = 'transferwagen'
  id = 'tc'
  inputs: IoPoint[]
  outputs: IoPoint[]
  x = 0
  leer: Item | null = null
  voll: Item | null = null
  busy = 0
  op: 'auf' | 'ab' | null = null
  moving = false
  trips = 0
  private prevAuf = false
  private prevAb = false
  constructor(public cfg: TransferwagenCfg) {
    this.inputs = [
      io(cfg.inPos, 'Transferwagen steht am Ziel', 'sensor'),
      { address: cfg.pos.address, tag: cfg.pos.tag, label: cfg.pos.label ?? 'Transferwagen Position: Nummer der Station oder 0 (Int)', kind: 'sensor' },
      io(cfg.leer, 'Rollenbahn 5112 belegt (Leerpalette auf dem Wagen)', 'sensor'),
      io(cfg.voll, 'Rollenbahn 5113 belegt (volle Palette auf dem Wagen)', 'sensor'),
      io(cfg.bereit, 'Transferwagen bereit (keine Übergabe)', 'sensor')
    ]
    this.outputs = [
      { address: cfg.ziel.address, tag: cfg.ziel.tag, label: cfg.ziel.label ?? 'Transferwagen Ziel: Nummer der Station (Int)', kind: 'aktor' },
      io(cfg.fahren, 'Transferwagen fahren zum Ziel', 'aktor'),
      io(cfg.aufnehmen, 'Palette aufnehmen (Flanke)', 'aktor'),
      io(cfg.abgeben, 'Palette abgeben (Flanke)', 'aktor')
    ]
  }
  reset() {
    this.x = this.cfg.stations[0]?.x ?? this.cfg.x0
    this.leer = null; this.voll = null; this.busy = 0; this.op = null; this.moving = false; this.trips = 0
    this.prevAuf = false; this.prevAb = false
  }
  station(): TcStation | undefined {
    return this.moving ? undefined : this.cfg.stations.find(s => Math.abs(s.x - this.x) < 0.5)
  }
  writeInputs(plc: Plc) {
    const st = this.station()
    plc.setInput(this.cfg.inPos.address, Boolean(st && st.num === this.lastZiel))
    plc.setInputWord(this.cfg.pos.address, st?.num ?? 0)
    plc.setInput(this.cfg.leer.address, Boolean(this.leer))
    plc.setInput(this.cfg.voll.address, Boolean(this.voll))
    plc.setInput(this.cfg.bereit.address, this.busy === 0)
  }
  lastZiel = 0
  step(plc: Plc, line: Line, dt: number) {
    const ziel = readWord(plc, this.cfg.ziel.address)
    this.lastZiel = ziel
    const fahren = plc.getOutput(this.cfg.fahren.address)
    const auf = plc.getOutput(this.cfg.aufnehmen.address)
    const ab = plc.getOutput(this.cfg.abgeben.address)
    this.moving = false
    if (fahren) {
      const st = this.cfg.stations.find(s => s.num === ziel)
      if (this.busy > 0) line.fault(tr('Transferwagen: Fahrbefehl во время Übergabe, палета упала бы'))
      else if (!st) line.fault(tr('Transferwagen: Ziel {p0} не существует', { p0: ziel }))
      else if (Math.abs(st.x - this.x) >= 0.5) {
        const v = ((this.cfg.speed ?? 700) * dt) / 1000
        const d = st.x - this.x
        this.x = Math.abs(d) <= v ? st.x : this.x + Math.sign(d) * v
        this.moving = this.x !== st.x
        if (!this.moving) this.trips++
      }
    }
    if (auf && !this.prevAuf) this.begin(line, 'auf')
    if (ab && !this.prevAb) this.begin(line, 'ab')
    this.prevAuf = auf
    this.prevAb = ab
    if (this.busy > 0) {
      this.busy -= dt
      if (this.busy <= 0) { this.busy = 0; this.finish(line) }
    }
  }
  private begin(line: Line, op: 'auf' | 'ab') {
    if (this.busy > 0) return
    if (!this.station()) { line.fault(tr('Transferwagen: {p0} между станциями', { p0: op === 'auf' ? 'Aufnehmen' : 'Abgeben' })); return }
    this.op = op
    this.busy = this.cfg.transferMs ?? 900
  }
  private finish(line: Line) {
    const st = this.station()
    const op = this.op
    this.op = null
    if (!st) return
    if (op === 'auf') {
      if (st.kind === 'wickler') { line.fault(tr('Transferwagen: со Strema {p0} ничего не забирают', { p0: st.num })); return }
      const it = atEnd(line, st.conv)
      if (!it) { line.fault(tr('Transferwagen: на {p0} нет палеты', { p0: st.num })); return }
      const full = (it.load ?? 0) > 0
      if (full ? this.voll : this.leer) { line.fault(tr('Transferwagen: {p0} уже занята', { p0: full ? '5113' : '5112' })); return }
      line.items.set(st.conv, line.items.get(st.conv)!.filter(x => x !== it))
      if (full) this.voll = it
      else this.leer = it
      return
    }
    if (st.kind === 'quelle') { line.fault(tr('Transferwagen: на Entstapler {p0} палеты не сдают', { p0: st.num })); return }
    const it = st.kind === 'ziel' ? this.leer : this.voll ?? this.leer
    if (!it) { line.fault(tr('Transferwagen: нечего abgeben на {p0}', { p0: st.num })); return }
    const len = line.lengths.get(st.conv) ?? 0
    if ((line.items.get(st.conv) ?? []).some(x => x.pos - x.len < it.len + 6 || len < it.len)) {
      line.fault(tr('Transferwagen: место {p0} занято, палета не встала', { p0: st.num }))
      return
    }
    if (st.kind === 'ziel' && st.ptype && it.ptype !== st.ptype) line.fault(tr('Falscher Palettentyp auf {p0}: нужна {p1}, пришла {p2}', { p0: st.num, p1: st.ptype, p2: it.ptype }))
    if (!line.place(st.conv, it)) return
    if (it === this.leer) this.leer = null
    else this.voll = null
  }
}

// ---------------------------------------------------------------- Entstapler (5013, 5023, 5033, 5043)

export interface EntstaplerCfg {
  id: string
  num: string
  /** conveyor after the destacker, its end is the TC pickup station */
  conv: string
  ptype: string
  at: Pt
  vereinzeln: Sig
  leer: Sig
  stack?: number
}

export class Entstapler implements Device {
  kind = 'entstapler'
  id: string
  inputs: IoPoint[]
  outputs: IoPoint[]
  stack = 0
  busy = 0
  refill = 0
  given = 0
  private prev = false
  constructor(public cfg: EntstaplerCfg) {
    this.id = cfg.id
    this.inputs = [io(cfg.leer, `Entstapler ${cfg.num} leer (Stapel ${cfg.ptype} nachfüllen)`, 'sensor')]
    this.outputs = [io(cfg.vereinzeln, `Entstapler ${cfg.num}: eine Palette vereinzeln (Flanke)`, 'aktor')]
  }
  reset() { this.stack = this.cfg.stack ?? 12; this.busy = 0; this.refill = 0; this.given = 0; this.prev = false }
  writeInputs(plc: Plc) { plc.setInput(this.cfg.leer.address, this.stack === 0) }
  step(plc: Plc, line: Line, dt: number) {
    const v = plc.getOutput(this.cfg.vereinzeln.address)
    if (v && !this.prev && this.busy === 0 && this.stack > 0) {
      if ((line.items.get(this.cfg.conv) ?? []).some(x => x.pos - x.len < 90)) line.fault(tr('Entstapler {p0}: место на {p1} занято', { p0: this.cfg.num, p1: this.cfg.conv }))
      else this.busy = 1300
    }
    this.prev = v
    if (this.busy > 0) {
      this.busy -= dt
      if (this.busy <= 0) {
        this.busy = 0
        if (line.place(this.cfg.conv, line.newItem({ kind: 'palette', len: 80, ptype: this.cfg.ptype }))) {
          this.stack--
          this.given++
          if (this.stack === 0) this.refill = 15000
        }
      }
    }
    if (this.refill > 0) {
      this.refill -= dt
      if (this.refill <= 0) { this.refill = 0; this.stack = this.cfg.stack ?? 12 }
    }
  }
}

// ---------------------------------------------------------------- Wickler (Strema 7100, 7200)

export interface WicklerCfg {
  id: string
  num: string
  conv: string
  at: number
  start: Sig
  bereit: Sig
  fertig: Sig
  ms?: number
}

export class Wickler implements Device {
  kind = 'wickler'
  id: string
  inputs: IoPoint[]
  outputs: IoPoint[]
  busy = 0
  turns = 0
  wrapped = 0
  private prev = false
  private target: Item | null = null
  constructor(public cfg: WicklerCfg) {
    this.id = cfg.id
    this.inputs = [io(cfg.bereit, `Wickler ${cfg.num} bereit`, 'sensor'), io(cfg.fertig, `Wickler ${cfg.num} fertig (Palette gewickelt)`, 'sensor')]
    this.outputs = [io(cfg.start, `Wickler ${cfg.num} Start (Flanke)`, 'aktor')]
  }
  reset() { this.busy = 0; this.turns = 0; this.wrapped = 0; this.prev = false; this.target = null }
  writeInputs(plc: Plc, line: Line) {
    const under = line.occupied(this.cfg.conv, this.cfg.at)
    plc.setInput(this.cfg.bereit.address, this.busy === 0)
    plc.setInput(this.cfg.fertig.address, this.busy === 0 && Boolean(under?.wrap))
  }
  step(plc: Plc, line: Line, dt: number) {
    const s = plc.getOutput(this.cfg.start.address)
    const under = line.occupied(this.cfg.conv, this.cfg.at)
    if (s && !this.prev && this.busy === 0) {
      if (!under) line.fault(tr('Wickler {p0}: Start без палеты', { p0: this.cfg.num }))
      else if (!under.wrap) { this.busy = this.cfg.ms ?? 4000; this.target = under }
    }
    this.prev = s
    if (this.busy > 0) {
      this.turns += dt / 600
      if (line.running(plc, line.conv(this.cfg.conv)) !== 0) {
        line.fault(tr('Wickler {p0}: Band поехал во время wickeln, плёнка порвалась', { p0: this.cfg.num }))
        this.busy = 0
        this.target = null
        return
      }
      this.busy -= dt
      if (this.busy <= 0) {
        this.busy = 0
        if (this.target) { this.target.wrap = true; this.wrapped++ }
        this.target = null
      }
    }
  }
}

// ---------------------------------------------------------------- Ausgang zum Stapler, Handplätze, Quittieren

export interface AusgangCfg {
  /** last conveyor before the forklift */
  conv: string
  nio: string
  quit: string
}

export class Ausgang implements Device {
  kind = 'ausgang'
  id = 'ausgang'
  inputs: IoPoint[] = []
  outputs: IoPoint[] = []
  good = 0
  bad = 0
  nio = 0
  private seen = 0
  constructor(public cfg: AusgangCfg) {}
  reset() { this.good = 0; this.bad = 0; this.nio = 0; this.seen = 0 }
  writeInputs() {}
  step(_plc: Plc, line: Line) {
    for (; this.seen < line.sunk.length; this.seen++) {
      const { conv, item } = line.sunk[this.seen]
      if (conv === this.cfg.nio && item.kind === 'palette') this.nio++
      if (conv !== this.cfg.conv) continue
      const why = !(item.load ?? 0) ? tr('пустая') : !item.wrap ? tr('не обмотана плёнкой') : item.label !== 'ok' ? tr('без этикетки Logopak') : ''
      if (why) { this.bad++; line.fault(tr('Stapler 5307: палета {p0}', { p0: why })) } else this.good++
    }
    // Quittieren on the operator panel clears the fault list, like reset on the HMI
    if (line.panel.isPressed(this.cfg.quit)) line.faults = []
  }
}
