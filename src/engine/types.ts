// Basic types of the PLC simulator. Pure TypeScript: no DOM, no React.

export type DataType = 'Bool' | 'Byte' | 'Word' | 'DWord' | 'Int' | 'DInt' | 'Real' | 'Time'

export type Area = 'I' | 'Q' | 'M' | 'DB'

/** Size of a data type in bytes (Bool counts as 0: it lives in one bit). */
export const SIZE: Record<DataType, number> = {
  Bool: 0, Byte: 1, Word: 2, DWord: 4, Int: 2, DInt: 4, Real: 4, Time: 4
}

/** A resolved place in memory. */
export interface MemRef {
  kind: 'mem'
  area: Area
  /** DB number for area DB */
  db?: number
  byte: number
  /** Bit 0..7 for Bool */
  bit?: number
  type: DataType
}

/** A field of a timer or counter instance, for example "T_Band".Q */
export interface InstRef {
  kind: 'inst'
  name: string
  field: string
  type: DataType
}

export interface ConstRef {
  kind: 'const'
  value: number | boolean
  type: DataType
}

export type Ref = MemRef | InstRef | ConstRef

export type Value = number | boolean

/** Error with a message for the player (in Russian). */
export class PlcError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PlcError'
  }
}
