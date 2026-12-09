import { WORLDS } from '../game/worlds'
import { go } from './App'

export function Home() {
  return (
    <div className="home">
      <header className="home-head">
        <div className="hazard" />
        <div className="home-title">
          <span className="logo">SPS</span>
          <div>
            <h1>SPS-тренажёр</h1>
            <p>Программирование Siemens S7 в стиле TIA Portal: от первой лампы до целой линии</p>
          </div>
        </div>
      </header>

      <section className="cards">
        <div className="card mission locked">
          <div className="card-kicker">Ежедневная миссия · 10-15 минут</div>
          <div className="card-title">Откроется после первого урока</div>
          <p>Каждый день новое короткое задание по пройденным мирам.</p>
        </div>
        <button className="card sandbox-card" onClick={() => go({ name: 'sandbox', plant: 'band' })}>
          <div className="card-kicker">Открыто</div>
          <div className="card-title">Песочница: Band и лампа</div>
          <p>Настоящий цикл SPS, онлайн-режим как в TIA Portal, пауза и шаг по циклам.</p>
          <span className="card-go">Открыть</span>
        </button>
      </section>

      <h2 className="section-title">Миры</h2>
      <ol className="worlds">
        {WORLDS.map(w => (
          <li key={w.id} className={`world theme-${w.theme} locked`}>
            <span className="world-n">{w.n}</span>
            <div className="world-body">
              <div className="world-title">{w.title}</div>
              <div className="world-tag">{w.tagline}</div>
              <div className="world-machine">{w.machine}</div>
            </div>
            <span className="world-state">скоро</span>
          </li>
        ))}
      </ol>
      <footer className="foot">Сборка {__BUILD__}. Прогресс хранится только на этом устройстве.</footer>
    </div>
  )
}
