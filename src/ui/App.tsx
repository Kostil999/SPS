import { useEffect, useState } from 'react'
import { ChallengeScreen } from './ChallengeScreen'
import { Home } from './Home'
import { LessonScreen } from './LessonScreen'
import { type Route, parseRoute } from './nav'
import { Sandbox } from './Sandbox'
import { HalleScreen } from './HalleScreen'
import { Settings } from './Settings'
import { TiaScreen } from './TiaScreen'
import { WorldScreen } from './WorldScreen'

export function App() {
  const [route, setRoute] = useState<Route>(parseRoute)
  useEffect(() => {
    const on = () => setRoute(parseRoute())
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])
  switch (route.name) {
    case 'world': return <WorldScreen key={route.id} id={route.id} />
    case 'lesson': return <LessonScreen key={route.id} id={route.id} />
    case 'challenge': return <ChallengeScreen key={route.id} id={route.id} daily={route.daily} />
    case 'sandbox': return <Sandbox key={route.machine} machine={route.machine ?? 'band'} />
    case 'settings': return <Settings />
    case 'halle': return <HalleScreen />
    case 'tia': return <TiaScreen />
    default: return <Home />
  }
}
