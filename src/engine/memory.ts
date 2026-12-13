import { tr } from '../i18n'
// Memory areas of the CPU: process image of inputs (I), outputs (Q), bit memory (M), data blocks (DB).
// Byte order is big endian, as in S7.
import { type Area, type DataType, type MemRef, type Value, PlcError, SIZE } from './types'
import { formatAddress } from './address'

export const AREA_SIZE = { I: 64, Q: 64, M: 256 }

export class Memory {
  I = new Uint8Array(AREA_SIZE.I)
  Q = new Uint8Array(AREA_SIZE.Q)
  M = new Uint8Array(AREA_SIZE.M)
  DB = new Map<number, Uint8Array>()

  private bytes(r: MemRef): Uint8Array {
    if (r.area === 'DB') {
      const b = this.DB.get(r.db ?? -1)
      if (!b) throw new PlcError(tr('Блока данных DB{p0} нет в программе', { p0: r.db }))
      return b
    }
    return this[r.area as Exclude<Area, 'DB'>]
  }

  /** Checks that the address fits into its area. */
  check(r: MemRef): void {
    const b = this.bytes(r)
    const size = Math.max(1, SIZE[r.type])
    if (r.byte < 0 || r.byte + size > b.length) {
      throw new PlcError(tr('Адрес {p0} за пределами области ({p1} байт)', { p0: formatAddress(r), p1: b.length }))
    }
  }

  read(r: MemRef): Value {
    const b = this.bytes(r)
    return readBytes(b, r.byte, r.type, r.bit)
  }

  write(r: MemRef, v: Value): void {
    const b = this.bytes(r)
    writeBytes(b, r.byte, r.type, v, r.bit)
  }

  clone(): Memory {
    const m = new Memory()
    m.I.set(this.I); m.Q.set(this.Q); m.M.set(this.M)
    for (const [n, b] of this.DB) m.DB.set(n, b.slice())
    return m
  }
}

const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength)

export function readBytes(b: Uint8Array, byte: number, type: DataType, bit = 0): Value {
  const dv = view(b)
  switch (type) {
    case 'Bool': return ((b[byte] >> bit) & 1) === 1
    case 'Byte': return b[byte]
    case 'Word': return dv.getUint16(byte)
    case 'Int': return dv.getInt16(byte)
    case 'DWord': return dv.getUint32(byte)
    case 'DInt': case 'Time': return dv.getInt32(byte)
    case 'Real': return dv.getFloat32(byte)
  }
}

export function writeBytes(b: Uint8Array, byte: number, type: DataType, v: Value, bit = 0): void {
  const dv = view(b)
  const n = typeof v === 'boolean' ? (v ? 1 : 0) : v
  switch (type) {
    case 'Bool':
      if (v) b[byte] |= 1 << bit
      else b[byte] &= ~(1 << bit)
      return
    case 'Byte': b[byte] = n & 0xff; return
    case 'Word': dv.setUint16(byte, n & 0xffff); return
    case 'Int': dv.setInt16(byte, wrapInt(n, 16)); return
    case 'DWord': dv.setUint32(byte, n >>> 0); return
    case 'DInt': case 'Time': dv.setInt32(byte, wrapInt(n, 32)); return
    case 'Real': dv.setFloat32(byte, n); return
  }
}

/** Integer overflow wraps around like on the CPU: 32767 + 1 = -32768 */
export function wrapInt(n: number, bits: 16 | 32): number {
  const t = Math.trunc(n)
  return bits === 16 ? (t << 16) >> 16 : t | 0
}
