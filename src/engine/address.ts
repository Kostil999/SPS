import { tr } from '../i18n'
// Siemens absolute addresses: %I0.0, %QW2, %MD10, %DB1.DBX0.0 and constants: TRUE, 15, T#2s, 16#FF, 1.5
import { type ConstRef, type DataType, type MemRef, PlcError } from './types'

const SIZE_LETTER: Record<string, DataType> = { B: 'Byte', W: 'Word', D: 'DWord' }

const RE_AREA = /^%?([IQM])([BWD]?)(\d+)(?:\.(\d+))?$/i
const RE_DB = /^%?DB(\d+)\.DB([XBWD])(\d+)(?:\.(\d+))?$/i

/** Parses an absolute address. Returns null if the text is not an address at all. */
export function parseAddress(text: string): MemRef | null {
  const s = text.trim()
  let m = RE_AREA.exec(s)
  if (m) {
    const area = m[1].toUpperCase() as 'I' | 'Q' | 'M'
    const size = m[2].toUpperCase()
    const byte = Number(m[3])
    const bit = m[4]
    if (!size) {
      if (bit === undefined) throw new PlcError(tr('В адресе {p0} нет номера бита. Бит пишется через точку: %{p1}{p2}.0', { p0: s, p1: area, p2: byte }))
      return { kind: 'mem', area, byte, bit: checkBit(bit, s), type: 'Bool' }
    }
    if (bit !== undefined) throw new PlcError(tr('{p0}: у байта, слова и двойного слова нет номера бита', { p0: s }))
    return { kind: 'mem', area, byte, type: SIZE_LETTER[size] }
  }
  m = RE_DB.exec(s)
  if (m) {
    const db = Number(m[1])
    const letter = m[2].toUpperCase()
    const byte = Number(m[3])
    const bit = m[4]
    if (letter === 'X') {
      if (bit === undefined) throw new PlcError(tr('В адресе {p0} нет номера бита: %DB{p1}.DBX{p2}.0', { p0: s, p1: db, p2: byte }))
      return { kind: 'mem', area: 'DB', db, byte, bit: checkBit(bit, s), type: 'Bool' }
    }
    if (bit !== undefined) throw new PlcError(tr('{p0}: у байта, слова и двойного слова нет номера бита', { p0: s }))
    return { kind: 'mem', area: 'DB', db, byte, type: SIZE_LETTER[letter] }
  }
  return null
}

function checkBit(bit: string, s: string): number {
  const n = Number(bit)
  if (n > 7) throw new PlcError(tr('{p0}: в байте только биты 0..7', { p0: s }))
  return n
}

/** Writes an address back as text, the way TIA Portal shows it. */
export function formatAddress(r: MemRef): string {
  const letter = r.type === 'Bool' ? '' : r.type === 'Byte' ? 'B' : r.type === 'Word' || r.type === 'Int' ? 'W' : 'D'
  if (r.area === 'DB') {
    return r.type === 'Bool' ? `%DB${r.db}.DBX${r.byte}.${r.bit}` : `%DB${r.db}.DB${letter}${r.byte}`
  }
  return r.type === 'Bool' ? `%${r.area}${r.byte}.${r.bit}` : `%${r.area}${letter}${r.byte}`
}

const TIME_PART = /(\d+(?:\.\d+)?)(ms|s|m|h|d)/gi
const TIME_MS: Record<string, number> = { ms: 1, s: 1000, m: 60000, h: 3600000, d: 86400000 }

/** Parses a constant. Returns null if the text is not a constant. */
export function parseConstant(text: string): ConstRef | null {
  const s = text.trim()
  const up = s.toUpperCase()
  if (up === 'TRUE') return { kind: 'const', value: true, type: 'Bool' }
  if (up === 'FALSE') return { kind: 'const', value: false, type: 'Bool' }
  const t = /^(?:T|TIME)#(.+)$/i.exec(s)
  if (t) {
    const body = t[1].replace(/_/g, '')
    let ms = 0
    let rest = body
    for (const p of body.matchAll(TIME_PART)) {
      ms += Number(p[1]) * TIME_MS[p[2].toLowerCase()]
      rest = rest.replace(p[0], '')
    }
    if (rest !== '' || body === '') throw new PlcError(tr('Не понимаю время {p0}. Пример: T#2s, T#500ms, T#1m30s', { p0: s }))
    return { kind: 'const', value: Math.round(ms), type: 'Time' }
  }
  const hex = /^16#([0-9A-F_]+)$/i.exec(s)
  if (hex) return { kind: 'const', value: parseInt(hex[1].replace(/_/g, ''), 16), type: 'DInt' }
  const bin = /^2#([01_]+)$/.exec(s)
  if (bin) return { kind: 'const', value: parseInt(bin[1].replace(/_/g, ''), 2), type: 'DInt' }
  if (/^[+-]?\d+$/.test(s)) {
    const n = Number(s)
    return { kind: 'const', value: n, type: n >= -32768 && n <= 32767 ? 'Int' : 'DInt' }
  }
  if (/^[+-]?\d+\.\d+(?:e[+-]?\d+)?$/i.test(s)) return { kind: 'const', value: Number(s), type: 'Real' }
  return null
}

/** Formats a value for the online view. */
export function formatValue(v: number | boolean, type: DataType): string {
  if (type === 'Bool') return v ? 'TRUE' : 'FALSE'
  if (type === 'Time') return formatTime(Number(v))
  if (type === 'Real') return Number(v).toFixed(2)
  if (type === 'Byte') return '16#' + Number(v).toString(16).toUpperCase().padStart(2, '0')
  if (type === 'Word' || type === 'DWord') return '16#' + (Number(v) >>> 0).toString(16).toUpperCase().padStart(type === 'Word' ? 4 : 8, '0')
  return String(v)
}

export function formatTime(ms: number): string {
  if (ms === 0) return 'T#0ms'
  let rest = Math.abs(ms)
  let out = ms < 0 ? '-' : ''
  for (const [unit, size] of [['h', 3600000], ['m', 60000], ['s', 1000], ['ms', 1]] as const) {
    const n = Math.floor(rest / size)
    if (n) { out += `${n}${unit}`; rest -= n * size }
  }
  return 'T#' + out
}
