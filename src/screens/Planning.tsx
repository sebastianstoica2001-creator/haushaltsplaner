import { useState, type ReactNode } from 'react'
import { newId, patch, remove, save, startPeriod } from '../lib/data'
import { addDays, addMonths, budgetLevel, currentPeriod, daysBetween, goalContribution, goalNeeded, monthlyShare, nextPayday, payoff, sortPeriods, summarize, today } from '../lib/finance'
import { centsToInput, dateLong, dateShort, euro, monthName, months } from '../lib/format'
import type { Category, Debt, FixedCost, Goal, Income, State } from '../lib/types'
import { EditSheet, Meter, Row } from '../ui'

export function SalarySheet({ s, onClose, onDone }: { s: State; onClose: () => void; onDone: (closed: string | null) => void }) {
  const p = currentPeriod(s), now = today()
  const early = p && daysBetween(now, nextPayday(p.start_date, s.households[0].payday_from)) > 10
  return <EditSheet title="Gehalt erhalten" submit={p ? 'Neuen Monat beginnen' : 'Monat beginnen'} onClose={onClose}
    note={early ? 'Der laufende Monat ist noch jung. Für Bonus oder Nebenjob tragt besser unter Planung eine weitere Einnahme ein.' : p ? 'Damit wird der laufende Monat abgeschlossen. Sparraten und Kreditraten werden verbucht.' : undefined}
    fields={[{ key: 'amount', label: 'Netto-Gehalt', type: 'money' }, { key: 'date', label: 'Auf dem Konto seit', type: 'date', maxDate: now, minDate: p && addDays(p.start_date, 1), hint: 'An diesem Tag beginnt der neue Monat.' }]}
    initial={{ date: now }} onSave={async v => { onDone(await startPeriod(v.date, v.amount, p?.id ?? null)) }} />
}

const INTERVAL = { monthly: 'monatlich', quarterly: 'vierteljährlich', yearly: 'jährlich' } as const
const Add = ({ onClick, children }: { onClick: () => void; children: ReactNode }) => <button className="btn" onClick={onClick}>{children}</button>

function Fixed({ s, onSalary }: { s: State; onSalary: (c: string | null) => void }) {
  const [edit, setEdit] = useState<Partial<FixedCost> | null>(null)
  const [inc, setInc] = useState<Partial<Income> | null>(null)
  const [sal, setSal] = useState(false), [begin, setBegin] = useState(false)
  const p = currentPeriod(s), h = s.households[0].id, ps = sortPeriods(s.periods)
  const incomes = s.incomes.filter(i => i.period_id === p?.id)
  const total = s.fixed_costs.reduce((a, f) => a + monthlyShare(f), 0)
  return <>
    <section><h2>Einnahmen{p && ` seit ${dateShort(p.start_date)}`}</h2>
      {p && <ul className="list">{incomes.map(i => <Row key={i.id} title={i.label} value={euro(i.amount)} onClick={() => setInc(i)} />)}
        <Row title="Beginn des Monats" value={dateLong(p.start_date)} onClick={() => setBegin(true)} /></ul>}
      <div className="btns"><Add onClick={() => setSal(true)}>Neues Gehalt</Add>{p && <Add onClick={() => setInc({})}>Weitere Einnahme</Add>}</div></section>
    <section><div className="line"><h2 className="grow">Feste Kosten</h2><span className="num">{euro(total)} / Monat</span></div>
      {s.fixed_costs.length ? <ul className="list">{[...s.fixed_costs].sort((a, b) => monthlyShare(b) - monthlyShare(a)).map(f =>
        <Row key={f.id} title={f.name} sub={f.interval !== 'monthly' ? `${euro(f.amount)} ${INTERVAL[f.interval]}, wird monatlich zurückgelegt` : undefined} value={euro(monthlyShare(f))} onClick={() => setEdit(f)} />)}</ul>
        : <p className="empty">Zum Beispiel Miete, Strom, Handy oder Kfz-Versicherung.</p>}
      <div className="btns"><Add onClick={() => setEdit({})}>Feste Kosten hinzufügen</Add></div></section>
    {edit && <EditSheet title={edit.id ? 'Feste Kosten ändern' : 'Neue feste Kosten'} onClose={() => setEdit(null)} note="Kredite bitte nur unter Schulden eintragen, sonst zählen sie doppelt."
      fields={[{ key: 'name', label: 'Name', type: 'text' }, { key: 'amount', label: 'Betrag', type: 'money' }, { key: 'interval', label: 'Wie oft?', type: 'select', options: Object.entries(INTERVAL) }]}
      initial={{ name: edit.name ?? '', amount: edit.amount ? centsToInput(edit.amount) : '', interval: edit.interval ?? 'monthly' }}
      extra={v => v.amount && v.interval !== 'monthly' ? <p className="result">Pro Monat zurücklegen: <b>{euro(monthlyShare(v as FixedCost))}</b></p> : null}
      onSave={v => save('fixed_costs', { id: edit.id ?? newId(), household_id: h, name: v.name, amount: v.amount, interval: v.interval })}
      onDelete={edit.id ? () => remove('fixed_costs', edit.id!) : undefined} />}
    {inc && p && <EditSheet title={inc.id ? 'Einnahme ändern' : 'Weitere Einnahme'} onClose={() => setInc(null)}
      fields={[{ key: 'label', label: 'Bezeichnung', type: 'text', hint: 'Zum Beispiel Bonus oder Kindergeld' }, { key: 'amount', label: 'Betrag', type: 'money' }]}
      initial={{ label: inc.label ?? '', amount: inc.amount ? centsToInput(inc.amount) : '' }}
      onSave={v => save('incomes', { id: inc.id ?? newId(), household_id: h, period_id: inc.period_id ?? p.id, label: v.label, amount: v.amount, is_salary: inc.is_salary ?? false })}
      onDelete={inc.id && !inc.is_salary ? () => remove('incomes', inc.id!) : undefined} />}
    {begin && p && <EditSheet title="Beginn des Monats" onClose={() => setBegin(false)}
      fields={[{ key: 'date', label: 'Gehalt war da am', type: 'date', maxDate: today(), minDate: ps.length > 1 ? addDays(ps.at(-2)!.start_date, 1) : undefined, hint: 'Ausgaben ab diesem Tag zählen zum laufenden Monat.' }]}
      initial={{ date: p.start_date }} onSave={v => patch('periods', p.id, { start_date: v.date })} />}
    {sal && <SalarySheet s={s} onClose={() => setSal(false)} onDone={onSalary} />}
  </>
}

function Budgets({ s }: { s: State }) {
  const [edit, setEdit] = useState<Category | null>(null)
  const p = currentPeriod(s), r = p && summarize(s, p)
  const cats = s.categories.filter(c => !c.archived).sort((a, b) => a.sort - b.sort)
  return <section><h2>Limits pro Monat</h2><p className="muted">Ab 80 % warnt euch die Übersicht.</p>
    <ul className="list">{cats.map(c => {
      const spent = r?.categories.find(x => x.category.id === c.id)?.spent ?? 0
      return <li key={c.id}><button className="row stack" onClick={() => setEdit(c)}><span className="line"><span className="icon" aria-hidden>{c.icon}</span><b className="grow">{c.name}</b><span className="num">{c.budget ? euro(c.budget) : <span className="action">Limit setzen</span>}</span></span>
        {c.budget && <><Meter part={spent / c.budget} level={budgetLevel(spent, c.budget)} label={c.name} /><small>{euro(spent)} ausgegeben{spent > c.budget ? `, ${euro(spent - c.budget)} über dem Limit` : `, noch ${euro(c.budget - spent)}`}</small></>}</button></li>
    })}</ul>
    {edit && <EditSheet title={`Limit: ${edit.name}`} onClose={() => setEdit(null)} fields={[{ key: 'budget', label: 'Höchstens pro Monat', type: 'money', optional: true, hint: 'Leer lassen für kein Limit.' }]}
      initial={{ budget: edit.budget ? centsToInput(edit.budget) : '' }} onSave={v => save('categories', { ...edit, budget: v.budget })} />}
  </section>
}

function Goals({ s }: { s: State }) {
  const [edit, setEdit] = useState<Partial<Goal> | null>(null)
  const now = today()
  return <section><h2>Sparziele</h2>
    {s.goals.length ? <ul className="list">{s.goals.map(g => {
      const need = goalNeeded(g, now), done = g.saved >= g.target
      return <li key={g.id}><button className="row stack" onClick={() => setEdit(g)}><span className="line"><b className="grow">{g.name}</b><span className="num">{euro(goalContribution(g))} / Monat</span></span>
        <Meter part={g.saved / g.target} label={g.name} /><small>{euro(g.saved)} von {euro(g.target)} bis {monthName(g.target_date)}</small>
        {done ? <span className="tag good">Ziel erreicht</span> : g.monthly < need && <span className="tag warn">Nötig sind {euro(need)} pro Monat</span>}</button></li>
    })}</ul> : <p className="empty">Zum Beispiel ein Urlaub oder ein Notgroschen für kaputte Geräte.</p>}
    <div className="btns"><Add onClick={() => setEdit({})}>Sparziel hinzufügen</Add></div>
    {edit && <EditSheet title={edit.id ? 'Sparziel ändern' : 'Neues Sparziel'} onClose={() => setEdit(null)}
      fields={[{ key: 'name', label: 'Wofür?', type: 'text' }, { key: 'target', label: 'Zielbetrag', type: 'money' }, { key: 'target_date', label: 'Bis wann?', type: 'date' },
        { key: 'saved', label: 'Schon gespart', type: 'money', zero: true, hint: 'Wächst bei jedem Monatsabschluss um eure Sparrate.' }, { key: 'monthly', label: 'Sparrate pro Monat', type: 'money', zero: true, hint: 'Wird vom verfügbaren Geld abgezogen.' }]}
      initial={{ name: edit.name ?? '', target: edit.target ? centsToInput(edit.target) : '', target_date: edit.target_date ?? addMonths(now, 12), saved: centsToInput(edit.saved ?? 0), monthly: edit.monthly !== undefined ? centsToInput(edit.monthly) : '' }}
      extra={v => v.target && v.target_date && v.saved != null ? <p className="result">Um es rechtzeitig zu schaffen: <b>{euro(goalNeeded(v as Goal, now))} pro Monat</b></p> : null}
      onSave={v => save('goals', { id: edit.id ?? newId(), household_id: s.households[0].id, name: v.name, target: v.target, target_date: v.target_date, saved: v.saved, monthly: v.monthly })}
      onDelete={edit.id ? () => remove('goals', edit.id!) : undefined} />}
  </section>
}

function Payoff({ d }: { d: Pick<Debt, 'balance' | 'rate_bp' | 'monthly'> }) {
  const [more, setMore] = useState(5000)
  const a = payoff(d), b = payoff({ ...d, monthly: d.monthly + more })
  return <div className="result">
    {a ? <p>Abbezahlt in <b>{months(a.months)}</b> ({monthName(addMonths(today(), a.months))}), Zinsen bis dahin {euro(a.interest)}</p> : <p className="error">Mit dieser Rate wird der Kredit nie abbezahlt. Sie muss über den Zinsen liegen.</p>}
    <div className="seg small" role="group" aria-label="Zusätzlich pro Monat">{[2500, 5000, 10000].map(m => <button type="button" key={m} aria-pressed={m === more} onClick={() => setMore(m)}>+{m / 100} €</button>)}</div>
    {b ? <p>Mit {more / 100} € mehr im Monat: <b>{months(b.months)}</b>{a && <>, {euro(a.interest - b.interest)} weniger Zinsen</>}</p> : <p>Auch {more / 100} € mehr im Monat reichen noch nicht.</p>}
  </div>
}
function Debts({ s }: { s: State }) {
  const [edit, setEdit] = useState<Partial<Debt> | null>(null)
  return <section><div className="line"><h2 className="grow">Schulden</h2>{s.debts.length > 0 && <span className="num">{euro(s.debts.reduce((a, d) => a + d.balance, 0))}</span>}</div>
    {s.debts.length ? <ul className="list">{s.debts.map(d => { const x = payoff(d); return <Row key={d.id} title={d.name} sub={d.balance === 0 ? 'Abbezahlt' : `${euro(d.monthly)} im Monat, ${x ? `fertig in ${months(x.months)}` : 'Rate zu niedrig'}`} value={euro(d.balance)} onClick={() => setEdit(d)} /> })}</ul>
      : <p className="empty">Kredite, Ratenkäufe oder Kreditkarten. Die Rate wird vom verfügbaren Geld abgezogen.</p>}
    <div className="btns"><Add onClick={() => setEdit({})}>Schulden hinzufügen</Add></div>
    {edit && <EditSheet title={edit.id ? 'Schulden ändern' : 'Neue Schulden'} onClose={() => setEdit(null)}
      fields={[{ key: 'name', label: 'Name', type: 'text' }, { key: 'balance', label: 'Restschuld', type: 'money', zero: true, hint: 'Sinkt bei jedem Monatsabschluss.' }, { key: 'rate_bp', label: 'Zinsen pro Jahr', type: 'percent' }, { key: 'monthly', label: 'Rate pro Monat', type: 'money' }]}
      initial={{ name: edit.name ?? '', balance: edit.balance !== undefined ? centsToInput(edit.balance) : '', rate_bp: centsToInput(edit.rate_bp ?? 0), monthly: edit.monthly ? centsToInput(edit.monthly) : '' }}
      extra={v => v.balance && v.monthly && v.rate_bp != null ? <Payoff d={v as Debt} /> : null}
      onSave={v => save('debts', { id: edit.id ?? newId(), household_id: s.households[0].id, name: v.name, balance: v.balance, rate_bp: v.rate_bp, monthly: v.monthly })}
      onDelete={edit.id ? () => remove('debts', edit.id!) : undefined} />}
  </section>
}

const TABS = [['fix', 'Fix'], ['limits', 'Limits'], ['sparen', 'Sparen'], ['schulden', 'Schulden']]
export function Planning({ s, tab = 'fix', onSalary }: { s: State; tab?: string; onSalary: (c: string | null) => void }) {
  return <main><h1>Planung</h1>
    <nav className="seg" aria-label="Bereich">{TABS.map(([k, l]) => <a key={k} href={'#/planung/' + k} aria-current={k === tab ? 'page' : undefined}>{l}</a>)}</nav>
    {tab === 'limits' ? <Budgets s={s} /> : tab === 'sparen' ? <Goals s={s} /> : tab === 'schulden' ? <Debts s={s} /> : <Fixed s={s} onSalary={onSalary} />}
  </main>
}
