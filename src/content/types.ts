// Lessons and challenges. Pure data.
import type { Network, Tag } from '../engine'
import type { Check } from '../game/check'

export interface Quiz {
  q: string
  options: string[]
  correct: number
  explain: string
}

export interface Example {
  title?: string
  networks: Network[]
  /** example in SCL instead of KOP */
  scl?: string
}

export interface Step {
  /** Explanation. Supports **bold**, `code` and blank lines. */
  text: string
  /** A picture of a rung with other data: a template, never the answer */
  example?: Example
  quiz?: Quiz
  /** picture from public/, for example the photo of the line */
  image?: { src: string; alt: string }
  task?: string
  check?: Check
  hint?: string | string[]
  /** For the tests only: networks this step adds (or the whole program with replaces) */
  solution?: Network[]
  /** SCL source for SCL lessons */
  solutionScl?: string
  replaces?: boolean
}

export interface Lesson {
  id: string
  title: string
  machine: string
  /** Extra tags (Merker etc.) the lesson adds to the machine tags */
  tags?: Tag[]
  lang?: 'KOP' | 'SCL'
  /** Program the lesson starts with */
  start?: Network[]
  startScl?: string
  steps: Step[]
}

export interface Challenge {
  id: string
  title: string
  machine: string
  text: string
  tags?: Tag[]
  lang?: 'KOP' | 'SCL'
  start?: Network[]
  startScl?: string
  check: Check
  /** Elements in a clean solution: 3 stars at par or less */
  par: number
  hint?: string | string[]
  solution?: Network[]
  solutionScl?: string
  /** debugging challenge: the start program has a bug */
  bug?: boolean
}

export interface World {
  id: string
  lessons: Lesson[]
  challenges: Challenge[]
}
