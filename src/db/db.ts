import Dexie, { type Table } from 'dexie'
import type { Anchor, Equipment, Exercise, Experience, Config, Increments, Injury, Prescription, Program, Proposal, Restriction } from '../engine/types'

export interface Row { id: string; updatedAt: string; deleted: 0|1; dirty: 0|1 }
export interface Profile extends Row { birthYear: number; units: 'kg'|'lb'; experience: Experience; equipment: Equipment[]; increments: Increments; favorites: string[]; healthFlag: boolean; lastConfig?: Config }
export interface InjuryRow extends Row, Omit<Injury, 'id'> {}
export interface RestrictionRow extends Row, Omit<Restriction, 'id'> {}
export interface ProgramRow extends Row { active: 0|1; program: Program; startedAt: string; done: number; lighterLeft?: number; comeback?: { load: number; sets: number; left: number } }
export interface WorkoutItem { exerciseId: string; peId?: string; rx?: Prescription; targetKg?: number; restSec: number; superset?: string; pain?: number; swappedFrom?: string }
export interface WorkoutRow extends Row { programId?: string; dayId?: string; name: string; week?: number; startedAt: string; endedAt?: string; recovery?: number; items: WorkoutItem[] }
export interface SetRow extends Row { workoutId: string; exerciseId: string; item: number; n: number; kg: number; reps: number; rir?: number; warmup: 0|1; at: string }
export interface RecRow extends Row { status: 'pending'|'approved'|'rejected'; proposal: Proposal; exerciseId?: string; programId?: string; createdAt: string; decidedAt?: string }
export interface PainRow extends Row { exerciseId: string; region: string; rating: number; worsening: boolean; at: string; resolved: 0|1 }
export interface MetricRow extends Row { date: string; kind: 'weight'|'bodyfat'; value: number; method?: string }
export interface StepsRow extends Row { date: string; count: number }
export interface StateRow extends Row { anchor?: Anchor }
export interface CustomRow extends Row { exercise: Exercise }

export const SYNCED = ['profiles','injuries','restrictions','programs','workouts','set_logs','recommendations','pain_reports','body_metrics','daily_steps','exercise_states','custom_exercises'] as const
export type SyncedTable = (typeof SYNCED)[number]

class OmniDB extends Dexie {
  profiles!: Table<Profile, string>; injuries!: Table<InjuryRow, string>; restrictions!: Table<RestrictionRow, string>
  programs!: Table<ProgramRow, string>; workouts!: Table<WorkoutRow, string>; set_logs!: Table<SetRow, string>
  recommendations!: Table<RecRow, string>; pain_reports!: Table<PainRow, string>; body_metrics!: Table<MetricRow, string>
  daily_steps!: Table<StepsRow, string>; exercise_states!: Table<StateRow, string>; custom_exercises!: Table<CustomRow, string>
  meta!: Table<{ key: string; value: string }, string>
  constructor(name = 'omni') {
    super(name)
    const base = 'id, dirty'
    this.version(1).stores({ profiles: base, injuries: base, restrictions: base, programs: base + ', active', workouts: base + ', startedAt', set_logs: base + ', workoutId, exerciseId, at', recommendations: base + ', status, exerciseId', pain_reports: base, body_metrics: base + ', date', daily_steps: base + ', date', exercise_states: base, custom_exercises: base, meta: 'key' })
  }
}
export const db = new OmniDB()
export const uid = () => crypto.randomUUID()
const listeners = new Set<() => void>()
export const onWrite = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }
type Fields<T> = Omit<T, keyof Row> & { id?: string }
/** Every write goes through here so it is stamped and queued for upload. */
export async function save<T extends Row>(table: Table<T, string>, row: Fields<T>): Promise<string> {
  const id = row.id ?? uid()
  await table.put({ ...row, id, updatedAt: new Date().toISOString(), deleted: 0, dirty: 1 } as unknown as T)
  listeners.forEach(f => f()); return id
}
export async function patch<T extends Row>(table: Table<T, string>, id: string, change: Partial<T>) {
  await table.where('id').equals(id).modify(r => { Object.assign(r, change, { updatedAt: new Date().toISOString(), dirty: 1 }) })
  listeners.forEach(f => f())
}
export const remove = <T extends Row>(table: Table<T, string>, id: string) => patch(table, id, { deleted: 1 } as Partial<T>)
export const live = <T extends Row>(rows: T[] | undefined) => (rows ?? []).filter(r => !r.deleted)
export const localDate = (d: Date = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export async function exportAll(): Promise<string> {
  const out: Record<string, unknown[]> = {}
  for (const t of SYNCED) out[t] = await db.table(t).toArray()
  return JSON.stringify({ app: 'omni', format: 1, exportedAt: new Date().toISOString(), tables: out }, null, 1)
}
export async function importAll(text: string): Promise<number> {
  let data: { app?: string; format?: number; tables?: Record<string, Row[]> }
  try { data = JSON.parse(text) } catch { throw new Error("This file isn't an Omni export. Choose the .json file you exported from Omni.") }
  if (data.app !== 'omni' || data.format !== 1 || !data.tables) throw new Error("This file isn't an Omni export. Choose the .json file you exported from Omni.")
  let n = 0
  await db.transaction('rw', SYNCED.map(t => db.table(t)), async () => {
    for (const t of SYNCED) for (const row of data.tables![t] ?? []) {
      if (typeof row?.id !== 'string' || typeof row.updatedAt !== 'string') continue
      const mine = await db.table(t).get(row.id) as Row | undefined
      if (!mine || mine.updatedAt < row.updatedAt) { await db.table(t).put({ ...row, dirty: 1 }); n++ }
    }
  })
  listeners.forEach(f => f()); return n
}
