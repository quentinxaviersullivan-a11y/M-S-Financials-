import { useDeferredValue, useMemo, useState } from 'react'
import { Copy, Plus, Save, Trash2 } from 'lucide-react'
import { Ccy, LAST_ACTUAL, monthLabel, monthShort, range, REGIONS, selName, yearMonths, SYMBOL } from '../model/dims'
import { agg, cube, Levers, leverage, zeroLevers } from '../model/engine'
import { ago, big, pct } from '../lib/format'
import { attempt, cloneName, createVersion, deleteScenario, nav, saveScenario, Scenario, toast, uid, useCan, useIntent, userName, useS, visible } from '../store'
import { Bridge, ChartPanel, HBars, LineChart } from '../ui/charts'
import { ask, Dialog, Empty, ExportBtn, Fig, Head, More, Mon, Panel, Pct, Sel } from '../ui/kit'
import { axisM, fmtBig } from '../ui/query'

const Y = yearMonths(2027), FXC: Ccy[] = ['EUR', 'GBP', 'JPY', 'BRL', 'CAD', 'SGD']
const METRICS = [['REV', 'Revenue'], ['GP', 'Gross profit'], ['EBITDA', 'EBITDA'], ['EBITDA%', 'EBITDA margin'], ['NI', 'Net income'], ['FCF', 'Free cash flow'], ['CASH', 'Closing cash'], ['LEV', 'Net debt / EBITDA']] as const
const eq = (a: Levers, b: Levers) => JSON.stringify(norm(a)) === JSON.stringify(norm(b)), norm = (l: Levers) => ({ ...l, fx: FXC.map(c => l.fx[c] ?? 0) })

function Lever({ id, label, v, set, min, max, step = .5, unit }: { id: string; label: string; v: number; set: (n: number) => void; min: number; max: number; step?: number; unit: string }) {
  const [t, st] = useState<string | null>(null)
  return <div className="lev"><label htmlFor={id}>{label} <span className="muted">{unit}</span></label><input className="in r" style={{ height: 24 }} inputMode="decimal" aria-label={`${label}, ${unit}`} value={t ?? String(v)} onChange={e => { st(e.target.value); const n = parseFloat(e.target.value); if (Number.isFinite(n)) set(Math.max(-60, Math.min(500, n))) }} onBlur={() => st(null)} /><input type="range" id={id} min={min} max={max} step={step} value={v} onChange={e => set(+e.target.value)} /></div>
}
export function Scenarios() {
  const s = useS(), can = useCan('scenario.edit'), mk = useCan('version.manage'), { ccy, scale, ent } = s.ctx, ents = visible(s)
  const fcs = s.versions.filter(v => v.to >= Y[11]), [base0, setBase] = useState(s.currentFc), base = fcs.find(v => v.id === base0) ?? fcs[0]
  const [sel, setSel] = useState(s.scenarios[0]?.id ?? ''), cur = s.scenarios.find(x => x.id === sel), [l, setL] = useState<Levers>(cur?.levers ?? zeroLevers(24)), dirty = !cur ? !eq(l, zeroLevers(l.start)) : !eq(l, cur.levers)
  const [dlg, setDlg] = useState<{ mode: 'new' | 'copy' | 'edit' | 'version'; name: string; note: string } | null>(null)
  const pick = (x?: Scenario) => { const go = () => { setSel(x?.id ?? ''); setL(x?.levers ?? zeroLevers(24)) }; dirty && can ? ask('Discard changes?', `${cur?.name ?? 'This scenario'} has changes that haven’t been saved.`, 'Discard changes', go) : go() }
  useIntent('scenarios', () => { setSel(''); setL(zeroLevers(24)); setDlg({ mode: 'new', name: '', note: '' }) })
  const dl = useDeferredValue(l), B = cube(s, base.id, ents, ccy), S = cube(s, base.id, ents, ccy, 'own', dl), fm = fmtBig(ccy)
  const get = (c: typeof B, k: string) => (k === 'LEV' ? leverage(c, Y[11]).ratio : agg(c, k, Y))
  const show = (k: string, v: number) => (k === 'LEV' ? (Number.isFinite(v) ? (v < 0 ? 'Net cash' : v.toFixed(2) + '×') : 'n/a') : k.endsWith('%') ? pct(v) : big(v, ccy))
  const up = (p: Partial<Levers>) => setL(x => ({ ...x, ...p })), z = zeroLevers(dl.start)
  // Levers are applied one after another, so the steps add up exactly to the change.
  const steps = useMemo(() => {
    const parts: [string, string, Partial<Levers>][] = [['vol', 'Volume', { vol: dl.vol }], ['price', 'Price', { price: dl.price }], ['mat', 'Material', { mat: dl.mat }], ['wage', 'Wages', { wage: dl.wage }], ['disc', 'Spend', { disc: dl.disc }], ['fx', 'FX', { fx: dl.fx }]]
    let acc = z, prev = get(B, 'EBITDA'); const out = [{ id: 'b', label: 'Base', v: prev, total: true }]
    for (const [id, label, p] of parts) { acc = { ...acc, ...p }; const v = agg(cube(s, base.id, ents, ccy, 'own', acc), 'EBITDA', Y); out.push({ id, label, v: v - prev, total: false }); prev = v }
    return [...out, { id: 's', label: 'Result', v: prev, total: true }]
  }, [dl, base.id, s.edits, s.versions, s.journals, ent, ccy, s.me])
  const sens = useMemo(() => {
    const e = agg(B, 'EBITDA', Y), run = (p: Partial<Levers>) => agg(cube(s, base.id, ents, ccy, 'own', { ...zeroLevers(24), ...p }), 'EBITDA', Y) - e, all = (n: number) => ({ NA: n, EMEA: n, APAC: n, LATAM: n })
    const T: [string, string, (n: number) => Partial<Levers>, number][] = [['price', 'Price ±1%', n => ({ price: n }), 1], ['vol', 'Volume ±5%', n => ({ vol: all(n) }), 5], ['mat', 'Material cost ±5%', n => ({ mat: n }), 5], ['wage', 'Wages ±3%', n => ({ wage: n }), 3], ['disc', 'Spend ±10%', n => ({ disc: n }), 10], ['EUR', 'Euro ±10%', n => ({ fx: { EUR: n } }), 10], ['JPY', 'Yen ±10%', n => ({ fx: { JPY: n } }), 10], ['BRL', 'Real ±10%', n => ({ fx: { BRL: n } }), 10]]
    return T.map(([id, label, f, n]) => { const [x, y] = [run(f(n)), run(f(-n))]; return { id, label, v: Math.max(x, y), v2: Math.min(x, y) } }).sort((a, b) => b.v - b.v2! - (a.v - a.v2!))
  }, [base.id, s.edits, s.versions, s.journals, ent, ccy, s.me])
  const save = () => { if (!cur) return setDlg({ mode: 'new', name: '', note: '' }); attempt(() => { saveScenario({ id: cur.id, name: cur.name, note: cur.note, levers: l }); toast(`${cur.name} saved`) }) }
  const submit = () => {
    const d = dlg!, name = d.name.trim(); if (!name) return
    attempt(() => {
      if (d.mode === 'version') { const id = createVersion(base.id, name, d.note, l); toast(`${name} created`); nav('planning', { ver: id, ent: ents[0], acct: 'R_PROD', month: l.start }) }
      else if (d.mode === 'edit') { saveScenario({ ...cur!, name, note: d.note }); toast('Details saved') }
      else { const id = uid('S'); saveScenario({ id, name, note: d.note, levers: l }); setSel(id); toast(`${name} saved`) }
    }); setDlg(null)
  }
  const sc = (k: string, v: number) => (k === 'LEV' ? <Fig v={v} dp={2} /> : k.endsWith('%') ? <Pct v={v} /> : <Mon v={v} s={scale} />)
  const all = s.scenarios.map(x => ({ x, c: cube(s, base.id, ents, ccy, 'own', x.id === sel ? dl : x.levers) }))
  const ms = range(LAST_ACTUAL - 4, 35)
  const start = Math.max(l.start, base.through + 1), zero = eq(dl, z)
  return <>
    <Head title="Scenarios" sub={`${selName(ent)}, full year 2027, against ${base.name}`}><Sel label="Base" value={base.id} onChange={setBase}>{fcs.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</Sel>
      <ExportBtn name="Scenario comparison" sheets={() => [{ name: 'Scenarios', title: [`FY 2027, ${selName(ent)}, ${ccy}`], head: ['Measure', base.name, ...all.map(a => a.x.name)], rows: METRICS.map(([k, n]) => [n, get(B, k), ...all.map(a => get(a.c, k))]), rowFmt: { 3: 'pct', 7: 'n1' }, fmt: ['text', ...Array(all.length + 1).fill('n0')] }]} />
      <button type="button" className="btn" disabled={!mk || zero} title={!mk ? 'Your role can’t create versions' : undefined} onClick={() => setDlg({ mode: 'version', name: cloneName(cur?.name ?? base.name).replace(/ copy$/, ' forecast'), note: `Created from scenario “${cur?.name ?? 'Untitled'}” on ${base.name}.` })}>Create forecast version</button><button type="button" className="btn pri" disabled={!can || !dirty} onClick={save}><Save size={14} />Save</button></Head>
    <div className="cols scn" style={{ gridTemplateColumns: '290px minmax(0, 1fr)' }}>
      <Panel title="Assumptions" actions={<More label="Scenario actions" items={() => [{ label: 'New scenario', icon: <Plus size={14} />, off: !can, run: () => pick(undefined) }, { label: 'Save as a copy', icon: <Copy size={14} />, off: !can, run: () => setDlg({ mode: 'copy', name: `${cur?.name ?? 'Scenario'} copy`, note: cur?.note ?? '' }) }, { label: 'Rename', off: !can || !cur, run: () => setDlg({ mode: 'edit', name: cur!.name, note: cur!.note }) }, { label: 'Reset to zero', off: zero, run: () => setL(zeroLevers(l.start)) }, { label: 'Undo unsaved changes', off: !dirty || !cur, run: () => setL(cur!.levers) }, 'line', { label: 'Delete scenario', icon: <Trash2 size={14} />, danger: true, off: !can || !cur, run: () => ask(`Delete ${cur!.name}?`, 'The scenario is removed for everyone. The audit history keeps a record.', 'Delete scenario', () => attempt(() => { deleteScenario(cur!.id); setSel(''); setL(zeroLevers(24)) })) }]} />} body={false}>
        <div className="levs"><Sel title="Scenario" value={sel} onChange={id => pick(s.scenarios.find(x => x.id === id))}><option value="">Untitled scenario</option>{s.scenarios.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</Sel>
          {cur && <p className="muted">{cur.note} {userName(cur.by)}, {ago(cur.at)}.{dirty && <b className="bad"> Unsaved changes.</b>}</p>}
          <Sel label="Starts" value={start} onChange={v => up({ start: +v })}>{range(base.through + 1, 35).map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}</Sel>
          <h4>Volume</h4>{REGIONS.map(r => <Lever key={r.id} id={'vol' + r.id} label={r.name} unit="%" min={-25} max={25} v={l.vol[r.id]} set={n => up({ vol: { ...l.vol, [r.id]: n } })} />)}
          <h4>Price and cost</h4><Lever id="price" label="Selling price" unit="%" min={-10} max={10} v={l.price} set={price => up({ price })} /><Lever id="mat" label="Material cost" unit="%" min={-15} max={25} v={l.mat} set={mat => up({ mat })} /><Lever id="wage" label="Wages" unit="%" min={-10} max={15} v={l.wage} set={wage => up({ wage })} /><Lever id="disc" label="Discretionary spend" unit="%" min={-30} max={30} v={l.disc} set={disc => up({ disc })} />
          <h4>Cash and funding</h4><Lever id="dso" label="Receivable days" unit="days" min={-20} max={20} step={1} v={l.dso} set={dso => up({ dso })} /><Lever id="dio" label="Inventory days" unit="days" min={-20} max={20} step={1} v={l.dio} set={dio => up({ dio })} /><Lever id="dpo" label="Payable days" unit="days" min={-20} max={20} step={1} v={l.dpo} set={dpo => up({ dpo })} /><Lever id="capex" label="Capital expenditure" unit="%" min={-50} max={50} step={1} v={l.capex} set={capex => up({ capex })} /><Lever id="rate" label="Interest rates" unit="bps" min={-200} max={400} step={25} v={l.rateBps} set={rateBps => up({ rateBps })} />
          <h4>Currency against the dollar</h4>{FXC.map(c => <Lever key={c} id={'fx' + c} label={`${c} ${SYMBOL[c]}`} unit="%" min={-25} max={25} v={l.fx[c] ?? 0} set={n => up({ fx: { ...l.fx, [c]: n } })} />)}</div></Panel>
      <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
        <div className="kpis" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>{(['REV', 'EBITDA', 'NI', 'FCF', 'LEV'] as const).map(k => { const x = get(S, k), y = get(B, k), d = x - y, good = k === 'LEV' ? d <= 0 : d >= 0, nil = Math.abs(d) < (k === 'LEV' ? .005 : 500); return <div className="kpi" key={k}><span>{METRICS.find(m => m[0] === k)![1]}</span><strong>{show(k, x)}</strong><small>{nil ? 'Same as base' : <span className={good ? 'good' : 'bad'}>{d < 0 ? '▼' : '▲'} {k === 'LEV' ? Math.abs(d).toFixed(2) + '×' : `${big(Math.abs(d), ccy)}, ${pct(Math.abs(d / y))}`}</span>}</small></div> })}</div>
        {leverage(S, Y[11]).ratio > 3 && <div className="note warn">Net debt / EBITDA passes the 3.00× limit at the end of 2027 in this scenario.</div>}
        <div className="cols c11">
          <ChartPanel name="Scenario EBITDA" title="EBITDA by month" table={{ name: 'EBITDA', head: ['Month', base.name, 'Scenario'], rows: ms.map(m => [monthShort(m), B.EBITDA[m] / 1e6, S.EBITDA[m] / 1e6]), title: [`${ccy} millions`] }}><LineChart label="EBITDA by month" labels={ms.map(monthShort)} split={ms.indexOf(base.through + 1)} fmt={fm} axis={axisM} lines={[{ name: 'Scenario', color: 'var(--s1)', vals: ms.map(m => S.EBITDA[m]) }, { name: base.name, color: 'var(--cmp)', dash: true, vals: ms.map(m => B.EBITDA[m]) }]} /></ChartPanel>
          <ChartPanel name="Scenario bridge" title="EBITDA change by assumption" sub="The axis doesn’t start at zero." table={{ name: 'Bridge', head: ['Assumption', `${ccy} millions`], rows: steps.map(x => [x.label, x.v / 1e6]) }}><Bridge label="Scenario bridge" height={208} steps={steps} fmt={fm} axis={axisM} /></ChartPanel>
          <ChartPanel name="Scenario cash" title="Cash by month" table={{ name: 'Cash', head: ['Month', base.name, 'Scenario'], rows: ms.map(m => [monthShort(m), B.CASH[m] / 1e6, S.CASH[m] / 1e6]), title: [`${ccy} millions`] }}><LineChart label="Cash by month" labels={ms.map(monthShort)} split={ms.indexOf(base.through + 1)} fmt={fm} axis={axisM} lines={[{ name: 'Scenario', color: 'var(--s1)', vals: ms.map(m => S.CASH[m]) }, { name: base.name, color: 'var(--cmp)', dash: true, vals: ms.map(m => B.CASH[m]) }]} /></ChartPanel>
          <ChartPanel name="Sensitivity" title="What EBITDA is most sensitive to" sub={`Each assumption alone, from January 2027, on ${base.name}`} table={{ name: 'Sensitivity', head: ['Assumption', `Best, ${ccy} M`, `Worst, ${ccy} M`], rows: sens.map(x => [x.label, x.v / 1e6, x.v2! / 1e6]) }}><HBars label="Sensitivity" names={['Raises EBITDA', 'Lowers EBITDA']} bars={sens} fmt={axisM} /></ChartPanel></div>
        <Panel title="Compare scenarios" sub={`Full year 2027, ${ccy}`} className="long" body={false}>{all.length ? <div className="scroll stick"><table><thead><tr><th>Measure</th><th className="n">{base.name}</th>{all.map(a => <th key={a.x.id} className="n"><button type="button" onClick={() => a.x.id !== sel && pick(a.x)} title="Open scenario">{a.x.name}{a.x.id === sel && dirty ? ' (edited)' : ''}</button></th>)}</tr></thead><tbody>{METRICS.map(([k, n]) => <tr key={k} className={k === 'EBITDA' ? 'sub' : ''}><td>{n}</td><td className="n">{sc(k, get(B, k))}</td>{all.map(a => <td key={a.x.id} className="n">{sc(k, get(a.c, k))}</td>)}</tr>)}</tbody></table></div> : <Empty title="No saved scenarios">Set some assumptions, then save them to compare here.</Empty>}</Panel>
      </div></div>
    {dlg && <Dialog title={{ new: 'Save scenario', copy: 'Save as a copy', edit: 'Rename scenario', version: 'Create forecast version' }[dlg.mode]} submitLabel={dlg.mode === 'version' ? 'Create version' : 'Save'} disabled={!dlg.name.trim()} onClose={() => setDlg(null)} submit={submit}><label className="lab"><span>Name</span><input className="in" autoFocus value={dlg.name} maxLength={60} onChange={e => setDlg({ ...dlg, name: e.target.value })} /></label><label className="lab"><span>Note</span><textarea className="ta" rows={3} value={dlg.note} onChange={e => setDlg({ ...dlg, note: e.target.value })} /></label>{dlg.mode === 'version' && <p className="muted">Volume, price and cost effects are written into the plan cells for every entity, so they can be edited. Cash, rate and currency assumptions stay attached to the version.</p>}</Dialog>}
  </>
}
