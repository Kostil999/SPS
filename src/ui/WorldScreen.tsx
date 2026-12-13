import { tr } from '../i18n'
import { CONTENT } from '../content'
import { challengesUnlocked, lessonUnlocked, worldUnlocked } from '../game/progress'
import { WORLDS } from '../game/worlds'
import { go } from './nav'
import { useProgress } from './store'

export function WorldScreen({ id }: { id: string }) {
  const p = useProgress()
  const meta = WORLDS.find(w => w.id === id)
  const world = CONTENT[id]
  if (!meta || !world) return <div className="empty-screen">{tr('Мир не найден.')} <a href="#/">{tr('На главную')}</a></div>
  if (!worldUnlocked(p, meta.n, CONTENT)) return <div className="empty-screen">{tr('Этот мир откроется после испытаний мира {n}.', { n: (meta.after ? WORLDS.find(w => w.id === meta.after)?.n : meta.n - 1) ?? '' })} <a href="#/">{tr('На главную')}</a></div>
  const chOpen = challengesUnlocked(p, world)
  return (
    <div className={`screen world-screen theme-${meta.theme}`}>
      <header className="world-hero">
        <button className="back" onClick={() => go({ name: 'home' })} aria-label={tr('Назад')}>‹</button>
        <div>
          <div className="kicker">{tr('Мир {n}', { n: meta.n })} · {meta.machine}</div>
          <h1>{meta.title}</h1>
          <p>{meta.tagline}</p>
        </div>
      </header>
      <h2 className="section-title">{tr('Уроки')}</h2>
      <ol className="items">
        {world.lessons.map((l, i) => {
          const open = lessonUnlocked(p, world, i)
          const done = p.lessons[l.id]
          return (
            <li key={l.id}>
              <button className={`item${done ? ' done' : ''}`} disabled={!open} onClick={() => go({ name: 'lesson', id: l.id })}>
                <span className="item-n">{done ? '✓' : i + 1}</span>
                <span className="item-title">{l.title}</span>
                <span className="item-meta">{open ? tr('{n} шаг.', { n: l.steps.length }) : tr('закрыто')}</span>
              </button>
            </li>
          )
        })}
      </ol>
      <h2 className="section-title">{tr('Испытания')}</h2>
      {!chOpen && <p className="dim pad">{tr('Откроются, когда пройдёшь все уроки мира.')}</p>}
      <ol className="items">
        {world.challenges.map((c, i) => {
          const s = p.stars[c.id] ?? 0
          return (
            <li key={c.id}>
              <button className={`item${s ? ' done' : ''}`} disabled={!chOpen} onClick={() => go({ name: 'challenge', id: c.id })}>
                <span className="item-n">{c.bug ? '!' : i + 1}</span>
                <span className="item-title">{c.title}</span>
                <span className="stars small">{[1, 2, 3].map(k => <span key={k} className={k <= s ? 'on' : ''}>★</span>)}</span>
              </button>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
