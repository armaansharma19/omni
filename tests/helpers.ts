import raw from '../src/data/library.json'
import type { Config, Equipment, Exercise, Person } from '../src/engine/types'
export const LIB = raw as unknown as Exercise[]
export const byId = (id: string) => LIB.find(e => e.id === id)!
export const GYM: Equipment[] = ['barbell','bench','dumbbell','cable','machine','smith','ezbar','kettlebell','pullupbar','dipbars','bands','trapbar','romanchair','abwheel']
export const person = (o: Partial<Person> = {}): Person => ({ age: 30, equipment: GYM, increments: { barbellUpper: 2.5, barbellLower: 5, dumbbell: 2, machine: 5 }, favorites: [], injuries: [], restrictions: [], pausedExercises: [], ...o })
export const config = (o: Partial<Config> = {}): Config => ({ goal: 'hypertrophy', experience: 'intermediate', daysPerWeek: 4, sessionLength: 60, split: 'none', repScheme: 'none', deload: true, weeks: 6, focus: {}, ...o })
