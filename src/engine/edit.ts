// Pure editing operations on the program model, used by the KOP and FUP editors.
// Every operation returns a new network (immutable), so undo is just a stack of old values.
import { type Block, type Elem, type Network, type Out, nid } from './ir'
import type { Instance, InstanceType, Project } from './project'
import { sclInstances } from './scl'

export type ElemKind = Elem['k']
export type OutKind = Out['k']

/** Where a new element can go. */
export type Slot =
  | { t: 'ser'; ser: string; index: number }
  | { t: 'out'; net: string; index: number }

export const slotKey = (s: Slot) => (s.t === 'ser' ? `ser:${s.ser}:${s.index}` : `out:${s.net}:${s.index}`)

export function parseSlot(key: string): Slot | null {
  const [t, id, i] = key.split(':')
  if (t === 'ser') return { t, ser: id, index: Number(i) }
  if (t === 'out') return { t, net: id, index: Number(i) }
  return null
}

/** Palette entries: what the player can drag into a rung. */
export type PaletteKind =
  | 'NO' | 'NC' | 'P' | 'N' | 'NOT' | 'CMP' | 'TON' | 'TOF' | 'TP' | 'CTU' | 'CTD'
  | 'COIL' | 'NCOIL' | 'S' | 'R' | 'MOVE' | 'ADD' | 'SUB' | 'MUL' | 'DIV' | 'MOD'

export const OUT_KINDS: PaletteKind[] = ['COIL', 'NCOIL', 'S', 'R', 'MOVE', 'ADD', 'SUB', 'MUL', 'DIV', 'MOD']
export const isOutKind = (k: PaletteKind) => OUT_KINDS.includes(k)

export function cloneDeep<T>(x: T): T {
  return JSON.parse(JSON.stringify(x)) as T
}

/** A fresh element of the given kind with empty operands. */
export function makeElem(k: PaletteKind, project: Project): Elem | Out {
  const id = nid('e')
  switch (k) {
    case 'NO': case 'NC': return { k, id, op: '' }
    case 'P': case 'N': return { k, id, op: '', mem: '' }
    case 'NOT': return { k, id }
    case 'CMP': return { k, id, cmp: '==', a: '', b: '' }
    case 'TON': case 'TOF': case 'TP': return { k, id, inst: freeInstanceName(project, 'T'), pt: 'T#1s' }
    case 'CTU': return { k, id, inst: freeInstanceName(project, 'Z'), pv: '' }
    case 'CTD': return { k, id, inst: freeInstanceName(project, 'Z'), pv: '' }
    case 'COIL': case 'NCOIL': case 'S': case 'R': return { k, id: nid('o'), op: '' }
    case 'MOVE': return { k, id: nid('o'), in: '', out: '' }
    default: return { k: 'MATH', id: nid('o'), fn: k, a: '', b: '', out: '' }
  }
}

function freeInstanceName(project: Project, prefix: string): string {
  const used = new Set(collectInstances(project).map(i => i.name.toLowerCase()))
  for (const i of project.instances) used.add(i.name.toLowerCase())
  let n = 1
  while (used.has(`${prefix}${n}`.toLowerCase())) n++
  return `${prefix}${n}`
}

/** Timer and counter instances used by the elements, so the player never has to declare them by hand. */
export function collectInstances(project: Project): Instance[] {
  const out = new Map<string, Instance>()
  const walk = (e: Elem) => {
    if (e.k === 'TON' || e.k === 'TOF' || e.k === 'TP' || e.k === 'CTU' || e.k === 'CTD') {
      const name = e.inst.replace(/^"(.*)"$/, '$1')
      if (name && !out.has(name.toLowerCase())) out.set(name.toLowerCase(), { name, type: e.k as InstanceType })
    }
    if (e.k === 'SER') e.items.forEach(walk)
    if (e.k === 'PAR') e.branches.forEach(walk)
  }
  for (const b of project.blocks) {
    for (const n of b.networks) walk(n.logic)
    if (b.lang === 'SCL' && b.source) {
      for (const i of sclInstances(b.source)) if (!out.has(i.name.toLowerCase())) out.set(i.name.toLowerCase(), { name: i.name, type: i.type as InstanceType })
    }
  }
  return [...out.values()]
}

/** Project with the instances filled in from the elements (explicit declarations win). */
export function withInstances(project: Project): Project {
  const have = new Set(project.instances.map(i => i.name.toLowerCase()))
  const extra = collectInstances(project).filter(i => !have.has(i.name.toLowerCase()))
  return extra.length ? { ...project, instances: [...project.instances, ...extra] } : project
}

export const emptyNetwork = (): Network => ({ id: nid('n'), logic: { k: 'SER', id: nid('s'), items: [] }, outputs: [] })

// ---------- tree helpers ----------

function mapElem(e: Elem, f: (e: Elem) => Elem): Elem {
  const m = f(e)
  // a replaced element is final: the replacement may contain the old element (a new branch group), so do not map it again
  if (m !== e) return m
  if (m.k === 'SER') return { ...m, items: m.items.map(x => mapElem(x, f)) }
  if (m.k === 'PAR') return { ...m, branches: m.branches.map(x => mapElem(x, f)) }
  return m
}

type Ser = Extract<Elem, { k: 'SER' }>
type Par = Extract<Elem, { k: 'PAR' }>
export interface Hit { elem: Elem; parent?: Ser; index: number; grand?: Par }

/** Finds an element, the series it sits in and, if that series is a branch, the branch group. */
export function findElem(n: Network, id: string): Hit | null {
  const walk = (ser: Ser, grand?: Par): Hit | null => {
    for (let i = 0; i < ser.items.length; i++) {
      const x = ser.items[i]
      if (x.id === id) return { elem: x, parent: ser, index: i, grand }
      if (x.k === 'SER') { const h = walk(x); if (h) return h }
      if (x.k === 'PAR') {
        for (const b of x.branches) {
          if (b.id === id) return { elem: b, index: -1, grand: x }
          if (b.k === 'SER') { const h = walk(b, x); if (h) return h }
        }
      }
    }
    return null
  }
  if (n.logic.id === id) return { elem: n.logic, index: -1 }
  return n.logic.k === 'SER' ? walk(n.logic) : null
}

export function findOut(n: Network, id: string): Out | undefined {
  return n.outputs.find(o => o.id === id)
}

/** Inserts an element into a series (or an output into the right end). */
export function insertAt(n: Network, slot: Slot, item: Elem | Out): Network {
  if (slot.t === 'out') {
    if (slot.net !== n.id) return n
    const outputs = [...n.outputs]
    outputs.splice(slot.index, 0, item as Out)
    return { ...n, outputs }
  }
  return {
    ...n,
    logic: mapElem(n.logic, e => {
      if (e.id !== slot.ser || e.k !== 'SER') return e
      const items = [...e.items]
      items.splice(slot.index, 0, item as Elem)
      return { ...e, items }
    })
  }
}

/** Replaces an element or output by id (property edits). */
export function replace(n: Network, id: string, next: Elem | Out): Network {
  if (n.outputs.some(o => o.id === id)) return { ...n, outputs: n.outputs.map(o => (o.id === id ? (next as Out) : o)) }
  return { ...n, logic: mapElem(n.logic, e => (e.id === id ? (next as Elem) : e)) }
}

/** Removes an element. Empty branches disappear, a branch group with one branch left melts into the series. */
export function remove(n: Network, id: string): Network {
  if (n.outputs.some(o => o.id === id)) return { ...n, outputs: n.outputs.filter(o => o.id !== id) }
  const strip = (e: Elem): Elem => {
    if (e.k === 'SER') {
      const items: Elem[] = []
      for (const x of e.items) {
        if (x.id === id) continue
        const y = strip(x)
        if (y.k === 'PAR' && y.branches.length === 1) {
          const only = y.branches[0]
          if (only.k === 'SER') items.push(...only.items)
          else items.push(only)
        } else if (y.k === 'PAR' && y.branches.length === 0) continue
        else items.push(y)
      }
      return { ...e, items }
    }
    if (e.k === 'PAR') {
      const branches = e.branches.filter(b => b.id !== id).map(strip).filter(b => !(b.k === 'SER' && b.items.length === 0))
      return { ...e, branches }
    }
    return e
  }
  return { ...n, logic: strip(n.logic) }
}

/**
 * Opens a parallel branch around an element: the element becomes the upper branch and an empty branch
 * appears under it. If the element already sits alone in a branch, a new branch is added to that group.
 */
export function addBranch(n: Network, id: string): { net: Network; newSer: string } {
  const found = findElem(n, id)
  if (!found || !found.parent) return { net: n, newSer: '' }
  const newSer: Elem = { k: 'SER', id: nid('s'), items: [] }
  if (found.grand && found.parent.items.length === 1) {
    const par = found.grand
    return {
      net: { ...n, logic: mapElem(n.logic, e => (e.id === par.id && e.k === 'PAR' ? { ...e, branches: [...e.branches, newSer] } : e)) },
      newSer: newSer.id
    }
  }
  const wrapped: Elem = { k: 'PAR', id: nid('p'), branches: [{ k: 'SER', id: nid('s'), items: [found.elem] }, newSer] }
  return { net: { ...n, logic: mapElem(n.logic, e => (e.id === id ? wrapped : e)) }, newSer: newSer.id }
}

/** Number of elements in a block: used for the stars (fewer elements = cleaner solution). */
export function countElements(b: Block): number {
  let c = 0
  const walk = (e: Elem) => {
    if (e.k === 'SER') e.items.forEach(walk)
    else if (e.k === 'PAR') e.branches.forEach(walk)
    else c++
  }
  for (const n of b.networks) { walk(n.logic); c += n.outputs.length }
  return c
}

export function updateBlock(p: Project, name: string, f: (b: Block) => Block): Project {
  return { ...p, blocks: p.blocks.map(b => (b.name === name ? f(b) : b)) }
}

export function updateNetwork(b: Block, id: string, f: (n: Network) => Network): Block {
  return { ...b, networks: b.networks.map(n => (n.id === id ? f(n) : n)) }
}
