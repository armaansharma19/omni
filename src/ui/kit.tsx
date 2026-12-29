import { useEffect, useRef, useState, type ReactNode } from 'react'
const P: Record<string, ReactNode> = {
  home: <path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z" />, lift: <path d="M3 10v4M6 7v10M18 7v10M21 10v4M6 12h12" />, plus: <path d="M12 5v14M5 12h14" />, minus: <path d="M5 12h14" />,
  steps: <path d="M4 20V15M10 20V11M16 20V7M22 20H2" />, more: <path d="M4 7h16M4 12h16M4 17h16" />, back: <path d="m14.5 5-7 7 7 7" />, next: <path d="m9.5 5 7 7-7 7" />, check: <path d="m5 12.5 4.5 4.5L19 7.5" />, close: <path d="m6 6 12 12M18 6 6 18" />,
  warn: <path d="M12 4 2.8 19.5h18.4zM12 10v4M12 16.8v.2" />, up: <path d="m6 14 6-6 6 6" />, down: <path d="m6 10 6 6 6-6" />, trash: <path d="M5 7h14M10 7V4.5h4V7M7 7l.8 12.5h8.4L17 7" />, swap: <path d="M5 8h13l-3-3M19 16H6l3 3" />, search: <><circle cx="11" cy="11" r="6" /><path d="m20 20-4.5-4.5" /></>, star: <path d="m12 4 2.4 5.1 5.6.7-4.1 3.9 1 5.5-4.9-2.7-4.9 2.7 1-5.5L4 9.8l5.6-.7z" />,
}
export const Icon = ({ n, fill }: { n: string; fill?: boolean }) => <svg viewBox="0 0 24 24" fill={fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{P[n]}</svg>
export const go = (to: string) => { location.hash = to }
export function useRoute() {
  const read = () => location.hash.replace(/^#/, '') || '/'
  const [r, set] = useState(read)
  useEffect(() => { const f = () => { set(read()); scrollTo(0, 0) }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  return r
}
export function Head({ title, back, right, sub }: { title: string; back?: string | (() => void); right?: ReactNode; sub?: ReactNode }) {
  return <header style={{ marginBottom: 20 }}>{(back || right) && <div className="row between" style={{ margin: '-8px -10px 4px' }}>{back ? <button className="icon" aria-label="Back" onClick={() => typeof back === 'string' ? go(back) : back()}><Icon n="back" /></button> : <span />}{right}</div>}<h1>{title}</h1>{sub && <p className="sub" style={{ marginTop: 6 }}>{sub}</p>}</header>
}
export function Section({ title, to, children, linkText = 'See all' }: { title: string; to?: string; children: ReactNode; linkText?: string }) {
  return <section><div className="sec"><h2>{title}</h2>{to && <a className="link small" href={'#' + to} aria-label={`${linkText}: ${title}`}>{linkText}</a>}</div>{children}</section>
}
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null), close = useRef(onClose); close.current = onClose
  useEffect(() => {
    const was = document.activeElement as HTMLElement | null, el = ref.current!; el.focus()
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current()
      if (e.key === 'Tab') { const f = [...el.querySelectorAll<HTMLElement>('button,input,select,textarea,a[href]')].filter(x => !x.hasAttribute('disabled')); const a = f[0], z = f.at(-1); if (e.shiftKey && (document.activeElement === a || document.activeElement === el)) { e.preventDefault(); z?.focus() } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a?.focus() } }
    }
    addEventListener('keydown', key); document.body.style.overflow = 'hidden'
    return () => { removeEventListener('keydown', key); document.body.style.overflow = ''; was?.focus?.() }
  }, [])
  return <><div className="scrim" onClick={onClose} /><div className="sheet" role="dialog" aria-modal="true" aria-label={title} ref={ref} tabIndex={-1}><div className="row between" style={{ marginBottom: 12 }}><h2>{title}</h2><button className="icon" aria-label="Close" onClick={onClose}><Icon n="close" /></button></div>{children}</div></>
}
export function Options<T extends string | number>({ label, value, onChange, options }: { label: string; value: T | undefined; onChange: (v: T) => void; options: { v: T; t: string; d?: string }[] }) {
  return <div role="radiogroup" aria-label={label} className="stack">{options.map(o => <button key={String(o.v)} role="radio" aria-checked={value === o.v} className="opt" onClick={() => onChange(o.v)}><div className="strong">{o.t}</div>{o.d && <div className="small sub" style={{ marginTop: 3 }}>{o.d}</div>}</button>)}</div>
}
export const Seg = <T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: [T, string][]; label: string }) => <div className="seg" role="group" aria-label={label}>{options.map(([v, t]) => <button key={v} aria-pressed={v === value} onClick={() => onChange(v)}>{t}</button>)}</div>
export const Chips = ({ all, on, onChange }: { all: [string, string][]; on: string[]; onChange: (v: string[]) => void }) => <div className="chips">{all.map(([v, t]) => <button key={v} className="chip" aria-pressed={on.includes(v)} onClick={() => onChange(on.includes(v) ? on.filter(x => x !== v) : [...on, v])}>{t}</button>)}</div>
export function NumberField({ label, value, onChange, suffix, min = 0, max = 100000, int }: { label: string; value: number | undefined; onChange: (v: number | undefined) => void; suffix?: string; min?: number; max?: number; int?: boolean }) {
  const [t, setT] = useState(value === undefined ? '' : String(value))
  useEffect(() => { if (parse(t) !== value) setT(value === undefined ? '' : String(value)) }, [value])
  const v = parse(t), bad = t !== '' && (v === undefined || v < min || v > max)
  return <label className="field"><span>{label}{suffix ? ` (${suffix})` : ''}</span><input inputMode={int ? 'numeric' : 'decimal'} value={t} aria-invalid={bad} onChange={e => { setT(e.target.value); const n = parse(e.target.value); onChange(n !== undefined && n >= min && n <= max ? n : undefined) }} />{bad && <span role="alert" style={{ color: 'var(--bad)' }}>Enter a number from {min} to {max}.</span>}</label>
}
export const parse = (t: string): number | undefined => { const n = Number(t.trim().replace(',', '.')); return t.trim() === '' || !Number.isFinite(n) ? undefined : n }
export const Stepper = ({ value, onChange, min, max, label }: { value: number; onChange: (v: number) => void; min: number; max: number; label: string }) => <div className="row" role="group" aria-label={label}><button className="icon" style={{ background: 'var(--card2)' }} aria-label={`Fewer ${label}`} disabled={value <= min} onClick={() => onChange(value - 1)}><Icon n="minus" /></button><span className="num strong" style={{ minWidth: 28, textAlign: 'center' }} aria-live="polite">{value}</span><button className="icon" style={{ background: 'var(--card2)' }} aria-label={`More ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)}><Icon n="plus" /></button></div>
let toastSet: (t: string | null) => void = () => {}
export const toast = (t: string) => toastSet(t)
export function Toast() { const [t, set] = useState<string | null>(null); toastSet = set; useEffect(() => { if (!t) return; const x = setTimeout(() => set(null), 3200); return () => clearTimeout(x) }, [t]); return <div aria-live="polite">{t && <div className="toast">{t}</div>}</div> }
const LB = 2.2046226
export const toUnit = (kg: number, u: 'kg'|'lb') => u === 'lb' ? Math.round(kg * LB * 10) / 10 : Math.round(kg * 100) / 100
export const fromUnit = (v: number, u: 'kg'|'lb') => u === 'lb' ? v / LB : v
export const w = (kg: number, u: 'kg'|'lb') => `${toUnit(kg, u)} ${u}`
export const day = (iso: string) => new Date(iso.length === 10 ? iso + 'T12:00' : iso).toLocaleDateString('en', { month: 'short', day: 'numeric' })
