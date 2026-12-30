/** All money is in whole cents. All dates are local calendar dates, YYYY-MM-DD. */
export type Interval = 'monthly' | 'quarterly' | 'yearly'
export interface Household { id: string; name: string; payday_from: number; payday_to: number }
export interface Member { user_id: string; household_id: string; display_name: string }
export interface Period { id: string; household_id: string; start_date: string; plan: Plan | null }
export interface Income { id: string; household_id: string; period_id: string; label: string; amount: number; is_salary: boolean }
export interface Category { id: string; household_id: string; name: string; icon: string; budget: number | null; archived: boolean; sort: number }
export interface FixedCost { id: string; household_id: string; name: string; amount: number; interval: Interval }
export interface Expense { id: string; household_id: string; category_id: string; amount: number; date: string; note: string; created_by: string | null }
export interface Goal { id: string; household_id: string; name: string; target: number; target_date: string; saved: number; monthly: number }
/** rate_bp: yearly interest in hundredths of a percent (5,25 % = 525) */
export interface Debt { id: string; household_id: string; name: string; balance: number; rate_bp: number; monthly: number }

/** What was planned in a month. Frozen when the month closes, so later edits never rewrite history. */
export interface Plan {
  fixed: { id: string; name: string; amount: number }[]
  goals: { id: string; name: string; amount: number }[]
  debts: { id: string; name: string; amount: number; new_balance: number }[]
  budgets: Record<string, number>
}

export interface Tables {
  incomes: Income; categories: Category; fixed_costs: FixedCost
  expenses: Expense; goals: Goal; debts: Debt; periods: Period; households: Household
}
export type TableName = keyof Tables
export interface State {
  me: string
  households: Household[]; members: Member[]; periods: Period[]; incomes: Income[]
  categories: Category[]; fixed_costs: FixedCost[]; expenses: Expense[]; goals: Goal[]; debts: Debt[]
}
