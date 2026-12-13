import { tr } from '../i18n'
import { LangSwitch } from './LangSwitch'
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
    navigator.clipboard?.writeText(text).then(() => setMsg(tr('Код скопирован в буфер обмена')), () => setMsg(tr('Скопируй код из поля')))
  }
  const importCode = () => {
    try {
      const data = normalize(JSON.parse(decodeURIComponent(escape(atob(code.trim())))))
      setProgress(() => data)
      setMsg(tr('Прогресс загружен'))
    } catch {
      setMsg(tr('Код не подходит'))
    }
  }
  return (
    <div className="screen settings">
      <header className="world-hero">
        <button className="back" onClick={() => go({ name: 'home' })} aria-label={tr('Назад')}>‹</button>
        <div><h1>{tr('Настройки')}</h1></div>
      </header>
      <div className="row">
        <span>{tr('Язык')}</span>
        <LangSwitch />
      </div>
      <label className="row">
        <input type="checkbox" checked={p.settings.unlockAll} onChange={e => setProgress(x => ({ ...x, settings: { ...x.settings, unlockAll: e.target.checked } }))} />
        <span>{tr('Открыть все миры и уроки (для тех, кто уже умеет)')}</span>
      </label>
      <label className="row">
        <span>{tr('Время цикла CPU')}</span>
        <select value={p.settings.cycleMs} onChange={e => setProgress(x => ({ ...x, settings: { ...x.settings, cycleMs: Number(e.target.value) } }))}>
          {[10, 20, 50].map(c => <option key={c} value={c}>{c} {tr('мс')}</option>)}
        </select>
      </label>
      <h2 className="section-title">{tr('Перенос прогресса')}</h2>
      <p className="dim pad">{tr('Скопируй код на одном устройстве и вставь на другом.')}</p>
      <div className="pad">
        <textarea className="code-box" value={code} onChange={e => setCode(e.target.value)} placeholder={tr('Код прогресса')} />
        <div className="lesson-nav">
          <button className="ghost" onClick={exportCode}>{tr('Получить код')}</button>
          <button className="primary" disabled={!code.trim()} onClick={importCode}>{tr('Загрузить код')}</button>
        </div>
        {msg && <p>{msg}</p>}
      </div>
      <h2 className="section-title">{tr('Сброс')}</h2>
      <div className="pad">
        <button className="ghost danger" onClick={() => { if (sure) { resetProgress(); setSure(false); setMsg(tr('Прогресс сброшен')) } else setSure(true) }}>
          {sure ? tr('Точно сбросить весь прогресс?') : tr('Сбросить прогресс')}
        </button>
      </div>
    </div>
  )
}
