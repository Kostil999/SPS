// Player progress and unlock rules. Pure TS: the UI stores it in localStorage.
import type { Project } from '../engine'
import type { World } from '../content/types'
import { WORLDS } from './worlds'

export interface Progress {
  v: 1
  /** finished lessons */
  lessons: Record<string, true>
  /** current step inside an unfinished lesson */
  step: Record<string, number>
  /** best stars per challenge (1..3) */
  stars: Record<string, number>
  xp: number
  /** saved programs per lesson or challenge */
  code: Record<string, Project>
  streak: { day: string; count: number }
  daily: { day: string; ids: string[]; done: string[] }
  settings: { unlockAll: boolean; sound: boolean; cycleMs: number }
}

export const freshProgress = (): Progress => ({
  v: 1, lessons: {}, step: {}, stars: {}, xp: 0, code: {},
  streak: { day: '', count: 0 },
  daily: { day: '', ids: [], done: [] },
  settings: { unlockAll: false, sound: true, cycleMs: 20 }
})

export function normalize(x: unknown): Progress {
  const f = freshProgress()
  if (!x || typeof x !== 'object') return f
  const p = x as Partial<Progress>
  return {
    ...f, ...p,
    settings: { ...f.settings, ...(p.settings ?? {}) },
    streak: { ...f.streak, ...(p.streak ?? {}) },
    daily: { ...f.daily, ...(p.daily ?? {}) }
  } as Progress
}

export const XP = { lesson: 50, star: 20, daily: 30 }

export function worldDone(p: Progress, w: World | undefined): boolean {
  if (!w) return false
  return w.lessons.every(l => p.lessons[l.id]) && w.challenges.every(c => (p.stars[c.id] ?? 0) > 0)
}

export function worldUnlocked(p: Progress, n: number, content: Record<string, World>): boolean {
  const meta = WORLDS.find(w => w.n === n)
  if (n === 1 || p.settings.unlockAll || meta?.open) return true
  const prev = meta?.after ? WORLDS.find(w => w.id === meta.after)! : WORLDS.find(w => w.n === n - 1)!
  return worldDone(p, content[prev.id])
}

export function lessonUnlocked(p: Progress, w: World, i: number): boolean {
  return p.settings.unlockAll || i === 0 || Boolean(p.lessons[w.lessons[i - 1].id])
}

export function challengesUnlocked(p: Progress, w: World): boolean {
  return p.settings.unlockAll || w.lessons.every(l => p.lessons[l.id])
}

export function starsFor(elements: number, par: number): number {
  if (elements <= par) return 3
  if (elements <= par + 3) return 2
  return 1
}

/** Ranks like on the shop floor. */
export const RANKS = [
  { xp: 0, name: 'Praktikant' },
  { xp: 150, name: 'Azubi' },
  { xp: 500, name: 'Bediener' },
  { xp: 1000, name: 'Schichtführer' },
  { xp: 1800, name: 'Instandhalter' },
  { xp: 2800, name: 'Elektriker' },
  { xp: 4000, name: 'SPS-Programmierer' },
  { xp: 5500, name: 'Inbetriebnehmer' },
  { xp: 7500, name: 'Meister' }
]

export function rankOf(xp: number): { name: string; next?: { xp: number; name: string } } {
  let i = 0
  while (i + 1 < RANKS.length && xp >= RANKS[i + 1].xp) i++
  return { name: RANKS[i].name, next: RANKS[i + 1] }
}

export function today(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function hash(s: string): number {
  let h = 2166136261
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return h >>> 0
}

/**
 * Daily mission: three challenges for 10-15 minutes. Two repeats of solved ones (practice keeps it fresh)
 * and the next unsolved one, all from unlocked worlds. The same for the whole day.
 */
export function dailyIds(p: Progress, content: Record<string, World>, day = today()): string[] {
  const open: string[] = []
  const solved: string[] = []
  for (const meta of WORLDS) {
    const w = content[meta.id]
    if (!w || !worldUnlocked(p, meta.n, content) || !challengesUnlocked(p, w)) continue
    for (const c of w.challenges) ((p.stars[c.id] ?? 0) > 0 ? solved : open).push(c.id)
  }
  const pick: string[] = []
  const pool = [...solved]
  let h = hash(day)
  while (pick.length < 2 && pool.length) {
    pick.push(pool.splice(h % pool.length, 1)[0])
    h = hash(String(h))
  }
  if (open.length) pick.push(open[0])
  while (pick.length < 3 && pool.length) pick.push(pool.shift()!)
  return pick
}

export function bumpStreak(p: Progress, day = today()): Progress {
  if (p.streak.day === day) return p
  const y = new Date(day)
  y.setDate(y.getDate() - 1)
  const count = p.streak.day === today(y) ? p.streak.count + 1 : 1
  return { ...p, streak: { day, count } }
}
