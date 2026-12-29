// Builds src/data/library.json from Free Exercise DB (public-domain text) plus our own tags.
// Photos in the source are NOT cleared for reuse, so they are deliberately dropped.
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
const SRC = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json'
const local = process.argv[2]
const raw = local && existsSync(local) ? JSON.parse(readFileSync(local, 'utf8')) : await (await fetch(SRC)).json()
const M = { ch:'chest', fd:'frontDelts', sd:'sideDelts', rd:'rearDelts', la:'lats', ub:'upperBack', bi:'biceps', tr:'triceps', qu:'quads', ha:'hamstrings', gl:'glutes', ca:'calves', ab:'abs', tp:'traps', fo:'forearms', lb:'lowerBack', ad:'adductors', av:'abductors' }
const J = ['shoulder','elbow','wrist','lowBack','hip','knee','ankle','neck']
const SRC_MUSCLE = { abdominals:'abs', hamstrings:'hamstrings', adductors:'adductors', quadriceps:'quads', biceps:'biceps', shoulders:'shoulders', chest:'chest', 'middle back':'upperBack', calves:'calves', glutes:'glutes', 'lower back':'lowerBack', lats:'lats', triceps:'triceps', traps:'traps', forearms:'forearms', neck:'neck', abductors:'abductors' }
const SRC_EQUIP = { 'body only':'bodyweight', machine:'machine', other:'other', 'foam roll':'other', kettlebells:'kettlebell', dumbbell:'dumbbell', cable:'cable', barbell:'barbell', bands:'bands', 'medicine ball':'other', 'exercise ball':'other', 'e-z curl bar':'ezbar' }
const tags = new Map()
for (const line of readFileSync(new URL('./tags.txt', import.meta.url), 'utf8').split('\n')) {
  if (!line.trim() || line.startsWith('#')) continue
  const [id, name, pattern, cls, p, s, eq, joints, tg, level] = line.split(';')
  if (tags.has(id)) throw new Error('Duplicate tag row: ' + id)
  if (!M[p] || joints?.length !== 8 || !level) throw new Error('Bad tag row: ' + line)
  const sec = s ? s.split(',').map(x => { if (!M[x]) throw new Error('Bad muscle ' + x + ' in ' + id); return M[x] }) : []
  tags.set(id, { name, pattern, cls, primary: M[p], secondary: sec, equipment: eq.split('+'),
    joints: Object.fromEntries(J.map((j, i) => [j, +joints[i]]).filter(([, v]) => v)), moves: tg.split(',').filter(Boolean), level: +level })
}
const staples = new Set(readFileSync(new URL('./staples.txt', import.meta.url), 'utf8').split(/\s+/).filter(Boolean))
for (const id of staples) if (!tags.has(id)) throw new Error('Staple is not tagged: ' + id)
const ids = new Set(raw.map(x => x.id))
for (const id of tags.keys()) if (!ids.has(id)) throw new Error('Tagged exercise not in source: ' + id)
const out = raw.map(x => {
  const t = tags.get(x.id)
  const base = { id: x.id, instructions: x.instructions }
  if (t) return { ...base, tagged: true, staple: staples.has(x.id), ...t }
  return { ...base, tagged: false, name: x.name, pattern: 'iso', cls: x.mechanic === 'compound' ? 'C' : 'I',
    primary: SRC_MUSCLE[x.primaryMuscles[0]], secondary: x.secondaryMuscles.map(m => SRC_MUSCLE[m]),
    equipment: [SRC_EQUIP[x.equipment]], joints: {}, moves: [], level: { beginner: 1, intermediate: 2, expert: 3 }[x.level] }
}).filter(x => x.tagged || !['stretching', 'cardio'].includes(raw.find(r => r.id === x.id).category))
writeFileSync(new URL('../src/data/library.json', import.meta.url), JSON.stringify(out))
console.log(`${out.length} exercises, ${tags.size} tagged`)
