// Two phones against the real database schema: Postgres + PostgREST (the API Supabase runs on) and a small stand-in for the login.
// Needs PGRST=/path/to/postgrest. Not covered here: Supabase's own login service and live updates.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { createHmac, randomBytes } from 'node:crypto'
import { chmodSync, copyFileSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { build, preview } from 'vite'
const { chromium, devices } = createRequire(import.meta.url)('playwright')

const bin = `/usr/lib/postgresql/${readdirSync('/usr/lib/postgresql').at(-1)}/bin/`
const dir = mkdtempSync(tmpdir() + '/hp-'), root = process.getuid() === 0
const pg = (cmd, ...a) => execFileSync(root ? 'runuser' : bin + cmd, root ? ['-u', 'postgres', '--', bin + cmd, ...a] : a, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })
const sql = q => pg('psql', '-h', dir, '-U', 'postgres', '-qAtc', q).trim()
const secret = randomBytes(32).toString('hex')
const users = { 'anna@example.com': '00000000-0000-0000-0000-00000000000a', 'ben@example.com': '00000000-0000-0000-0000-00000000000b' }
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url')
function session(id) {
  const exp = Math.floor(Date.now() / 1000) + 3600, body = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub: id, role: 'authenticated', exp })
  return { access_token: body + '.' + createHmac('sha256', secret).update(body).digest('base64url'), refresh_token: id, token_type: 'bearer', expires_in: 3600, expires_at: exp, user: { id, aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '' } }
}
let dropReply = false // simulates losing the connection after the server has saved
const api = http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c)
  const body = Buffer.concat(chunks), cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' }
  const json = (s, o) => { res.writeHead(s, { ...cors, 'content-type': 'application/json' }); res.end(JSON.stringify(o)) }
  if (req.method === 'OPTIONS') return json(200, {})
  if (req.url.startsWith('/auth/v1/token')) {
    const b = JSON.parse(body), id = b.refresh_token ?? (b.password === 'geheim' && users[b.email])
    return id ? json(200, session(id)) : json(400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' })
  }
  if (!req.url.startsWith('/rest/v1')) return json(200, {})
  const headers = { ...req.headers }; delete headers.host; delete headers.connection; delete headers['accept-encoding']
  if (headers.authorization === 'Bearer public-key') delete headers.authorization
  const up = http.request({ port: 4182, path: req.url.slice(8), method: req.method, headers }, r => {
    if (dropReply && req.method === 'POST') { dropReply = false; r.resume(); return res.destroy() }
    if (process.env.DEBUG && r.statusCode >= 400) r.on('data', d => console.log(req.method, req.url, r.statusCode, String(d)))
    res.writeHead(r.statusCode, { ...r.headers, ...cors }); r.pipe(res)
  })
  up.on('error', () => json(503, {})); up.end(body)
})
let rest, browser, web
try {
  for (const f of ['tests/stub.sql', 'migrations/0001_init.sql']) copyFileSync('supabase/' + f, `${dir}/${f.split('/')[1]}`)
  chmodSync(dir, 0o755); if (root) execFileSync('chown', ['-R', 'postgres', dir])
  pg('initdb', '-D', dir + '/db', '-U', 'postgres', '-A', 'trust')
  pg('pg_ctl', '-D', dir + '/db', '-o', `-k ${dir} -c listen_addresses='' -c wal_level=logical`, '-l', dir + '/log', '-w', 'start')
  pg('psql', '-h', dir, '-U', 'postgres', '-q', '-v', 'ON_ERROR_STOP=1', '-f', 'stub.sql', '-c', `create or replace function auth.uid() returns uuid language sql stable as $$ select (nullif(current_setting('request.jwt.claims', true), '')::json->>'sub')::uuid $$`, '-f', '0001_init.sql')
  writeFileSync(dir + '/rest.conf', `db-uri = "postgres://postgres@/postgres?host=${dir}"\ndb-schemas = "public"\ndb-anon-role = "anon"\njwt-secret = "${secret}"\nserver-port = 4182\ndb-max-rows = 1000\n`)
  rest = spawn(process.env.PGRST, [dir + '/rest.conf'], { stdio: 'ignore' })
  await new Promise(r => api.listen(4181, r))
  for (let i = 0; ; i++) { try { await fetch('http://localhost:4182/'); break } catch (e) { if (i > 50) throw e; await new Promise(r => setTimeout(r, 100)) } }

  process.env.VITE_SUPABASE_URL = 'http://localhost:4181'; process.env.VITE_SUPABASE_KEY = 'public-key'
  await build({ logLevel: 'error', build: { outDir: dir + '/dist' } })
  web = await preview({ logLevel: 'error', build: { outDir: dir + '/dist' }, preview: { port: 4183, strictPort: true } })
  browser = await chromium.launch()
  const phone = async () => { const c = await browser.newContext({ ...devices['iPhone 14'], locale: 'de-DE' }); const p = await c.newPage(); await p.goto('http://localhost:4183/'); return p }
  const login = async (p, m, pw = 'geheim') => { await p.getByLabel('E-Mail').fill(m); await p.getByLabel('Passwort').fill(pw); await p.getByRole('button', { name: 'Anmelden' }).click() }
  const spend = async (p, amount, note) => { await p.getByRole('button', { name: 'Neue Ausgabe' }).click(); await p.getByLabel('Betrag').fill(amount); await p.getByText('Restaurant').last().click(); await p.getByLabel('Notiz').fill(note); await p.getByRole('button', { name: 'Speichern' }).click(); await p.getByRole('dialog').waitFor({ state: 'detached' }) }
  const until = async (q, want) => { for (let i = 0; i < 60; i++) { if (sql(q) === want) return; await new Promise(r => setTimeout(r, 100)) } assert.equal(sql(q), want) }
  const sees = (p, m) => p.locator('.hero strong', { hasText: m }).waitFor()

  const anna = await phone()
  await login(anna, 'anna@example.com', 'falsch'); await anna.getByText('E-Mail oder Passwort stimmt nicht.').waitFor()
  await login(anna, 'anna@example.com')
  await anna.getByLabel('Dein Vorname').fill('Anna'); await anna.getByLabel('Name des Haushalts').fill('Zuhause'); await anna.getByRole('button', { name: 'Anlegen', exact: true }).click()
  await anna.getByRole('button', { name: 'Gehalt eintragen' }).click(); await anna.getByLabel('Netto-Gehalt').fill('1000')
  await anna.getByLabel('Auf dem Konto seit').fill(new Date(Date.now() - 5 * 864e5).toLocaleDateString('sv'))
  await anna.getByRole('button', { name: 'Monat beginnen' }).click(); await sees(anna, '1.000,00')
  await anna.getByRole('link', { name: 'Mehr' }).click(); await anna.getByRole('button', { name: 'Partner einladen' }).click()
  const code = await anna.locator('.code').textContent()

  const ben = await phone()
  await login(ben, 'ben@example.com'); await ben.getByRole('button', { name: 'Ich habe einen Code' }).click()
  await ben.getByLabel('Dein Vorname').fill('Ben'); await ben.getByLabel('Einladungscode').fill('FALSCH'); await ben.getByRole('button', { name: 'Beitreten' }).click(); await ben.getByText('Dieser Code stimmt nicht').waitFor()
  await ben.getByLabel('Einladungscode').fill(code); await ben.getByRole('button', { name: 'Beitreten' }).click(); await sees(ben, '1.000,00')
  console.log('ok: login, household, invitation')

  await spend(ben, '100', 'Pizza'); await sees(ben, '900,00'); await until('select count(*) from expenses', '1')
  await anna.reload(); await anna.getByRole('link', { name: 'Übersicht' }).click(); await sees(anna, '900,00'); await anna.getByText(/Restaurant · Ben/).waitFor()
  console.log('ok: spending on one phone shows on the other')

  await ben.evaluate(() => navigator.serviceWorker.ready); await ben.reload(); await sees(ben, '900,00')
  await ben.context().setOffline(true); await spend(ben, '50', 'Offline'); await sees(ben, '850,00'); await ben.getByText(/1 Änderung wartet/).waitFor()
  await ben.reload(); await sees(ben, '850,00') // app and data still open without internet
  assert.equal(sql('select count(*) from expenses'), '1')
  await ben.getByRole('link', { name: 'Planung' }).click(); await ben.getByRole('button', { name: 'Neues Gehalt' }).click(); await ben.getByLabel('Netto-Gehalt').fill('5'); await ben.getByRole('button', { name: 'Neuen Monat beginnen' }).click()
  await ben.getByText('Dafür brauchst du Internet').waitFor(); await ben.getByRole('button', { name: 'Abbrechen' }).click()
  await ben.context().setOffline(false); await until('select count(*) from expenses', '2'); await ben.getByText(/wartet/).waitFor({ state: 'detached' })
  await ben.getByRole('link', { name: 'Übersicht' }).click()
  dropReply = true; await spend(ben, '10', 'Funkloch'); await until("select count(*) from expenses where note='Funkloch'", '1')
  await ben.reload(); await sees(ben, '840,00'); await ben.getByText(/wartet/).waitFor({ state: 'detached' })
  assert.equal(sql('select count(*) from expenses'), '3')
  console.log('ok: offline entries arrive exactly once')

  // An expired login without internet must not lock the user out or lose anything.
  await ben.evaluate(() => { const k = Object.keys(localStorage).find(k => k.endsWith('auth-token')); const s = JSON.parse(localStorage[k]); s.expires_at = 1; localStorage[k] = JSON.stringify(s) })
  await ben.context().setOffline(true); await ben.reload(); await sees(ben, '840,00'); await ben.waitForTimeout(1500); await sees(ben, '840,00')
  await ben.context().setOffline(false); await ben.reload(); await sees(ben, '840,00')
  console.log('ok: expired login while offline')

  // Both start the new month: only the first one counts.
  const month = async p => { await p.getByRole('link', { name: 'Planung' }).click(); await p.getByRole('button', { name: 'Neues Gehalt' }).click(); await p.getByLabel('Netto-Gehalt').fill('2000'); await p.getByRole('button', { name: 'Neuen Monat beginnen' }).click() }
  await anna.getByRole('link', { name: 'Planung' }).click(); await anna.getByRole('button', { name: 'Neues Gehalt' }).click(); await anna.getByLabel('Netto-Gehalt').fill('2000')
  await month(ben); await ben.getByText('Übrig geblieben', { exact: true }).waitFor()
  await anna.getByRole('button', { name: 'Neuen Monat beginnen' }).click(); await anna.getByText('schon auf einem anderen Handy').waitFor()
  assert.equal(sql('select count(*) from periods'), '2')
  console.log('ok: a month cannot be closed twice')

  // More than 1000 entries are loaded completely.
  sql(`insert into expenses(household_id,category_id,amount,date) select c.household_id,c.id,1,p.start_date from categories c, periods p, generate_series(1,1500) where c.name='Haushalt' and p.plan is null`)
  await ben.getByRole('link', { name: 'Mehr' }).click(); await ben.getByRole('button', { name: 'Abmelden' }).click(); await ben.getByRole('button', { name: 'Wirklich abmelden' }).click()
  await ben.getByLabel('E-Mail').waitFor(); assert.ok(!(await ben.evaluate(() => JSON.stringify(localStorage))).includes('Pizza'))
  await login(ben, 'ben@example.com'); await ben.getByRole('link', { name: 'Übersicht' }).click()
  const total = Number(sql(`select 200000 - coalesce(sum(amount),0) from expenses where date >= (select max(start_date) from periods)`))
  await sees(ben, new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2 }).format(total / 100))
  console.log('ok: logout clears the phone, long lists load fully\nSYNC TESTS PASSED')
} finally {
  await browser?.close(); await web?.close(); api.close(); api.closeAllConnections(); rest?.kill()
  try { pg('pg_ctl', '-D', dir + '/db', '-m', 'immediate', 'stop') } catch {}
  execFileSync('rm', ['-rf', dir])
}
process.exit(process.exitCode ?? 0)
