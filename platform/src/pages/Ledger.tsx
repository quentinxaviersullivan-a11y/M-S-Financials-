import { useDeferredValue, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { ACCT, ENTITIES, entity, INPUTS, LAST_ACTUAL, POSTABLE, monthShort, range, selName } from '../model/dims'
import { allTxns, journalTxns, Txn } from '../model/ledger'
import { RATES } from '../model/seed'
import { day, full } from '../lib/format'
import { Cond, nav, useIntent, useS, visible } from '../store'
import { applyConds, Field, FilterBar } from '../ui/filter'
import { copyText, Empty, ExportBtn, Fig, Find, Head, openMenu } from '../ui/kit'
import { openDrill } from '../ui/drill'

type R = Txn & { rep: number }
const FIELDS: Field<R>[] = [
  { id: 'ent', label: 'Entity', type: 'pick', get: r => entity(r.ent).name, options: ENTITIES.map(e => e.name) },
  { id: 'acct', label: 'Account', type: 'pick', get: r => ACCT[r.acct].name, options: POSTABLE.map(a => ACCT[a].name) },
  { id: 'month', label: 'Period', type: 'pick', get: r => monthShort(r.month), options: range(0, LAST_ACTUAL).reverse().map(monthShort) },
  { id: 'date', label: 'Date', type: 'date', get: r => r.date }, { id: 'source', label: 'Source', type: 'pick', get: r => r.source, options: ['Billing', 'Payables', 'Payroll', 'Fixed assets', 'Manual journal'] },
  { id: 'cc', label: 'Department', type: 'pick', get: r => r.cc, options: ['Commercial', 'Corporate', 'Digital', 'Engineering', 'Facilities', 'Field service', 'Group finance', 'IT', 'Manufacturing', 'Marketing', 'Sales', 'Supply chain'] },
  { id: 'party', label: 'Party', type: 'text', get: r => r.party }, { id: 'desc', label: 'Description', type: 'text', get: r => r.desc },
  { id: 'rep', label: 'Amount', type: 'num', get: r => r.rep }, { id: 'local', label: 'Local amount', type: 'num', get: r => r.amount },
]
const COLS: [string, string, boolean, (r: R) => string | number][] = [['date', 'Date', false, r => r.date], ['doc', 'Document', false, r => r.doc], ['ent', 'Entity', false, r => r.ent], ['acct', 'Account', false, r => ACCT[r.acct].code!], ['local', 'Local amount', true, r => r.amount], ['rep', '', true, r => r.rep], ['party', 'Party', false, r => r.party], ['desc', 'Description', false, r => r.desc], ['source', 'Source', false, r => r.source], ['cc', 'Department', false, r => r.cc]]
export function Ledger() {
  const s = useS(), ents = visible(s), { ccy } = s.ctx, [q, setQ] = useState(''), [conds, setC] = useState<Cond[]>([]), [sort, setSort] = useState<[string, 1 | -1]>(['date', -1])
  useIntent('ledger', i => setC(i.conds))
  const dq = useDeferredValue(q)
  const base = useMemo<R[]>(() => [...journalTxns(s.journals), ...allTxns()].filter(t => ents.includes(t.ent)).map(t => ({ ...t, rep: t.amount * RATES.ACT.avg[t.ccy][t.month] / RATES.ACT.avg[ccy][t.month] })), [s.journals, ents.join(), ccy])
  const rows = useMemo(() => { const w = dq.toLowerCase().split(/\s+/).filter(Boolean), g = COLS.find(c => c[0] === sort[0])![3]; let r = applyConds(base, conds, FIELDS); if (w.length) r = r.filter(t => { const x = `${t.doc} ${t.party} ${t.desc} ${ACCT[t.acct].name} ${ACCT[t.acct].code} ${entity(t.ent).name} ${t.source} ${t.amount}`.toLowerCase(); return w.every(y => x.includes(y)) }); return [...r].sort((a, b) => { const x = g(a), y = g(b); return (x < y ? -1 : x > y ? 1 : 0) * sort[1] }) }, [base, conds, dq, sort])
  const box = useRef<HTMLDivElement>(null), [top, setTop] = useState(0), [h, setH] = useState(600), RH = s.density === 'compact' ? 25 : 32
  useLayoutEffect(() => { const el = box.current; if (!el) return; const ro = new ResizeObserver(() => setH(el.clientHeight)); ro.observe(el); return () => ro.disconnect() }, [])
  useLayoutEffect(() => { box.current?.scrollTo(0, 0); setTop(0) }, [conds, dq, sort])
  const i0 = Math.max(0, Math.floor(top / RH) - 8), i1 = Math.min(rows.length, i0 + Math.ceil(h / RH) + 18)
  const accounts = new Set(rows.map(r => r.acct)), tot = accounts.size === 1 ? rows.reduce((t, r) => t + r.rep, 0) : NaN
  const add = (field: string, value: string) => setC([...conds.filter(c => c.field !== field), { field, op: 'is', value }])
  return <>
    <Head title="Ledger entries" sub={`${selName(s.ctx.ent)}, January 2025 to November 2026. Income statement entries and every posted journal; increases are positive.`}><Find value={q} onChange={setQ} placeholder="Search entries" />
      <ExportBtn name="Ledger" sheets={() => [{ name: 'Ledger', head: ['Date', 'Document', 'Entity', 'Account code', 'Account', 'Party', 'Description', 'Source', 'Department', 'Currency', 'Local amount', `Amount ${ccy}`], rows: rows.map(r => [r.date, r.doc, entity(r.ent).name, ACCT[r.acct].code!, ACCT[r.acct].name, r.party, r.desc, r.source, r.cc, r.ccy, r.amount, r.rep]), fmt: [...Array(10).fill('text'), 'n0', 'n0'] }]} /></Head>
    <FilterBar page="ledger" fields={FIELDS} conds={conds} set={setC} />
      <section className="panel grow"><div className="scroll grow" ref={box} tabIndex={0} aria-label="Ledger entries" onScroll={e => setTop(e.currentTarget.scrollTop)}>{rows.length ? <table><thead><tr>{COLS.map(([id, l, n]) => <th key={id} className={n ? 'n' : ''} aria-sort={sort[0] === id ? (sort[1] > 0 ? 'ascending' : 'descending') : undefined}><button type="button" onClick={() => setSort([id, sort[0] === id ? (-sort[1] as 1 | -1) : n || id === 'date' ? -1 : 1])}>{l || ccy}{sort[0] === id && (sort[1] > 0 ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}</button></th>)}</tr></thead><tbody>
        {i0 > 0 && <tr style={{ height: i0 * RH }}><td colSpan={10} style={{ padding: 0, border: 0 }} /></tr>}
        {rows.slice(i0, i1).map(r => <tr key={r.id} onContextMenu={e => openMenu(e, [{ label: 'Drill into this account', run: () => openDrill(r.acct, [r.month], r.ent) }, 'line', { label: `Only ${entity(r.ent).name}`, run: () => add('ent', entity(r.ent).name) }, { label: `Only ${ACCT[r.acct].name}`, run: () => add('acct', ACCT[r.acct].name) }, { label: `Only ${monthShort(r.month)}`, run: () => add('month', monthShort(r.month)) }, 'line', { label: 'Copy document number', run: () => copyText(r.doc) }, { label: 'Copy local amount', run: () => copyText(String(r.amount)) }])}><td>{day(r.date)}</td><td>{r.source === 'Manual journal' ? <button type="button" className="link" onClick={() => nav('journals', r.doc)}>{r.doc}</button> : r.doc}</td><td>{entity(r.ent).name}</td><td><span className="code">{ACCT[r.acct].code}</span>{INPUTS.includes(r.acct) ? <button type="button" className="link" onClick={() => openDrill(r.acct, [r.month], r.ent)}>{ACCT[r.acct].name}</button> : ACCT[r.acct].name}</td><td className="n"><span className="muted">{r.ccy} </span><Fig v={r.amount} dp={0} /></td><td className="n"><Fig v={r.rep} dp={0} /></td><td>{r.party}</td><td>{r.desc}</td><td>{r.source}</td><td>{r.cc}</td></tr>)}
        {i1 < rows.length && <tr style={{ height: (rows.length - i1) * RH }}><td colSpan={10} style={{ padding: 0, border: 0 }} /></tr>}</tbody></table> : <Empty title="No entries match" action={<button type="button" className="btn" onClick={() => { setC([]); setQ('') }}>Clear filters</button>}>Remove a filter or widen the search.</Empty>}</div>
        <div className="foot"><span><b>{full(rows.length)}</b> of {full(base.length)} entries</span><span className="r">{Number.isFinite(tot) ? <>Total <b>{full(tot)} {ccy}</b></> : rows.length ? 'Filter to one account to see a total' : ''}</span></div></section>
  </>
}
