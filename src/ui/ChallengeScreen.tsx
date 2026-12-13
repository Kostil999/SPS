import { tr } from '../i18n'
import { useMemo, useState } from 'react'
import { type Project, countElements } from '../engine'
import { makeMachine } from '../content/machines'
import type { CheckResult } from '../game/check'
import { findChallenge } from '../game/lookup'
import { XP, bumpStreak, dailyIds, starsFor, today } from '../game/progress'
import { startProject, withSolution } from '../game/projects'
import { Hints } from './Hints'
import { CONTENT } from '../content'
import { go } from './nav'
import { Rich } from './Rich'
import { setProgress, useProgress } from './store'
import { Workbench } from './Workbench'

/** Size of a solution: elements in KOP, statements (lines with ;) in SCL. */
export function solutionSize(p: Project): number {
  const b = p.blocks[0]
  if (b.lang === 'SCL') return (b.source ?? '').split('\n').filter(l => /;\s*(\/\/.*)?$/.test(l.trim())).length
  return countElements(b)
}

export function ChallengeScreen({ id, daily }: { id: string; daily?: boolean }) {
  const found = findChallenge(id)
  const progress = useProgress()
  const [result, setResult] = useState<CheckResult | null>(null)
  const [won, setWon] = useState<number | null>(null)
  const [usedAnswer, setUsedAnswer] = useState(false)
  const fixed = useMemo(() => (found ? new Set(startProject(makeMachine(found.ch.machine), found.ch).tags.map(t => t.name)) : new Set<string>()), [found])
  if (!found) return <div className="empty-screen">{tr('Задача не найдена.')} <a href="#/">{tr('На главную')}</a></div>
  const { ch, meta, world, index } = found
  const fresh = () => startProject(makeMachine(ch.machine), ch)
  const project: Project = progress.code[id] ?? fresh()
  const best = progress.stars[id] ?? 0
  const setProject = (p: Project) => setProgress(x => ({ ...x, code: { ...x.code, [id]: p } }))

  const onCheck = (r: CheckResult) => {
    setResult(r)
    if (!r.ok) return
    const stars = usedAnswer ? 1 : starsFor(solutionSize(project), ch.par)
    setWon(stars)
    setProgress(x => {
      const old = x.stars[id] ?? 0
      let next = { ...x, stars: { ...x.stars, [id]: Math.max(old, stars) }, xp: x.xp + Math.max(0, stars - old) * XP.star }
      const day = today()
      const ids = x.daily.day === day ? x.daily.ids : dailyIds(x, CONTENT, day)
      if (ids.includes(id) && !(x.daily.day === day && x.daily.done.includes(id))) {
        const done = [...(x.daily.day === day ? x.daily.done : []), id]
        next = { ...next, daily: { day, ids, done }, xp: next.xp + (done.length === ids.length ? XP.daily : 0) }
      }
      return bumpStreak(next)
    })
  }

  const nextCh = world.challenges[index + 1]
  const top = (
    <section className="lesson-card">
      <div className="lesson-head">
        <button className="back" onClick={() => go(daily ? { name: 'home' } : { name: 'world', id: world.id })} aria-label={tr('Назад')}>‹</button>
        <div>
          <div className="kicker">{daily ? tr('Ежедневная миссия · ') : ''}{tr('Мир {n}', { n: meta.n })} · {ch.bug ? tr('найди ошибку') : tr('испытание')} {index + 1}</div>
          <h2>{ch.title}</h2>
        </div>
        <span className="stars">{[1, 2, 3].map(i => <span key={i} className={i <= best ? 'on' : ''}>★</span>)}</span>
      </div>
      <Rich text={ch.text} />
      <p className="dim">{tr('Норма: {n}', { n: ch.par })} {ch.lang === 'SCL' ? tr('строк с ;') : tr('элементов')}. {tr('Сейчас: {n}.', { n: solutionSize(project) })}</p>
      <Hints key={id} src={ch} project={project}
        onApply={() => { setProject(withSolution(project, { networks: ch.solution, source: ch.solutionScl })); setUsedAnswer(true); setResult(null) }} />
      <div className="lesson-nav">
        <button className="ghost" onClick={() => { if (confirmReset()) { setProject(fresh()); setResult(null) } }}>{tr('Начать заново')}</button>
      </div>
      {won !== null && (
        <div className="win">
          <div className="win-stars">{[1, 2, 3].map(i => <span key={i} className={i <= won ? 'on' : ''}>★</span>)}</div>
          <p>{usedAnswer ? tr('Работает. С готовым ответом даётся одна звезда, попробуй потом сам.') : won === 3 ? tr('Чисто, по норме.') : tr('Работает. Норма {par}, у тебя {n}: можно короче.', { par: ch.par, n: solutionSize(project) })}</p>
          <div className="lesson-nav">
            {daily ? <button className="primary" onClick={() => go({ name: 'home' })}>{tr('К миссии')}</button>
              : nextCh ? <button className="primary" onClick={() => go({ name: 'challenge', id: nextCh.id })}>{tr('Следующее')}</button>
                : <button className="primary" onClick={() => go({ name: 'world', id: world.id })}>{tr('К миру')}</button>}
            <button className="ghost" onClick={() => setWon(null)}>{tr('Остаться')}</button>
          </div>
        </div>
      )}
    </section>
  )
  return (
    <div className={`screen theme-${meta.theme}`}>
      <Workbench machine={ch.machine} project={project} onProject={setProject} check={ch.check} onCheck={onCheck} result={result} top={top} fixedTags={fixed} />
    </div>
  )
}

// the reset question is a small inline confirm without browser dialogs
let armedAt = 0
function confirmReset(): boolean {
  const now = Date.now()
  if (now - armedAt < 3000) { armedAt = 0; return true }
  armedAt = now
  const el = document.activeElement as HTMLElement | null
  if (el) { const t = el.textContent; el.textContent = tr('Нажми ещё раз'); setTimeout(() => { el.textContent = t }, 3000) }
  return false
}
