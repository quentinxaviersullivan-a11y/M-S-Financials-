import { useState } from 'react'
import { Bookmark, ListFilter, X } from 'lucide-react'
import { attempt, Cond, deleteView, saveView, toast, useStore } from '../store'
import { Dialog, MenuItem, openMenu } from './kit'

export interface Field<T> { id: string; label: string; type: 'pick' | 'text' | 'num' | 'date'; get: (r: T) => string | number; options?: string[] }
const OPS: Record<string, [string, string][]> = {
  pick: [['is', 'is'], ['not', 'is not']], text: [['has', 'contains'], ['nhas', 'doesn’t contain'], ['is', 'is']],
  num: [['gt', 'over'], ['lt', 'under'], ['eq', 'equals']], date: [['gte', 'on or after'], ['lte', 'on or before'], ['is', 'on']],
}
/** Conditions on the same field with "is" widen the match; everything else narrows it. */
export function applyConds<T>(rows: T[], conds: Cond[], fields: Field<T>[]): T[] {
  const any = new Map<string, Set<string>>(), all: ((r: T) => boolean)[] = []
  for (const c of conds) {
    const f = fields.find(x => x.id === c.field); if (!f || c.value === '') continue
    const v = c.value.toLowerCase(), n = parseFloat(c.value.replace(/,/g, '')), S = (r: T) => String(f.get(r)).toLowerCase(), D = (r: T) => String(f.get(r)).slice(0, 10)
    if (c.op === 'is' && f.type !== 'date') { any.set(c.field, (any.get(c.field) ?? new Set()).add(v)); continue }
    all.push({ is: (r: T) => D(r) === c.value, not: (r: T) => S(r) !== v, has: (r: T) => S(r).includes(v), nhas: (r: T) => !S(r).includes(v), gt: (r: T) => Math.abs(+f.get(r)) > n, lt: (r: T) => Math.abs(+f.get(r)) < n, eq: (r: T) => Math.abs(Math.abs(+f.get(r)) - Math.abs(n)) < .5, gte: (r: T) => D(r) >= c.value, lte: (r: T) => D(r) <= c.value }[c.op] ?? (() => true))
  }
  const sets = [...any].map(([k, set]) => { const f = fields.find(x => x.id === k)!; return (r: T) => set.has(String(f.get(r)).toLowerCase()) })
  return all.length || sets.length ? rows.filter(r => all.every(t => t(r)) && sets.every(t => t(r))) : rows
}
export function FilterBar<T>({ page, fields, conds, set }: { page: string; fields: Field<T>[]; conds: Cond[]; set: (c: Cond[]) => void }) {
  const views = useStore(s => s.views), mine = views.filter(v => v.page === page), [d, setD] = useState<{ i: number; c: Cond } | null>(null), [name, setN] = useState<string | null>(null)
  const f = d && fields.find(x => x.id === d.c.field)!, start = (x: Field<T>): Cond => ({ field: x.id, op: OPS[x.type][0][0], value: x.type === 'pick' ? x.options![0] : '' })
  const put = () => { if (!d || !d.c.value) return; if (f!.type === 'num' && !Number.isFinite(parseFloat(d.c.value.replace(/,/g, '')))) return toast('Enter a number.', 'bad'); set(d.i < 0 ? [...conds, d.c] : conds.map((c, k) => (k === d.i ? d.c : c))); setD(null) }
  const vm = (): MenuItem[] => [...(mine.length ? [{ head: 'Saved views' } as MenuItem, ...mine.map(v => ({ label: v.name, on: JSON.stringify(v.conds) === JSON.stringify(conds), run: () => set(v.conds) }))] : []), 'line', { label: 'Save current filters', off: !conds.length, run: () => setN('') }, ...(mine.length ? [{ head: 'Remove' } as MenuItem, ...mine.map(v => ({ label: v.name, danger: true, run: () => { attempt(() => deleteView(v.id)); toast(`${v.name} removed`) } }))] : [])]
  return <div className="filters"><button type="button" className="btn" aria-haspopup="menu" onClick={e => openMenu(e, fields.map(x => ({ label: x.label, run: () => setD({ i: -1, c: start(x) }) })))}><ListFilter size={14} />Filter</button><button type="button" className="btn" aria-haspopup="menu" onClick={e => openMenu(e, vm())}><Bookmark size={14} />Views</button>
    {conds.map((c, i) => { const x = fields.find(q => q.id === c.field); return x && <span className="chip" key={i}><button type="button" onClick={() => setD({ i, c })} title="Change filter">{x.label} {OPS[x.type].find(o => o[0] === c.op)?.[1]} <b>{x.type === 'num' ? (+c.value.replace(/,/g, '')).toLocaleString('en-US') : c.value}</b></button><button type="button" aria-label={`Remove filter ${x.label}`} onClick={() => set(conds.filter((_, k) => k !== i))}><X size={12} /></button></span> })}
    {conds.length > 0 && <button type="button" className="btn ghost" onClick={() => set([])}>Clear all</button>}
    {d && f && <Dialog title={`Filter by ${f.label.toLowerCase()}`} submitLabel={d.i < 0 ? 'Add filter' : 'Update filter'} disabled={!d.c.value} onClose={() => setD(null)} submit={put}><div className="cols c11"><label className="lab"><span>Condition</span><select className="in" value={d.c.op} onChange={e => setD({ ...d, c: { ...d.c, op: e.target.value } })}>{OPS[f.type].map(o => <option key={o[0]} value={o[0]}>{o[1]}</option>)}</select></label><label className="lab"><span>Value</span>{f.type === 'pick' ? <select className="in" autoFocus value={d.c.value} onChange={e => setD({ ...d, c: { ...d.c, value: e.target.value } })}>{f.options!.map(o => <option key={o}>{o}</option>)}</select> : <input className="in" autoFocus type={f.type === 'date' ? 'date' : 'text'} inputMode={f.type === 'num' ? 'decimal' : undefined} value={d.c.value} onChange={e => setD({ ...d, c: { ...d.c, value: e.target.value } })} />}</label></div>{f.type === 'pick' && <p className="muted">Add the filter again to include more than one value.</p>}</Dialog>}
    {name !== null && <Dialog title="Save view" submitLabel="Save view" disabled={!name.trim()} onClose={() => setN(null)} submit={() => { saveView(page, name.trim(), conds); toast(`${name.trim()} saved`); setN(null) }}><label className="lab"><span>Name</span><input className="in" autoFocus maxLength={40} value={name} onChange={e => setN(e.target.value)} /></label></Dialog>}
  </div>
}
