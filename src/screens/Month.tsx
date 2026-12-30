import { sortPeriods, summarize } from '../lib/finance'
import { dateShort, euro, euroRound } from '../lib/format'
import { monthlyTips, periodName } from '../lib/tips'
import type { State } from '../lib/types'
import { ExpenseList, newestFirst } from './Home'

export function Month({ s, id }: { s: State; id?: string }) {
  const ps = sortPeriods(s.periods)
  if (!ps.length) return <main><h1>Auswertung</h1><p className="empty">Tragt zuerst euer Gehalt ein, dann seht ihr hier, wohin das Geld geht.</p></main>
  const found = ps.findIndex(p => p.id === id), i = found < 0 ? ps.length - 1 : found
  const r = summarize(s, ps[i]), prev = i > 0 ? summarize(s, ps[i - 1]) : null
  const tips = monthlyTips(s, r, prev), spent = r.categories.filter(c => c.spent > 0), max = spent[0]?.spent ?? 1
  const share = (n: number) => r.income > 0 ? `${Math.round(n * 100 / r.income)} %` : ''
  const flow: [string, number][] = [['Feste Kosten', r.fixed], ['Alltag', r.spent], ['Schulden', r.debts], ['Sparen', r.goals]]
  return <main><h1>Auswertung</h1>
    <nav className="pager" aria-label="Monat">
      {i > 0 ? <a href={'#/auswertung/' + ps[i - 1].id} aria-label="Vorheriger Monat">‹</a> : <span />}
      <div><b>{periodName(ps[i].start_date)}</b><small>{dateShort(ps[i].start_date)} – {r.end ? dateShort(r.end) : 'heute'}</small></div>
      {i < ps.length - 1 ? <a href={'#/auswertung/' + ps[i + 1].id} aria-label="Nächster Monat">›</a> : <span />}</nav>
    <section className="card"><table className="flow"><tbody>
      <tr><th scope="row">Einnahmen</th><td /><td>{euro(r.income)}</td></tr>
      {flow.map(([l, n]) => <tr key={l}><th scope="row">{l}</th><td className="muted">{share(n)}</td><td>{n ? '−' : ''}{euro(n)}</td></tr>)}
    </tbody><tfoot><tr><th scope="row">{r.end ? 'Übrig geblieben' : 'Noch verfügbar'}</th><td>{r.available > 0 ? share(r.available) : ''}</td><td className={r.available < 0 ? 'neg' : ''}>{euro(r.available)}</td></tr></tfoot></table></section>
    <section><h2>Wohin das Geld im Alltag geht</h2>
      {spent.length ? <ul className="bars">{spent.map(c => { const before = prev?.categories.find(p => p.category.id === c.category.id)?.spent
        return <li key={c.category.id}><span className="line"><span className="grow">{c.category.icon} {c.category.name}</span><b className="num">{euro(c.spent)}</b></span><i style={{ width: Math.max(1, c.spent * 100 / max) + '%' }} />{prev && <small>Vormonat {euro(before ?? 0)}</small>}</li> })}</ul>
        : <p className="empty">Keine Ausgaben in diesem Monat.</p>}</section>
    {tips.length > 0 && <section><h2>{r.end ? 'Das könnt ihr verbessern' : 'Tipps für diesen Monat'}</h2>
      <ul className="tips">{tips.map(t => <li key={t.id} className={t.tone}><b>{t.title}</b><p>{t.text}</p></li>)}</ul></section>}
    {r.expenses.length > 0 && <section><h2>Alle Ausgaben ({r.expenses.length}, im Schnitt {euroRound(r.spent / r.expenses.length)})</h2><ExpenseList s={s} list={newestFirst(r.expenses)} /></section>}
  </main>
}
