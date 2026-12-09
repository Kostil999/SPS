import { useState } from 'react'
import { normalize } from '../game/progress'
import { go } from './nav'
import { getProgress, resetProgress, setProgress, useProgress } from './store'

export function Settings() {
  const p = useProgress()
  const [code, setCode] = useState('')
  const [msg, setMsg] = useState('')
  const [sure, setSure] = useState(false)
  const exportCode = () => {
    const text = btoa(unescape(encodeURIComponent(JSON.stringify(getProgress()))))
    setCode(text)
    navigator.clipboard?.writeText(text).then(() => setMsg('Код скопирован в буфер обмена'), () => setMsg('Скопируй код из поля'))
  }
  const importCode = () => {
    try {
      const data = normalize(JSON.parse(decodeURIComponent(escape(atob(code.trim())))))
      setProgress(() => data)
      setMsg('Прогресс загружен')
    } catch {
      setMsg('Код не подходит')
    }
  }
  return (
    <div className="screen settings">
      <header className="world-hero">
        <button className="back" onClick={() => go({ name: 'home' })} aria-label="Назад">‹</button>
        <div><h1>Настройки</h1></div>
      </header>
      <label className="row">
        <input type="checkbox" checked={p.settings.unlockAll} onChange={e => setProgress(x => ({ ...x, settings: { ...x.settings, unlockAll: e.target.checked } }))} />
        <span>Открыть все миры и уроки (для тех, кто уже умеет)</span>
      </label>
      <label className="row">
        <span>Время цикла CPU</span>
        <select value={p.settings.cycleMs} onChange={e => setProgress(x => ({ ...x, settings: { ...x.settings, cycleMs: Number(e.target.value) } }))}>
          {[10, 20, 50].map(c => <option key={c} value={c}>{c} мс</option>)}
        </select>
      </label>
      <h2 className="section-title">Перенос прогресса</h2>
      <p className="dim pad">Скопируй код на одном устройстве и вставь на другом.</p>
      <div className="pad">
        <textarea className="code-box" value={code} onChange={e => setCode(e.target.value)} placeholder="Код прогресса" />
        <div className="lesson-nav">
          <button className="ghost" onClick={exportCode}>Получить код</button>
          <button className="primary" disabled={!code.trim()} onClick={importCode}>Загрузить код</button>
        </div>
        {msg && <p>{msg}</p>}
      </div>
      <h2 className="section-title">Сброс</h2>
      <div className="pad">
        <button className="ghost danger" onClick={() => { if (sure) { resetProgress(); setSure(false); setMsg('Прогресс сброшен') } else setSure(true) }}>
          {sure ? 'Точно сбросить весь прогресс?' : 'Сбросить прогресс'}
        </button>
      </div>
    </div>
  )
}
