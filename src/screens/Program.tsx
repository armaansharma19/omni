import { useMemo, useState } from 'react'
import { decide, saveProgram, startWorkout, type Ctx } from '../app/actions'
import { position, useReady } from '../app/store'
import { db, patch, uid, type RecRow } from '../db/db'
import { alternatives, screen } from '../engine/injury'
import { check, countedSets, estimateMinutes, MUSCLE_NAMES, repRange, weeklyTargets } from '../engine/generator'
import { RULES } from '../engine/config'
import { TARGET_MUSCLES, type Exercise, type Program, type ProgramExercise } from '../engine/types'
import { Body } from '../ui/Body'
import { day as fmtDay, go, Head, Icon, Section, Sheet, Stepper, toast, w } from '../ui/kit'
import { ExercisePicker } from './Library'

export const Flag = ({ ex, ctx, long }: { ex: Exercise; ctx: Ctx; long?: boolean }) => {
  const s = screen(ex, ctx.person); if (s.verdict === 'noMatch') return null
  const t = { restricted: 'Restricted', avoid: 'Avoid for now', caution: 'Caution', notScreened: 'Not checked' }[s.verdict], cls = s.verdict === 'restricted' || s.verdict === 'avoid' ? 'bad' : 'warn'
  return <div className="stack sm"><span className={`tag ${cls}`}><Icon n="warn" />{t}</span>{long && <>{s.reasons.map(r => <p className="small" key={r}>{r}</p>)}{s.seeProfessional && <p className="small sub">Pain at this level is worth having assessed by a doctor or physiotherapist.</p>}</>}</div>
}
export const reps = (e: Pick<ProgramExercise, 'repLow' | 'repHigh'>) => e.repLow === e.repHigh ? `${e.repLow}` : `${e.repLow} to ${e.repHigh}`
const dayMin = (d: Program['days'][number], p: Program, ctx: Ctx) => Math.round(estimateMinutes(d.exercises.flatMap(e => { const ex = ctx.lib.get(e.exerciseId); return ex ? [{ ex, sets: e.sets, restSec: e.restSec }] : [] }), p.config.sessionLength <= RULES.supersetUpTo))

export function ProgramEditor({ program, ctx, onBack, onSave, saveText, title }: { program: Program; ctx: Ctx; onBack: () => void; onSave: (p: Program) => void | Promise<void>; saveText: string; title: string }) {
  const [p, setP] = useState(program), [open, setOpen] = useState<{ d: number; e: number }>(), [pick, setPick] = useState<{ d: number; e?: number }>(), [why, setWhy] = useState(false)
  const edit = (f: (x: Program) => void) => setP(o => { const n = structuredClone(o); f(n); return n })
  const notes = useMemo(() => { const seen = new Set<string>(); return [...(p === program ? p.notices : []), ...check(p, ctx.person, ctx.library)].filter(n => !seen.has(n.text) && seen.add(n.text)) }, [p, ctx, program])
  const sets = useMemo(() => countedSets(p.days, ctx.lib, p.config.daysPerWeek / Math.max(1, p.days.length)), [p, ctx]), targets = useMemo(() => weeklyTargets(p.config, ctx.person) as Record<string, number>, [p.config, ctx]), top = Math.max(1, ...Object.values(sets))
  const cur = open && p.days[open.d]?.exercises[open.e], ex = cur && ctx.lib.get(cur.exerciseId)
  const put = (e: Exercise) => { const at = pick!, [lo, hi] = repRange(e, p.config.goal); edit(x => { const l = x.days[at.d].exercises; if (at.e === undefined) l.push({ id: uid(), exerciseId: e.id, sets: 3, repLow: lo, repHigh: hi, restSec: RULES.rest[x.config.goal][e.cls], reason: 'You added this.' }); else l[at.e] = { ...l[at.e], exerciseId: e.id, repLow: lo, repHigh: hi, reason: 'You chose this.' } }); setPick(undefined); setOpen(undefined) }
  const move = (by: number) => { const { d, e } = open!; edit(x => { const l = x.days[d].exercises, [a] = l.splice(e, 1); l.splice(e + by, 0, a); l.forEach(i => { if (i.superset && l.filter(j => j.superset === i.superset).length < 2) delete i.superset }) }); setOpen({ d, e: e + by }) }
  return <main className="page bare"><Head title={title} back={onBack} sub={`${p.config.daysPerWeek} ${p.config.daysPerWeek === 1 ? 'day' : 'days'} a week for ${p.weeks} weeks${p.config.deload ? ', ending with a lighter week' : ''}${p.origin === 'manual' ? '. Add exercises to each day, then tap one to set its sets and reps.' : ". Tap an exercise to see why it's here or change it."}`} />
    <div className="stack lg">
      {notes.length > 0 && p.days.some(d => d.exercises.length) && <div className="note warn stack sm"><span className="tag warn"><Icon n="warn" />Worth knowing</span>{notes.map(n => <p key={n.text} className="small">{n.text}</p>)}</div>}
      {p.days.map((d, di) => <section key={d.id}><div className="sec">{p.origin === 'manual' ? <input aria-label="Day name" value={d.name} style={{ fontWeight: 620, maxWidth: 220 }} onChange={e => { const v = e.target.value; edit(x => { x.days[di].name = v }) }} /> : <h2>{d.name}</h2>}<span className="row">{d.exercises.length > 0 && <span className="small sub num">about {dayMin(d, p, ctx)} min</span>}{p.origin === 'manual' && p.days.length > 1 && <button className="icon" aria-label={`Remove ${d.name}`} onClick={() => edit(x => { x.days.splice(di, 1); x.config.daysPerWeek = Math.min(6, x.days.length) })}><Icon n="trash" /></button>}</span></div>
        <div className="list" style={{ marginTop: 6 }}>{d.exercises.map((e, ei) => { const x = ctx.lib.get(e.exerciseId); return x && <button key={e.id} onClick={() => setOpen({ d: di, e: ei })}><span className="grow"><span className="strong" style={{ display: 'block' }}>{x.name}</span><span className="small sub num">{e.sets} sets of {reps(e)}{e.superset ? `, superset ${e.superset}` : ''}</span><Flag ex={x} ctx={ctx} /></span><span className="chev"><Icon n="next" /></span></button> })}
          <button onClick={() => setPick({ d: di })} style={{ color: 'var(--ink2)' }}><span style={{ width: 20 }}><Icon n="plus" /></span>Add exercise</button></div></section>)}
      {p.origin === 'manual' && p.days.length < 6 && <button className="btn" onClick={() => edit(x => { x.days.push({ id: uid(), name: `Day ${x.days.length + 1}`, exercises: [] }); x.config.daysPerWeek = x.days.length })}>Add a day</button>}
      <section><div className="sec"><h2>Weekly sets by muscle</h2><button className="link small" aria-expanded={why} onClick={() => setWhy(!why)}>How it's counted</button></div>{why && <p className="small sub" style={{ marginBottom: 12 }}>A set counts fully for the main muscle and as half for each helper muscle. Targets come from your experience, goal and focus.</p>}
        <div className="card"><div style={{ display: 'grid', placeItems: 'center', marginBottom: 16 }}><Body level={Object.fromEntries(Object.entries(sets).map(([m, v]) => [m, v / top]))} label="Muscles this program trains; stronger color means more sets" /></div><table className="num"><thead><tr><th scope="col">Muscle</th><th scope="col">Planned of target</th></tr></thead><tbody>{TARGET_MUSCLES.map(m => <tr key={m}><td>{MUSCLE_NAMES[m]}</td><td>{+(sets[m] ?? 0).toFixed(1)} of {Math.round(targets[m])}</td></tr>)}</tbody></table></div></section>
    </div>
    <div className="bar"><div><button className="btn primary" disabled={!p.days.some(d => d.exercises.length)} onClick={() => void onSave({ ...p, days: p.days.filter(d => d.exercises.length) })}>{saveText}</button></div></div>
    {open && cur && ex && !pick && <Sheet title={ex.name} onClose={() => setOpen(undefined)}><div className="stack lg">
      <p className="sub">{cur.reason}</p><Flag ex={ex} ctx={ctx} long />
      <div className="stack"><div className="row between"><span>Sets</span><Stepper label="sets" value={cur.sets} min={1} max={10} onChange={v => edit(x => { x.days[open.d].exercises[open.e].sets = v })} /></div>
        <div className="row between"><span>Lowest reps</span><Stepper label="lowest reps" value={cur.repLow} min={1} max={cur.repHigh} onChange={v => edit(x => { x.days[open.d].exercises[open.e].repLow = v })} /></div>
        <div className="row between"><span>Highest reps</span><Stepper label="highest reps" value={cur.repHigh} min={cur.repLow} max={50} onChange={v => edit(x => { x.days[open.d].exercises[open.e].repHigh = v })} /></div></div>
      <div className="stack"><button className="btn" onClick={() => setPick(open)}><Icon2 n="swap" />Replace exercise</button><div className="grid2"><button className="btn" disabled={open.e === 0} onClick={() => move(-1)}><Icon2 n="up" />Move up</button><button className="btn" disabled={open.e >= p.days[open.d].exercises.length - 1} onClick={() => move(1)}><Icon2 n="down" />Move down</button></div>
        <button className="btn danger" onClick={() => { edit(x => { x.days[open.d].exercises.splice(open.e, 1) }); setOpen(undefined) }}>Remove from {p.days[open.d].name}</button></div></div></Sheet>}
    {pick && <ExercisePicker ctx={ctx} title={pick.e === undefined ? 'Add exercise' : 'Replace exercise'} suggest={pick.e !== undefined && ex ? alternatives(ex, ctx.library, ctx.person, p.days[pick.d].exercises.map(e => e.exerciseId), undefined, 5) : []} onPick={put} onClose={() => setPick(undefined)} />}
  </main>
}
const Icon2 = ({ n }: { n: string }) => <span style={{ width: 20, height: 20, display: 'inline-block' }}><Icon n={n} /></span>

export function EditProgram() {
  const d = useReady(), row = d.program
  if (!row) return <main className="page"><Head title="Program" back="/workout" /><p className="sub">There is no active program to edit.</p></main>
  return <ProgramEditor program={row.program} ctx={d.ctx} title="Edit program" onBack={() => go('/workout')} saveText="Save changes" onSave={async program => { await patch(db.programs, row.id, { program: { ...program, notices: [] } }); toast('Program saved'); go('/workout') }} />
}
export function ManualProgram() {
  const d = useReady(), [start] = useState<Program>(() => ({ name: 'My program', engineVersion: '', origin: 'manual', weeks: 6, notices: [], config: { goal: 'hypertrophy', experience: d.profile.experience, split: 'none', repScheme: 'static', deload: false, focus: {}, ...d.profile.lastConfig, weeks: 6, daysPerWeek: 3, sessionLength: 90 }, days: [1, 2, 3].map(n => ({ id: uid(), name: `Day ${n}`, exercises: [] })) }))
  return <ProgramEditor program={start} ctx={d.ctx} title="Build your own" onBack={() => go('/workout')} saveText="Use this program" onSave={async p => { await saveProgram(p); go('/workout') }} />
}

export function RecoverySheet({ onPick, onClose }: { onPick: (v: number | undefined) => void; onClose: () => void }) {
  return <Sheet title="How recovered do you feel?" onClose={onClose}><div className="stack">{([[5, 'Fresh'], [4, 'Good'], [3, 'Okay'], [2, 'Tired'], [1, 'Run down']] as const).map(([v, t]) => <button key={v} className="opt" onClick={() => onPick(v)}><span className="strong">{t}</span></button>)}<button className="link" style={{ alignSelf: 'center' }} onClick={() => onPick(undefined)}>Skip</button></div></Sheet>
}
export function Workouts() {
  const d = useReady(), [ask, setAsk] = useState<string | null>(null), row = d.program, pos = row && position(row), n = d.pending.length
  const start = async (v?: number) => { const id = ask; setAsk(null); await startWorkout(id === 'quick' ? undefined : row?.program.days.find(x => x.id === id), v); go('/live') }
  const block = d.program && pos ? pos.day : undefined, est = block && Math.round(estimateMinutes(block.exercises.flatMap(e => { const ex = d.ctx.lib.get(e.exerciseId); return ex ? [{ ex, sets: e.sets, restSec: e.restSec }] : [] }), row!.program.config.sessionLength <= RULES.supersetUpTo))
  return <main className="page"><Head title="Workout" /><div className="stack lg">
    {n > 0 && <a className="card row between" href="#/proposals"><span><span className="strong" style={{ display: 'block' }}>{n} {n === 1 ? 'change' : 'changes'} to review</span><span className="small sub">Nothing changes until you approve it.</span></span><span className="chev" style={{ width: 20 }}><Icon n="next" /></span></a>}
    {d.open ? <div className="card stack"><h2>{d.open.name}</h2><p className="sub">In progress since {new Date(d.open.startedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.</p><button className="btn primary" onClick={() => go('/live')}>Resume workout</button></div>
      : row && pos && block ? pos.finished ? <div className="card stack"><h2>Block finished</h2><p className="sub">You completed all {pos.total} workouts. Create the next block, or repeat this one with your current weights.</p><button className="btn primary" onClick={() => go('/setup')}>Create next program</button><button className="btn" onClick={() => void saveProgram(row.program)}>Repeat this block</button></div>
        : <div className="card stack"><div><h2 style={{ fontSize: 26 }}>{block.name}</h2><p className="sub num">Week {pos.week} of {row.program.weeks}, workout {pos.session} of {pos.per}. About {est} minutes.</p></div>{pos.deload && <p className="note" style={{ background: 'var(--card2)' }}>Lighter week: about half the sets, a little less weight, and stop well short of failure.</p>}{row.comeback && <p className="note" style={{ background: 'var(--card2)' }}>Easing back in: this workout uses less weight.</p>}
          <ul style={{ margin: 0, padding: 0, listStyle: 'none' }}>{block.exercises.map(e => <li key={e.id} className="row between" style={{ padding: '7px 0' }}><span>{d.ctx.lib.get(e.exerciseId)?.name}</span><span className="sub num small" style={{ whiteSpace: 'nowrap' }}>{e.sets} × {e.repLow}-{e.repHigh}</span></li>)}</ul><button className="btn primary" onClick={() => setAsk(block.id)}>Start workout</button></div>
      : <div className="card stack"><h2>No active program</h2><p className="sub">Answer a few questions and Omni builds one you can edit.</p><button className="btn primary" onClick={() => go('/setup')}>Create a program</button></div>}
    {row && <Section title={row.program.name} to="/program/edit" linkText="Edit"><div className="list">{row.program.days.map(x => <button key={x.id} disabled={!!d.open} onClick={() => setAsk(x.id)}><span className="grow"><span className="strong" style={{ display: 'block' }}>{x.name}</span><span className="small sub">{x.exercises.map(e => d.ctx.lib.get(e.exerciseId)?.name).slice(0, 3).join(', ')}{x.exercises.length > 3 ? ` and ${x.exercises.length - 3} more` : ''}</span></span><span className="small sub">{pos?.day.id === x.id && !pos.finished ? 'Next' : ''}</span></button>)}</div></Section>}
    <Section title="Other options"><div className="list">{!d.open && <button onClick={() => setAsk('quick')}><span className="grow">Start an empty workout</span></button>}<a href="#/setup"><span className="grow">Create a new program</span></a><a href="#/program/new"><span className="grow">Build a program by hand</span></a>{d.programs.length > 1 && <a href="#/programs"><span className="grow">Past programs</span></a>}</div></Section>
    <Section title="History" to={d.done.length > 5 ? '/history' : undefined}>{d.done.length ? <History limit={5} /> : <p className="note sub">Finished workouts appear here.</p>}</Section>
  </div>{ask && <RecoverySheet onPick={v => void start(v)} onClose={() => setAsk(null)} />}</main>
}
export function History({ limit }: { limit?: number }) {
  const d = useReady()
  return <div className="list">{d.done.slice(0, limit).map(x => <a key={x.id} href={`#/history/${x.id}`}><span className="grow"><span className="strong" style={{ display: 'block' }}>{x.name}</span><span className="small sub num">{fmtDay(x.startedAt)}, {d.sets.filter(s => s.workoutId === x.id && !s.warmup).length} sets</span></span><span className="chev"><Icon n="next" /></span></a>)}</div>
}
export function Programs() {
  const d = useReady()
  return <main className="page"><Head title="Programs" back="/workout" sub="One program is active at a time. Starting a past one makes a fresh copy." /><div className="stack">{d.programs.map(p => <div className="card row between" key={p.id}><div className="grow"><div className="strong">{p.program.name}</div><div className="small sub num">{fmtDay(p.startedAt)}, {p.done} {p.done === 1 ? 'workout' : 'workouts'} done</div></div>{p.active ? <span className="small sub">Active</span> : <button className="btn slim auto" onClick={async () => { await saveProgram(p.program); toast('Program started'); go('/workout') }}>Use again</button>}</div>)}</div></main>
}
export function describe(r: RecRow, ctx: Ctx): { title: string; from?: string; to?: string } {
  const p = r.proposal, u = ctx.profile.units, name = 'exerciseId' in p ? ctx.lib.get(p.exerciseId)?.name ?? 'Exercise' : ''
  switch (p.type) {
    case 'load': return { title: name, from: w(p.fromKg, u), to: w(p.toKg, u) }
    case 'reset': return { title: name, from: w(p.fromKg, u), to: w(p.toKg, u) }
    case 'reps': return { title: name, from: `up to ${p.fromHigh} reps`, to: `up to ${p.toHigh} reps` }
    case 'range': return { title: name, to: `${p.toLow} to ${p.toHigh} reps, lighter weight` }
    case 'swap': return { title: `Replace ${name}`, to: ctx.lib.get(p.toExerciseId)?.name }
    case 'addSet': return { title: name, from: `${p.fromSets} sets`, to: `${p.toSets} sets` }
    case 'lighterWeek': return { title: 'Take a lighter week' }
    case 'fewerDays': return { title: 'Train fewer days', to: `${p.toDays} ${p.toDays === 1 ? 'day' : 'days'} a week` }
    case 'comeback': return { title: 'Ease back in' }
  }
}
export function ProposalCard({ r }: { r: RecRow }) {
  const d = useReady(), x = describe(r, d.ctx), [busy, setBusy] = useState(false)
  const act = async (ok: boolean) => { setBusy(true); try { await decide(r, ok); toast(ok ? 'Approved and updated' : 'Kept as it was') } finally { setBusy(false) } }
  return <div className="card stack"><h2>{x.title}</h2>{(x.from || x.to) && <p className="num" style={{ fontSize: 22, fontWeight: 620 }}>{x.from && <><span className="sub" style={{ fontWeight: 450 }}>{x.from}</span> to </>}{x.to}</p>}{r.proposal.type === 'swap' && d.ctx.lib.get(r.proposal.toExerciseId) && <Flag ex={d.ctx.lib.get(r.proposal.toExerciseId)!} ctx={d.ctx} long />}<p className="sub">{r.proposal.reason}</p><div className="grid2"><button className="btn" disabled={busy} onClick={() => void act(false)}>Keep as is</button><button className="btn primary" disabled={busy} onClick={() => void act(true)}>Approve</button></div></div>
}
export function Proposals() {
  const d = useReady(), old = d.recs.filter(r => r.status !== 'pending').slice(0, 20)
  return <main className="page"><Head title="Suggested changes" back="/workout" sub="Omni never changes your program without your approval." /><div className="stack lg"><div className="stack">{d.pending.length ? d.pending.map(r => <ProposalCard key={r.id} r={r} />) : <p className="note sub">Nothing to review. Suggestions appear after a workout, when your results support one.</p>}</div>
    {old.length > 0 && <Section title="Earlier decisions"><div className="list">{old.map(r => { const x = describe(r, d.ctx); return <div key={r.id}><span className="grow"><span className="strong" style={{ display: 'block' }}>{x.title}</span><span className="small sub num">{x.to ?? ''}</span></span><span className="small sub">{r.status === 'approved' ? 'Approved' : 'Kept as was'}</span></div> })}</div></Section>}</div></main>
}
