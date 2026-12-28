import { ClipboardEvent, KeyboardEvent, ReactNode, useEffect, useRef, useState } from 'react'
import { toast } from '../store'
import { copyText, MenuItem, More, openMenu } from './kit'

export interface SRow { key: string; label: ReactNode; text: string; title?: string; depth?: number; cls?: string; tag?: ReactNode }
export interface SCol { key: string; label: string; sub?: string; cls?: string }
type P = [number, number]
/** Editable grid: range selection, typing, paste, fill right, full keyboard control. The owner supplies values and applies changes. */
export function Sheet({ first, rows, cols, val, show, edit, can, parse, put, menu, label, foot, onRow, bar = true }: {
  first: string; rows: SRow[]; cols: SCol[]; label: string; bar?: boolean
  val: (r: number, c: number) => number; show: (r: number, c: number) => ReactNode; edit: (r: number, c: number) => string; can: (r: number, c: number) => string | null
  parse: (r: number, c: number, text: string) => number | null; put: (list: [number, number, number][], what: string) => void
  menu?: (cells: P[], at: P) => MenuItem[]; foot?: ReactNode; onRow?: (r: number) => void
}) {
  const [a0, setA] = useState<P>([0, 0]), [b0, setB] = useState<P>([0, 0]), [ed, setEd] = useState<string | null>(null), [inBar, setBar] = useState(false), ref = useRef<HTMLDivElement>(null), drag = useRef(false), live = useRef(false); live.current = ed !== null
  const R = rows.length, C = cols.length, cl = (p: P): P => [Math.max(0, Math.min(R - 1, p[0])), Math.max(0, Math.min(C - 1, p[1]))], a = cl(a0), b = cl(b0)
  const r0 = Math.min(a[0], b[0]), r1 = Math.max(a[0], b[0]), c0 = Math.min(a[1], b[1]), c1 = Math.max(a[1], b[1])
  const cells: P[] = []; for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) cells.push([r, c])
  const some = R > 0 && C > 0, nums = some ? cells.map(([r, c]) => val(r, c)).filter(Number.isFinite) : [], sum = nums.reduce((x, y) => x + y, 0)
  useEffect(() => { ref.current?.querySelector('td.act')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }, [b[0], b[1]])
  const move = (dr: number, dc: number, ext: boolean) => { const p = cl([b[0] + dr, b[1] + dc]); setB(p); if (!ext) setA(p) }
  const begin = (t?: string) => { const w = can(...b); if (w) return toast(w, 'bad'); setBar(false); setA(b); setEd(t ?? edit(...b)) }
  const commit = (mv: P, leaving = false) => {
    if (ed === null || !live.current) return
    const n = parse(b[0], b[1], ed); if (n === null && ed.trim()) { toast(`“${ed}” isn’t a value.`, 'bad'); if (leaving) { live.current = false; setEd(null) } return }
    live.current = false // moving focus blurs the input, which would commit a second time
    setEd(null); if (n !== null && ed !== edit(...b)) put([[b[0], b[1], n]], 'Edited values'); move(mv[0], mv[1], false); if (!leaving) ref.current?.focus({ preventScroll: true })
  }
  const apply = (l: [number, number, number][], what: string) => { const ok = l.filter(([r, c]) => !can(r, c)); if (!ok.length) return toast(l.length ? can(l[0][0], l[0][1])! : 'Select two or more columns to fill across.', 'bad'); put(ok, what) }
  const fill = () => { const l: [number, number, number][] = []; for (let r = r0; r <= r1; r++) for (let c = c0 + 1; c <= c1; c++) l.push([r, c, val(r, c0)]); apply(l, 'Filled right') }
  const tsv = () => { const o: string[] = []; for (let r = r0; r <= r1; r++) o.push(Array.from({ length: c1 - c0 + 1 }, (_, i) => edit(r, c0 + i)).join('\t')); return o.join('\n') }
  const items = (): MenuItem[] => [{ label: 'Edit value', hint: 'Enter', off: !!can(...b), run: () => begin() }, { label: 'Fill right', hint: 'Ctrl R', off: c0 === c1, run: fill }, { label: 'Copy', hint: 'Ctrl C', run: () => copyText(tsv()) }, { label: 'Clear', hint: 'Delete', off: cells.every(x => can(...x)), run: () => apply(cells.map(([r, c]) => [r, c, 0]), 'Cleared values') }, ...(menu ? ['line' as const, ...menu(cells, b)] : [])]
  const key = (x: KeyboardEvent) => {
    if (ed !== null || !some) return
    const k = x.key, mod = x.metaKey || x.ctrlKey
    if (mod) { if (k.toLowerCase() === 'r') { x.preventDefault(); fill() } if (k.toLowerCase() === 'a') { x.preventDefault(); setA([0, 0]); setB([R - 1, C - 1]) } return }
    const d = { ArrowDown: [1, 0], ArrowUp: [-1, 0], ArrowRight: [0, 1], ArrowLeft: [0, -1], PageDown: [10, 0], PageUp: [-10, 0], Home: [0, -C], End: [0, C] }[k]
    if (d) { x.preventDefault(); return move(d[0], d[1], x.shiftKey) }
    if (k === 'Enter' || k === 'F2') { x.preventDefault(); return begin() }
    if (k === 'Delete' || k === 'Backspace') { x.preventDefault(); return apply(cells.map(([r, c]) => [r, c, 0]), 'Cleared values') }
    if ((k === 'F10' && x.shiftKey) || k === 'ContextMenu') { x.preventDefault(); const t = ref.current!.querySelector('td.act')!.getBoundingClientRect(); return openMenu({ x: t.left, y: t.bottom }, items()) }
    if (k.length === 1 && !x.altKey && /[\d=+\-*/(.]/.test(k)) { x.preventDefault(); begin(k) }
  }
  const paste = (x: ClipboardEvent) => {
    if (ed !== null || !some) return; x.preventDefault()
    const g = x.clipboardData.getData('text/plain').replace(/\r?\n$/, '').split(/\r?\n/).map(l => l.split('\t')), one = g.length === 1 && g[0].length === 1, l: [number, number, number][] = []; let bad = 0
    const add = (r: number, c: number, t: string) => { if (r >= R || c >= C) return; const n = parse(r, c, t); if (n === null) { if (t.trim()) bad++ } else l.push([r, c, n]) }
    if (one) cells.forEach(([r, c]) => add(r, c, g[0][0])); else g.forEach((q, i) => q.forEach((t, j) => add(r0 + i, c0 + j, t)))
    if (bad) toast(`${bad} pasted ${bad === 1 ? 'value isn’t a number and was' : 'values aren’t numbers and were'} skipped.`, 'bad')
    if (l.length) apply(l, 'Pasted values')
  }
  const where = some ? `${rows[b[0]].text}, ${cols[b[1]].label}` : '', lock = some ? can(...b) : ''
  return <>
    {bar && <div className="fbar"><b title={where}>{where}</b><input className="in" id="sheet-bar" aria-label="Cell value" disabled={!!lock || !some} title={lock ?? undefined} value={some ? ed ?? edit(...b) : ''} onFocus={() => { setBar(true); setA(b); setEd(edit(...b)) }} onChange={x => setEd(x.target.value)} onKeyDown={x => { if (x.key === 'Enter') { x.preventDefault(); commit([1, 0]) } else if (x.key === 'Escape') { setEd(null); ref.current?.focus() } }} onBlur={() => inBar && commit([0, 0], true)} /><More items={items} label="Selection actions" /></div>}
    <div className="scroll stick plan grow" ref={ref} tabIndex={0} role="grid" aria-label={label} onKeyDown={key} onPaste={paste} onCopy={x => { if (ed === null && some) { x.preventDefault(); x.clipboardData.setData('text/plain', tsv()); toast(`${cells.length} ${cells.length === 1 ? 'cell' : 'cells'} copied`) } }} onPointerUp={() => (drag.current = false)} onPointerLeave={() => (drag.current = false)}>
      <table><thead><tr><th>{first}</th>{cols.map(c => <th key={c.key} className={`n ${c.cls ?? ''}`}>{c.label}{c.sub && <small>{c.sub}</small>}</th>)}</tr></thead>
        <tbody>{rows.map((q, r) => <tr key={q.key} className={q.cls}><td style={{ paddingLeft: 14 + (q.depth ?? 0) * 14 }} title={q.title ?? q.text}>{onRow ? <button type="button" className="rowb" onClick={() => onRow(r)}>{q.label}</button> : q.label}{q.tag}</td>{cols.map((c, k) => {
          const act = r === b[0] && k === b[1], ro = !!can(r, k), rng = r >= r0 && r <= r1 && k >= c0 && k <= c1
          return <td key={c.key} role="gridcell" aria-selected={rng} className={`n ${ro ? 'ro' : 'inp'} ${rng && cells.length > 1 ? 'rng' : ''} ${act ? 'act' : ''} ${act && ed !== null && !inBar ? 'e' : ''}`} onDoubleClick={() => begin()} onContextMenu={e => openMenu(e, items())}
            onPointerDown={e => { if (act && ed !== null) return; if (e.button === 2 && rng) return; if (ed !== null) commit([0, 0], true); drag.current = e.button === 0; setB([r, k]); if (!e.shiftKey) setA([r, k]) }} onPointerEnter={() => drag.current && setB([r, k])}>
            {show(r, k)}{act && ed !== null && !inBar && <input autoFocus aria-label={where} value={ed} onChange={e => setEd(e.target.value)} onFocus={e => { if (ed.length > 1) e.target.select() }} onBlur={() => commit([0, 0], true)} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); commit([e.shiftKey ? -1 : 1, 0]) } else if (e.key === 'Tab') { e.preventDefault(); commit([0, e.shiftKey ? -1 : 1]) } else if (e.key === 'Escape') { setEd(null); ref.current?.focus() } }} />}</td> })}</tr>)}</tbody></table></div>
    <div className="foot"><span>{foot}</span>{nums.length > 1 && <span className="r">Sum <b>{sum.toLocaleString('en-US', { maximumFractionDigits: 2 })}</b>&ensp;Average <b>{(sum / nums.length).toLocaleString('en-US', { maximumFractionDigits: 2 })}</b>&ensp;Count <b>{nums.length}</b></span>}</div>
  </>
}
