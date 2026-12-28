import { useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { ACCT, ENTITIES, entity, LAST_ACTUAL, monthShort, REGIONS, selName, yearMonths, yearOf } from '../model/dims'
import { agg, cmpValue, cube, leverage, LIVE } from '../model/engine'
import { ago, big, pct } from '../lib/format'
import { blocked, currentStep, nav, roleName, setCtx, userName, visible } from '../store'
import { Bridge, ChartPanel, LineChart, Spark } from '../ui/charts'
import { openDrill } from '../ui/drill'
import { Delta, ExportBtn, Head, Mon, Panel, Pct, Seg } from '../ui/kit'
import { axisM, favour, fmtBig, Q, query, useQ } from '../ui/query'

export const BRIDGE = ['REV', 'C_MAT', 'C_LAB', 'C_LOG', 'SM', 'RD', 'GA']
export const bridgeSteps = (q: Q, act = q.val, base = q.base) => [{ id: 'base', label: q.cmpLabel, v: base('EBITDA'), total: true }, ...BRIDGE.map(a => ({ id: a, label: ACCT[a].name.replace('Freight and logistics', 'Freight').replace('Research and development', 'R&D').replace('General and administrative', 'G&A').replace('Sales and marketing', 'Sales, mktg'), v: favour(a, act(a), base(a)) })), { id: 'act', label: 'Actual', v: act('EBITDA'), total: true }]

/** One sentence stating the result and its largest cause, computed from the current selection. */
function lede(q: Q): string {
  const a = q.val('EBITDA'), b = q.base('EBITDA'); if (!Number.isFinite(b)) return `EBITDA is ${big(a, q.ccy)} for ${q.label}. ${q.cmpLabel} doesn’t cover this period, so choose another comparison.`
  const v = a - b, r = q.val('REV') - q.base('REV'), parts = q.ents.map(e => { const x = query(q.s, e); return { e, v: x.val('EBITDA') - x.base('EBITDA') } }).sort((x, y) => (v < 0 ? x.v - y.v : y.v - x.v))
  const t = `EBITDA of ${big(a, q.ccy)} is ${big(Math.abs(v), q.ccy)} (${pct(Math.abs(v / b))}) ${v < 0 ? 'behind' : 'ahead of'} ${q.cmpLabel}, with revenue ${big(Math.abs(r), q.ccy)} ${r < 0 ? 'behind' : 'ahead'}.`
  return parts.length > 1 ? `${t} ${entity(parts[0].e).name} is the largest ${v < 0 ? 'shortfall' : 'gain'} at ${big(Math.abs(parts[0].v), q.ccy)}.` : t
}
export function Overview() {
  const q = useQ(), { s, live, ccy, ents, months, period } = q, [m, setM] = useState<'REV' | 'EBITDA' | 'FCF' | 'CASH'>('EBITDA')
  const yr = yearOf(period), ys = yearMonths(yr), spark = Array.from({ length: 12 }, (_, i) => period - 11 + i).filter(i => i >= 0), lev = leverage(live, period)
  const K = [['REV', 'Revenue'], ['GM%', 'Gross margin'], ['EBITDA', 'EBITDA'], ['NI', 'Net income'], ['FCF', 'Free cash flow']]
  const vals = ys.map(x => live[m][x]), cmpv = ys.map(x => cmpValue(s, q.cmp, ents, ccy, m, [x])), mine = s.requests.filter(r => !blocked(r, s)), show = mine.length ? mine : s.requests.filter(r => r.status === 'Open')
  const steps = bridgeSteps(q), fm = fmtBig(ccy)
  const watch = ents.flatMap(e => { const x = query(s, e); return ['R_PROD', 'R_SERV', 'R_LIC', 'C_MAT', 'C_LAB', 'C_LOG', 'SM', 'RD', 'GA'].map(a => ({ e, a, act: x.val(a), v: favour(a, x.val(a), x.base(a)), b: x.base(a) })) }).filter(x => Number.isFinite(x.v)).sort((a, b) => a.v - b.v).slice(0, 7)
  const regs = q.ent === 'GROUP' ? REGIONS.map(r => ({ r, es: visible(s, r.id) })).filter(x => x.es.length) : [{ r: { id: q.ent, name: selName(q.ent) }, es: ents }]
  const rowsE = regs.flatMap(({ r, es }) => [...(es.length > 1 ? [{ id: r.id, name: r.name, reg: true }] : []), ...es.map(e => ({ id: e, name: entity(e).name, reg: es.length === 1 && q.ent === 'GROUP' ? false : false }))])
  const ent = (id: string) => { const x = query(s, id); return { rev: x.val('REV'), g: x.val('REV') / x.py('REV') - 1, rv: favour('REV', x.val('REV'), x.base('REV')), e: x.val('EBITDA'), mg: x.val('EBITDA%'), ev: x.val('EBITDA') - x.base('EBITDA'), cash: agg(cube(s, LIVE, x.ents, ccy), 'CASH', months) } }
  const sheet = { name: 'Entities', title: [`Entity performance, ${q.label}, ${ccy}`], head: ['Entity', 'Revenue', 'Growth on prior year', `Revenue vs ${q.cmpLabel}`, 'EBITDA', 'EBITDA margin', `EBITDA vs ${q.cmpLabel}`, 'Cash'], rows: rowsE.map(r => { const x = ent(r.id); return [r.name, x.rev, x.g, x.rv, x.e, x.mg, x.ev, x.cash] }), fmt: ['text', 'n0', 'pct', 'n0', 'n0', 'pct', 'n0', 'n0'] as any }
  return <>
    <Head title={`${selName(q.ent)} performance`} sub={`${q.label}. Closed through ${monthShort(LAST_ACTUAL)}; later months use ${s.versions.find(v => v.id === s.currentFc)?.name}.`}><ExportBtn name={`Overview ${q.label}`} sheets={() => [{ name: 'Key figures', title: [`${selName(q.ent)}, ${q.label}, ${ccy}`], head: ['Measure', 'Actual', q.cmpLabel, 'Prior year'], rows: [...K, ['CASH', 'Cash']].map(([a, n]) => [n, q.val(a), q.base(a), q.py(a)]), rowFmt: { 1: 'pct' }, fmt: ['text', 'n0', 'n0', 'n0'] }, sheet]} /></Head>
    <p className="lede">{lede(q)}</p>
    <div className="kpis">{K.map(([a, n]) => { const p = a === 'GM%', v = q.val(a), b = q.base(a), y = q.py(a); return <button type="button" key={a} className="kpi" onClick={() => openDrill(p ? 'GP' : a, months, q.ent, LIVE, q.label)} title={`Drill into ${n.toLowerCase()}`}><span>{n}</span><strong>{p ? pct(v) : big(v, ccy)}</strong><Delta v={v - b} base={Math.abs(b)} points={p} label={q.cmpLabel} /><Delta v={v - y} base={Math.abs(y)} points={p} label="prior year" /><Spark vals={spark.map(i => agg(live, a, [i]))} /></button> })}
      <button type="button" className="kpi" onClick={() => nav('treasury')} title="Open treasury"><span>Net debt / EBITDA</span><strong>{Number.isFinite(lev.ratio) ? (lev.ratio < 0 ? 'Net cash' : lev.ratio.toFixed(2) + '×') : 'n/a'}</strong><small>Net debt {big(lev.netDebt, ccy)}</small><small>Trailing 12 months, limit 3×</small><Spark vals={spark.map(i => leverage(live, i).ratio)} /></button></div>
    <div className="cols c21">
      <ChartPanel name={`${m} by month ${yr}`} title={`${m === 'CASH' ? 'Cash' : ACCT[m].name.replace(' (memo)', '')} by month, ${yr}`} sub="Select a month to drill in" table={{ name: 'Monthly', head: ['Month', 'Actual / forecast', q.cmpLabel], rows: ys.map((x, i) => [monthShort(x), vals[i] / 1e6, cmpv[i] / 1e6]), title: [`${ACCT[m].name}, ${ccy} millions`] }}
        actions={<Seg label="Measure" value={m} onChange={setM} items={[{ id: 'REV', label: 'Revenue' }, { id: 'EBITDA', label: 'EBITDA' }, { id: 'FCF', label: 'Free cash' }, { id: 'CASH', label: 'Cash' }]} />}>
        <LineChart label={`${ACCT[m].name} by month`} height={232} labels={ys.map(monthShort)} fmt={fm} axis={axisM} split={Math.max(0, LAST_ACTUAL + 1 - ys[0])} onPick={i => openDrill(m, [ys[i]], q.ent)} lines={[{ name: 'Actual / forecast', color: 'var(--s1)', vals, area: true }, { name: q.cmpLabel, color: 'var(--cmp)', vals: cmpv, dash: true }]} /></ChartPanel>
      <Panel title="Awaiting you" sub={mine.length ? undefined : 'Nothing needs your decision. Open requests are shown.'} actions={<button type="button" className="btn ghost" onClick={() => nav('approvals')}>All approvals<ArrowRight size={14} /></button>} body={false}><div className="list">{show.slice(0, 5).map(r => <button type="button" key={r.id} className="item" onClick={() => nav('approvals', r.id)}><div><strong>{r.title}</strong><small>{r.type}, {userName(r.by)}, {ago(r.at)}{!mine.length && `. With ${roleName(currentStep(r)!.role)}`}</small></div>{r.amount > 0 && <span className="amt">{big(r.amount)}</span>}</button>)}</div></Panel>
    </div>
    <div className="cols c11">
      <ChartPanel name="EBITDA bridge" title={`What moved EBITDA against ${q.cmpLabel}`} sub="Select a step to drill in. The axis doesn’t start at zero." table={{ name: 'Bridge', head: ['Step', `${ccy} millions`], rows: steps.map(x => [x.label, x.v / 1e6]) }}>{Number.isFinite(steps[0].v) ? <Bridge label="EBITDA bridge" steps={steps} fmt={fm} axis={axisM} onPick={x => openDrill(x.total ? 'EBITDA' : x.id, months, q.ent, LIVE, q.label)} /> : <p className="muted">{q.cmpLabel} doesn’t cover this period.</p>}</ChartPanel>
      <Panel title="Largest adverse variances" sub={`Against ${q.cmpLabel}, ${q.unit}`} actions={<button type="button" className="btn ghost" onClick={() => nav('variance')}>Variance analysis<ArrowRight size={14} /></button>} body={false}><div className="scroll"><table><thead><tr><th>Line</th><th>Entity</th><th className="n">Actual</th><th className="n">Fav (adv)</th><th className="n">%</th></tr></thead><tbody>{watch.map(w => <tr key={w.e + w.a}><td><button type="button" className="link" onClick={() => openDrill(w.a, months, w.e, LIVE, q.label)}>{ACCT[w.a].name}</button></td><td>{entity(w.e).name}</td><td className="n"><Mon v={w.act} s={s.ctx.scale} /></td><td className="n"><Mon v={w.v} s={s.ctx.scale} tone /></td><td className="n"><Pct v={w.v / w.b} /></td></tr>)}</tbody></table></div></Panel>
    </div>
    <Panel title="Entities" sub={`${q.label}, ${q.unit}`} className="long" body={false}><div className="scroll stick"><table><thead><tr><th>Entity</th><th className="n">Revenue</th><th className="n">Growth</th><th className="n">vs {q.cmpLabel}</th><th className="n">EBITDA</th><th className="n">Margin</th><th className="n">vs {q.cmpLabel}</th><th className="n">Cash</th></tr></thead><tbody>
      {rowsE.map(r => { const x = ent(r.id), leaf = ENTITIES.some(e => e.id === r.id), sc = s.ctx.scale; return <tr key={r.id} className={r.reg ? 'sub' : ''}><td style={{ paddingLeft: r.reg || !regs.some(g => g.es.length > 1 && g.es.includes(r.id)) ? 14 : 30 }}><button type="button" className={leaf ? 'link' : ''} style={{ fontWeight: r.reg ? 600 : 500 }} onClick={() => setCtx({ ent: r.id })} title={`Show ${r.name} only`}>{r.name}</button></td><td className="n"><Mon v={x.rev} s={sc} /></td><td className="n"><Pct v={x.g} /></td><td className="n"><Mon v={x.rv} s={sc} tone /></td><td className="n"><Mon v={x.e} s={sc} /></td><td className="n"><Pct v={x.mg} /></td><td className="n"><Mon v={x.ev} s={sc} tone /></td><td className="n"><Mon v={x.cash} s={sc} /></td></tr> })}
      {q.ent === 'GROUP' && (() => { const x = ent('GROUP'), sc = s.ctx.scale; return <tr className="tot"><td>Total</td><td className="n"><Mon v={x.rev} s={sc} /></td><td className="n"><Pct v={x.g} /></td><td className="n"><Mon v={x.rv} s={sc} tone /></td><td className="n"><Mon v={x.e} s={sc} /></td><td className="n"><Pct v={x.mg} /></td><td className="n"><Mon v={x.ev} s={sc} tone /></td><td className="n"><Mon v={x.cash} s={sc} /></td></tr> })()}</tbody></table></div></Panel>
  </>
}
