import { createClient, isAuthRetryableFetchError, type SupabaseClient } from '@supabase/supabase-js'
import { useSyncExternalStore } from 'react'
import { addMonths, livePlan, today } from './finance'
import { demoState } from './demo'
import type { State, TableName, Tables } from './types'

type Op = { op: string; kind: 'upsert' | 'update' | 'delete'; table: TableName; id: string; row?: any }
export type Phase = 'loading' | 'login' | 'setup' | 'ready'
export interface Snapshot { phase: Phase; state: State | null; pending: number; offline: boolean; message: string | null; demo: boolean }

const LIST: (keyof State & string)[] = ['households', 'members', 'periods', 'incomes', 'categories', 'fixed_costs', 'expenses', 'goals', 'debts']
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_KEY as string | undefined
const params = new URLSearchParams(location.search)
export const demo = !url || !key || params.has('demo')
const sb: SupabaseClient | null = demo ? null : createClient(url!, key!)

const read = <T,>(k: string): T | null => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') } catch { return null } }
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); return true } catch { return false } }

export function applyOp(s: State, o: Op): State {
  const list = s[o.table] as any[]
  const next = o.kind === 'delete' ? list.filter(x => x.id !== o.id)
    : list.some(x => x.id === o.id) ? list.map(x => x.id === o.id ? { ...x, ...o.row } : x)
    : o.kind === 'upsert' ? [...list, o.row] : list
  return { ...s, [o.table]: next }
}

let snap: Snapshot = { phase: 'loading', state: null, pending: 0, offline: false, message: null, demo }
let server: State | null = null   // last known server data, without waiting changes
let outbox: Op[] = []
let uid: string | null = null
let writes = 0                    // counts finished writes, to notice loads that are already out of date
const listeners = new Set<() => void>()
const set = (p: Partial<Snapshot>) => { snap = { ...snap, ...p }; listeners.forEach(l => l()) }
export const useStore = () => useSyncExternalStore(l => (listeners.add(l), () => listeners.delete(l)), () => snap)
export const dismissMessage = () => set({ message: null })

const cacheKey = () => `hp.cache.${uid}`, boxKey = () => `hp.outbox.${uid}`
function render() {
  if (!server) return
  const state = outbox.reduce(applyOp, server)
  set({ state, pending: outbox.length, phase: state.households.length ? 'ready' : 'setup' })
}
function saveCache() {
  if (!server) return
  if (demo) { write('hp.demo', server); return }
  const from = addMonths(today(), -14)
  write(cacheKey(), { ...server, expenses: server.expenses.filter(e => e.date >= from) })
}

// ---------- loading ----------
async function fetchAll(): Promise<State> {
  const get = async (table: string) => {
    const rows: any[] = []
    for (let from = 0; ; from += 1000) {
      let q = sb!.from(table).select('*')
      q = table === 'members' ? q.order('user_id') : table === 'expenses' ? q.order('date', { ascending: false }).order('id') : q.order('id')
      const { data, error, status } = await q.range(from, from + 999)
      if (error) throw Object.assign(new Error(error.message), { status })
      rows.push(...data)
      if (data.length < 1000) return rows
    }
  }
  const all = await Promise.all(LIST.map(get))
  return { me: uid!, ...Object.fromEntries(LIST.map((t, i) => [t, all[i]])) } as State
}
let loading: Promise<boolean> | null = null
let again = false
/** Returns true if the newest data was loaded. */
export function load(): Promise<boolean> {
  if (demo || !uid) return Promise.resolve(demo)
  if (loading) { again = true; return loading }
  loading = (async () => {
    try {
      for (let tries = 0; ; tries++) {
        again = false
        const before = writes, forUser: string = uid!
        const data = await fetchAll()
        if (uid !== forUser) return false
        if ((before !== writes || again) && tries < 3) continue // something changed meanwhile
        server = data
        saveCache(); set({ offline: false }); render()
        return true
      }
    } catch {
      set({ offline: true })
      return false
    } finally { loading = null }
  })()
  return loading
}

// ---------- writing ----------
let flushing: Promise<void> | null = null
export function flush(): Promise<void> {
  // With an empty queue the function below would end before `flushing` is assigned, and block all later sends.
  if (demo || !uid || !outbox.length) return flushing ?? Promise.resolve()
  return flushing ??= (async () => {
    const forUser = uid
    let sent = false
    try {
      while (outbox.length && uid === forUser) {
        const o = outbox[0]
        const t = sb!.from(o.table)
        let error: any, status = 0
        try {
          ({ error, status } = await (o.kind === 'delete' ? t.delete().eq('id', o.id) : o.kind === 'update' ? t.update(o.row).eq('id', o.id) : t.upsert(o.row)))
        } catch (e) { error = e }
        if (uid !== forUser) return
        const rejected = error && status >= 400 && status < 500 && ![401, 408, 429].includes(status)
        if (error && !rejected) { set({ offline: true }); return } // keep it and try again later
        outbox = outbox.filter(x => x !== o)
        write(boxKey(), outbox)
        writes++; sent = true
        if (rejected) set({ message: 'Eine Änderung konnte nicht gespeichert werden und wurde zurückgenommen.' })
        else if (server) server = applyOp(server, o)
        set({ offline: false }); render()
      }
    } finally {
      flushing = null
      if (sent) { saveCache(); void load() }
    }
  })()
}
function push(o: Omit<Op, 'op'>) {
  const op: Op = { ...o, op: crypto.randomUUID() }
  if (demo) { server = applyOp(server!, op); saveCache(); render(); return }
  outbox = [...outbox, op]
  if (!write(boxKey(), outbox)) set({ message: 'Der Speicher auf dem Handy ist voll. Bitte die App offen lassen, bis alles gesendet ist.' })
  render(); void flush()
}
export const save = <T extends TableName>(table: T, row: Tables[T]) => push({ kind: 'upsert', table, id: row.id, row })
export const patch = <T extends TableName>(table: T, id: string, row: Partial<Tables[T]>) => push({ kind: 'update', table, id, row })
export const remove = (table: TableName, id: string) => push({ kind: 'delete', table, id })
export const newId = () => crypto.randomUUID()

const ERRORS: Record<string, string> = {
  period_changed: 'Der Monat wurde gerade schon auf einem anderen Handy begonnen. Die Daten sind jetzt aktualisiert.',
  start_too_early: 'Das Datum muss nach dem Beginn des laufenden Monats liegen.',
  invalid_code: 'Dieser Code stimmt nicht oder ist abgelaufen. Lass dir einen neuen geben.',
  already_member: 'Du gehörst schon zu einem Haushalt.',
}
const OFFLINE = 'Dafür brauchst du Internet. Bitte versuche es gleich noch einmal.'
async function rpc<T>(name: string, args: object = {}): Promise<T> {
  let r
  try { r = await sb!.rpc(name, args) } catch { throw new Error(OFFLINE) }
  if (r.error) {
    const known = Object.keys(ERRORS).find(k => r.error!.message.includes(k))
    if (known === 'period_changed') void load()
    throw new Error(known ? ERRORS[known] : OFFLINE)
  }
  writes++
  return r.data as T
}

/** Closes the running month and begins the next one. Returns the id of the closed month. */
export async function startPeriod(start: string, salary: number, seen: string | null): Promise<string | null> {
  if (!demo) {
    await flush()
    if (outbox.length || !(await load())) throw new Error(OFFLINE)
  }
  const s = server!
  const cur = [...s.periods].sort((a, b) => a.start_date.localeCompare(b.start_date)).at(-1)
  if ((cur?.id ?? null) !== seen) throw new Error(ERRORS.period_changed)
  if (cur && start <= cur.start_date) throw new Error(ERRORS.start_too_early)
  const plan = cur ? livePlan(s) : null
  if (!demo) {
    await rpc('start_period', { p_current: cur?.id ?? null, p_plan: plan, p_start: start, p_salary: salary })
    await load()
    return cur?.id ?? null
  }
  const id = newId(), h = s.households[0].id
  server = {
    ...s,
    periods: [...s.periods.map(p => p.id === cur?.id ? { ...p, plan } : p), { id, household_id: h, start_date: start, plan: null }],
    incomes: [...s.incomes, { id: newId(), household_id: h, period_id: id, label: 'Gehalt', amount: salary, is_salary: true }],
    goals: s.goals.map(g => ({ ...g, saved: g.saved + (plan?.goals.find(x => x.id === g.id)?.amount ?? 0) })),
    debts: s.debts.map(d => ({ ...d, balance: plan?.debts.find(x => x.id === d.id)?.new_balance ?? d.balance })),
  }
  saveCache(); render()
  return cur?.id ?? null
}
export const createInvite = () => demo ? Promise.resolve('DEMO123456') : rpc<string>('create_invite')
export async function createHousehold(name: string, me: string) { await rpc('create_household', { p_name: name, p_display_name: me }); if (!await load()) throw new Error(OFFLINE) }
export async function joinHousehold(code: string, me: string) { await rpc('join_household', { p_code: code, p_display_name: me }); if (!await load()) throw new Error(OFFLINE) }

// ---------- login ----------
export async function signIn(email: string, password: string) {
  const { error } = await sb!.auth.signInWithPassword({ email, password })
  if (error) throw new Error(isAuthRetryableFetchError(error) ? OFFLINE : error.status === 429 ? 'Zu viele Versuche. Bitte warte ein paar Minuten.' : 'E-Mail oder Passwort stimmt nicht.')
}
function forget() {
  if (uid) { localStorage.removeItem(cacheKey()); localStorage.removeItem(boxKey()) }
  localStorage.removeItem('hp.uid')
  uid = null; server = null; outbox = []
  set({ phase: 'login', state: null, pending: 0, offline: false })
}
export async function signOut() {
  if (demo) { localStorage.removeItem('hp.demo'); location.reload(); return }
  const { error } = await sb!.auth.signOut({ scope: 'local' })
  if (error && !isAuthRetryableFetchError(error)) console.warn(error.message)
  forget()
}
function enter(id: string) {
  if (uid === id) return
  uid = id
  localStorage.setItem('hp.uid', JSON.stringify(id))
  outbox = read<Op[]>(boxKey()) ?? []
  server = read<State>(cacheKey())
  if (server) render(); else set({ phase: 'loading' })
}
let channel: ReturnType<SupabaseClient['channel']> | null = null
function listen() {
  if (channel) return
  let timer: ReturnType<typeof setTimeout>
  channel = sb!.channel('household')
    .on('postgres_changes', { event: '*', schema: 'public' }, () => { clearTimeout(timer); timer = setTimeout(load, 300) })
    .subscribe()
}
export async function start() {
  if (demo) {
    server = (params.has('leer') ? null : read<State>('hp.demo')) ?? demoState(params.has('leer'))
    render(); return
  }
  const known = read<string>('hp.uid')
  if (known) enter(known) // show the last data at once, even without internet
  const sync = async () => { await flush(); await load() }
  sb!.auth.onAuthStateChange((event, session) => {
    // Supabase must not be called inside this callback, so the work runs afterwards.
    setTimeout(() => {
      if (event === 'SIGNED_OUT') { void channel?.unsubscribe(); channel = null; if (uid) forget() }
      else if (session) { enter(session.user.id); listen(); void sync() }
    })
  })
  const { data, error } = await sb!.auth.getSession()
  if (!data.session) {
    if (error && isAuthRetryableFetchError(error) && uid) set({ offline: true })
    else forget()
  }
  addEventListener('online', sync)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void sync() })
  setInterval(() => { if (!document.hidden && (outbox.length || snap.offline)) void sync() }, 20_000)
}
