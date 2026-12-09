import { useEffect, useState } from 'react'
import { Home } from './Home'
import { Sandbox } from './Sandbox'

export type Route = { name: 'home' } | { name: 'sandbox'; plant?: string }

const parse = (): Route => {
  const h = location.hash.replace(/^#\/?/, '')
  const [name, arg] = h.split('/')
  if (name === 'sandbox') return { name: 'sandbox', plant: arg }
  return { name: 'home' }
}

export function go(r: Route) {
  location.hash = r.name === 'home' ? '' : `/${r.name}${'plant' in r && r.plant ? '/' + r.plant : ''}`
}

export function App() {
  const [route, setRoute] = useState<Route>(parse)
  useEffect(() => {
    const on = () => setRoute(parse())
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])
  if (route.name === 'sandbox') return <Sandbox plantId={route.plant ?? 'band'} />
  return <Home />
}
