import { describe, expect, it } from 'vitest'
import { addMonths, budgetLevel, daysLeft, goalContribution, goalNeeded, monthlyShare, nextPayday, payoff, periodLabelDate, salaryDue, summarize, today } from './finance'
import { months, parseEuro, parsePercent } from './format'
import { monthlyTips } from './tips'
import type { State } from './types'

const h = { household_id: 'h' }
function base(): State {
  return {
    me: 'u', households: [{ id: 'h', name: 'H', payday_from: 28, payday_to: 30 }], members: [],
    periods: [{ id: 'p1', ...h, start_date: '2026-01-28', plan: null }],
    incomes: [{ id: 'i1', ...h, period_id: 'p1', label: 'Gehalt', amount: 300000, is_salary: true }],
    categories: [
      { id: 'food', ...h, name: 'Essen', icon: '', budget: 40000, archived: false, sort: 1 },
      { id: 'fun', ...h, name: 'Freizeit', icon: '', budget: null, archived: false, sort: 2 }],
    fixed_costs: [{ id: 'f1', ...h, name: 'Miete', amount: 90000, interval: 'monthly' }, { id: 'f2', ...h, name: 'Kfz', amount: 60000, interval: 'yearly' }],
    expenses: [], goals: [], debts: [],
  }
}
const exp = (id: string, category_id: string, amount: number, date: string) => ({ id, ...h, category_id, amount, date, note: '', created_by: 'u' })

describe('input', () => {
  it('reads German amounts', () => {
    expect(['12', '12,5', '12,50', '12.50', '1.234,56', '1.200', '1200', ' 9,99 € '].map(parseEuro)).toEqual([1200, 1250, 1250, 1250, 123456, 120000, 120000, 999])
    expect(['', 'abc', '-5', '1,234', '1,2,3', '12.34.5', '1.23,4'].map(parseEuro)).toEqual(Array(7).fill(null))
    expect(['5,25', '0', '101', 'x'].map(parsePercent)).toEqual([525, 0, null, null])
  })
  it('writes durations', () => expect([1, 12, 14, 25].map(months)).toEqual(['1 Monat', '1 Jahr', '1 Jahr 2 Monate', '2 Jahre 1 Monat']))
})

describe('budget months', () => {
  it('finds the next payday from the 28th to the 30th, in February and over new year', () => {
    expect(nextPayday('2026-01-28', 28)).toBe('2026-02-28')
    expect(nextPayday('2026-01-30', 30)).toBe('2026-02-28')
    expect(nextPayday('2028-01-30', 30)).toBe('2028-02-29')
    expect(nextPayday('2026-02-28', 30)).toBe('2026-03-30')
    expect(nextPayday('2026-12-29', 28)).toBe('2027-01-28')
    expect(nextPayday('2026-03-02', 28)).toBe('2026-03-28')
    expect(nextPayday('2026-02-27', 28)).toBe('2026-03-28')
  })
  it('adds months without leaving the month', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28')
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-15')
  })
  it('names the month the salary pays for', () => {
    expect(periodLabelDate('2026-12-28')).toBe('2027-01-01')
    expect(periodLabelDate('2026-03-02')).toBe('2026-03-01')
  })
  it('counts days left and reminds about salary', () => {
    expect(daysLeft('2026-02-28', 30, '2026-03-28')).toBe(2)
    expect(daysLeft('2026-02-28', 30, '2026-04-05')).toBe(1)
    expect(salaryDue('2026-02-28', 28, '2026-03-27')).toBe(false)
    expect(salaryDue('2026-02-28', 28, '2026-03-28')).toBe(true)
  })
  it('uses the local date', () => expect(today(new Date(2026, 0, 5, 0, 30))).toBe('2026-01-05'))
})

describe('summary', () => {
  it('calculates what is available and sets aside yearly costs', () => {
    const s = base()
    s.goals = [{ id: 'g', ...h, name: 'Urlaub', target: 100000, target_date: '2026-12-01', saved: 95000, monthly: 10000 }]
    s.debts = [{ id: 'd', ...h, name: 'Kredit', balance: 100000, rate_bp: 0, monthly: 20000 }]
    s.expenses = [exp('a', 'food', 5000, '2026-01-28'), exp('b', 'fun', 2500, '2026-02-10'), exp('old', 'fun', 999, '2026-01-27')]
    const r = summarize(s, s.periods[0])
    expect(r).toMatchObject({ income: 300000, fixed: 95000, goals: 5000, debts: 20000, spent: 7500, available: 172500 })
  })
  it('puts spending on payday into the new month and keeps the closed plan', () => {
    const s = base()
    s.periods[0].plan = { fixed: [{ id: 'f1', name: 'Miete', amount: 80000 }], goals: [], debts: [], budgets: {} }
    s.periods.push({ id: 'p2', ...h, start_date: '2026-02-28', plan: null })
    s.expenses = [exp('a', 'food', 100, '2026-02-27'), exp('b', 'food', 200, '2026-02-28')]
    const [a, b] = s.periods.map(p => summarize(s, p))
    expect([a.spent, a.fixed, a.end]).toEqual([100, 80000, '2026-02-27'])
    expect([b.spent, b.fixed, b.end]).toEqual([200, 95000, null])
  })
  it('rounds shares up and rates budgets', () => {
    expect(monthlyShare({ amount: 10000, interval: 'quarterly' })).toBe(3334)
    expect([79, 80, 100, 101].map(x => budgetLevel(x, 100))).toEqual(['ok', 'warn', 'warn', 'over'])
  })
})

describe('goals and debts', () => {
  it('calculates the monthly amount', () => {
    const g = { id: 'g', ...h, name: '', target: 120000, saved: 0, target_date: '2027-01-15', monthly: 5000 }
    expect(goalNeeded(g, '2026-01-15')).toBe(10000)
    expect(goalNeeded(g, '2027-05-01')).toBe(120000)
    expect(goalContribution({ ...g, saved: 130000 })).toBe(0)
  })
  it('calculates the payoff', () => {
    expect(payoff({ balance: 100000, rate_bp: 0, monthly: 30000 })).toEqual({ months: 4, interest: 0 })
    expect(payoff({ balance: 100000, rate_bp: 1200, monthly: 1000 })).toBeNull()
    expect(payoff({ balance: 100000, rate_bp: 0, monthly: 0 })).toBeNull()
    expect(payoff({ balance: 100000, rate_bp: 1200, monthly: 101000 })).toEqual({ months: 1, interest: 1000 })
    expect(payoff({ balance: 0, rate_bp: 500, monthly: 0 })).toEqual({ months: 0, interest: 0 })
  })
})

describe('tips', () => {
  it('works in the first month with nothing to compare', () => {
    const s = base()
    expect(monthlyTips(s, summarize(s, s.periods[0]), null).map(t => t.id)).toEqual(['reserve'])
    s.incomes = []
    expect(monthlyTips(s, summarize(s, s.periods[0]), null)).toEqual([])
  })
  it('names what rose and which limit broke', () => {
    const s = base()
    s.periods.push({ id: 'p2', ...h, start_date: '2026-02-28', plan: null })
    s.incomes.push({ ...s.incomes[0], id: 'i2', period_id: 'p2' })
    s.expenses = [exp('a', 'food', 35000, '2026-02-01'), exp('b', 'food', 43500, '2026-03-01')]
    const [p, c] = s.periods.map(x => summarize(s, x))
    const tips = monthlyTips(s, c, p)
    expect(tips.map(t => t.id)).toEqual(expect.arrayContaining(['budget-food', 'rise-food']))
    expect(tips.find(t => t.id === 'rise-food')!.title.replace(/\s/g, ' ')).toBe('Essen: schon 85 € mehr als im Vormonat')
  })
  it('warns about a debt that never ends', () => {
    const s = base()
    s.debts = [{ id: 'd', ...h, name: 'Karte', balance: 500000, rate_bp: 1800, monthly: 5000 }]
    expect(monthlyTips(s, summarize(s, s.periods[0]), null).map(t => t.id)).toContain('debt-never')
  })
})
