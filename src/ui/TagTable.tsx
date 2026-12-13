// PLC tag table (PLC-Variablen): machine tags are fixed by the wiring, own tags can be added.
import { tr } from '../i18n'
import { useState } from 'react'
import { type DataType, type Project, parseAddress } from '../engine'

const TYPES: DataType[] = ['Bool', 'Int', 'DInt', 'Real', 'Time', 'Word']

export function TagTable({ project, fixed, onChange, values }: { project: Project; fixed: Set<string>; onChange(p: Project): void; values?: (name: string) => string }) {
  const [name, setName] = useState('')
  const [addr, setAddr] = useState('%M10.0')
  const [type, setType] = useState<DataType>('Bool')
  let err = ''
  if (name || addr !== '%M10.0') {
    try {
      const r = parseAddress(addr)
      if (!r) err = tr('Адрес вида %M10.0 или %MW20')
      else if (r.area !== 'M' && r.area !== 'Q' && r.area !== 'I') err = tr('В таблице тегов только %I, %Q и %M')
      else if ((r.type === 'Bool') !== (type === 'Bool')) err = type === 'Bool' ? tr('Для Bool нужен адрес бита: %M10.0') : tr('Для числа нужен адрес слова: %MW20 или %MD20')
    } catch (e) { err = (e as Error).message }
    if (!/^[A-Za-z_][\w]*$/.test(name)) err = err || tr('Имя: латиница, цифры и _, без пробелов')
    if (project.tags.some(t => t.name.toLowerCase() === name.toLowerCase())) err = tr('Такой тег уже есть')
  }
  return (
    <div className="tags">
      <table>
        <thead><tr><th>{tr('Имя')}</th><th>{tr('Тип')}</th><th>{tr('Адрес')}</th><th>{values ? tr('Значение') : tr('Комментарий')}</th><th /></tr></thead>
        <tbody>
          {project.tags.map(t => (
            <tr key={t.name}>
              <td><code>{t.name}</code></td>
              <td>{t.type}</td>
              <td><code>{t.address}</code></td>
              <td className="dim">{values ? values(t.name) : t.comment}</td>
              <td>{!fixed.has(t.name) && <button className="ed-btn danger" onClick={() => onChange({ ...project, tags: project.tags.filter(x => x !== t) })}>✕</button>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="tag-add">
        <input placeholder={tr('Имя, например Schritt_1')} value={name} onChange={e => setName(e.target.value)} />
        <select value={type} onChange={e => { const t = e.target.value as DataType; setType(t); setAddr(t === 'Bool' ? '%M10.0' : t === 'Int' || t === 'Word' ? '%MW20' : '%MD30') }}>
          {TYPES.map(t => <option key={t}>{t}</option>)}
        </select>
        <input value={addr} onChange={e => setAddr(e.target.value)} />
        <button className="ed-btn" disabled={!name || Boolean(err)} onClick={() => { onChange({ ...project, tags: [...project.tags, { name, type, address: addr.toUpperCase().replace('%DB', '%DB') }] }); setName('') }}>{tr('Добавить')}</button>
      </div>
      {err && name && <div className="field-err">{err}</div>}
    </div>
  )
}
