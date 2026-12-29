import '@fontsource-variable/instrument-sans'
import './ui/style.css'
import { Component, useEffect, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { checkGap } from './app/actions'
import { Provider, useData } from './app/store'
import { exportAll } from './db/db'
import { cloud, startSync } from './db/sync'
import { go, Icon, Toast, useRoute } from './ui/kit'
import Dashboard, { AddSheet, BodyMetrics, Levels, Muscle, Muscles } from './screens/Dashboard'
import { CustomExercise, ExerciseDetail, Library } from './screens/Library'
import Live, { WorkoutDetail } from './screens/Live'
import More, { About, Account, Backup, EquipmentScreen, Injuries, ProfileScreen } from './screens/More'
import { EditProgram, History, ManualProgram, Programs, Proposals, Workouts } from './screens/Program'
import Setup from './screens/Setup'
import { Head } from './ui/kit'

function Screen({ r }: { r: string }) {
  const [path, query] = r.split('?'), [, a, b] = path.split('/').map(decodeURIComponent)
  switch (a) {
    case 'workout': return <Workouts />
    case 'live': return <Live />
    case 'history': return b ? <WorkoutDetail key={b} id={b} fresh={query === 'new'} /> : <main className="page"><Head title="History" back="/workout" /><History /></main>
    case 'program': return b === 'new' ? <ManualProgram /> : <EditProgram />
    case 'programs': return <Programs />
    case 'proposals': return <Proposals />
    case 'setup': return <Setup />
    case 'levels': return <Levels />
    case 'lifts': return <Levels all />
    case 'muscles': return b ? <Muscle m={b} /> : <Muscles />
    case 'body': return <BodyMetrics key={b} kind={b === 'bodyfat' || b === 'steps' ? b : 'weight'} />
    case 'exercise': return b === 'new' ? <CustomExercise /> : <ExerciseDetail key={b} id={b} />
    case 'library': return <Library />
    case 'more': return <More />
    case 'profile': return <ProfileScreen />
    case 'equipment': return <EquipmentScreen />
    case 'injuries': return <Injuries />
    case 'backup': return <Backup />
    case 'account': return <Account />
    case 'about': return <About />
    default: return <Dashboard />
  }
}
const FOCUSED = ['live', 'setup', 'program', 'exercise/new']
function App() {
  const d = useData(), r = useRoute(), [add, setAdd] = useState(false), [update, setUpdate] = useState<ServiceWorker>(), ready = !!d.profile
  useEffect(() => { if (ready) void checkGap() }, [ready])
  useEffect(() => { const f = (e: Event) => setUpdate((e as CustomEvent<ServiceWorker>).detail); addEventListener('omni-update', f); return () => removeEventListener('omni-update', f) }, [])
  if (!d.profile) return r.startsWith('/account') ? <Account /> : <Setup />
  const bare = FOCUSED.some(f => r === `/${f}` || r.startsWith(`/${f}/`)), tab = r === '/' || /^\/(body|muscles|lifts)/.test(r) ? 0 : /^\/(workout|history|proposals|programs)/.test(r) ? 1 : r.startsWith('/levels') ? 3 : 4
  const link = (to: string, n: string, t: string, i: number) => <a href={'#' + to} aria-current={tab === i ? 'page' : undefined}><Icon n={n} />{t}</a>
  return <><Screen r={r} />{update && !bare && <div className="toast row between" style={{ zIndex: 19 }}><span>A new version of Omni is ready.</span><button className="btn slim auto" onClick={() => update.postMessage('update')}>Update</button></div>}
    {!bare && <nav className="nav" aria-label="Main"><div>{link('/', 'home', 'Dashboard', 0)}{link('/workout', 'lift', 'Workout', 1)}<button className="add" aria-label="Add" onClick={() => setAdd(true)}><i><Icon n="plus" /></i></button>{link('/levels', 'steps', 'Levels', 3)}{link('/more', 'more', 'More', 4)}</div></nav>}{add && <AddSheet onClose={() => setAdd(false)} />}</>
}
class Guard extends Component<{ children: ReactNode }, { e?: Error }> {
  state: { e?: Error } = {}
  static getDerivedStateFromError(e: Error) { return { e } }
  render() {
    if (!this.state.e) return this.props.children
    return <main className="page stack"><h1>Something went wrong</h1><p className="sub">Your logged data is still on this phone. Reload to carry on. If this keeps happening, export your data so you have a copy.</p><button className="btn primary" onClick={() => { go('/'); location.reload() }}>Reload Omni</button><button className="btn" onClick={async () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([await exportAll()], { type: 'application/json' })); a.download = 'omni-export.json'; a.click() }}>Export my data</button><p className="tiny sub">{this.state.e.message}</p></main>
  }
}
createRoot(document.getElementById('root')!).render(<Guard><Provider fallback={null}><App /></Provider><Toast /></Guard>)
startSync()
cloud?.auth.onAuthStateChange(e => { if (e === 'PASSWORD_RECOVERY') setTimeout(() => go('/account'), 0) })
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const had = !!navigator.serviceWorker.controller
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) location.reload() })
  void navigator.serviceWorker.register('./sw.js').then(reg => {
    const tell = (w: ServiceWorker | null) => { if (w && navigator.serviceWorker.controller) dispatchEvent(new CustomEvent('omni-update', { detail: w })) }
    tell(reg.waiting)
    reg.addEventListener('updatefound', () => { const w = reg.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed') tell(w) }) })
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void reg.update().catch(() => {}) })
  }).catch(() => {})
}
