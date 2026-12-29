import { useMemo, useState } from 'react'
import { returnFromPain, reportPain, type Ctx } from '../app/actions'
import { byReps, sessions, useReady } from '../app/store'
import { db, patch, save, uid } from '../db/db'
import { alternatives, hasEquipment, JOINTS, MOVES, screen } from '../engine/injury'
import { MUSCLE_NAMES } from '../engine/generator'
import { TARGET_MUSCLES, TRACKED_ONLY, type Equipment, type Exercise, type Joint, type Muscle } from '../engine/types'
import { Body } from '../ui/Body'
import { Chart } from '../ui/charts'
import { Chips, day, go, Head, Icon, Section, Sheet, toast, toUnit, w } from '../ui/kit'
import { Flag } from './Program'
import { GEAR } from './Setup'

const MUS = [...TARGET_MUSCLES, ...TRACKED_ONLY] as string[]
function useSearch(ctx: Ctx) {
  const [q, setQ] = useState(''), [m, setM] = useState(''), [mine, setMine] = useState(true)
  const list = useMemo(() => { const t = q.toLowerCase().split(/\s+/).filter(Boolean); return ctx.library.filter(e => (!m || e.primary === m || (m.endsWith('Delts') && e.primary === 'shoulders')) && (!mine || hasEquipment(e, ctx.person)) && t.every(x => (e.name + ' ' + MUSCLE_NAMES[e.primary]).toLowerCase().includes(x))).sort((a, b) => +!!b.custom - +!!a.custom || +!!b.staple - +!!a.staple || +b.tagged - +a.tagged || a.name.localeCompare(b.name)) }, [q, m, mine, ctx])
  const ui = <div className="stack"><label><span className="sr">Search exercises</span><input type="search" placeholder="Search exercises" value={q} onChange={e => setQ(e.target.value)} /></label><div className="row"><label className="grow"><span className="sr">Muscle</span><select value={m} onChange={e => setM(e.target.value)}><option value="">All muscles</option>{MUS.map(x => <option key={x} value={x}>{MUSCLE_NAMES[x]}</option>)}</select></label><button className="chip" style={{ minHeight: 52 }} aria-pressed={mine} onClick={() => setMine(!mine)}>My equipment</button></div></div>
  return { list, ui, key: q + m + mine, searching: !!(q || m) }
}
function Rows({ list, ctx, onTap }: { list: Exercise[]; ctx: Ctx; onTap: (e: Exercise) => void }) {
  const [n, setN] = useState(40)
  if (!list.length) return <p className="note sub">No exercises match. Try fewer words, or turn off My equipment.</p>
  return <div className="stack"><div className="list">{list.slice(0, n).map(e => <button key={e.id} onClick={() => onTap(e)}><span className="grow"><span className="strong" style={{ display: 'block' }}>{e.name}</span><span className="small sub">{MUSCLE_NAMES[e.primary]}{e.custom ? ', yours' : ''}</span><Flag ex={e} ctx={ctx} /></span><span className="chev"><Icon n="next" /></span></button>)}</div>{list.length > n && <button className="btn" onClick={() => setN(n + 60)}>Show more</button>}</div>
}
export function ExercisePicker({ ctx, title, suggest, onPick, onClose }: { ctx: Ctx; title: string; suggest: Exercise[]; onPick: (e: Exercise) => void; onClose: () => void }) {
  const s = useSearch(ctx), [ask, setAsk] = useState<Exercise>(), v = ask && screen(ask, ctx.person).verdict
  const tap = (e: Exercise) => ['restricted', 'avoid', 'notScreened'].includes(screen(e, ctx.person).verdict) ? setAsk(e) : onPick(e)
  if (ask) return <Sheet title={ask.name} onClose={() => setAsk(undefined)}><div className="stack lg"><Flag ex={ask} ctx={ctx} long />{v === 'restricted' && <p>To use this exercise, change the clinician restriction in Injuries first.</p>}<div className="stack">{v !== 'restricted' && <button className="btn" onClick={() => onPick(ask)}>Use it anyway</button>}<button className="btn primary" onClick={() => setAsk(undefined)}>Choose another</button></div></div></Sheet>
  return <Sheet title={title} onClose={onClose}><div className="stack lg">{s.ui}{suggest.length > 0 && !s.searching && <section className="stack"><h3>Closest matches</h3><Rows list={suggest} ctx={ctx} onTap={tap} /></section>}<section className="stack">{suggest.length > 0 && !s.searching && <h3>All exercises</h3>}<Rows key={s.key} list={s.list} ctx={ctx} onTap={tap} /></section></div></Sheet>
}
export function Library() {
  const d = useReady(), s = useSearch(d.ctx)
  return <main className="page"><Head title="Exercises" back="/more" right={<button className="btn slim auto" onClick={() => go('/exercise/new')}>Add your own</button>} /><div className="stack lg">{s.ui}<Rows key={s.key} list={s.list} ctx={d.ctx} onTap={e => go(`/exercise/${encodeURIComponent(e.id)}`)} /></div></main>
}
export function CustomExercise() {
  const [name, setName] = useState(''), [primary, setPrimary] = useState<string>('chest'), [helpers, setHelpers] = useState<string[]>([]), [gear, setGear] = useState<string[]>([]), [moves, setMoves] = useState<string[]>([]), [joints, setJoints] = useState<string[]>([])
  const add = async () => {
    const id = 'custom-' + uid(), iso = helpers.length === 0
    const exercise: Exercise = { id, name: name.trim(), tagged: moves.length > 0, pattern: 'iso', cls: iso ? 'I' : 'C', primary: primary as Muscle, secondary: helpers.filter(h => h !== primary) as Muscle[], equipment: (gear.length ? gear : ['bodyweight']) as Equipment[], joints: Object.fromEntries(joints.map(j => [j, 3])) as Partial<Record<Joint, number>>, moves, level: 1, instructions: [], custom: true }
    await save(db.custom_exercises, { id, exercise }); toast('Exercise added'); go(`/exercise/${id}`)
  }
  return <main className="page bare"><Head title="Add your own exercise" back="/library" /><div className="stack lg"><label className="field"><span>Name</span><input maxLength={80} value={name} onChange={e => setName(e.target.value)} /></label>
    <label className="field"><span>Main muscle</span><select value={primary} onChange={e => setPrimary(e.target.value)}>{MUS.map(m => <option key={m} value={m}>{MUSCLE_NAMES[m]}</option>)}</select></label>
    <div className="stack"><h3>Helper muscles</h3><Chips all={MUS.filter(m => m !== primary).map(m => [m, MUSCLE_NAMES[m]])} on={helpers} onChange={setHelpers} /></div><div className="stack"><h3>Equipment</h3><Chips all={GEAR} on={gear} onChange={setGear} /></div>
    <div className="stack"><h3>Movements it uses</h3><p className="small sub">Without these, Omni can't check the exercise against your injuries.</p><Chips all={Object.entries(MOVES)} on={moves} onChange={setMoves} /></div><div className="stack"><h3>Joints it works hard</h3><Chips all={Object.entries(JOINTS)} on={joints} onChange={setJoints} /></div></div>
    <div className="bar"><div><button className="btn primary" disabled={!name.trim()} onClick={() => void add()}>Add exercise</button></div></div></main>
}
const WEAR: Record<string, string> = Object.fromEntries(GEAR)
export function ExerciseDetail({ id }: { id: string }) {
  const d = useReady(), ex = d.ctx.lib.get(id), [pain, setPain] = useState(false)
  if (!ex) return <main className="page"><Head title="Exercise not found" back="/library" /></main>
  const list = sessions(d, id), bw = byReps(d, id, list), u = d.profile.units, fav = d.profile.favorites.includes(id), v = screen(ex, d.ctx.person), paused = d.ctx.person.pausedExercises.includes(id), alt = v.verdict !== 'noMatch' ? alternatives(ex, d.ctx.library, d.ctx.person) : []
  const last = d.pains.filter(p => p.exerciseId === id && !p.resolved).sort((a, b) => b.at.localeCompare(a.at))[0]
  return <main className="page"><Head title={ex.name} back={() => history.length > 1 ? history.back() : go('/library')} right={<button className="icon" aria-label={fav ? 'Remove from favorites' : 'Add to favorites'} aria-pressed={fav} onClick={() => void patch(db.profiles, 'profile', { favorites: fav ? d.profile.favorites.filter(x => x !== id) : [...d.profile.favorites, id] })}><Icon n="star" fill={fav} /></button>} sub={ex.equipment.filter(e => e !== 'bodyweight').map(e => WEAR[e] ?? 'Other equipment').join(', ') || 'Bodyweight'} />
    <div className="stack lg">
      {v.verdict !== 'noMatch' && <div className="card stack"><Flag ex={ex} ctx={d.ctx} long />{paused && last && <><p className="small sub">Paused since {day(last.at)}. When it no longer hurts, you can bring it back at half your last weight.</p><button className="btn" onClick={async () => { await returnFromPain(id); toast('Exercise is available again') }}>Bring it back at half weight</button></>}{alt.length > 0 && <><h3>Alternatives to consider</h3><div className="stack sm" style={{ alignItems: 'flex-start' }}>{alt.map(a => <a key={a.id} className="link" href={`#/exercise/${encodeURIComponent(a.id)}`}>{a.name}</a>)}</div></>}</div>}
      <div className="card row" style={{ gap: 20 }}><Body level={{ [ex.primary]: 1, ...Object.fromEntries(ex.secondary.map(m => [m, .4])) }} size={.82} label={`Main muscle: ${MUSCLE_NAMES[ex.primary]}`} /><div className="stack grow"><div><div className="small sub">Main muscle</div><div className="strong">{MUSCLE_NAMES[ex.primary]}</div></div>{ex.secondary.length > 0 && <div><div className="small sub">Helpers</div><div>{ex.secondary.map(m => MUSCLE_NAMES[m]).join(', ')}</div></div>}</div></div>
      <Section title={bw ? 'Best reps' : 'Estimated one-rep max'}><Chart title={bw ? 'Best reps' : 'Estimated max'} kind="line" unit={bw ? 'reps' : u} digits={bw ? 0 : 1} data={list.map(s => ({ label: day(s.date), value: bw ? s.reps : toUnit(s.e1, u) }))} /></Section>
      {ex.instructions.length > 0 && <Section title="How to do it"><ol className="card" style={{ margin: 0, paddingLeft: 38 }}>{ex.instructions.map((t, i) => <li key={i} style={{ padding: '5px 0' }}>{t}</li>)}</ol></Section>}
      {list.length > 0 && <Section title="History"><div className="list">{[...list].reverse().slice(0, 20).map(s => <a key={s.workoutId} href={`#/history/${s.workoutId}`}><span className="grow num"><span className="strong" style={{ display: 'block' }}>{day(s.date)}</span><span className="small sub">{s.sets.map(x => x.kg ? `${w(x.kg, u)} × ${x.reps}` : `${x.reps}`).join(', ')}</span></span></a>)}</div></Section>}
      <button className="btn" onClick={() => setPain(true)}>Report pain on this exercise</button></div>
    {pain && <PainSheet ex={ex} onClose={() => setPain(false)} onSaved={() => { setPain(false); toast('Pain report saved') }} />}</main>
}
export function PainSheet({ ex, workoutId, onClose, onSaved }: { ex: Exercise; workoutId?: string; onClose: () => void; onSaved: (stop: boolean) => void }) {
  const best = (Object.entries(ex.joints) as [Joint, number][]).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'shoulder'
  const [region, setRegion] = useState<string>(best), [rating, setRating] = useState(3), [worse, setWorse] = useState(false), [red, setRed] = useState(false), stop = rating >= 4 || worse
  if (red) return <Sheet title="Stop training and get medical help" onClose={onClose}><div className="stack"><p>Chest pain, fainting, new numbness or weakness, or loss of bladder or bowel control need emergency care now. Call your local emergency number.</p><p>For a visible deformity, being unable to bear weight, or a hot, swollen joint or calf, get medical care today.</p><button className="btn" onClick={onClose}>Close</button></div></Sheet>
  return <Sheet title={`Pain on ${ex.name}`} onClose={onClose}><div className="stack lg"><label className="field"><span>Where is it?</span><select value={region} onChange={e => setRegion(e.target.value)}>{Object.entries(JOINTS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
    <label className="field"><span>How bad is it? <b className="num" style={{ color: 'var(--ink)' }}>{rating} out of 10</b></span><input type="range" min="1" max="10" value={rating} onChange={e => setRating(+e.target.value)} /></label><Chips all={[['w', 'Sharp or getting worse']]} on={worse ? ['w'] : []} onChange={v => setWorse(v.length > 0)} />
    <p className={`note ${stop ? 'bad' : 'warn'}`}>{stop ? 'Stop this exercise for today. Omni will pause it and leave it out of new programs until you bring it back. Consider having it assessed by a doctor or physiotherapist.' : 'Try less weight, a shorter range, or a different exercise. Stop if it gets worse.'}</p>
    <div className="stack"><button className="btn primary" onClick={async () => { await reportPain(workoutId, ex.id, region, rating, worse); onSaved(stop) }}>{stop ? 'Save and stop this exercise' : 'Save report'}</button><button className="btn danger" onClick={() => setRed(true)}>I have an urgent symptom</button><p className="small sub">Urgent symptoms include chest pain, fainting, new numbness or weakness, loss of bladder or bowel control, a visible deformity, being unable to bear weight, or a hot, swollen joint or calf.</p></div></div></Sheet>
}
