import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { parseEuro, parsePercent } from './lib/format'

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close() }, [])
  return (
    <dialog ref={ref} className="sheet" aria-label={title} onCancel={e => { e.preventDefault(); onClose() }}>
      <header><button type="button" className="link" onClick={onClose}>Abbrechen</button><h2>{title}</h2><span /></header>
      <div className="sheet-body">{children}</div>
    </dialog>
  )
}

export function Delete({ onDelete, label = 'Löschen', confirm = 'Wirklich löschen' }: { onDelete: () => void; label?: string; confirm?: string }) {
  const [sure, setSure] = useState(false)
  return <button type="button" className={'btn danger' + (sure ? ' sure' : '')} onClick={() => sure ? onDelete() : setSure(true)}>{sure ? confirm : label}</button>
}

export function Meter({ part, level = 'ok', label }: { part: number; level?: 'ok' | 'warn' | 'over'; label: string }) {
  const pct = Math.min(100, Math.max(0, Math.round(part * 100)))
  return <div className={'meter ' + level} role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: pct + '%' }} /></div>
}

export function Row({ icon, title, sub, value, onClick }: { icon?: string; title: ReactNode; sub?: ReactNode; value?: ReactNode; onClick?: () => void }) {
  const inner = <>{icon !== undefined && <span className="icon" aria-hidden>{icon}</span>}<span className="grow"><b>{title}</b>{sub && <small>{sub}</small>}</span>{value !== undefined && <span className="num">{value}</span>}</>
  return onClick ? <li><button type="button" className="row" onClick={onClick}>{inner}</button></li> : <li className="row">{inner}</li>
}

export interface Field {
  key: string; label: string; type: 'text' | 'money' | 'percent' | 'date' | 'select' | 'number'
  hint?: string; optional?: boolean; options?: [string, string][]; max?: number; min?: number; maxDate?: string; minDate?: string; zero?: boolean
}
type Values = Record<string, any>
/** Checks one field. Returns the finished value or a German error text. */
function check(f: Field, raw: string): { value?: any; error?: string } {
  const s = raw.trim()
  if (!s) return f.optional ? { value: null } : { error: 'Bitte ausfüllen.' }
  if (f.type === 'money') { const v = parseEuro(s); return v === null ? { error: 'Bitte einen Betrag wie 12,50 eingeben.' } : v === 0 && !f.zero ? { error: 'Der Betrag muss größer als 0 sein.' } : { value: v } }
  if (f.type === 'percent') { const v = parsePercent(s); return v === null ? { error: 'Bitte einen Prozentsatz wie 5,25 eingeben.' } : { value: v } }
  if (f.type === 'number') { const v = Number(s); return !Number.isInteger(v) || v < (f.min ?? 0) || v > (f.max ?? 1e9) ? { error: `Bitte eine Zahl von ${f.min} bis ${f.max} eingeben.` } : { value: v } }
  if (f.type === 'date' && ((f.minDate && s < f.minDate) || (f.maxDate && s > f.maxDate))) return { error: f.maxDate && s > f.maxDate ? 'Das Datum liegt in der Zukunft.' : 'Das Datum liegt zu früh.' }
  return { value: s }
}

/** One form for salary, fixed costs, goals, debts and settings. */
export function EditSheet({ title, fields, initial, onSave, onClose, onDelete, extra, note, submit = 'Speichern' }: {
  title: string; fields: Field[]; initial: Record<string, string>; submit?: string; note?: ReactNode
  onSave: (v: Values) => void | string | Promise<void | string>; onClose: () => void; onDelete?: () => void; extra?: (v: Values) => ReactNode
}) {
  const [vals, setVals] = useState(initial)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [fail, setFail] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const parsed: Values = {}
  for (const f of fields) parsed[f.key] = check(f, vals[f.key] ?? '').value
  async function send(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    const errs: Record<string, string> = {}
    for (const f of fields) { const r = check(f, vals[f.key] ?? ''); if (r.error) errs[f.key] = r.error }
    setErrors(errs); setFail(null)
    const first = fields.find(f => errs[f.key])
    if (first) { document.getElementById('f-' + first.key)?.focus(); return }
    setBusy(true)
    try { const m = await onSave(parsed); if (m) setFail(m); else onClose() } catch (x) { setFail((x as Error).message) } finally { setBusy(false) }
  }
  return (
    <Sheet title={title} onClose={onClose}>
      <form onSubmit={send} noValidate>
        {note && <p className="note">{note}</p>}
        {fields.map(f => {
          const p = { id: 'f-' + f.key, value: vals[f.key] ?? '', onChange: (e: { target: { value: string } }) => setVals({ ...vals, [f.key]: e.target.value }), 'aria-invalid': !!errors[f.key], 'aria-describedby': errors[f.key] || f.hint ? 'h-' + f.key : undefined }
          return <div className="field" key={f.key}>
            <label htmlFor={p.id}>{f.label}{f.optional && <i> (optional)</i>}</label>
            {f.type === 'select' ? <select {...p}>{f.options!.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
              : <span className={'input' + (f.type === 'money' ? ' eur' : f.type === 'percent' ? ' pct' : '')}><input {...p} type={f.type === 'date' ? 'date' : 'text'} inputMode={f.type === 'money' || f.type === 'percent' ? 'decimal' : f.type === 'number' ? 'numeric' : undefined} maxLength={f.type === 'text' ? f.max ?? 60 : undefined} autoComplete="off" /></span>}
            {errors[f.key] ? <small className="error" id={'h-' + f.key}>{errors[f.key]}</small> : f.hint && <small id={'h-' + f.key}>{f.hint}</small>}
          </div>
        })}
        {extra?.(parsed)}
        {fail && <p className="error" role="alert">{fail}</p>}
        <button className="btn primary" disabled={busy}>{busy ? 'Moment …' : submit}</button>
        {onDelete && <Delete onDelete={() => { onDelete(); onClose() }} />}
      </form>
    </Sheet>
  )
}
