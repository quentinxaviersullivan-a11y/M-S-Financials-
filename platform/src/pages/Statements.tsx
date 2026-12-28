import { useState } from 'react'
import { ChevronsDownUp, ChevronsUpDown, CircleCheck, TriangleAlert } from 'lucide-react'
import { ACCOUNTS, ACCT, LAST_ACTUAL, MON, monthLabel, RATIOS, selName, Stmt, yearMonths, yearOf } from '../model/dims'
import { agg, comparison, cmpValue, cube, LIVE } from '../model/engine'
import { money, big, pts } from '../lib/format'
import { entity } from '../model/dims'
import { nav, setCtx } from '../store'
import { openDrill } from '../ui/drill'
import { FCol, FinGrid, FRow } from '../ui/fingrid'
import { copyText, Empty, ExportBtn, Find, Head, MenuItem, Mon, Pct, Seg } from '../ui/kit'
import { favour, useQ } from '../ui/query'

type Mode = 'cmp' | 'month' | 'quarter' | 'entity'
const NAMES = { IS: 'Income statement', BS: 'Balance sheet', CF: 'Cash flow statement' }
const OPEN0 = ['REV', 'COGS', 'OPEX', 'FIN', 'CA', 'NCA', 'CL', 'NCL', 'EQ', 'CFO', 'CFI', 'CFF']
export function Statements() {
  const q = useQ(), { s, ccy, ents, months, period } = q, sc = s.ctx.scale
  const [st, setSt] = useState<Stmt>('IS'), [mode, setMode] = useState<Mode>('cmp'), [open, setOpen] = useState(new Set(OPEN0)), [find, setFind] = useState(''), [ratios, setR] = useState(true)
  const yr = yearOf(period), ys = yearMonths(yr), PY = comparison(s, 'PY', yr)
  const isKid = (id: string, p: string): boolean => { const a = ACCT[id]; return !!a.parent && (a.parent === p || isKid(a.parent, p)) }
  const depth = (id: string): number => (ACCT[id].parent ? 1 + depth(ACCT[id].parent!) : 0), hasKids = (id: string) => ACCOUNTS.some(a => a.parent === id)
  // cash-flow and revenue totals are listed above their detail
  const f = find.trim().toLowerCase(), hit = (id: string) => `${ACCT[id].name} ${ACCT[id].code ?? ''}`.toLowerCase().includes(f)
  const shown = ACCOUNTS.filter(a => a.stmt === st && (f ? hit(a.id) || ACCOUNTS.some(k => isKid(k.id, a.id) && hit(k.id)) : (function vis(p?: string): boolean { return !p || (open.has(p) && vis(ACCT[p].parent)) })(a.parent)))
  type C = { col: FCol; get: (a: string) => number; kind?: 'pct' | 'var'; months: number[]; ent: string; ver: string }
  const live = (ms: number[], es = ents) => (a: string) => agg(cube(s, LIVE, es, ccy), a, ms)
  const cols: C[] = mode === 'cmp' ? [
    { col: { key: 'a', label: months[months.length - 1] > LAST_ACTUAL ? (months[0] > LAST_ACTUAL ? 'Forecast' : 'Actual + forecast') : 'Actual' }, get: q.val, months, ent: q.ent, ver: LIVE },
    { col: { key: 'b', label: q.cmpLabel }, get: q.base, months, ent: q.ent, ver: q.cmp && !q.cmp.shift ? q.cmp.ver : LIVE },
    { col: { key: 'v', label: 'Fav (adv)' }, get: a => (RATIOS.some(r => r.id === a) ? q.val(a) - q.base(a) : favour(a, q.val(a), q.base(a))), kind: 'var', months, ent: q.ent, ver: LIVE },
    { col: { key: 'p', label: '% change' }, get: a => (RATIOS.some(r => r.id === a) ? NaN : favour(a, q.val(a), q.base(a)) / Math.abs(q.base(a))), kind: 'pct', months, ent: q.ent, ver: LIVE },
    ...(s.ctx.cmp !== 'PY' ? [{ col: { key: 'y', label: 'Prior year' }, get: q.py, months: months.map(m => m - 12), ent: q.ent, ver: LIVE }, { col: { key: 'yv', label: '% change' }, get: (a: string) => (RATIOS.some(r => r.id === a) ? NaN : favour(a, q.val(a), q.py(a)) / Math.abs(q.py(a))), kind: 'pct' as const, months, ent: q.ent, ver: LIVE }] : []),
  ] : mode === 'month' ? [...ys.map(m => ({ col: { key: 'm' + m, label: MON[m % 12], sub: m > LAST_ACTUAL ? 'Forecast' : 'Actual', cls: m > LAST_ACTUAL ? 'fc' : '' }, get: live([m]), months: [m], ent: q.ent, ver: LIVE })), { col: { key: 'fy', label: `FY ${yr}`, sub: ys[11] > LAST_ACTUAL ? 'Incl. forecast' : 'Actual' }, get: live(ys), months: ys, ent: q.ent, ver: LIVE }]
    : mode === 'quarter' ? [...[0, 1, 2, 3].map(i => { const ms = ys.slice(i * 3, i * 3 + 3), fc = ms[2] > LAST_ACTUAL; return { col: { key: 'q' + i, label: `Q${i + 1} ${yr}`, sub: fc ? (ms[0] > LAST_ACTUAL ? 'Forecast' : 'Incl. forecast') : 'Actual', cls: fc ? 'fc' : '' }, get: live(ms), months: ms, ent: q.ent, ver: LIVE } }), { col: { key: 'fy', label: `FY ${yr}` }, get: live(ys), months: ys, ent: q.ent, ver: LIVE }, { col: { key: 'py', label: `FY ${yr - 1}` }, get: a => cmpValue(s, PY, ents, ccy, a, ys), months: ys.map(m => m - 12), ent: q.ent, ver: LIVE }]
      : [...ents.map(e => ({ col: { key: e, label: entity(e).name, sub: entity(e).ccy }, get: live(months, [e]), months, ent: e, ver: LIVE })), { col: { key: 'T', label: 'Consolidated', sub: ccy }, get: q.val, months, ent: q.ent, ver: LIVE }]
  const isR = (id: string) => RATIOS.some(r => r.id === id)
  const lines: { id: string; name: string; code?: string; depth: number; cls: string; kids: boolean }[] = shown.flatMap(a => [{ id: a.id, name: a.name, code: a.code, depth: depth(a.id), cls: a.total ? 'tot' : a.of ? 'sub' : '', kids: hasKids(a.id) }, ...(ratios && !f ? RATIOS.filter(r => r.stmt === st && r.after === a.id).map(r => ({ id: r.id, name: r.name, depth: 0, cls: 'ratio', kids: false })) : [])])
  const rows: FRow[] = lines.map(l => ({ id: l.id, label: l.name, text: l.name, code: l.code, depth: l.depth, cls: l.cls, kids: l.kids && !f, open: open.has(l.id), cells: cols.map(c => { const v = c.get(l.id), tone = !isR(l.id) && !!ACCT[l.id].sign; return isR(l.id) ? (c.kind === 'var' ? <span className={v < 0 ? '' : 'pad'}>{pts(v)}</span> : c.kind === 'pct' ? null : <Pct v={v} />) : c.kind === 'pct' ? <Pct v={v} tone={tone} /> : <Mon v={v} s={sc} tone={c.kind === 'var' && tone} /> }) }))
  const drill = (id: string, j: number) => { const r = RATIOS.find(r => r.id === id), c = cols[j]; if (c.months[0] < 0) return; openDrill(r ? r.num : id, c.months, c.ent, c.ver, c.months === months ? q.label : undefined) }
  const toggle = (id: string) => { const n = new Set(open); n.has(id) ? n.delete(id) : n.add(id); setOpen(n) }
  const menu = (id: string, j: number): MenuItem[] => { const c = cols[j], v = c.get(id), r = isR(id), a = ACCT[id], fcm = c.months.find(m => m > LAST_ACTUAL); return [{ label: 'Drill down', hint: 'Enter', run: () => drill(id, j) }, { label: 'Copy value', run: () => copyText(r || c.kind === 'pct' ? String(v) : String(Math.round(v))) }, { label: `Copy as shown`, run: () => copyText(r || c.kind === 'pct' ? (v * 100).toFixed(1) + '%' : money(v, sc)) }, 'line', { label: 'Analyse variance', off: st !== 'IS', run: () => nav('variance', id) }, { label: 'Open in planning grid', off: r || !a?.input || c.ent.length !== 2, run: () => nav('planning', { ver: s.currentFc, ent: c.ent, acct: id, month: fcm ?? LAST_ACTUAL + 1 }) }, ...(hasKids(id) ? ['line' as const, { label: open.has(id) ? 'Collapse' : 'Expand', run: () => toggle(id) }] : [])] }
  const L = q.live, m = months[months.length - 1], diff = L.TA[m] - L.TLE[m], opening = months[0] > 0 ? L.CASH[months[0] - 1] : L._OPEN[0], cdiff = opening + agg(L, 'NETC', months) - L.CASH[m]
  const good = Math.abs(diff) < 100 && Math.abs(cdiff) < 100
  const sheet = (x: Stmt) => { const ls = ACCOUNTS.filter(a => a.stmt === x); return { name: NAMES[x], title: [`${NAMES[x]}, ${selName(q.ent)}`, `${mode === 'cmp' || mode === 'entity' ? q.label : `FY ${yr}`}, ${ccy}`], head: ['Account', ...cols.map(c => c.col.label + (c.col.sub ? ` (${c.col.sub})` : ''))], rows: ls.map(a => [(a.code ? a.code + ' ' : '') + a.name, ...cols.map(c => c.get(a.id))]), fmt: ['text' as const, ...cols.map(c => (c.kind === 'pct' ? 'pct' as const : 'n0' as const))], bold: ls.flatMap((a, i) => (a.total ? [i] : [])), indent: ls.map(a => depth(a.id)) } }
  return <>
    <Head title={NAMES[st]} sub={`${selName(q.ent)}, ${mode === 'cmp' || mode === 'entity' ? q.label : `FY ${yr}`}, ${q.unit}`}>
      <Seg label="Statement" value={st} onChange={setSt} items={[{ id: 'IS', label: 'Income' }, { id: 'BS', label: 'Balance sheet' }, { id: 'CF', label: 'Cash flow' }]} />
      <Seg label="Columns" value={mode} onChange={setMode} items={[{ id: 'cmp', label: 'Compare' }, { id: 'month', label: 'Months' }, { id: 'quarter', label: 'Quarters' }, { id: 'entity', label: 'Entities' }]} />
      <Find value={find} onChange={setFind} placeholder="Find a line" width={150} />
      <button type="button" className="btn icon" title="Expand all" aria-label="Expand all" onClick={() => setOpen(new Set(ACCOUNTS.map(a => a.id)))}><ChevronsUpDown size={15} /></button><button type="button" className="btn icon" title="Collapse all" aria-label="Collapse all" onClick={() => setOpen(new Set())}><ChevronsDownUp size={15} /></button>
      <ExportBtn name={`${NAMES[st]} ${selName(q.ent)}`} sheets={() => [st, ...(['IS', 'BS', 'CF'] as Stmt[]).filter(x => x !== st)].map(x => sheet(x as Stmt))} /></Head>
    <section className="panel grow">
      <FinGrid label={NAMES[st]} first={q.unit} cols={cols.map(c => c.col)} rows={rows} onOpen={drill} menu={menu} onToggle={toggle} empty={<Empty title={`No line matches “${find}”`} action={<button type="button" className="btn" onClick={() => setFind('')}>Clear search</button>} />} />
      <div className="foot"><span className={good ? 'good' : 'bad'} style={{ display: 'inline-flex', gap: 5, alignItems: 'center' }}>{good ? <CircleCheck size={14} /> : <TriangleAlert size={14} />}{good ? `Balance sheet balances and cash reconciles at ${monthLabel(m)}` : `Out of balance: assets ${big(diff, ccy)}, cash ${big(cdiff, ccy)}`}</span>{!q.cmp && mode === 'cmp' && <span>There is no budget for {yr}. <button type="button" className="link" onClick={() => setCtx({ cmp: 'PY' })}>Compare with prior year</button></span>}{st === 'IS' && <label className="chk r"><input type="checkbox" checked={ratios} onChange={e => setR(e.target.checked)} />Show margins</label>}</div>
    </section></>
}
