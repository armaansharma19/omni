import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { db, onWrite, SYNCED, type Row } from './db'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined, key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined
/** Null until a Supabase project is connected; the app then works on this phone only. */
export const cloud: SupabaseClient | null = url && key ? createClient(url, key) : null
export type SyncState = { status: 'off'|'idle'|'syncing'|'offline'|'error'; at?: string; message?: string }
let state: SyncState = { status: cloud ? 'idle' : 'off' }
const subs = new Set<() => void>()
export const syncStore = { get: () => state, subscribe: (f: () => void) => { subs.add(f); return () => { subs.delete(f) } } }
const set = (s: SyncState) => { state = s; subs.forEach(f => f()) }

interface CloudRow { id: string; data: Record<string, unknown>; updated_at: string; deleted: boolean; server_at: string }
export const pending = async () => (await Promise.all(SYNCED.map(t => db.table(t).where('dirty').equals(1).count()))).reduce((a, b) => a + b, 0)

/** Upload queued changes, then download anything newer. The latest change to a row wins, on both sides. */
export async function syncWith(client: Pick<SupabaseClient, 'from'>, userId: string) {
  for (const t of SYNCED) {
    for (;;) {
      const batch = await db.table(t).where('dirty').equals(1).limit(300).toArray() as Row[]
      if (!batch.length) break
      const rows = batch.map(({ id, updatedAt, deleted, dirty: _d, ...data }) => ({ user_id: userId, id, data, updated_at: updatedAt, deleted: !!deleted }))
      const { error } = await client.from(t).upsert(rows, { onConflict: 'user_id,id' })
      if (error) throw new Error(error.message)
      // Only clear the flag if the row hasn't changed again while uploading.
      await db.transaction('rw', db.table(t), async () => { for (const b of batch) { const now = await db.table(t).get(b.id) as Row; if (now?.updatedAt === b.updatedAt) await db.table(t).update(b.id, { dirty: 0 }) } })
      if (batch.length < 300) break
    }
    const ck = `cursor:${t}`; let cursor = (await db.meta.get(ck))?.value ?? '1970-01-01T00:00:00Z'
    // Look back a minute, in case another device's upload finished late.
    cursor = new Date(Math.max(0, Date.parse(cursor) - 60000)).toISOString()
    for (let page = 0; ; page++) {
      const { data, error } = await client.from(t).select('id,data,updated_at,deleted,server_at').gte('server_at', cursor).order('server_at').order('id').range(page * 500, page * 500 + 499)
      if (error) throw new Error(error.message)
      const rows = (data ?? []) as CloudRow[]
      await db.transaction('rw', db.table(t), async () => {
        for (const r of rows) {
          const mine = await db.table(t).get(r.id) as Row | undefined, at = new Date(r.updated_at).toISOString()
          if (!mine || mine.updatedAt < at) await db.table(t).put({ ...r.data, id: r.id, updatedAt: at, deleted: r.deleted ? 1 : 0, dirty: 0 })
        }
      })
      if (rows.length < 500) { const last = rows.at(-1)?.server_at; if (last) await db.meta.put({ key: ck, value: last }); break }
    }
  }
}
let running: Promise<void> | null = null, again = false, timer: ReturnType<typeof setTimeout> | undefined
export function sync(): Promise<void> {
  if (!cloud) return Promise.resolve()
  if (running) { again = true; return running }
  running = (async () => {
    const { data } = await cloud.auth.getSession()
    if (!data.session) return
    if (!navigator.onLine) return set({ ...state, status: 'offline' })
    set({ ...state, status: 'syncing' })
    try { await syncWith(cloud, data.session.user.id); set({ status: 'idle', at: new Date().toISOString() }) }
    catch (e) { set({ ...state, status: navigator.onLine ? 'error' : 'offline', message: e instanceof Error ? e.message : String(e) }) }
  })().finally(() => { running = null; if (again) { again = false; void sync() } })
  return running
}
export function startSync() {
  if (!cloud) return
  onWrite(() => { clearTimeout(timer); timer = setTimeout(() => void sync(), 2500) })
  addEventListener('online', () => void sync()); addEventListener('offline', () => set({ ...state, status: 'offline' }))
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void sync() })
  cloud.auth.onAuthStateChange((e) => { if (e === 'SIGNED_IN' || e === 'INITIAL_SESSION') setTimeout(() => void sync(), 0) })
}
/** Clears this phone's copy. Cloud data stays. */
export async function signOutAndClear() { await cloud?.auth.signOut(); await db.delete(); location.reload() }
/** Permanently erases the account's cloud rows, then this phone's copy. */
export async function eraseEverything() {
  if (cloud) {
    const { data } = await cloud.auth.getSession()
    if (data.session) for (const t of SYNCED) { const { error } = await cloud.from(t).delete().eq('user_id', data.session.user.id); if (error) throw new Error(`Couldn't delete your cloud data: ${error.message}. Nothing on this phone was removed.`) }
    await cloud.auth.signOut()
  }
  await db.delete(); location.reload()
}
