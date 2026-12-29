import { describe, expect, it } from 'vitest'
import { RULES } from '../src/engine/config'
import { countedSets, estimateMinutes, generate } from '../src/engine/generator'
import { TARGET_MUSCLES } from '../src/engine/types'
import type { Equipment, Goal, SessionLength, Split } from '../src/engine/types'
import { GYM, LIB, config, person } from './helpers'
const lib = new Map(LIB.map(e => [e.id, e]))
const setups: Record<string, Equipment[]> = { gym: GYM, home: ['dumbbell','bench'], bodyweight: [] }
export const matrix = (name: string) => describe('every combination, ' + name, () => {
  it.each(['hypertrophy','strength','both'] as Goal[])('%s', goal => {
    const p = person({ equipment: setups[name] })
    for (const experience of ['beginner','intermediate','advanced'] as const) for (let d = 1; d <= 6; d++) for (const len of [20,40,60,90,120] as SessionLength[])
      for (const split of ['none','full','upperLower','pphs','pplAccessories'] as Split[]) {
        const c = config({ goal, experience, daysPerWeek: d, sessionLength: len, split }), prog = generate(c, p, LIB), key = `${name} ${goal} ${experience} ${d}d ${len}m ${split}`
        for (const day of prog.days) {
          const list = day.exercises.map(e => ({ ex: lib.get(e.exerciseId)!, sets: e.sets, restSec: e.restSec }))
          expect(estimateMinutes(list, len <= 40), key).toBeLessThanOrEqual(len)
          expect(list.reduce((s, x) => s + x.sets, 0), key).toBeLessThanOrEqual(RULES.sessionSetCap)
          expect(new Set(list.map(x => x.ex.id)).size, key).toBe(list.length)
          // Every day must have real work in it, and use the time it was given.
          expect(list.length, key + day.name).toBeGreaterThanOrEqual(len <= 20 ? 1 : 2)
          for (const { ex } of list) expect(ex.equipment.every(q => q === 'bodyweight' || p.equipment.includes(q)), key + ex.id).toBe(true)
        }
        const got = countedSets(prog.days, lib, d / prog.days.length)
        for (const m of TARGET_MUSCLES) expect(got[m] ?? 0, `${key} ${m}`).toBeLessThanOrEqual(RULES.weeklyCap + 4)
      }
  }, 60000)
})
