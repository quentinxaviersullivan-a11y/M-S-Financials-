import { attempt, resetDemo, set, toast, useCan, useS } from '../store'
import { ask, Head, Panel, Seg } from '../ui/kit'

const SOURCES = [['General ledger', 'SAP S/4HANA, Oracle Fusion or NetSuite', 'Generated entries that sum to each balance'], ['Planning', 'Workday Adaptive Planning or Anaplan', 'Generated budgets and forecasts, edited here'], ['Exchange rates', 'Bloomberg, LSEG or a central bank feed', 'Invented rates'], ['Bank balances', 'SWIFT or bank APIs', 'Derived from the cash flow statement'], ['Sign-in and roles', 'Okta or Microsoft Entra ID', 'Local user switcher, no authentication']]
const KEYS = [['Ctrl K or /', 'Search and commands'], ['G then O, S, V, T', 'Overview, statements, variance, treasury'], ['G then P, C, R', 'Planning grid, scenarios, versions'], ['G then A, L, H', 'Approvals, ledger, audit history'], ['[', 'Collapse or expand navigation'], ['Arrow keys, Enter', 'Move through a table and drill down'], ['Shift F10', 'Actions for the selected cell'], ['Esc', 'Close the drill-down']]
export function Preferences() {
  const s = useS(), can = useCan('access.manage')
  return <>
    <Head title="Data and preferences" />
    <Panel title="Data sources" sub="No live system is connected. Halvern Group, its people and all figures are fictional." className="long" body={false}><div className="scroll"><table><thead><tr><th>Data</th><th>Status</th><th>What you see now</th><th>Typical live source</th></tr></thead><tbody>{SOURCES.map(([a, b, c]) => <tr key={a}><td>{a}</td><td><span className="tag warn">Demonstration</span></td><td>{c}</td><td className="muted">{b}</td></tr>)}</tbody></table></div></Panel>
    <div className="cols c11"><Panel title="Appearance"><div style={{ display: 'grid', gap: 12, justifyItems: 'start' }}><div className="lab"><span>Theme</span><Seg label="Theme" value={s.theme} onChange={theme => set({ theme })} items={[{ id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }, { id: 'system', label: 'Match device' }]} /></div><div className="lab"><span>Row height</span><Seg label="Row height" value={s.density} onChange={density => set({ density })} items={[{ id: 'compact', label: 'Compact' }, { id: 'comfortable', label: 'Comfortable' }]} /></div>
      <div className="lab"><span>Demonstration data</span><small>Your changes are stored in this browser only.</small><button className="btn danger" style={{ justifySelf: 'start' }} disabled={!can} title={can ? undefined : 'Your role can’t restore data'} onClick={() => ask('Restore demonstration data?', 'This removes every change made in this browser, including versions, journals and audit entries.', 'Restore data', () => attempt(() => { resetDemo(); toast('Demonstration data restored') }))}>Restore demonstration data</button></div></div></Panel>
      <Panel title="Keyboard shortcuts" body={false}><table><tbody>{KEYS.map(([k, d]) => <tr key={k}><td style={{ width: 190 }}><kbd>{k}</kbd></td><td>{d}</td></tr>)}</tbody></table></Panel></div>
  </>
}
