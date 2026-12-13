// Operand input: type a tag or an address, or tap one of the suggested tags.
import { tr } from '../../i18n'
import { useState } from 'react'
import { type Plc, type Project, parseAddress, parseConstant } from '../../engine'

interface Props {
  label: string
  value: string
  kind: 'bool' | 'num' | 'time' | 'any'
  write?: boolean
  project: Project
  plc: Plc
  onChange(v: string): void
}

export function TagField({ label, value, kind, write, project, plc, onChange }: Props) {
  const [focus, setFocus] = useState(false)
  const q = value.replace(/"/g, '').toLowerCase()
  const fits = (t: { type: string; address: string }) => {
    if (write && t.address.toUpperCase().startsWith('%I')) return false
    if (kind === 'bool') return t.type === 'Bool'
    if (kind === 'num') return t.type !== 'Bool'
    if (kind === 'time') return t.type === 'Time' || t.type === 'DInt'
    return true
  }
  const tags = project.tags.filter(fits)
  const shown = (focus && q ? tags.filter(t => t.name.toLowerCase().includes(q) || t.address.toLowerCase().includes(q)) : tags).slice(0, 14)
  let problem = ''
  if (value) {
    try { plc.syms.resolve(value) } catch (e) {
      // a tag that was just added is not in the loaded CPU yet: check against the table
      const known = project.tags.some(t => t.name.toLowerCase() === value.replace(/"/g, '').toLowerCase()) || parseAddress(value) || parseConstant(value)
      if (!known && !/\./.test(value)) problem = (e as Error).message
    }
  }
  return (
    <div className="field">
      <span>{label}</span>
      <input value={value} spellCheck={false} autoCapitalize="off" autoCorrect="off" placeholder={kind === 'time' ? 'T#2s' : kind === 'num' ? tr('число или тег') : tr('тег или %адрес')}
        onFocus={() => setFocus(true)} onBlur={() => setTimeout(() => setFocus(false), 150)}
        onChange={e => onChange(e.target.value)} />
      {problem && <em className="field-err">{problem}</em>}
      <div className="chips">
        {kind === 'time' && ['T#500ms', 'T#1s', 'T#2s', 'T#3s', 'T#5s'].map(t => <button key={t} className="chip" onClick={() => onChange(t)}>{t}</button>)}
        {shown.map(t => (
          <button key={t.name} className={`chip${value.replace(/"/g, '') === t.name ? ' on' : ''}`} onClick={() => onChange(t.name)}>
            {t.name}<small>{t.address}</small>
          </button>
        ))}
      </div>
    </div>
  )
}
