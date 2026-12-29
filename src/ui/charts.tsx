import { useState } from 'react'
export interface Point { label: string; value: number }
export function Ring({ done, target, color, label }: { done: number; target: number; color: string; label: string }) {
  const r = 44, c = 2 * Math.PI * r, f = target > 0 ? Math.min(1, done / target) : 0, left = Math.max(0, target - done)
  return <div><div className="ring" role="img" aria-label={`${label}: ${done} done, ${left} left, target ${target}`}>
    <svg viewBox="0 0 104 104"><circle cx="52" cy="52" r={r} fill="none" stroke="#2b2b2b" strokeWidth="9" />{f > 0 && <circle className="arc" cx="52" cy="52" r={r} fill="none" stroke={color} strokeWidth="9" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - f)} transform="rotate(-90 52 52)" />}</svg>
    <b className="num" aria-hidden="true">{done}</b></div><div className="strong small">{label}</div><div className="tiny sub num">{left} left of {target}</div></div>
}
const nearest = (e: React.PointerEvent<SVGSVGElement>, n: number, W: number, l: number, r: number) => { const b = e.currentTarget.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * W; return Math.max(0, Math.min(n - 1, Math.round((x - l) / Math.max(1, W - l - r) * (n - 1)))) }
const ticks = (lo: number, hi: number) => { const span = hi - lo || 1, raw = span / 3, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw)!; const out = []; for (let t = Math.ceil(lo / step) * step; t <= hi + 1e-9; t += step) out.push(+t.toFixed(4)); return out }
/** Small, unlabelled trend for a card. The card prints the latest value beside it. */
export function Spark({ data, color = 'var(--blue)', label }: { data: number[]; color?: string; label: string }) {
  if (data.length < 2) return <div className="tiny sub" style={{ height: 52, display: 'grid', alignItems: 'center' }}>{data.length ? 'One entry so far' : 'No entries yet'}</div>
  const lo = Math.min(...data), hi = Math.max(...data), pad = (hi - lo) * .15 || 1, X = (i: number) => 5 + i / (data.length - 1) * 130, Y = (v: number) => 46 - (v - lo + pad) / (hi - lo + 2 * pad) * 40
  return <svg viewBox="0 0 140 52" width="100%" role="img" aria-label={label}><polyline points={data.map((v, i) => `${X(i)},${Y(v)}`).join(' ')} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" /><circle cx={X(data.length - 1)} cy={Y(data.at(-1)!)} r="4" fill={color} stroke="var(--card)" strokeWidth="2" /></svg>
}
export function MiniBars({ data, color = 'var(--orange)', label }: { data: number[]; color?: string; label: string }) {
  const n = Math.max(7, data.length), hi = Math.max(1, ...data), w = 140 / n
  return <svg viewBox="0 0 140 52" width="100%" role="img" aria-label={label}><line x1="0" x2="140" y1="50.5" y2="50.5" stroke="#3a3a3a" />{data.map((v, i) => { const h = Math.max(v ? 3 : 0, v / hi * 44); return <rect key={i} x={i * w + 2} y={50 - h} width={Math.max(2, w - 4)} height={h} rx="3" fill={color} /> })}</svg>
}
/** Full-size chart with a scrubbable readout and an accessible table underneath. */
export function Chart({ data, kind, unit, title, color = 'var(--blue)', digits = 1 }: { data: Point[]; kind: 'line'|'bar'; unit: string; title: string; color?: string; digits?: number }) {
  const [at, setAt] = useState<number | null>(null), [table, setTable] = useState(false)
  if (!data.length) return <div className="card sub">Nothing logged yet. Your trend appears here after the first entry.</div>
  const W = 360, H = 190, L = 6, R = 40, T = 10, B = 24, vals = data.map(d => d.value), fmt = (v: number) => `${+v.toFixed(digits)}`
  const lo = kind === 'bar' ? 0 : Math.min(...vals), hi = Math.max(...vals), pad = kind === 'bar' ? 0 : (hi - lo) * .12 || Math.max(1, hi * .02)
  const y0 = kind === 'bar' ? 0 : lo - pad, y1 = hi + (kind === 'bar' ? hi * .06 || 1 : pad), Y = (v: number) => H - B - (v - y0) / (y1 - y0) * (H - B - T)
  const slot = (W - L - R) / data.length, X = (i: number) => kind === 'bar' ? L + slot * (i + .5) : data.length === 1 ? (L + W - R) / 2 : L + 6 + i / (data.length - 1) * (W - L - R - 12)
  const i = at ?? data.length - 1, cur = data[i]
  return <div className="card stack">
    <div aria-live="polite"><div className="big num">{fmt(cur.value)}<span style={{ fontSize: 18, letterSpacing: 0 }}> {unit}</span></div><div className="small sub" style={{ marginTop: 6 }}>{cur.label}</div></div>
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`${title}. ${data.length} entries, latest ${fmt(data.at(-1)!.value)} ${unit}`} style={{ touchAction: 'pan-y' }} onPointerDown={e => setAt(nearest(e, data.length, W, kind === 'bar' ? L + slot / 2 : L, kind === 'bar' ? R + slot / 2 : R))} onPointerMove={e => (e.buttons || e.pointerType === 'mouse') && setAt(nearest(e, data.length, W, kind === 'bar' ? L + slot / 2 : L, kind === 'bar' ? R + slot / 2 : R))} onPointerLeave={() => setAt(null)}>
      {ticks(y0, y1).map(t => <g key={t}><line x1={L} x2={W - R + 4} y1={Y(t)} y2={Y(t)} stroke="#303030" /><text x={W - R + 9} y={Y(t) + 4} fontSize="12" fill="#a6a6a6">{fmt(t)}</text></g>)}
      {kind === 'bar' ? data.map((d, k) => { const h = Math.max(d.value ? 2 : 0, H - B - Y(d.value)), w = Math.min(28, Math.max(2, slot - 3)); return <rect key={k} x={X(k) - w / 2} y={H - B - h} width={w} height={h} rx={Math.min(4, w / 2)} fill={color} opacity={at === null || at === k ? 1 : .45} /> })
        : <>{at !== null && <line x1={X(i)} x2={X(i)} y1={T} y2={H - B} stroke="#666" />}<polyline points={data.map((d, k) => `${X(k)},${Y(d.value)}`).join(' ')} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" /><circle cx={X(i)} cy={Y(cur.value)} r="5" fill={color} stroke="var(--card)" strokeWidth="2" /></>}
      <text x={L} y={H - 5} fontSize="12" fill="#a6a6a6">{data[0].label}</text>{data.length > 1 && <text x={W - R} y={H - 5} fontSize="12" fill="#a6a6a6" textAnchor="end">{data.at(-1)!.label}</text>}
    </svg>
    <button className="link small" style={{ alignSelf: 'flex-start' }} aria-expanded={table} onClick={() => setTable(!table)}>{table ? 'Hide values' : 'Show all values'}</button>
    {table && <table><thead><tr><th scope="col">Date</th><th scope="col">{title}</th></tr></thead><tbody className="num">{[...data].reverse().map((d, k) => <tr key={k}><td>{d.label}</td><td>{fmt(d.value)} {unit}</td></tr>)}</tbody></table>}
  </div>
}
export function Calendar({ days, label }: { days: { date: string; on: boolean }[]; label: string }) {
  return <div className="cal" role="img" aria-label={label}>{days.map((d, i) => <i key={d.date} className={`${d.on ? 'on' : ''} ${i === days.length - 1 ? 'today' : ''}`} />)}</div>
}
