import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/golos-text'
import '@fontsource-variable/jetbrains-mono'
import './styles.css'
import { type Lang, loadLang, setLang } from './i18n'
import { registerSW } from 'virtual:pwa-register'

// Updates: check on start and whenever the app comes back to the screen, reload when a new version is installed.
const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() { updateSW(true) },
  onRegisteredSW(_url, reg) {
    if (!reg) return
    const check = () => { if (navigator.onLine) reg.update().catch(() => {}) }
    setInterval(check, 30 * 60 * 1000)
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check() })
  }
})

// The language is set before the app modules load, so texts made at module level are translated too.
// Switching the language saves it and reloads the page.
async function boot() {
  const saved = (localStorage.getItem('sps-lang') as Lang | null) ?? 'ru'
  const lang: Lang = saved === 'de' || saved === 'en' ? saved : 'ru'
  try { setLang(lang, await loadLang(lang)) } catch { setLang('ru') }
  document.documentElement.lang = lang
  const { App } = await import('./ui/App')
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>
  )
}
boot()
