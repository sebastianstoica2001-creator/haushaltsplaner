import { today } from './finance'
import { centsToInput, dateLong } from './format'
import type { State } from './types'

/** Quotes a cell, and stops Excel from running notes such as "=1+1" as formulas. */
const cell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? "'" + v : v).replace(/"/g, '""')}"`
export function toCsv(s: State): string {
  const rows = [...s.expenses].sort((a, b) => a.date.localeCompare(b.date)).map(e => [
    dateLong(e.date), s.categories.find(c => c.id === e.category_id)?.name ?? '', centsToInput(e.amount), e.note, s.members.find(m => m.user_id === e.created_by)?.display_name ?? ''].map(cell).join(';'))
  return '\uFEFF' + ['Datum;Kategorie;Betrag;Notiz;Person', ...rows].join('\r\n')
}
export async function exportFile(s: State, kind: 'csv' | 'json') {
  const body = kind === 'csv' ? toCsv(s) : JSON.stringify({ app: 'haushaltsplaner', version: 1, ...s }, null, 2)
  const type = kind === 'csv' ? 'text/csv' : 'application/json'
  const file = new File([body], `haushalt-${today()}.${kind}`, { type })
  // Installed iPhone apps cannot download files, but they can share them ("In Dateien sichern").
  if (navigator.maxTouchPoints > 0 && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return } catch (e) { if ((e as Error).name === 'AbortError') return }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file); a.download = file.name; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}
