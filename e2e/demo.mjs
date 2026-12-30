// Walks through the whole app in demo mode at iPhone size.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { preview } from 'vite'
const { chromium, devices } = createRequire(import.meta.url)('playwright')
mkdirSync('e2e/shots', { recursive: true })
const server = await preview({ preview: { port: 4179, strictPort: true }, logLevel: 'error' })
const browser = await chromium.launch()
const url = 'http://localhost:4179/'
const errors = []
async function phone(opts = {}) {
  const page = await (await browser.newContext({ ...devices['iPhone 14'], locale: 'de-DE', ...opts })).newPage()
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()))
  return page
}
const money = async p => (await p.locator('.hero strong').textContent()).replace(/\s/g, ' ')
try {
  const p = await phone()
  await p.goto(url + '?demo&leer')
  await p.getByRole('button', { name: 'Gehalt eintragen' }).click()
  await p.getByRole('button', { name: 'Monat beginnen' }).click()
  await p.getByText('Bitte ausfüllen.').waitFor()
  const start = new Date(Date.now() - 20 * 864e5).toLocaleDateString('sv')
  await p.getByLabel('Netto-Gehalt').fill('2.500')
  await p.getByLabel('Auf dem Konto seit').fill(start)
  await p.getByRole('button', { name: 'Monat beginnen' }).click()
  assert.equal(await money(p), '2.500,00 €')

  await p.getByRole('link', { name: 'Feste Kosten eintragen' }).click()
  for (const [n, a, i] of [['Miete', '900', 'monthly'], ['Kfz', '600', 'yearly']]) {
    await p.getByRole('button', { name: 'Feste Kosten hinzufügen' }).click()
    await p.getByLabel('Name').fill(n); await p.getByLabel('Betrag').fill(a); await p.getByLabel('Wie oft?').selectOption(i)
    await p.getByRole('button', { name: 'Speichern' }).click()
  }
  await p.getByRole('link', { name: 'Schulden' }).click()
  await p.getByRole('button', { name: 'Schulden hinzufügen' }).click()
  await p.getByLabel('Name').fill('Kredit'); await p.getByLabel('Restschuld').fill('1000'); await p.getByLabel('Rate pro Monat').fill('100')
  await p.getByText('10 Monate', { exact: true }).waitFor()
  await p.getByRole('button', { name: 'Speichern' }).click()
  await p.getByRole('link', { name: 'Sparen' }).click()
  await p.getByRole('button', { name: 'Sparziel hinzufügen' }).click()
  await p.getByLabel('Wofür?').fill('Urlaub'); await p.getByLabel('Zielbetrag').fill('1200'); await p.getByLabel('Sparrate pro Monat').fill('50')
  await p.getByRole('button', { name: 'Speichern' }).click()
  await p.getByRole('link', { name: 'Limits' }).click()
  await p.getByRole('button', { name: /Lebensmittel/ }).click()
  await p.getByLabel('Höchstens pro Monat').fill('100'); await p.getByRole('button', { name: 'Speichern' }).click()

  await p.getByRole('button', { name: 'Neue Ausgabe' }).click()
  await p.getByLabel('Betrag').fill('85,50'); await p.getByText('Lebensmittel').last().click()
  await p.getByRole('button', { name: 'Speichern' }).click()
  await p.getByRole('link', { name: 'Übersicht' }).click()
  assert.equal(await money(p), '1.314,50 €') // 2500 − 900 Miete − 50 Kfz − 100 Kredit − 50 Urlaub − 85,50
  await p.getByText('noch 15 €').waitFor()
  // edit, then delete
  await p.getByRole('button', { name: /Lebensmittel/ }).click()
  await p.getByLabel('Betrag').fill('120'); await p.getByRole('button', { name: 'Speichern' }).click()
  await p.getByText('20 € drüber').waitFor()
  // close the month
  await p.getByRole('link', { name: 'Planung' }).click()
  await p.getByRole('button', { name: 'Neues Gehalt' }).click()
  await p.getByLabel('Netto-Gehalt').fill('2600'); await p.getByRole('button', { name: 'Neuen Monat beginnen' }).click()
  await p.getByText('Übrig geblieben', { exact: true }).waitFor()
  await p.goto(url + '?demo#/planung/schulden')
  await p.getByRole('button', { name: /Kredit/ }).getByText('900,00 €').waitFor()
  await p.goto(url + '?demo#/planung/sparen'); await p.getByText('50,00 € von 1.200,00 €').waitFor()

  // screenshots with sample data, and a check that nothing is wider than the screen
  for (const [mode, opts] of [['hell', {}], ['dunkel', { colorScheme: 'dark' }], ['klein', { viewport: { width: 320, height: 568 } }]]) {
    const q = await phone(opts)
    for (const [n, h] of [['1-uebersicht', '/'], ['2-planung', '/planung/fix'], ['3-limits', '/planung/limits'], ['4-sparen', '/planung/sparen'], ['5-schulden', '/planung/schulden'], ['6-auswertung', '/auswertung'], ['7-abschluss', '/auswertung/p1'], ['8-mehr', '/mehr']]) {
      await q.goto(url + '?demo#' + h); await q.locator('h1').waitFor()
      assert.ok(await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${n} too wide (${mode})`)
      await q.screenshot({ path: `e2e/shots/${mode}-${n}.png` })
    }
    await q.getByRole('button', { name: 'Neue Ausgabe' }).click(); await q.screenshot({ path: `e2e/shots/${mode}-9-ausgabe.png` })
  }
  assert.deepEqual(errors, [])
  console.log('DEMO WALKTHROUGH PASSED')
} finally { await browser.close(); await server.close() }
