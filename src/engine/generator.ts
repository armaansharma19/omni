import { ENGINE_VERSION, RULES } from './config'
import { hasEquipment, isUsable, screen } from './injury'
import { TARGET_MUSCLES } from './types'
import type { Config, Exercise, Goal, Notice, Person, Program, ProgramDay, ProgramExercise, Prescription, RepScheme, TargetMuscle } from './types'

export const MUSCLE_NAMES: Record<string, string> = { chest:'Chest', lats:'Lats', upperBack:'Upper back', quads:'Quads', hamstrings:'Hamstrings', glutes:'Glutes', sideDelts:'Side delts', rearDelts:'Rear delts', biceps:'Biceps', triceps:'Triceps', calves:'Calves', abs:'Abs', frontDelts:'Front delts', traps:'Traps', forearms:'Forearms', lowerBack:'Lower back', adductors:'Adductors', abductors:'Abductors', shoulders:'Shoulders', neck:'Neck' }

type DayKind = 'full'|'upper'|'lower'|'push'|'pull'|'legs'|'hinge'|'squat'|'accessories'
const DAY: Record<DayKind, { name: string; muscles: TargetMuscle[] }> = {
  full: { name: 'Full body', muscles: [...TARGET_MUSCLES] },
  upper: { name: 'Upper', muscles: ['chest','lats','upperBack','sideDelts','rearDelts','biceps','triceps'] },
  lower: { name: 'Lower', muscles: ['quads','hamstrings','glutes','calves','abs'] },
  push: { name: 'Push', muscles: ['chest','sideDelts','triceps'] },
  pull: { name: 'Pull', muscles: ['lats','upperBack','rearDelts','biceps'] },
  legs: { name: 'Legs', muscles: ['quads','hamstrings','glutes','calves','abs'] },
  hinge: { name: 'Hinge', muscles: ['hamstrings','glutes','calves','abs'] },
  squat: { name: 'Squat', muscles: ['quads','glutes','calves','abs'] },
  accessories: { name: 'Accessories', muscles: ['sideDelts','rearDelts','biceps','triceps','calves','abs'] },
}
/** The repeating queue of days. It can be longer than a week; the next workout is always the next in line. */
export function queueFor(c: Pick<Config, 'split'|'daysPerWeek'>): DayKind[] {
  const n = c.daysPerWeek, times = (k: DayKind[], x: number) => Array.from({ length: x }, () => k).flat()
  switch (c.split) {
    case 'full': return times(['full'], n)
    case 'upperLower': return n === 6 ? times(['upper','lower'], 3) : n <= 2 ? ['upper','lower'] : times(['upper','lower'], 2)
    case 'pphs': return ['push','pull','hinge','squat']
    case 'pplAccessories': return ['push','pull','legs','accessories']
    default: return n <= 3 ? times(['full'], n) : n === 4 ? times(['upper','lower'], 2) : n === 5 ? ['upper','lower','push','pull','legs'] : times(['push','pull','legs'], 2)
  }
}
export const isUnloaded = (ex: Exercise) => ex.equipment.every(e => ['bodyweight','pullupbar','dipbars','bench','abwheel','bands','romanchair'].includes(e)) && ex.id !== 'Weighted_Pull_Ups'
export function repRange(ex: Exercise, goal: Goal): [number, number] {
  if (isUnloaded(ex) && ex.pattern !== 'vpull') return RULES.bodyweightReps
  if (isUnloaded(ex)) return goal === 'strength' ? [4, 8] : [6, 12]
  return RULES.reps[goal][ex.cls]
}
export const isLower = (ex: Exercise) => ['squat','hinge','lunge'].includes(ex.pattern) || ['quads','hamstrings','glutes','calves'].includes(ex.primary)

/** Estimated minutes, counting warm-up, setup, ramp-up sets, work and rest. */
export function estimateMinutes(list: { ex: Exercise; sets: number; restSec: number }[], short: boolean): number {
  const T = RULES.time
  let t = list.length ? (short ? T.shortWarmup : T.warmup) : 0, ramped = 0
  list.forEach(({ ex, sets, restSec }) => {
    t += T.setup + sets * ((ex.moves.includes('single') || ex.moves.includes('singleleg') ? T.singleSideSet : T.set) + restSec / 60)
    if (ex.cls !== 'I' && !isUnloaded(ex) && ramped < 2) { t += T.rampFirst; ramped++ }
  })
  const last = list.at(-1)
  return last ? t - last.restSec / 60 : 0
}
export function weeklyTargets(c: Config, p: Person): Record<TargetMuscle, number> {
  const [large, small] = RULES.weeklySets[c.experience]
  return Object.fromEntries(TARGET_MUSCLES.map(m => {
    let t = (RULES.large.includes(m) ? large : small) * RULES.goalFactor[c.goal] * RULES.focusFactor[String(c.focus[m] ?? 0)]
    const past = p.recentWeeklySets?.[m]
    if (past) t = Math.min(t, Math.max(RULES.trimFloor, past * RULES.historyCap))
    return [m, Math.min(t, RULES.weeklyCap)]
  })) as Record<TargetMuscle, number>
}
interface Choice { ex: Exercise; sets: number; restSec: number; superset?: string }
/** Exercise plus the parts of its score that never change during a build. */
interface Candidate { ex: Exercise; fixed: number }
const overlaps = (a: Exercise, b: Exercise) => [a.primary, ...a.secondary].some(m => m === b.primary || b.secondary.includes(m))

function fixedScore(ex: Exercise, c: Config, p: Person): number {
  const S = RULES.score, strengthish = c.goal !== 'hypertrophy'
  let s = 1
  if (ex.cls === 'M') s *= strengthish ? 1.5 : 1.15
  if (strengthish && ex.cls === 'M' && ex.equipment[0] === 'barbell') s *= ex.pattern === 'squat' ? S.barbellSquatForStrength : S.barbellForStrength
  if (ex.staple) s *= S.staple
  if (!strengthish && ex.pattern === 'hinge' && ex.moves.includes('spinebend') && ex.primary === 'glutes') s *= S.deadliftForGrowth
  if (p.favorites.includes(ex.id)) s *= S.favorite
  if (ex.equipment.includes('bodyweight') && ex.primary !== 'abs') s *= S.unloaded
  if (ex.equipment.includes('bands')) s *= S.bands
  if (screen(ex, p).verdict === 'caution') s *= S.caution
  for (const i of p.injuries) if (i.status === 'ongoing' && ex.joints[i.region] === 2) s *= S.someDemand
  if (ex.moves.includes('single')) s *= S.oneSide
  return s
}
/**
 * Fills each day in turn. Every step adds the exercise that covers the most unmet volume per minute,
 * weighted by focus, until the volume is covered or the time runs out. Whatever a day can't fit
 * stays owed, so later days pick it up.
 */
function build(queue: DayKind[], target: Record<TargetMuscle, number>, c: Config, pool: Candidate[]): Choice[][] {
  const S = RULES.score, cycleWeeks = queue.length / c.daysPerWeek
  const owed: Record<string, number> = Object.fromEntries(TARGET_MUSCLES.map(m => [m, target[m] * cycleWeeks]))
  const got: Record<string, number> = Object.fromEntries(TARGET_MUSCLES.map(m => [m, 0]))
  const used = new Map<string, number>()
  const strengthish = c.goal !== 'hypertrophy', short = c.sessionLength <= RULES.supersetUpTo
  const arrange = (picks: Choice[]) => {
    const rank = (x: Choice) => ({ M: 0, C: 1, I: 2 })[x.ex.cls] - 0.6 * Math.max(0, c.focus[x.ex.primary as TargetMuscle] ?? 0) + (['abs','calves'].includes(x.ex.primary) ? 1 : 0)
    const sorted = [...picks].sort((a, b) => rank(a) - rank(b) || b.sets - a.sets || a.ex.id.localeCompare(b.ex.id))
    return short ? pairUp(sorted, strengthish) : sorted
  }
  return queue.map((kind, di) => {
    const need: Record<string, number> = {}
    for (const m of DAY[kind].muscles) {
      const sessions = queue.slice(di).filter(k => DAY[k].muscles.includes(m)).length
      need[m] = Math.min(RULES.sessionMuscleCap, Math.max(0, owed[m]) / sessions)
    }
    const weight = (m: string) => S.focus[String(c.focus[m as TargetMuscle] ?? 0)] * (got[m] < RULES.trimFloor * cycleWeeks ? S.belowFloor : 1)
    const picks: Choice[] = []
    // Stop at this day's fair share so later days are not left empty.
    const share = Object.values(need).reduce((a, b) => a + b, 0)
    let minutes = estimateMinutes(picks, short), total = 0, credited = 0
    for (let guard = 0; guard < 16; guard++) {
      const thin = picks.length < RULES.minExercises
      if (!thin && credited >= share) break
      let best: { ex: Exercise; sets: number; score: number; minutes: number } | undefined
      for (const { ex, fixed } of pool) {
        if (!(ex.primary in need)) continue
        const n = thin ? Math.max(1, need[ex.primary]) : need[ex.primary]
        if (!thin && (n < 0.75 || owed[ex.primary] < 1.25) || picks.some(x => x.ex.id === ex.id)) continue
        // Two versions of the same small movement in one day add little.
        if (ex.pattern === 'iso' && picks.some(x => x.ex.pattern === 'iso' && x.ex.primary === ex.primary && x.ex.moves[0] === ex.moves[0])) continue
        const max = ex.cls === 'M' && strengthish ? 5 : 4
        const ideal = n > max && n < max + 2 ? Math.ceil(n / 2) : Math.min(max, Math.max(2, Math.round(n)))
        let factor = fixed
        if (ex.pattern !== 'iso') factor *= Math.pow(S.repeatPattern, picks.filter(x => x.ex.pattern === ex.pattern).length)
        else if (picks.some(x => x.ex.primary === ex.primary && x.ex.pattern === 'iso')) factor *= S.repeatMuscleIso
        factor *= Math.pow(strengthish && ex.cls === 'M' ? S.usedMainLift : S.usedThisCycle, used.get(ex.id) ?? 0)
        if ((ex.joints.lowBack ?? 0) >= 3 && picks.some(x => (x.ex.joints.lowBack ?? 0) >= 3)) factor *= S.twoHeavyBacks
        for (let sets = ideal; sets >= 2; sets--) {
          if (total + sets > RULES.sessionSetCap) continue
          const next = estimateMinutes(arrange([...picks, { ex, sets, restSec: RULES.rest[c.goal][ex.cls] }]), short)
          if (next > c.sessionLength) continue
          let value = Math.min(sets, n) * weight(ex.primary)
          for (const m of ex.secondary) value += Math.min(sets * RULES.helperCredit, Math.max(0, need[m] ?? 0)) * S.helper * weight(m)
          const score = value * factor / Math.max(2, next - minutes)
          if (!best || score > best.score + 1e-9 || (Math.abs(score - best.score) <= 1e-9 && ex.id < best.ex.id)) best = { ex, sets, score, minutes: next }
          break
        }
      }
      if (!best) break
      const { ex, sets } = best
      picks.push({ ex, sets, restSec: RULES.rest[c.goal][ex.cls] })
      minutes = best.minutes; total += sets
      used.set(ex.id, (used.get(ex.id) ?? 0) + 1)
      const credit = (m: string, v: number) => { if (m in owed) { owed[m] -= v; got[m] += v } if (m in need) credited += v; if (m in need) need[m] -= v }
      credit(ex.primary, sets); ex.secondary.forEach(m => credit(m, sets * RULES.helperCredit))
    }
    return arrange(picks)
  })
}
function pairUp(picks: Choice[], strengthish: boolean): Choice[] {
  const out: Choice[] = [], rest = [...picks]; let g = 0
  while (rest.length) {
    const a = rest.shift()!
    if (strengthish && a.ex.cls === 'M') { out.push(a); continue }
    const j = rest.findIndex(b => !(strengthish && b.ex.cls === 'M') && !overlaps(a.ex, b.ex))
    if (j < 0) { out.push({ ...a, restSec: a.ex.cls === 'I' ? RULES.supersetRest : a.restSec }); continue }
    const [b] = rest.splice(j, 1), s = 'ABCDEFGH'.charAt(g++)
    out.push({ ...a, superset: s, restSec: RULES.supersetRest }, { ...b, superset: s, restSec: RULES.supersetRest })
  }
  return out
}
export function countedSets(days: { exercises: { exerciseId: string; sets: number }[] }[], lib: Map<string, Exercise>, perWeek = 1): Record<string, number> {
  const out: Record<string, number> = {}
  for (const d of days) for (const pe of d.exercises) {
    const ex = lib.get(pe.exerciseId); if (!ex) continue
    out[ex.primary] = (out[ex.primary] ?? 0) + pe.sets * perWeek
    for (const m of ex.secondary) out[m] = (out[m] ?? 0) + pe.sets * RULES.helperCredit * perWeek
  }
  return out
}
export function generate(c: Config, p: Person, all: Exercise[]): Program {
  const full = weeklyTargets(c, p)
  const maxLevel = { beginner: 1, intermediate: 2, advanced: 3 }[c.experience]
  const pool = all.filter(e => e.level <= maxLevel && isUsable(e, p)).map(ex => ({ ex, fixed: fixedScore(ex, c, p) }))
  const fillable = (k: DayKind) => new Set(pool.filter(x => DAY[k].muscles.includes(x.ex.primary as TargetMuscle)).map(x => x.ex.primary)).size >= 2
  const wanted = queueFor(c), queue = wanted.map(k => fillable(k) ? k : 'full')
  const days = build(queue, full, c, pool)
  const counts = new Map<DayKind, number>()
  const program: Program = {
    name: { hypertrophy: 'Muscle growth', strength: 'Strength', both: 'Strength and size' }[c.goal],
    engineVersion: ENGINE_VERSION, config: c, weeks: c.weeks, origin: 'generated', notices: [],
    days: queue.map((k, i): ProgramDay => {
      const n = (counts.get(k) ?? 0) + 1; counts.set(k, n)
      const many = queue.filter(x => x === k).length > 1
      return { id: `d${i + 1}`, name: DAY[k].name + (many ? ` ${n}` : ''), exercises: days[i].map((x, j): ProgramExercise => {
        const [repLow, repHigh] = repRange(x.ex, c.goal)
        return { id: `d${i + 1}e${j + 1}`, exerciseId: x.ex.id, sets: x.sets, repLow, repHigh, restSec: x.restSec, superset: x.superset, reason: why(x, c, p) }
      }) }
    }),
  }
  const replaced = [...new Set(wanted.filter((k, i) => queue[i] !== k))].map(k => DAY[k].name.toLowerCase())
  if (replaced.length) program.notices.push({ level: 'info', text: `Your equipment can't fill a ${replaced.join(' or ')} day, so it became a full-body day.` })
  program.notices = [...program.notices, ...timeNotice(full, program, c, all), ...check(program, p, all)]
  return program
}
function why(x: Choice, c: Config, p: Person): string {
  const m = MUSCLE_NAMES[x.ex.primary].toLowerCase(), also = x.ex.secondary.filter(s => (TARGET_MUSCLES as readonly string[]).includes(s)).map(s => MUSCLE_NAMES[s].toLowerCase())
  const bits = [`${x.sets} sets toward your ${m} target`]
  if (also.length) bits.push(`with half credit for ${also.join(' and ')}`)
  let s = bits.join(', ') + '.'
  if (c.focus[x.ex.primary as TargetMuscle] === 1) s += ` You asked for more ${m} work.`
  if (p.favorites.includes(x.ex.id)) s += ' One of your favorites.'
  if (screen(x.ex, p).verdict === 'caution') s += ' Flagged for caution: read the note before starting.'
  return s
}
function timeNotice(full: Record<TargetMuscle, number>, prog: Program, c: Config, all: Exercise[]): Notice[] {
  const got = countedSets(prog.days, new Map(all.map(e => [e.id, e])), c.daysPerWeek / prog.days.length)
  const cut = TARGET_MUSCLES.filter(m => (got[m] ?? 0) < full[m] * 0.8 - 0.5)
  if (!cut.length) return []
  const list = cut.slice(0, 4).map(m => `${MUSCLE_NAMES[m].toLowerCase()} ${Math.round(got[m] ?? 0)} of ${Math.round(full[m])}`).join(', ')
  return [{ level: 'info', text: `Some weekly set targets don't fit this plan: ${list}${cut.length > 4 ? ` and ${cut.length - 4} more` : ''}. Longer sessions, more days or a different split would restore them.` }]
}
/** Runs on generated programs and after every manual edit. */
export function check(prog: Program, p: Person, all: Exercise[]): Notice[] {
  const lib = new Map(all.map(e => [e.id, e])), out: Notice[] = [], c = prog.config
  const short = c.sessionLength <= RULES.supersetUpTo, perWeek = c.daysPerWeek / Math.max(1, prog.days.length)
  for (const d of prog.days) {
    const list = d.exercises.flatMap(pe => { const ex = lib.get(pe.exerciseId); return ex ? [{ ex, sets: pe.sets, restSec: pe.restSec }] : [] })
    const min = Math.round(estimateMinutes(list, short))
    if (!list.length) out.push({ level: 'warn', text: `${d.name} has no exercises yet.` })
    if (min > c.sessionLength) out.push({ level: 'warn', text: `${d.name} is about ${min} minutes, over your ${c.sessionLength}-minute limit.` })
    if (list.reduce((s, x) => s + x.sets, 0) > RULES.sessionSetCap) out.push({ level: 'warn', text: `${d.name} has more than ${RULES.sessionSetCap} working sets.` })
    const dup = list.find((x, i) => list.findIndex(y => y.ex.id === x.ex.id) !== i)
    if (dup) out.push({ level: 'warn', text: `${dup.ex.name} appears twice in ${d.name}.` })
    for (const { ex } of list) {
      const s = screen(ex, p)
      if (s.verdict === 'restricted' || s.verdict === 'avoid') out.push({ level: 'warn', text: `${ex.name} in ${d.name}: ${s.reasons[0]}` })
      if (!hasEquipment(ex, p)) out.push({ level: 'warn', text: `${ex.name} needs equipment you haven't listed.` })
    }
  }
  const freq = (m: string) => prog.days.filter(d => d.exercises.some(pe => { const e = lib.get(pe.exerciseId); return e?.primary === m || e?.secondary.includes(m as never) })).length * perWeek
  const rare = TARGET_MUSCLES.filter(m => { const f = freq(m); return f > 0 && f < 0.99 }), none = TARGET_MUSCLES.filter(m => freq(m) === 0)
  const names = (l: readonly string[]) => l.map(m => MUSCLE_NAMES[m].toLowerCase()).join(', ')
  if (rare.length) out.push({ level: 'warn', text: `Trained less than once a week: ${names(rare)}. A full-body split or more days would fix this.` })
  if (none.length) out.push({ level: 'warn', text: `Not trained in this program: ${names(none)}.` })
  const sets = countedSets(prog.days, lib, perWeek), over = TARGET_MUSCLES.filter(m => (sets[m] ?? 0) > RULES.weeklyCap + 2)
  if (over.length) out.push({ level: 'warn', text: `Over ${RULES.weeklyCap} weekly sets: ${names(over)}.` })
  return out
}
export function effectiveScheme(c: Config): Exclude<RepScheme, 'none'> {
  if (c.repScheme !== 'none') return c.repScheme
  return c.goal === 'hypertrophy' ? 'static' : c.experience === 'beginner' ? 'linear' : 'undulating'
}
/** Targets for one exercise in one week (week counts from 1). */
export function prescribe(pe: ProgramExercise, week: number, c: Config, age: number, cls: 'M'|'C'|'I' = 'C'): Prescription {
  const R = RULES.rir, extra = age >= R.olderAge ? 1 : 0
  if (c.deload && week >= c.weeks) return { sets: Math.max(1, Math.ceil(pe.sets * RULES.deload.sets)), repLow: pe.repLow, repHigh: pe.repHigh, rir: R.deload, loadFactor: RULES.deload.load, deload: true }
  const hard = Math.max(1, c.deload ? c.weeks - 1 : c.weeks), f = hard > 1 ? Math.min(1, (week - 1) / (hard - 1)) : 0
  const end = c.goal === 'strength' || (c.goal === 'both' && cls === 'M') ? R.endStrength : R.endGrowth
  const rir = Math.max(c.experience === 'beginner' ? R.beginnerFloor : 0, Math.round(R.start + (end - R.start) * f)) + extra
  let [lo, hi] = [pe.repLow, pe.repHigh]
  const w = Math.max(1, Math.ceil((hi - lo) / 3)), top = hi - w, scheme = effectiveScheme(c)
  if (scheme === 'linear') { lo = Math.round(top + (lo - top) * f); hi = lo + w }
  if (scheme === 'reverse') { lo = Math.round(lo + (top - lo) * f); hi = lo + w }
  if (scheme === 'undulating') { const mid = Math.floor((lo + hi) / 2); if (week % 2) hi = Math.max(lo + 1, mid); else lo = Math.min(hi - 1, mid + 1) }
  return { sets: pe.sets, repLow: lo, repHigh: hi, rir, loadFactor: 1, deload: false }
}
