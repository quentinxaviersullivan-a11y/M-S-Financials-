import { ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeftRight, BookOpen, Boxes, Building2, CalendarCheck, ChartSpline, ChevronDown, Columns3, Contact, FileSpreadsheet, HardHat, LayoutGrid, ListTree, NotebookPen, Repeat, Scale as Balance, SlidersHorizontal, Users, ClipboardCheck, FileClock, GitCompareArrows, History, Landmark, LayoutDashboard, Menu as MenuIcon, Moon, PanelLeft, Search, Settings2, ShieldCheck, Sun, Table, Tags, UserRound } from 'lucide-react'
import { ACCOUNTS, Basis, BASES, Ccy, ENTITIES, monthLabel, REGIONS, REPORT_CCYS, range, yearOf, LAST_ACTUAL, basisMonths, basisLabel } from '../model/dims'
import { LIVE } from '../model/engine'
import { Scale } from '../lib/format'
import { blocked, can, getState, getUI, nav, roleName, scopeOf, set, setCtx, setUI, State, switchUser, useS, useUI, user, Perm } from '../store'
import { AskHost, Avatar, Empty, guarded, leaveThen, MenuHost, openMenu, Sel, Toasts } from './kit'
import { DrillDrawer } from './drill'
import { Overview } from '../pages/Overview'
import { Statements } from '../pages/Statements'
import { Variance } from '../pages/Variance'
import { Planning } from '../pages/Planning'
import { Scenarios } from '../pages/Scenarios'
import { Versions } from '../pages/Versions'
import { Approvals } from '../pages/Approvals'
import { Ledger } from '../pages/Ledger'
import { Treasury } from '../pages/Treasury'
import { Audit } from '../pages/Audit'
import { Access } from '../pages/Access'
import { Preferences } from '../pages/Preferences'
import { Journals } from '../pages/Journals'
import { Recurring } from '../pages/Recurring'
import { Trial } from '../pages/Trial'
import { Close } from '../pages/Close'
import { ChartOfAccounts } from '../pages/Accounts'
import { Models } from '../pages/Models'
import { Workforce } from '../pages/Workforce'
import { Projects } from '../pages/Projects'
import { Pipeline } from '../pages/Pipeline'
import { Customers, SalesSetup } from '../pages/Customers'
import { Reports } from '../pages/Reports'
import { Dashboards } from '../pages/Dashboards'

const GROUPS = ['Report', 'Plan', 'Accounting', 'Customers', 'Control', 'Administer']
interface Page { id: string; name: string; icon: ReactNode; el: () => JSX.Element; group: string; ctx?: string[]; perm?: Perm; keys?: string }
const I = { size: 16, strokeWidth: 1.8 }
const ALL = ['ent', 'period', 'basis', 'cmp', 'ccy', 'scale']
export const PAGES: Page[] = [
  { id: 'overview', name: 'Overview', icon: <LayoutDashboard {...I} />, el: Overview, group: 'Report', ctx: ALL, keys: 'g o' },
  { id: 'statements', name: 'Statements', icon: <Table {...I} />, el: Statements, group: 'Report', ctx: ALL, keys: 'g s' },
  { id: 'variance', name: 'Variance', icon: <GitCompareArrows {...I} />, el: Variance, group: 'Report', ctx: ALL, keys: 'g v' },
  { id: 'treasury', name: 'Treasury and currency', icon: <Landmark {...I} />, el: Treasury, group: 'Report', ctx: ['ent', 'period', 'ccy', 'scale'], keys: 'g t' },
  { id: 'dashboards', name: 'Dashboards', icon: <LayoutGrid {...I} />, el: Dashboards, group: 'Report', ctx: ALL, keys: 'g d' },
  { id: 'reports', name: 'Report builder', icon: <FileSpreadsheet {...I} />, el: Reports, group: 'Report', ctx: ['ent', 'period', 'ccy', 'scale'], keys: 'g b' },
  { id: 'planning', name: 'Planning grid', icon: <ChartSpline {...I} />, el: Planning, group: 'Plan', keys: 'g p' },
  { id: 'scenarios', name: 'Scenarios', icon: <ArrowLeftRight {...I} />, el: Scenarios, group: 'Plan', ctx: ['ent', 'ccy', 'scale'], keys: 'g c' },
  { id: 'versions', name: 'Versions', icon: <Tags {...I} />, el: Versions, group: 'Plan', ctx: ['ent', 'ccy', 'scale'], keys: 'g r' },
  { id: 'models', name: 'Model builder', icon: <Boxes {...I} />, el: Models, group: 'Plan', keys: 'g m' },
  { id: 'workforce', name: 'Workforce', icon: <Users {...I} />, el: Workforce, group: 'Plan', ctx: ['ent'], keys: 'g w' },
  { id: 'projects', name: 'Capital projects', icon: <HardHat {...I} />, el: Projects, group: 'Plan', ctx: ['ent'], keys: 'g x' },
  { id: 'journals', name: 'Journals', icon: <NotebookPen {...I} />, el: Journals, group: 'Accounting', keys: 'g j' },
  { id: 'recurring', name: 'Recurring and allocations', icon: <Repeat {...I} />, el: Recurring, group: 'Accounting' },
  { id: 'ledger', name: 'Ledger entries', icon: <BookOpen {...I} />, el: Ledger, group: 'Accounting', ctx: ['ent', 'ccy'], keys: 'g l' },
  { id: 'trial', name: 'Trial balance', icon: <Balance {...I} />, el: Trial, group: 'Accounting', keys: 'g y' },
  { id: 'close', name: 'Period close', icon: <CalendarCheck {...I} />, el: Close, group: 'Accounting', keys: 'g e' },
  { id: 'accounts', name: 'Chart of accounts', icon: <ListTree {...I} />, el: ChartOfAccounts, group: 'Accounting' },
  { id: 'pipeline', name: 'Pipeline', icon: <Columns3 {...I} />, el: Pipeline, group: 'Customers', keys: 'g i' },
  { id: 'customers', name: 'Accounts and leads', icon: <Contact {...I} />, el: Customers, group: 'Customers', keys: 'g u' },
  { id: 'salessetup', name: 'Sales set-up', icon: <SlidersHorizontal {...I} />, el: SalesSetup, group: 'Customers' },
  { id: 'approvals', name: 'Approvals', icon: <ClipboardCheck {...I} />, el: Approvals, group: 'Control', keys: 'g a' },
  { id: 'audit', name: 'Audit history', icon: <History {...I} />, el: Audit, group: 'Control', perm: 'audit.view', keys: 'g h' },
  { id: 'access', name: 'Roles and access', icon: <ShieldCheck {...I} />, el: Access, group: 'Administer', perm: 'access.manage' },
  { id: 'preferences', name: 'Data and preferences', icon: <Settings2 {...I} />, el: Preferences, group: 'Administer' },
]

export const EntityOptions = ({ s, leaf }: { s: State; leaf?: boolean }) => {
  const sc = scopeOf(s), rs = REGIONS.map(r => ({ r, es: ENTITIES.filter(e => e.region === r.id && sc.includes(e.id)) })).filter(x => x.es.length)
  return <>{!leaf && sc.length === ENTITIES.length && <option value="GROUP">All entities</option>}{rs.map(({ r, es }) => <optgroup key={r.id} label={r.name}>{!leaf && es.length > 1 && <option value={r.id}>{r.name}, all</option>}{es.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}</optgroup>)}</>
}
function ContextBar({ show }: { show: string[] }) {
  const s = useS(), c = s.ctx, has = (k: string) => show.includes(k)
  return <div className="ctx" role="toolbar" aria-label="Reporting context">
    {has('ent') && <Sel label="Entity" value={c.ent} onChange={ent => setCtx({ ent })}><EntityOptions s={s} /></Sel>}
    {has('period') && <Sel label="Period" value={c.period} onChange={p => setCtx({ period: +p })}>{[2025, 2026, 2027].map(y => <optgroup key={y} label={String(y)}>{range((y - 2025) * 12, (y - 2025) * 12 + 11).map(m => <option key={m} value={m}>{monthLabel(m)}{m > LAST_ACTUAL ? ' (forecast)' : ''}</option>)}</optgroup>)}</Sel>}
    {has('basis') && <Sel label="Basis" value={c.basis} onChange={b => setCtx({ basis: b as Basis })}>{BASES.map(b => <option key={b.id} value={b.id}>{b.label}</option>)}</Sel>}
    {has('cmp') && <Sel label="Compare with" value={c.cmp} onChange={cmp => setCtx({ cmp })}><option value="BUD">Budget for the year</option><option value="PY">Prior year</option><optgroup label="Versions">{s.versions.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</optgroup></Sel>}
    {has('ccy') && <Sel label="Currency" value={c.ccy} onChange={x => setCtx({ ccy: x as Ccy })}>{REPORT_CCYS.map(x => <option key={x}>{x}</option>)}</Sel>}
    {has('scale') && <Sel label="Show in" value={c.scale} onChange={x => setCtx({ scale: x as Scale })}><option value="M">Millions</option><option value="K">Thousands</option><option value="U">Units</option></Sel>}
  </div>
}

const dark = (t: State['theme']) => t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
export function App() {
  const s = useS(), u = useUI(x => x), g = useRef(0), main = useRef<HTMLElement>(null)
  const [hash, setHash] = useState(() => location.hash.slice(1)), page = PAGES.find(p => p.id === hash) ?? PAGES[0], [sys, setSys] = useState(0), [visit, setVisit] = useState(0), at = useRef(page.id); at.current = page.id
  useEffect(() => { const f = () => {
    const to = location.hash.slice(1), go = () => { setHash(to); setUI({ drill: [], navOpen: false }) }
    if (to === at.current || !guarded()) return go()
    // Stay put until the person decides, and hold anything the new page was asked to open.
    const intent = getUI().intent; history.replaceState(null, '', '#' + at.current); setUI({ intent: {}, navOpen: false }); leaveThen(() => { history.pushState(null, '', '#' + to); setUI({ intent }); go() })
  }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  useEffect(() => { const m = matchMedia('(prefers-color-scheme: dark)'), f = () => setSys(x => x + 1); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, [])
  useEffect(() => { document.documentElement.dataset.theme = dark(s.theme) ? 'dark' : 'light'; document.documentElement.dataset.density = s.density }, [s.theme, s.density, sys])
  useEffect(() => { main.current?.scrollTo(0, 0) }, [page.id])
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); return setUI({ palette: !document.querySelector('dialog.pal') }) }
      const t = e.target as HTMLElement
      if (e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(t.tagName) || document.querySelector('dialog[open]')) return
      if (e.key === 'Escape') return setUI({ drill: [], navOpen: false })
      if (e.key === '/') { e.preventDefault(); return setUI({ palette: true }) }
      // the planning grid starts an edit on any typed character
      if (t.closest('.plan')) return
      if (e.key === '[') return set({ navSlim: !getState().navSlim })
      if (e.key === 'g') { g.current = Date.now(); return }
      if (Date.now() - g.current < 1200) { const p = PAGES.find(p => p.keys === 'g ' + e.key); if (p && (!p.perm || can(p.perm))) { e.preventDefault(); nav(p.id) } g.current = 0 }
    }
    addEventListener('keydown', f); return () => removeEventListener('keydown', f)
  }, [])
  const mine = s.requests.filter(r => !blocked(r, s)).length, me = user(s), pages = PAGES.filter(p => !p.perm || can(p.perm, s)), allowed = pages.includes(page), El = page.el
  const isDark = dark(s.theme)
  return <div className={`app ${s.navSlim ? 'slim' : ''} ${u.navOpen ? 'navopen' : ''}`}>
    <aside className="side"><div className="brand"><i style={{ fontStyle: 'normal' }}>M&amp;S</i><span className={s.navSlim ? 'sr' : ''}>Financials</span></div>
      <nav aria-label="Main">{GROUPS.map(gr => <div key={gr}><h2><button type="button" className="navh" aria-expanded={s.navSlim || !s.navShut.includes(gr)} onClick={() => set({ navShut: s.navShut.includes(gr) ? s.navShut.filter(x => x !== gr) : [...s.navShut, gr] })}>{gr}<ChevronDown size={12} /></button></h2>{pages.filter(p => p.group === gr && (s.navSlim || !s.navShut.includes(gr) || p === page)).map(p => <a key={p.id} href={'#' + p.id} className={`navi ${p === page ? 'on' : ''}`} onClick={() => p === page && leaveThen(() => { setVisit(v => v + 1); setUI({ navOpen: false }) })} aria-current={p === page ? 'page' : undefined} title={s.navSlim ? p.name : undefined} aria-label={p.name}>{p.icon}<span>{p.name}</span>{p.id === 'approvals' && mine > 0 && <b title={`${mine} awaiting you`}>{mine}</b>}</a>)}</div>)}</nav>
      <footer><button type="button" className="navi" onClick={() => (innerWidth <= 760 ? setUI({ navOpen: false }) : set({ navSlim: !s.navSlim }))} aria-label={s.navSlim ? 'Expand navigation' : 'Collapse navigation'} title={s.navSlim ? 'Expand navigation ([)' : undefined}><PanelLeft {...I} /><span>Collapse</span></button></footer></aside>
    <div className="scrim" onClick={() => setUI({ navOpen: false })} />
    <div className="main">
      <div className="top"><button type="button" className="btn icon ghost burger" aria-label="Open navigation" onClick={() => setUI({ navOpen: true })}><MenuIcon size={18} /></button>
        <button type="button" className="search" onClick={() => setUI({ palette: true })}><Search size={14} /><span>Search or run a command</span><kbd>{/Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘K' : 'Ctrl K'}</kbd></button>
        <button type="button" className="demo" onClick={() => nav('preferences')} title="All companies, people and figures are fictional. See data sources.">Demo data</button>
        <button type="button" className="btn icon ghost" aria-label={isDark ? 'Use light theme' : 'Use dark theme'} title={isDark ? 'Use light theme' : 'Use dark theme'} onClick={() => set({ theme: isDark ? 'light' : 'dark' })}>{isDark ? <Sun size={16} /> : <Moon size={16} />}</button>
        <button type="button" className="who" aria-haspopup="menu" aria-label={`Viewing as ${me.name}. Switch user`} onClick={e => openMenu(e, [{ head: 'View as (demonstration sign-in)' }, ...s.users.map(x => ({ label: `${x.name}, ${roleName(x.role)}`, icon: <UserRound size={14} />, on: x.id === s.me, run: () => switchUser(x.id) }))])}><Avatar id={me.id} /><span><strong>{me.name}</strong><small>{roleName(me.role)}</small></span></button></div>
      {page.ctx && allowed ? <ContextBar show={page.ctx} /> : <div />}
      <main ref={main} key={page.id + s.me + visit} className={`page ${['statements', 'planning', 'ledger', 'audit', 'variance', 'approvals', 'models', 'trial', 'close', 'accounts', 'pipeline', 'customers', 'salessetup', 'reports'].includes(page.id) ? 'fill' : ''} ${['variance', 'approvals', 'models', 'reports'].includes(page.id) ? 'stackable' : ''}`}>
        <div className="printhead">M&amp;S Financials. {page.name}. {basisLabel(s.ctx.basis, s.ctx.period)}, {s.ctx.ccy}. Demonstration data.</div>
        {allowed ? <El /> : <Empty title={`${page.name} isn’t available to your role`} action={<button type="button" className="btn" onClick={() => nav('overview')}>Go to overview</button>}>An access administrator can grant it under Roles and access.</Empty>}
      </main>
      <DrillDrawer />
    </div>
    {u.palette && <Palette pages={pages} />}<MenuHost /><AskHost /><Toasts />
  </div>
}

interface Cmd { id: string; group: string; label: string; hint?: string; icon: ReactNode; words?: string; run: () => void }
function Palette({ pages }: { pages: Page[] }) {
  const s = useS(), [q, setQ] = useState(''), [i, setI] = useState(0), ref = useRef<HTMLDialogElement>(null), list = useRef<HTMLUListElement>(null)
  useEffect(() => { const d = ref.current!; d.showModal(); return () => d.close() }, [])
  const close = () => setUI({ palette: false }), ic = { size: 15 }
  const cmds = useMemo<Cmd[]>(() => {
    const ok = (p: Perm) => can(p, s), months = basisMonths(s.ctx.basis, s.ctx.period), sc = scopeOf(s)
    return [
      ...pages.map(p => ({ id: p.id, group: 'Go to', label: p.name, hint: p.keys, icon: p.icon, run: () => nav(p.id) })),
      ...(ok('journal.create') ? [{ id: 'nj', group: 'Actions', label: 'New journal', words: 'adjusting entry post', icon: <NotebookPen {...ic} />, run: () => nav('journals', 'new') }] : []),
      ...(ok('workforce.edit') ? [{ id: 'np', group: 'Actions', label: 'New position', words: 'hire headcount', icon: <Users {...ic} />, run: () => nav('workforce', 'new') }, { id: 'nx', group: 'Actions', label: 'New capital project', words: 'capex investment', icon: <HardHat {...ic} />, run: () => nav('projects', 'new') }] : []),
      ...(ok('crm.edit') ? [{ id: 'no', group: 'Actions', label: 'New opportunity', words: 'deal sale', icon: <Columns3 {...ic} />, run: () => nav('pipeline', 'new') }] : []),
      ...(ok('report.edit') ? [{ id: 'nr', group: 'Actions', label: 'New report', icon: <FileSpreadsheet {...ic} />, run: () => nav('reports', 'new') }, { id: 'nd', group: 'Actions', label: 'New dashboard', icon: <LayoutGrid {...ic} />, run: () => nav('dashboards', 'new') }] : []),
      ...(ok('capex.create') ? [{ id: 'nc', group: 'Actions', label: 'New capital request', icon: <ClipboardCheck {...ic} />, run: () => nav('approvals', 'new') }] : []),
      ...(ok('version.manage') ? [{ id: 'nv', group: 'Actions', label: 'New forecast version', icon: <Tags {...ic} />, run: () => nav('versions', 'new') }] : []),
      ...(ok('scenario.edit') ? [{ id: 'ns', group: 'Actions', label: 'New scenario', icon: <ArrowLeftRight {...ic} />, run: () => nav('scenarios', 'new') }] : []),
      { id: 'th', group: 'Actions', label: dark(s.theme) ? 'Use light theme' : 'Use dark theme', icon: <Moon {...ic} />, words: 'dark light mode', run: () => set({ theme: dark(s.theme) ? 'light' : 'dark' }) },
      { id: 'dn', group: 'Actions', label: s.density === 'compact' ? 'Use comfortable rows' : 'Use compact rows', words: 'density', icon: <Table {...ic} />, run: () => set({ density: s.density === 'compact' ? 'comfortable' : 'compact' }) },
      ...s.requests.filter(r => r.status === 'Open').map(r => ({ id: r.id, group: 'Requests', label: r.title, hint: r.id, icon: <ClipboardCheck {...ic} />, run: () => nav('approvals', r.id) })),
      ...s.journals.filter(j => sc.includes(j.ent)).map(j => ({ id: 'j' + j.id, group: 'Journals', label: j.desc, hint: j.id, icon: <NotebookPen {...ic} />, run: () => nav('journals', j.id) })),
      ...s.crm.opps.filter(o => sc.includes(o.ent)).map(o => ({ id: 'o' + o.id, group: 'Opportunities', label: o.name, hint: s.crm.accounts.find(a => a.id === o.acc)?.name, icon: <Columns3 {...ic} />, run: () => nav('pipeline', o.id) })),
      ...s.crm.accounts.filter(a => sc.includes(a.ent)).map(a => ({ id: 'q' + a.id, group: 'Customers', label: a.name, hint: a.industry, icon: <Contact {...ic} />, run: () => nav('customers', { acc: a.id }) })),
      ...s.reports.map(r => ({ id: 'p' + r.id, group: 'Reports', label: r.name, icon: <FileSpreadsheet {...ic} />, run: () => nav('reports', r.id) })),
      ...ACCOUNTS.map(a => ({ id: 'a' + a.id, group: 'Accounts', label: a.name, hint: a.code ?? { IS: 'Income statement', BS: 'Balance sheet', CF: 'Cash flow' }[a.stmt], icon: <FileClock {...ic} />, words: (a.code ?? '') + ' drill', run: () => setUI({ drill: [{ acct: a.id, ent: s.ctx.ent, months, ver: LIVE, label: basisLabel(s.ctx.basis, s.ctx.period) }] }) })),
      ...ENTITIES.filter(e => sc.includes(e.id)).map(e => ({ id: 'e' + e.id, group: 'Entities', label: e.name, hint: e.legal, words: e.legal + e.iso, icon: <Building2 {...ic} />, run: () => setCtx({ ent: e.id }) })),
      ...REGIONS.filter(r => ENTITIES.filter(e => e.region === r.id).every(e => sc.includes(e.id))).map(r => ({ id: 'r' + r.id, group: 'Entities', label: `${r.name} region`, icon: <Building2 {...ic} />, run: () => setCtx({ ent: r.id }) })),
      ...range(0, 35).map(m => ({ id: 'm' + m, group: 'Periods', label: monthLabel(m), words: String(yearOf(m)), hint: m > LAST_ACTUAL ? 'Forecast' : 'Actual', icon: <History {...ic} />, run: () => setCtx({ period: m }) })),
      ...s.users.map(x => ({ id: 'u' + x.id, group: 'View as', label: x.name, hint: roleName(x.role), icon: <UserRound {...ic} />, words: roleName(x.role), run: () => switchUser(x.id) })),
    ]
  }, [s, pages])
  const t = q.toLowerCase().trim().split(/\s+/).filter(Boolean)
  const hits = t.length ? cmds.map(c => { const l = c.label.toLowerCase(), all = `${l} ${c.hint ?? ''} ${c.words ?? ''} ${c.group}`.toLowerCase(); return { c, r: !t.every(w => all.includes(w)) ? -1 : l.startsWith(t[0]) ? 0 : l.includes(t[0]) ? 1 : 2 } }).filter(x => x.r >= 0).sort((a, b) => a.r - b.r).slice(0, 40).map(x => x.c) : cmds.filter(c => c.group === 'Go to' || c.group === 'Actions')
  const groups = [...new Set(hits.map(h => h.group))], flat = groups.flatMap(g => hits.filter(h => h.group === g)), k = Math.min(i, flat.length - 1)
  useEffect(() => { list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }) }, [k, q])
  const go = (c?: Cmd) => { if (c) { close(); c.run() } }
  return <dialog className="pal" ref={ref} aria-label="Command palette" onCancel={e => { e.preventDefault(); close() }} onClick={e => e.target === ref.current && close()} onKeyDown={e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setI((k + 1) % flat.length || 0) } else if (e.key === 'ArrowUp') { e.preventDefault(); setI((k - 1 + flat.length) % flat.length || 0) } else if (e.key === 'Enter') { e.preventDefault(); go(flat[k]) }
  }}><div className="q"><Search size={17} /><input autoFocus value={q} onChange={e => { setQ(e.target.value); setI(0) }} placeholder="Search pages, accounts, entities, periods, requests" role="combobox" aria-expanded="true" aria-controls="pal-list" aria-activedescendant={flat[k] ? 'c-' + flat[k].id : undefined} aria-label="Command" /><kbd>Esc</kbd></div>
    <ul id="pal-list" role="listbox" ref={list}>{flat.length ? groups.map(gr => [<li key={gr} className="h" role="presentation">{gr}</li>, ...flat.filter(h => h.group === gr).map(c => { const n = flat.indexOf(c); return <li key={c.id} id={'c-' + c.id} role="option" aria-selected={n === k} onPointerMove={() => n !== k && setI(n)} onClick={() => go(c)}>{c.icon}{c.label}{c.hint && <small>{c.hint}</small>}</li> })]) : <li className="h">No matches for “{q}”. Try an account code, an entity or a page name.</li>}</ul></dialog>
}
