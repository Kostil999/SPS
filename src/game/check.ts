// Automatic test of the player's program, like a commissioning test (Inbetriebnahme):
// the machine runs headless, the script presses buttons and watches outputs.
import { tr } from '../i18n'
import { Plc, type Project, withInstances } from '../engine'
import type { Line } from '../sim/line'
import { Simulation } from '../sim/simulation'

export interface Ctx {
  plc: Plc
  line: Line
  /** Output or input terminal by tag name */
  sig(tag: string): boolean
  /** Any operand from the CPU memory */
  read(op: string): number | boolean
  /** Simulated time since the check started */
  t: number
}

export type Cond = (c: Ctx) => boolean

export type CheckStep =
  | { do: 'press'; tag: string }
  | { do: 'release'; tag: string }
  | { do: 'tap'; tag: string }
  | { do: 'wait'; ms: number }
  | { do: 'expect'; cond: Cond; say: string }
  /** waits until the condition holds, at most ms */
  | { do: 'until'; cond: Cond; ms: number; say: string }
  /** the condition must hold the whole time */
  | { do: 'hold'; cond: Cond; ms: number; say: string }
  | { do: 'fn'; f: (c: Ctx) => string | null }

export interface Check {
  machine: string
  steps: CheckStep[]
  /** machine faults are allowed (world 8 demos) */
  allowFaults?: boolean
}

export interface CheckResult {
  ok: boolean
  message: string
  /** index of the failed step */
  step?: number
}

// ---------- builders ----------
export const press = (tag: string): CheckStep => ({ do: 'press', tag })
export const release = (tag: string): CheckStep => ({ do: 'release', tag })
export const tap = (tag: string): CheckStep => ({ do: 'tap', tag })
export const wait = (ms: number): CheckStep => ({ do: 'wait', ms })
export const expect = (cond: Cond, say: string): CheckStep => ({ do: 'expect', cond, say })
export const until = (cond: Cond, ms: number, say: string): CheckStep => ({ do: 'until', cond, ms, say })
export const hold = (cond: Cond, ms: number, say: string): CheckStep => ({ do: 'hold', cond, ms, say })
export const fn = (f: (c: Ctx) => string | null): CheckStep => ({ do: 'fn', f })
export const on = (tag: string): Cond => c => c.sig(tag)
export const off = (tag: string): Cond => c => !c.sig(tag)
export const isOn = (tag: string, say: string) => expect(on(tag), say)
export const isOff = (tag: string, say: string) => expect(off(tag), say)

const MAX_MS = 10 * 60 * 1000

export function runCheck(project: Project, check: Check, makeLine: (id: string) => Line, cycleMs = 20): CheckResult {
  const line = makeLine(check.machine)
  const plc = new Plc(withInstances(project))
  plc.cycleMs = cycleMs
  if (plc.errors.length) return { ok: false, message: tr('Программа не загружается: {p0}', { p0: plc.errors[0].message }) }
  plc.start()
  const sim = new Simulation(plc, line)
  const points = new Map([...line.inputs, ...line.outputs].map(p => [p.tag.toLowerCase(), p]))
  let t = 0
  const ctx: Ctx = {
    plc, line,
    sig(tag) {
      const p = points.get(tag.toLowerCase())
      if (!p) return Boolean(plc.read(tag))
      return p.address.startsWith('%Q') ? plc.getOutput(p.address) : plc.getInput(p.address)
    },
    read: op => plc.read(op),
    get t() { return t }
  }
  const problem = (): string | null => {
    if (plc.mode !== 'RUN') return tr('CPU ушёл в STOP: {m}', { m: plc.diag[0]?.message ?? tr('ошибка') })
    if (!check.allowFaults && line.faults.length) return tr('Störung на машине: {m}', { m: line.faults[0] })
    return null
  }
  const cycle = (): string | null => {
    sim.cycle()
    t += plc.cycleMs
    if (t > MAX_MS) return tr('Проверка идёт слишком долго')
    return problem()
  }
  const run = (ms: number): string | null => {
    for (let x = 0; x < ms; x += plc.cycleMs) {
      const p = cycle()
      if (p) return p
    }
    return null
  }
  for (let i = 0; i < check.steps.length; i++) {
    const s = check.steps[i]
    let err: string | null = null
    switch (s.do) {
      case 'press': line.panel.press(s.tag, true); err = run(plc.cycleMs * 2); break
      case 'release': line.panel.press(s.tag, false); err = run(plc.cycleMs * 2); break
      case 'tap':
        line.panel.press(s.tag, true); err = run(200)
        line.panel.press(s.tag, false); err = err ?? run(plc.cycleMs * 3)
        break
      case 'wait': err = run(s.ms); break
      case 'expect': if (!s.cond(ctx)) err = s.say; break
      case 'until': {
        let okNow = s.cond(ctx)
        for (let x = 0; !okNow && x < s.ms; x += plc.cycleMs) {
          err = cycle()
          if (err) break
          okNow = s.cond(ctx)
        }
        if (!okNow && !err) err = s.say
        break
      }
      case 'hold':
        for (let x = 0; x < s.ms; x += plc.cycleMs) {
          if (!s.cond(ctx)) { err = s.say; break }
          err = cycle()
          if (err) break
        }
        break
      case 'fn': err = s.f(ctx); break
    }
    if (err) return { ok: false, message: err, step: i }
  }
  return { ok: true, message: tr('Всё работает как надо') }
}
