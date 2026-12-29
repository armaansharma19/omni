import type { Experience, Goal, SessionLength } from './types'
/** Every tunable number in the training engine. Sources and reasoning: docs/SPEC.md. */
export const ENGINE_VERSION = '1.0.0'
export const RULES = {
  weeklySets: { beginner: [8, 6], intermediate: [12, 8], advanced: [16, 11] } as Record<Experience, [large: number, small: number]>,
  large: ['chest','lats','upperBack','quads','hamstrings','glutes'] as string[],
  helperCredit: 0.5,
  focusFactor: { '-1': 0.6, '0': 1, '1': 1.4 } as Record<string, number>,
  goalFactor: { hypertrophy: 1, both: 0.9, strength: 0.75 } as Record<Goal, number>,
  weeklyCap: 22, sessionMuscleCap: 10, sessionSetCap: 30, trimFloor: 4, minExercises: 2, historyCap: 1.2,
  /** How strongly each choice counts when time is short. */
  score: { focus: { '-1': 0.45, '0': 1, '1': 1.7 } as Record<string, number>, belowFloor: 1.35, helper: 0.8, staple: 1.35, favorite: 1.4, repeatPattern: 0.55, repeatMuscleIso: 0.8, usedThisCycle: 0.75, usedMainLift: 0.8, barbellForStrength: 1.15, barbellSquatForStrength: 1.4, unloaded: 0.4, bands: 0.5, caution: 0.5, someDemand: 0.85, oneSide: 0.85, twoHeavyBacks: 0.35, deadliftForGrowth: 0.65 },
  reps: {
    hypertrophy: { M: [6, 10], C: [8, 12], I: [10, 15] },
    strength: { M: [3, 5], C: [5, 8], I: [8, 12] },
    both: { M: [4, 6], C: [6, 10], I: [10, 15] },
  } as Record<Goal, Record<'M'|'C'|'I', [number, number]>>,
  bodyweightReps: [8, 20] as [number, number],
  rest: {
    hypertrophy: { M: 120, C: 120, I: 90 }, strength: { M: 180, C: 120, I: 90 }, both: { M: 180, C: 120, I: 90 },
  } as Record<Goal, Record<'M'|'C'|'I', number>>,
  supersetRest: 60, supersetUpTo: 40 as SessionLength,
  time: { warmup: 5, shortWarmup: 3, setup: 1, set: 40 / 60, singleSideSet: 70 / 60, rampFirst: 2 },
  rir: { start: 3, endGrowth: 1, endStrength: 2, beginnerFloor: 2, deload: 4, olderAge: 60 },
  deload: { sets: 0.5, load: 0.9 },
  // One rep is about 2.5% of a max, so slow but real progress (about 0.6% a session) needs five sessions to show.
  progression: { maxJump: 0.10, extraReps: 5, stallSessions: 5, stallGain: 0.01, stallGainAverage: 0.005, reset: 0.9, quietSessions: 2, e1rmMaxReps: 12 },
  recovery: { windowDays: 10, liftDrop: 0.03, lowRating: 2, shortReps: 2 },
  attendance: { weeks: 3, share: 0.7 },
  comeback: [
    { afterDays: 56, load: 0, sets: 1 }, { afterDays: 21, load: 0.85, sets: 0.75 }, { afterDays: 10, load: 0.95, sets: 1 },
  ],
  pain: { stop: 4, returnLoad: 0.5, returnDays: 14 },
  highDemand: 3,
}
