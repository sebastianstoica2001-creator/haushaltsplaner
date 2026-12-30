import type { Category, Debt, Expense, FixedCost, Goal, Period, Plan, State } from './types'

// ---------- dates (calculated in UTC so summer time can never shift a day) ----------
const DAY = 86_400_000
const ms = (d: string) => Date.parse(d + 'T00:00:00Z')
const iso = (t: number) => new Date(t).toISOString().slice(0, 10)
const pad = (n: number) => String(n).padStart(2, '0')
export function today(now = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}
export const addDays = (d: string, n: number) => iso(ms(d) + n * DAY)
export const daysBetween = (a: string, b: string) => Math.round((ms(b) - ms(a)) / DAY)
/** Adds months and keeps the day inside the month (31.01. + 1 = 28.02.). */
export function addMonths(d: string, n: number, day = Number(d.slice(8))): string {
  const total = Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7)) - 1 + n
  const y = Math.floor(total / 12), m = total % 12
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
  return `${y}-${pad(m + 1)}-${pad(Math.min(day, last))}`
}

// ---------- budget months ----------
/** First payday at least two weeks after the month began, so a salary that comes a few days late does not count twice. */
export function nextPayday(start: string, day: number): string {
  for (let i = 0; ; i++) {
    const d = addMonths(start, i, day)
    if (daysBetween(start, d) >= 15) return d
  }
}
export const sortPeriods = (p: Period[]) => [...p].sort((a, b) => a.start_date.localeCompare(b.start_date))
export const currentPeriod = (s: State): Period | undefined => sortPeriods(s.periods).at(-1)
/** Last day of a budget month, or null while it is still open. */
export function periodEnd(s: State, p: Period): string | null {
  const next = sortPeriods(s.periods).find(x => x.start_date > p.start_date)
  return next ? addDays(next.start_date, -1) : null
}
/** A month that begins on or after the 16th is named after the next month: the salary of 28.01. pays for February. */
export const periodLabelDate = (start: string) => Number(start.slice(8)) >= 16 ? addMonths(start, 1, 1) : start.slice(0, 8) + '01'

// ---------- fixed costs, goals, debts ----------
const PER: Record<FixedCost['interval'], number> = { monthly: 1, quarterly: 3, yearly: 12 }
/** Rounded up, so that enough is set aside when the bill comes. */
export const monthlyShare = (f: Pick<FixedCost, 'amount' | 'interval'>) => Math.ceil(f.amount / PER[f.interval])
export const goalContribution = (g: Goal) => Math.max(0, Math.min(g.monthly, g.target - g.saved))
/** Amount needed per month to reach the goal in time. */
export function goalNeeded(g: Pick<Goal, 'target' | 'saved' | 'target_date'>, now: string): number {
  const left = Math.max(0, g.target - g.saved)
  let n = (Number(g.target_date.slice(0, 4)) - Number(now.slice(0, 4))) * 12 + Number(g.target_date.slice(5, 7)) - Number(now.slice(5, 7))
  if (g.target_date.slice(8) < now.slice(8)) n--
  return Math.ceil(left / Math.max(1, n))
}
const interest = (balance: number, bp: number) => Math.round((balance * bp) / 120_000)
export function debtStep(d: Pick<Debt, 'balance' | 'rate_bp' | 'monthly'>) {
  const i = interest(d.balance, d.rate_bp)
  const amount = Math.min(d.monthly, d.balance + i)
  return { interest: i, amount, new_balance: d.balance + i - amount }
}
/** null = is never paid off with this rate */
export function payoff(d: Pick<Debt, 'balance' | 'rate_bp' | 'monthly'>): { months: number; interest: number } | null {
  let balance = d.balance, paid = 0, n = 0
  while (balance > 0) {
    const s = debtStep({ ...d, balance })
    if (s.new_balance >= balance || n >= 1200) return null
    balance = s.new_balance; paid += s.interest; n++
  }
  return { months: n, interest: paid }
}

// ---------- month summary ----------
export function livePlan(s: State): Plan {
  return {
    fixed: s.fixed_costs.map(f => ({ id: f.id, name: f.name, amount: monthlyShare(f) })),
    goals: s.goals.map(g => ({ id: g.id, name: g.name, amount: goalContribution(g) })).filter(g => g.amount > 0),
    debts: s.debts.map(d => { const x = debtStep(d); return { id: d.id, name: d.name, amount: x.amount, new_balance: x.new_balance } }).filter(d => d.amount > 0),
    budgets: Object.fromEntries(s.categories.filter(c => c.budget && !c.archived).map(c => [c.id, c.budget!])),
  }
}
export interface CategorySum { category: Category; spent: number; count: number; budget: number | null }
export interface Summary {
  period: Period; end: string | null; plan: Plan; expenses: Expense[]
  income: number; fixed: number; goals: number; debts: number; spent: number; available: number
  categories: CategorySum[]
}
const sum = (xs: { amount: number }[]) => xs.reduce((a, x) => a + x.amount, 0)

export function summarize(s: State, period: Period): Summary {
  const end = periodEnd(s, period)
  const plan = period.plan ?? livePlan(s)
  const expenses = s.expenses.filter(e => e.date >= period.start_date && (!end || e.date <= end))
  const income = sum(s.incomes.filter(i => i.period_id === period.id))
  const fixed = sum(plan.fixed), goals = sum(plan.goals), debts = sum(plan.debts), spent = sum(expenses)
  const categories = s.categories
    .map(category => {
      const mine = expenses.filter(e => e.category_id === category.id)
      return { category, spent: sum(mine), count: mine.length, budget: plan.budgets[category.id] ?? null }
    })
    .filter(c => c.spent > 0 || c.budget)
    .sort((a, b) => b.spent - a.spent)
  return { period, end, plan, expenses, income, fixed, goals, debts, spent, categories, available: income - fixed - goals - debts - spent }
}

/** Days the money has to last, today included. Uses the latest usual payday, to be on the safe side. */
export function daysLeft(start: string, paydayTo: number, now: string): number {
  return Math.max(1, daysBetween(now, nextPayday(start, paydayTo)))
}
export const salaryDue = (start: string, paydayFrom: number, now: string) => now >= nextPayday(start, paydayFrom)
export type BudgetLevel = 'ok' | 'warn' | 'over'
export const budgetLevel = (spent: number, budget: number): BudgetLevel => spent > budget ? 'over' : spent * 100 >= budget * 80 ? 'warn' : 'ok'
