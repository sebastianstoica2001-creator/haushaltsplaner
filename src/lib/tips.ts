import { euroRound, months } from './format'
import { payoff, periodLabelDate, type Summary } from './finance'
import { monthName } from './format'
import type { State } from './types'

export interface Tip { id: string; tone: 'good' | 'warn' | 'info'; title: string; text: string }

/** Fixed rules, most important first. While a month is still open, only facts that already hold are mentioned. */
export function monthlyTips(s: State, cur: Summary, prev: Summary | null): Tip[] {
  const tips: Tip[] = []
  const open = cur.end === null
  if (cur.income <= 0) return tips

  if (cur.available < 0)
    tips.push({ id: 'over', tone: 'warn', title: `${euroRound(-cur.available)} mehr verplant als verdient`, text: cur.categories[0]?.spent ? `Der größte Posten ist ${cur.categories[0].category.name} mit ${euroRound(cur.categories[0].spent)}. Dort hilft Sparen am meisten.` : 'Prüft zuerst eure Fixkosten und Sparraten.' })

  for (const c of cur.categories)
    if (c.budget && c.spent > c.budget)
      tips.push({ id: 'budget-' + c.category.id, tone: 'warn', title: `${c.category.name}: Limit um ${euroRound(c.spent - c.budget)} überschritten`, text: `Ausgegeben: ${euroRound(c.spent)} von ${euroRound(c.budget)}.` })

  if (prev) {
    const rises = cur.categories
      .map(c => ({ c, before: prev.categories.find(p => p.category.id === c.category.id)?.spent ?? 0 }))
      .map(x => ({ ...x, diff: x.c.spent - x.before }))
      .filter(x => x.before > 0 && x.diff >= 2000 && x.diff * 100 >= x.before * 15)
      .sort((a, b) => b.diff - a.diff).slice(0, 2)
    for (const { c, diff, before } of rises)
      tips.push({ id: 'rise-' + c.category.id, tone: 'warn', title: `${c.category.name}: ${open ? 'schon ' : ''}${euroRound(diff)} mehr als im Vormonat`, text: `${euroRound(before)} im Vormonat, jetzt ${euroRound(c.spent)}. Auf dem alten Stand wären das ${euroRound(diff * 12)} weniger im Jahr.` })
    if (!open && prev.spent - cur.spent >= 2000)
      tips.push({ id: 'less', tone: 'good', title: `${euroRound(prev.spent - cur.spent)} weniger ausgegeben als im Vormonat`, text: 'Gut gemacht! Das könnt ihr in ein Sparziel legen.' })
  }

  const growing = s.debts.find(d => d.balance > 0 && !payoff(d))
  if (growing)
    tips.push({ id: 'debt-never', tone: 'warn', title: `${growing.name} wird so nicht abbezahlt`, text: 'Die Rate deckt die Zinsen nicht oder nur ganz knapp. Erhöht die Rate, wenn es möglich ist.' })
  else {
    const debt = s.debts.filter(d => d.balance > 0 && d.rate_bp > 0).sort((a, b) => b.rate_bp - a.rate_bp)[0]
    const normal = debt && payoff(debt), faster = debt && payoff({ ...debt, monthly: debt.monthly + 5000 })
    if (debt && normal && faster && normal.months > faster.months && normal.interest - faster.interest >= 1000)
      tips.push({ id: 'debt', tone: 'info', title: `${debt.name}: 50 € mehr im Monat lohnen sich`, text: `Ihr seid ${months(normal.months - faster.months)} früher fertig und spart ${euroRound(normal.interest - faster.interest)} Zinsen.` })
  }

  if (cur.fixed * 2 > cur.income)
    tips.push({ id: 'fixed', tone: 'info', title: `Fixkosten sind ${Math.round(cur.fixed * 100 / cur.income)} % vom Einkommen`, text: 'Als Faustregel gelten höchstens 50 %. Vergleicht Strom, Handy, Internet und Versicherungen, oft ist ein Wechsel günstiger.' })

  if (!open && cur.available >= 2000)
    tips.push({ id: 'left', tone: 'good', title: `${euroRound(cur.available)} sind übrig geblieben`, text: s.goals.some(g => g.saved < g.target) ? 'Legt das Geld gleich in ein Sparziel, bevor es im Alltag verschwindet.' : 'Legt ein Sparziel an, zum Beispiel einen Notgroschen.' })

  const top = cur.categories[0]
  if (top && !top.budget && top.spent * 100 >= cur.income * 10)
    tips.push({ id: 'limit', tone: 'info', title: `Setzt ein Limit für ${top.category.name}`, text: `Das ist mit ${euroRound(top.spent)} euer größter Posten im Alltag. 10 % weniger sind ${euroRound(top.spent * 1.2)} im Jahr.` })

  if (!s.goals.length)
    tips.push({ id: 'reserve', tone: 'info', title: 'Baut einen Notgroschen auf', text: `Üblich sind etwa drei Monate Fixkosten, bei euch ${euroRound(cur.fixed * 3)}. Fangt ruhig mit einem kleinen Betrag an.` })

  return tips.slice(0, 6)
}
export const periodName = (start: string) => monthName(periodLabelDate(start))
