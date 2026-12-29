import { describe, expect, it } from 'vitest'
import { bestE1rm, nextAnchor, reviewAttendance, reviewExercise, reviewGap, reviewRecovery, targetLoad } from '../src/engine/progression'
import { prescribe } from '../src/engine/generator'
import { alternatives, screen } from '../src/engine/injury'
import type { Injury, Performance, ProgramExercise } from '../src/engine/types'
import { LIB, byId, config, person } from './helpers'
const bench = byId('Barbell_Bench_Press_-_Medium_Grip')
const pe: ProgramExercise = { id: 'd1e1', exerciseId: bench.id, sets: 3, repLow: 8, repHigh: 12, restSec: 120, reason: '' }
const rx = { sets: 3, repLow: 8, repHigh: 12, rir: 2, loadFactor: 1, deload: false }
const perf = (day: number, kg: number, reps: number[], rir = 2, extra: Partial<Performance> = {}, id = bench.id): Performance => {
  const date = new Date(Date.UTC(2026, 0, day)).toISOString()
  return { workoutId: 'w' + day, date, planned: rx, sets: reps.map(r => ({ exerciseId: id, kg, reps: r, rir, warmup: false, at: date })), ...extra }
}
const base = { ex: bench, pe, config: config({ repScheme: 'static' }), increments: person().increments, pastProposals: [], library: LIB, person: person(), inProgram: [bench.id], anchor: { kg: 60, reps: 8, rir: 2 } }

describe('progression', () => {
  it('60 kg for 12, 12, 12 proposes 62.5 kg from 8 reps', () => {
    const p = reviewExercise({ ...base, history: [perf(1, 60, [12, 12, 12])] })
    expect(p).toMatchObject({ type: 'load', fromKg: 60, toKg: 62.5, reps: 8 })
  })
  it('does nothing just because time passed, or when a set fell short, or effort was too high', () => {
    expect(reviewExercise({ ...base, history: [perf(1, 60, [8, 8, 8]), perf(8, 60, [9, 8, 8])] })).toBeUndefined()
    expect(reviewExercise({ ...base, history: [perf(1, 60, [12, 12, 11])] })).toBeUndefined()
    expect(reviewExercise({ ...base, history: [perf(1, 60, [12, 12, 12], 0)] })).toBeUndefined()
    expect(reviewExercise({ ...base, history: [perf(1, 60, [12, 12])] })).toBeUndefined()
  })
  it('never proposes after pain', () => expect(reviewExercise({ ...base, history: [perf(1, 60, [12, 12, 12], 2, { pain: 2 })] })).toBeUndefined())
  it('stays quiet for two sessions after a rejection', () => {
    const past = [{ type: 'load' as const, status: 'rejected' as const, at: new Date(Date.UTC(2026, 0, 2)).toISOString() }]
    expect(reviewExercise({ ...base, pastProposals: past, history: [perf(1, 60, [12,12,12]), perf(4, 60, [12,12,12])] })).toBeUndefined()
    expect(reviewExercise({ ...base, pastProposals: past, history: [perf(1, 60, [12,12,12]), perf(4, 60, [12,12,12]), perf(8, 60, [12,12,12])] })?.type).toBe('load')
  })
  it('asks for more reps first when the jump is over 10%', () => {
    const ex = byId('Side_Lateral_Raise')
    const p = reviewExercise({ ...base, ex, pe: { ...pe, exerciseId: ex.id }, anchor: { kg: 8, reps: 8, rir: 2 }, history: [perf(1, 8, [12,12,12], 2, {}, ex.id)] })
    expect(p).toMatchObject({ type: 'reps', toHigh: 17 })
  })
  it('offers reset, then a new range, then a swap for a stall', () => {
    const history = [1, 4, 8, 12, 15, 18].map(d => perf(d, 60, [9, 9, 8]))
    expect(reviewExercise({ ...base, history: history.slice(1) })).toBeUndefined()
    // One more rep on a later set is progress, even when the best set hasn't moved.
    expect(reviewExercise({ ...base, history: [...history.slice(0, 5), perf(18, 60, [9, 9, 9])] })).toBeUndefined()
    expect(reviewExercise({ ...base, history })).toMatchObject({ type: 'reset', toKg: 52.5 })
    const at = '2025-12-01T00:00:00Z', ok = (type: 'reset'|'range') => ({ type, status: 'approved' as const, at })
    expect(reviewExercise({ ...base, history, pastProposals: [ok('reset')] })?.type).toBe('range')
    expect(reviewExercise({ ...base, history, pastProposals: [ok('reset'), ok('range')] })?.type).toBe('swap')
    expect(reviewExercise({ ...base, history, weeklySets: 4, weeklyTarget: 12 })?.type).toBe('addSet')
  })
  it('keeps an approved static weight steady and follows a weight the lifter chose', () => {
    const c = config({ repScheme: 'static' }), a = { kg: 60, reps: 8, rir: 3 }
    for (let w = 1; w <= 5; w++) expect(targetLoad(a, prescribe(pe, w, c, 30, 'M'), c, bench, person().increments)).toBe(60)
    expect(targetLoad(a, prescribe(pe, 6, c, 30, 'M'), c, bench, person().increments)).toBe(52.5)
    expect(nextAnchor(a, perf(1, 65, [8, 8, 8]), 60)?.kg).toBe(65)
    expect(nextAnchor(a, perf(1, 60, [8, 8, 8]), 60)).toBe(a)
  })
  it('undulating loads swing with reps and do not drift', () => {
    const c = config({ repScheme: 'undulating' }); let a = { kg: 60, reps: 8, rir: 3 }
    const loads = [1,2,3,4,5].map(w => { const r = prescribe(pe, w, c, 30, 'M'), kg = targetLoad(a, r, c, bench, person().increments)!; a = nextAnchor(a, { ...perf(w, kg, [8,8,8]), planned: r }, kg)!; return kg })
    expect(loads[0]).toBeGreaterThan(loads[1]); expect(loads[2]).toBeGreaterThanOrEqual(loads[0])
  })
  it('estimates a max from reps plus reps left', () => expect(bestE1rm(perf(1, 60, [8]).sets)).toBeCloseTo(80))
})
describe('recovery, attendance and breaks', () => {
  it('needs two signs before a lighter week', () => {
    const lift = [perf(1, 60, [10,10,10]), perf(4, 60, [10,10,10]), perf(8, 60, [6,6,6]), perf(12, 60, [6,5,5])], today = '2026-01-13T00:00:00.000Z'
    const low = [{ date: '2026-01-08T00:00:00.000Z', value: 2 }, { date: '2026-01-12T00:00:00.000Z', value: 1 }]
    expect(reviewRecovery({ today, ratings: low, mainLifts: [lift] })?.type).toBe('lighterWeek')
    expect(reviewRecovery({ today, ratings: low, mainLifts: [] })).toBeUndefined()
    expect(reviewRecovery({ today, ratings: [], mainLifts: [[perf(8, 60, [10,10,10]), perf(10, 60, [10,10,10]), perf(12, 60, [11,10,10])]] })).toBeUndefined()
  })
  it('suggests fewer days under 70% attendance', () => { expect(reviewAttendance(6, 12, 4)).toMatchObject({ toDays: 2 }); expect(reviewAttendance(9, 12, 4)).toBeUndefined() })
  it('handles gaps by length', () => {
    const g = (d: number) => reviewGap(new Date(Date.UTC(2026, 0, 1)).toISOString(), new Date(Date.UTC(2026, 0, 1 + d)).toISOString())
    expect(g(10)).toBeUndefined(); expect(g(15)).toMatchObject({ loadFactor: 0.95 }); expect(g(30)).toMatchObject({ loadFactor: 0.85, setFactor: 0.75 }); expect(g(70)).toMatchObject({ loadFactor: 0 })
  })
})
describe('injury screening', () => {
  const inj = (o: Partial<Injury> = {}): Injury => ({ id: 'i', region: 'shoulder', side: 'right', status: 'ongoing', pain: 5, moves: ['overhead'], source: 'self', startedOn: '2026-01-01', ...o })
  const v = (id: string, p = person({ injuries: [inj()] })) => screen(byId(id), p).verdict
  it('matches the shoulder example in the spec', () => {
    expect(v('Barbell_Shoulder_Press')).toBe('avoid'); expect(v('Side_Lateral_Raise')).toBe('caution')
    expect(v('Barbell_Bench_Press_-_Medium_Grip')).toBe('caution'); expect(v('Dumbbell_Bicep_Curl')).toBe('noMatch')
  })
  it('mild pain is a caution, recovered is not flagged, clinician rules win', () => {
    expect(v('Barbell_Shoulder_Press', person({ injuries: [inj({ pain: 2 })] }))).toBe('caution')
    expect(v('Barbell_Shoulder_Press', person({ injuries: [inj({ status: 'recovered' })] }))).toBe('noMatch')
    expect(v('Barbell_Shoulder_Press', person({ injuries: [inj({ status: 'recovered' })], restrictions: [{ id: 'r', moves: ['overhead'], exerciseIds: [], note: '' }] }))).toBe('restricted')
  })
  it('joint involvement alone never removes an exercise', () => { const p = person({ injuries: [inj({ moves: [], pain: 10 })] }); for (const e of LIB) expect(['avoid','restricted']).not.toContain(screen(e, p).verdict) })
  it('says when an exercise could not be checked', () => expect(screen(LIB.find(e => !e.tagged)!, person({ injuries: [inj()] })).verdict).toBe('notScreened'))
  it('offers same-muscle swaps without the painful movement', () => {
    const alts = alternatives(byId('Barbell_Shoulder_Press'), LIB, person({ injuries: [inj()] }))
    expect(alts.length).toBeGreaterThan(0); for (const a of alts) { expect(a.primary).toBe('frontDelts'); expect(a.moves).not.toContain('overhead') }
  })
  it('never calls anything safe', () => { const p = person({ injuries: [inj()] }); for (const e of LIB) for (const r of screen(e, p).reasons) expect(r.toLowerCase()).not.toMatch(/\bsafe\b/) })
})
