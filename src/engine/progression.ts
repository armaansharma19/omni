import { RULES } from './config'
import { effectiveScheme, isLower, isUnloaded } from './generator'
import { alternatives } from './injury'
import type { Anchor, Config, Exercise, Increments, LoggedSet, Performance, Person, Prescription, ProgramExercise, Proposal } from './types'

const DAYMS = 864e5
export const e1rm = (kg: number, reps: number, rir = 0) => kg * (1 + (reps + rir) / 30)
export const confident = (s: LoggedSet) => s.reps + (s.rir ?? 0) <= RULES.progression.e1rmMaxReps
export const working = (sets: LoggedSet[]) => sets.filter(s => !s.warmup && s.reps > 0)
export function bestE1rm(sets: LoggedSet[]): number {
  const w = working(sets), sure = w.filter(confident)
  return Math.max(0, ...(sure.length ? sure : w).map(s => e1rm(s.kg, s.reps, s.rir ?? 0)))
}
export function meanE1rm(sets: LoggedSet[]): number { const w = working(sets); return w.length ? w.reduce((s, x) => s + e1rm(x.kg, x.reps, x.rir ?? 0), 0) / w.length : 0 }
export function stepFor(ex: Exercise, inc: Increments): number {
  if (ex.equipment.includes('barbell') || ex.equipment.includes('smith') || ex.equipment.includes('ezbar') || ex.equipment.includes('trapbar')) return isLower(ex) ? inc.barbellLower : inc.barbellUpper
  if (ex.equipment.includes('dumbbell') || ex.equipment.includes('kettlebell')) return inc.dumbbell
  if (ex.equipment.includes('machine') || ex.equipment.includes('cable')) return inc.machine
  return inc.barbellUpper
}
export const roundDown = (kg: number, step: number) => Math.max(0, Math.floor(kg / step + 0.01) * step)
const tidy = (n: number) => Math.round(n * 100) / 100

/** The weight to load this session, or undefined when a starting weight still has to be found. */
export function targetLoad(a: Anchor | undefined, rx: Prescription, c: Config, ex: Exercise, inc: Increments, factor = 1): number | undefined {
  if (!a) return isUnloaded(ex) ? 0 : undefined
  const f = rx.loadFactor * factor
  if (isUnloaded(ex)) return a.kg ? tidy(roundDown(a.kg * f, 1.25)) : 0
  const step = stepFor(ex, inc)
  const kg = effectiveScheme(c) === 'static' || rx.deload ? a.kg : e1rm(a.kg, a.reps, a.rir) / (1 + (rx.repLow + rx.rir) / 30)
  // An unchanged anchor stays exactly as approved, even if it isn't a multiple of the step.
  if (f === 1 && Math.abs(kg - a.kg) < step / 2) return a.kg
  return tidy(roundDown(kg * f, step))
}
/** After a workout, follow what the lifter actually chose to use. */
export function nextAnchor(prev: Anchor | undefined, perf: Performance, shown: number | undefined): Anchor | undefined {
  const w = working(perf.sets), rx = perf.planned
  if (!w.length || !rx) return prev
  const kg = Math.max(...w.map(s => s.kg))
  if (rx.deload || (prev && shown !== undefined && Math.abs(kg - shown) < 0.01)) return prev
  const top = w.filter(s => s.kg === kg)[0]
  return prev ? { kg, reps: rx.repLow, rir: rx.rir } : { kg, reps: top.reps, rir: top.rir ?? rx.rir }
}
export interface ProgressInput {
  ex: Exercise; pe: ProgramExercise; config: Config; increments: Increments
  history: Performance[]           // oldest first, this session last
  anchor?: Anchor; pastProposals: { type: Proposal['type']; status: 'approved'|'rejected'|'pending'; at: string }[]
  weeklySets?: number; weeklyTarget?: number; library: Exercise[]; person: Person; inProgram: string[]
}
export function reviewExercise(i: ProgressInput): Proposal | undefined {
  const P = RULES.progression, now = i.history.at(-1)
  if (!now?.planned || now.planned.deload || !i.anchor) return
  const rejected = i.pastProposals.filter(p => p.status === 'rejected').at(-1)
  if (rejected && i.history.filter(h => h.date > rejected.at).length < P.quietSessions) return
  if (i.pastProposals.some(p => p.status === 'pending')) return
  const rx = now.planned, w = working(now.sets), id = i.ex.id
  if (now.pain || !w.length) return
  const kg = Math.min(...w.map(s => s.kg)), at = { reps: rx.repLow, rir: rx.rir }
  const met = w.length >= rx.sets && w.every(s => s.reps >= rx.repHigh && (s.rir ?? rx.rir) >= rx.rir)
  if (met) {
    const step = stepFor(i.ex, i.increments), bw = isUnloaded(i.ex)
    const ceiling = i.pastProposals.some(p => p.type === 'reps' && p.status === 'approved')
    const all = `All ${rx.sets} sets reached ${rx.repHigh} reps with at least ${rx.rir} left.`
    if (bw && kg === 0) return i.pe.repHigh >= 30 ? undefined : { type: 'reps', exerciseId: id, fromHigh: i.pe.repHigh, toHigh: i.pe.repHigh + P.extraReps, reason: `${all} With no weight to add, the next step is more reps.` }
    if (step / kg > P.maxJump && !ceiling) return { type: 'reps', exerciseId: id, fromHigh: i.pe.repHigh, toHigh: i.pe.repHigh + P.extraReps, reason: `${all} The next weight is a ${Math.round(step / kg * 100)}% jump, so more reps come first.` }
    return { type: 'load', exerciseId: id, fromKg: kg, toKg: tidy(kg + step), ...at, reason: `${all} Go up by your smallest step and start again from ${rx.repLow} reps.` }
  }
  const recent = i.history.filter(h => h.planned && !h.planned.deload && !h.pain && working(h.sets).length).slice(-P.stallSessions - 1)
  if (recent.length <= P.stallSessions) return
  const lastStall = i.pastProposals.filter(p => ['reset','range','swap','addSet'].includes(p.type)).at(-1)
  if (lastStall && recent.some(h => h.date <= lastStall.at)) return
  // Either a better top set or a better average across the sets counts as progress.
  const base = bestE1rm(recent[0].sets), better = (f: (s: LoggedSet[]) => number, gain: number) => Math.max(...recent.slice(1).map(h => f(h.sets))) > f(recent[0].sets) * (1 + gain)
  const tried = working(now.sets).every(s => (s.rir ?? rx.rir) <= rx.rir + 1)
  if (base <= 0 || !tried || better(bestE1rm, P.stallGain) || better(meanE1rm, P.stallGainAverage)) return
  const why = `No measurable progress over your last ${P.stallSessions} sessions at the planned effort.`
  const done = i.pastProposals.filter(p => p.status === 'approved').map(p => p.type)
  if (i.weeklySets !== undefined && i.weeklyTarget !== undefined && i.weeklySets < i.weeklyTarget * 0.8 && !done.includes('addSet') && i.pe.sets < 5)
    return { type: 'addSet', exerciseId: id, fromSets: i.pe.sets, toSets: i.pe.sets + 1, reason: `${why} This muscle is also below its weekly set target.` }
  if (!done.includes('reset') && kg > 0) {
    const to = tidy(roundDown(kg * P.reset, stepFor(i.ex, i.increments)))
    if (to > 0 && to < kg) return { type: 'reset', exerciseId: id, fromKg: kg, toKg: to, ...at, reason: `${why} Drop about 10% and build back up.` }
  }
  if (!done.includes('range')) return { type: 'range', exerciseId: id, toLow: i.pe.repLow + 2, toHigh: i.pe.repHigh + 3, reason: `${why} A lighter weight for more reps gives a fresh stimulus.` }
  const alt = alternatives(i.ex, i.library, i.person, i.inProgram, [], 1)[0]
  if (alt) return { type: 'swap', exerciseId: id, toExerciseId: alt.id, reason: `${why} ${alt.name} trains the same muscle.` }
}
export interface RecoveryInput { today: string; ratings: { date: string; value: number }[]; mainLifts: Performance[][] }
/** Suggests a lighter week when two of three warning signs show up inside the window. */
export function reviewRecovery(i: RecoveryInput): Proposal | undefined {
  const R = RULES.recovery, since = new Date(Date.parse(i.today) - R.windowDays * DAYMS).toISOString()
  const signs: string[] = []
  const lifts = i.mainLifts.map(h => h.filter(x => x.planned && !x.planned.deload)).filter(h => h.length >= 3 && h.at(-2)!.date >= since)
  const down = lifts.filter(h => { const b = Math.max(...h.slice(0, -2).slice(-3).map(x => bestE1rm(x.sets))); return b > 0 && h.slice(-2).every(x => bestE1rm(x.sets) <= b * (1 - R.liftDrop)) })
  if (lifts.length && down.length >= Math.ceil(lifts.length / 2)) signs.push('your main lifts are down 3% or more')
  const last = i.ratings.filter(r => r.date >= since).slice(-3)
  if (last.length >= 2 && last.filter(r => r.value <= R.lowRating).length >= 2) signs.push('you rated your recovery low in two recent workouts')
  const shortSets = i.mainLifts.flat().filter(h => h.date >= since && h.planned && !h.planned.deload).filter(h => working(h.sets).some(s => s.reps <= h.planned!.repLow - R.shortReps))
  if (new Set(shortSets.map(h => h.workoutId)).size >= 2) signs.push('sets have ended two or more reps short')
  if (signs.length >= 2) return { type: 'lighterWeek', reason: `In the last ${R.windowDays} days, ${signs.join(' and ')}. A lighter week may help you recover.` }
}
export function reviewAttendance(done: number, planned: number, days: number): Proposal | undefined {
  if (days <= 1 || planned <= 0 || done / planned >= RULES.attendance.share) return
  const to = Math.max(1, Math.min(days - 1, Math.round(done / RULES.attendance.weeks)))
  return { type: 'fewerDays', toDays: to, reason: `You finished ${done} of ${planned} planned workouts in ${RULES.attendance.weeks} weeks. A ${to}-day plan keeps your priorities and is easier to complete.` }
}
export function reviewGap(lastWorkout: string | undefined, today: string): Proposal | undefined {
  if (!lastWorkout) return
  const days = Math.floor((Date.parse(today) - Date.parse(lastWorkout)) / DAYMS)
  const step = RULES.comeback.find(s => days > s.afterDays)
  if (!step) return
  const reason = step.load === 0 ? `It has been ${days} days. Find your starting weights again and restart the block.`
    : `It has been ${days} days. Use ${Math.round((1 - step.load) * 100)}% less weight${step.sets < 1 ? ' and fewer sets this week' : ' for your first session back'}.`
  return { type: 'comeback', loadFactor: step.load, setFactor: step.sets, reason }
}
