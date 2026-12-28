import { useState } from 'react'
import { Sparkles } from 'lucide-react'
import { ACCOUNTS, ACCT, entity, REGIONS, selName, yearOf } from '../model/dims'
import { agg, cube, LIVE } from '../model/engine'
import { ago, big, pct } from '../lib/format'
import { attempt, setCommentary, setCtx, takeIntent, toast, useCan, userName, visible } from '../store'
import { Bridge, ChartPanel } from '../ui/charts'
import { openDrill } from '../ui/drill'
import { FinGrid, FRow } from '../ui/fingrid'
import { Dialog, Empty, ExportBtn, Head, MenuItem, Mon, Pct, Seg } from '../ui/kit'
import { axisM, favour, fmtBig, Q, query, useQ } from '../ui/query'
import { bridgeSteps } from './Overview'

const LINES = ACCOUNTS.filter(a => a.stmt === 'IS')
/** Currency effect: what the result would lose if translated at the comparison's rates. */
function fxEffect(q: Q, a: string, ents = q.ents): number {
  if (!q.cmp) return NaN
  const rs = q.cmp.shift ? 'PY' : q.cmp.ver
  return favour(a, agg(cube(q.s, LIVE, ents, q.ccy), a, q.months), agg(cube(q.s, LIVE, ents, q.ccy, rs), a, q.months))
}
function suggest(q: Q, a: string): string {
  const tot = favour(a, q.val(a), q.base(a)), fx = fxEffect(q, a), sg = (x: number) => (x < 0 ? 'adverse' : 'favourable')
  const es = q.ents.map(e => { const x = query(q.s, e); return { n: entity(e).name, v: favour(a, x.val(a), x.base(a)) } }).sort((x, y) => (tot < 0 ? x.v - y.v : y.v - x.v)), off = [...es].reverse()[0]
  let t = `${ACCT[a].name} is ${big(Math.abs(tot), q.ccy)} (${pct(Math.abs(tot / q.base(a)))}) ${sg(tot)} to ${q.cmpLabel}.`
  if (es.length > 1) { t += ` ${es[0].n} contributes ${big(Math.abs(es[0].v), q.ccy)}`; if (es[1].v * tot > 0) t += ` and ${es[1].n} ${big(Math.abs(es[1].v), q.ccy)}`; t += off.v * tot < 0 ? `, partly offset by ${off.n} (${big(Math.abs(off.v), q.ccy)}).` : '.' }
  if (Math.abs(fx) > Math.abs(tot) * .05) t += ` Exchange rates account for ${big(Math.abs(fx), q.ccy)} ${sg(fx)}.`
  return t
}
export function Variance() {
  const q = useQ(), { s, ccy, months } = q, sc = s.ctx.scale, can = useCan('commentary.edit')
  const [by, setBy] = useState<'acct' | 'ent'>('acct'), [flt, setF] = useState<'all' | 'mat' | 'adv' | 'open'>('all'), [open, setOpen] = useState(() => new Set(['REV', 'COGS', 'OPEX']))
  const [th, setTh] = useState({ amt: '4', pct: '0.5' }), [acct, setAcct] = useState(() => { const i = takeIntent('variance'); return i && ACCT[i] ? (i as string) : 'EBITDA' }), [edit, setEdit] = useState<{ a: string; e: string; text: string } | null>(null)
  const key = (e: string, a: string) => `${e}|${a}|${q.period}|${q.basis}`
  const line = (a: string, e = q.ent) => { const x = e === q.ent ? q : query(s, e), v = x.val(a), b = x.base(a), d = favour(a, v, b), fx = fxEffect(x, a, x.ents); return { a, e, v, b, d, p: d / Math.abs(b), fx, op: d - fx, mat: Math.abs(d) >= (+th.amt || 0) * 1e6 && Math.abs(d / b) >= (+th.pct || 0) / 100, note: s.commentary[key(e, a)] } }
  type L = ReturnType<typeof line>
  const vis = (p?: string): boolean => !p || (open.has(p) && vis(ACCT[p].parent)), dep = (a: string): number => (ACCT[a].parent ? 1 + dep(ACCT[a].parent!) : 0)
  const keep = (l: L) => flt === 'all' || (flt === 'mat' ? l.mat : flt === 'adv' ? l.mat && l.d < 0 : l.mat && !l.note && (by === 'ent' || !!ACCT[l.a].input))
  const base: { l: L; id: string; name: string; depth: number; cls: string; kids: boolean; code?: string }[] = by === 'acct'
    ? LINES.filter(a => (flt === 'all' ? vis(a.parent) : true)).map(a => ({ l: line(a.id), id: a.id, name: a.name, code: a.code, depth: flt === 'all' ? dep(a.id) : 0, cls: a.total ? 'tot' : a.of ? 'sub' : '', kids: flt === 'all' && LINES.some(x => x.parent === a.id) }))
    : [...(q.ent === 'GROUP' ? REGIONS.map(r => ({ id: r.id as string, name: r.name, es: visible(s, r.id) })).filter(r => r.es.length).flatMap(r => [...(r.es.length > 1 ? [{ id: r.id, name: r.name, d: 0, c: 'sub' }] : []), ...r.es.map(e => ({ id: e, name: entity(e).name, d: r.es.length > 1 ? 1 : 0, c: '' }))]) : q.ents.map(e => ({ id: e, name: entity(e).name, d: 0, c: '' }))), { id: q.ent, name: 'Total', d: 0, c: 'tot' }].filter((x, i, a) => a.length > 2 || i === 0).map(x => ({ l: line(acct, x.id), id: x.id, name: x.name, depth: x.d, cls: x.c, kids: false }))
  const list = base.filter(x => keep(x.l))
  const start = (l: L) => { if (!can) return toast('Your role can’t write commentary.', 'bad'); setEdit({ a: l.a, e: l.e, text: l.note?.text ?? '' }) }
  const rows: FRow[] = list.map(({ l, id, name, code, depth, cls, kids }) => ({ id, label: name, text: name, code, depth, cls, kids, open: open.has(id), cells: [
    <Mon v={l.v} s={sc} />, <Mon v={l.b} s={sc} />, <Mon v={l.d} s={sc} tone />, <Pct v={l.p} tone />, <Mon v={l.fx} s={sc} />, <Mon v={l.op} s={sc} />,
    l.mat ? <span className={`tag ${l.d < 0 ? 'bad' : 'good'}`}>{l.d < 0 ? 'Adverse' : 'Favourable'}</span> : <span className="muted">Within limit</span>,
    <span className={l.note ? '' : 'muted'} title={l.note ? `${l.note.text}\n${userName(l.note.by)}, ${ago(l.note.at)}` : undefined} style={{ display: 'inline-block', maxWidth: 300, overflow: 'hidden', textOverflow: 'ellipsis', verticalAlign: 'middle', textAlign: 'left' }}>{l.note?.text ?? (l.mat && can && (by === 'ent' || ACCT[l.a].input) ? 'Add commentary' : '')}</span>] }))
  const get = (id: string) => base.find(x => x.id === id)!.l
  const drill = (id: string, c: number) => { const l = get(id); if (c === 7) return start(l); openDrill(l.a, months, l.e, c === 1 && q.cmp && !q.cmp.shift ? q.cmp.ver : LIVE, q.label) }
  const menu = (id: string): MenuItem[] => { const l = get(id); return [{ label: 'Drill down', hint: 'Enter', run: () => drill(id, 0) }, { label: l.note ? 'Edit commentary' : 'Add commentary', off: !can, run: () => start(l) }, { label: 'Remove commentary', off: !can || !l.note, run: () => attempt(() => setCommentary(key(l.e, l.a), `${ACCT[l.a].name}, ${selName(l.e)}, ${q.label}`, '')) }, 'line', by === 'acct' ? { label: 'Break down by entity', run: () => { setAcct(id); setBy('ent') } } : { label: `Show ${selName(id)} only`, run: () => { setCtx({ ent: id }); setBy('acct') } }] }
  const na = !Number.isFinite(q.base('REV')), steps = bridgeSteps(q)
  const need = LINES.filter(a => a.input).map(a => line(a.id)).filter(l => l.mat), done = need.filter(l => l.note).length
  return <>
    <Head title="Variance analysis" sub={`${selName(q.ent)}, ${q.label} against ${q.cmpLabel}, ${q.unit}`}>
      <Seg label="Break down by" value={by} onChange={setBy} items={[{ id: 'acct', label: 'By account' }, { id: 'ent', label: 'By entity' }]} />
      <ExportBtn name={`Variance ${selName(q.ent)}`} sheets={() => [{ name: 'Variance', title: [`${selName(q.ent)}, ${q.label} against ${q.cmpLabel}, ${ccy}`], head: [by === 'acct' ? 'Account' : 'Entity', 'Actual', q.cmpLabel, 'Fav (adv)', '%', 'Currency', 'Operational', 'Commentary'], rows: list.map(x => [x.name, x.l.v, x.l.b, x.l.d, x.l.p, x.l.fx, x.l.op, x.l.note?.text ?? '']), fmt: ['text', 'n0', 'n0', 'n0', 'pct', 'n0', 'n0', 'text'], bold: list.flatMap((x, i) => (x.cls === 'tot' ? [i] : [])) }]} /></Head>
    <div className="filters">{by === 'ent' && <label className="fld"><span>Account</span><select value={acct} onChange={e => setAcct(e.target.value)}>{LINES.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>}
      <Seg label="Show" value={flt} onChange={setF} items={[{ id: 'all', label: 'All lines' }, { id: 'mat', label: 'Material' }, { id: 'adv', label: 'Material and adverse' }, { id: 'open', label: 'Needs commentary' }]} />
      <label className="fld"><span>Material above</span><input className="in r" style={{ width: 58, border: 0, height: 26 }} inputMode="decimal" value={th.amt} onChange={e => setTh({ ...th, amt: e.target.value })} aria-label={`Amount threshold, ${ccy} millions`} /><span style={{ padding: '0 9px 0 0' }}>{ccy} M</span></label>
      <label className="fld"><span>and</span><input className="in r" style={{ width: 48, border: 0, height: 26 }} inputMode="decimal" value={th.pct} onChange={e => setTh({ ...th, pct: e.target.value })} aria-label="Percentage threshold" /><span style={{ padding: '0 9px 0 0' }}>%</span></label>
      {need.length > 0 && <span className="muted">{done} of {need.length} material accounts explained</span>}</div>
    {na ? <Empty title={`${q.cmpLabel} doesn’t cover ${q.label}`} action={<button type="button" className="btn" onClick={() => setCtx({ cmp: yearOf(q.period) > 2025 ? 'PY' : 'BUD' })} disabled={yearOf(q.period) === 2025}>Compare with prior year</button>}>{yearOf(q.period) === 2025 ? 'Demonstration data starts in January 2025. Choose a 2026 or 2027 period.' : 'Choose another comparison in the bar above.'}</Empty> : <>
      <section className="panel grow"><FinGrid label="Variances" first={by === 'acct' ? 'Account' : ACCT[acct].name} cols={[{ key: 'a', label: 'Actual' }, { key: 'b', label: q.cmpLabel }, { key: 'd', label: 'Fav (adv)' }, { key: 'p', label: '%' }, { key: 'fx', label: 'Currency' }, { key: 'op', label: 'Operational' }, { key: 's', label: 'Status', cls: 'txt' }, { key: 'c', label: 'Commentary', cls: 'txt' }]} rows={rows} onOpen={drill} menu={menu} onToggle={id => { const n = new Set(open); n.has(id) ? n.delete(id) : n.add(id); setOpen(n) }} empty={<Empty title={flt === 'open' ? 'Every material variance is explained' : 'No variance passes these limits'} action={<button type="button" className="btn" onClick={() => setF('all')}>Show all lines</button>} />} /></section>
      <ChartPanel name="EBITDA bridge" title={`EBITDA bridge from ${q.cmpLabel}`} sub="Select a step to drill in. The axis doesn’t start at zero." table={{ name: 'Bridge', head: ['Step', `${ccy} millions`], rows: steps.map(x => [x.label, x.v / 1e6]) }}><Bridge height={190} label="EBITDA bridge" steps={steps} fmt={fmtBig(ccy)} axis={axisM} onPick={x => openDrill(x.total ? 'EBITDA' : x.id, months, q.ent, LIVE, q.label)} /></ChartPanel></>}
    {edit && <Dialog title={`Commentary: ${ACCT[edit.a].name}`} onClose={() => setEdit(null)} submitLabel="Save commentary" submit={() => { attempt(() => { setCommentary(key(edit.e, edit.a), `${ACCT[edit.a].name}, ${selName(edit.e)}, ${q.label}`, edit.text); toast('Commentary saved') }); setEdit(null) }}>
      <p className="muted">{selName(edit.e)}, {q.label}. {big(line(edit.a, edit.e).d, ccy)} against {q.cmpLabel}.</p><label className="lab"><span>Explanation</span><textarea className="ta" rows={5} autoFocus value={edit.text} onChange={e => setEdit({ ...edit, text: e.target.value })} /></label>
      <div><button type="button" className="btn" onClick={() => setEdit({ ...edit, text: suggest(edit.e === q.ent ? q : query(s, edit.e), edit.a) })}><Sparkles size={14} />Fill in from the figures</button></div></Dialog>}
  </>
}
