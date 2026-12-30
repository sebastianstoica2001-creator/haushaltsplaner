import { useState, type FormEvent } from 'react'
import { createHousehold, joinHousehold, signIn, signOut } from '../lib/data'

function useSend(fn: () => Promise<void>) {
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null)
  return { busy, error, send: async (e: FormEvent) => { e.preventDefault(); if (busy) return; setBusy(true); setError(null); try { await fn() } catch (x) { setError((x as Error).message) } finally { setBusy(false) } } }
}
export function Login() {
  const [mail, setMail] = useState(''), [pw, setPw] = useState('')
  const { busy, error, send } = useSend(() => signIn(mail.trim(), pw))
  return <main className="welcome"><h1>Haushaltsplaner</h1><p>Seht gemeinsam, was diesen Monat noch da ist.</p>
    <form onSubmit={send}>
      <div className="field"><label htmlFor="mail">E-Mail</label><span className="input"><input id="mail" type="email" required autoComplete="username" value={mail} onChange={e => setMail(e.target.value)} /></span></div>
      <div className="field"><label htmlFor="pw">Passwort</label><span className="input"><input id="pw" type="password" required autoComplete="current-password" value={pw} onChange={e => setPw(e.target.value)} /></span></div>
      {error && <p className="error" role="alert">{error}</p>}<button className="btn primary" disabled={busy}>{busy ? 'Moment …' : 'Anmelden'}</button></form></main>
}
export function Setup() {
  const [join, setJoin] = useState(false), [name, setName] = useState(''), [other, setOther] = useState('')
  const { busy, error, send } = useSend(() => join ? joinHousehold(other, name.trim()) : createHousehold(other.trim(), name.trim()))
  return <main className="welcome"><h1>Euer Haushalt</h1>
    <div className="seg" role="group" aria-label="Neu oder beitreten"><button type="button" aria-pressed={!join} onClick={() => { setJoin(false); setOther('') }}>Neu anlegen</button><button type="button" aria-pressed={join} onClick={() => { setJoin(true); setOther('') }}>Ich habe einen Code</button></div>
    <form onSubmit={send}>
      <div className="field"><label htmlFor="name">Dein Vorname</label><span className="input"><input id="name" required maxLength={40} value={name} onChange={e => setName(e.target.value)} /></span></div>
      <div className="field"><label htmlFor="other">{join ? 'Einladungscode' : 'Name des Haushalts'}</label><span className="input"><input id="other" required maxLength={join ? 20 : 60} autoCapitalize={join ? 'characters' : undefined} autoComplete="off" value={other} onChange={e => setOther(e.target.value)} /></span></div>
      {error && <p className="error" role="alert">{error}</p>}<button className="btn primary" disabled={busy}>{busy ? 'Moment …' : join ? 'Beitreten' : 'Anlegen'}</button></form>
    <button className="link" onClick={signOut}>Abmelden</button></main>
}
