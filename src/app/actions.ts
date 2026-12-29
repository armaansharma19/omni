import { RULES } from '../engine/config'
import { countedSets, generate, prescribe, repRange, weeklyTargets } from '../engine/generator'
import { alternatives, isUsable, screen } from '../engine/injury'
import { bestE1rm, e1rm, nextAnchor, reviewAttendance, reviewExercise, reviewGap, reviewRecovery, roundDown, stepFor, targetLoad, working } from '../engine/progression'
import type { Config, Exercise, LoggedSet, Performance, Person, Program, ProgramDay, Proposal } from '../engine/types'
import { db, live, patch, save, uid, type PainRow, type Profile, type ProgramRow, type RecRow, type SetRow, type WorkoutItem, type WorkoutRow } from '../db/db'
import { BUILT_IN } from './library'

const DAYMS = 864e5
export interface Ctx { profile: Profile; person: Person; library: Exercise[]; lib: Map<string, Exercise> }

/** Painful exercises stay paused until marked resolved, or until two weeks pass and a return is accepted. */
export const pausedIds = (pains: PainRow[]) => [...new Set(live(pains).filter(p => !p.resolved && (p.rating >= RULES.pain.stop || p.worsening)).map(p => p.exerciseId))]
export function makeCtx(profile: Profile, injuries: Person['injuries'], restrictions: Person['restrictions'], pains: PainRow[], custom: Exercise[], sets: SetRow[] = []): Ctx {
  const library = [...BUILT_IN, ...custom]
  const lib = new Map(library.map(e => [e.id, e])), since = Date.now() - 28 * DAYMS
  const recent = live(sets).filter(s => !s.warmup && Date.parse(s.at) >= since)
  const weeks = recent.length ? Math.min(4, Math.max(1, (Date.now() - Math.min(...recent.map(s => Date.parse(s.at)))) / (7 * DAYMS))) : 0
  const recentWeeklySets = weeks >= 2 ? Object.fromEntries(Object.entries(setsByMuscle(recent, lib)).map(([m, v]) => [m, v / weeks])) : undefined
  return { profile, library, lib, person: { age: new Date().getFullYear() - profile.birthYear, equipment: profile.equipment, increments: profile.increments, favorites: profile.favorites, injuries, restrictions, pausedExercises: pausedIds(pains), recentWeeklySets } }
}
export async function loadCtx(): Promise<Ctx> {
  const profile = await db.profiles.get('profile'); if (!profile) throw new Error('Finish setup first.')
  const [i, r, p, c, s] = await Promise.all([db.injuries.toArray(), db.restrictions.toArray(), db.pain_reports.toArray(), db.custom_exercises.toArray(), db.set_logs.toArray()])
  return makeCtx(profile, live(i), live(r), p, live(c).map(x => x.exercise), s)
}
export function setsByMuscle(sets: Pick<SetRow, 'exerciseId'>[], lib: Map<string, Exercise>): Record<string, number> {
  const out: Record<string, number> = {}
  for (const s of sets) { const ex = lib.get(s.exerciseId); if (!ex) continue
    out[ex.primary] = (out[ex.primary] ?? 0) + 1; for (const m of ex.secondary) out[m] = (out[m] ?? 0) + RULES.helperCredit }
  return out
}
const toLogged = (s: SetRow): LoggedSet => ({ exerciseId: s.exerciseId, kg: s.kg, reps: s.reps, rir: s.rir, warmup: !!s.warmup, at: s.at })
export function performances(workouts: WorkoutRow[], sets: SetRow[], exerciseId: string): Performance[] {
  const by = new Map<string, SetRow[]>()
  for (const s of live(sets)) if (s.exerciseId === exerciseId) by.set(s.workoutId, [...(by.get(s.workoutId) ?? []), s])
  return live(workouts).filter(w => w.endedAt && by.has(w.id)).sort((a, b) => a.startedAt.localeCompare(b.startedAt)).map(w => {
    const item = w.items.find(i => i.exerciseId === exerciseId)
    return { workoutId: w.id, date: w.startedAt, planned: item?.rx, pain: item?.pain, sets: by.get(w.id)!.sort((a, b) => a.n - b.n).map(toLogged) }
  })
}
export const activeProgram = async () => live(await db.programs.where('active').equals(1).toArray()).sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0] as ProgramRow | undefined

export async function saveProgram(program: Program): Promise<string> {
  for (const p of live(await db.programs.where('active').equals(1).toArray())) await patch(db.programs, p.id, { active: 0 })
  for (const r of live(await db.recommendations.where('status').equals('pending').toArray())) await patch(db.recommendations, r.id, { status: 'rejected', decidedAt: new Date().toISOString() })
  const profile = await db.profiles.get('profile')
  if (profile) await patch(db.profiles, 'profile', { lastConfig: program.config, experience: program.config.experience })
  return save(db.programs, { active: 1, program, startedAt: new Date().toISOString(), done: 0 })
}
export const preview = (c: Config, ctx: Ctx) => generate(c, ctx.person, ctx.library)

/** Where the program stands: weeks advance with finished workouts, not the calendar. */
export function position(row: ProgramRow) {
  const { program: p, done } = row, per = p.config.daysPerWeek, total = p.weeks * per
  return { day: p.days[done % p.days.length] as ProgramDay, week: Math.min(p.weeks, Math.floor(done / per) + 1), session: (done % per) + 1, per, total, finished: done >= total, deload: p.config.deload && Math.floor(done / per) + 1 >= p.weeks || (row.lighterLeft ?? 0) > 0 }
}
export async function planItems(row: ProgramRow, day: ProgramDay, ctx: Ctx): Promise<WorkoutItem[]> {
  const pos = position(row), states = new Map((await db.exercise_states.toArray()).map(s => [s.id, s])), out: WorkoutItem[] = []
  for (const pe of day.exercises) {
    const ex = ctx.lib.get(pe.exerciseId); if (!ex) continue
    let rx = prescribe(pe, pos.week, row.program.config, ctx.person.age, ex.cls)
    if ((row.lighterLeft ?? 0) > 0 && !rx.deload) rx = prescribe(pe, row.program.weeks, { ...row.program.config, deload: true }, ctx.person.age, ex.cls)
    const back = row.comeback && row.comeback.left > 0 ? row.comeback : undefined
    if (back) rx = { ...rx, sets: Math.max(1, Math.round(rx.sets * back.sets)), loadFactor: rx.loadFactor * back.load, deload: true }
    out.push({ exerciseId: ex.id, peId: pe.id, rx, targetKg: targetLoad(states.get(ex.id)?.anchor, rx, row.program.config, ex, ctx.person.increments), restSec: pe.restSec, superset: pe.superset })
  }
  return out
}
export async function startWorkout(day: ProgramDay | undefined, recovery: number | undefined): Promise<string> {
  const open = live(await db.workouts.toArray()).find(w => !w.endedAt); if (open) return open.id
  const row = await activeProgram(), ctx = await loadCtx()
  const base = { startedAt: new Date().toISOString(), recovery }
  if (!row || !day) return save(db.workouts, { ...base, name: 'Quick workout', items: [] })
  return save(db.workouts, { ...base, programId: row.id, dayId: day.id, name: day.name, week: position(row).week, items: await planItems(row, day, ctx) })
}
/** Marks the workout done, updates working weights and returns any proposals. */
export async function finishWorkout(id: string): Promise<void> {
  const w = await db.workouts.get(id); if (!w || w.endedAt) return
  const logged = live(await db.set_logs.where('workoutId').equals(id).toArray())
  if (!logged.length) { await patch(db.workouts, id, { deleted: 1 }); return }
  await patch(db.workouts, id, { endedAt: new Date().toISOString() })
  const [ctx, workouts, sets, recs, row] = await Promise.all([loadCtx(), db.workouts.toArray(), db.set_logs.toArray(), db.recommendations.toArray(), w.programId ? db.programs.get(w.programId) : undefined])
  for (const it of w.items) {
    const perf = performances(workouts, sets, it.exerciseId).at(-1)
    if (!perf || perf.workoutId !== id || !it.rx) continue
    const st = await db.exercise_states.get(it.exerciseId), anchor = nextAnchor(st?.anchor, perf, it.targetKg)
    if (anchor && anchor !== st?.anchor) await save(db.exercise_states, { id: it.exerciseId, anchor })
  }
  if (!row) return
  const planned = row.program.days.find(d => d.id === w.dayId)
  await patch(db.programs, row.id, { done: row.done + 1, lighterLeft: Math.max(0, (row.lighterLeft ?? 0) - 1), comeback: row.comeback && row.comeback.left > 1 ? { ...row.comeback, left: row.comeback.left - 1 } : undefined })
  const c = row.program.config, perWeek = c.daysPerWeek / row.program.days.length
  const weekly = countedSets(row.program.days, ctx.lib, perWeek), targets = weeklyTargets(c, { ...ctx.person, recentWeeklySets: undefined }) as Record<string, number>
  const propose = (proposal: Proposal, exerciseId?: string) => save(db.recommendations, { status: 'pending', proposal, exerciseId, programId: row.id, createdAt: new Date().toISOString() })
  const all = live(recs)
  for (const it of w.items) {
    const ex = ctx.lib.get(it.exerciseId), pe = planned?.exercises.find(e => e.id === it.peId)
    if (!ex || !pe || !it.rx || pe.exerciseId !== ex.id) continue
    const p = reviewExercise({ ex, pe, config: c, increments: ctx.person.increments, history: performances(workouts, sets, ex.id), anchor: (await db.exercise_states.get(ex.id))?.anchor,
      pastProposals: all.filter(r => r.exerciseId === ex.id && r.programId === row.id).map(r => ({ type: r.proposal.type, status: r.status, at: r.decidedAt ?? r.createdAt })).sort((a, b) => a.at.localeCompare(b.at)),
      weeklySets: weekly[ex.primary], weeklyTarget: targets[ex.primary], library: ctx.library, person: ctx.person, inProgram: row.program.days.flatMap(d => d.exercises.map(e => e.exerciseId)) })
    if (p) await propose(p, ex.id)
  }
  const now = new Date().toISOString(), quiet = (t: Proposal['type'], days: number) => !all.some(r => r.proposal.type === t && (r.status === 'pending' || Date.parse(r.decidedAt ?? r.createdAt) > Date.now() - days * DAYMS))
  const done = live(workouts).filter(x => x.endedAt), pos = position(row)
  if (!pos.deload && quiet('lighterWeek', 14)) {
    const mains = [...new Set(row.program.days.flatMap(d => d.exercises.map(e => e.exerciseId)))].filter(x => ctx.lib.get(x)?.cls === 'M')
    const p = reviewRecovery({ today: now, ratings: done.filter(x => x.recovery).sort((a, b) => a.startedAt.localeCompare(b.startedAt)).map(x => ({ date: x.startedAt, value: x.recovery! })), mainLifts: mains.map(m => performances(workouts, sets, m)) })
    if (p) await propose(p)
  }
  const span = RULES.attendance.weeks * 7 * DAYMS
  if (Date.now() - Date.parse(row.startedAt) >= span && quiet('fewerDays', 21)) {
    const p = reviewAttendance(done.filter(x => x.programId === row.id && Date.parse(x.startedAt) > Date.now() - span).length, c.daysPerWeek * RULES.attendance.weeks, c.daysPerWeek)
    if (p) await propose(p)
  }
}
/** Run when the app opens: has there been a long break? */
export async function checkGap() {
  const row = await activeProgram(); if (!row || row.comeback?.left) return
  const last = live(await db.workouts.toArray()).filter(w => w.endedAt).sort((a, b) => a.startedAt.localeCompare(b.startedAt)).at(-1)
  const p = reviewGap(last?.startedAt, new Date().toISOString()); if (!p) return
  if (live(await db.recommendations.toArray()).some(r => r.proposal.type === 'comeback' && r.createdAt > last!.startedAt)) return
  await save(db.recommendations, { status: 'pending', proposal: p, programId: row.id, createdAt: new Date().toISOString() })
}
/** Nothing in an active program changes except through here or the lifter's own edits. */
export async function decide(rec: RecRow, approve: boolean): Promise<void> {
  const close = () => patch(db.recommendations, rec.id, { status: approve ? 'approved' : 'rejected', decidedAt: new Date().toISOString() })
  if (!approve) return void await close()
  const p = rec.proposal, row = rec.programId ? await db.programs.get(rec.programId) : undefined, ctx = await loadCtx()
  const edit = async (f: (pe: Program['days'][number]['exercises'][number]) => void) => {
    if (!row) return
    const program = structuredClone(row.program)
    program.days.forEach(d => d.exercises.forEach(pe => { if ('exerciseId' in p && pe.exerciseId === p.exerciseId) f(pe) }))
    await patch(db.programs, row.id, { program })
  }
  switch (p.type) {
    case 'load': case 'reset': await save(db.exercise_states, { id: p.exerciseId, anchor: { kg: p.toKg, reps: p.reps, rir: p.rir } }); break
    case 'reps': await edit(pe => { pe.repHigh = p.toHigh }); break
    case 'range': {
      await edit(pe => { pe.repLow = p.toLow; pe.repHigh = p.toHigh })
      const st = await db.exercise_states.get(p.exerciseId), ex = ctx.lib.get(p.exerciseId)
      if (st?.anchor && ex) { const a = st.anchor; await save(db.exercise_states, { id: p.exerciseId, anchor: { kg: roundDown(e1rm(a.kg, a.reps, a.rir) / (1 + (p.toLow + a.rir) / 30), stepFor(ex, ctx.person.increments)), reps: p.toLow, rir: a.rir } }) }
      break
    }
    case 'swap': { const ex = ctx.lib.get(p.toExerciseId); if (ex && row) { const [lo, hi] = repRange(ex, row.program.config.goal); await edit(pe => { pe.exerciseId = ex.id; pe.repLow = lo; pe.repHigh = hi; pe.reason = `Replaced ${ctx.lib.get(p.exerciseId)?.name ?? 'another exercise'} after you approved the change.` }) } break }
    case 'addSet': { let first = true; await edit(pe => { if (first) { pe.sets = p.toSets; first = false } }); break }
    case 'lighterWeek': if (row) await patch(db.programs, row.id, { lighterLeft: row.program.config.daysPerWeek }); break
    case 'fewerDays': if (row) await saveProgram(generate({ ...row.program.config, daysPerWeek: p.toDays }, ctx.person, ctx.library)); break
    case 'comeback': if (row) {
      if (p.loadFactor === 0) { for (const s of await db.exercise_states.toArray()) await patch(db.exercise_states, s.id, { anchor: undefined }); await patch(db.programs, row.id, { done: 0, startedAt: new Date().toISOString() }) }
      else await patch(db.programs, row.id, { comeback: { load: p.loadFactor, sets: p.setFactor, left: p.setFactor < 1 ? row.program.config.daysPerWeek : 1 } })
    }
  }
  await close()
}
export async function reportPain(workoutId: string | undefined, exerciseId: string, region: string, rating: number, worsening: boolean) {
  await save(db.pain_reports, { exerciseId, region, rating, worsening, at: new Date().toISOString(), resolved: 0 })
  await proposeInjurySwaps()
  const w = workoutId ? await db.workouts.get(workoutId) : undefined; if (w && workoutId) await patch(db.workouts, workoutId, { items: w.items.map(i => i.exerciseId === exerciseId ? { ...i, pain: rating } : i) })
}
/** After an injury, restriction or pain report changes, suggest a swap for each program exercise it rules out. */
export async function proposeInjurySwaps() {
  const row = await activeProgram(); if (!row) return
  const ctx = await loadCtx(), inProgram = [...new Set(row.program.days.flatMap(d => d.exercises.map(e => e.exerciseId)))], pending = live(await db.recommendations.where('status').equals('pending').toArray())
  const taken = new Set(inProgram)
  for (const r of pending) { const x = r.proposal; if (x.type !== 'swap') continue; taken.add(x.toExerciseId); const to = ctx.lib.get(x.toExerciseId); if (to && !isUsable(to, ctx.person)) { await patch(db.recommendations, r.id, { deleted: 1 }) } }
  for (const id of inProgram) {
    const ex = ctx.lib.get(id); if (!ex) continue
    const s = screen(ex, ctx.person); if (s.verdict !== 'restricted' && s.verdict !== 'avoid') continue
    if (pending.some(r => r.proposal.type === 'swap' && r.exerciseId === id && isUsable(ctx.lib.get(r.proposal.toExerciseId)!, ctx.person))) continue
    for (const r of pending) if (r.exerciseId === id) await patch(db.recommendations, r.id, { deleted: 1 })
    const alt = alternatives(ex, ctx.library, ctx.person, [...taken], undefined, 1)[0]; if (!alt) continue
    taken.add(alt.id)
    await save(db.recommendations, { status: 'pending', exerciseId: id, programId: row.id, createdAt: new Date().toISOString(), proposal: { type: 'swap', exerciseId: id, toExerciseId: alt.id, reason: `${s.reasons[0]} ${alt.name} trains the same muscle without it.` } })
  }
}
/** Swap one exercise in the workout that is open now. The program itself stays the same. */
export async function swapInWorkout(workoutId: string, item: number, ex: Exercise) {
  const [w, ctx, row] = await Promise.all([db.workouts.get(workoutId), loadCtx(), activeProgram()]); if (!w) return
  const c = row?.program.config ?? ctx.profile.lastConfig, old = w.items[item], [repLow, repHigh] = repRange(ex, c?.goal ?? 'hypertrophy'), rx = { sets: old.rx?.sets ?? 3, rir: old.rx?.rir ?? 2, loadFactor: old.rx?.loadFactor ?? 1, deload: old.rx?.deload ?? false, repLow, repHigh }
  const st = await db.exercise_states.get(ex.id), next: WorkoutItem = { exerciseId: ex.id, rx, restSec: old.restSec, superset: old.superset, swappedFrom: old.exerciseId, targetKg: c ? targetLoad(st?.anchor, rx, c, ex, ctx.person.increments) : undefined }
  const used = live(await db.set_logs.where('workoutId').equals(workoutId).toArray()).filter(s => s.item === item).length
  // Sets already logged stay with the old exercise; the new one takes the sets that are left.
  const items = [...w.items]
  if (used) { items[item] = { ...old, rx: old.rx && { ...old.rx, sets: used } }; items.push({ ...next, superset: undefined, rx: { ...rx, sets: Math.max(1, rx.sets - used) } }) } else items[item] = next
  await patch(db.workouts, workoutId, { items })
}
export async function addToWorkout(workoutId: string, ex: Exercise) {
  const [w, ctx, row] = await Promise.all([db.workouts.get(workoutId), loadCtx(), activeProgram()]); if (!w) return
  const c = row?.program.config ?? ctx.profile.lastConfig, goal = c?.goal ?? 'hypertrophy', [repLow, repHigh] = repRange(ex, goal), rx = { sets: 3, repLow, repHigh, rir: 2, loadFactor: 1, deload: false }, st = await db.exercise_states.get(ex.id)
  await patch(db.workouts, workoutId, { items: [...w.items, { exerciseId: ex.id, rx, restSec: RULES.rest[goal][ex.cls], targetKg: c ? targetLoad(st?.anchor, rx, c, ex, ctx.person.increments) : undefined }] })
}
export async function deleteWorkout(id: string) {
  for (const s of await db.set_logs.where('workoutId').equals(id).toArray()) await patch(db.set_logs, s.id, { deleted: 1 })
  await patch(db.workouts, id, { deleted: 1 })
}
/** Bring a paused exercise back at half its last weight. Only ever called from the lifter's own tap. */
export async function returnFromPain(exerciseId: string) {
  for (const p of live(await db.pain_reports.toArray())) if (p.exerciseId === exerciseId && !p.resolved) await patch(db.pain_reports, p.id, { resolved: 1 })
  const st = await db.exercise_states.get(exerciseId), ctx = await loadCtx(), ex = ctx.lib.get(exerciseId)
  if (st?.anchor && ex) await save(db.exercise_states, { id: exerciseId, anchor: { ...st.anchor, kg: roundDown(st.anchor.kg * RULES.pain.returnLoad, stepFor(ex, ctx.person.increments)) } })
}
export async function seedAnchors(list: { exerciseId: string; kg: number; reps: number; rir: number }[]) { for (const a of list) await save(db.exercise_states, { id: a.exerciseId, anchor: { kg: a.kg, reps: a.reps, rir: a.rir } }) }
export { bestE1rm, working, uid }
