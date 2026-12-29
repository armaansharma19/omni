import { useEffect, useRef, useState } from 'react'
import { addToWorkout, deleteWorkout, finishWorkout, swapInWorkout } from '../app/actions'
import { byReps, records, sessions, useReady } from '../app/store'
import { db, patch, remove, save, type SetRow, type WorkoutItem } from '../db/db'
import { alternatives, screen } from '../engine/injury'
import { isUnloaded, MUSCLE_NAMES } from '../engine/generator'
import { setsByMuscle } from '../app/actions'
import { day, fromUnit, go, Head, Icon, NumberField, parse, Section, Sheet, toast, toUnit, w } from '../ui/kit'
import { Body } from '../ui/Body'
import { ExercisePicker, PainSheet } from './Library'
import { Flag, ProposalCard } from './Program'

const TKEY = 'omni-rest'
let audio: AudioContext | undefined
const wake = () => { try { audio ??= new AudioContext(); void audio.resume() } catch { /* no sound */ } }
const beep = () => { if (!audio) return; [0, .22].forEach(t => { const o = audio!.createOscillator(), g = audio!.createGain(); o.frequency.value = 880; g.gain.setValueAtTime(.15, audio!.currentTime + t); g.gain.exponentialRampToValueAtTime(.001, audio!.currentTime + t + .18); o.connect(g).connect(audio!.destination); o.start(audio!.currentTime + t); o.stop(audio!.currentTime + t + .2) }); navigator.vibrate?.(200) }
function RestTimer({ end, setEnd }: { end: number; setEnd: (v: number) => void }) {
  const [now, setNow] = useState(Date.now()), rung = useRef(0), left = Math.ceil((end - now) / 1000)
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t) }, [])
  useEffect(() => { if (end && left <= 0 && rung.current !== end) { rung.current = end; if (left > -3) beep(); const t = setTimeout(() => setEnd(0), 6000); return () => clearTimeout(t) } }, [left <= 0, end])
  if (!end) return null
  return <div className="timer"><div role="timer" aria-label="Rest timer"><span className="grow"><span className="strong num" style={{ fontSize: 22 }}>{left > 0 ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : 'Go'}</span><span className="small sub"> {left > 0 ? 'rest' : 'when you are ready'}</span></span>{left > 0 && <button className="btn slim auto" onClick={() => setEnd(end + 30000)}>+30 s</button>}<button className="btn slim auto" onClick={() => setEnd(0)}>{left > 0 ? 'Skip' : 'Close'}</button></div></div>
}
interface Entry { kg: string; reps: string; rir: string }
function SetLine({ item, i, n, row, workoutId, onDone, guess, needKg }: { item: WorkoutItem; i: number; n: number; row?: SetRow; workoutId: string; onDone: () => void; guess: { kg?: number; reps?: number }; needKg: boolean }) {
  const { profile } = useReady(), u = profile.units, show = (v?: number) => v === undefined ? '' : String(v)
  const [e, setE] = useState<Entry>({ kg: '', reps: '', rir: '' }), [err, setErr] = useState('')
  const val: Entry = row ? { kg: e.kg || show(toUnit(row.kg, u)), reps: e.reps || show(row.reps), rir: e.rir || show(row.rir) } : e
  const kgHint = guess.kg === undefined ? '' : show(toUnit(guess.kg, u)), repsHint = show(guess.reps)
  const store = async (v: Entry) => {
    const kg = parse(v.kg || kgHint) ?? (needKg ? undefined : 0), reps = parse(v.reps || repsHint), rir = parse(v.rir)
    if (kg === undefined || kg < 0 || kg > 2000) { setErr('Enter the weight you used.'); return false }
    if (reps === undefined || reps < 0 || reps > 200 || !Number.isInteger(reps)) { setErr('Enter how many reps you did.'); return false }
    if (rir !== undefined && (rir < 0 || rir > 10)) { setErr('Reps left should be 0 to 10.'); return false }
    // Keep the exact stored weight when the shown one wasn't edited, so pounds don't drift.
    const exact = row && toUnit(row.kg, u) === kg ? row.kg : guess.kg !== undefined && toUnit(guess.kg, u) === kg ? guess.kg : fromUnit(kg, u)
    setErr(''); await save(db.set_logs, { id: `${workoutId}:${i}:${n}`, workoutId, exerciseId: item.exerciseId, item: i, n, kg: exact, reps, rir, warmup: 0, at: row?.at ?? new Date().toISOString() }); return true
  }
  const field = (k: keyof Entry, label: string, hint: string) => <input aria-label={`${label}, set ${n}`} inputMode={k === 'kg' ? 'decimal' : 'numeric'} value={val[k]} placeholder={hint} onFocus={x => x.target.select()} onChange={x => setE({ ...e, [k]: x.target.value })} onBlur={() => { if (row && (e.kg || e.reps || e.rir)) void store(val).then(ok => ok && setE({ kg: '', reps: '', rir: '' })) }} />
  return <><div className="sets"><span className="n num">{n}</span>{field('kg', 'Weight', kgHint || (needKg ? '' : '0'))}{field('reps', 'Reps', repsHint)}{field('rir', 'Reps left', item.rx ? String(item.rx.rir) : '')}
    <button className="check" aria-label={row ? `Undo set ${n}` : `Log set ${n}`} aria-pressed={!!row} onClick={async () => { wake(); if (row) { setE({ kg: String(toUnit(row.kg, u)), reps: String(row.reps), rir: show(row.rir) }); await remove(db.set_logs, row.id) } else if (await store(e)) { setE({ kg: '', reps: '', rir: '' }); onDone() } }}><Icon n="check" /></button></div>{err && <p role="alert" className="small" style={{ color: 'var(--bad)' }}>{err}</p>}</>
}
export default function Live() {
  const d = useReady(), wk = d.open, [end, setEndRaw] = useState(() => { const v = Number(localStorage.getItem(TKEY)); return v > Date.now() - 6e3 ? v : 0 }), [sheet, setSheet] = useState<{ t: 'menu' | 'swap' | 'pain'; i: number } | { t: 'add' | 'finish' }>()
  const setEnd = (v: number) => { localStorage.setItem(TKEY, String(v)); setEndRaw(v) }
  useEffect(() => { let lock: { release(): Promise<void> } | undefined, off = false
    const ask = async () => { try { if (document.visibilityState === 'visible') { const l = await navigator.wakeLock?.request('screen'); if (off) void l?.release(); else lock = l } } catch { /* the phone said no */ } }
    void ask(); document.addEventListener('visibilitychange', ask); return () => { off = true; document.removeEventListener('visibilitychange', ask); void lock?.release() } }, [])
  if (!wk) return <main className="page"><Head title="No workout in progress" back="/workout" /><button className="btn primary" onClick={() => go('/workout')}>Go to Workout</button></main>
  const mine = d.sets.filter(s => s.workoutId === wk.id), plan = wk.items.reduce((s, i) => s + (i.rx?.sets ?? 0), 0), u = d.profile.units
  const update = (items: WorkoutItem[]) => patch(db.workouts, wk.id, { items })
  const finish = async () => { setEnd(0); setSheet(undefined); if (!mine.length) { await deleteWorkout(wk.id); go('/workout'); return } await finishWorkout(wk.id); go(`/history/${wk.id}?new`) }
  const it = sheet && 'i' in sheet ? wk.items[sheet.i] : undefined, ex = it && d.ctx.lib.get(it.exerciseId)
  return <main className="page bare"><Head title={wk.name} back="/workout" sub={<span className="num">{mine.length} of {plan} sets done{wk.week ? `, week ${wk.week}` : ''}</span>} />
    <div className="progress" style={{ margin: '-8px 0 20px' }}><i style={{ width: `${plan ? Math.min(100, mine.length / plan * 100) : 0}%` }} /></div>
    <div className="stack">
      {wk.items.map((item, i) => { const x = d.ctx.lib.get(item.exerciseId); if (!x) return null
        const rows = mine.filter(s => s.item === i), last = sessions(d, x.id).filter(s => s.workoutId !== wk.id).at(-1), sets = Math.max(item.rx?.sets ?? 0, ...rows.map(r => r.n)), needKg = !isUnloaded(x), find = needKg && item.targetKg === undefined && !rows.length, prev = [...rows].sort((a, b) => b.n - a.n)[0], ramp = i === 0 && needKg && x.cls === 'M' && item.targetKg
        const next = wk.items[i + 1], inPair = item.superset && next?.superset === item.superset
        return <section className="card stack" key={i} aria-label={x.name}><div className="row between" style={{ alignItems: 'flex-start' }}><div className="grow"><h2>{x.name}</h2>{item.rx && <p className="small sub num">{item.rx.sets} sets of {item.rx.repLow} to {item.rx.repHigh}{needKg && item.targetKg !== undefined ? ` at ${w(item.targetKg, u)}` : ''}, stop with {item.rx.rir} left</p>}{item.superset && <p className="small sub">Superset {item.superset}: alternate with its partner</p>}</div><button className="icon" style={{ margin: '-8px -10px 0 0' }} aria-label={`Options for ${x.name}`} onClick={() => setSheet({ t: 'menu', i })}><Icon n="more" /></button></div>
          <Flag ex={x} ctx={d.ctx} long />
          {last && <p className="small sub num">Last time, {day(last.date)}: {last.sets.map(s => s.kg ? `${toUnit(s.kg, u)} × ${s.reps}` : s.reps).join(', ')}{last.sets.some(s => s.kg) ? ` ${u}` : ' reps'}</p>}
          {find && item.rx && <p className="note" style={{ background: 'var(--card2)' }}>Find your weight: start light and add a little each set until {item.rx.repLow} reps leaves about {item.rx.rir} more in you. Log only your hard sets.</p>}
          {!!ramp && !rows.length && <p className="small sub num">Warm up first: {[.5, .75].map((f, k) => `${w(Math.round(item.targetKg! * f / 2.5) * 2.5, u)} × ${k ? 3 : 5}`).join(', then ')}.</p>}
          <div className="sets"><span className="hd">Set</span><span className="hd">{needKg ? u : `Added ${u}`}</span><span className="hd">Reps</span><span className="hd">Reps left</span><span /></div>
          {Array.from({ length: sets }, (_, k) => k + 1).map(n => <SetLine key={`${item.exerciseId}${n}`} item={item} i={i} n={n} workoutId={wk.id} row={rows.find(r => r.n === n)} needKg={needKg} guess={{ kg: prev?.kg ?? item.targetKg ?? last?.top, reps: last?.sets[n - 1]?.reps ?? item.rx?.repLow }} onDone={() => setEnd(Date.now() + (inPair ? 15 : item.restSec) * 1000)} />)}
          <button className="link small" style={{ alignSelf: 'flex-start' }} onClick={() => void update(wk.items.map((y, k) => k === i ? { ...y, rx: { ...(y.rx ?? { repLow: 8, repHigh: 12, rir: 2, loadFactor: 1, deload: false }), sets: sets + 1 } } : y))}>Add a set</button></section> })}
      <button className="btn" onClick={() => setSheet({ t: 'add' })}>Add exercise</button>
    </div>
    <RestTimer end={end} setEnd={setEnd} />
    <div className="bar"><div><button className="btn primary" onClick={() => mine.length >= plan && mine.length ? void finish() : setSheet({ t: 'finish' })}>Finish workout</button></div></div>
    {sheet?.t === 'menu' && ex && <Sheet title={ex.name} onClose={() => setSheet(undefined)}><div className="stack"><button className="btn" onClick={() => setSheet({ t: 'swap', i: sheet.i })}>Swap for today</button><button className="btn" onClick={() => setSheet({ t: 'pain', i: sheet.i })}>Report pain</button><button className="btn" onClick={() => go(`/exercise/${encodeURIComponent(ex.id)}`)}>How to do it, and history</button>{!mine.some(s => s.item === sheet.i) && <button className="btn danger" onClick={async () => { const k = sheet.i; setSheet(undefined); for (const s of mine.filter(r => r.item > k)) { await remove(db.set_logs, s.id); const { updatedAt: _a, deleted: _b, dirty: _c, ...r } = s; await save(db.set_logs, { ...r, id: `${wk.id}:${s.item - 1}:${s.n}`, item: s.item - 1 }) } await update(wk.items.filter((_, y) => y !== k)) }}>Skip this exercise</button>}</div></Sheet>}
    {sheet?.t === 'swap' && ex && <ExercisePicker ctx={d.ctx} title="Swap for today" suggest={alternatives(ex, d.ctx.library, d.ctx.person, wk.items.map(y => y.exerciseId), undefined, 5)} onClose={() => setSheet(undefined)} onPick={async y => { const k = sheet.i; setSheet(undefined); await swapInWorkout(wk.id, k, y) }} />}
    {sheet?.t === 'pain' && ex && <PainSheet ex={ex} workoutId={wk.id} onClose={() => setSheet(undefined)} onSaved={stop => { setSheet(stop && screen(ex, d.ctx.person).verdict !== 'restricted' ? { t: 'swap', i: sheet.i } : undefined); toast('Pain report saved') }} />}
    {sheet?.t === 'add' && <ExercisePicker ctx={d.ctx} title="Add exercise" suggest={[]} onClose={() => setSheet(undefined)} onPick={async y => { setSheet(undefined); await addToWorkout(wk.id, y) }} />}
    {sheet?.t === 'finish' && <Sheet title={mine.length ? 'Finish early?' : 'Discard this workout?'} onClose={() => setSheet(undefined)}><div className="stack"><p className="sub">{mine.length ? `You logged ${mine.length} of ${plan} sets. They will be saved, and your program moves on to the next workout.` : 'No sets are logged, so there is nothing to save.'}</p><button className="btn primary" onClick={() => void finish()}>{mine.length ? 'Finish and save' : 'Discard workout'}</button><button className="btn" onClick={() => setSheet(undefined)}>Keep going</button></div></Sheet>}
  </main>
}
export function WorkoutDetail({ id, fresh }: { id: string; fresh: boolean }) {
  const d = useReady(), x = d.workouts.find(y => y.id === id), [sure, setSure] = useState(false), [fix, setFix] = useState<number>(), u = d.profile.units
  if (!x) return <main className="page"><Head title="Workout not found" back="/workout" /></main>
  const sets = d.sets.filter(s => s.workoutId === id && !s.warmup), by = setsByMuscle(sets, d.ctx.lib), top = Math.max(1, ...Object.values(by)), recs = records(d, id), mins = x.endedAt ? Math.max(1, Math.round((Date.parse(x.endedAt) - Date.parse(x.startedAt)) / 6e4)) : 0, vol = sets.reduce((s, r) => s + r.kg * r.reps, 0), props = fresh ? d.pending : []
  return <main className="page"><Head title={fresh ? 'Workout saved' : x.name} back={fresh ? '/workout' : () => history.back()} sub={<span className="num">{fresh ? `${x.name}. ` : `${day(x.startedAt)}. `}{sets.length} sets in {mins} {mins === 1 ? 'minute' : 'minutes'}{vol > 0 ? `, ${Math.round(toUnit(vol, u)).toLocaleString()} ${u} lifted in total` : ''}.</span>} /><div className="stack lg">
    {recs.length > 0 && <Section title={recs.length === 1 ? 'New record' : 'New records'}><div className="list">{recs.map(r => <div key={r.exerciseId}><span className="grow strong">{d.ctx.lib.get(r.exerciseId)?.name}</span><span className="num" style={{ textAlign: 'right' }}>{r.text === 'reps' ? `${r.value} reps` : `${Math.round(toUnit(r.value, u) * 10) / 10} ${u} est. max`}</span></div>)}</div></Section>}
    {props.length > 0 && <Section title="Suggested changes"><div className="stack">{props.map(r => <ProposalCard key={r.id} r={r} />)}</div></Section>}
    <Section title="Muscles trained"><div className="card row" style={{ gap: 20 }}><Body level={Object.fromEntries(Object.entries(by).map(([m, v]) => [m, v / top]))} size={.95} label="Muscles trained in this workout" /><table className="num"><tbody>{Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 7).map(([m, v]) => <tr key={m}><td>{MUSCLE_NAMES[m]}</td><td>{v}</td></tr>)}</tbody></table></div></Section>
    <Section title="Sets"><div className="stack">{x.items.map((it, i) => { const rows = sets.filter(s => s.item === i).sort((a, b) => a.n - b.n), ex = d.ctx.lib.get(it.exerciseId); if (!rows.length || !ex) return null; const reps = byReps(d, ex.id, sessions(d, ex.id)); return <button className="card" key={i} onClick={() => setFix(i)}><span className="row between"><h3>{ex.name}</h3><span className="small sub">Edit</span></span><p className="sub num" style={{ marginTop: 4 }}>{rows.map(r => `${reps ? '' : w(r.kg, u) + ' × '}${r.reps}`).join(', ')}{reps ? ' reps' : ''}</p>{it.pain ? <p className="small" style={{ color: 'var(--warn)', marginTop: 4 }}>Pain reported, {it.pain} out of 10</p> : null}</button> })}</div></Section>
    {fresh ? <button className="btn primary" onClick={() => go('/')}>Done</button> : <button className="btn danger" onClick={() => setSure(true)}>Delete this workout</button>}</div>
    {fix !== undefined && x.items[fix] && <Sheet title={d.ctx.lib.get(x.items[fix].exerciseId)?.name ?? 'Sets'} onClose={() => setFix(undefined)}><div className="stack">{sets.filter(s => s.item === fix).sort((a, b) => a.n - b.n).map(s => <div className="row" key={s.id} style={{ alignItems: 'flex-end' }}><div className="grow"><NumberField label="Weight" suffix={u} max={2000} value={toUnit(s.kg, u)} onChange={v => v !== undefined && v !== toUnit(s.kg, u) && void patch(db.set_logs, s.id, { kg: fromUnit(v, u) })} /></div><div className="grow"><NumberField label="Reps" int max={200} value={s.reps} onChange={v => v !== undefined && v !== s.reps && void patch(db.set_logs, s.id, { reps: Math.round(v) })} /></div><button className="icon" style={{ height: 52 }} aria-label={`Delete set ${s.n}`} onClick={() => void remove(db.set_logs, s.id)}><Icon n="trash" /></button></div>)}<p className="small sub">Charts and records update right away. Your next working weight only changes when you approve a suggestion or log a different one.</p><button className="btn" onClick={() => go(`/exercise/${encodeURIComponent(x.items[fix].exerciseId)}`)}>See exercise history</button></div></Sheet>}
    {sure && <Sheet title="Delete this workout?" onClose={() => setSure(false)}><div className="stack"><p className="sub">Its {sets.length} sets leave your history and charts. This can't be undone.</p><button className="btn danger" onClick={async () => { await deleteWorkout(id); toast('Workout deleted'); go('/workout') }}>Delete workout</button><button className="btn" onClick={() => setSure(false)}>Keep it</button></div></Sheet>}</main>
}
