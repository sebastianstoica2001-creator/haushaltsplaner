import { addDays, addMonths, livePlan, today } from './finance'
import type { State } from './types'

/** Invented sample data, stored only on this device. Opened with ?demo */
export function demoState(empty = false): State {
  const h = { household_id: 'demo' }
  const cats: [string, string, number | null][] = [['Lebensmittel', '🛒', 45000], ['Restaurant', '🍽️', 12000], ['Auto & Tanken', '⛽', 16000], ['Haushalt', '🧽', null], ['Kleidung', '👕', 8000], ['Gesundheit', '💊', null], ['Freizeit', '🎉', 10000], ['Geschenke', '🎁', null], ['Sonstiges', '📦', null]]
  const s: State = {
    me: 'me',
    households: [{ id: 'demo', name: 'Beispiel-Haushalt', payday_from: 28, payday_to: 30 }],
    members: [{ user_id: 'me', ...h, display_name: 'Ich' }, { user_id: 'partner', ...h, display_name: 'Partnerin' }],
    categories: cats.map(([name, icon, budget], i) => ({ id: 'c' + i, ...h, name, icon, budget: empty ? null : budget, archived: false, sort: i + 1 })),
    periods: [], incomes: [], fixed_costs: [], expenses: [], goals: [], debts: [],
  }
  if (empty) return s
  const now = today()
  // The current month is always 17 days old, so the sample looks the same on every day.
  const start = addDays(now, -17), starts = [addMonths(start, -2), addMonths(start, -1), start]
  const payday = Math.min(29, Number(start.slice(8)))
  s.households[0] = { ...s.households[0], payday_from: payday, payday_to: payday + 2 }
  s.fixed_costs = [
    { id: 'f0', ...h, name: 'Miete warm', amount: 98000, interval: 'monthly' }, { id: 'f1', ...h, name: 'Strom', amount: 8500, interval: 'monthly' },
    { id: 'f2', ...h, name: 'Internet & Handy', amount: 6498, interval: 'monthly' }, { id: 'f3', ...h, name: 'Rundfunkbeitrag', amount: 5508, interval: 'quarterly' },
    { id: 'f4', ...h, name: 'Kfz-Versicherung', amount: 62400, interval: 'yearly' }]
  s.goals = [
    { id: 'g0', ...h, name: 'Sommerurlaub', target: 240000, target_date: addMonths(now, 8), saved: 90000, monthly: 20000 },
    { id: 'g1', ...h, name: 'Notgroschen', target: 360000, target_date: addMonths(now, 20), saved: 115000, monthly: 10000 }]
  s.debts = [{ id: 'd0', ...h, name: 'Autokredit', balance: 784000, rate_bp: 549, monthly: 23000 }]
  const plan = livePlan(s)
  s.periods = starts.map((start_date, i) => ({ id: 'p' + i, ...h, start_date, plan: i < 2 ? plan : null }))
  s.incomes = [284000, 291500, 287300].map((amount, i) => ({ id: 'i' + i, ...h, period_id: 'p' + i, label: 'Gehalt', amount, is_salary: true }))
  s.incomes.push({ id: 'ix', ...h, period_id: 'p1', label: 'Bonus', amount: 15000, is_salary: false })
  const sample: [number, number, number, string][] = [ // category, day, cents, note
    [0, 1, 6432, 'Wocheneinkauf'], [2, 2, 6810, 'Tanken'], [1, 3, 4250, 'Pizzeria'], [0, 5, 3875, ''], [3, 6, 2199, 'Drogerie'], [6, 7, 2600, 'Kino'],
    [0, 9, 7120, 'Wocheneinkauf'], [1, 10, 5890, 'Essen mit Freunden'], [4, 11, 4999, 'Schuhe'], [5, 12, 1245, 'Apotheke'], [0, 13, 5544, ''], [1, 15, 2380, 'Mittagessen'], [2, 16, 5220, 'Tanken'],
    [0, 19, 6890, 'Wocheneinkauf'], [6, 21, 3450, 'Schwimmbad'], [0, 23, 4410, ''], [7, 25, 3000, 'Geburtstag'], [0, 26, 5230, '']]
  starts.forEach((d, m) => sample.forEach(([c, day, amount, note], i) => {
    if (m === 2 && day > 17) return
    const factor = m === 2 ? 100 : c === 1 ? 62 : 88 + ((i * 7 + m * 11) % 20)
    s.expenses.push({ id: `e${m}-${i}`, ...h, category_id: 'c' + c, amount: Math.round(amount * factor / 100), date: addDays(d, day), note, created_by: i % 3 ? 'me' : 'partner' })
  }))
  return s
}
