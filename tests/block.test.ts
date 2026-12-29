import 'fake-indexeddb/auto'
import { writeFileSync } from 'node:fs'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { activeProgram, decide, finishWorkout, position, saveProgram, startWorkout } from '../src/app/actions'
import { db, exportAll, live, localDate, save, SYNCED } from '../src/db/db'
import { generate } from '../src/engine/generator'
import { GYM, LIB, byId, config, person } from './helpers'

/** A pretend lifter trains one full block, 4 days a week, getting a little stronger each time they do a lift. */
describe('a full six-week block', () => {
  afterAll(() => { vi.useRealTimers() })
  it.each([['slow', 1.006], ['fast', 1.025]] as const)('runs start to finish for a %s-improving lifter, with only approved changes', async (pace, gain) => {
    for (const t of SYNCED) await db.table(t).clear()
    vi.useFakeTimers({ toFake: ['Date'] })
    const end = Date.parse('2026-12-28T18:00:00'), start = end - 39 * 864e5, p = person(), max = new Map<string, number>(), kinds: Record<string, number> = {}, bench: number[] = []
    vi.setSystemTime(start); await save(db.profiles, { id: 'profile', birthYear: 1994, units: 'kg', experience: 'intermediate', equipment: GYM, increments: p.increments, favorites: [], healthFlag: false }); await saveProgram(generate(config(), p, LIB))
    let sawDeload = false
    for (let d = 0; d < 42; d++) {
      const now = start + d * 864e5; vi.setSystemTime(now); const date = localDate()
      if (d % 7 !== 3) await save(db.body_metrics, { id: `weight-${date}`, date, kind: 'weight', value: +(78.6 + d * .02 + Math.sin(d * 1.7) * .5).toFixed(1) })
      if (d % 7 === 0) await save(db.body_metrics, { id: `bodyfat-${date}`, date, kind: 'bodyfat', value: 18 - d * .02, method: 'visual' })
      await save(db.daily_steps, { id: `steps-${date}`, date, count: Math.round(7600 + Math.sin(d * 2.1) * 2600) })
      if (![0, 1, 3, 4].includes(d % 7)) continue
      const row = (await activeProgram())!, pos = position(row); if (pos.finished) break
      const id = await startWorkout(pos.day, 4), w = (await db.workouts.get(id))!; let t = now
      for (const [i, it] of w.items.entries()) {
        const ex = byId(it.exerciseId), rx = it.rx!, m = (max.get(ex.id) ?? (ex.cls === 'M' ? 95 : ex.cls === 'C' ? 60 : 32)) * gain; max.set(ex.id, m)
        if (rx.deload) { sawDeload = true; expect(rx.sets).toBeLessThan(4) }
        const kg = it.targetKg || (ex.equipment.every(e => ['bodyweight', 'pullupbar', 'dipbars', 'bench', 'romanchair'].includes(e)) ? 0 : Math.round(m / (1 + (rx.repLow + 1 + rx.rir) / 30) / 2.5) * 2.5)
        if (ex.id.startsWith('Barbell_Bench')) bench.push(kg)
        for (let n = 1; n <= rx.sets; n++) { t += 2.6 * 6e4; vi.setSystemTime(t); const can = kg ? Math.floor(30 * (m / kg - 1) + 1e-6) : 14, reps = Math.max(1, Math.min(rx.repHigh, can - rx.rir)); await save(db.set_logs, { id: `${id}:${i}:${n}`, workoutId: id, exerciseId: ex.id, item: i, n, kg, reps, rir: Math.min(9, can - reps), warmup: 0, at: new Date().toISOString() }) }
      }
      const before = JSON.stringify((await activeProgram())!.program); await finishWorkout(id); expect(JSON.stringify((await activeProgram())!.program)).toBe(before)
      for (const r of live(await db.recommendations.toArray()).filter(x => x.status === 'pending')) { kinds[r.proposal.type] = (kinds[r.proposal.type] ?? 0) + 1; if (d < 38) await decide(r, true) }
    }
    const row = (await activeProgram())!; expect(position(row).finished).toBe(true); expect(row.done).toBe(24); expect(sawDeload).toBe(true)
    // Real progress, however slow, must never be called a stall or a recovery problem.
    for (const k of ['reset', 'range', 'swap', 'lighterWeek', 'comeback', 'fewerDays']) expect(kinds[k] ?? 0, `${pace}: ${k}`).toBe(0)
    for (let i = 1; i < bench.length - 1; i++) expect(bench[i] - bench[i - 1]).toBeLessThanOrEqual(2.5)
    if (pace === 'fast') { expect(kinds.load).toBeGreaterThan(5); expect(bench.at(-2)!).toBeGreaterThan(bench[0]) }
    if (process.env.OMNI_SAMPLE) writeFileSync(process.env.OMNI_SAMPLE, await exportAll())
  })
})
