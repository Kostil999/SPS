// Hint ladder for a task: the author's hints first, then hints built from the solution,
// each one closer to the answer. The answer itself is shown by the UI after the last hint.
import { tr } from '../i18n'
import type { Elem, Network, Out } from '../engine'

export interface HintSource {
  hint?: string | string[]
  solution?: Network[]
  solutionScl?: string
  /** debugging task: the start program has a bug */
  bug?: boolean
  start?: Network[]
  startScl?: string
}

const bare = (op: string) => op.replace(/"/g, '')

/** One element of the left part in plain words. */
function cond(e: Elem): string {
  switch (e.k) {
    case 'NO': return bare(e.op)
    case 'NC': return tr('НЕ {p0}', { p0: bare(e.op) })
    case 'P': return tr('{p0} только что включился (фронт P)', { p0: bare(e.op) })
    case 'N': return tr('{p0} только что выключился (фронт N)', { p0: bare(e.op) })
    case 'NOT': return tr('наоборот')
    case 'CMP': return `${bare(e.a)} ${e.cmp} ${bare(e.b)}`
    case 'TON': return tr('прошло {p0} (таймер TON "{p1}")', { p0: e.pt, p1: e.inst })
    case 'TOF': return tr('ещё {p0} после выключения (таймер TOF "{p1}")', { p0: e.pt, p1: e.inst })
    case 'TP': return tr('импульс {p0} (таймер TP "{p1}")', { p0: e.pt, p1: e.inst })
    case 'CTU': return tr('насчитал {p0} (счётчик CTU "{p1}")', { p0: e.pv, p1: e.inst })
    case 'CTD': return tr('счёт дошёл до 0 (счётчик CTD "{p0}")', { p0: e.inst })
    case 'SER': {
      const parts = e.items.map(cond).filter(Boolean)
      return parts.join(tr(' И '))
    }
    case 'PAR': {
      const parts = e.branches.map(cond).filter(Boolean)
      return parts.length > 1 ? tr('({p0})', { p0: parts.join(tr(' ИЛИ ')) }) : parts[0] ?? ''
    }
  }
}

function action(o: Out): string {
  switch (o.k) {
    case 'COIL': return tr('включить {p0}', { p0: bare(o.op) })
    case 'NCOIL': return tr('выключить {p0} (катушка с чертой)', { p0: bare(o.op) })
    case 'S': return tr('включить и запомнить {p0} (S)', { p0: bare(o.op) })
    case 'R': return tr('выключить {p0} (R)', { p0: bare(o.op) })
    case 'MOVE': return tr('записать {p0} в {p1} (MOVE)', { p0: bare(o.in), p1: bare(o.out) })
    case 'MATH': return `${bare(o.out)} = ${bare(o.a)} ${({ ADD: '+', SUB: '-', MUL: '*', DIV: '/', MOD: 'MOD' } as const)[o.fn]} ${bare(o.b)} (${o.fn})`
    case 'CALL': return tr('вызвать блок {p0}', { p0: o.block })
  }
}

/** Parts list: which elements the solution uses, without saying how they connect. */
function parts(nets: Network[]): string {
  const seen: string[] = []
  const add = (s: string) => { if (!seen.includes(s)) seen.push(s) }
  const walk = (e: Elem) => {
    switch (e.k) {
      case 'SER': e.items.forEach(walk); break
      case 'PAR': e.branches.forEach(walk); break
      case 'NO': add(tr('контакт {p0}', { p0: bare(e.op) })); break
      case 'NC': add(tr('контакт с чертой (НЗ) {p0}', { p0: bare(e.op) })); break
      case 'P': case 'N': add(tr('фронт {p0} на {p1}', { p0: e.k, p1: bare(e.op) })); break
      case 'NOT': add('NOT'); break
      case 'CMP': add(tr('сравнение {p0}', { p0: e.cmp })); break
      case 'TON': case 'TOF': case 'TP': add(tr('таймер {p0} на {p1}', { p0: e.k, p1: e.pt })); break
      case 'CTU': case 'CTD': add(tr('счётчик {p0}', { p0: e.k })); break
    }
  }
  for (const n of nets) {
    walk(n.logic)
    for (const o of n.outputs) {
      if (o.k === 'COIL') add(tr('катушка {p0}', { p0: bare(o.op) }))
      else if (o.k === 'NCOIL') add(tr('катушка с чертой {p0}', { p0: bare(o.op) }))
      else if (o.k === 'S' || o.k === 'R') add(tr('{p0} на {p1}', { p0: o.k, p1: bare(o.op) }))
      else if (o.k === 'MATH') add(o.fn)
      else if (o.k === 'CALL') add(tr('вызов {p0}', { p0: o.block }))
      else add(o.k)
    }
  }
  const count = nets.length === 1 ? tr('одна сеть') : tr('сетей: {p0}', { p0: nets.length })
  return tr('Понадобится ({p0}): {p1}.', { p0: count, p1: seen.join(', ') })
}

/** How each network reads in plain words. */
function plan(nets: Network[]): string {
  return nets.map((n, i) => {
    const c = cond(n.logic)
    const what = n.outputs.length ? n.outputs.map(action).join(', ') : tr('работает только блок слева, катушки нет')
    const head = nets.length > 1 ? tr('Сеть {n}: ', { n: i + 1 }) : ''
    return head + (c ? tr('если {c}, то {w}.', { c, w: what }) : tr('всегда {w}.', { w: what }))
  }).join('\n')
}

function sclHints(src: string): string[] {
  const vars = [...new Set([...src.matchAll(/"([^"]+)"(\.[A-Za-z_][\w]*)?/g)].map(m => m[1] + (m[2] ?? '')))]
  const first = src.split('\n').map(l => l.trim()).find(l => l && !l.startsWith('//'))
  const out: string[] = []
  if (vars.length) out.push(tr('Понадобятся: {p0}.', { p0: vars.join(', ') }))
  if (first) out.push(tr('Начни с такой строки:\n{p0}', { p0: first }))
  return out
}

const noIds = (x: unknown) => JSON.stringify(x, (k, v) => (k === 'id' || k === 'title' || k === 'comment' ? undefined : v))

/** For a bug hunt: where the start program differs from the fixed one. */
function bugHints(s: HintSource): string[] {
  if (s.solution && s.start) {
    const bad: number[] = []
    const n = Math.max(s.solution.length, s.start.length)
    for (let i = 0; i < n; i++) if (noIds(s.solution[i]) !== noIds(s.start[i])) bad.push(i)
    if (!bad.length) return []
    const where = bad.length === 1 ? tr('Ошибка в сети {n}.', { n: bad[0] + 1 }) : tr('Ошибки в сетях {n}.', { n: bad.map(i => i + 1).join(', ') })
    const fixed = bad.filter(i => s.solution![i]).map(i => tr('Сеть {p0} должна читаться так: {p1}', { p0: i + 1, p1: plan([s.solution![i]]) }))
    return [where, fixed.join('\n')].filter(Boolean)
  }
  if (s.solutionScl && s.startScl !== undefined) {
    const a = s.startScl.split('\n').map(l => l.trim()), b = s.solutionScl.split('\n').map(l => l.trim())
    const i = b.findIndex((l, k) => l !== a[k])
    if (i >= 0) return [tr('Смотри строку {n}.', { n: i + 1 }), tr('Там должно быть:') + '\n' + b[i]]
  }
  return []
}

export function hintLadder(s: HintSource): string[] {
  const own = s.hint === undefined ? [] : Array.isArray(s.hint) ? s.hint : [s.hint]
  const bug = s.bug ? bugHints(s) : []
  const auto = bug.length ? bug : s.solution?.length ? [parts(s.solution), plan(s.solution)] : s.solutionScl ? sclHints(s.solutionScl) : []
  return [...own, ...auto.filter(a => !own.includes(a))]
}
