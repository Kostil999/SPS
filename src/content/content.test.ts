// Every task must be solvable by its solution, and an empty program must fail it.
import { describe, expect, it } from 'vitest'
import { type Network, type Project, emptyNetwork } from '../engine'
import { runCheck } from '../game/check'
import { startProject } from '../game/projects'
import { WORLDS } from '../game/worlds'
import { CONTENT, makeMachine } from './index'

const withNetworks = (p: Project, nets: Network[]): Project => ({ ...p, blocks: [{ ...p.blocks[0], networks: nets.length ? nets : [emptyNetwork()] }] })
const withScl = (p: Project, src: string): Project => ({ ...p, blocks: [{ ...p.blocks[0], source: src }] })

for (const meta of WORLDS) {
  const world = CONTENT[meta.id]
  if (!world) continue
  describe(`${meta.id} ${meta.title}`, () => {
    for (const lesson of world.lessons) {
      it(`lesson ${lesson.id} ${lesson.title}`, () => {
        const base = startProject(makeMachine(lesson.machine), lesson)
        let nets: Network[] = lesson.start ? [...lesson.start] : []
        let src = lesson.startScl ?? ''
        for (const [i, step] of lesson.steps.entries()) {
          if (step.quiz) expect(step.quiz.correct).toBeLessThan(step.quiz.options.length)
          if (!step.check) continue
          const where = `${lesson.id} step ${i + 1}`
          expect(step.solution || step.solutionScl, `${where} has no solution`).toBeTruthy()
          // the program before this step must not pass already
          const before = lesson.lang === 'SCL' ? withScl(base, src) : withNetworks(base, nets)
          expect(runCheck(before, step.check, makeMachine).ok, `${where}: passes without the new code`).toBe(false)
          if (lesson.lang === 'SCL') src = step.replaces ? step.solutionScl! : `${src}\n${step.solutionScl}`
          else nets = step.replaces ? [...step.solution!] : [...nets, ...step.solution!]
          const after = lesson.lang === 'SCL' ? withScl(base, src) : withNetworks(base, nets)
          const r = runCheck(after, step.check, makeMachine)
          expect(r, where).toMatchObject({ ok: true })
        }
      })
    }
    for (const ch of world.challenges) {
      it(`challenge ${ch.id} ${ch.title}`, () => {
        const base = startProject(makeMachine(ch.machine), ch)
        const startP = ch.lang === 'SCL' ? withScl(base, ch.startScl ?? '') : withNetworks(base, ch.start ?? [])
        expect(runCheck(startP, ch.check, makeMachine).ok, `${ch.id}: start program already passes`).toBe(false)
        const sol = ch.lang === 'SCL' ? withScl(base, ch.solutionScl!) : withNetworks(base, ch.solution!)
        const r = runCheck(sol, ch.check, makeMachine)
        expect(r, ch.id).toMatchObject({ ok: true })
      })
    }
  })
}

describe('hints and the answer button', () => {
  it('every task has at least two hints', async () => {
    const { hintLadder } = await import('../game/hints')
    for (const meta of WORLDS) {
      const world = CONTENT[meta.id]
      if (!world) continue
      for (const l of world.lessons) for (const [i, s] of l.steps.entries()) if (s.check) expect(hintLadder(s).length, `${l.id} step ${i + 1}`).toBeGreaterThanOrEqual(2)
      for (const c of world.challenges) expect(hintLadder(c).length, c.id).toBeGreaterThanOrEqual(2)
    }
  })
  it('the answer put into the program passes the step', async () => {
    const { lessonSolutionAt, withSolution } = await import('../game/projects')
    for (const meta of WORLDS) {
      const world = CONTENT[meta.id]
      if (!world) continue
      for (const l of world.lessons) {
        const last = l.steps.map((s, i) => (s.check ? i : -1)).filter(i => i >= 0).pop()
        if (last === undefined) continue
        const p = withSolution(startProject(makeMachine(l.machine), l), lessonSolutionAt(l, last))
        expect(runCheck(p, l.steps[last].check!, makeMachine).ok, l.id).toBe(true)
      }
    }
  })
})
