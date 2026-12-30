import { useState } from 'react'
import { exportFile } from '../lib/backup'
import { createInvite, demo, newId, patch, save, signOut, type Snapshot } from '../lib/data'
import type { Category, State } from '../lib/types'
import { Delete, EditSheet, Row } from '../ui'

export function More({ s, snap }: { s: State; snap: Snapshot }) {
  const [cat, setCat] = useState<Partial<Category> | null>(null)
  const [pay, setPay] = useState(false)
  const [code, setCode] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const h = s.households[0]
  async function invite() { setError(null); try { setCode(await createInvite()) } catch (e) { setError((e as Error).message) } }
  const active = s.categories.filter(c => !c.archived).sort((a, b) => a.sort - b.sort), hidden = s.categories.filter(c => c.archived)
  return <main><h1>Mehr</h1>
    <section><h2>{h.name}</h2><ul className="list">{s.members.map(m => <Row key={m.user_id} title={m.display_name} sub={m.user_id === s.me ? 'Das bist du' : undefined} />)}</ul>
      {code ? <div className="card"><p>Diesen Code nach dem Anmelden auf dem anderen Handy eingeben:</p><p className="code">{code}</p><p className="muted">Gilt 24 Stunden und nur einmal.</p></div>
        : <div className="btns"><button className="btn" onClick={invite}>Partner einladen</button></div>}
      {error && <p className="error" role="alert">{error}</p>}</section>
    <section><h2>Zahltag</h2><ul className="list"><Row title="Gehalt kommt meistens" value={`${h.payday_from}. bis ${h.payday_to}.`} onClick={() => setPay(true)} /></ul></section>
    <section><h2>Kategorien</h2><ul className="list">{active.map(c => <Row key={c.id} icon={c.icon} title={c.name} onClick={() => setCat(c)} />)}
      {hidden.map(c => <Row key={c.id} icon={c.icon} title={c.name} value={<span className="action">Einblenden</span>} onClick={() => save('categories', { ...c, archived: false })} />)}</ul>
      <div className="btns"><button className="btn" onClick={() => setCat({})}>Kategorie hinzufügen</button></div></section>
    <section><h2>Sicherung</h2><p className="muted">Speichert eure Daten einmal im Monat als Datei.</p>
      <div className="btns"><button className="btn" onClick={() => exportFile(s, 'csv')}>Ausgaben für Excel</button><button className="btn" onClick={() => exportFile(s, 'json')}>Alles sichern</button></div></section>
    <section>{snap.pending > 0 && <p className="error">{snap.pending} Änderungen sind noch nicht gesendet und gehen beim Abmelden verloren.</p>}
      <Delete label={demo ? 'Demo zurücksetzen' : 'Abmelden'} confirm={demo ? 'Wirklich zurücksetzen' : 'Wirklich abmelden'} onDelete={signOut} /></section>
    {cat && <EditSheet title={cat.id ? 'Kategorie ändern' : 'Neue Kategorie'} onClose={() => setCat(null)}
      fields={[{ key: 'name', label: 'Name', type: 'text', max: 40 }, { key: 'icon', label: 'Emoji', type: 'text', optional: true, max: 8 }]} initial={{ name: cat.name ?? '', icon: cat.icon ?? '' }}
      extra={() => cat.id ? <button type="button" className="btn" onClick={() => { save('categories', { ...(cat as Category), archived: true }); setCat(null) }}>Ausblenden</button> : null}
      onSave={v => save('categories', { id: cat.id ?? newId(), household_id: h.id, name: v.name, icon: v.icon ?? '', budget: cat.budget ?? null, archived: false, sort: cat.sort ?? Math.max(0, ...s.categories.map(c => c.sort)) + 1 })} />}
    {pay && <EditSheet title="Zahltag" onClose={() => setPay(false)}
      fields={[{ key: 'from', label: 'Frühestens am', type: 'number', min: 1, max: 31, hint: 'Ab dann fragt die App nach dem Gehalt.' }, { key: 'to', label: 'Spätestens am', type: 'number', min: 1, max: 31, hint: 'Bis dahin wird das Geld pro Tag eingeteilt.' }]}
      initial={{ from: String(h.payday_from), to: String(h.payday_to) }}
      onSave={v => v.from > v.to ? 'Der späteste Tag muss nach dem frühesten liegen.' : patch('households', h.id, { payday_from: v.from, payday_to: v.to })} />}
  </main>
}
