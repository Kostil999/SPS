// RU / DE / EN switch. The choice is saved and the page reloads in the new language.
import { LANGS, LANG_KEY, getLang } from '../i18n'

export function LangSwitch() {
  const cur = getLang()
  return (
    <div className="seg lang-switch" role="group" aria-label="Language">
      {LANGS.map(l => (
        <button key={l.id} className={l.id === cur ? 'on' : ''} title={l.name}
          onClick={() => { if (l.id !== cur) { localStorage.setItem(LANG_KEY, l.id); location.reload() } }}>
          {l.id.toUpperCase()}
        </button>
      ))}
    </div>
  )
}
