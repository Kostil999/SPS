// Hints one by one, then the answer. The answer can be put into the program.
import { tr } from '../i18n'
import { useMemo, useState } from 'react'
import { type Network, type Project, Plc, withInstances } from '../engine'
import { hintLadder, type HintSource } from '../game/hints'
import { KopView } from './kop/Kop'

export function Hints({ src, project, onApply }: {
  src: HintSource
  project: Project
  /** puts the answer into the program */
  onApply: () => void
}) {
  const ladder = useMemo(() => hintLadder(src), [src])
  const [shown, setShown] = useState(0)
  const [answer, setAnswer] = useState(false)
  const [applied, setApplied] = useState(false)
  const hasAnswer = Boolean(src.solution?.length || src.solutionScl)
  if (!ladder.length && !hasAnswer) return null
  return (
    <div className="hints">
      {ladder.slice(0, shown).map((h, i) => (
        <p key={i} className="hint-text"><b>{tr('Подсказка {n}.', { n: i + 1 })}</b> <span className="hint-body">{h}</span></p>
      ))}
      {shown < ladder.length && (
        <button className="link" onClick={() => setShown(shown + 1)}>
          {shown === 0 ? tr('Подсказка') : tr('Ещё подсказка')} ({tr('{a} из {b}', { a: shown + 1, b: ladder.length })})
        </button>
      )}
      {shown >= ladder.length && hasAnswer && !answer && (
        <button className="link" onClick={() => setAnswer(true)}>{tr('Показать ответ')}</button>
      )}
      {answer && (
        <div className="answer">
          <div className="example-label">{tr('Ответ')}</div>
          {src.solution?.length ? <AnswerKop project={project} nets={src.solution} /> : <pre className="rich-code">{src.solutionScl}</pre>}
          <button className="ghost" disabled={applied} onClick={() => { onApply(); setApplied(true) }}>
            {applied ? tr('Ответ в программе') : tr('Вставить ответ в программу')}
          </button>
        </div>
      )}
    </div>
  )
}

function AnswerKop({ project, nets }: { project: Project; nets: Network[] }) {
  const plc = useMemo(() => {
    try {
      return new Plc(withInstances({ ...project, blocks: [{ name: 'Antwort', kind: 'OB', number: 1, lang: 'KOP', networks: nets }] }))
    } catch {
      return new Plc(withInstances({ tags: [], dbs: [], instances: [], blocks: [{ name: 'Antwort', kind: 'OB', number: 1, lang: 'KOP', networks: nets }] }))
    }
  }, [project, nets])
  return <KopView block={plc.project.blocks[0]} plc={plc} online={false} title="" />
}
