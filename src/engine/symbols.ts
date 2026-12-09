// Turns operand text into a place in memory: tags, DB fields, timer and counter fields, constants.
import { parseAddress, parseConstant } from './address'
import type { DataBlock, Instance, InstanceType, Project } from './project'
import { type DataType, type MemRef, type Ref, PlcError, SIZE } from './types'

/** Fields of timer and counter instances, as in IEC_TIMER and IEC_COUNTER. */
export const INSTANCE_FIELDS: Record<InstanceType, Record<string, DataType>> = {
  TON: { IN: 'Bool', PT: 'Time', Q: 'Bool', ET: 'Time' },
  TOF: { IN: 'Bool', PT: 'Time', Q: 'Bool', ET: 'Time' },
  TP: { IN: 'Bool', PT: 'Time', Q: 'Bool', ET: 'Time' },
  CTU: { CU: 'Bool', R: 'Bool', PV: 'Int', Q: 'Bool', CV: 'Int' },
  CTD: { CD: 'Bool', LD: 'Bool', PV: 'Int', Q: 'Bool', CV: 'Int' },
  CTUD: { CU: 'Bool', CD: 'Bool', R: 'Bool', LD: 'Bool', PV: 'Int', QU: 'Bool', QD: 'Bool', CV: 'Int' }
}

/** Byte offsets of the DB fields with standard access: Bools are packed into bits, the rest starts on an even byte. */
export function layoutDb(db: DataBlock): { size: number; fields: Map<string, MemRef> } {
  const fields = new Map<string, MemRef>()
  let byte = 0
  let bit = 0
  for (const f of db.fields) {
    if (f.type === 'Bool') {
      fields.set(f.name.toLowerCase(), { kind: 'mem', area: 'DB', db: db.number, byte, bit, type: 'Bool' })
      bit++
      if (bit === 8) { bit = 0; byte++ }
      continue
    }
    if (bit) { bit = 0; byte++ }
    const size = SIZE[f.type]
    if (size > 1 && byte % 2) byte++
    fields.set(f.name.toLowerCase(), { kind: 'mem', area: 'DB', db: db.number, byte, type: f.type })
    byte += size
  }
  if (bit) byte++
  if (byte % 2) byte++
  return { size: Math.max(byte, 2), fields }
}

const unquote = (s: string) => s.replace(/^"(.*)"$/, '$1')

export class Symbols {
  private tags = new Map<string, MemRef>()
  private dbs = new Map<string, { db: DataBlock; fields: Map<string, MemRef> }>()
  private inst = new Map<string, Instance>()
  private cache = new Map<string, Ref>()

  constructor(project: Project) {
    for (const t of project.tags) {
      const key = t.name.toLowerCase()
      if (this.tags.has(key)) throw new PlcError(`Тег "${t.name}" объявлен дважды`)
      const r = parseAddress(t.address)
      if (!r) throw new PlcError(`У тега "${t.name}" неверный адрес ${t.address}`)
      if (r.area === 'DB') throw new PlcError(`Тег "${t.name}": в таблице тегов только адреса %I, %Q и %M`)
      if ((r.type === 'Bool') !== (t.type === 'Bool')) {
        throw new PlcError(`Тег "${t.name}": тип ${t.type} не подходит к адресу ${t.address}`)
      }
      if (r.type !== 'Bool' && SIZE[r.type] !== SIZE[t.type]) {
        throw new PlcError(`Тег "${t.name}": тип ${t.type} занимает ${SIZE[t.type]} байт, а адрес ${t.address} ${SIZE[r.type]}`)
      }
      this.tags.set(key, { ...r, type: t.type })
    }
    for (const db of project.dbs) {
      this.dbs.set(db.name.toLowerCase(), { db, fields: layoutDb(db).fields })
    }
    for (const i of project.instances) {
      const key = i.name.toLowerCase()
      if (this.inst.has(key)) throw new PlcError(`Экземпляр "${i.name}" объявлен дважды`)
      this.inst.set(key, i)
    }
  }

  instance(name: string): Instance | undefined {
    return this.inst.get(unquote(name.trim()).toLowerCase())
  }

  /** Resolves an operand. Throws PlcError with a hint when it cannot. */
  resolve(text: string): Ref {
    const hit = this.cache.get(text)
    if (hit) return hit
    const r = this.resolveRaw(text)
    this.cache.set(text, r)
    return r
  }

  private resolveRaw(text: string): Ref {
    const s = text.trim()
    if (!s) throw new PlcError('Операнд не заполнен: впиши тег или адрес вместо <??.?>')
    const c = parseConstant(s)
    if (c) return c
    if (s.startsWith('%')) {
      const a = parseAddress(s)
      if (!a) throw new PlcError(`Не понимаю адрес ${s}. Примеры: %I0.0, %Q0.1, %M10.0, %MW20`)
      return a
    }
    // "Name".Field or Name.Field
    const dot = /^("[^"]+"|[A-Za-z_Ѐ-ӿ][\wЀ-ӿ]*)\.("[^"]+"|[A-Za-z_][\w]*)$/.exec(s)
    if (dot) {
      const owner = unquote(dot[1]).toLowerCase()
      const field = unquote(dot[2])
      const db = this.dbs.get(owner)
      if (db) {
        const f = db.fields.get(field.toLowerCase())
        if (!f) throw new PlcError(`В блоке данных "${db.db.name}" нет поля ${field}`)
        return f
      }
      const inst = this.inst.get(owner)
      if (inst) {
        const fields = INSTANCE_FIELDS[inst.type]
        const key = Object.keys(fields).find(k => k.toLowerCase() === field.toLowerCase())
        if (!key) throw new PlcError(`У ${inst.type} "${inst.name}" нет выхода ${field}. Есть: ${Object.keys(fields).join(', ')}`)
        return { kind: 'inst', name: inst.name, field: key, type: fields[key] }
      }
      throw new PlcError(`Нет блока данных или экземпляра "${unquote(dot[1])}"`)
    }
    const tag = this.tags.get(unquote(s).toLowerCase())
    if (tag) return tag
    throw new PlcError(`Тег "${unquote(s)}" не найден в таблице тегов`)
  }
}
