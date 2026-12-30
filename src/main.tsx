import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import { dismissMessage, load, start, useStore } from './lib/data'
import { ExpenseSheet } from './screens/Expense'
import { Home } from './screens/Home'
import { Month } from './screens/Month'
import { More } from './screens/More'
import { Planning, SalarySheet } from './screens/Planning'
import { Login, Setup } from './screens/Welcome'
import './style.css'

const parts = () => location.hash.replace(/^#\/?/, '').split('/')
const TABS = [
  ['', 'Übersicht', 'M4 11l8-7 8 7v9h-5v-6H9v6H4z'], ['planung', 'Planung', 'M5 5h14v15H5zM8 3v4M16 3v4M8 11h8M8 15h5'],
  ['auswertung', 'Auswertung', 'M5 20V11M12 20V4M19 20v-6'], ['mehr', 'Mehr', 'M4 7h16M4 12h16M4 17h16'],
]
function App() {
  const snap = useStore(), s = snap.state
  const [route, setRoute] = useState(parts), [add, setAdd] = useState(false)
  useEffect(() => { const f = () => { setRoute(parts()); scrollTo(0, 0) }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  if (snap.phase === 'login') return <Login />
  if (snap.phase === 'setup') return <Setup />
  if (!s || snap.phase === 'loading') return <main className="welcome"><p>{snap.offline ? 'Keine Verbindung.' : 'Daten werden geladen …'}</p>{snap.offline && <button className="btn" onClick={load}>Noch einmal versuchen</button>}</main>
  const done = (closed: string | null) => { location.hash = closed ? '#/auswertung/' + closed : '#/' }
  const [page, sub] = route
  const link = ([k, l, d]: string[]) => <a key={k} href={'#/' + k} aria-current={k === page ? 'page' : undefined}><svg viewBox="0 0 24 24" aria-hidden><path d={d} /></svg>{l}</a>
  return <>
    {snap.demo && <p className="banner">Demo mit erfundenen Daten</p>}
    {!snap.demo && (snap.offline || snap.pending > 0) && <p className="banner" role="status">{snap.offline ? 'Offline' : 'Wird gesendet'}{snap.pending > 0 && `, ${snap.pending} ${snap.pending === 1 ? 'Änderung wartet' : 'Änderungen warten'}`}</p>}
    {snap.message && <p className="banner bad" role="alert">{snap.message} <button className="link" onClick={dismissMessage}>OK</button></p>}
    {page === 'planung' ? <Planning s={s} tab={sub} onSalary={done} /> : page === 'auswertung' ? <Month s={s} id={sub} /> : page === 'mehr' ? <More s={s} snap={snap} /> : <Home s={s} onSalary={done} />}
    <nav className="tabs" aria-label="Hauptmenü">{TABS.slice(0, 2).map(link)}
      <button className="plus" aria-label="Neue Ausgabe" onClick={() => setAdd(true)}><svg viewBox="0 0 24 24" aria-hidden><path d="M12 5v14M5 12h14" /></svg></button>{TABS.slice(2).map(link)}</nav>
    {add && (s.periods.length ? <ExpenseSheet s={s} onClose={() => setAdd(false)} /> : <SalarySheet s={s} onClose={() => setAdd(false)} onDone={done} />)}
  </>
}
registerSW({ immediate: true })
void start()
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
