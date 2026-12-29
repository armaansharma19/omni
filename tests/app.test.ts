import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { activeProgram, decide, finishWorkout, planItems, position, proposeInjurySwaps, reportPain, returnFromPain, saveProgram, seedAnchors, setsByMuscle, startWorkout, swapInWorkout, loadCtx, checkGap } from '../src/app/actions'
import { db, exportAll, importAll, live, patch, remove, save, SYNCED } from '../src/db/db'
import { syncWith } from '../src/db/sync'
import { generate } from '../src/engine/generator'
import { screen } from '../src/engine/injury'
import { byId, config, GYM, LIB, person } from './helpers'

const wipe = async () => { for (const t of [...SYNCED, 'meta']) await db.table(t).clear() }
const BENCH = 'Barbell_Bench_Press_-_Medium_Grip'
const setUp = async () => { const p = person(); await save(db.profiles, { id: 'profile', birthYear: 1994, units: 'kg', experience: 'intermediate', equipment: GYM, increments: p.increments, favorites: [], healthFlag: false }); await saveProgram(generate(config({ repScheme: 'static' }), p, LIB)) }
const log = async (w: string, exerciseId: string, item: number, n: number, kg: number, reps: number, rir = 3) => save(db.set_logs, { id: `${w}:${item}:${n}`, workoutId: w, exerciseId, item, n, kg, reps, rir, warmup: 0, at: new Date().toISOString() })
const first = async () => (await activeProgram())!.program.days[0]
beforeEach(async () => { await wipe(); await setUp() })

describe('from workout to proposal', () => {
  it('suggests 62.5 kg after 60 kg, changes nothing until approved, and uses it next time', async () => {
    await seedAnchors([{ exerciseId: BENCH, kg: 60, reps: 6, rir: 3 }])
    const id = await startWorkout(await first(), 4), w = (await db.workouts.get(id))!, i = w.items.findIndex(x => x.exerciseId === BENCH)
    expect(w.items[i].targetKg).toBe(60)
    for (let n = 1; n <= w.items[i].rx!.sets; n++) await log(id, BENCH, i, n, 60, w.items[i].rx!.repHigh)
    await finishWorkout(id)
    const rec = live(await db.recommendations.toArray())[0]
    expect(rec.proposal).toMatchObject({ type: 'load', fromKg: 60, toKg: 62.5 }); expect((await db.exercise_states.get(BENCH))!.anchor!.kg).toBe(60)
    await decide(rec, true)
    const row = (await activeProgram())!; expect(row.done).toBe(1); expect(position(row).session).toBe(2)
    expect((await planItems(row, row.program.days[0], await loadCtx())).find(x => x.exerciseId === BENCH)!.targetKg).toBe(62.5)
  })
  it('rejecting keeps the weight', async () => {
    await save(db.recommendations, { id: 'r', status: 'pending', createdAt: '2026-01-01', exerciseId: BENCH, proposal: { type: 'load', exerciseId: BENCH, fromKg: 60, toKg: 62.5, reps: 6, rir: 3, reason: '' } })
    await decide((await db.recommendations.get('r'))!, false); expect(await db.exercise_states.get(BENCH)).toBeUndefined(); expect((await db.recommendations.get('r'))!.status).toBe('rejected')
  })
  it('finishing twice, or with nothing logged, does not move the program twice', async () => {
    const a = await startWorkout(await first(), undefined); await finishWorkout(a); expect((await activeProgram())!.done).toBe(0); expect((await db.workouts.get(a))!.deleted).toBe(1)
    const b = await startWorkout(await first(), undefined); await log(b, BENCH, 0, 1, 50, 8); await finishWorkout(b); await finishWorkout(b); expect((await activeProgram())!.done).toBe(1)
  })
  it('offers an eased return after a long break, once', async () => {
    const at = new Date(Date.now() - 25 * 864e5).toISOString()
    await save(db.workouts, { name: 'Old', startedAt: at, endedAt: at, items: [] }); await checkGap(); await checkGap()
    const recs = live(await db.recommendations.toArray()); expect(recs).toHaveLength(1); expect(recs[0].proposal).toMatchObject({ type: 'comeback', loadFactor: .85 })
    await decide(recs[0], true); const row = (await activeProgram())!, ctx = await loadCtx(), items = await planItems(row, row.program.days[0], ctx)
    expect(items.reduce((s, i) => s + i.rx!.sets, 0)).toBeLessThan(row.program.days[0].exercises.reduce((s, e) => s + e.sets, 0))
  })
  it('swapping mid-exercise keeps the sets already logged', async () => {
    const id = await startWorkout(await first(), undefined); await log(id, BENCH, 0, 1, 60, 8); await swapInWorkout(id, 0, byId('Dumbbell_Bench_Press'))
    const w = (await db.workouts.get(id))!; expect(w.items[0]).toMatchObject({ exerciseId: BENCH, rx: { sets: 1 } }); expect(w.items.at(-1)).toMatchObject({ exerciseId: 'Dumbbell_Bench_Press', rx: { sets: 3 } })
    expect((await activeProgram())!.program.days[0].exercises[0].exerciseId).toBe(BENCH)
  })
  it('counts a set fully for the main muscle and half for helpers', () => expect(setsByMuscle([{ exerciseId: BENCH }, { exerciseId: BENCH }], new Map(LIB.map(e => [e.id, e])))).toMatchObject({ chest: 2, triceps: 1 }))
})
describe('injuries', () => {
  it('pain pauses an exercise and proposes a swap, without changing the program', async () => {
    const before = JSON.stringify((await activeProgram())!.program); await reportPain(undefined, BENCH, 'shoulder', 6, false)
    expect(JSON.stringify((await activeProgram())!.program)).toBe(before)
    const ctx = await loadCtx(), rec = live(await db.recommendations.toArray())[0]; expect(screen(byId(BENCH), ctx.person).verdict).toBe('avoid'); expect(rec.proposal.type).toBe('swap')
    await proposeInjurySwaps(); expect(live(await db.recommendations.toArray())).toHaveLength(1)
    await seedAnchors([{ exerciseId: BENCH, kg: 60, reps: 6, rir: 3 }]); await returnFromPain(BENCH)
    expect((await db.exercise_states.get(BENCH))!.anchor!.kg).toBe(30); expect((await loadCtx()).person.pausedExercises).toEqual([])
  })
  it('a clinician restriction outlives everything but its own removal', async () => {
    const id = await save(db.restrictions, { moves: ['press'], exerciseIds: [], note: '' }); expect(screen(byId(BENCH), (await loadCtx()).person).verdict).toBe('restricted')
    await remove(db.restrictions, id); expect(screen(byId(BENCH), (await loadCtx()).person).verdict).toBe('noMatch')
  })
})
/** Stands in for the cloud: keeps the newest row and stamps the arrival order, as schema.sql does. */
function fakeCloud() {
  const rows = new Map<string, Record<string, unknown> & { id: string; updated_at: string; server_at: string }>(); let clock = Date.parse('2026-01-01'), fail = false
  const from = (t: string) => ({
    upsert: async (list: { user_id: string; id: string; updated_at: string }[]) => { if (fail) return { error: { message: 'no network' } }; for (const r of list) { const k = `${t}|${r.user_id}|${r.id}`, old = rows.get(k); if (!old || old.updated_at <= r.updated_at) rows.set(k, { ...structuredClone(r), server_at: new Date(clock += 1000).toISOString() }) } return { error: null } },
    select: () => { let since = ''; const q = { gte: (_: string, v: string) => { since = v; return q }, order: () => q, range: async (a: number, b: number) => ({ error: null, data: [...rows].filter(([k, r]) => k.startsWith(t + '|') && r.server_at >= since).map(x => structuredClone(x[1])).sort((x, y) => x.server_at.localeCompare(y.server_at)).slice(a, b + 1) }) }; return q },
  })
  return { client: { from } as never, rows, offline: (v: boolean) => { fail = v } }
}
const snapshot = async () => Object.fromEntries(await Promise.all([...SYNCED, 'meta'].map(async t => [t, await db.table(t).toArray()] as const)))
const restore = async (s: Record<string, unknown[]>) => { for (const t of Object.keys(s)) { await db.table(t).clear(); await db.table(t).bulkPut(s[t]) } }
describe('sync and backup', () => {
  it('a workout logged offline on one phone appears on another, and deletions follow', async () => {
    const c = fakeCloud(), id = await startWorkout(await first(), 3); for (let n = 1; n <= 620; n++) await log(id, BENCH, 0, n, 60, 8)
    c.offline(true); await expect(syncWith(c.client, 'me')).rejects.toThrow('no network'); expect(await db.set_logs.where('dirty').equals(1).count()).toBe(620)
    c.offline(false); await syncWith(c.client, 'me'); expect(await db.set_logs.where('dirty').equals(1).count()).toBe(0)
    const phoneA = await snapshot(); await wipe(); await syncWith(c.client, 'me')
    expect(await db.set_logs.count()).toBe(620); expect((await activeProgram())!.program.days).toHaveLength(4); expect((await db.workouts.get(id))!.recovery).toBe(3)
    await remove(db.set_logs, `${id}:0:1`); await syncWith(c.client, 'me'); await restore(phoneA); await syncWith(c.client, 'me'); expect((await db.set_logs.get(`${id}:0:1`))!.deleted).toBe(1)
  })
  it('the latest change wins on both phones', async () => {
    const c = fakeCloud(); await save(db.body_metrics, { id: 'm', date: '2026-01-01', kind: 'weight', value: 80 }); await syncWith(c.client, 'me'); const a = await snapshot()
    await new Promise(r => setTimeout(r, 5)); await patch(db.body_metrics, 'm', { value: 81 }); const older = await snapshot(); await restore(a); await new Promise(r => setTimeout(r, 5)); await patch(db.body_metrics, 'm', { value: 82 }); await syncWith(c.client, 'me')
    await restore(older); await syncWith(c.client, 'me'); expect((await db.body_metrics.get('m'))!.value).toBe(82)
  })
  it('exports and imports everything, and refuses other files', async () => {
    const id = await startWorkout(await first(), 3); await log(id, BENCH, 0, 1, 60, 8); const file = await exportAll(); await wipe()
    expect(await importAll(file)).toBeGreaterThan(3); expect((await db.set_logs.toArray())[0].kg).toBe(60); expect(await importAll(file)).toBe(0)
    await expect(importAll('{"a":1}')).rejects.toThrow("isn't an Omni export"); await expect(importAll('nope')).rejects.toThrow("isn't an Omni export")
  })
})
