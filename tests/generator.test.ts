import { describe, expect, it } from 'vitest'
import { RULES } from '../src/engine/config'
import { check, countedSets, estimateMinutes, generate, prescribe } from '../src/engine/generator'
import { screen } from '../src/engine/injury'
import { TARGET_MUSCLES } from '../src/engine/types'

import { LIB, byId, config, person } from './helpers'
const lib = new Map(LIB.map(e => [e.id, e]))

describe('exercise library', () => {
  const tagged = LIB.filter(e => e.tagged)
  it('has at least 150 fully tagged lifts', () => {
    expect(tagged.length).toBeGreaterThanOrEqual(150)
    for (const e of tagged) { expect(e.moves.length, e.id).toBeGreaterThan(0); expect(Object.keys(e.joints).length, e.id).toBeGreaterThan(0); expect(e.instructions.length, e.id).toBeGreaterThan(0) }
    expect(new Set(tagged.map(e => e.name)).size).toBe(tagged.length)
  })
  it('covers every target muscle in a full gym', () => { for (const m of TARGET_MUSCLES) expect(tagged.filter(e => e.primary === m).length, m).toBeGreaterThanOrEqual(3) })
})

const minutesOf = (d: { exercises: { exerciseId: string; sets: number; restSec: number }[] }, short = false) => estimateMinutes(d.exercises.map(e => ({ ex: lib.get(e.exerciseId)!, sets: e.sets, restSec: e.restSec })), short)
describe('generator', () => {
  it('uses the time it is given while targets are still unmet', () => {
    for (const goal of ['hypertrophy','strength'] as const) for (const daysPerWeek of [2, 3]) for (const day of generate(config({ goal, daysPerWeek, experience: 'advanced' }), person(), LIB).days) expect(minutesOf(day), `${goal} ${daysPerWeek} ${day.name}`).toBeGreaterThanOrEqual(50)
  })
  it('strength plans squat, press, pull and hinge with enough work each week', () => {
    for (const d of [2, 3, 4]) { const prog = generate(config({ goal: 'strength', daysPerWeek: d }), person(), LIB)
      for (const pat of ['squat','hinge','hpush','hpull']) expect(prog.days.flatMap(x => x.exercises).filter(e => byId(e.exerciseId).pattern === pat).reduce((s, e) => s + e.sets, 0), `${d}d ${pat}`).toBeGreaterThanOrEqual(3) }
  })
  it('protects high-focus muscles and cuts low-focus ones when time is short', () => {
    const got = countedSets(generate(config({ daysPerWeek: 2, focus: { chest: 1, lats: 1, calves: -1, abs: -1 } }), person(), LIB).days, lib)
    const share = (m: string, t: number) => (got[m] ?? 0) / t
    expect(Math.min(share('chest', 16.8), share('lats', 16.8))).toBeGreaterThan(Math.max(share('calves', 8), share('abs', 8)))
  })
  it('does not stack two lifts with high lower-back demand in one session when it can avoid it', () => {
    for (const day of generate(config({ goal: 'strength' }), person(), LIB).days) expect(day.exercises.filter(e => (byId(e.exerciseId).joints.lowBack ?? 0) >= 3).length).toBeLessThanOrEqual(1)
  })
  it('is deterministic', () => expect(generate(config(), person(), LIB)).toEqual(generate(config(), person(), LIB)))
  it('gives priority muscles more and low-focus muscles less', () => {
    const base = countedSets(generate(config({ sessionLength: 90 }), person(), LIB).days, lib)
    const pri = countedSets(generate(config({ sessionLength: 90, focus: { chest: 1, biceps: 1, triceps: -1 } }), person(), LIB).days, lib)
    expect(pri.chest).toBeGreaterThan(base.chest); expect(pri.biceps).toBeGreaterThan(base.biceps); expect(pri.triceps).toBeLessThan(base.triceps)
  })
  it('hits full targets when time allows, and says so when it does not', () => {
    const roomy = generate(config({ sessionLength: 90 }), person(), LIB), got = countedSets(roomy.days, lib)
    for (const m of TARGET_MUSCLES) expect(got[m], m).toBeGreaterThanOrEqual((RULES.large.includes(m) ? 12 : 8) * 0.75)
    expect(generate(config({ daysPerWeek: 2, sessionLength: 40 }), person(), LIB).notices.some(n => n.text.includes("don't fit"))).toBe(true)
  })
  it('never selects restricted or painful movements', () => {
    const p = person({ injuries: [{ id: 'i', region: 'shoulder', side: 'left', status: 'ongoing', pain: 6, moves: ['overhead'], source: 'self', startedOn: '2026-01-01' }], restrictions: [{ id: 'r', moves: ['spineload'], exerciseIds: ['Leg_Press'], note: '' }] })
    for (const goal of ['hypertrophy','strength'] as const) for (const day of generate(config({ goal, sessionLength: 90 }), p, LIB).days) for (const e of day.exercises)
      expect(['restricted','avoid']).not.toContain(screen(byId(e.exerciseId), p).verdict)
  })
  it('warns after an edit adds a painful exercise', () => {
    const p = person({ injuries: [{ id: 'i', region: 'shoulder', side: 'left', status: 'ongoing', pain: 6, moves: ['overhead'], source: 'self', startedOn: '2026-01-01' }] })
    const prog = generate(config(), p, LIB); prog.days[0].exercises.push({ ...prog.days[0].exercises[0], id: 'x', exerciseId: 'Barbell_Shoulder_Press' })
    expect(check(prog, p, LIB).some(n => n.text.startsWith('Seated Barbell Shoulder Press'))).toBe(true)
  })
})
describe('weekly targets', () => {
  const pe = { id: 'a', exerciseId: 'x', sets: 4, repLow: 6, repHigh: 12, restSec: 90, reason: '' }
  it('static holds, linear falls, reverse climbs, undulating alternates', () => {
    const lows = (repScheme: 'static'|'linear'|'reverse'|'undulating') => [1,2,3,4,5].map(w => prescribe(pe, w, config({ repScheme }), 30).repLow)
    expect(new Set(lows('static')).size).toBe(1)
    const lin = lows('linear'); expect(lin[0]).toBeGreaterThan(lin[4]); expect([...lin].sort((a, b) => b - a)).toEqual(lin)
    const rev = lows('reverse'); expect(rev[4]).toBeGreaterThan(rev[0])
    const u = lows('undulating'); expect(u[0]).toBeLessThan(u[1]); expect(u[0]).toBe(u[2])
  })
  it('deload halves sets, trims load and backs off effort', () => expect(prescribe(pe, 6, config(), 30)).toMatchObject({ sets: 2, rir: 4, loadFactor: 0.9, deload: true }))
  it('keeps beginners and older lifters further from failure', () => {
    expect(prescribe(pe, 5, config({ experience: 'beginner' }), 30).rir).toBe(2); expect(prescribe(pe, 5, config(), 65).rir).toBe(2); expect(prescribe(pe, 5, config(), 30).rir).toBe(1)
  })
})
