import { tr } from '../i18n'
import { useMemo, useState } from 'react'
import { Plc, type Project, withInstances } from '../engine'
import { makeMachine } from '../content/machines'
import type { CheckResult } from '../game/check'
import { findLesson } from '../game/lookup'
import { XP, bumpStreak } from '../game/progress'
import { lessonSolutionAt, startProject, withSolution } from '../game/projects'
import { Hints } from './Hints'
import { KopView } from './kop/Kop'
import { go } from './nav'
import { Rich } from './Rich'
import { setProgress, useProgress } from './store'
import { Workbench } from './Workbench'

export function LessonScreen({ id }: { id: string }) {
  const found = findLesson(id)
  const progress = useProgress()
  const [result, setResult] = useState<CheckResult | null>(null)
  const [passed, setPassed] = useState<Record<number, boolean>>({})
  const [answer, setAnswer] = useState<number | null>(null)
  const machineTags = useMemo(() => (found ? new Set(startProject(makeMachine(found.lesson.machine), found.lesson).tags.map(t => t.name)) : new Set<string>()), [found])
  if (!found) return <div className="empty-screen">{tr('Урок не найден.')} <a href="#/">{tr('На главную')}</a></div>
  const { lesson, meta, world, index } = found
  const project: Project = progress.code[id] ?? startProject(makeMachine(lesson.machine), lesson)
  const stepIdx = Math.min(progress.step[id] ?? 0, lesson.steps.length - 1)
  const step = lesson.steps[stepIdx]
  const done = Boolean(progress.lessons[id])
  const stepOk = !step.check && !step.quiz ? true : step.quiz ? answer === step.quiz.correct : Boolean(passed[stepIdx]) || (done && stepIdx < lesson.steps.length)
  const last = stepIdx === lesson.steps.length - 1

  const setProject = (p: Project) => setProgress(x => ({ ...x, code: { ...x.code, [id]: p } }))
  const goStep = (i: number) => {
    setProgress(x => ({ ...x, step: { ...x.step, [id]: i } }))
    setResult(null); setAnswer(null)
    scrollTo({ top: 0, behavior: 'smooth' })
  }
  const finish = () => {
    setProgress(x => {
      const first = !x.lessons[id]
      return bumpStreak({ ...x, lessons: { ...x.lessons, [id]: true }, xp: x.xp + (first ? XP.lesson : 0), step: { ...x.step, [id]: 0 } })
    })
    const next = world.lessons[index + 1]
    go(next ? { name: 'lesson', id: next.id } : { name: 'world', id: world.id })
  }

  const example = step.example ? new Plc(withInstances({ tags: [], dbs: [], instances: [], blocks: [{ name: 'Beispiel', kind: 'OB', number: 1, lang: 'KOP', networks: step.example.networks }] })) : null

  const top = (
    <section className="lesson-card">
      <div className="lesson-head">
        <button className="back" onClick={() => go({ name: 'world', id: world.id })} aria-label={tr('Назад')}>‹</button>
        <div>
          <div className="kicker">{tr('Мир {n}', { n: meta.n })} · {meta.title} · {tr('урок {n}', { n: index + 1 })}</div>
          <h2>{lesson.title}</h2>
        </div>
      </div>
      <div className="dots">
        {lesson.steps.map((_, i) => (
          <button key={i} className={`dot${i === stepIdx ? ' on' : ''}${i < stepIdx || done ? ' done' : ''}`} disabled={i > stepIdx && !done} onClick={() => goStep(i)} aria-label={tr('Шаг {n}', { n: i + 1 })} />
        ))}
      </div>
      <Rich text={step.text} />
      {step.image && (
        <a className="lesson-img" href={import.meta.env.BASE_URL + step.image.src} target="_blank" rel="noreferrer">
          <img src={import.meta.env.BASE_URL + step.image.src} alt={step.image.alt} loading="lazy" />
        </a>
      )}
      {example && step.example && (
        <div className="example">
          <div className="example-label">{tr('Пример на других данных')}</div>
          {step.example.scl
            ? <pre className="rich-code">{step.example.scl}</pre>
            : <KopView block={example.project.blocks[0]} plc={example} online={false} title="" />}
        </div>
      )}
      {step.quiz && (
        <div className="quiz">
          <b>{step.quiz.q}</b>
          {step.quiz.options.map((o, i) => (
            <button key={i} className={`quiz-opt${answer === i ? (i === step.quiz!.correct ? ' ok' : ' bad') : ''}`} onClick={() => setAnswer(i)}>{o}</button>
          ))}
          {answer !== null && <p className={answer === step.quiz.correct ? 'ok-text' : 'bad-text'}>{answer === step.quiz.correct ? tr('Верно. ') : tr('Не совсем. ')}{step.quiz.explain}</p>}
        </div>
      )}
      {step.task && (
        <div className="task">
          <div className="task-label">{tr('Задание')}</div>
          <p>{step.task}</p>
          <Hints key={`${id}:${stepIdx}`} src={step} project={project}
            onApply={() => setProject(withSolution(project, lessonSolutionAt(lesson, stepIdx)))} />
        </div>
      )}
      <div className="lesson-nav">
        {stepIdx > 0 && <button className="ghost" onClick={() => goStep(stepIdx - 1)}>{tr('Назад')}</button>}
        {!last && <button className="primary" disabled={!stepOk} onClick={() => goStep(stepIdx + 1)}>{tr('Дальше')}</button>}
        {last && <button className="primary" disabled={!stepOk} onClick={finish}>{tr('Урок пройден')}</button>}
        {step.check && !stepOk && <span className="dim">{tr('Сначала реши задание и нажми Проверить')}</span>}
      </div>
    </section>
  )

  return (
    <div className={`screen theme-${meta.theme}`}>
      <Workbench
        machine={lesson.machine}
        project={project}
        onProject={setProject}
        check={step.check}
        onCheck={r => { setResult(r); if (r.ok) setPassed(p => ({ ...p, [stepIdx]: true })) }}
        result={step.check ? result : null}
        top={top}
        fixedTags={machineTags}
      />
    </div>
  )
}
