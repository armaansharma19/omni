import { useLiveQuery } from 'dexie-react-hooks'
import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { bestE1rm } from '../engine/progression'
import { countedSets, isUnloaded } from '../engine/generator'
import { TARGET_MUSCLES } from '../engine/types'
import { db, live, localDate, type InjuryRow, type MetricRow, type PainRow, type Profile, type ProgramRow, type RecRow, type RestrictionRow, type SetRow, type StateRow, type StepsRow, type WorkoutRow } from '../db/db'
import { makeCtx, performances, position, setsByMuscle, type Ctx } from './actions'
import type { Point } from '../ui/charts'
import { day } from '../ui/kit'

export interface Data { profile?: Profile; ctx?: Ctx; injuries: InjuryRow[]; restrictions: RestrictionRow[]; programs: ProgramRow[]; program?: ProgramRow; workouts: WorkoutRow[]; done: WorkoutRow[]; open?: WorkoutRow; sets: SetRow[]; recs: RecRow[]; pending: RecRow[]; pains: PainRow[]; metrics: MetricRow[]; steps: StepsRow[]; states: Map<string, StateRow> }
const Store = createContext<Data | null>(null)
export const useData = () => useContext(Store)!
/** Only for screens that open after setup is finished. */
export const useReady = () => { const d = useData(); return { ...d, profile: d.profile!, ctx: d.ctx! } }
export function Provider({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  const raw = useLiveQuery(async () => ({ profile: await db.profiles.get('profile') ?? null, injuries: await db.injuries.toArray(), restrictions: await db.restrictions.toArray(), programs: await db.programs.toArray(), workouts: await db.workouts.toArray(), sets: await db.set_logs.toArray(), recs: await db.recommendations.toArray(), pains: await db.pain_reports.toArray(), metrics: await db.body_metrics.toArray(), steps: await db.daily_steps.toArray(), states: await db.exercise_states.toArray(), custom: await db.custom_exercises.toArray() }))
  const data = useMemo<Data | null>(() => {
    if (!raw) return null
    const injuries = live(raw.injuries), restrictions = live(raw.restrictions), sets = live(raw.sets), profile = raw.profile && !raw.profile.deleted ? raw.profile : undefined
    const workouts = live(raw.workouts).sort((a, b) => b.startedAt.localeCompare(a.startedAt)), programs = live(raw.programs).sort((a, b) => b.startedAt.localeCompare(a.startedAt)), recs = live(raw.recs).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    return { profile, injuries, restrictions, programs, workouts, sets, recs, program: programs.find(p => p.active), done: workouts.filter(w => w.endedAt), open: workouts.find(w => !w.endedAt), pending: recs.filter(r => r.status === 'pending'), pains: live(raw.pains), steps: live(raw.steps).sort((a, b) => a.date.localeCompare(b.date)), metrics: live(raw.metrics).sort((a, b) => a.date.localeCompare(b.date)), states: new Map(raw.states.map(s => [s.id, s])), ctx: profile ? makeCtx(profile, injuries, restrictions, raw.pains, live(raw.custom).map(c => c.exercise), sets) : undefined }
  }, [raw])
  return data ? <Store.Provider value={data}>{children}</Store.Provider> : <>{fallback}</>
}
const DAYMS = 864e5
/** Weeks start on Monday, in the phone's own time zone. */
export function weekStart(d = new Date()) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - (x.getDay() + 6) % 7); return x }
export const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }
export const workSets = (d: Pick<Data, 'sets' | 'done'>) => { const ok = new Set(d.done.map(w => w.id)); return d.sets.filter(s => !s.warmup && s.reps > 0 && ok.has(s.workoutId)) }

export interface Totals { muscles: number; sets: number; exercises: number }
const total = (sets: SetRow[], lib: Ctx['lib']): Totals => ({ muscles: Object.keys(setsByMuscle(sets, lib)).filter(m => (TARGET_MUSCLES as readonly string[]).includes(m)).length, sets: sets.length, exercises: new Set(sets.map(s => s.workoutId + s.exerciseId)).size })
export function weekRings(d: Data, scope: 'program' | 'all', now = new Date()): { done: Totals; target: Totals; known: boolean } {
  const from = weekStart(now), lib = d.ctx!.lib, mine = new Set(d.done.filter(w => scope === 'all' || w.programId === d.program?.id).map(w => w.id))
  const all = workSets(d).filter(s => mine.has(s.workoutId)), cur = all.filter(s => new Date(s.at) >= from), done = total(cur, lib)
  if (scope === 'program') {
    if (!d.program) return { done, target: { muscles: 0, sets: 0, exercises: 0 }, known: false }
    const { program } = d.program, per = program.config.daysPerWeek, inWeek = d.done.filter(w => w.programId === d.program!.id && new Date(w.startedAt) >= from).length
    // The plan for this week: the days already done plus the ones still queued.
    const days = Array.from({ length: Math.max(per, inWeek) }, (_, i) => program.days[(Math.max(0, d.program!.done - inWeek) + i) % program.days.length])
    const c = countedSets(days, lib)
    return { done, known: true, target: { muscles: TARGET_MUSCLES.filter(m => c[m]).length, sets: days.reduce((s, x) => s + x.exercises.reduce((a, e) => a + e.sets, 0), 0), exercises: days.reduce((s, x) => s + x.exercises.length, 0) } }
  }
  const weeks = [1, 2, 3, 4].map(i => all.filter(s => new Date(s.at) >= addDays(from, -7 * i) && new Date(s.at) < addDays(from, -7 * (i - 1)))).filter(w => w.length).map(w => total(w, lib))
  const avg = (k: keyof Totals) => weeks.length ? Math.round(weeks.reduce((a, b) => a + b[k], 0) / weeks.length) : 0
  return { done, known: weeks.length > 0, target: { muscles: avg('muscles'), sets: avg('sets'), exercises: avg('exercises') } }
}
export const last30 = (dates: string[], now = new Date()) => { const on = new Set(dates); return Array.from({ length: 30 }, (_, i) => localDate(addDays(now, i - 29))).map(date => ({ date, on: on.has(date) })) }
export const thisWeek = (dates: string[]) => { const f = localDate(weekStart()); return new Set(dates.filter(d => d >= f && d <= localDate())).size }
export function muscleWeeks(d: Data, muscle: string, n = 8): Point[] {
  const now = Date.now(), all = workSets(d)
  return Array.from({ length: n }, (_, i) => { const end = now - (n - 1 - i) * 7 * DAYMS, start = end - 7 * DAYMS; return { label: `${day(new Date(start + DAYMS).toISOString())} to ${day(new Date(end).toISOString())}`, value: setsByMuscle(all.filter(s => Date.parse(s.at) > start && Date.parse(s.at) <= end), d.ctx!.lib)[muscle] ?? 0 } })
}
export interface Session { date: string; workoutId: string; top: number; reps: number; e1: number; sets: SetRow[] }
export function sessions(d: Data, exerciseId: string): Session[] {
  return performances(d.done, d.sets, exerciseId).flatMap(p => { const rows = d.sets.filter(s => s.workoutId === p.workoutId && s.exerciseId === exerciseId && !s.warmup && s.reps > 0).sort((a, b) => a.n - b.n); if (!rows.length) return []
    const top = Math.max(...rows.map(s => s.kg)); return [{ date: p.date, workoutId: p.workoutId, top, reps: Math.max(...rows.filter(s => s.kg === top).map(s => s.reps)), e1: bestE1rm(p.sets), sets: rows }] })
}
/** Lifts with no added weight are tracked by best reps instead of an estimated max. */
export const byReps = (d: Data, id: string, list: Session[]) => { const ex = d.ctx!.lib.get(id); return !!ex && isUnloaded(ex) && list.every(s => s.top === 0) }
export function loggedExercises(d: Data) { const seen = new Map<string, string>(); for (const s of workSets(d)) if ((seen.get(s.exerciseId) ?? '') < s.at) seen.set(s.exerciseId, s.at); return [...seen].sort((a, b) => b[1].localeCompare(a[1])).map(x => x[0]) }
export function records(d: Data, workoutId: string) {
  const out: { exerciseId: string; text: 'weight' | 'max' | 'reps'; value: number }[] = [], w = d.workouts.find(x => x.id === workoutId); if (!w) return out
  for (const id of new Set(d.sets.filter(s => s.workoutId === workoutId).map(s => s.exerciseId))) {
    const all = sessions(d, id), now = all.find(s => s.workoutId === workoutId), before = all.filter(s => s.date < w.startedAt)
    // A lighter week isn't an attempt at a record.
    if (!now || !before.length || w.items.some(i => i.exerciseId === id && i.rx?.deload)) continue
    if (byReps(d, id, all)) { if (now.reps > Math.max(...before.map(b => b.reps))) out.push({ exerciseId: id, text: 'reps', value: now.reps }) }
    else if (now.e1 > Math.max(...before.map(b => b.e1)) + .01) out.push({ exerciseId: id, text: 'max', value: now.e1 })
  }
  return out
}
export { position }
