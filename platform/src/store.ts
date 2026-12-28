import { useEffect, useSyncExternalStore } from 'react'
import { ACCT, Basis, Ccy, ENTITIES, entity, LAST_ACTUAL, monthLabel, REGIONS, selEntities } from './model/dims'
import { cube, editKey, Edits, inputValue, Journal, Levers, ModelState, resolveVersion, Version, zeroLevers } from './model/engine'
import { RATES } from './model/seed'
import { seedVersions } from './model/start'
import { GL, periodStatus, seedGL } from './model/gl'
import { Model } from './model/modeler'
import { seedModel } from './model/modelseed'
import { Position, Project, seedPositions, seedProjects } from './model/plans'
import { CRM, seedCRM } from './model/crm'
import { Dash, Report, seedDashes, seedReports } from './model/reports'
import { sha256 } from './lib/sha256'
import { big, full, Scale } from './lib/format'

// ---------- identity and permissions ----------
export type RoleId = 'cfo' | 'controller' | 'fpa' | 'regional' | 'auditor'
export const ROLES: { id: RoleId; name: string }[] = [
  { id: 'cfo', name: 'Chief Financial Officer' }, { id: 'controller', name: 'Group Controller' },
  { id: 'fpa', name: 'FP&A Director' }, { id: 'regional', name: 'Regional Finance Director' }, { id: 'auditor', name: 'Internal Auditor' },
]
export const roleName = (r: RoleId) => ROLES.find(x => x.id === r)!.name
export interface User { id: string; name: string; role: RoleId; scope: string }
export type Perm = 'plan.edit' | 'version.manage' | 'scenario.edit' | 'commentary.edit' | 'journal.create' | 'capex.create' | 'approve' | 'export' | 'audit.view' | 'access.manage' | 'journal.post' | 'period.manage' | 'gl.setup' | 'model.edit' | 'workforce.edit' | 'crm.edit' | 'crm.setup' | 'report.edit'
export const PERMS: { id: Perm; name: string; desc: string }[] = [
  { id: 'plan.edit', name: 'Edit plans', desc: 'Change values in unlocked versions' },
  { id: 'version.manage', name: 'Manage versions', desc: 'Create, lock, submit and set the current forecast' },
  { id: 'scenario.edit', name: 'Edit scenarios', desc: 'Save, change and promote scenarios' },
  { id: 'commentary.edit', name: 'Write commentary', desc: 'Explain variances' },
  { id: 'journal.create', name: 'Prepare journals', desc: 'Submit adjusting journals for approval' },
  { id: 'journal.post', name: 'Post journals', desc: 'Post approved journals to the ledger' },
  { id: 'period.manage', name: 'Manage periods', desc: 'Close and reopen periods, certify reconciliations' },
  { id: 'gl.setup', name: 'Set up the ledger', desc: 'Change account segments, rules, aliases and recurring entries' },
  { id: 'model.edit', name: 'Build models', desc: 'Change model lists, modules, formulas and inputs' },
  { id: 'workforce.edit', name: 'Plan people and capital', desc: 'Change positions and capital projects' },
  { id: 'crm.edit', name: 'Edit customer records', desc: 'Change opportunities, accounts, leads and tasks' },
  { id: 'crm.setup', name: 'Set up customer records', desc: 'Change fields, validation rules and automation' },
  { id: 'report.edit', name: 'Build reports', desc: 'Save reports and dashboards' },
  { id: 'capex.create', name: 'Request capital', desc: 'Submit capital expenditure requests' },
  { id: 'approve', name: 'Approve', desc: 'Decide requests routed to the role' },
  { id: 'export', name: 'Export data', desc: 'Download Excel and CSV files' },
  { id: 'audit.view', name: 'View audit history', desc: 'Read and verify the audit log' },
  { id: 'access.manage', name: 'Manage access', desc: 'Change permissions, scopes and approval limits' },
]
const NEW_PERMS: Perm[] = ['journal.post', 'period.manage', 'gl.setup', 'model.edit', 'workforce.edit', 'crm.edit', 'crm.setup', 'report.edit']
const PERM0: Record<RoleId, Perm[]> = {
  cfo: PERMS.map(p => p.id),
  controller: ['plan.edit', 'version.manage', 'scenario.edit', 'commentary.edit', 'journal.create', 'capex.create', 'approve', 'export', 'audit.view', 'journal.post', 'period.manage', 'gl.setup', 'model.edit', 'workforce.edit', 'crm.edit', 'report.edit'],
  fpa: ['plan.edit', 'version.manage', 'scenario.edit', 'commentary.edit', 'capex.create', 'export', 'audit.view', 'model.edit', 'workforce.edit', 'crm.edit', 'crm.setup', 'report.edit'],
  regional: ['plan.edit', 'commentary.edit', 'journal.create', 'capex.create', 'export', 'workforce.edit', 'crm.edit', 'report.edit'],
  auditor: ['export', 'audit.view'],
}

// ---------- records ----------
export interface Step { role: RoleId; status: 'Pending' | 'Approved' | 'Rejected' | 'Returned'; by?: string; at?: string; comment?: string }
export interface Request {
  id: string; type: 'Version' | 'Journal' | 'Capital' | 'Discount'; title: string; ent: string; amount: number; ref: string
  by: string; at: string; status: 'Open' | 'Approved' | 'Rejected' | 'Returned' | 'Withdrawn'; steps: Step[]
  case?: string; rate?: number; comments: { by: string; at: string; text: string }[]
}
export type AuditCat = 'Plan' | 'Version' | 'Scenario' | 'Approval' | 'Journal' | 'Commentary' | 'Access' | 'Export' | 'System' | 'Period' | 'Ledger setup' | 'Model' | 'Workforce' | 'Capital' | 'Customer' | 'Report'
export interface AuditEntry { seq: number; at: string; user: string; role: string; cat: AuditCat; action: string; object: string; changes?: { what: string; from: string; to: string }[]; prev: string; hash: string }
export interface Scenario { id: string; name: string; note: string; levers: Levers; by: string; at: string }
export interface Comment { text: string; by: string; at: string }
export interface Cond { field: string; op: string; value: string }
export interface View { id: string; page: string; name: string; conds: Cond[] }
export interface Ctx { ent: string; period: number; basis: Basis; cmp: string; ccy: Ccy; scale: Scale }
export interface State extends ModelState {
  me: string; users: User[]; perms: Record<RoleId, Perm[]>; policy: { journal: number; capital: number }
  ctx: Ctx; scenarios: Scenario[]; requests: Request[]; commentary: Record<string, Comment>; audit: AuditEntry[]; views: View[]
  gl: GL; model: Model; positions: Position[]; projects: Project[]; merit: number; wacc: number; crm: CRM; reports: Report[]; dashes: Dash[]
  /** what each planning source has added to a version, so it can be refreshed or removed */
  applied: Record<string, Record<string, Record<string, number>>>
  permsV: number; navShut: string[]
  theme: 'light' | 'dark' | 'system'; density: 'compact' | 'comfortable'; navSlim: boolean
}

const USERS: User[] = [
  { id: 'eleanor', name: 'Eleanor Voss', role: 'cfo', scope: 'GROUP' },
  { id: 'marcus', name: 'Marcus Adeyemi', role: 'controller', scope: 'GROUP' },
  { id: 'priya', name: 'Priya Raman', role: 'fpa', scope: 'GROUP' },
  { id: 'henrik', name: 'Henrik Lindqvist', role: 'regional', scope: 'EMEA' },
  { id: 'claire', name: 'Claire Dubois', role: 'auditor', scope: 'GROUP' },
]

function chain(prev: AuditEntry | undefined, e: Omit<AuditEntry, 'seq' | 'prev' | 'hash'>): AuditEntry {
  const x = { ...e, seq: (prev?.seq ?? 0) + 1, prev: prev?.hash ?? '0'.repeat(64) }
  return { ...x, hash: digest(x) }
}
const digest = (e: Omit<AuditEntry, 'hash'>) => sha256(JSON.stringify([e.seq, e.at, e.user, e.role, e.cat, e.action, e.object, e.changes ?? [], e.prev]))
/** Returns the first entry whose content no longer matches its hash or its predecessor. */
export function verifyAudit(a: AuditEntry[]): number | null {
  for (let i = 0; i < a.length; i++) if (a[i].seq !== i + 1 || a[i].prev !== (i ? a[i - 1].hash : '0'.repeat(64)) || digest(a[i]) !== a[i].hash) return i + 1
  return null
}

export function initial(): State {
  const J = (id: string, ent: string, desc: string, by: string, at: string, status: Journal['status'], cat: string, lines: [string, number, number, string?, string?][]): Journal =>
    ({ id, ent, month: LAST_ACTUAL, desc, by, at, status, cat, src: 'Manual', batch: `${entity(ent).name} close adjustments`, ccy: entity(ent).ccy, rateType: 'Corporate', rate: 1, lines: lines.map(([acct, dr, cr, cc, prod]) => ({ acct, dr, cr, edr: dr, ecr: cr, cc: cc ?? '000', prod: prod ?? '000', proj: '0000' })) })
  const journals = [
    J('JE-2611-014', 'US', 'Accrue unbilled November freight from Portside Logistics', 'marcus', '2026-12-21T14:22:00Z', 'Pending', 'Accrual', [['C_LOG', 1840000, 0, '220'], ['ACC', 0, 1840000]]),
    J('JE-2611-013', 'UK', 'Accrue legal fees on the Tessaro supply dispute', 'henrik', '2026-12-18T10:47:00Z', 'Pending', 'Accrual', [['GA_PRO', 165000, 0, '420'], ['ACC', 0, 165000]]),
    J('JE-2611-011', 'DE', 'Accrue audit and restructuring advisory fees', 'henrik', '2026-12-14T09:15:00Z', 'Posted', 'Accrual', [['GA_PRO', 420000, 0, '420'], ['ACC', 0, 420000]]),
    J('JE-2611-009', 'SG', 'Defer licence revenue billed ahead of go-live', 'marcus', '2026-12-10T07:31:00Z', 'Posted', 'Revenue deferral', [['R_LIC', 610000, 0, '000', '500'], ['DEF', 0, 610000]]),
  ]
  const ok = (role: RoleId, by: string, at: string, comment?: string): Step => ({ role, status: 'Approved', by, at, comment })
  const wait = (role: RoleId): Step => ({ role, status: 'Pending' })
  const requests: Request[] = [
    { id: 'REQ-118', type: 'Journal', title: 'Accrue unbilled November freight', ent: 'US', amount: 1840000, ref: 'JE-2611-014', by: 'marcus', at: '2026-12-21T14:22:00Z', status: 'Open', steps: [wait('cfo')], comments: [] },
    { id: 'REQ-117', type: 'Journal', title: 'Accrue legal fees, Tessaro supply dispute', ent: 'UK', amount: 165000 * RATES.ACT.avg.GBP[22], ref: 'JE-2611-013', by: 'henrik', at: '2026-12-18T10:47:00Z', status: 'Open', steps: [wait('controller')], comments: [] },
    { id: 'REQ-115', type: 'Version', title: 'Budget 2027 for approval', ent: 'GROUP', amount: 0, ref: 'BUD27', by: 'priya', at: '2026-12-15T16:05:00Z', status: 'Open', steps: [ok('controller', 'marcus', '2026-12-17T11:20:00Z', 'Balance sheet and cash flow reviewed. Efficiency savings need a named owner in each region.'), wait('cfo')], comments: [{ by: 'priya', at: '2026-12-17T13:02:00Z', text: 'Owners agreed with regional leads. List is in the budget pack.' }] },
    { id: 'REQ-112', type: 'Capital', title: 'Stuttgart line 4 retrofit', ent: 'DE', amount: 18400000 * RATES.ACT.avg.EUR[22], ref: 'CX-0412', by: 'henrik', at: '2026-12-09T08:40:00Z', status: 'Open', steps: [ok('controller', 'marcus', '2026-12-11T09:55:00Z', 'Payback of 4.1 years holds at current volume.'), wait('cfo')], case: 'Replaces two presses beyond economic life and cuts energy per unit by an estimated 18%. Spend falls in the first half of 2027. Payback is 4.1 years at forecast volume and 5.6 years if German demand stays 7% below budget.', comments: [] },
    { id: 'REQ-110', type: 'Capital', title: 'Singapore automated warehouse', ent: 'SG', amount: 5600000 * RATES.ACT.avg.SGD[22], ref: 'CX-0409', by: 'priya', at: '2026-12-08T05:12:00Z', status: 'Open', steps: [wait('controller')], case: 'Removes third-party storage and handling costs that have risen 6% this year. Payback is 3.2 years.', comments: [] },
    { id: 'REQ-104', type: 'Capital', title: 'São Paulo second shift tooling', ent: 'BR', amount: 14200000 * RATES.ACT.avg.BRL[22], ref: 'CX-0398', by: 'priya', at: '2026-11-19T12:18:00Z', status: 'Rejected', steps: [{ role: 'controller', status: 'Rejected', by: 'marcus', at: '2026-11-24T10:03:00Z', comment: 'Material cost overrun needs resolving first. Resubmit with updated supplier terms.' }], case: 'Adds a second shift to meet order growth.', comments: [] },
    { id: 'REQ-108', type: 'Journal', title: 'Accrue audit and restructuring advisory fees', ent: 'DE', amount: 420000 * RATES.ACT.avg.EUR[22], ref: 'JE-2611-011', by: 'henrik', at: '2026-12-14T09:15:00Z', status: 'Approved', steps: [ok('controller', 'marcus', '2026-12-14T15:30:00Z'), ok('cfo', 'eleanor', '2026-12-15T08:05:00Z')], comments: [] },
    { id: 'REQ-106', type: 'Journal', title: 'Defer licence revenue billed ahead of go-live', ent: 'SG', amount: 610000 * RATES.ACT.avg.SGD[22], ref: 'JE-2611-009', by: 'marcus', at: '2026-12-10T07:31:00Z', status: 'Approved', steps: [ok('cfo', 'eleanor', '2026-12-10T16:44:00Z')], comments: [] },
  ]
  const L = (f: (l: Levers) => void) => { const l = zeroLevers(24); f(l); return l }
  const scenarios: Scenario[] = [
    { id: 'S1', name: 'European demand falls further', note: 'German automotive orders weaken again and the euro softens.', by: 'priya', at: '2026-12-10T09:00:00Z', levers: L(l => { l.vol.EMEA = -9; l.fx.EUR = -4; l.dio = 5; l.disc = -3 }) },
    { id: 'S2', name: 'Materials inflation', note: 'Steel and polymer costs rise, partly recovered in price.', by: 'priya', at: '2026-12-10T09:20:00Z', levers: L(l => { l.mat = 6.5; l.price = 1.5 }) },
    { id: 'S3', name: 'Asia acceleration', note: 'Licence-led growth in Asia Pacific with added working capital.', by: 'priya', at: '2026-12-12T14:10:00Z', levers: L(l => { l.vol.APAC = 11; l.dso = 2; l.capex = 8 }) },
  ]
  const commentary: Record<string, Comment> = {
    [`GROUP|C_MAT|22|YTD`]: { text: 'Polymer and castings inflation in the US and Brazil, partly offset by lower German volume. Supplier renegotiation completes in January.', by: 'priya', at: '2026-12-09T11:12:00Z' },
    [`GROUP|R_PROD|22|YTD`]: { text: 'German automotive orders are the main shortfall. US and Singapore are ahead of plan.', by: 'priya', at: '2026-12-09T11:05:00Z' },
  }
  const ev: [string, string, AuditCat, string, string, AuditEntry['changes']?][] = [
    ['2025-11-28T15:40:00Z', 'eleanor', 'Approval', 'Approved', 'Budget 2026'],
    ['2026-09-07T10:05:00Z', 'priya', 'Version', 'Created version', 'Forecast 8+4'],
    ['2026-10-19T08:30:00Z', 'priya', 'Version', 'Created version', 'Budget 2027'],
    ['2026-11-24T10:03:00Z', 'marcus', 'Approval', 'Rejected', 'REQ-104 São Paulo second shift tooling'],
    ['2026-12-04T09:12:00Z', 'priya', 'Version', 'Set as current forecast', 'Forecast 11+1', [{ what: 'Current forecast', from: 'Forecast 8+4', to: 'Forecast 11+1' }]],
    ['2026-12-09T11:05:00Z', 'priya', 'Commentary', 'Added commentary', 'Product sales, YTD Nov 2026'],
    ['2026-12-10T16:44:00Z', 'eleanor', 'Journal', 'Posted journal', 'JE-2611-009, Singapore'],
    ['2026-12-11T09:55:00Z', 'marcus', 'Approval', 'Approved step', 'REQ-112 Stuttgart line 4 retrofit'],
    ['2026-12-15T08:05:00Z', 'eleanor', 'Journal', 'Posted journal', 'JE-2611-011, Germany'],
    ['2026-12-15T16:05:00Z', 'priya', 'Version', 'Submitted for approval', 'Budget 2027', [{ what: 'Status', from: 'Draft', to: 'In review' }]],
    ['2026-12-16T09:26:00Z', 'eleanor', 'Access', 'Changed approval limits', 'Capital requests', [{ what: 'CFO approval above', from: '$3,000,000', to: '$5,000,000' }]],
    ['2026-12-17T11:20:00Z', 'marcus', 'Approval', 'Approved step', 'REQ-115 Budget 2027 for approval'],
    ['2026-12-18T10:47:00Z', 'henrik', 'Journal', 'Submitted journal', 'JE-2611-013, United Kingdom'],
    ['2026-12-21T14:22:00Z', 'marcus', 'Journal', 'Submitted journal', 'JE-2611-014, United States'],
  ]
  const audit: AuditEntry[] = []
  for (const [at, user, cat, action, object, changes] of ev) { const u = USERS.find(x => x.id === user)!; audit.push(chain(audit[audit.length - 1], { at, user: u.name, role: roleName(u.role), cat, action, object, changes })) }
  return {
    versions: seedVersions(), edits: {}, journals, currentFc: 'FC11', me: 'eleanor', users: USERS, perms: PERM0, policy: { journal: 250000, capital: 5000000 },
    ctx: { ent: 'GROUP', period: LAST_ACTUAL, basis: 'YTD', cmp: 'BUD', ccy: 'USD', scale: 'M' },
    scenarios, requests, commentary, audit, views: [
      { id: 'v1', page: 'ledger', name: 'Large German payables', conds: [{ field: 'ent', op: 'is', value: 'Germany' }, { field: 'source', op: 'is', value: 'Payables' }, { field: 'rep', op: 'gt', value: '1000000' }] },
      { id: 'v2', page: 'ledger', name: 'Manual journals', conds: [{ field: 'source', op: 'is', value: 'Manual journal' }] },
    ], theme: 'system', density: 'compact', navSlim: false,
    gl: seedGL(), model: seedModel(), positions: seedPositions(), projects: seedProjects(), merit: 3, wacc: 8.5, crm: seedCRM(), reports: seedReports(), dashes: seedDashes(), applied: {}, permsV: 2, navShut: [],
  }
}

// ---------- store ----------
const KEY = 'msf.platform.v1'
function load(): State {
  const d = initial()
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (s && Array.isArray(s.audit) && Array.isArray(s.versions)) {
      // Data saved before new permissions existed keeps its own choices and gains the defaults for the new ones.
      const perms = s.permsV === 2 ? s.perms : Object.fromEntries(ROLES.map(r => [r.id, [...(s.perms?.[r.id] ?? []), ...PERM0[r.id].filter(p => NEW_PERMS.includes(p))]]))
      return { ...d, ...s, perms, permsV: 2, ctx: { ...d.ctx, ...s.ctx }, policy: { ...d.policy, ...s.policy } }
    }
  } catch { /* storage unavailable or unreadable: start from the demonstration data */ }
  return d
}
let state: State = load()
const subs = new Set<() => void>()
let saveWarned = false
export const getState = () => state
export function set(p: Partial<State>) {
  state = { ...state, ...p }
  try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { if (!saveWarned) { saveWarned = true; queueMicrotask(() => toast('Changes can’t be saved in this browser and will be lost when you close the page.', 'bad')) } }
  subs.forEach(f => f())
}
if (typeof window !== 'undefined') window.addEventListener?.('storage', e => { if (e.key === KEY) { state = load(); subs.forEach(f => f()) } })
export const useStore = <T,>(f: (s: State) => T): T => useSyncExternalStore(cb => (subs.add(cb), () => subs.delete(cb)), () => f(state))
export const useS = () => useStore(s => s)

// transient interface state
export interface Drill { acct: string; ent: string; months: number[]; ver: string; label: string }
export interface Toast { id: number; text: string; kind: 'ok' | 'bad'; undo?: () => void }
interface UI { drill: Drill[]; toasts: Toast[]; palette: boolean; page: string; navOpen: boolean; intent: Record<string, any> }
let ui: UI = { drill: [], toasts: [], palette: false, page: '', navOpen: false, intent: {} }
const usubs = new Set<() => void>()
export const setUI = (p: Partial<UI>) => { ui = { ...ui, ...p }; usubs.forEach(f => f()) }
export const getUI = () => ui
export const useUI = <T,>(f: (u: UI) => T): T => useSyncExternalStore(cb => (usubs.add(cb), () => usubs.delete(cb)), () => f(ui))
let tid = 0
export function toast(text: string, kind: 'ok' | 'bad' = 'ok', undo?: () => void) {
  const id = ++tid; setUI({ toasts: [...ui.toasts.filter(t => t.text !== text).slice(-2), { id, text, kind, undo }] })
  setTimeout(() => dismiss(id), undo || kind === 'bad' ? 7000 : 3500)
}
export const dismiss = (id: number) => setUI({ toasts: ui.toasts.filter(t => t.id !== id) })
/** Go to a page, optionally handing it something to open on arrival. */
export function nav(page: string, intent?: any) {
  if (intent !== undefined) setUI({ intent: { ...ui.intent, [page]: intent } })
  setUI({ navOpen: false }); if (location.hash.slice(1) !== page) location.hash = page
}
export function takeIntent(page: string) { const i = ui.intent[page]; if (i !== undefined) { const { [page]: _, ...r } = ui.intent; ui = { ...ui, intent: r } } return i }

/** Runs once for each hand-off to a page, including when that page is already open. */
export function useIntent(page: string, f: (i: any) => void) { const i = useUI(u => u.intent[page]); useEffect(() => { if (i !== undefined) { takeIntent(page); f(i) } }, [i]) }

// ---------- guards ----------
export const user = (s = state) => s.users.find(u => u.id === s.me)!
export const userName = (id: string) => state.users.find(u => u.id === id)?.name ?? id
export const can = (p: Perm, s = state) => s.perms[user(s).role].includes(p)
export const scopeOf = (s = state) => selEntities(user(s).scope)
export const useCan = (p: Perm) => useStore(s => can(p, s))
/** Entities in the current selection that this user may see. */
export const visible = (s: State, sel = s.ctx.ent) => selEntities(sel, scopeOf(s))
export class Denied extends Error { }
export function need(p: Perm, ents?: string[]) {
  if (!can(p)) throw new Denied(`Your role can’t do this. Ask an access administrator for “${PERMS.find(x => x.id === p)!.name}”.`)
  if (ents && ents.some(e => !scopeOf().includes(e))) throw new Denied('This entity is outside your scope.')
}
/** Run an action; permission failures become a message rather than a crash. */
export function attempt<T>(f: () => T): T | undefined { try { return f() } catch (e) { if (e instanceof Denied) { toast(e.message, 'bad'); return undefined } throw e } }

export function log(cat: AuditCat, action: string, object: string, changes?: AuditEntry['changes']): AuditEntry[] {
  const u = user()
  return [...state.audit, chain(state.audit[state.audit.length - 1], { at: new Date().toISOString(), user: u.name, role: roleName(u.role), cat, action, object, changes })]
}
export const uid = (p: string) => p + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36)

// ---------- actions ----------
export const setCtx = (c: Partial<Ctx>) => set({ ctx: { ...state.ctx, ...c } })
export function switchUser(id: string) {
  const u = state.users.find(x => x.id === id)!, sc = selEntities(u.scope)
  const ent = selEntities(state.ctx.ent).every(e => sc.includes(e)) ? state.ctx.ent : u.scope
  set({ me: id, ctx: { ...state.ctx, ent } }); setUI({ drill: [] }); toast(`Viewing as ${u.name}, ${roleName(u.role)}`)
}
export const canEditVersion = (v: Version) => v.status === 'Draft' && !v.locked

const undoStacks: Record<string, Record<string, number | null>[]> = {}, redoStacks: Record<string, Record<string, number | null>[]> = {}
export const undoDepth = (vid: string) => [undoStacks[vid]?.length ?? 0, redoStacks[vid]?.length ?? 0]
/** Set plan inputs. A null value returns the cell to its original figure. */
export function editPlan(vid: string, ch: Record<string, number | null>, action = 'Edited plan', hist: 'new' | 'undo' | 'redo' = 'new') {
  const v = state.versions.find(x => x.id === vid)!, keys = Object.keys(ch)
  need('plan.edit', [...new Set(keys.map(k => k.split('|')[0]))])
  if (!canEditVersion(v)) throw new Denied(`${v.name} is ${v.locked && v.status === 'Draft' ? 'locked' : v.status.toLowerCase()}, so its values can’t change.`)
  const cur = { ...state.edits[vid] }, inv: Record<string, number | null> = {}, changes: NonNullable<AuditEntry['changes']> = []
  for (const k of keys) {
    const [e, a, ms] = k.split('|'), m = +ms
    if (m < v.from || m > v.to) continue
    const old = inputValue(state, v, e, a, m); let nv = ch[k]
    if (nv !== null) { nv = Math.round(nv); if (!Number.isFinite(nv) || nv === old) continue }
    else if (!(k in cur)) continue
    inv[k] = k in cur ? cur[k] : null
    if (nv === null) delete cur[k]; else cur[k] = nv
    const now = nv ?? inputValue({ ...state, edits: { ...state.edits, [vid]: cur } }, v, e, a, m)
    changes.push({ what: `${entity(e).name} · ${ACCT[a].name} · ${monthLabel(m)}`, from: `${full(old)} ${entity(e).ccy}`, to: `${full(now)} ${entity(e).ccy}` })
  }
  if (!changes.length) return 0
  if (hist !== 'redo') { (hist === 'undo' ? (redoStacks[vid] ??= []) : (undoStacks[vid] ??= [])).push(inv); if (hist === 'new') redoStacks[vid] = [] } else (undoStacks[vid] ??= []).push(inv)
  const edits: Edits = { ...state.edits, [vid]: cur }
  // A cell put back to its original figure no longer carries anything a planning source added.
  const ap = state.applied[vid], cleared = keys.filter(k => ch[k] === null)
  const applied = ap && cleared.length ? { ...state.applied, [vid]: Object.fromEntries(Object.entries(ap).map(([src, d]) => [src, Object.fromEntries(Object.entries(d).filter(([k]) => !cleared.includes(k)))])) } : state.applied
  set({ edits, applied, audit: log('Plan', action, `${v.name}, ${changes.length} ${changes.length === 1 ? 'cell' : 'cells'}`, changes.length > 200 ? [...changes.slice(0, 200), { what: `${changes.length - 200} further cells`, from: '', to: '' }] : changes) })
  return changes.length
}
/** Replace what a planning source contributes to a version. Applying again never double-counts. */
export function applySource(vid: string, src: string, label: string, d: Record<string, number>, capex?: Record<string, number>) {
  const v = state.versions.find(x => x.id === vid)!, old = state.applied[vid]?.[src] ?? {}, keys = [...new Set([...Object.keys(old), ...Object.keys(d)])]
  need('plan.edit', [...new Set(keys.map(k => k.split('|')[0]))])
  if (!canEditVersion(v)) throw new Denied(`${v.name} is ${v.status === 'Draft' ? 'locked' : v.status.toLowerCase()}. Choose a draft version.`)
  const cur = { ...state.edits[vid] }, now: Record<string, number> = {}, tot: Record<string, number> = {}
  for (const k of keys) {
    const [e, a, ms] = k.split('|'), m = +ms; if (m < v.from || m > v.to) continue
    const x = Math.round(d[k] ?? 0), diff = x - (old[k] ?? 0); if (x) now[k] = x
    if (!diff) continue
    cur[k] = inputValue(state, v, e, a, m) + diff; const g = `${entity(e).name} · ${ACCT[a].name}|${entity(e).ccy}`; tot[g] = (tot[g] ?? 0) + diff
  }
  undoStacks[vid] = []; redoStacks[vid] = []
  const cx = capex && Object.fromEntries(Object.entries(capex).filter(([k]) => +k.split('|')[1] >= v.from && +k.split('|')[1] <= v.to))
  set({ edits: { ...state.edits, [vid]: cur }, applied: { ...state.applied, [vid]: { ...state.applied[vid], [src]: now } }, ...(cx ? { versions: patchV(vid, { capex: cx }) } : {}), audit: log('Plan', Object.keys(now).length || (cx && Object.keys(cx).length) ? `Applied ${label}` : `Removed ${label}`, v.name, Object.entries(tot).slice(0, 200).map(([k, x]) => ({ what: k.split('|')[0], from: '', to: `${x < 0 ? '−' : '+'}${full(Math.abs(x))} ${k.split('|')[1]}` }))) })
  return Object.keys(tot).length
}
export function stepHistory(vid: string, dir: 'undo' | 'redo') {
  const st = (dir === 'undo' ? undoStacks : redoStacks)[vid], x = st?.pop(); if (!x) return 0
  try { return editPlan(vid, x, dir === 'undo' ? 'Undid plan edit' : 'Redid plan edit', dir) } catch (e) { st.push(x); throw e }
}

const patchV = (id: string, p: Partial<Version>) => state.versions.map(v => (v.id === id ? { ...v, ...p } : v))
export function createVersion(from: string, name: string, note: string, extra?: Levers): string {
  need('version.manage')
  const src = state.versions.find(v => v.id === from)!, id = uid('V')
  const v: Version = { ...src, id, name, note, status: 'Draft', locked: false, owner: state.me, created: new Date().toISOString() }
  const edits = { ...state.edits[from] }
  if (extra) {
    // Bake income-statement effects into cells so they can be edited; keep balance-sheet and currency levers.
    const tmp = { ...src, levers: { ...extra, dso: 0, dio: 0, dpo: 0, capex: 0, rateBps: 0, fx: {} } }
    const st: ModelState = state
    for (const e of ENTITIES) {
      const c = cube({ ...st, versions: [...st.versions.filter(x => x.id !== from), tmp] }, from, [e.id], 'LOCAL')
      for (const a of Object.keys(ACCT)) if (ACCT[a].input) for (let m = Math.max(v.from, extra.start); m <= v.to; m++) { const n = Math.round(c[a][m]); if (n !== Math.round(inputValue(st, src, e.id, a, m))) edits[editKey(e.id, a, m)] = n }
    }
    const o = src.levers, fx = { ...o?.fx }
    for (const [c, x] of Object.entries(extra.fx)) fx[c as Ccy] = ((1 + (fx[c as Ccy] ?? 0) / 100) * (1 + x! / 100) - 1) * 100
    v.levers = { ...zeroLevers(extra.start), dso: (o?.dso ?? 0) + extra.dso, dio: (o?.dio ?? 0) + extra.dio, dpo: (o?.dpo ?? 0) + extra.dpo, capex: ((1 + (o?.capex ?? 0) / 100) * (1 + extra.capex / 100) - 1) * 100, rateBps: (o?.rateBps ?? 0) + extra.rateBps, fx }
  }
  set({ versions: [v, ...state.versions], edits: { ...state.edits, [id]: edits }, applied: state.applied[from] && !extra ? { ...state.applied, [id]: state.applied[from] } : state.applied, audit: log('Version', extra ? 'Created version from scenario' : 'Created version', name, [{ what: 'Based on', from: '', to: src.name }]) })
  return id
}
export function updateVersion(id: string, p: Partial<Pick<Version, 'name' | 'note' | 'locked'>>) {
  need('version.manage'); const v = state.versions.find(x => x.id === id)!
  if (p.locked === false && v.status !== 'Draft') throw new Denied(`${v.name} is ${v.status.toLowerCase()} and stays locked. Create a copy to change it.`)
  const ch = Object.entries(p).filter(([k, x]) => (v as any)[k] !== x).map(([k, x]) => ({ what: { name: 'Name', note: 'Note', locked: 'Locked' }[k]!, from: String((v as any)[k]), to: String(x) }))
  if (ch.length) set({ versions: patchV(id, p), audit: log('Version', 'locked' in p ? (p.locked ? 'Locked version' : 'Unlocked version') : 'Updated version', v.name, ch) })
}
export function setCurrent(id: string) {
  need('version.manage'); const v = state.versions.find(x => x.id === id)!, old = state.versions.find(x => x.id === state.currentFc)!
  if (v.kind !== 'Forecast') throw new Denied('Only a forecast can be the current forecast.')
  set({ currentFc: id, audit: log('Version', 'Set as current forecast', v.name, [{ what: 'Current forecast', from: old.name, to: v.name }]) })
}
export function deleteVersion(id: string) {
  need('version.manage'); const v = state.versions.find(x => x.id === id)!
  if (v.status !== 'Draft' || id === state.currentFc) throw new Denied('Only drafts that aren’t the current forecast can be deleted.')
  const { [id]: _, ...edits } = state.edits
  set({ versions: state.versions.filter(x => x.id !== id), edits, ctx: state.ctx.cmp === id ? { ...state.ctx, cmp: 'BUD' } : state.ctx, audit: log('Version', 'Deleted version', v.name) })
}

/** Approval route. Preparers never approve their own request, so their role is replaced. */
export function route(type: Request['type'], amount: number, by: RoleId): RoleId[] {
  const lim = type === 'Journal' ? state.policy.journal : type === 'Capital' || type === 'Discount' ? state.policy.capital : 0
  const r: RoleId[] = type === 'Version' || amount >= lim ? ['controller', 'cfo'] : ['controller']
  const f = r.filter(x => x !== by)
  return f.length ? f : ['cfo']
}
export const nextId = (list: string[], prefix: string, pad: number) => prefix + String(Math.max(0, ...list.filter(x => x.startsWith(prefix)).map(x => +x.slice(prefix.length) || 0)) + 1).padStart(pad, '0')
export function newRequest(r: Pick<Request, 'type' | 'title' | 'ent' | 'amount' | 'ref' | 'case' | 'rate'>, list = state.requests): Request[] {
  const req: Request = { ...r, id: nextId(list.map(x => x.id), 'REQ-', 3), by: state.me, at: new Date().toISOString(), status: 'Open', steps: route(r.type, r.amount, user().role).map(role => ({ role, status: 'Pending' })), comments: [] }
  return [req, ...list]
}
export function submitVersion(id: string) {
  need('version.manage'); const v = state.versions.find(x => x.id === id)!
  if (v.status !== 'Draft') throw new Denied(`${v.name} has already been submitted.`)
  set({ versions: patchV(id, { status: 'In review', locked: true }), requests: newRequest({ type: 'Version', title: `${v.name} for approval`, ent: 'GROUP', amount: 0, ref: id }), audit: log('Version', 'Submitted for approval', v.name, [{ what: 'Status', from: 'Draft', to: 'In review' }]) })
}
export function submitCapital(ent: string, title: string, local: number, why: string) {
  need('capex.create', [ent]); const amount = local * RATES.ACT.avg[entity(ent).ccy][LAST_ACTUAL]
  set({ requests: newRequest({ type: 'Capital', title, ent, amount, ref: nextId(state.requests.map(r => r.ref), 'CX-', 4), case: why }), audit: log('Approval', 'Submitted capital request', title, [{ what: 'Amount', from: '', to: big(amount) }]) })
}
export const currentStep = (r: Request) => (r.status === 'Open' ? r.steps.find(s => s.status === 'Pending') : undefined)
/** Why the signed-in user can't decide this request, or null if they can. */
export function blocked(r: Request, s = state): string | null {
  const u = user(s), st = currentStep(r)
  if (!st) return 'This request is closed.'
  if (!can('approve', s)) return 'Your role can’t approve requests.'
  if (r.by === u.id) return 'You prepared this request, so someone else must decide it.'
  if (st.role !== u.role) return `Waiting for the ${roleName(st.role)}.`
  if (selEntities(r.ent).some(e => !scopeOf(s).includes(e))) return 'This entity is outside your scope.'
  return null
}
export function decide(id: string, d: 'Approved' | 'Rejected' | 'Returned', comment: string) {
  const r = state.requests.find(x => x.id === id)!, why = blocked(r); if (why) throw new Denied(why)
  if (d !== 'Approved' && !comment.trim()) throw new Denied('Add a comment so the preparer knows what to change.')
  const at = new Date().toISOString(), i = r.steps.findIndex(s => s.status === 'Pending')
  const steps = r.steps.map((s, k) => (k === i ? { ...s, status: d, by: state.me, at, comment: comment.trim() || undefined } : s))
  const done = d === 'Approved' && i === r.steps.length - 1, status: Request['status'] = d === 'Approved' ? (done ? 'Approved' : 'Open') : d
  const jn = state.journals.find(j => j.id === r.ref), posts = !!jn && state.gl.autopost && periodStatus(state.gl, jn.ent, jn.month) === 'Open'
  const p: Partial<State> = { requests: state.requests.map(x => (x.id === id ? { ...x, steps, status } : x)) }
  if (status !== 'Open') {
    if (r.type === 'Journal') p.journals = state.journals.map(j => (j.id === r.ref ? { ...j, status: status === 'Approved' ? (posts ? 'Posted' : 'Approved') : (status as Journal['status']) } : j))
    if (r.type === 'Discount' && status === 'Approved') p.crm = { ...state.crm, opps: state.crm.opps.map(o => (o.id === r.ref ? { ...o, discountOk: r.rate } : o)) }
    if (r.type === 'Capital' && status === 'Approved') p.projects = state.projects.map(x => (x.name === r.title && x.ent === r.ent ? { ...x, status: 'Approved' as const } : x))
    if (r.type === 'Version') p.versions = patchV(r.ref, status === 'Approved' ? { status: 'Approved', locked: true } : { status: 'Draft', locked: false })
  }
  p.audit = log(r.type === 'Journal' && done ? 'Journal' : 'Approval', r.type === 'Journal' && done ? (posts ? 'Approved and posted journal' : 'Approved journal') : done ? 'Approved' : d === 'Approved' ? 'Approved step' : d, `${r.id} ${r.title}`, comment.trim() ? [{ what: 'Comment', from: '', to: comment.trim() }] : undefined)
  set(p)
}
export function withdraw(id: string) {
  const r = state.requests.find(x => x.id === id)!; if (r.by !== state.me || r.status !== 'Open') throw new Denied('Only the preparer can withdraw an open request.')
  set({ requests: state.requests.map(x => (x.id === id ? { ...x, status: 'Withdrawn' } : x)), ...(r.type === 'Version' ? { versions: patchV(r.ref, { status: 'Draft', locked: false }) } : {}), ...(r.type === 'Journal' ? { journals: state.journals.map(j => (j.id === r.ref ? { ...j, status: 'Returned' as const } : j)) } : {}), audit: log('Approval', 'Withdrew request', `${r.id} ${r.title}`) })
}
export function commentOn(id: string, text: string) {
  const r = state.requests.find(x => x.id === id)!
  if (!text.trim()) return
  if (user().role === 'auditor') throw new Denied('Auditors have read-only access.')
  set({ requests: state.requests.map(x => (x.id === id ? { ...x, comments: [...x.comments, { by: state.me, at: new Date().toISOString(), text: text.trim() }] } : x)), audit: log('Approval', 'Commented', `${r.id} ${r.title}`, [{ what: 'Comment', from: '', to: text.trim() }]) })
}
export function setCommentary(key: string, object: string, text: string) {
  need('commentary.edit', selEntities(key.split('|')[0])); const old = state.commentary[key]?.text ?? ''
  if (old === text.trim()) return
  const c = { ...state.commentary }; if (text.trim()) c[key] = { text: text.trim(), by: state.me, at: new Date().toISOString() }; else delete c[key]
  set({ commentary: c, audit: log('Commentary', !text.trim() ? 'Removed commentary' : old ? 'Changed commentary' : 'Added commentary', object, [{ what: 'Text', from: old, to: text.trim() }]) })
}
export function saveScenario(sc: Omit<Scenario, 'by' | 'at'>) {
  need('scenario.edit'); const x: Scenario = { ...sc, by: state.me, at: new Date().toISOString() }, ex = state.scenarios.some(s => s.id === sc.id)
  set({ scenarios: ex ? state.scenarios.map(s => (s.id === sc.id ? x : s)) : [...state.scenarios, x], audit: log('Scenario', ex ? 'Saved scenario' : 'Created scenario', sc.name) })
}
export function deleteScenario(id: string) { need('scenario.edit'); const s = state.scenarios.find(x => x.id === id)!; set({ scenarios: state.scenarios.filter(x => x.id !== id), audit: log('Scenario', 'Deleted scenario', s.name) }) }
export function togglePerm(role: RoleId, p: Perm) {
  need('access.manage')
  if (role === user().role && p === 'access.manage') throw new Denied('You can’t remove your own access to this page.')
  const has = state.perms[role].includes(p)
  set({ perms: { ...state.perms, [role]: has ? state.perms[role].filter(x => x !== p) : [...state.perms[role], p] }, audit: log('Access', 'Changed permission', roleName(role), [{ what: PERMS.find(x => x.id === p)!.name, from: has ? 'Allowed' : 'Not allowed', to: has ? 'Not allowed' : 'Allowed' }]) })
}
export function setScope(id: string, scope: string) {
  need('access.manage'); const u = state.users.find(x => x.id === id)!, n = (s: string) => (s === 'GROUP' ? 'All entities' : REGIONS.find(r => r.id === s)?.name ?? entity(s).name)
  if (id === state.me) throw new Denied('You can’t change your own scope.')
  set({ users: state.users.map(x => (x.id === id ? { ...x, scope } : x)), audit: log('Access', 'Changed scope', u.name, [{ what: 'Entity scope', from: n(u.scope), to: n(scope) }]) })
}
export function setPolicy(k: 'journal' | 'capital', v: number) {
  need('access.manage'); if (!(v >= 0) || v === state.policy[k]) return
  set({ policy: { ...state.policy, [k]: v }, audit: log('Access', 'Changed approval limits', k === 'journal' ? 'Journals' : 'Capital requests', [{ what: 'CFO approval above', from: '$' + full(state.policy[k]), to: '$' + full(v) }]) })
}
export const logExport = (name: string) => { need('export'); set({ audit: log('Export', 'Exported file', name) }) }
export const saveView = (page: string, name: string, conds: Cond[]) => set({ views: [...state.views, { id: uid('w'), page, name, conds }] })
export const deleteView = (id: string) => set({ views: state.views.filter(v => v.id !== id) })
export function resetDemo() { need('access.manage'); const keep = { me: state.me, theme: state.theme, density: state.density, navSlim: state.navSlim }; for (const o of [undoStacks, redoStacks]) for (const k in o) delete o[k]; set({ ...initial(), ...keep }); set({ audit: log('System', 'Restored demonstration data', 'All records') }) }
export const cloneName = (n: string) => { let i = 2, c = `${n} copy`; while (state.versions.some(v => v.name === c)) c = `${n} copy ${i++}`; return c }
export { resolveVersion }
