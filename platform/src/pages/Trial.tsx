import { useState } from 'react'
import { CircleAlert, CircleCheck } from 'lucide-react'
import { ACCT, entity, LAST_ACTUAL, monthLabel, range } from '../model/dims'
import { cube, LIVE } from '../model/engine'
import { trialBalance } from '../model/gl'
import { full } from '../lib/format'
import { nav, scopeOf, useS } from '../store'
import { openDrill } from '../ui/drill'
import { copyText, ExportBtn, Fig, Find, Head, openMenu, Sel } from '../ui/kit'
import { EntityOptions } from '../ui/shell'

export function Trial() {
  const s = useS(), sc = scopeOf(s), [e0, setE] = useState(sc.includes(s.ctx.ent) ? s.ctx.ent : sc[0]), ent = sc.includes(e0) ? e0 : sc[0], [m, setM] = useState(Math.min(LAST_ACTUAL, Math.max(1, s.ctx.period))), [q, setQ] = useState(''), [zero, setZ] = useState(false)
  const all = trialBalance(cube(s, LIVE, [ent], 'LOCAL'), m), c = entity(ent).ccy, w = q.toLowerCase(), rows = all.filter(r => `${ACCT[r.acct].code} ${ACCT[r.acct].name}`.toLowerCase().includes(w) && (zero || Math.abs(r.open) + r.dr + r.cr > .5))
  const t = (f: (r: typeof all[0]) => number) => all.reduce((x, r) => x + f(r), 0), diff = t(r => r.close)
  return <>
    <Head title="Trial balance" sub={`${entity(ent).legal}, ${monthLabel(m)}, ${c}`}><Sel label="Company" value={ent} onChange={setE}><EntityOptions s={s} leaf /></Sel><Sel label="Period" value={m} onChange={x => setM(+x)}>{range(1, LAST_ACTUAL).reverse().map(x => <option key={x} value={x}>{monthLabel(x)}</option>)}</Sel><Find value={q} onChange={setQ} placeholder="Find an account" /><label className="chk"><input type="checkbox" checked={zero} onChange={e => setZ(e.target.checked)} />Zero balances</label>
      <ExportBtn name={`Trial balance ${entity(ent).name} ${monthLabel(m)}`} sheets={() => [{ name: 'Trial balance', title: [`${entity(ent).legal}, ${monthLabel(m)}, ${c}`], head: ['Code', 'Account', 'Opening', 'Net debit', 'Net credit', 'Closing debit', 'Closing credit'], rows: all.map(r => [ACCT[r.acct].code!, ACCT[r.acct].name, r.open, r.dr, r.cr, Math.max(0, r.close), Math.max(0, -r.close)]), fmt: ['text', 'text', 'n0', 'n0', 'n0', 'n0', 'n0'] }]} /></Head>
    <section className="panel grow"><div className="scroll grow"><table><thead><tr><th style={{ width: 70 }}>Code</th><th>Account</th><th className="n">Opening balance</th><th className="n">Net debit</th><th className="n">Net credit</th><th className="n">Closing debit</th><th className="n">Closing credit</th></tr></thead>
      <tbody>{rows.map(r => <tr key={r.acct} onContextMenu={e => openMenu(e, [{ label: 'Drill down', run: () => openDrill(r.acct, [m], ent) }, { label: 'Reconcile', off: ACCT[r.acct].stmt !== 'BS', run: () => nav('close', { ent, tab: 'recs' }) }, { label: 'Copy closing balance', run: () => copyText(String(Math.round(r.close))) }])}><td className="muted">{ACCT[r.acct].code}</td><td><button type="button" className="link" onClick={() => openDrill(r.acct, [m], ent)}>{ACCT[r.acct].name}</button></td><td className="n"><Fig v={r.open} dp={0} /></td><td className="n"><Fig v={r.dr} dp={0} /></td><td className="n"><Fig v={r.cr} dp={0} /></td><td className="n">{r.close > .5 ? <Fig v={r.close} dp={0} /> : ''}</td><td className="n">{r.close < -.5 ? <Fig v={-r.close} dp={0} /> : ''}</td></tr>)}</tbody>
      <tfoot><tr className="tot"><td /><td>Total</td><td className="n"><Fig v={t(r => r.open)} dp={0} /></td><td className="n"><Fig v={t(r => r.dr)} dp={0} /></td><td className="n"><Fig v={t(r => r.cr)} dp={0} /></td><td className="n"><Fig v={t(r => Math.max(0, r.close))} dp={0} /></td><td className="n"><Fig v={t(r => Math.max(0, -r.close))} dp={0} /></td></tr></tfoot></table></div>
      <div className="foot">{Math.abs(diff) < 1 ? <span className="good" style={{ display: 'flex', gap: 6, alignItems: 'center' }}><CircleCheck size={14} />Debits equal credits</span> : <span className="bad"><CircleAlert size={14} /> Out by {full(diff)}</span>}<span className="r">Opening balances: debits positive, credits in parentheses. Income accounts restart each January.</span></div></section>
  </>
}
