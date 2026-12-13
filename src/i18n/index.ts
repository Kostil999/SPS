// Language of the interface and the lessons. Pure TS, no DOM.
// Russian is the source: every text is written in Russian and the Russian text is the key
// into the German and English dictionaries. A text without a translation stays Russian.

export type Lang = 'ru' | 'de' | 'en'
export const LANGS: { id: Lang; name: string }[] = [
  { id: 'ru', name: 'Русский' },
  { id: 'de', name: 'Deutsch' },
  { id: 'en', name: 'English' }
]

let lang: Lang = 'ru'
let dict: Record<string, string> = {}

export function getLang(): Lang { return lang }

/** Installs a dictionary (Russian text -> translation) for a language. */
export function setLang(l: Lang, d: Record<string, string> = {}) {
  lang = l
  dict = l === 'ru' ? {} : d
  for (const r of roots) relocalize(r)
}

const CYR = /[а-яё]/i

/** Translates a Russian text. {name} placeholders are filled from vars. */
export function tr(ru: string, vars?: Record<string, string | number | undefined>): string {
  let s = dict[ru] ?? ru
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m))
  return s
}

// ---------- data: texts inside content objects are swapped in place ----------
type Slot = { obj: Record<string | number, unknown>; key: string | number; ru: string }
const roots: Slot[][] = []

/** Registers a data tree (lessons, worlds) whose Russian strings follow the language. */
export function localizeTree(root: unknown) {
  const slots: Slot[] = []
  const seen = new Set<unknown>()
  const walk = (o: unknown) => {
    if (!o || typeof o !== 'object' || seen.has(o)) return
    seen.add(o)
    const rec = o as Record<string | number, unknown>
    for (const key of Object.keys(rec)) {
      const v = rec[key]
      if (typeof v === 'string') { if (CYR.test(v)) slots.push({ obj: rec, key, ru: v }) }
      else walk(v)
    }
  }
  walk(root)
  roots.push(slots)
  relocalize(slots)
}

function relocalize(slots: Slot[]) {
  for (const s of slots) s.obj[s.key] = dict[s.ru] ?? s.ru
}

/** All Russian strings of a data tree, for building dictionaries. */
export function collectStrings(root: unknown): string[] {
  const out = new Set<string>()
  const seen = new Set<unknown>()
  const walk = (o: unknown) => {
    if (!o || typeof o !== 'object' || seen.has(o)) return
    seen.add(o)
    for (const v of Object.values(o as object)) {
      if (typeof v === 'string') { if (CYR.test(v)) out.add(v) }
      else walk(v)
    }
  }
  walk(root)
  return [...out]
}

/** Loads the dictionary of a language (German and English come as separate chunks). */
export async function loadLang(l: Lang): Promise<Record<string, string>> {
  if (l === 'de') return (await import('./de.json')).default as Record<string, string>
  if (l === 'en') return (await import('./en.json')).default as Record<string, string>
  return {}
}

export const LANG_KEY = 'sps-lang'
