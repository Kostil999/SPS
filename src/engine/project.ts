// What the player builds: the tag table (PLC-Variablen), data blocks and program blocks.
import type { DataType } from './types'
import type { Block } from './ir'

/** A line of the PLC tag table: name, type, address, comment. */
export interface Tag {
  name: string
  type: DataType
  /** Absolute address, for example %I0.0 */
  address: string
  comment?: string
}

export interface DbField {
  name: string
  type: DataType
  initial?: number | boolean
  comment?: string
}

/** Global data block with standard (not optimized) access: fields get fixed offsets. */
export interface DataBlock {
  name: string
  number: number
  fields: DbField[]
}

export type InstanceType = 'TON' | 'TOF' | 'TP' | 'CTU' | 'CTD' | 'CTUD'

/** Instance of a timer or counter (IEC_TIMER / IEC_COUNTER instance DB). */
export interface Instance {
  name: string
  type: InstanceType
}

export interface Project {
  tags: Tag[]
  dbs: DataBlock[]
  instances: Instance[]
  blocks: Block[]
}

export const emptyProject = (): Project => ({ tags: [], dbs: [], instances: [], blocks: [] })
