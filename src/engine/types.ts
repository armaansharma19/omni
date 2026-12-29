export const TARGET_MUSCLES = ['chest','lats','upperBack','quads','hamstrings','glutes','sideDelts','rearDelts','biceps','triceps','calves','abs'] as const
export const TRACKED_ONLY = ['frontDelts','traps','forearms','lowerBack','adductors','abductors'] as const
export type TargetMuscle = (typeof TARGET_MUSCLES)[number]
export type Muscle = TargetMuscle | (typeof TRACKED_ONLY)[number] | 'shoulders' | 'neck'
export type Joint = 'shoulder'|'elbow'|'wrist'|'lowBack'|'hip'|'knee'|'ankle'|'neck'
export type Pattern = 'squat'|'hinge'|'lunge'|'hpush'|'vpush'|'hpull'|'vpull'|'iso'
export type Experience = 'beginner'|'intermediate'|'advanced'
export type Goal = 'hypertrophy'|'strength'|'both'
export type Split = 'none'|'full'|'upperLower'|'pphs'|'pplAccessories'
export type RepScheme = 'none'|'static'|'linear'|'reverse'|'undulating'
export type SessionLength = 20|40|60|90|120
export type Focus = -1|0|1
export type Equipment = 'barbell'|'bench'|'dumbbell'|'cable'|'machine'|'smith'|'ezbar'|'kettlebell'|'pullupbar'|'dipbars'|'bands'|'trapbar'|'romanchair'|'abwheel'|'bodyweight'|'other'

export interface Exercise {
  id: string; name: string; tagged: boolean; staple?: boolean; pattern: Pattern; cls: 'M'|'C'|'I'
  primary: Muscle; secondary: Muscle[]; equipment: Equipment[]
  joints: Partial<Record<Joint, number>>; moves: string[]; level: number
  instructions: string[]; custom?: boolean
}
export interface Increments { barbellUpper: number; barbellLower: number; dumbbell: number; machine: number }
export interface Config {
  goal: Goal; experience: Experience; daysPerWeek: number; sessionLength: SessionLength
  split: Split; repScheme: RepScheme; deload: boolean; weeks: number
  focus: Partial<Record<TargetMuscle, Focus>>
}
export interface Person {
  age: number; equipment: Equipment[]; increments: Increments; favorites: string[]
  injuries: Injury[]; restrictions: Restriction[]; pausedExercises: string[]
  recentWeeklySets?: Partial<Record<Muscle, number>>
}
export interface Injury {
  id: string; region: Joint; side: 'left'|'right'|'both'; status: 'ongoing'|'recovered'
  pain: number; moves: string[]; source: 'self'|'clinician'; startedOn: string; note?: string
}
export interface Restriction { id: string; moves: string[]; exerciseIds: string[]; note: string }

export interface ProgramExercise {
  id: string; exerciseId: string; sets: number; repLow: number; repHigh: number
  restSec: number; superset?: string; reason: string
}
export interface ProgramDay { id: string; name: string; exercises: ProgramExercise[] }
export interface Notice { level: 'info'|'warn'; text: string }
export interface Program {
  name: string; engineVersion: string; config: Config; weeks: number
  days: ProgramDay[]; notices: Notice[]; origin: 'generated'|'manual'
}
export interface Prescription { sets: number; repLow: number; repHigh: number; rir: number; loadFactor: number; deload: boolean }
/** The approved working weight for an exercise, and the target it was approved at. */
export interface Anchor { kg: number; reps: number; rir: number }
export interface LoggedSet { exerciseId: string; kg: number; reps: number; rir?: number; warmup: boolean; at: string }
/** One exercise as performed in one workout. */
export interface Performance { workoutId: string; date: string; sets: LoggedSet[]; planned?: Prescription; pain?: number }

export type Proposal =
  | { type: 'load'; exerciseId: string; fromKg: number; toKg: number; reps: number; rir: number; reason: string }
  | { type: 'reps'; exerciseId: string; fromHigh: number; toHigh: number; reason: string }
  | { type: 'reset'; exerciseId: string; fromKg: number; toKg: number; reps: number; rir: number; reason: string }
  | { type: 'range'; exerciseId: string; toLow: number; toHigh: number; reason: string }
  | { type: 'swap'; exerciseId: string; toExerciseId: string; reason: string }
  | { type: 'addSet'; exerciseId: string; fromSets: number; toSets: number; reason: string }
  | { type: 'lighterWeek'; reason: string }
  | { type: 'fewerDays'; toDays: number; reason: string }
  | { type: 'comeback'; loadFactor: number; setFactor: number; reason: string }
