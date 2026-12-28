import { ClipboardEvent, KeyboardEvent, useMemo, useRef, useState, useEffect } from 'react'
import { Lock, Redo2, Send, Undo2 } from 'lucide-react'
import { ACCOUNTS, ACCT, entity, LAST_ACTUAL, MON, monthLabel, yearMonths, yearOf } from '../model/dims'
import { cube, editKey, LIVE } from '../model/engine'
import { backtest, Method, METHODS, predict } from '../model/plans'
import { parseEntry, spread } from '../lib/calc'
import { full, num } from '../lib/format'
import { attempt, canEditVersion, cloneName, createVersion, editPlan, getState, nav, scopeOf, stepHistory, submitVersion, toast, undoDepth, useCan, useIntent, useS } from '../store'
import { openDrill } from '../ui/drill'
import { ask, copyText, Dialog, ExportBtn, Fig, Head, MenuItem, More, openMenu, Sel, Status } from '../ui/kit'
import { EntityOptions } from '../ui/shell'

const ROWS = [...ACCOUNTS.filter(a => a.stmt === 'IS' && !['FIN', 'INT_EXP', 'INT_INC', 'PBT', 'TAX', 'EBIT', 'DA'].includes(a.id)).map(a => a.id), 'NI', 'FCF', 'CASH'].filter((x, i, a) => a.lastIndexOf(x) === i)
type P = [number, number]
export function Planning() {
  const s = useS(), can = useCan('plan.edit'), manage = useCan('version.manage'), sc = scopeOf(s)
  const [vid0, setV] = useState(s.currentFc), v = s.versions.find(x => x.id === vid0) ?? s.versions[0], vid = v.id
  const [ent0, setE] = useState(() => (s.ctx.ent.length === 2 && sc.includes(s.ctx.ent) && s.ctx.ent !== 'NA' ? s.ctx.ent : sc[0])), ent = sc.includes(ent0) ? ent0 : sc[0], e = entity(ent), unit = ent === 'JP' ? 1e6 : 1e3
  const [yr0, setY] = useState(2027), yrs = [2026, 2027].filter(y => (y - 2025) * 12 <= v.to), yr = yrs.includes(yr0) ? yr0 : yrs[0], ms = yearMonths(yr)
  const [a, setA] = useState<P>([1, 0]), [b, setB] = useState<P>([1, 0]), [ed, setEd] = useState<string | null>(null), [bar, setBar] = useState(false), [dlg, setDlg] = useState<'pct' | 'py' | 'fit' | null>(null), [meth, setMeth] = useState<Method>('seasonal'), [dv, setDv] = useState('3')
  const ref = useRef<HTMLDivElement>(null), drag = useRef(false)
  useIntent('planning', i => { setV(i.ver); setE(i.ent); setY(yearOf(Math.max(12, i.month))); const p: P = [ROWS.indexOf(i.acct), i.month % 12]; setA(p); setB(p); setTimeout(() => ref.current?.focus(), 30) })
  const c = cube(s, vid, [ent], 'LOCAL'), val = (r: number, k: number) => (k < 12 ? c[ROWS[r]][ms[k]] : ROWS[r] === 'CASH' ? c.CASH[ms[11]] : ms.reduce((t, m) => t + c[ROWS[r]][m], 0))
  const openV = can && canEditVersion(v), inWin = (m: number) => m >= v.from && m <= v.to
  const okCell = (r: number, k: number) => openV && !!ACCT[ROWS[r]].input && (k < 12 ? inWin(ms[k]) : ms.some(inWin))
  const isEd = (r: number, k: number) => k < 12 && s.edits[vid]?.[editKey(ent, ROWS[r], ms[k])] !== undefined && inWin(ms[k])
  const [r0, r1] = [Math.min(a[0], b[0]), Math.max(a[0], b[0])], [c0, c1] = [Math.min(a[1], b[1]), Math.max(a[1], b[1])], inR = (r: number, k: number) => r >= r0 && r <= r1 && k >= c0 && k <= c1
  const cells: P[] = []; for (let r = r0; r <= r1; r++) for (let k = c0; k <= c1; k++) cells.push([r, k])
  const nums = cells.map(([r, k]) => val(r, k) / unit), sum = nums.reduce((x, y) => x + y, 0)
  useEffect(() => { ref.current?.querySelector('td.act')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }, [b[0], b[1]])

  /** Turn target values into cell changes; a full-year value is spread over the open months. */
  const change = (list: [number, number, number][], label: string) => {
    const ch: Record<string, number | null> = {}
    for (const [r, k, x] of list) {
      if (!okCell(r, k)) continue
      if (k < 12) ch[editKey(ent, ROWS[r], ms[k])] = x
      else { const om = ms.filter(inWin), fixed = ms.filter(m => !inWin(m)).reduce((t, m) => t + c[ROWS[r]][m], 0); spread(om.map(m => c[ROWS[r]][m]), x - fixed).forEach((y, i) => (ch[editKey(ent, ROWS[r], om[i])] = y)) }
    }
    if (!Object.keys(ch).length) return toast(why(), 'bad')
    const n = attempt(() => editPlan(vid, ch, label)); if (n && n > 1) toast(`${n} cells updated`, 'ok', () => attempt(() => stepHistory(vid, 'undo')))
  }
  const why = () => (!can ? 'Your role can’t edit plans.' : !openV ? `${v.name} is ${v.status === 'Draft' ? 'locked' : v.status.toLowerCase()}. Create a copy to change it.` : 'These cells are actuals or calculated, so they can’t be typed over.')
  const begin = (t?: string) => { if (!okCell(...b)) return toast(why(), 'bad'); setBar(false); setA(b); setEd(t ?? String(+(val(...b) / unit).toFixed(3))) }
  const commit = (mv: P = [1, 0], leaving = false) => {
    if (ed === null) return
    const cur = val(...b), n = parseEntry(ed, cur, unit)
    if (n === null && ed.trim()) { toast(`“${ed}” isn’t a value. Try 1250, 1.2m, +3% or =100*1.05.`, 'bad'); if (leaving) setEd(null); return }
    setEd(null); if (n !== null && Math.abs(n - cur) >= .5) change([[b[0], b[1], n]], b[1] === 12 ? 'Spread annual total' : 'Edited plan')
    move(mv[0], mv[1], false); ref.current?.focus()
  }
  const move = (dr: number, dc: number, ext: boolean) => { const p: P = [Math.max(0, Math.min(ROWS.length - 1, b[0] + dr)), Math.max(0, Math.min(12, b[1] + dc))]; setB(p); if (!ext) setA(p) }
  const hist = (d: 'undo' | 'redo') => { const n = attempt(() => stepHistory(vid, d)); if (n === 0) toast(`Nothing to ${d}`) }
  const fill = () => { const l: [number, number, number][] = []; for (let r = r0; r <= r1; r++) for (let k = c0 + 1; k <= Math.min(11, c1); k++) l.push([r, k, val(r, c0)]); l.length ? change(l, 'Filled right') : toast('Select two or more months to fill across.', 'bad') }
  const restore = () => { const ch: Record<string, null> = {}; for (const [r, k] of cells) for (const m of k < 12 ? [ms[k]] : ms) if (s.edits[vid]?.[editKey(ent, ROWS[r], m)] !== undefined) ch[editKey(ent, ROWS[r], m)] = null; Object.keys(ch).length ? attempt(() => editPlan(vid, ch, 'Restored original values')) : toast('These cells already hold their original values.') }
  const key = (x: KeyboardEvent) => {
    if (ed !== null) return
    const mod = x.metaKey || x.ctrlKey, k = x.key
    if (mod) { const f = { z: () => hist(x.shiftKey ? 'redo' : 'undo'), y: () => hist('redo'), r: fill, a: () => { setA([0, 0]); setB([ROWS.length - 1, 12]) } }[k.toLowerCase()]; if (f) { x.preventDefault(); f() } return }
    const arrow = { ArrowDown: [1, 0], ArrowUp: [-1, 0], ArrowRight: [0, 1], ArrowLeft: [0, -1], PageDown: [10, 0], PageUp: [-10, 0] }[k]
    if (arrow) { x.preventDefault(); return move(arrow[0], arrow[1], x.shiftKey) }
    if (k === 'Tab') { if (!x.shiftKey && b[1] < 12) { x.preventDefault(); move(0, 1, false) } else if (x.shiftKey && b[1] > 0) { x.preventDefault(); move(0, -1, false) } return }
    if (k === 'Home') { x.preventDefault(); return move(0, -12, x.shiftKey) } if (k === 'End') { x.preventDefault(); return move(0, 12, x.shiftKey) }
    if (k === 'Enter' || k === 'F2') { x.preventDefault(); return begin() }
    if (k === 'Delete' || k === 'Backspace') { x.preventDefault(); return change(cells.map(([r, q]) => [r, q, 0]), 'Cleared cells') }
    if ((k === 'F10' && x.shiftKey) || k === 'ContextMenu') { x.preventDefault(); const t = ref.current!.querySelector('td.act')!.getBoundingClientRect(); return openMenu({ x: t.left, y: t.bottom }, menu()) }
    if (k.length === 1 && !x.altKey && /[\d=+\-*/(.]/.test(k)) { x.preventDefault(); begin(k) }
  }
  const tsv = () => { const o: string[] = []; for (let r = r0; r <= r1; r++) { const l: string[] = []; for (let k = c0; k <= c1; k++) l.push(String(+(val(r, k) / unit).toFixed(3))); o.push(l.join('\t')) } return o.join('\n') }
  const paste = (x: ClipboardEvent) => {
    if (ed !== null) return; x.preventDefault()
    const g = x.clipboardData.getData('text/plain').replace(/\r?\n$/, '').split(/\r?\n/).map(l => l.split('\t')), one = g.length === 1 && g[0].length === 1, l: [number, number, number][] = []; let bad = 0
    const put = (r: number, k: number, t: string) => { if (r >= ROWS.length || k > 12) return; const n = parseEntry(t, val(r, k), unit); if (n === null) { if (t.trim()) bad++ } else l.push([r, k, n]) }
    if (one) cells.forEach(([r, k]) => put(r, k, g[0][0])); else g.forEach((row, i) => row.forEach((t, j) => put(r0 + i, c0 + j, t)))
    if (bad) toast(`${bad} pasted ${bad === 1 ? 'value isn’t a number and was' : 'values aren’t numbers and were'} skipped.`, 'bad')
    if (l.length) change(l, 'Pasted values')
  }
  const menu = (): MenuItem[] => { const any = cells.some(([r, k]) => okCell(r, k)); return [
    { label: 'Edit value', hint: 'Enter', off: !okCell(...b), run: () => begin() }, { label: 'Adjust by percentage', off: !any, run: () => { setDv('3'); setDlg('pct') } }, { label: 'Fill right', hint: 'Ctrl R', off: !any || c1 === c0, run: fill }, { label: 'Copy prior year with growth', off: !any, run: () => { setDv('4'); setDlg('py') } }, { label: 'Predict from history', off: !any, run: () => { setMeth(best(ROWS[b[0]])); setDlg('fit') } }, 'line',
    { label: 'Copy', hint: 'Ctrl C', run: () => copyText(tsv()) }, { label: 'Restore original values', off: !openV, run: restore }, 'line',
    { label: 'Drill down', run: () => openDrill(ROWS[b[0]], b[1] < 12 ? [ms[b[1]]] : ms, ent, vid) }] }
  const hist0 = (id: string) => Array.from(cube(s, LIVE, [ent], 'LOCAL')[id].slice(0, LAST_ACTUAL + 1)), best = (id: string) => METHODS.map(x => ({ id: x.id, e: backtest(hist0(id), x.id) })).sort((x, y) => x.e - y.e)[0].id
  /** Forecast the open cells of each selected account from its actuals. */
  const fit = () => {
    setDlg(null); const l: [number, number, number][] = []
    for (let r = r0; r <= r1; r++) { if (!ACCT[ROWS[r]].input) continue; const f = predict(hist0(ROWS[r]), 35 - LAST_ACTUAL, meth), at = (m: number) => (m > LAST_ACTUAL ? f[m - LAST_ACTUAL - 1] : c[ROWS[r]][m]); if (c0 === 12) l.push([r, 12, ms.reduce((t, m) => t + (inWin(m) ? at(m) : c[ROWS[r]][m]), 0)]); else for (let k = c0; k <= Math.min(11, c1); k++) if (ms[k] > LAST_ACTUAL) l.push([r, k, at(ms[k])]) }
    change(l, `Predicted from history: ${METHODS.find(x => x.id === meth)!.name.toLowerCase()}`); ref.current?.focus()
  }
  const apply = () => {
    const g = parseFloat(dv); if (!Number.isFinite(g)) return toast('Enter a percentage.', 'bad'); setDlg(null)
    // a full-year column and its months would otherwise be changed twice
    const cs = c0 < 12 ? cells.filter(x => x[1] < 12) : cells
    change(cs.map(([r, k]) => { const from = dlg === 'pct' ? val(r, k) : k < 12 ? c[ROWS[r]][ms[k] - 12] : ms.reduce((t, m) => t + c[ROWS[r]][m - 12], 0); return [r, k, from * (1 + g / 100)] }), dlg === 'pct' ? `Adjusted by ${g}%` : `Copied prior year with ${g}% growth`); ref.current?.focus()
  }
  const orig = useMemo(() => cube({ ...getState(), edits: { ...s.edits, [vid]: {} } }, vid, [ent], 'LOCAL'), [s.versions, s.edits, vid, ent])
  const y = (k: any, id: string) => ms.reduce((t, m) => t + k[id][m], 0), dE = y(c, 'EBITDA') - y(orig, 'EBITDA'), count = Object.keys(s.edits[vid] ?? {}).filter(k => k.startsWith(ent + '|')).length, [ud, rd] = undoDepth(vid)
  const copyV = () => { const id = attempt(() => createVersion(vid, cloneName(v.name), `Copy of ${v.name}.`)); if (id) { setV(id); toast('Editable copy created') } }
  const at = ACCT[ROWS[b[0]]], where = `${at.name}, ${b[1] < 12 ? monthLabel(ms[b[1]]) : `FY ${yr}`}`
  return <>
    <Head title="Planning grid" sub={`${e.legal}, ${e.ccy} ${unit === 1e6 ? 'millions' : 'thousands'}`}>
      <Sel label="Version" value={vid} onChange={setV}>{s.versions.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</Sel><Status s={v.status} />
      <Sel label="Entity" value={ent} onChange={setE}><EntityOptions s={s} leaf /></Sel><Sel label="Year" value={yr} onChange={x => setY(+x)}>{yrs.map(x => <option key={x}>{x}</option>)}</Sel>
      <button type="button" className="btn icon" aria-label="Undo" title="Undo (Ctrl Z)" disabled={!ud || !openV} onClick={() => hist('undo')}><Undo2 size={15} /></button><button type="button" className="btn icon" aria-label="Redo" title="Redo (Ctrl Y)" disabled={!rd || !openV} onClick={() => hist('redo')}><Redo2 size={15} /></button>
      <ExportBtn name={`${v.name} ${e.name} ${yr}`} sheets={() => [{ name: e.name, title: [`${v.name}, ${e.legal}, FY ${yr}, ${e.ccy}`], head: ['Account', ...MON, 'Full year'], rows: ROWS.map((id, r) => [ACCT[id].name, ...Array.from({ length: 13 }, (_, k) => val(r, k))]), fmt: ['text', ...Array(13).fill('n0')], bold: ROWS.flatMap((id, i) => (ACCT[id].total ? [i] : [])) }]} />
      {v.status === 'Draft' && <button type="button" className="btn pri" disabled={!manage} title={manage ? undefined : 'Your role can’t submit versions'} onClick={() => ask(`Submit ${v.name}?`, 'It will be locked and sent to the Group Controller, then the CFO.', 'Submit for approval', () => attempt(() => { submitVersion(vid); toast(`${v.name} submitted`) }))}><Send size={14} />Submit</button>}</Head>
    {!openV && <div className="note"><Lock size={15} /><span>{can ? `${v.name} is ${v.status === 'Draft' ? 'locked' : v.status.toLowerCase()}, so this grid is read-only.` : 'Your role can view plans but not change them.'}</span>{can && manage && (v.status === 'Draft' ? <button type="button" className="btn" onClick={() => nav('versions')}>Manage versions</button> : <button type="button" className="btn" onClick={copyV}>Create an editable copy</button>)}</div>}
    <section className="panel grow">
      <div className="fbar"><b title={where}>{where}</b><input className="in" id="formula" aria-label="Cell value" disabled={!okCell(...b)} value={ed ?? String(+(val(...b) / unit).toFixed(3))} placeholder="Value" onFocus={() => { setBar(true); setA(b); setEd(String(+(val(...b) / unit).toFixed(3))) }} onChange={x => setEd(x.target.value)} onKeyDown={x => { if (x.key === 'Enter') { x.preventDefault(); commit() } else if (x.key === 'Escape') { setEd(null); ref.current?.focus() } }} onBlur={() => bar && commit([0, 0], true)} /><More items={menu} label="Selection actions" /></div>
      <div className="scroll stick plan grow" ref={ref} tabIndex={0} role="grid" aria-label="Plan values" onKeyDown={key} onPaste={paste} onCopy={x => { if (ed === null) { x.preventDefault(); x.clipboardData.setData('text/plain', tsv()); toast(`${cells.length} ${cells.length === 1 ? 'cell' : 'cells'} copied`) } }} onPointerUp={() => (drag.current = false)} onPointerLeave={() => (drag.current = false)}>
        <table><thead><tr><th>Account</th>{ms.map(m => <th key={m} className="n">{MON[m % 12]}<small>{m <= Math.min(v.through, LAST_ACTUAL) ? 'Actual' : inWin(m) ? 'Plan' : 'Reference'}</small></th>)}<th className="n">FY {yr}<small>Total</small></th></tr></thead>
          <tbody>{ROWS.map((id, r) => { const ac = ACCT[id]; let d = 0, p = ac.parent; if (ac.stmt === 'IS') while (p) { d++; p = ACCT[p].parent } return <tr key={id} className={ac.total ? 'tot' : ac.of ? 'sub' : ''}><td style={{ paddingLeft: 14 + d * 14 }}>{ac.code && ac.input && <span className="code">{ac.code}</span>}{id === 'CASH' ? 'Closing cash' : ac.name}</td>
            {Array.from({ length: 13 }, (_, k) => { const act = r === b[0] && k === b[1], ok = okCell(r, k), x = val(r, k) / unit; return <td key={k} role="gridcell" aria-selected={inR(r, k)} className={`n ${ok ? '' : 'ro'} ${isEd(r, k) ? 'ed' : ''} ${inR(r, k) && (r0 !== r1 || c0 !== c1) ? 'rng' : ''} ${act ? 'act e' : ''}`}
              onPointerDown={q => { if (act && ed !== null) return; if (q.button === 2 && inR(r, k)) return; if (ed !== null) commit([0, 0], true); drag.current = q.button === 0; setB([r, k]); if (!q.shiftKey) setA([r, k]) }} onPointerEnter={() => { if (drag.current && ed === null) setB([r, k]) }} onDoubleClick={() => ed === null && begin()} onContextMenu={q => openMenu(q, menu())}>
              <Fig v={x} dp={0} />{act && ed !== null && !bar && <input autoFocus aria-label={where} value={ed} onChange={q => setEd(q.target.value)} onFocus={q => { if (ed.length > 1) q.target.select() }} onBlur={() => commit([0, 0], true)} onKeyDown={q => { q.stopPropagation(); if (q.key === 'Enter') { q.preventDefault(); commit([q.shiftKey ? -1 : 1, 0]) } else if (q.key === 'Tab') { q.preventDefault(); commit([0, q.shiftKey ? -1 : 1]) } else if (q.key === 'Escape') { setEd(null); ref.current?.focus() } }} />}</td> })}</tr> })}</tbody></table></div>
      <div className="foot"><span>{count ? <><b>{count}</b> changed {count === 1 ? 'cell' : 'cells'}, {Math.abs(dE) < 1 ? 'no effect on EBITDA' : <>EBITDA {dE < 0 ? 'down' : 'up'} <b>{full(Math.abs(dE) / unit)}</b> in FY {yr}</>}</> : 'No changes in this entity yet. Type in a cell, or paste from a spreadsheet.'}</span><span className="r">Sum <b>{num(sum, 0)}</b></span><span>Average <b>{num(sum / nums.length, 0)}</b></span><span>Count <b>{nums.length}</b></span></div>
    </section>
    {dlg === 'fit' && <Dialog title="Predict from history" submitLabel="Fill selection" onClose={() => setDlg(null)} submit={fit}><p>Uses actuals from January 2025 to {monthLabel(LAST_ACTUAL)}. The error shows how far each method missed the last five months for {ACCT[ROWS[b[0]]].name.toLowerCase()} when it saw only earlier ones.</p><fieldset className="opts"><legend className="sr">Method</legend>{METHODS.map(x => { const err = backtest(hist0(ROWS[b[0]]), x.id); return <label key={x.id}><input type="radio" name="method" checked={meth === x.id} onChange={() => setMeth(x.id)} /><span><b>{x.name}</b><small>{x.how}</small></span><em>{Number.isFinite(err) ? `${num(err * 100)}% error` : ''}</em></label> })}</fieldset></Dialog>}
    {dlg && dlg !== 'fit' && <Dialog title={dlg === 'pct' ? 'Adjust selection' : 'Copy prior year'} submitLabel="Apply" onClose={() => setDlg(null)} submit={apply}><label className="lab"><span>{dlg === 'pct' ? 'Change by (%)' : 'Growth on prior year (%)'}</span><input className="in r" autoFocus inputMode="decimal" value={dv} onChange={x => setDv(x.target.value)} /></label><p className="muted">Applies to the editable cells in your selection.</p></Dialog>}
  </>
}
