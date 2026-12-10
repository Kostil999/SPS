// Hint ladder for a task: the author's hints first, then hints built from the solution,
// each one closer to the answer. The answer itself is shown by the UI after the last hint.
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
    case 'NC': return `НЕ ${bare(e.op)}`
    case 'P': return `${bare(e.op)} только что включился (фронт P)`
    case 'N': return `${bare(e.op)} только что выключился (фронт N)`
    case 'NOT': return 'наоборот'
    case 'CMP': return `${bare(e.a)} ${e.cmp} ${bare(e.b)}`
    case 'TON': return `прошло ${e.pt} (таймер TON "${e.inst}")`
    case 'TOF': return `ещё ${e.pt} после выключения (таймер TOF "${e.inst}")`
    case 'TP': return `импульс ${e.pt} (таймер TP "${e.inst}")`
    case 'CTU': return `насчитал ${e.pv} (счётчик CTU "${e.inst}")`
    case 'CTD': return `счёт дошёл до 0 (счётчик CTD "${e.inst}")`
    case 'SER': {
      const parts = e.items.map(cond).filter(Boolean)
      return parts.join(' И ')
    }
    case 'PAR': {
      const parts = e.branches.map(cond).filter(Boolean)
      return parts.length > 1 ? `(${parts.join(' ИЛИ ')})` : parts[0] ?? ''
    }
  }
}

function action(o: Out): string {
  switch (o.k) {
    case 'COIL': return `включить ${bare(o.op)}`
    case 'NCOIL': return `выключить ${bare(o.op)} (катушка с чертой)`
    case 'S': return `включить и запомнить ${bare(o.op)} (S)`
    case 'R': return `выключить ${bare(o.op)} (R)`
    case 'MOVE': return `записать ${bare(o.in)} в ${bare(o.out)} (MOVE)`
    case 'MATH': return `${bare(o.out)} = ${bare(o.a)} ${({ ADD: '+', SUB: '-', MUL: '*', DIV: '/', MOD: 'MOD' } as const)[o.fn]} ${bare(o.b)} (${o.fn})`
    case 'CALL': return `вызвать блок ${o.block}`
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
      case 'NO': add(`контакт ${bare(e.op)}`); break
      case 'NC': add(`контакт с чертой (НЗ) ${bare(e.op)}`); break
      case 'P': case 'N': add(`фронт ${e.k} на ${bare(e.op)}`); break
      case 'NOT': add('NOT'); break
      case 'CMP': add(`сравнение ${e.cmp}`); break
      case 'TON': case 'TOF': case 'TP': add(`таймер ${e.k} на ${e.pt}`); break
      case 'CTU': case 'CTD': add(`счётчик ${e.k}`); break
    }
  }
  for (const n of nets) {
    walk(n.logic)
    for (const o of n.outputs) {
      if (o.k === 'COIL') add(`катушка ${bare(o.op)}`)
      else if (o.k === 'NCOIL') add(`катушка с чертой ${bare(o.op)}`)
      else if (o.k === 'S' || o.k === 'R') add(`${o.k} на ${bare(o.op)}`)
      else if (o.k === 'MATH') add(o.fn)
      else if (o.k === 'CALL') add(`вызов ${o.block}`)
      else add(o.k)
    }
  }
  const count = nets.length === 1 ? 'одна сеть' : `сетей: ${nets.length}`
  return `Понадобится (${count}): ${seen.join(', ')}.`
}

/** How each network reads in plain words. */
function plan(nets: Network[]): string {
  return nets.map((n, i) => {
    const c = cond(n.logic)
    const what = n.outputs.length ? n.outputs.map(action).join(', ') : 'работает только блок слева, катушки нет'
    return `${nets.length > 1 ? `Сеть ${i + 1}: ` : ''}${c ? `если ${c}, то ${what}` : `всегда ${what}`}.`
  }).join('\n')
}

function sclHints(src: string): string[] {
  const vars = [...new Set([...src.matchAll(/"([^"]+)"(\.[A-Za-z_][\w]*)?/g)].map(m => m[1] + (m[2] ?? '')))]
  const first = src.split('\n').map(l => l.trim()).find(l => l && !l.startsWith('//'))
  const out: string[] = []
  if (vars.length) out.push(`Понадобятся: ${vars.join(', ')}.`)
  if (first) out.push(`Начни с такой строки:\n${first}`)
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
    const where = bad.length === 1 ? `Ошибка в сети ${bad[0] + 1}.` : `Ошибки в сетях ${bad.map(i => i + 1).join(', ')}.`
    const fixed = bad.filter(i => s.solution![i]).map(i => `Сеть ${i + 1} должна читаться так: ${plan([s.solution![i]])}`)
    return [where, fixed.join('\n')].filter(Boolean)
  }
  if (s.solutionScl && s.startScl !== undefined) {
    const a = s.startScl.split('\n').map(l => l.trim()), b = s.solutionScl.split('\n').map(l => l.trim())
    const i = b.findIndex((l, k) => l !== a[k])
    if (i >= 0) return [`Смотри строку ${i + 1}.`, `Там должно быть:\n${b[i]}`]
  }
  return []
}

export function hintLadder(s: HintSource): string[] {
  const own = s.hint === undefined ? [] : Array.isArray(s.hint) ? s.hint : [s.hint]
  const bug = s.bug ? bugHints(s) : []
  const auto = bug.length ? bug : s.solution?.length ? [parts(s.solution), plan(s.solution)] : s.solutionScl ? sclHints(s.solutionScl) : []
  return [...own, ...auto.filter(a => !own.includes(a))]
}
