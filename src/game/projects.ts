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
