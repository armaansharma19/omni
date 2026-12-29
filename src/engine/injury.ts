import { RULES } from './config'
import type { Exercise, Joint, Person } from './types'

export const MOVES: Record<string, string> = {
  overhead: 'Pressing or reaching overhead', press: 'Pushing or pressing', stretch: 'Deep chest or shoulder stretch',
  raise: 'Lifting the arm out to the side or front', pull: 'Rowing or pulling', hang: 'Hanging or pulling from above',
  curl: 'Bending the elbow against weight', extend: 'Straightening the elbow against weight', grip: 'Gripping hard',
  wrist: 'Wrist bent back or loaded', kneebend: 'Deep knee bend', kneeext: 'Straightening the knee against weight',
  legcurl: 'Bending the knee against weight', singleleg: 'Standing or pushing on one leg', hinge: 'Bending forward at the hips',
  spinebend: 'Loaded bending of the back', spineload: 'Weight resting on the spine or shoulders', thrust: 'Hip thrusting',
  hipflex: 'Lifting the knees or legs', hipspread: 'Moving the legs apart or together', calf: 'Rising onto the toes', twist: 'Twisting under load',
}
export const JOINTS: Record<Joint, string> = { shoulder:'Shoulder', elbow:'Elbow', wrist:'Wrist or hand', lowBack:'Lower back', hip:'Hip or groin', knee:'Knee', ankle:'Ankle or foot', neck:'Neck' }
/** Movements worth asking about for each area, so the list stays short. */
export const MOVES_BY_JOINT: Record<Joint, string[]> = {
  shoulder: ['overhead','press','stretch','raise','pull','hang'], elbow: ['curl','extend','press','pull','grip'],
  wrist: ['wrist','grip','press','curl'], lowBack: ['spinebend','hinge','spineload','twist','kneebend'],
  hip: ['hinge','kneebend','singleleg','thrust','hipflex','hipspread'], knee: ['kneebend','kneeext','legcurl','singleleg'],
  ankle: ['calf','singleleg','kneebend'], neck: ['spineload','overhead','raise','spinebend'],
}
export type Verdict = 'restricted'|'avoid'|'caution'|'noMatch'|'notScreened'
export interface Screening { verdict: Verdict; reasons: string[]; moves: string[]; seeProfessional: boolean }
const RANK: Verdict[] = ['restricted','avoid','caution','notScreened','noMatch']
const low = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)

/** Compares one exercise with everything reported. Never claims an exercise is safe. */
export function screen(ex: Exercise, person: Pick<Person, 'injuries'|'restrictions'|'pausedExercises'>): Screening {
  const hits: { v: Verdict; reason: string; moves: string[] }[] = []
  let pro = false
  for (const r of person.restrictions) {
    const shared = ex.moves.filter(m => r.moves.includes(m))
    if (r.exerciseIds.includes(ex.id) || shared.length)
      hits.push({ v: 'restricted', moves: shared, reason: `Matches a clinician's restriction${shared.length ? `: ${low(MOVES[shared[0]])}` : ''}.` })
  }
  if (person.pausedExercises.includes(ex.id)) hits.push({ v: 'avoid', moves: [], reason: 'You reported pain on this exercise and it is paused.' })
  for (const i of person.injuries) {
    if (i.status !== 'ongoing') continue
    const shared = ex.moves.filter(m => i.moves.includes(m))
    const joint = JOINTS[i.region].toLowerCase()
    if (shared.length) {
      const avoid = i.pain >= RULES.pain.stop
      hits.push({ v: avoid ? 'avoid' : 'caution', moves: shared, reason: `Uses a movement you said hurts your ${joint} (${i.pain} out of 10): ${shared.map(m => low(MOVES[m])).join(', ')}.` })
      if (avoid && i.source === 'self') pro = true
    } else if ((ex.joints[i.region] ?? 0) >= RULES.highDemand)
      hits.push({ v: 'caution', moves: [], reason: `Puts high demand on your ${joint}, though not through a movement you reported as painful.` })
  }
  if (!ex.tagged && (person.injuries.some(i => i.status === 'ongoing') || person.restrictions.length))
    hits.push({ v: 'notScreened', moves: [], reason: 'This exercise has no movement details, so it was not checked against your injuries.' })
  if (!hits.length) return { verdict: 'noMatch', reasons: [], moves: [], seeProfessional: false }
  const verdict = RANK.find(v => hits.some(h => h.v === v))!
  return { verdict, reasons: hits.filter(h => h.v === verdict).map(h => h.reason), moves: [...new Set(hits.flatMap(h => h.moves))], seeProfessional: pro }
}
export const isUsable = (ex: Exercise, p: Person) => ex.tagged && hasEquipment(ex, p) && !['restricted','avoid'].includes(screen(ex, p).verdict)
export const hasEquipment = (ex: Exercise, p: Pick<Person, 'equipment'>) => ex.equipment.every(q => q === 'bodyweight' || p.equipment.includes(q))

/** Up to three swaps for the same muscle that avoid the movements in question. */
export function alternatives(ex: Exercise, all: Exercise[], person: Person, exclude: string[] = [], avoidMoves?: string[], max = 3): Exercise[] {
  const bad = avoidMoves ?? screen(ex, person).moves
  return all
    .filter(c => c.id !== ex.id && !exclude.includes(c.id) && c.primary === ex.primary && isUsable(c, person) && !c.moves.some(m => bad.includes(m)))
    .map(c => ({ c, s: (c.pattern === ex.pattern ? 3 : 0) + (c.cls === ex.cls ? 2 : c.cls !== 'I' && ex.cls !== 'I' ? 1.5 : 0) + (screen(c, person).verdict === 'noMatch' ? 4 : 0) + (c.equipment[0] === ex.equipment[0] ? 0.5 : 0) - (c.equipment.includes('bodyweight') ? 1 : 0) - c.level * 0.1 }))
    .sort((a, b) => b.s - a.s || a.c.id.localeCompare(b.c.id)).slice(0, max).map(x => x.c)
}
