import { KeyboardEvent, ReactNode, useState } from 'react'
import { Table2, ChartNoAxesColumn } from 'lucide-react'
import { Sheet } from '../lib/export'
import { exportItems, Fig, More, Panel, useWidth } from './kit'

function ticks(lo: number, hi: number, n = 4): number[] {
  if (hi === lo) hi = lo + 1
  const raw = (hi - lo) / n, p = 10 ** Math.floor(Math.log10(raw)), s = [1, 2, 2.5, 5, 10].map(x => x * p).find(x => x >= raw)!
  const out: number[] = []; for (let v = Math.floor(lo / s) * s; v < hi + s * .999; v += s) out.push(+v.toPrecision(12)); return out
}
export interface Line { name: string; color: string; vals: number[]; dash?: boolean; area?: boolean }
const Legend = ({ items }: { items: { name: string; color: string; kind?: string }[] }) => <div className="legend">{items.map(i => <span key={i.name}><i className={i.kind} style={i.kind === 'd' ? { borderColor: i.color } : { background: i.color }} />{i.name}</span>)}</div>

/** Lines over time with a crosshair. `split` is the first forecast index. */
export function LineChart({ lines, labels, fmt, axis, height = 210, split, onPick, zero = true, limit: refLine, label }: { lines: Line[]; labels: string[]; fmt: (v: number) => string; axis: (v: number) => string; height?: number; split?: number; onPick?: (i: number) => void; zero?: boolean; limit?: { v: number; name: string }; label: string }) {
  const [box, w] = useWidth<HTMLDivElement>(), [at, setAt] = useState<number | null>(null)
  const n = labels.length, all = [...lines.flatMap(l => l.vals), ...(refLine ? [refLine.v] : [])].filter(Number.isFinite)
  const mn = Math.min(...all), mx = Math.max(...all), t = ticks(zero ? Math.min(0, mn) : mn, zero ? Math.max(0, mx) : mx), lo = t[0], hi = t[t.length - 1]
  const L = Math.max(...t.map(x => axis(x).length)) * 6.2 + 10, R = 10, T = 8, B = 20, X = (i: number) => L + (n > 1 ? i * (w - L - R) / (n - 1) : 0), Y = (v: number) => T + (hi - v) / (hi - lo) * (height - T - B)
  const path = (v: number[]) => { let d = '', pen = false; v.forEach((y, i) => { if (Number.isFinite(y)) { d += `${pen ? 'L' : 'M'}${X(i).toFixed(1)},${Y(y).toFixed(1)}`; pen = true } else pen = false }); return d }
  const every = Math.ceil(n * 46 / (w - L - R))
  const key = (e: KeyboardEvent) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); setAt(Math.max(0, Math.min(n - 1, (at ?? (d > 0 ? -1 : n)) + d))) } else if (e.key === 'Enter' && at !== null) onPick?.(at) }
  return <><Legend items={lines.length > 1 ? lines.map(l => ({ name: l.name, color: l.color, kind: l.dash ? 'd' : '' })) : []} />
    <div className="chart" ref={box} tabIndex={0} role="img" aria-label={`${label}. Use the arrow keys to read values.`} onKeyDown={key} onBlur={() => setAt(null)} style={{ cursor: onPick ? 'pointer' : undefined }}
      onPointerMove={e => { const r = e.currentTarget.getBoundingClientRect(); setAt(Math.max(0, Math.min(n - 1, Math.round((e.clientX - r.left - L) / (w - L - R) * (n - 1))))) }} onPointerLeave={() => setAt(null)} onClick={() => at !== null && onPick?.(at)}>
      <svg height={height} viewBox={`0 0 ${w} ${height}`}>
        {split !== undefined && split < n && <g><rect x={X(split - .5)} y={T} width={Math.max(0, w - R - X(split - .5))} height={height - T - B} fill="var(--fc)" /><text x={w - R - 4} y={T + 11} textAnchor="end">Forecast</text></g>}
        {t.map(v => <g key={v}><line x1={L} x2={w - R} y1={Y(v)} y2={Y(v)} stroke={v === 0 ? 'var(--line2)' : 'var(--line)'} /><text x={L - 7} y={Y(v) + 3.5} textAnchor="end">{axis(v)}</text></g>)}
        {labels.map((l, i) => i % every === 0 && <text key={i} x={X(i)} y={height - 5} textAnchor={i === 0 ? 'start' : i > n - 1 - every / 2 ? 'end' : 'middle'}>{l}</text>)}
        {refLine && <g><line x1={L} x2={w - R} y1={Y(refLine.v)} y2={Y(refLine.v)} stroke="var(--ink2)" strokeWidth="1.5" strokeDasharray="6 4" /><text x={L + 4} y={Y(refLine.v) - 5}>{refLine.name}</text></g>}
        {lines.map(l => l.area && <path key={l.name + 'a'} d={`${path(l.vals)}L${X(n - 1)},${Y(Math.max(lo, 0))}L${X(0)},${Y(Math.max(lo, 0))}Z`} fill={l.color} opacity=".09" />)}
        {lines.map(l => <path key={l.name} d={path(l.vals)} fill="none" stroke={l.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" strokeDasharray={l.dash ? '5 4' : undefined} />)}
        {at !== null && <g><line x1={X(at)} x2={X(at)} y1={T} y2={height - B} stroke="var(--ink3)" />{lines.map(l => Number.isFinite(l.vals[at]) && <circle key={l.name} cx={X(at)} cy={Y(l.vals[at])} r="4" fill={l.color} stroke="var(--surface)" strokeWidth="2" />)}</g>}
      </svg>
      {at !== null && <div className="tip" style={{ top: 4, ...(X(at) > w / 2 ? { right: w - X(at) + 10 } : { left: X(at) + 10 }) }}><em>{labels[at]}{split !== undefined ? (at >= split ? ', forecast' : ', actual') : ''}</em>{lines.map(l => <div key={l.name}><i style={{ background: l.color }} />{l.name}<b>{fmt(l.vals[at])}</b></div>)}</div>}
    </div></>
}

export interface Step { id: string; label: string; v: number; total?: boolean }
/** Bridge from one total to another. Every step can be opened. */
export function Bridge({ steps, fmt, axis, height = 230, onPick, label }: { steps: Step[]; fmt: (v: number) => string; axis: (v: number) => string; height?: number; onPick?: (s: Step) => void; label: string }) {
  const [box, w] = useWidth<HTMLDivElement>(), [at, setAt] = useState<number | null>(null)
  let run = 0; const bars = steps.map(s => { const a = s.total ? 0 : run, b = s.total ? s.v : run + s.v; run = b; return { ...s, a, b } })
  const tops = bars.flatMap(b => (b.total ? [b.b] : [b.a, b.b])), mx = Math.max(...tops), mn = Math.min(...tops), pad = (mx - mn) * .25 || Math.abs(mx) * .1 || 1
  // The axis is cut so that steps are readable beside the totals; the axis labels show the range.
  const t = ticks(mn > 0 && mn - pad > 0 ? mn - pad : Math.min(0, mn), mx + pad * .15, 3), lo = t[0], hi = t[t.length - 1]
  const L = Math.max(...t.map(x => axis(x).length)) * 6.2 + 10, T = 16, B = 34, bw = (w - L - 4) / steps.length, k = Math.min(30, bw * .62), Y = (v: number) => T + (hi - v) / (hi - lo) * (height - T - B)
  const words = (s: string) => { const max = Math.max(5, Math.floor(bw / 5.5)), o: string[] = []; for (const x of s.split(' ')) { if (o.length && (o[o.length - 1] + ' ' + x).length <= max) o[o.length - 1] += ' ' + x; else o.push(x) } return o.slice(0, 2).map(x => (x.length > max ? x.slice(0, max - 1) + '…' : x)) }
  return <><Legend items={[{ name: 'Favourable', color: 'var(--up)', kind: 'b' }, { name: 'Unfavourable', color: 'var(--down)', kind: 'b' }, { name: 'Total', color: 'var(--tot)', kind: 'b' }]} /><div className="chart" ref={box} role="group" aria-label={label} onPointerLeave={() => setAt(null)}>
    <svg height={height} viewBox={`0 0 ${w} ${height}`}>
      {t.map(v => <g key={v}><line x1={L} x2={w} y1={Y(v)} y2={Y(v)} stroke="var(--line)" /><text x={L - 7} y={Y(v) + 3.5} textAnchor="end">{axis(v)}</text></g>)}
      {bars.map((b, i) => { const x = L + i * bw + (bw - k) / 2, y0 = Y(Math.max(b.total ? lo : b.a, b.b)), y1 = Y(Math.min(b.total ? lo : b.a, b.b)); return <g key={b.id} className="bar" tabIndex={0} role="button" aria-label={`${b.label}: ${fmt(b.v)}`} onPointerEnter={() => setAt(i)} onFocus={() => setAt(i)} onBlur={() => setAt(null)} onClick={() => onPick?.(b)} onKeyDown={e => e.key === 'Enter' && onPick?.(b)}>
        <rect className="hit" x={L + i * bw + 1} y={T - 12} width={bw - 2} height={height - T - B + 12} fill="transparent" rx="3" />
        <rect className="m" x={x} y={y0} width={k} height={Math.max(2, y1 - y0)} rx="2" fill={b.total ? 'var(--tot)' : b.v >= 0 ? 'var(--up)' : 'var(--down)'} />
        {i < bars.length - 1 && <line x1={x + k} x2={x + bw} y1={Y(b.b)} y2={Y(b.b)} stroke="var(--line2)" />}
        {bw > 42 && <text className="v" x={x + k / 2} y={y0 - 5} textAnchor="middle">{axis(b.v)}</text>}
        {words(b.label).map((s, j) => <text key={j} x={x + k / 2} y={height - B + 14 + j * 12} textAnchor="middle">{s}</text>)}</g> })}
    </svg>
    {at !== null && bars[at] && <div className="tip" style={{ top: 0, ...(at > steps.length / 2 ? { right: w - (L + at * bw) + 4 } : { left: L + (at + 1) * bw + 4 }) }}><div>{bars[at].label}<b>{fmt(bars[at].v)}</b></div></div>}
  </div></>
}

export interface Bar { id: string; label: string; v: number; v2?: number }
/** Horizontal bars around zero; a second value makes a two-sided sensitivity bar. */
export function HBars({ bars, fmt, onPick, names, label }: { bars: Bar[]; fmt: (v: number) => string; onPick?: (b: Bar) => void; names?: [string, string]; label: string }) {
  const mx = Math.max(...bars.flatMap(b => [Math.abs(b.v), Math.abs(b.v2 ?? 0)]), 1e-9), two = bars.some(b => b.v < 0 || b.v2 !== undefined)
  const seg = (v: number) => ({ position: 'absolute' as const, top: 5, height: 12, borderRadius: v < 0 ? '3px 0 0 3px' : '0 3px 3px 0', background: v < 0 ? 'var(--down)' : 'var(--up)', width: `${Math.abs(v) / mx * (two ? 50 : 100)}%`, ...(two ? (v < 0 ? { right: '50%' } : { left: '50%' }) : { left: 0 }) })
  return <div role="group" aria-label={label}>{names && <Legend items={[{ name: names[0], color: 'var(--up)', kind: 'b' }, { name: names[1], color: 'var(--down)', kind: 'b' }]} />}{bars.map(b => { const El = onPick ? 'button' : 'div'; return <El key={b.id} onClick={() => onPick?.(b)} title={`${b.label}: ${fmt(b.v)}${b.v2 !== undefined ? ` / ${fmt(b.v2)}` : ''}`} style={{ display: 'grid', gridTemplateColumns: `minmax(90px, 32%) minmax(0, 1fr) ${b.v2 !== undefined ? 124 : 76}px`, gap: 10, alignItems: 'center', width: '100%', textAlign: 'left', minHeight: 24 }}>
    <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{b.label}</span><span style={{ position: 'relative', height: 22, ...(two ? { background: 'linear-gradient(var(--line2),var(--line2)) center/1px 100% no-repeat' } : {}) }}><i style={seg(b.v)} />{b.v2 !== undefined && <i style={seg(b.v2)} />}</span>
    <span style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{fmt(b.v)}{b.v2 !== undefined && ` / ${fmt(b.v2)}`}</span></El> })}</div>
}

export function Spark({ vals, split }: { vals: number[]; split?: number }) {
  const W = 120, H = 22, v = vals.filter(Number.isFinite); if (v.length < 2) return null
  const lo = Math.min(...v), hi = Math.max(...v), X = (i: number) => 2 + i * (W - 6) / (vals.length - 1), Y = (y: number) => 3 + (hi - y) / (hi - lo || 1) * (H - 6), p = (a: number, b: number) => vals.slice(a, b).map((y, i) => `${i ? 'L' : 'M'}${X(a + i).toFixed(1)},${Y(y).toFixed(1)}`).join('')
  const e = split ?? vals.length - 1
  return <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden><path d={p(0, e + 1)} fill="none" stroke="var(--cmp)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" /></svg>
}

/** Chart panel with a table twin, so no figure is only reachable by hovering. */
export function ChartPanel({ title, sub, table, children, actions, name, className }: { title: string; sub?: string; table: Sheet; children: ReactNode; actions?: ReactNode; name: string; className?: string }) {
  const [t, st] = useState(false)
  return <Panel title={title} sub={sub} className={className} actions={<>{actions}<button type="button" className="btn icon ghost" aria-label={t ? 'Show chart' : 'Show as table'} title={t ? 'Show chart' : 'Show as table'} onClick={() => st(!t)}>{t ? <ChartNoAxesColumn size={15} /> : <Table2 size={15} />}</button><More items={() => exportItems(name, () => [table])} label="Export options" /></>}>
    {t ? <div className="scroll" style={{ maxHeight: 270, margin: '0 -14px -12px' }}><table><thead><tr>{table.head.map((h, i) => <th key={i} className={i ? 'n' : ''}>{h}</th>)}</tr></thead><tbody>{table.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={j ? 'n' : ''}>{typeof c === 'number' ? <Fig v={c} /> : c}</td>)}</tr>)}</tbody></table></div> : children}
  </Panel>
}
