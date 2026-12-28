import { useState } from 'react'
import { attempt, PERMS, roleName, ROLES, setPolicy, setScope, State, togglePerm, toast, useS } from '../store'
import { full } from '../lib/format'
import { Avatar, Head, Panel } from '../ui/kit'
import { ENTITIES, REGIONS } from '../model/dims'

function Limit({ s, k, label }: { s: State; k: 'journal' | 'capital'; label: string }) {
  const [t, st] = useState<string | null>(null), save = () => { if (t !== null) { const n = parseFloat(t.replace(/,/g, '')); if (n >= 0) attempt(() => { if (n !== s.policy[k]) { setPolicy(k, n); toast('Approval limit updated') } }); else toast('Enter an amount of zero or more.', 'bad'); st(null) } }
  return <label className="lab"><span>{label}</span><input id={'limit-' + k} className="in r" inputMode="numeric" value={t ?? full(s.policy[k]).replace('–', '0')} onChange={e => st(e.target.value)} onBlur={save} onKeyDown={e => e.key === 'Enter' && save()} /><small>The CFO also approves at or above this US dollar amount.</small></label>
}
export function Access() {
  const s = useS()
  return <>
    <Head title="Roles and access" sub="Changes apply immediately and are recorded in the audit history" />
    <Panel title="Permissions by role" className="long" body={false}><div className="scroll stick"><table><thead><tr><th>Permission</th>{ROLES.map(r => <th key={r.id} style={{ textAlign: 'center' }}>{r.name}</th>)}</tr></thead><tbody>{PERMS.map(p => <tr key={p.id}><td title={p.desc}>{p.name} <span className="muted">{p.desc}</span></td>{ROLES.map(r => <td key={r.id} style={{ textAlign: 'center' }}><input type="checkbox" checked={s.perms[r.id].includes(p.id)} aria-label={`${p.name} for ${r.name}`} onChange={() => attempt(() => togglePerm(r.id, p.id))} /></td>)}</tr>)}</tbody></table></div></Panel>
    <div className="cols c21"><Panel title="People" sub="Scope limits which entities a person can see and change" body={false}><div className="scroll"><table><thead><tr><th>Name</th><th>Role</th><th>Entity scope</th></tr></thead><tbody>{s.users.map(u => <tr key={u.id}><td><span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}><Avatar id={u.id} sm />{u.name}</span></td><td>{roleName(u.role)}</td><td><select className="in" style={{ width: 200, height: 24 }} aria-label={`Scope for ${u.name}`} value={u.scope} disabled={u.id === s.me} title={u.id === s.me ? 'You can’t change your own scope' : undefined} onChange={e => attempt(() => { setScope(u.id, e.target.value); toast(`Scope updated for ${u.name}`) })}><option value="GROUP">All entities</option>{REGIONS.map(r => <optgroup key={r.id} label={r.name}><option value={r.id}>{r.name}, all</option>{ENTITIES.filter(e => e.region === r.id).map(e => <option key={e.id} value={e.id}>{e.name}</option>)}</optgroup>)}</select></td></tr>)}</tbody></table></div></Panel>
      <Panel title="Approval limits"><div style={{ display: 'grid', gap: 12 }}><Limit s={s} k="journal" label="Adjusting journals" /><Limit s={s} k="capital" label="Capital requests" /><p className="muted">New versions always go to the Group Controller, then the CFO. Nobody can approve a request they prepared.</p></div></Panel></div>
  </>
}
