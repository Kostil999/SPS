// Builds the starting project for a lesson or a challenge: tag table from the machine wiring plus extra tags.
import { type Block, type Network, type Project, type Tag, emptyNetwork, parseAddress } from '../engine'
import type { Line } from '../sim/line'

export function machineTags(line: Line): Tag[] {
  return [...line.inputs, ...line.outputs].map(p => {
    const r = parseAddress(p.address)
    return { name: p.tag, type: r && r.type !== 'Bool' ? 'Int' : 'Bool', address: p.address, comment: p.label }
  })
}

export interface StartSpec {
  tags?: Tag[]
  lang?: 'KOP' | 'SCL'
  start?: Network[]
  startScl?: string
}

export function startProject(line: Line, spec: StartSpec): Project {
  const tags = [...machineTags(line), ...(spec.tags ?? [])]
  const ob1: Block = spec.lang === 'SCL'
    ? { name: 'Main', kind: 'OB', number: 1, lang: 'SCL', networks: [], source: spec.startScl ?? '' }
    : { name: 'Main', kind: 'OB', number: 1, lang: 'KOP', networks: spec.start ? structuredClone(spec.start) : [emptyNetwork()] }
  return { tags, dbs: [], instances: [], blocks: [ob1] }
}

export interface LessonLike extends StartSpec {
  steps: { solution?: Network[]; solutionScl?: string; replaces?: boolean; check?: unknown }[]
}

/** The sample program after a lesson step is done: start program plus the solutions of steps 0..step. */
export function lessonSolutionAt(lesson: LessonLike, step: number): { networks: Network[]; source: string } {
  let networks: Network[] = lesson.start ? [...lesson.start] : []
  let source = lesson.startScl ?? ''
  for (const s of lesson.steps.slice(0, step + 1)) {
    if (!s.check) continue
    if (lesson.lang === 'SCL' && s.solutionScl) source = s.replaces ? s.solutionScl : `${source}\n${s.solutionScl}`
    else if (s.solution) networks = s.replaces ? [...s.solution] : [...networks, ...s.solution]
  }
  return { networks: structuredClone(networks.length ? networks : [emptyNetwork()]), source: source.trim() + '\n' }
}

/** Puts a sample program into a project, keeping its tags. */
export function withSolution(p: Project, sol: { networks?: Network[]; source?: string }): Project {
  const b = p.blocks[0]
  const nb = b.lang === 'SCL' ? { ...b, source: sol.source ?? b.source } : { ...b, networks: structuredClone(sol.networks ?? b.networks) }
  return { ...p, blocks: [nb, ...p.blocks.slice(1)] }
}
