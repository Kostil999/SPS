// SCL (Structured Control Language, ST in IEC 61131-3): lexer, parser and interpreter of a practical subset.
// Statements: :=, IF/ELSIF/ELSE, CASE, FOR, WHILE, REPEAT, EXIT, RETURN,
// timer and counter calls as in TIA: "T1".TON(IN := ..., PT := T#2s, Q => ..., ET => ...);
// Temporary variables start with #, for example #i. Comments: // and (* *).
import { tr } from '../i18n'
import { PlcError } from './types'

type Tok = { t: 'num' | 'id' | 'op' | 'str' | 'time' | 'addr' | 'local' | 'eof'; v: string; line: number }

const KEYWORDS = new Set([
  'IF', 'THEN', 'ELSIF', 'ELSE', 'END_IF', 'CASE', 'OF', 'END_CASE', 'FOR', 'TO', 'BY', 'DO', 'END_FOR',
  'WHILE', 'END_WHILE', 'REPEAT', 'UNTIL', 'END_REPEAT', 'EXIT', 'RETURN', 'AND', 'OR', 'XOR', 'NOT', 'MOD', 'TRUE', 'FALSE'
])

export function lex(src: string): Tok[] {
  const out: Tok[] = []
  let i = 0
  let line = 1
  const err = (m: string) => new PlcError(tr('Строка {p0}: {p1}', { p0: line, p1: m }))
  while (i < src.length) {
    const c = src[i]
    if (c === '\n') { line++; i++; continue }
    if (/\s/.test(c)) { i++; continue }
    if (src.startsWith('//', i)) { while (i < src.length && src[i] !== '\n') i++; continue }
    if (src.startsWith('(*', i)) {
      const end = src.indexOf('*)', i + 2)
      if (end < 0) throw err(tr('комментарий (* не закрыт *)'))
      for (let k = i; k < end; k++) if (src[k] === '\n') line++
      i = end + 2
      continue
    }
    const rest = src.slice(i)
    let m = /^(?:T|TIME)#[0-9a-z_.]+/i.exec(rest)
    if (m) { out.push({ t: 'time', v: m[0], line }); i += m[0].length; continue }
    m = /^(?:16#[0-9A-Fa-f_]+|2#[01_]+|\d+\.\d+(?:[eE][+-]?\d+)?|\d+)/.exec(rest)
    if (m) { out.push({ t: 'num', v: m[0], line }); i += m[0].length; continue }
    m = /^%(?:DB\d+\.DB[XBWD]\d+(?:\.\d)?|[IQM][BWD]?\d+(?:\.\d)?)/i.exec(rest)
    if (m) { out.push({ t: 'addr', v: m[0], line }); i += m[0].length; continue }
    if (c === '"') {
      const end = src.indexOf('"', i + 1)
      if (end < 0 || src.slice(i, end).includes('\n')) throw err(tr('кавычка " не закрыта'))
      out.push({ t: 'str', v: src.slice(i + 1, end), line })
      i = end + 1
      continue
    }
    m = /^#[A-Za-z_]\w*/.exec(rest)
    if (m) { out.push({ t: 'local', v: m[0].slice(1), line }); i += m[0].length; continue }
    m = /^[A-Za-z_Ѐ-ӿ][\wЀ-ӿ]*/.exec(rest)
    if (m) { out.push({ t: 'id', v: m[0], line }); i += m[0].length; continue }
    m = /^(?::=|=>|<>|<=|>=|\.\.|[;:,()=<>+\-*/.&])/.exec(rest)
    if (m) { out.push({ t: 'op', v: m[0], line }); i += m[0].length; continue }
    throw err(tr('непонятный символ {p0}', { p0: c }))
  }
  out.push({ t: 'eof', v: '', line })
  return out
}

// ---------- AST ----------

export type Expr =
  | { e: 'lit'; v: number | boolean; time?: boolean }
  | { e: 'op'; text: string }
  | { e: 'local'; name: string }
  | { e: 'un'; op: 'NOT' | '-'; x: Expr }
  | { e: 'bin'; op: string; a: Expr; b: Expr }

export type Target = { e: 'op'; text: string } | { e: 'local'; name: string }

export type Stmt = { line: number } & (
  | { s: 'set'; target: Target; value: Expr }
  | { s: 'if'; branches: { cond: Expr; body: Stmt[] }[]; else?: Stmt[] }
  | { s: 'case'; value: Expr; cases: { labels: [number, number][]; body: Stmt[] }[]; else?: Stmt[] }
  | { s: 'for'; v: Target; from: Expr; to: Expr; by?: Expr; body: Stmt[] }
  | { s: 'while'; cond: Expr; body: Stmt[] }
  | { s: 'repeat'; cond: Expr; body: Stmt[] }
  | { s: 'call'; inst: string; type: string; ins: Record<string, Expr>; outs: Record<string, Target> }
  | { s: 'fc'; name: string }
  | { s: 'exit' }
  | { s: 'return' }
)

export const TIMER_TYPES = ['TON', 'TOF', 'TP', 'CTU', 'CTD'] as const

export function parseScl(src: string): Stmt[] {
  const toks = lex(src)
  let p = 0
  const peek = () => toks[p]
  const next = () => toks[p++]
  const kw = (v: string) => peek().t === 'id' && peek().v.toUpperCase() === v
  const isOp = (v: string) => peek().t === 'op' && peek().v === v
  const err = (m: string, t = peek()) => new PlcError(tr('Строка {p0}: {p1}', { p0: t.line, p1: m }))
  const show = (t: Tok) => (t.t === 'eof' ? tr('конец текста') : t.t === 'str' ? `"${t.v}"` : t.v)
  const want = (v: string, what = v) => {
    const t = peek()
    if ((t.t === 'op' && t.v === v) || (t.t === 'id' && t.v.toUpperCase() === v)) { p++; return }
    throw err(tr('ожидалось {p0}, а стоит {p1}', { p0: what, p1: show(t) }))
  }

  const operandText = (): string | null => {
    const t = peek()
    if (t.t === 'addr') { p++; return t.v }
    if (t.t === 'str' || (t.t === 'id' && !KEYWORDS.has(t.v.toUpperCase()))) {
      p++
      let s = t.t === 'str' ? `"${t.v}"` : t.v
      if (isOp('.') && (toks[p + 1].t === 'id' || toks[p + 1].t === 'str')) {
        const f = toks[p + 1]
        // "T1".TON( is a call, not a field
        if (f.t === 'id' && (TIMER_TYPES as readonly string[]).includes(f.v.toUpperCase()) && toks[p + 2]?.v === '(') return s
        p += 2
        s += '.' + (f.t === 'str' ? `"${f.v}"` : f.v)
      }
      return s
    }
    return null
  }

  const primary = (): Expr => {
    const t = peek()
    if (t.t === 'num') {
      p++
      const v = t.v.startsWith('16#') ? parseInt(t.v.slice(3).replace(/_/g, ''), 16)
        : t.v.startsWith('2#') ? parseInt(t.v.slice(2).replace(/_/g, ''), 2) : Number(t.v)
      return { e: 'lit', v }
    }
    if (t.t === 'time') {
      p++
      return { e: 'op', text: t.v }
    }
    if (t.t === 'local') { p++; return { e: 'local', name: t.v.toLowerCase() } }
    if (kw('TRUE')) { p++; return { e: 'lit', v: true } }
    if (kw('FALSE')) { p++; return { e: 'lit', v: false } }
    if (isOp('(')) { p++; const x = expr(); want(')', ')'); return x }
    const o = operandText()
    if (o) return { e: 'op', text: o }
    throw err(tr('ожидалось значение, а стоит {p0}', { p0: show(t) }))
  }
  const unary = (): Expr => {
    if (kw('NOT')) { p++; return { e: 'un', op: 'NOT', x: unary() } }
    if (isOp('-')) { p++; return { e: 'un', op: '-', x: unary() } }
    return primary()
  }
  const binary = (ops: string[], sub: () => Expr) => (): Expr => {
    let a = sub()
    for (;;) {
      const t = peek()
      const v = t.v.toUpperCase()
      if ((t.t === 'op' || t.t === 'id') && ops.includes(v)) {
        p++
        a = { e: 'bin', op: v === '&' ? 'AND' : v, a, b: sub() }
      } else return a
    }
  }
  const mul = binary(['*', '/', 'MOD'], unary)
  const add = binary(['+', '-'], mul)
  const cmp = binary(['=', '<>', '<', '>', '<=', '>='], add)
  const and = binary(['AND', '&'], cmp)
  const xor = binary(['XOR'], and)
  const expr = binary(['OR'], xor)

  const target = (): Target => {
    const t = peek()
    if (t.t === 'local') { p++; return { e: 'local', name: t.v.toLowerCase() } }
    const o = operandText()
    if (!o) throw err(tr('ожидалась переменная, а стоит {p0}', { p0: show(t) }))
    return { e: 'op', text: o }
  }

  const block = (...ends: string[]): Stmt[] => {
    const out: Stmt[] = []
    while (!ends.some(e => kw(e)) && peek().t !== 'eof') out.push(stmt())
    if (peek().t === 'eof') throw err(tr('не хватает {p0}', { p0: ends[ends.length - 1] }))
    return out
  }
  const semi = () => want(';', tr('точка с запятой ;'))

  const stmt = (): Stmt => {
    const line = peek().line
    if (kw('IF')) {
      p++
      const branches = [{ cond: expr(), body: [] as Stmt[] }]
      want('THEN')
      branches[0].body = block('ELSIF', 'ELSE', 'END_IF')
      let els: Stmt[] | undefined
      for (;;) {
        if (kw('ELSIF')) { p++; const cond = expr(); want('THEN'); branches.push({ cond, body: block('ELSIF', 'ELSE', 'END_IF') }); continue }
        if (kw('ELSE')) { p++; els = block('END_IF'); }
        break
      }
      want('END_IF'); semi()
      return { line, s: 'if', branches, else: els }
    }
    if (kw('CASE')) {
      p++
      const value = expr()
      want('OF')
      const cases: { labels: [number, number][]; body: Stmt[] }[] = []
      let els: Stmt[] | undefined
      while (!kw('END_CASE')) {
        if (kw('ELSE')) { p++; els = block('END_CASE'); break }
        const labels: [number, number][] = []
        do {
          const sign = isOp('-') ? (p++, -1) : 1
          const a = next()
          if (a.t !== 'num') throw err(tr('в CASE метка должна быть числом'), a)
          let b = Number(a.v) * sign
          if (isOp('..')) { p++; const bt = next(); if (bt.t !== 'num') throw err(tr('ожидалось число'), bt); b = Number(bt.v) }
          labels.push([Number(a.v) * sign, b])
        } while (isOp(',') && (p++, true))
        want(':', tr('двоеточие :'))
        const body: Stmt[] = []
        while (!kw('END_CASE') && !kw('ELSE') && !(peek().t === 'num' && (toks[p + 1].v === ':' || toks[p + 1].v === ',' || toks[p + 1].v === '..')) && !(isOp('-') && toks[p + 1].t === 'num')) {
          if (peek().t === 'eof') throw err(tr('не хватает END_CASE'))
          body.push(stmt())
        }
        cases.push({ labels, body })
      }
      want('END_CASE'); semi()
      return { line, s: 'case', value, cases, else: els }
    }
    if (kw('FOR')) {
      p++
      const v = target()
      want(':=')
      const from = expr()
      want('TO')
      const to = expr()
      let by: Expr | undefined
      if (kw('BY')) { p++; by = expr() }
      want('DO')
      const body = block('END_FOR')
      want('END_FOR'); semi()
      return { line, s: 'for', v, from, to, by, body }
    }
    if (kw('WHILE')) {
      p++
      const cond = expr()
      want('DO')
      const body = block('END_WHILE')
      want('END_WHILE'); semi()
      return { line, s: 'while', cond, body }
    }
    if (kw('REPEAT')) {
      p++
      const body = block('UNTIL')
      want('UNTIL')
      const cond = expr()
      want('END_REPEAT'); semi()
      return { line, s: 'repeat', cond, body }
    }
    if (kw('EXIT')) { p++; semi(); return { line, s: 'exit' } }
    if (kw('RETURN')) { p++; semi(); return { line, s: 'return' } }
    const tgt = target()
    // "T1".TON( ... )
    if (isOp('.') && toks[p + 1]?.t === 'id' && toks[p + 2]?.v === '(') {
      p++
      const type = next().v.toUpperCase()
      if (!(TIMER_TYPES as readonly string[]).includes(type)) throw err(tr('неизвестный блок {p0}', { p0: type }))
      want('(')
      const ins: Record<string, Expr> = {}
      const outs: Record<string, Target> = {}
      while (!isOp(')')) {
        const name = next()
        if (name.t !== 'id') throw err(tr('ожидалось имя параметра, например IN'), name)
        if (isOp(':=')) { p++; ins[name.v.toUpperCase()] = expr() }
        else if (isOp('=>')) { p++; outs[name.v.toUpperCase()] = target() }
        else throw err(tr('после имени параметра нужно := или =>'))
        if (isOp(',')) p++
        else if (!isOp(')')) throw err(tr('ожидалась запятая или )'))
      }
      p++
      semi()
      if (tgt.e !== 'op') throw err(tr('экземпляр таймера пишется в кавычках, например "T1"'))
      return { line, s: 'call', inst: tgt.text.replace(/^"(.*)"$/, '$1'), type, ins, outs }
    }
    if (isOp('(')) {
      p++
      want(')')
      semi()
      if (tgt.e !== 'op') throw err(tr('вызов блока пишется в кавычках, например "Band_FC"();'))
      return { line, s: 'fc', name: tgt.text.replace(/^"(.*)"$/, '$1') }
    }
    if (isOp('=')) throw err(tr('присваивание пишется := , а = это сравнение'))
    want(':=', tr(':= (присваивание)'))
    const value = expr()
    semi()
    return { line, s: 'set', target: tgt, value }
  }

  const prog: Stmt[] = []
  while (peek().t !== 'eof') prog.push(stmt())
  return prog
}

/** Timer and counter instances used in a source, with their types. */
export function sclInstances(src: string): { name: string; type: string }[] {
  const out = new Map<string, { name: string; type: string }>()
  for (const m of src.matchAll(/"?([A-Za-z_][\w]*)"?\s*\.\s*(TON|TOF|TP|CTU|CTD)\s*\(/gi)) {
    if (!out.has(m[1].toLowerCase())) out.set(m[1].toLowerCase(), { name: m[1], type: m[2].toUpperCase() })
  }
  return [...out.values()]
}

/** All operands used in a parsed program, for checks before RUN. */
export function walkOperands(prog: Stmt[], f: (text: string, line: number, write: boolean) => void): void {
  const ex = (e: Expr, line: number) => {
    if (e.e === 'op') f(e.text, line, false)
    else if (e.e === 'un') ex(e.x, line)
    else if (e.e === 'bin') { ex(e.a, line); ex(e.b, line) }
  }
  const tg = (t: Target, line: number) => { if (t.e === 'op') f(t.text, line, true) }
  const st = (s: Stmt) => {
    switch (s.s) {
      case 'set': tg(s.target, s.line); ex(s.value, s.line); break
      case 'if': s.branches.forEach(b => { ex(b.cond, s.line); b.body.forEach(st) }); s.else?.forEach(st); break
      case 'case': ex(s.value, s.line); s.cases.forEach(c => c.body.forEach(st)); s.else?.forEach(st); break
      case 'for': tg(s.v, s.line); ex(s.from, s.line); ex(s.to, s.line); if (s.by) ex(s.by, s.line); s.body.forEach(st); break
      case 'while': case 'repeat': ex(s.cond, s.line); s.body.forEach(st); break
      case 'call': Object.values(s.ins).forEach(e => ex(e, s.line)); Object.values(s.outs).forEach(t => tg(t, s.line)); break
    }
  }
  prog.forEach(st)
}
