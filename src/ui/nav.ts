export type Route =
  | { name: 'home' }
  | { name: 'world'; id: string }
  | { name: 'lesson'; id: string }
  | { name: 'challenge'; id: string; daily?: boolean }
  | { name: 'sandbox'; machine?: string }
  | { name: 'settings' }
  | { name: 'halle' }
  | { name: 'tia' }

export function parseRoute(): Route {
  const [name, a, b] = location.hash.replace(/^#\/?/, '').split('/')
  switch (name) {
    case 'w': return { name: 'world', id: a }
    case 'l': return { name: 'lesson', id: a }
    case 'c': return { name: 'challenge', id: a, daily: b === 'daily' }
    case 'sandbox': return { name: 'sandbox', machine: a }
    case 'settings': return { name: 'settings' }
    case 'halle': return { name: 'halle' }
    case 'tia': return { name: 'tia' }
    default: return { name: 'home' }
  }
}

export function href(r: Route): string {
  switch (r.name) {
    case 'home': return '#/'
    case 'world': return `#/w/${r.id}`
    case 'lesson': return `#/l/${r.id}`
    case 'challenge': return `#/c/${r.id}${r.daily ? '/daily' : ''}`
    case 'sandbox': return `#/sandbox${r.machine ? '/' + r.machine : ''}`
    case 'settings': return '#/settings'
    case 'halle': return '#/halle'
    case 'tia': return '#/tia'
  }
}

export function go(r: Route) {
  location.hash = href(r)
  scrollTo(0, 0)
}
