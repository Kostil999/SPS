// The CPU. One scan cycle (Zyklus):
//   1. copy the input terminals into the process image of inputs (PAE / PII)
//   2. run OB1 network by network, top to bottom
//   3. copy the process image of outputs (PAA / PIQ) to the output terminals
// Time is simulated: every cycle moves the clock by cycleMs, so pause and single steps are exact.
import { tr } from '../i18n'
import { formatAddress, parseAddress } from './address'
import type { Block, Elem, Flow, Network, Operand, Out } from './ir'
import { Memory, wrapInt } from './memory'
import { type InstanceType, type Project } from './project'
import { INSTANCE_FIELDS, Symbols, layoutDb } from './symbols'
import { type DataType, type MemRef, type Ref, type Value, PlcError } from './types'
import { type Expr, type Stmt, type Target, parseScl, walkOperands } from './scl'

export type Mode = 'STOP' | 'RUN'

export interface CompileError {
  /** Block, network and element where the error is, for highlighting */
  block?: string
  network?: string
  elem?: string
  /** SCL line */
  line?: number
  message: string
}

export interface DiagEntry {
  cycle: number
  timeMs: number
  message: string
}

export type InstState = Record<string, Value> & { _run?: boolean; _start?: number; _prevIn?: boolean }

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
  /** SCL online view: per block, lines that ran in the last cycle and the value written there */
  sclTrace = new Map<string, Map<number, string>>()
  private scl = new Map<string, Stmt[]>()
  private locals = new Map<string, Value>()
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
    this.locals.clear()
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
      if (this.mem.DB.has(db.number)) { this.errors.push({ message: tr('Номер DB{p0} занят дважды', { p0: db.number }) }); continue }
      const { size, fields } = layoutDb(db)
      this.mem.DB.set(db.number, new Uint8Array(size))
      for (const f of db.fields) {
        if (f.initial !== undefined) this.mem.write(fields.get(f.name.toLowerCase())!, f.initial)
      }
    }
    for (const i of project.instances) this.inst.set(i.name.toLowerCase(), freshInstance(i.type))
    if (!project.blocks.some(b => b.kind === 'OB' && b.number === 1)) {
      this.errors.push({ message: tr('В программе нет OB1 (Main): CPU нечего выполнять') })
    }
    this.scl.clear()
    for (const b of project.blocks) {
      if (b.lang === 'SCL') this.checkScl(b)
      else this.checkBlock(b)
    }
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
    this.sclTrace.clear()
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

  /** Sets an input word (an Int from a device, for example a pallet type): setInputWord('%IW4', 3). */
  setInputWord(address: string, v: number): void {
    const r = parseAddress(address)
    if (!r || r.area !== 'I' || r.type === 'Bool') throw new PlcError(tr('{p0}: нужно входное слово', { p0: address }))
    const x = v & 0xffff
    this.inputs[r.byte] = x >> 8
    this.inputs[r.byte + 1] = x & 0xff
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
          if (write && r.kind === 'const') throw new PlcError(tr('В константу {p0} нельзя записать', { p0: op }))
          if (write && r.kind === 'mem' && r.area === 'I') throw new PlcError(tr('{p0} это вход: программа его только читает. Для записи нужен выход %Q или меркер %M', { p0: op }))
          if (write && r.kind === 'inst') throw new PlcError(tr('{p0}: выходы таймера и счётчика пишет сам блок', { p0: op }))
          if (types === 'num') {
            if (r.type === 'Bool') throw new PlcError(tr('{p0} это бит (Bool), а здесь нужно число', { p0: op }))
          } else if (types !== 'any' && !types.includes(r.type) && !(r.kind === 'const' && fitsConst(r.type, types))) {
            throw new PlcError(tr('{p0} имеет тип {p1}, а здесь нужен {p2}', { p0: op, p1: r.type, p2: types.join(tr(' или ')) }))
          }
        } catch (e) {
          this.errors.push({ ...where, elem: id, message: msg(e) })
        }
      }
      const needInst = (id: string, name: string, types: InstanceType[]) => {
        const i = this.syms.instance(name)
        if (!i) this.errors.push({ ...where, elem: id, message: tr('Экземпляр "{p0}" не объявлен. Для таймера нужен свой экземпляр (IEC_TIMER)', { p0: name }) })
        else if (!types.includes(i.type)) this.errors.push({ ...where, elem: id, message: tr('"{p0}" это {p1}, а блок ждёт {p2}', { p0: name, p1: i.type, p2: types.join(tr(' или ')) }) })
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
            if (e.branches.length === 0) this.errors.push({ ...where, elem: e.id, message: tr('Пустое ответвление') })
            for (const br of e.branches) {
              if (br.k === 'SER' && br.items.length === 0) this.errors.push({ ...where, elem: br.id, message: tr('Пустая параллельная ветвь: поставь в неё контакт или удали её') })
            }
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
              this.errors.push({ ...where, elem: o.id, message: tr('Блок "{p0}" не найден', { p0: o.block }) })
            }
            break
        }
      }
      const hasBox = (e: Elem): boolean => ['TON', 'TOF', 'TP', 'CTU', 'CTD'].includes(e.k) || (e.k === 'SER' && e.items.some(hasBox)) || (e.k === 'PAR' && e.branches.some(hasBox))
      if (n.outputs.length === 0 && !hasBox(n.logic)) this.errors.push({ ...where, message: tr('Сеть без выхода: в конце ступени нужна катушка или блок') })
    }
  }

  private checkScl(b: Block): void {
    let prog: Stmt[]
    try {
      prog = parseScl(b.source ?? '')
    } catch (e) {
      const m = new RegExp(`^${tr('Строка')} (\\d+)`).exec(msg(e))
      this.errors.push({ block: b.name, line: m ? Number(m[1]) : undefined, message: msg(e) })
      return
    }
    walkOperands(prog, (text, line, write) => {
      try {
        const r = this.syms.resolve(text)
        if (write && r.kind === 'const') throw new PlcError(tr('в константу {p0} нельзя записать', { p0: text }))
        if (write && r.kind === 'mem' && r.area === 'I') throw new PlcError(tr('{p0} это вход, в него нельзя писать', { p0: text }))
        if (write && r.kind === 'inst') throw new PlcError(tr('{p0}: выходы таймера пишет сам таймер', { p0: text }))
      } catch (e) {
        this.errors.push({ block: b.name, line, message: tr('Строка {p0}: {p1}', { p0: line, p1: msg(e) }) })
      }
    })
    const check = (list: Stmt[]) => {
      for (const st of list) {
        if (st.s === 'call') {
          const i = this.syms.instance(st.inst)
          if (!i) this.errors.push({ block: b.name, line: st.line, message: tr('Строка {p0}: экземпляр "{p1}" не объявлен', { p0: st.line, p1: st.inst }) })
          else if (i.type !== st.type) this.errors.push({ block: b.name, line: st.line, message: tr('Строка {p0}: "{p1}" это {p2}, а вызван как {p3}', { p0: st.line, p1: st.inst, p2: i.type, p3: st.type }) })
        }
        if (st.s === 'fc' && !this.project.blocks.some(x => x.name.toLowerCase() === st.name.toLowerCase())) {
          this.errors.push({ block: b.name, line: st.line, message: tr('Строка {p0}: блок "{p1}" не найден', { p0: st.line, p1: st.name }) })
        }
        if (st.s === 'if') { st.branches.forEach(x => check(x.body)); if (st.else) check(st.else) }
        if (st.s === 'case') { st.cases.forEach(x => check(x.body)); if (st.else) check(st.else) }
        if (st.s === 'for' || st.s === 'while' || st.s === 'repeat') check(st.body)
      }
    }
    check(prog)
    this.scl.set(b.name, prog)
  }

  private execList(list: Stmt[], trace: Map<number, string>, depth: number): void {
    for (const st of list) {
      this.tick()
      if (!trace.has(st.line)) trace.set(st.line, '')
      switch (st.s) {
        case 'set': {
          const v = this.evalScl(st.value)
          this.assign(st.target, v)
          trace.set(st.line, this.showTarget(st.target))
          break
        }
        case 'if': {
          const hit = st.branches.find(b => Boolean(this.evalScl(b.cond)))
          if (hit) this.execList(hit.body, trace, depth)
          else if (st.else) this.execList(st.else, trace, depth)
          break
        }
        case 'case': {
          const v = Number(this.evalScl(st.value))
          trace.set(st.line, String(v))
          const hit = st.cases.find(c => c.labels.some(([a, b]) => v >= a && v <= b))
          if (hit) this.execList(hit.body, trace, depth)
          else if (st.else) this.execList(st.else, trace, depth)
          break
        }
        case 'for': {
          const from = Number(this.evalScl(st.from))
          const to = Number(this.evalScl(st.to))
          const by = st.by ? Number(this.evalScl(st.by)) : 1
          if (by === 0) throw new PlcError(tr('Строка {p0}: шаг FOR равен 0, цикл бесконечный', { p0: st.line }))
          try {
            for (let i = from; by > 0 ? i <= to : i >= to; i += by) {
              this.assign(st.v, i)
              this.execList(st.body, trace, depth)
            }
          } catch (e) { if (e !== EXIT) throw e }
          break
        }
        case 'while':
          try {
            while (this.evalScl(st.cond)) this.execList(st.body, trace, depth)
          } catch (e) { if (e !== EXIT) throw e }
          break
        case 'repeat':
          try {
            do this.execList(st.body, trace, depth)
            while (!this.evalScl(st.cond))
          } catch (e) { if (e !== EXIT) throw e }
          break
        case 'exit': throw EXIT
        case 'return': throw RETURN
        case 'fc': {
          const b = this.project.blocks.find(x => x.name.toLowerCase() === st.name.toLowerCase())!
          this.runBlock(b, depth + 1)
          break
        }
        case 'call': {
          const s = this.instState(st.inst)
          const arg = (k: string, d: Value) => (st.ins[k] ? this.evalScl(st.ins[k]) : d)
          if (st.type === 'TON' || st.type === 'TOF' || st.type === 'TP') {
            if (st.ins.PT) s.PT = Number(arg('PT', 0))
            timer(st.type, s, Boolean(arg('IN', false)), this.timeMs)
          } else if (st.type === 'CTU') {
            counter('CTU', s, Boolean(arg('CU', false)), Boolean(arg('R', false)), Number(arg('PV', s.PV)))
          } else {
            counter('CTD', s, Boolean(arg('CD', false)), Boolean(arg('LD', false)), Number(arg('PV', s.PV)))
          }
          for (const [k, t] of Object.entries(st.outs)) {
            if (!(k in s)) throw new PlcError(tr('Строка {p0}: у {p1} нет выхода {p2}', { p0: st.line, p1: st.type, p2: k }))
            this.assign(t, s[k])
          }
          trace.set(st.line, `Q=${s.Q ? 1 : 0}${st.type.startsWith('CT') ? ` CV=${s.CV}` : ` ET=${s.ET}ms`}`)
          break
        }
      }
    }
  }

  private showTarget(t: Target): string {
    const v = t.e === 'local' ? this.locals.get(t.name) : this.get(this.syms.resolve(t.text))
    if (v === undefined) return ''
    return typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : String(Math.round(Number(v) * 1000) / 1000)
  }

  private assign(t: Target, v: Value): void {
    if (t.e === 'local') this.locals.set(t.name, v)
    else this.put(this.syms.resolve(t.text), v)
  }

  private evalScl(e: Expr): Value {
    switch (e.e) {
      case 'lit': return e.v
      case 'op': return this.get(this.syms.resolve(e.text))
      case 'local': return this.locals.get(e.name) ?? 0
      case 'un': {
        const x = this.evalScl(e.x)
        if (e.op === '-') return -Number(x)
        return typeof x === 'boolean' ? !x : ~Number(x)
      }
      case 'bin': {
        const a = this.evalScl(e.a)
        const b = this.evalScl(e.b)
        switch (e.op) {
          case 'AND': return typeof a === 'boolean' || typeof b === 'boolean' ? Boolean(a) && Boolean(b) : Number(a) & Number(b)
          case 'OR': return typeof a === 'boolean' || typeof b === 'boolean' ? Boolean(a) || Boolean(b) : Number(a) | Number(b)
          case 'XOR': return typeof a === 'boolean' || typeof b === 'boolean' ? Boolean(a) !== Boolean(b) : Number(a) ^ Number(b)
          case '=': return Number(a) === Number(b)
          case '<>': return Number(a) !== Number(b)
          case '<': return Number(a) < Number(b)
          case '>': return Number(a) > Number(b)
          case '<=': return Number(a) <= Number(b)
          case '>=': return Number(a) >= Number(b)
          case '+': return Number(a) + Number(b)
          case '-': return Number(a) - Number(b)
          case '*': return Number(a) * Number(b)
          case '/': {
            if (Number(b) === 0) throw new PlcError(tr('Деление на 0 в SCL'))
            const r = Number(a) / Number(b)
            return Number.isInteger(Number(a)) && Number.isInteger(Number(b)) ? Math.trunc(r) : r
          }
          case 'MOD':
            if (Number(b) === 0) throw new PlcError(tr('MOD на 0 в SCL'))
            return Number(a) % Number(b)
        }
        throw new PlcError(tr('неизвестная операция {p0}', { p0: e.op }))
      }
    }
  }

  // ---------- execution ----------

  private runBlock(b: Block, depth: number): void {
    if (depth > MAX_CALL_DEPTH) throw new PlcError(tr('Слишком глубокая вложенность вызовов ({p0}). CPU ушёл в STOP', { p0: b.name }))
    if (b.lang === 'SCL') {
      const trace = new Map<number, string>()
      this.sclTrace.set(b.name, trace)
      try {
        this.execList(this.scl.get(b.name) ?? [], trace, depth)
      } catch (e) {
        if (e !== RETURN) throw e
      }
      return
    }
    for (const n of b.networks) this.runNetwork(n, depth)
  }

  private runNetwork(n: Network, depth: number): void {
    const power = this.evalElem(n.logic, true)
    for (const o of n.outputs) this.runOut(o, power, depth)
    this.flow.set(n.id, { in: true, out: power })
  }

  private tick(): void {
    if (++this.steps > MAX_STEPS) throw new PlcError(tr('Превышено время цикла (Zykluszeitüberwachung). CPU ушёл в STOP'))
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
        counter('CTU', st, pin, e.r ? this.bit(e.r) : false, this.num(e.pv))
        if (e.cv) this.put(this.syms.resolve(e.cv), st.CV)
        out = st.Q as boolean
        break
      }
      case 'CTD': {
        const st = this.instState(e.inst)
        counter('CTD', st, pin, e.ld ? this.bit(e.ld) : false, this.num(e.pv))
        if (e.cv) this.put(this.syms.resolve(e.cv), st.CV)
        out = st.Q as boolean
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
    if (!st) throw new PlcError(tr('Экземпляр "{p0}" не найден', { p0: name }))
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
    if (r.kind !== 'mem') throw new PlcError(tr('Запись возможна только в память CPU'))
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

/** IEC counters. CTU: R resets, a rising edge on CU counts up. CTD: LD loads PV, a rising edge on CD counts down. */
export function counter(kind: 'CTU' | 'CTD', st: InstState, inp: boolean, resetOrLoad: boolean, pv: number): void {
  st.PV = pv
  if (kind === 'CTU') {
    st.R = resetOrLoad
    if (resetOrLoad) st.CV = 0
    else if (inp && !st._prevIn) st.CV = Math.min(32767, (st.CV as number) + 1)
    st._prevIn = inp
    st.CU = inp
    st.Q = (st.CV as number) >= pv
  } else {
    st.LD = resetOrLoad
    if (resetOrLoad) st.CV = pv
    else if (inp && !st._prevIn) st.CV = Math.max(-32768, (st.CV as number) - 1)
    st._prevIn = inp
    st.CD = inp
    st.Q = (st.CV as number) <= 0
  }
}

const EXIT = { exit: true }
const RETURN = { ret: true }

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
  if (!r || r.area !== area || r.type !== 'Bool') throw new PlcError(tr('Ожидался бит %{p0}, а пришло {p1}', { p0: area, p1: address }))
  if (r.byte >= 64) throw new PlcError(tr('{p0} за пределами клемм', { p0: formatAddress(r) }))
  return r
}

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))
