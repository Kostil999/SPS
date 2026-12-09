// Program model shared by all editors. KOP and FUP are two views of the same networks:
// a series chain is an AND, a parallel branch is an OR. SCL will compile into the same blocks later.
// Operands are kept as text ("Taster", %I0.0, "Band".Laeuft, T#2s) and are linked when the program is loaded.

export type Operand = string

export type CmpOp = '==' | '<>' | '>' | '<' | '>=' | '<='
export type MathFn = 'ADD' | 'SUB' | 'MUL' | 'DIV' | 'MOD'

/** Elements of the left part of a rung: they pass power (VKE / RLO) from left to right. */
export type Elem =
  /** Normally open contact -| |- */
  | { k: 'NO'; id: string; op: Operand }
  /** Normally closed contact -|/|- */
  | { k: 'NC'; id: string; op: Operand }
  /** Positive edge -|P|- : one cycle of power when op goes 0 -> 1. mem keeps the old state. */
  | { k: 'P'; id: string; op: Operand; mem: Operand }
  /** Negative edge -|N|- */
  | { k: 'N'; id: string; op: Operand; mem: Operand }
  /** Inverts the power -|NOT|- */
  | { k: 'NOT'; id: string }
  /** Compare box: passes power when the comparison holds */
  | { k: 'CMP'; id: string; cmp: CmpOp; a: Operand; b: Operand }
  /** IEC timers: IN is the power from the left, Q goes to the right */
  | { k: 'TON' | 'TOF' | 'TP'; id: string; inst: string; pt: Operand; et?: Operand }
  /** Up counter: CU is the power from the left */
  | { k: 'CTU'; id: string; inst: string; pv: Operand; r?: Operand; cv?: Operand }
  /** Down counter: CD is the power from the left */
  | { k: 'CTD'; id: string; inst: string; pv: Operand; ld?: Operand; cv?: Operand }
  /** Elements one after another (AND) */
  | { k: 'SER'; id: string; items: Elem[] }
  /** Branches side by side (OR) */
  | { k: 'PAR'; id: string; branches: Elem[] }

/** Elements on the right end of a rung. All of them get the same power. */
export type Out =
  /** Coil -( )- */
  | { k: 'COIL'; id: string; op: Operand }
  /** Negated coil -(/)- */
  | { k: 'NCOIL'; id: string; op: Operand }
  /** Set -(S)- */
  | { k: 'S'; id: string; op: Operand }
  /** Reset -(R)- */
  | { k: 'R'; id: string; op: Operand }
  /** MOVE box with EN */
  | { k: 'MOVE'; id: string; in: Operand; out: Operand }
  /** ADD, SUB, MUL, DIV, MOD with EN */
  | { k: 'MATH'; id: string; fn: MathFn; a: Operand; b: Operand; out: Operand }
  /** Call of another block (FC) */
  | { k: 'CALL'; id: string; block: string }

export interface Network {
  id: string
  title?: string
  comment?: string
  /** Left part. An empty SER means the rung starts right at the power rail. */
  logic: Elem
  outputs: Out[]
}

export type BlockKind = 'OB' | 'FC'
export type Lang = 'KOP' | 'FUP' | 'SCL'

export interface Block {
  name: string
  kind: BlockKind
  number: number
  lang: Lang
  title?: string
  networks: Network[]
  /** SCL source text for lang = SCL */
  source?: string
}

/** Power of one element in the last cycle, for the online view. */
export interface Flow {
  in: boolean
  out: boolean
}

// ---------- small builders, used by lessons and tests ----------

let seq = 0
const session = Math.random().toString(36).slice(2, 6)
/** New unique element id. Unique across sessions too, so saved programs never clash with new elements. */
export const nid = (p: string) => `${p}${session}${(++seq).toString(36)}`

export const NO = (op: Operand): Elem => ({ k: 'NO', id: nid('e'), op })
export const NC = (op: Operand): Elem => ({ k: 'NC', id: nid('e'), op })
export const P = (op: Operand, mem: Operand): Elem => ({ k: 'P', id: nid('e'), op, mem })
export const N = (op: Operand, mem: Operand): Elem => ({ k: 'N', id: nid('e'), op, mem })
export const NOT = (): Elem => ({ k: 'NOT', id: nid('e') })
export const CMP = (cmp: CmpOp, a: Operand, b: Operand): Elem => ({ k: 'CMP', id: nid('e'), cmp, a, b })
export const TON = (inst: string, pt: Operand, et?: Operand): Elem => ({ k: 'TON', id: nid('e'), inst, pt, et })
export const TOF = (inst: string, pt: Operand, et?: Operand): Elem => ({ k: 'TOF', id: nid('e'), inst, pt, et })
export const TP = (inst: string, pt: Operand, et?: Operand): Elem => ({ k: 'TP', id: nid('e'), inst, pt, et })
export const CTU = (inst: string, pv: Operand, r?: Operand, cv?: Operand): Elem => ({ k: 'CTU', id: nid('e'), inst, pv, r, cv })
export const CTD = (inst: string, pv: Operand, ld?: Operand, cv?: Operand): Elem => ({ k: 'CTD', id: nid('e'), inst, pv, ld, cv })
export const SER = (...items: Elem[]): Elem => ({ k: 'SER', id: nid('s'), items })
export const PAR = (...branches: Elem[]): Elem => ({ k: 'PAR', id: nid('p'), branches })

export const COIL = (op: Operand): Out => ({ k: 'COIL', id: nid('o'), op })
export const NCOIL = (op: Operand): Out => ({ k: 'NCOIL', id: nid('o'), op })
export const SET = (op: Operand): Out => ({ k: 'S', id: nid('o'), op })
export const RESET = (op: Operand): Out => ({ k: 'R', id: nid('o'), op })
export const MOVE = (inp: Operand, out: Operand): Out => ({ k: 'MOVE', id: nid('o'), in: inp, out })
export const MATH = (fn: MathFn, a: Operand, b: Operand, out: Operand): Out => ({ k: 'MATH', id: nid('o'), fn, a, b, out })
export const CALL = (block: string): Out => ({ k: 'CALL', id: nid('o'), block })

export const rung = (logic: Elem, outputs: Out[], title?: string): Network => ({ id: nid('n'), title, logic, outputs })
