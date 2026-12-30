import { useState } from 'react'
import { budgetLevel, currentPeriod, daysLeft, nextPayday, salaryDue, summarize, today } from '../lib/finance'
import { dateShort, euro, euroRound } from '../lib/format'
import { periodName } from '../lib/tips'
import type { Expense, State } from '../lib/types'
import { Meter, Row } from '../ui'
import { ExpenseSheet } from './Expense'
import { SalarySheet } from './Planning'

export function ExpenseList({ s, list }: { s: State; list: Expense[] }) {
  const [edit, setEdit] = useState<Expense | null>(null)
  return <>
    <ul className="list">{list.map(e => {
      const c = s.categories.find(c => c.id === e.category_id), who = s.members.find(m => m.user_id === e.created_by)
      return <Row key={e.id} icon={c?.icon ?? ''} title={e.note || c?.name} sub={[dateShort(e.date), e.note && c?.name, s.members.length > 1 && who?.display_name].filter(Boolean).join(' · ')} value={euro(e.amount)} onClick={() => setEdit(e)} />
    })}</ul>
    {edit && <ExpenseSheet s={s} expense={edit} onClose={() => setEdit(null)} />}
  </>
}
export const newestFirst = (l: Expense[]) => [...l].sort((a, b) => b.date.localeCompare(a.date))

export function Home({ s, onSalary }: { s: State; onSalary: (closed: string | null) => void }) {
  const [salary, setSalary] = useState(false)
  const p = currentPeriod(s), h = s.households[0], now = today()
  const sheet = salary && <SalarySheet s={s} onClose={() => setSalary(false)} onDone={onSalary} />
  if (!p) return <main>
    <h1>Willkommen!</h1>
    <section className="card"><h2>Womit fangt ihr an?</h2>
      <p>Tragt euer letztes Gehalt ein. An diesem Tag beginnt euer erster Monat. Danach kommen Miete, Auto und die anderen festen Kosten dazu.</p>
      <button className="btn primary" onClick={() => setSalary(true)}>Gehalt eintragen</button></section>{sheet}</main>

  const r = summarize(s, p), days = daysLeft(p.start_date, h.payday_to, now)
  const alerts = r.categories.filter(c => c.budget && budgetLevel(c.spent, c.budget) !== 'ok')
  const free = r.income - r.fixed - r.goals - r.debts
  return <main>
    <h1 className="sub">{periodName(p.start_date)}</h1>
    <section className="hero">
      <span>Noch verfügbar</span>
      <strong className={r.available < 0 ? 'neg' : ''}>{euro(r.available)}</strong>
      <Meter part={free > 0 ? r.available / free : 0} level={r.available < 0 ? 'over' : 'ok'} label="Anteil, der noch übrig ist" />
      {r.available < 0 ? <p>Es ist mehr verplant, als in diesem Monat da ist.</p>
        : days > 1 ? <p><b>{euro(Math.floor(r.available / days))} pro Tag</b>, damit es bis zum Gehalt am {dateShort(nextPayday(p.start_date, h.payday_to))} reicht</p>
        : <p>So viel bleibt bis zum nächsten Gehalt.</p>}
    </section>
    {salaryDue(p.start_date, h.payday_from, now) && <section className="card call"><h2>Ist das Gehalt schon da?</h2><p>Mit dem neuen Gehalt schließt ihr den Monat ab und beginnt den nächsten.</p><button className="btn primary" onClick={() => setSalary(true)}>Gehalt eintragen</button></section>}
    {!s.fixed_costs.length && <section className="card call"><h2>Feste Kosten fehlen noch</h2><p>Erst mit Miete, Strom und Auto stimmt der verfügbare Betrag.</p><a className="btn" href="#/planung/fix">Feste Kosten eintragen</a></section>}
    {alerts.length > 0 && <section><h2>Limits im Blick</h2><ul className="list">{alerts.map(({ category: c, spent, budget }) => {
      const over = spent > budget!
      return <li key={c.id} className="row stack"><span className="line"><span className="icon" aria-hidden>{c.icon}</span><b className="grow">{c.name}</b><span className={'tag ' + (over ? 'over' : 'warn')}>{over ? `${euroRound(spent - budget!)} drüber` : spent === budget ? 'Limit erreicht' : `noch ${euroRound(budget! - spent)}`}</span></span>
        <Meter part={spent / budget!} level={over ? 'over' : 'warn'} label={c.name} /><small>{euro(spent)} von {euro(budget!)}</small></li>
    })}</ul></section>}
    <section><div className="line"><h2 className="grow">Letzte Ausgaben</h2>{r.expenses.length > 5 && <a href="#/auswertung">Alle anzeigen</a>}</div>
      {r.expenses.length ? <ExpenseList s={s} list={newestFirst(r.expenses).slice(0, 5)} /> : <p className="empty">Noch keine Ausgaben in diesem Monat. Tippt unten auf das Plus.</p>}</section>
    {sheet}
  </main>
}
