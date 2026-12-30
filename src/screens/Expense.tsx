import { useState, type FormEvent } from 'react'
import { newId, remove, save } from '../lib/data'
import { sortPeriods, today } from '../lib/finance'
import { centsToInput, dateLong, parseEuro } from '../lib/format'
import type { Expense, State } from '../lib/types'
import { Delete, Sheet } from '../ui'

export function ExpenseSheet({ s, expense, onClose }: { s: State; expense?: Expense; onClose: () => void }) {
  const [amount, setAmount] = useState(expense ? centsToInput(expense.amount) : '')
  const [cat, setCat] = useState(expense?.category_id ?? '')
  const [date, setDate] = useState(expense?.date ?? today())
  const [note, setNote] = useState(expense?.note ?? '')
  const [error, setError] = useState<{ at: string; text: string } | null>(null)
  const first = sortPeriods(s.periods)[0].start_date
  const cats = s.categories.filter(c => !c.archived || c.id === cat).sort((a, b) => a.sort - b.sort)
  const author = expense && s.members.find(m => m.user_id === expense.created_by)
  function send(e: FormEvent) {
    e.preventDefault()
    const cents = parseEuro(amount)
    if (!cents) { setError({ at: 'amount', text: 'Bitte einen Betrag wie 12,50 eingeben.' }); document.getElementById('amount')?.focus(); return }
    if (!cat) return setError({ at: 'cat', text: 'Bitte eine Kategorie antippen.' })
    if (!date || date > today()) return setError({ at: 'date', text: 'Das Datum darf nicht in der Zukunft liegen.' })
    if (date < first) return setError({ at: 'date', text: `Das Datum liegt vor eurem ersten Monat (${dateLong(first)}).` })
    save('expenses', { id: expense?.id ?? newId(), household_id: s.households[0].id, category_id: cat, amount: cents, date, note: note.trim(), created_by: expense ? expense.created_by : s.me })
    onClose()
  }
  const err = (at: string) => error?.at === at && <small className="error" role="alert">{error.text}</small>
  return (
    <Sheet title={expense ? 'Ausgabe ändern' : 'Neue Ausgabe'} onClose={onClose}>
      <form onSubmit={send} noValidate>
        <div className="field"><label htmlFor="amount">Betrag</label>
          <span className="input eur big"><input id="amount" autoFocus inputMode="decimal" autoComplete="off" placeholder="0,00" value={amount} onChange={e => setAmount(e.target.value)} /></span>{err('amount')}</div>
        <fieldset className="field"><legend>Kategorie</legend>
          <div className="cats">{cats.map(c => <label key={c.id} className={cat === c.id ? 'on' : ''}><input type="radio" name="cat" checked={cat === c.id} onChange={() => setCat(c.id)} /><span aria-hidden>{c.icon}</span>{c.name}</label>)}</div>{err('cat')}</fieldset>
        <div className="field"><label htmlFor="date">Datum</label><span className="input"><input id="date" type="date" max={today()} min={first} value={date} onChange={e => setDate(e.target.value)} /></span>{err('date')}</div>
        <div className="field"><label htmlFor="note">Notiz <i>(optional)</i></label><span className="input"><input id="note" maxLength={200} value={note} onChange={e => setNote(e.target.value)} /></span></div>
        <button className="btn primary">Speichern</button>
        {expense && <Delete onDelete={() => { remove('expenses', expense.id); onClose() }} />}
        {author && <p className="muted center">Eingetragen von {author.display_name}</p>}
      </form>
    </Sheet>
  )
}
