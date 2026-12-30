const eur = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' })
const eur0 = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })
export const euro = (cents: number) => eur.format(cents / 100)
export const euroRound = (cents: number) => eur0.format(Math.round(cents / 100))
/** For input fields: 1234 -> "12,34" */
export const centsToInput = (cents: number) => (cents / 100).toFixed(2).replace('.', ',')

/** Reads German input ("1.234,56", "12,5", "12.50", "1.200"). Returns cents, or null if invalid. */
export function parseEuro(input: string): number | null {
  let s = input.replace(/[\s€]/g, '')
  if (!/^\d[\d.,]*$/.test(s)) return null
  if (s.includes(',')) {
    if (!/^(\d+|\d{1,3}(\.\d{3})+),\d{0,2}$/.test(s)) return null
    s = s.replace(/\./g, '').replace(',', '.')
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '')
  else if (!/^\d+(\.\d{0,2})?$/.test(s)) return null
  const cents = Math.round(Number(s) * 100)
  return cents <= 100_000_000_00 ? cents : null
}

/** "5,25" -> 525 */
export function parsePercent(input: string): number | null {
  const s = input.replace(/[\s%]/g, '').replace(',', '.')
  if (!/^\d+(\.\d{0,2})?$/.test(s)) return null
  const bp = Math.round(Number(s) * 100)
  return bp <= 10000 ? bp : null
}

export const dateShort = (d: string) => `${d.slice(8)}.${d.slice(5, 7)}.`
export const dateLong = (d: string) => `${d.slice(8)}.${d.slice(5, 7)}.${d.slice(0, 4)}`
const monthFmt = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric', timeZone: 'UTC' })
export const monthName = (d: string) => monthFmt.format(new Date(d + 'T00:00:00Z'))
export function months(n: number): string {
  const y = Math.floor(n / 12), m = n % 12
  const parts: string[] = []
  if (y) parts.push(y === 1 ? '1 Jahr' : `${y} Jahre`)
  if (m || !y) parts.push(m === 1 ? '1 Monat' : `${m} Monate`)
  return parts.join(' ')
}
