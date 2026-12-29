// Original figure drawn for Omni. Each half is drawn once and mirrored.
const FRONT: Record<string, string[]> = {
  traps: ['M49 27 L49 33 L36 36 Q43 33 45 27Z'],
  frontDelts: ['M35 37 Q28 38 27 47 Q31 48 34 44 Q36 40 38 37Z'], sideDelts: ['M33 37 Q24 38 23 49 Q24 53 26 50 Q26 41 33 37Z'],
  chest: ['M49 38 L39 37.5 Q34 43 34 49 Q37 56 45 55 Q49 54 49 51Z'],
  biceps: ['M26 51 Q31 50 33 48 Q34 56 31 65 Q27 67 25 64 Q24 57 26 51Z'], forearms: ['M24.5 67 Q28 69 30.5 67 Q30 78 25.5 89 L21.5 88 Q21 76 24.5 67Z'],
  abs: ['M49 56 L42 57 Q41 70 43 84 L49 91Z'], abductors: ['M35 88 Q31 94 31.5 102 L35 99 Q36 93 38 90Z'],
  quads: ['M37 92 Q31 104 32 120 Q33 133 37 138 L43 137 Q46 122 45 108 Q42 98 37 92Z'], adductors: ['M40 92 L49 95 L48.5 110 Q47 118 46.5 119 Q47 106 40 92Z'],
  calves: ['M35 147 Q32 157 35 170 L37.5 176 Q38 160 37.5 147Z','M43 147 Q46 157 43 172 L41.5 176 Q41 160 41.5 147Z'],
}
const BACK: Record<string, string[]> = {
  traps: ['M49 26 L45.5 27 Q44 32 36 36 L49 52Z'], rearDelts: ['M35 37 Q24 38 23 49 Q29 49 33 45 Q36 41 39 38.5Z'],
  upperBack: ['M40 41 L49 54 L49 64 Q41 62 36 54 Q35 47 40 41Z'], lats: ['M35 53 Q40 63 49 66 L49 78 Q41 80 38 74 Q34 64 35 53Z'],
  triceps: ['M25 51 Q30 51 33 48 Q34 57 31 66 Q27 68 25 65 Q23 58 25 51Z'], forearms: ['M24.5 68 Q28 70 30.5 68 Q30 78 25.5 89 L21.5 88 Q21 76 24.5 68Z'],
  lowerBack: ['M49 80 L40 80 Q41 86 49 91Z'], glutes: ['M49 92 Q41 86 36 90 Q31 97 33 105 Q40 111 49 106Z'],
  hamstrings: ['M33 108 Q40 113 48 109 Q47 126 44 139 L36 139 Q32 124 33 108Z'], calves: ['M36 144 Q31 156 35 167 L39 172 L43 167 Q47 156 44 144 Q40 148 36 144Z'],
}
const SHAPE = 'M50 5 C43 5 41 11 42 18 Q43 24 45 26 Q44 31 36 34 Q24 36 22 49 Q21 60 21 70 Q18 80 19 90 Q18 98 21 101 Q25 101 26 92 Q31 80 32 70 L34 60 Q38 74 36 86 Q30 98 31 118 Q32 132 35 141 Q31 154 34 170 L35 181 Q32 187 35 189 L42 189 Q43 184 42 178 Q46 160 45 142 Q48 124 50 106Z'
export function Body({ level, side = 'both', label, size = 1 }: { level: Record<string, number>; side?: 'front'|'back'|'both'; label: string; size?: number }) {
  const l: Record<string, number> = { ...level }
  if (l.shoulders) for (const k of ['frontDelts','sideDelts','rearDelts']) l[k] = Math.max(l[k] ?? 0, l.shoulders)
  const half = (set: Record<string, string[]>) => <><path d={SHAPE} fill="#2b2b2b" />{Object.entries(set).flatMap(([m, ds]) => ds.map((d, i) => <path key={m + i} d={d} fill={l[m] ? 'var(--orange)' : '#454545'} fillOpacity={l[m] ? .3 + .7 * Math.min(1, l[m]) : 1} stroke="#161616" strokeWidth=".7" />))}</>
  const fig = (set: Record<string, string[]>, x: number) => <g transform={`translate(${x} 0)`}>{half(set)}<g transform="matrix(-1 0 0 1 100 0)">{half(set)}</g></g>
  return <svg viewBox={side === 'both' ? '14 0 156 194' : '14 0 72 194'} width={(side === 'both' ? 156 : 72) * size} role="img" aria-label={label} style={{ maxWidth: '100%', height: 'auto', display: 'block' }}>{side !== 'back' && fig(FRONT, 0)}{side !== 'front' && fig(BACK, side === 'both' ? 84 : 0)}</svg>
}
export const sideOf = (m: string): 'front'|'back' => m in FRONT && !['traps','calves','forearms'].includes(m) ? 'front' : 'back'
