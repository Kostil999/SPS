// The CPU. One scan cycle (Zyklus):
//   1. copy the input terminals into the process image of inputs (PAE / PII)
//   2. run OB1 network by network, top to bottom
//   3. copy the process image of outputs (PAA / PIQ) to the output terminals
// Time is simulated: every cycle moves the clock by cycleMs, so pause and single steps are exact.
import { formatAddress, parseAddress } from './address'
import type { Block, Elem, Flow, Network, Operand, Out } from './ir'
import { Memory, wrapInt } from './memory'
import { type InstanceType, type Project } from './project'
import { INSTANCE_FIELDS, Symbols, layoutDb } from './symbols'
import { type DataType, type MemRef, type Ref, type Value, PlcError } from './types'

export type Mode = 'STOP' | 'RUN'

export interface CompileError {
  /** Block, network and element where the error is, for highlighting */
  block?: string
  network?: string
  elem?: string
  message: string
}

export interface DiagEntry {
  cycle: number
  timeMs: number
  message: string
}

type InstState = Record<string, Value> & { _run?: boolean; _start?: number; _prevIn?: boolean; _prevCd?: boolean }

const MAX_STEPS = 200000
const MAX_CALL_DEPTH = 16

export class Plc {
  project: Project
  syms: Symbols
  mem = new Memory()
  /** Input terminals: the machine writes here */
  inputs = new Uint8Array(64)
  /** Output terminals: the machine reads here */
  outputs = new Uint8Array(64)
  inst = new Map<string, InstState>()
  mode: Mode = 'STOP'
  cycleMs = 20
  timeMs = 0
  cycles = 0
  /** Power flow of every element in the last cycle (online view) */
  flow = new Map<string, Flow>()
  /** Errors found when the program was loaded. With errors the CPU does not go to RUN. */
  errors: CompileError[] = []
  /** Diagnostic buffer: why the CPU stopped and other events */
  diag: DiagEntry[] = []
  private firstCycle = true
  private steps = 0

  constructor(project: Project) {
    this.project = project
    this.syms = new Symbols({ tags: [], dbs: [], instances: [], blocks: [] })
    this.load(project)
  }

  /** Loads a program (Laden in Gerät). The CPU goes to STOP, memory is reset to the initial values. */
  load(project: Project): CompileError[] {
    this.project = project
    this.mode = 'STOP'
    this.errors = []
    this.diag = []
    this.mem = new Memory()
    this.inst.clear()
    this.flow.clear()
    this.outputs.fill(0)
    this.cycles = 0
    this.timeMs = 0
    this.firstCycle = true
    try {
      this.syms = new Symbols(project)
    } catch (e) {
      this.errors.push({ message: msg(e) })
      return this.errors
    }
    for (const db of project.dbs) {
      if (this.mem.DB.has(db.number)) { this.errors.push({ message: `Номер DB${db.number} занят дважды` }); continue }
      const { size, fields } = layoutDb(db)
      this.mem.DB.set(db.number, new Uint8Array(size))
      for (const f of db.fields) {
        if (f.initial !== undefined) this.mem.write(fields.get(f.name.toLowerCase())!, f.initial)
      }
    }
    for (const i of project.instances) this.inst.set(i.name.toLowerCase(), freshInstance(i.type))
    if (!project.blocks.some(b => b.kind === 'OB' && b.number === 1)) {
      this.errors.push({ message: 'В программе нет OB1 (Main): CPU нечего выполнять' })
    }
    for (const b of project.blocks) this.checkBlock(b)
    return this.errors
  }

  /** STOP -> RUN. Returns false if the program has errors. */
  start(): boolean {
    if (this.errors.length) return false
    this.mode = 'RUN'
    this.firstCycle = true
    return true
  }

  stop(reason?: string): void {
    this.mode = 'STOP'
    this.outputs.fill(0)
    this.mem.Q.fill(0)
    if (reason) this.diag.unshift({ cycle: this.cycles, timeMs: this.timeMs, message: reason })
  }

  /** One full scan cycle. In STOP the clock still runs, outputs stay off. */
  scan(): void {
    if (this.mode !== 'RUN') {
      this.timeMs += this.cycleMs
      return
    }
    this.mem.I.set(this.inputs.subarray(0, this.mem.I.length))
    this.flow.clear()
    this.steps = 0
    try {
      if (this.firstCycle) {
        const ob100 = this.project.blocks.find(b => b.kind === 'OB' && b.number === 100)
        if (ob100) this.runBlock(ob100, 0)
        this.firstCycle = false
      }
      const ob1 = this.project.blocks.find(b => b.kind === 'OB' && b.number === 1)!
      this.runBlock(ob1, 0)
    } catch (e) {
      this.stop(msg(e))
      return
    }
    this.outputs.set(this.mem.Q)
    this.cycles++
    this.timeMs += this.cycleMs
  }

  // ---------- access for the machine and the online view ----------

  /** Sets an input terminal, for example setInput('%I0.0', true). */
  setInput(address: string, v: boolean): void {
    const r = mustBit(address, 'I')
    if (v) this.inputs[r.byte] |= 1 << r.bit!
    else this.inputs[r.byte] &= ~(1 << r.bit!)
  }

  getInput(address: string): boolean {
    const r = mustBit(address, 'I')
    return ((this.inputs[r.byte] >> r.bit!) & 1) === 1
  }

  /** Reads an output terminal, for example getOutput('%Q0.0'). */
  getOutput(address: string): boolean {
    const r = mustBit(address, 'Q')
    return ((this.outputs[r.byte] >> r.bit!) & 1) === 1
  }

  /** Reads any operand from the CPU memory (watch table / Beobachten). */
  read(op: Operand): Value {
    return this.get(this.syms.resolve(op))
  }

  /** Writes an operand (Steuern). */
  write(op: Operand, v: Value): void {
    this.put(this.syms.resolve(op), v)
  }

  typeOf(op: Operand): DataType {
    return this.syms.resolve(op).type
  }

  // ---------- check before RUN ----------

  private checkBlock(b: Block): void {
    for (const n of b.networks) {
      const where = { block: b.name, network: n.id }
      const need = (id: string, op: Operand | undefined, types: DataType[] | 'num' | 'any', write = false) => {
        if (op === undefined) return
        try {
          const r = this.syms.resolve(op)
          if (write && r.kind === 'const') throw new PlcError(`В константу ${op} нельзя записать`)
          if (write && r.kind === 'mem' && r.area === 'I') throw new PlcError(`${op} это вход: программа его только читает. Для записи нужен выход %Q или меркер %M`)
          if (write && r.kind === 'inst') throw new PlcError(`${op}: выходы таймера и счётчика пишет сам блок`)
          if (types === 'num') {
            if (r.type === 'Bool') throw new PlcError(`${op} это бит (Bool), а здесь нужно число`)
          } else if (types !== 'any' && !types.includes(r.type) && !(r.kind === 'const' && fitsConst(r.type, types))) {
            throw new PlcError(`${op} имеет тип ${r.type}, а здесь нужен ${types.join(' или ')}`)
          }
        } catch (e) {
          this.errors.push({ ...where, elem: id, message: msg(e) })
        }
      }
      const needInst = (id: string, name: string, types: InstanceType[]) => {
        const i = this.syms.instance(name)
        if (!i) this.errors.push({ ...where, elem: id, message: `Экземпляр "${name}" не объявлен. Для таймера нужен свой экземпляр (IEC_TIMER)` })
        else if (!types.includes(i.type)) this.errors.push({ ...where, elem: id, message: `"${name}" это ${i.type}, а блок ждёт ${types.join(' или ')}` })
      }
      const walk = (e: Elem) => {
        switch (e.k) {
          case 'NO': case 'NC': need(e.id, e.op, ['Bool']); break
          case 'P': case 'N': need(e.id, e.op, ['Bool']); need(e.id, e.mem, ['Bool'], true); break
          case 'NOT': break
          case 'CMP': need(e.id, e.a, 'num'); need(e.id, e.b, 'num'); break
          case 'TON': case 'TOF': case 'TP':
            needInst(e.id, e.inst, [e.k]); need(e.id, e.pt, ['Time']); need(e.id, e.et, ['Time', 'DInt'], true); break
          case 'CTU':
            needInst(e.id, e.inst, ['CTU', 'CTUD']); need(e.id, e.pv, ['Int', 'DInt']); need(e.id, e.r, ['Bool']); need(e.id, e.cv, ['Int', 'DInt', 'Word'], true); break
          case 'CTD':
            needInst(e.id, e.inst, ['CTD', 'CTUD']); need(e.id, e.pv, ['Int', 'DInt']); need(e.id, e.ld, ['Bool']); need(e.id, e.cv, ['Int', 'DInt', 'Word'], true); break
          case 'SER': e.items.forEach(walk); break
          case 'PAR':
            if (e.branches.length === 0) this.errors.push({ ...where, elem: e.id, message: 'Пустое ответвление' })
            e.branches.forEach(walk); break
        }
      }
      walk(n.logic)
      for (const o of n.outputs) {
        switch (o.k) {
          case 'COIL': case 'NCOIL': case 'S': case 'R': need(o.id, o.op, ['Bool'], true); break
          case 'MOVE': need(o.id, o.in, 'any'); need(o.id, o.out, 'any', true); break
          case 'MATH': need(o.id, o.a, 'num'); need(o.id, o.b, 'num'); need(o.id, o.out, 'num', true); break
          case 'CALL':
            if (!this.project.blocks.some(x => x.name.toLowerCase() === o.block.toLowerCase())) {
              this.errors.push({ ...where, elem: o.id, message: `Блок "${o.block}" не найден` })
            }
            break
        }
      }
      if (n.outputs.length === 0) this.errors.push({ ...where, message: 'Сеть без выхода: в конце ступени нужна катушка или блок' })
    }
  }

  // ---------- execution ----------

  private runBlock(b: Block, depth: number): void {
    if (depth > MAX_CALL_DEPTH) throw new PlcError(`Слишком глубокая вложенность вызовов (${b.name}). CPU ушёл в STOP`)
    for (const n of b.networks) this.runNetwork(n, depth)
  }

  private runNetwork(n: Network, depth: number): void {
    const power = this.evalElem(n.logic, true)
    for (const o of n.outputs) this.runOut(o, power, depth)
    this.flow.set(n.id, { in: true, out: power })
  }

  private tick(): void {
    if (++this.steps > MAX_STEPS) throw new PlcError('Превышено время цикла (Zykluszeitüberwachung). CPU ушёл в STOP')
  }

  private evalElem(e: Elem, pin: boolean): boolean {
    this.tick()
    let out: boolean
    switch (e.k) {
      case 'NO': out = pin && this.bit(e.op); break
      case 'NC': out = pin && !this.bit(e.op); break
      case 'P': case 'N': {
        const now = this.bit(e.op)
        const was = this.bit(e.mem)
        this.put(this.syms.resolve(e.mem), now)
        out = pin && (e.k === 'P' ? now && !was : !now && was)
        break
      }
      case 'NOT': out = !pin; break
      case 'CMP': out = pin && compare(e.cmp, this.num(e.a), this.num(e.b)); break
      case 'TON': case 'TOF': case 'TP': {
        const st = this.instState(e.inst)
        st.PT = this.num(e.pt)
        timer(e.k, st, pin, this.timeMs)
        if (e.et) this.put(this.syms.resolve(e.et), st.ET)
        out = st.Q as boolean
        break
      }
      case 'CTU': {
        const st = this.instState(e.inst)
        st.PV = this.num(e.pv)
        st.R = e.r ? this.bit(e.r) : false
        if (st.R) st.CV = 0
        else if (pin && !st._prevIn) st.CV = Math.min(32767, (st.CV as number) + 1)
        st._prevIn = pin
        st.CU = pin
        st.Q = (st.CV as number) >= (st.PV as number)
        if ('QU' in st) st.QU = st.Q
        if (e.cv) this.put(this.syms.resolve(e.cv), st.CV)
        out = st.Q as boolean
        break
      }
      case 'CTD': {
        const st = this.instState(e.inst)
        st.PV = this.num(e.pv)
        st.LD = e.ld ? this.bit(e.ld) : false
        if (st.LD) st.CV = st.PV
        else if (pin && !st._prevCd) st.CV = Math.max(-32768, (st.CV as number) - 1)
        st._prevCd = pin
        st.CD = pin
        const q = (st.CV as number) <= 0
        if ('QD' in st) st.QD = q
        else st.Q = q
        if (e.cv) this.put(this.syms.resolve(e.cv), st.CV)
        out = q
        break
      }
      case 'SER': {
        let p = pin
        for (const it of e.items) p = this.evalElem(it, p)
        out = p
        break
      }
      case 'PAR': {
        let any = false
        for (const br of e.branches) any = this.evalElem(br, pin) || any
        out = any
        break
      }
    }
    this.flow.set(e.id, { in: pin, out })
    return out
  }

  private runOut(o: Out, pin: boolean, depth: number): void {
    this.tick()
    let out = pin
    switch (o.k) {
      case 'COIL': this.put(this.syms.resolve(o.op), pin); break
      case 'NCOIL': this.put(this.syms.resolve(o.op), !pin); break
      case 'S': if (pin) this.put(this.syms.resolve(o.op), true); break
      case 'R': if (pin) this.put(this.syms.resolve(o.op), false); break
      case 'MOVE':
        if (pin) this.put(this.syms.resolve(o.out), this.get(this.syms.resolve(o.in)))
        break
      case 'MATH':
        if (pin) {
          const a = this.num(o.a)
          const b = this.num(o.b)
          const dst = this.syms.resolve(o.out)
          const real = dst.type === 'Real'
          let r: number
          switch (o.fn) {
            case 'ADD': r = a + b; break
            case 'SUB': r = a - b; break
            case 'MUL': r = a * b; break
            case 'DIV':
              if (b === 0) { out = false; r = NaN; break }
              r = real ? a / b : Math.trunc(a / b); break
            case 'MOD':
              if (b === 0) { out = false; r = NaN; break }
              r = a % b; break
          }
          // DIV by zero: ENO = 0, the result is not written, as on the CPU
          if (!Number.isNaN(r)) this.put(dst, r)
        }
        break
      case 'CALL':
        if (pin) {
          const b = this.project.blocks.find(x => x.name.toLowerCase() === o.block.toLowerCase())!
          this.runBlock(b, depth + 1)
        }
        break
    }
    this.flow.set(o.id, { in: pin, out })
  }

  private instState(name: string): InstState {
    const st = this.inst.get(name.replace(/^"(.*)"$/, '$1').toLowerCase())
    if (!st) throw new PlcError(`Экземпляр "${name}" не найден`)
    return st
  }

  private bit(op: Operand): boolean {
    return Boolean(this.get(this.syms.resolve(op)))
  }

  private num(op: Operand): number {
    return Number(this.get(this.syms.resolve(op)))
  }

  private get(r: Ref): Value {
    if (r.kind === 'const') return r.value
    if (r.kind === 'inst') return this.instState(r.name)[r.field]
    this.mem.check(r)
    return this.mem.read(r)
  }

  private put(r: Ref, v: Value): void {
    if (r.kind !== 'mem') throw new PlcError('Запись возможна только в память CPU')
    this.mem.check(r)
    if (r.type === 'Bool') v = Boolean(v)
    else if (typeof v === 'boolean') v = v ? 1 : 0
    else if (r.type === 'Int') v = wrapInt(v, 16)
    else if (r.type === 'DInt' || r.type === 'Time') v = wrapInt(v, 32)
    this.mem.write(r, v)
  }
}

function freshInstance(type: InstanceType): InstState {
  const st: InstState = {}
  for (const [k, t] of Object.entries(INSTANCE_FIELDS[type])) st[k] = t === 'Bool' ? false : 0
  return st
}

/** IEC timers on simulated time. */
export function timer(kind: 'TON' | 'TOF' | 'TP', st: InstState, inp: boolean, now: number): void {
  const pt = st.PT as number
  const rising = inp && !st._prevIn
  const falling = !inp && st._prevIn
  st._prevIn = inp
  st.IN = inp
  if (kind === 'TON') {
    if (!inp) { st._run = false; st.ET = 0; st.Q = false; return }
    if (rising || !st._run) { st._run = true; st._start = now }
    st.ET = Math.min(pt, now - st._start!)
    st.Q = st.ET >= pt
    return
  }
  if (kind === 'TOF') {
    if (inp) { st._run = false; st.ET = 0; st.Q = true; return }
    if (falling) { st._run = true; st._start = now }
    if (st._run) {
      st.ET = Math.min(pt, now - st._start!)
      if (st.ET >= pt) { st._run = false; st.Q = false } else st.Q = true
    }
    return
  }
  // TP: a pulse of fixed length, the input cannot shorten or restart it
  if (rising && !st._run && !st.Q) { st._run = true; st._start = now }
  if (st._run) {
    st.ET = Math.min(pt, now - st._start!)
    st.Q = st.ET < pt
    if (!st.Q) st._run = false
  } else {
    st.Q = false
    if (!inp) st.ET = 0
  }
}

function compare(op: string, a: number, b: number): boolean {
  switch (op) {
    case '==': return a === b
    case '<>': return a !== b
    case '>': return a > b
    case '<': return a < b
    case '>=': return a >= b
    default: return a <= b
  }
}

function fitsConst(t: DataType, types: DataType[]): boolean {
  const ints: DataType[] = ['Int', 'DInt', 'Word', 'DWord', 'Byte', 'Real']
  return ints.includes(t) && types.some(x => ints.includes(x))
}

function mustBit(address: string, area: 'I' | 'Q'): MemRef {
  const r = parseAddress(address)
  if (!r || r.area !== area || r.type !== 'Bool') throw new PlcError(`Ожидался бит %${area}, а пришло ${address}`)
  if (r.byte >= 64) throw new PlcError(`${formatAddress(r)} за пределами клемм`)
  return r
}

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))
