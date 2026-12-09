import { CONTENT } from '../content'
import type { Challenge, Lesson, World } from '../content/types'
import { WORLDS, type WorldMeta } from './worlds'

export function findLesson(id: string): { lesson: Lesson; world: World; meta: WorldMeta; index: number } | null {
  for (const meta of WORLDS) {
    const world = CONTENT[meta.id]
    const index = world?.lessons.findIndex(l => l.id === id) ?? -1
    if (world && index >= 0) return { lesson: world.lessons[index], world, meta, index }
  }
  return null
}

export function findChallenge(id: string): { ch: Challenge; world: World; meta: WorldMeta; index: number } | null {
  for (const meta of WORLDS) {
    const world = CONTENT[meta.id]
    const index = world?.challenges.findIndex(c => c.id === id) ?? -1
    if (world && index >= 0) return { ch: world.challenges[index], world, meta, index }
  }
  return null
}
