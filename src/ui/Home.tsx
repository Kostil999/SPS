import { tr } from '../i18n'
import { LangSwitch } from './LangSwitch'
import { CONTENT } from '../content'
import { findChallenge } from '../game/lookup'
import { dailyIds, lessonUnlocked, rankOf, today, worldDone, worldUnlocked } from '../game/progress'
import { WORLDS } from '../game/worlds'
import { go } from './nav'
import { useProgress } from './store'

export function Home() {
  const p = useProgress()
  const rank = rankOf(p.xp)
  const day = today()
  const ids = p.daily.day === day ? p.daily.ids : dailyIds(p, CONTENT, day)
  const doneToday = p.daily.day === day ? p.daily.done : []
  // where to continue: first unfinished lesson of the first unfinished world
  let next: { label: string; go: () => void } | null = null
  for (const meta of WORLDS) {
    const w = CONTENT[meta.id]
    if (!w || !worldUnlocked(p, meta.n, CONTENT)) continue
    const li = w.lessons.findIndex((l, i) => !p.lessons[l.id] && lessonUnlocked(p, w, i))
    if (li >= 0) { const l = w.lessons[li]; next = { label: `${tr('Мир {n}', { n: meta.n })}: ${l.title}`, go: () => go({ name: 'lesson', id: l.id }) }; break }
    const c = w.challenges.find(x => !p.stars[x.id])
    if (c) { next = { label: `${tr('Мир {n}', { n: meta.n })}, ${tr('испытание')}: ${c.title}`, go: () => go({ name: 'challenge', id: c.id }) }; break }
  }
  return (
    <div className="home">
      <header className="home-head">
        <div className="hazard" />
        <div className="home-title">
          <span className="logo">SPS</span>
          <div className="home-title-text">
            <h1>{tr('SPS-тренажёр')}</h1>
            <p>{tr('Siemens S7 в стиле TIA Portal: от первой лампы до целой линии')}</p>
          </div>
          <button className="icon-btn" onClick={() => go({ name: 'settings' })} aria-label={tr('Настройки')}>⚙</button>
        </div>
        <div className="rank">
          <span className="rank-name">{rank.name}</span>
          <span className="rank-xp">{p.xp} XP{rank.next ? ` · ${tr('до {name} {xp}', { name: rank.next.name, xp: rank.next.xp - p.xp })}` : ''}</span>
          <span className="rank-streak">🔥 {tr('{n} дн.', { n: p.streak.count })}</span>
          <LangSwitch />
        </div>
      </header>

      <section className="cards">
        {next && (
          <button className="card continue-card" onClick={next.go}>
            <div className="card-kicker">{tr('Продолжить')}</div>
            <div className="card-title">{next.label}</div>
            <span className="card-go">{tr('Дальше')}</span>
          </button>
        )}
        <div className={`card mission${ids.length ? '' : ' locked'}`}>
          <div className="card-kicker">{tr('Ежедневная миссия · 10-15 минут')}</div>
          {ids.length === 0 ? (
            <>
              <div className="card-title">{tr('Откроется после уроков первого мира')}</div>
              <p>{tr('Каждый день три задачи по пройденному: повторение и новое испытание.')}</p>
            </>
          ) : (
            <>
              <div className="card-title">{doneToday.length === ids.length ? tr('Миссия выполнена, до завтра!') : tr('Сделано {a} из {b}', { a: doneToday.length, b: ids.length })}</div>
              <ol className="mission-list">
                {ids.map(id => {
                  const f = findChallenge(id)
                  if (!f) return null
                  return (
                    <li key={id}>
                      <button className={doneToday.includes(id) ? 'done' : ''} onClick={() => go({ name: 'challenge', id, daily: true })}>
                        <span>{doneToday.includes(id) ? '✓' : '○'}</span> {f.ch.title} <small>{tr('мир {n}', { n: f.meta.n })}</small>
                      </button>
                    </li>
                  )
                })}
              </ol>
            </>
          )}
        </div>
        <button className="card sandbox-card" onClick={() => go({ name: 'sandbox' })}>
          <div className="card-kicker">{tr('Свободный режим')}</div>
          <div className="card-title">{tr('Песочница')}</div>
          <p>{tr('Любая машина, своя программа на KOP, FUP или SCL.')}</p>
        </button>
        <button className="card sandbox-card halle-card" onClick={() => go({ name: 'halle' })}>
          <div className="card-kicker">{tr('Вся линия 270077')}</div>
          <div className="card-title">Halle</div>
          <p>{tr('Zentrale Palettierung целиком: Sorter, 6 роботов, Transferwagen, Entstapler, Wickler, Lift. Программируешь весь цех.')}</p>
        </button>
        <button className="card sandbox-card tia-card" onClick={() => go({ name: 'tia' })}>
          <div className="card-kicker">{tr('Как на работе')}</div>
          <div className="card-title">TIA Portal</div>
          <p>{tr('Цех Halle в симуляции TIA Portal: дерево проекта, Übersetzen, Laden in Gerät, PLCSIM, Online и Beobachten.')}</p>
        </button>
      </section>

      <h2 className="section-title">{tr('Миры')}</h2>
      <ol className="worlds">
        {WORLDS.map(meta => {
          const w = CONTENT[meta.id]
          const open = Boolean(w) && worldUnlocked(p, meta.n, CONTENT)
          const total = w ? w.lessons.length + w.challenges.length : 0
          const got = w ? w.lessons.filter(l => p.lessons[l.id]).length + w.challenges.filter(c => p.stars[c.id]).length : 0
          return (
            <li key={meta.id}>
              <button className={`world theme-${meta.theme}${open ? '' : ' locked'}`} disabled={!open} onClick={() => go({ name: 'world', id: meta.id })}>
                <span className="world-n">{meta.n}</span>
                <div className="world-body">
                  <div className="world-title">{meta.title}</div>
                  <div className="world-tag">{meta.tagline}</div>
                  {w && <div className="world-bar"><span style={{ width: `${(got / Math.max(1, total)) * 100}%` }} /></div>}
                </div>
                <span className="world-state">{!w ? tr('скоро') : worldDone(p, w) ? '✓' : open ? `${got}/${total}` : '🔒'}</span>
              </button>
            </li>
          )
        })}
      </ol>
      <footer className="foot">{tr('Сборка {b}. Прогресс хранится только на этом устройстве.', { b: __BUILD__ })}</footer>
    </div>
  )
}
