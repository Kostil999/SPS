import { tr } from '../i18n'
import { useMemo, useState } from 'react'
import type { Project } from '../engine'
import { MACHINE_DEFS, makeMachine } from '../content/machines'
import { startProject } from '../game/projects'
import { go } from './nav'
import { setProgress, useProgress } from './store'
import { Workbench } from './Workbench'

export function Sandbox({ machine }: { machine: string }) {
  const m = MACHINE_DEFS[machine] ? machine : 'band'
  const p = useProgress()
  const [lang, setLang] = useState<'KOP' | 'SCL'>('KOP')
  const key = `sandbox:${m}:${lang}`
  const fixed = useMemo(() => new Set(startProject(makeMachine(m), {}).tags.map(t => t.name)), [m])
  const project: Project = p.code[key] ?? startProject(makeMachine(m), { lang, startScl: lang === 'SCL' ? tr('// SCL: например\n// "M1_Band" := "S1_Start";\n') : undefined })
  const top = (
    <section className="lesson-card">
      <div className="lesson-head">
        <button className="back" onClick={() => go({ name: 'home' })} aria-label={tr('Назад')}>‹</button>
        <div>
          <div className="kicker">{tr('Песочница')}</div>
          <h2>{MACHINE_DEFS[m].title}</h2>
        </div>
      </div>
      <div className="tabs">
        <select value={m} onChange={e => go({ name: 'sandbox', machine: e.target.value })} aria-label={tr('Машина')}>
          {Object.values(MACHINE_DEFS).map(d => <option key={d.id} value={d.id}>{d.title}</option>)}
        </select>
        <div className="seg">
          <button className={lang === 'KOP' ? 'on' : ''} onClick={() => setLang('KOP')}>KOP / FUP</button>
          <button className={lang === 'SCL' ? 'on' : ''} onClick={() => setLang('SCL')}>SCL</button>
        </div>
      </div>
    </section>
  )
  return (
    <div className="screen theme-band">
      <Workbench key={key} machine={m} project={project} onProject={x => setProgress(q => ({ ...q, code: { ...q.code, [key]: x } }))} top={top} fixedTags={fixed} />
    </div>
  )
}
