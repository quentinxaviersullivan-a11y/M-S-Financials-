/** Actions for the ledger, close, models, workforce, capital, customers and reports. Each checks permission, then records an audit entry. */
import { ACCT, byCode, Ccy, ENTITIES, entity, INPUTS, LAST_ACTUAL, monthLabel, selEntities } from './model/dims'
import { Cube, cube, entityLocal, Journal, JLine, LIVE, resolveVersion } from './model/engine'
import { account, allocate, Alloc, CloseTask, GL, journalId, mirror, partners, periodStatus, rateFor, Rec, REC_ACCTS, reverseLines, Template, templateLines, trialBalance, validate } from './model/gl'
import { defaultCC } from './model/ledger'
import { RATES, rnd } from './model/seed'
import { ALL, Calc, Env, Model, ModelError, T0, T1 } from './model/modeler'
import { depAt, positionCost, Position, Project, spendAt } from './model/plans'
import { Account, Activity, amount, broken, Contact, CRM, discount, Flow, lineAcct, monthOf, Opp, schedule, Task } from './model/crm'
import { Dash, Report } from './model/reports'
import { applySource, AuditCat, Denied, getState, log, need, newRequest, route, set, State, uid, user, userName } from './store'
import { full, big, num } from './lib/format'

const now = () => new Date().toISOString()
type Ch = { what: string; from: string; to: string }[]
const usdOf = (j: Journal) => j.lines.reduce((t, l) => t + l.dr, 0) * RATES.ACT.avg[entity(j.ent).ccy][Math.min(j.month, LAST_ACTUAL)]
const lineChanges = (j: Journal): Ch => j.lines.map(l => ({ what: ACCT[l.acct].name, from: '', to: `${l.dr ? 'Dr' : 'Cr'} ${full(l.dr || l.cr)} ${entity(j.ent).ccy}` }))

// ---------- journals ----------
export type JDraft = Omit<Journal, 'id' | 'by' | 'at' | 'status'> & { id?: string }
export function saveJournal(d: JDraft, submit: boolean, withPartner = false): string {
  const s = getState(); need('journal.create', [d.ent])
  const old = d.id ? s.journals.find(j => j.id === d.id) : undefined
  if (old && !['Draft', 'Returned', 'Rejected'].includes(old.status)) throw new Denied(`${old.id} is ${old.status.toLowerCase()} and can’t change. Reverse or copy it instead.`)
  const ids = s.journals.filter(j => j !== old).map(j => j.id), keep = old && old.month === d.month
  const id = keep ? old.id : journalId(ids, d.month), j: Journal = { ...d, id, lines: account(d.lines, d.rate!), status: submit ? 'Pending' : 'Draft', by: s.me, at: now() }
  if (!j.desc.trim()) throw new Denied('Add a journal name.')
  const all = [j]
  if (withPartner) {
    const p = partners(j); if (p.length !== 1) throw new Denied('Use one intercompany partner in the journal to create its other side.')
    need('journal.create', p); const m: Journal = { ...mirror(j, p[0]), id: journalId([...ids, id], j.month), status: j.status, by: s.me, at: j.at }; j.icRef = m.id; all.push(m)
  }
  if (submit) for (const x of all) { const bad = validate(x, s.gl).find(i => !i.warn); if (bad) throw new Denied(`${x === j ? '' : `${entity(x.ent).name}: `}${bad.line !== undefined ? `Line ${bad.line + 1}. ` : ''}${bad.text}`) }
  set({ journals: [...all, ...s.journals.filter(x => x !== old).map(x => (old && old.id !== id ? relink(x, old.id, id) : x))], ...(submit ? { requests: requestsFor(all) } : {}), audit: log('Journal', submit ? (old ? 'Resubmitted journal' : 'Submitted journal') : old ? 'Saved draft journal' : 'Created draft journal', `${all.map(x => x.id).join(' and ')}, ${entity(j.ent).name}`, lineChanges(j)) })
  return id
}
const relink = (j: Journal, a: string, b: string): Journal => ({ ...j, icRef: j.icRef === a ? b : j.icRef, revOf: j.revOf === a ? b : j.revOf, revBy: j.revBy === a ? b : j.revBy })
function requestsFor(js: Journal[]) {
  const s = getState(); let r = s.requests
  for (const j of js) { r = newRequest({ type: 'Journal', title: j.desc, ent: j.ent, amount: usdOf(j), ref: j.id }, r) }
  return r
}
export function submitDrafts(ids: string[]) {
  const s = getState(), js = s.journals.filter(j => ids.includes(j.id) && ['Draft', 'Returned'].includes(j.status)); need('journal.create', js.map(j => j.ent))
  const ok = js.filter(j => !validate(j, s.gl).some(i => !i.warn)), bad = js.filter(j => !ok.includes(j))
  if (ok.length) set({ journals: s.journals.map(j => (ok.includes(j) ? { ...j, status: 'Pending', by: s.me, at: now() } : j)), requests: requestsFor(ok), audit: log('Journal', 'Submitted journals', ok.map(j => j.id).join(', ')) })
  return { ok: ok.length, bad: bad.map(j => `${j.id}: ${validate(j, s.gl).find(i => !i.warn)!.text}`) }
}
export function postJournals(ids: string[]) {
  const s = getState(), js = s.journals.filter(j => ids.includes(j.id) && j.status === 'Approved'); need('journal.post', js.map(j => j.ent))
  const ok = js.filter(j => periodStatus(s.gl, j.ent, j.month) === 'Open')
  if (!ok.length) throw new Denied(js.length ? `${monthLabel(js[0].month)} isn’t open for ${entity(js[0].ent).name}.` : 'Only approved journals can be posted.')
  set({ journals: s.journals.map(j => (ok.includes(j) ? { ...j, status: 'Posted' } : j)), audit: log('Journal', 'Posted journals', ok.map(j => j.id).join(', ')) }); return ok.length
}
export function deleteJournal(id: string) {
  const s = getState(), j = s.journals.find(x => x.id === id)!; need('journal.create', [j.ent])
  if (!['Draft', 'Returned', 'Rejected'].includes(j.status)) throw new Denied('Only drafts and returned journals can be deleted.')
  set({ journals: s.journals.filter(x => x.id !== id).map(x => ({ ...x, icRef: x.icRef === id ? undefined : x.icRef, revBy: x.revBy === id ? undefined : x.revBy })), audit: log('Journal', 'Deleted journal', id) })
}
/** Creates the opposite entry and sends it for approval. An intercompany journal reverses on both sides. */
export function reverseJournal(id: string, month: number): string[] {
  const s = getState(), j = s.journals.find(x => x.id === id)!, js = [j, ...s.journals.filter(x => x.id === j.icRef && x.status === 'Posted')]
  need('journal.create', js.map(x => x.ent)); if (j.status !== 'Posted') throw new Denied('Only posted journals can be reversed.')
  if (js.some(x => x.revBy)) throw new Denied(`${id} already has a reversal.`)
  if (month < j.month) throw new Denied('Reverse into the same period or a later one.')
  const ids = s.journals.map(x => x.id), out: Journal[] = []
  for (const x of js) { const r: Journal = { ...x, id: journalId([...ids, ...out.map(o => o.id)], month), month, desc: `Reversal of ${x.id}: ${x.desc}`.slice(0, 100), lines: reverseLines(x.lines), status: 'Pending', by: s.me, at: now(), cat: 'Reversal', revOf: x.id, revBy: undefined, revMonth: undefined, icRef: undefined, control: undefined }; out.push(r) }
  if (out.length === 2) { out[0].icRef = out[1].id; out[1].icRef = out[0].id }
  for (const r of out) { const b = validate(r, s.gl).find(i => !i.warn); if (b) throw new Denied(b.text) }
  set({ journals: [...out, ...s.journals.map(x => { const r = out.find(o => o.revOf === x.id); return r ? { ...x, revBy: r.id } : x })], requests: requestsFor(out), audit: log('Journal', 'Created reversal', out.map(o => `${o.id} for ${o.revOf}`).join(', ')) })
  return out.map(o => o.id)
}
export const copyDraft = (j: Journal): JDraft => { const { id: _i, by: _b, at: _a, status: _s, revOf, revBy, icRef, ...r } = j; void revOf; void revBy; void icRef; return { ...r, month: LAST_ACTUAL, desc: j.desc, revMonth: undefined, lines: j.lines.map(l => ({ ...l, edr: l.edr ?? l.dr, ecr: l.ecr ?? l.cr })), ccy: j.ccy ?? entity(j.ent).ccy, rateType: j.rateType ?? 'Corporate', rate: j.rate ?? 1 } }

/** Creates a draft from each recurring template. A template runs once for a period. */
export function runTemplates(ids: string[], m: number): string[] {
  const s = getState(), ts = s.gl.templates.filter(t => ids.includes(t.id)); need('journal.create', ts.map(t => t.ent))
  const due = ts.filter(t => t.last !== m); if (!due.length) throw new Denied(`Already created for ${monthLabel(m)}. Delete the draft first to create it again.`)
  const out: Journal[] = []
  for (const t of due) { const c = cube(s, LIVE, [t.ent], 'LOCAL'); out.push({ id: journalId([...s.journals, ...out].map(j => j.id), m), ent: t.ent, month: m, desc: t.name, cat: t.cat, src: 'Recurring', batch: `Recurring ${monthLabel(m)}`, ccy: entity(t.ent).ccy, rateType: 'Corporate', rate: 1, lines: templateLines(t, c, m), status: 'Draft', by: s.me, at: now(), revMonth: t.reverse && m < LAST_ACTUAL + 1 ? m + 1 : undefined }) }
  set({ journals: [...out, ...s.journals], gl: { ...s.gl, templates: s.gl.templates.map(t => (due.includes(t) ? { ...t, last: m } : t)) }, audit: log('Journal', 'Created recurring journals', out.map(j => j.id).join(', ')) })
  return out.map(j => j.id)
}
export function allocationShares(s: State, a: Alloc, m: number) {
  const pool = Math.round(cube(s, LIVE, [a.from], 'LOCAL')[a.acct][m] * a.pct / 100), basis = (e: string) => { const c = cube(s, LIVE, [e], 'USD'); return a.basis === 'equal' ? 1 : a.basis === 'revenue' ? c.REV[m] : ['C_LAB', 'SM_PER', 'RD_PER', 'GA_PER'].reduce((t, k) => t + c[k][m], 0) }
  const w = a.to.map(basis), tot = w.reduce((x, y) => x + y, 0), sh = allocate(pool, w); return { pool, rows: a.to.map((e, i) => ({ ent: e, basis: w[i], pct: tot ? w[i] / tot : 0, amt: sh[i] })) }
}
export function runAllocation(id: string, m: number): string[] {
  const s = getState(), a = s.gl.allocs.find(x => x.id === id)!; need('journal.create', [a.from, ...a.to])
  if (a.last === m) throw new Denied(`Already created for ${monthLabel(m)}.`)
  const { rows, pool } = allocationShares(s, a, m); if (!pool) throw new Denied('There’s no cost to allocate in this period.')
  const out: Journal[] = [], c = entity(a.from).ccy, cc = defaultCC(a.acct)
  for (const r of rows) {
    if (!r.amt) continue
    const mk = () => journalId([...s.journals, ...out].map(j => j.id), m), base = { month: m, desc: `${a.name}, ${entity(r.ent).name}`, cat: 'Allocation', src: 'Allocation', batch: `${a.name} ${monthLabel(m)}`, ccy: c, rateType: 'Corporate' as const, status: 'Draft' as const, by: s.me, at: now() }
    const L = (acct: string, dr: number, cr: number, ic?: string): JLine => ({ acct, dr, cr, edr: dr, ecr: cr, ic, cc: ACCT[acct].stmt === 'IS' ? cc : '000', prod: '000', proj: '0000' })
    const x: Journal = { ...base, id: mk(), ent: a.from, rate: 1, lines: [L('AR', r.amt, 0, r.ent), L(a.acct, 0, r.amt, r.ent)] }; out.push(x)
    const y: Journal = { ...mirror(x, r.ent), id: mk(), status: 'Draft', by: s.me, at: x.at }; x.icRef = y.id; out.push(y)
  }
  set({ journals: [...out, ...s.journals], gl: { ...s.gl, allocs: s.gl.allocs.map(x => (x.id === id ? { ...x, last: m } : x)) }, audit: log('Journal', 'Created allocation journals', `${a.name}, ${monthLabel(m)}`, rows.map(r => ({ what: entity(r.ent).name, from: '', to: `${full(r.amt)} ${c}` }))) })
  return out.map(j => j.id)
}
export function setGL(p: Partial<GL>, action: string, object: string, ch?: Ch) { need('gl.setup'); set({ gl: { ...getState().gl, ...p }, audit: log('Ledger setup', action, object, ch) }) }
export function saveTemplate(t: Template) { const g = getState().gl, ex = g.templates.some(x => x.id === t.id); setGL({ templates: ex ? g.templates.map(x => (x.id === t.id ? t : x)) : [...g.templates, t] }, ex ? 'Changed recurring journal' : 'Created recurring journal', t.name) }
export function saveAlloc(a: Alloc) { const g = getState().gl, ex = g.allocs.some(x => x.id === a.id); setGL({ allocs: ex ? g.allocs.map(x => (x.id === a.id ? a : x)) : [...g.allocs, a] }, ex ? 'Changed allocation' : 'Created allocation', a.name) }

// ---------- period close ----------
const bases: Record<string, Cube> = {}
/** Actual balances before any journals, standing in for subledger records. */
const beforeJournals = (ent: string) => (bases[ent] ??= entityLocal({ ...getState(), journals: [], edits: {} }, resolveVersion({ ...getState(), journals: [] }, LIVE), ent))
const NOTES = ['Receipt in transit', 'Unmatched supplier credit', 'Timing of cut-off', 'Bank charge not booked']
export interface RecView extends Rec { key: string; ent: string; acct: string; gl: number; journals: number; open: number }
export function rec(s: State, ent: string, acct: string, m: number): RecView {
  const key = `${ent}|${acct}|${m}`, gl = Math.round(cube(s, LIVE, [ent], 'LOCAL')[acct][m]), base = Math.round(beforeJournals(ent)[acct][m]), r = rnd('rec' + key), off = r > .62 ? Math.round((r - .55) * Math.max(4e4, base * .0012)) : 0
  const explained = off && rnd('x' + key) > .3, waiting = off && !explained
  const d: Rec = s.gl.recs[key] ?? { sub: base - off, items: explained ? [{ text: NOTES[Math.floor(rnd('n' + key) * 4)], amount: off }] : [], status: m < LAST_ACTUAL ? 'Certified' : waiting ? 'Open' : rnd('c' + key) > .3 ? 'Certified' : 'Prepared', by: 'marcus', at: '2026-12-07T15:00:00Z', reviewer: 'eleanor' }
  if (m < LAST_ACTUAL && !s.gl.recs[key]) { d.items = off ? [{ text: 'Cleared in the following month', amount: off }] : [] }
  const journals = gl - base; return { ...d, key, ent, acct, gl, journals, open: gl - d.sub - journals - d.items.reduce((t, i) => t + i.amount, 0) }
}
export function saveRec(v: RecView, p: Partial<Rec>, action: string) {
  need('period.manage', [v.ent]); const s = getState(), m = +v.key.split('|')[2]
  if (periodStatus(s.gl, v.ent, m) === 'Closed') throw new Denied('This period is closed. Reopen it to change the reconciliation.')
  if (p.status && p.status !== 'Open' && Math.abs(v.open) > s.gl.tolerance) throw new Denied(`Explain the remaining ${full(v.open)} first. The limit is ${full(s.gl.tolerance)}.`)
  if (p.status === 'Certified' && v.by === s.me) throw new Denied('You prepared this reconciliation, so someone else must certify it.')
  const next: Rec = { sub: v.sub, items: v.items, status: v.status, by: v.by, at: v.at, reviewer: v.reviewer, ...p }
  set({ gl: { ...s.gl, recs: { ...s.gl.recs, [v.key]: next } }, audit: log('Period', action, `${entity(v.ent).name}, ${ACCT[v.acct].name}, ${monthLabel(m)}`) })
}
export const openJournals = (s: State, ent: string, m: number) => s.journals.filter(j => j.ent === ent && j.month === m && ['Draft', 'Pending', 'Approved', 'Returned'].includes(j.status))
export const tbDifference = (s: State, ent: string, m: number) => trialBalance(cube(s, LIVE, [ent], 'LOCAL'), m).reduce((t, r) => t + r.close, 0)
export function taskState(s: State, t: CloseTask): { done: boolean; why: string } {
  if (t.auto === 'journals') { const n = openJournals(s, t.ent, LAST_ACTUAL).length; return { done: !n, why: n ? `${n} ${n === 1 ? 'journal is' : 'journals are'} not posted` : 'No journals outstanding' } }
  if (t.auto === 'recs') { const n = REC_ACCTS.filter(a => rec(s, t.ent, a, LAST_ACTUAL).status !== 'Certified').length; return { done: !n, why: n ? `${n} of ${REC_ACCTS.length} accounts not certified` : 'All accounts certified' } }
  if (t.auto === 'balance') { const d = tbDifference(s, t.ent, LAST_ACTUAL); return { done: Math.abs(d) < 1, why: Math.abs(d) < 1 ? 'Debits equal credits' : `Out by ${full(d)}` } }
  return { done: !!t.done, why: t.done ? userName(t.done.by) : '' }
}
export function toggleTask(id: string) {
  const s = getState(), t = s.gl.tasks.find(x => x.id === id)!; need('period.manage', [t.ent])
  if (periodStatus(s.gl, t.ent, LAST_ACTUAL) === 'Closed') throw new Denied('The period is closed for this entity.')
  const pre = t.after && s.gl.tasks.find(x => x.id === t.after); if (!t.done && pre && !taskState(s, pre).done) throw new Denied(`Finish “${pre.name}” first.`)
  set({ gl: { ...s.gl, tasks: s.gl.tasks.map(x => (x.id === id ? { ...x, done: t.done ? undefined : { by: s.me, at: now() } } : x)) }, audit: log('Period', t.done ? 'Reopened close task' : 'Completed close task', `${entity(t.ent).name}, ${t.name}`) })
}
export const blockers = (s: State, ent: string) => s.gl.tasks.filter(t => t.ent === ent && !taskState(s, t).done)
export function setPeriod(ent: string, m: number, to: 'Open' | 'Closed', why = '') {
  need('period.manage', [ent]); const s = getState()
  if (m > LAST_ACTUAL) throw new Denied(`${monthLabel(m)} opens once its actuals are loaded.`)
  if (to === 'Closed') { const b = m === LAST_ACTUAL ? blockers(s, ent) : [], n = openJournals(s, ent, m).length; if (b.length) throw new Denied(`${b.length} close ${b.length === 1 ? 'task is' : 'tasks are'} unfinished for ${entity(ent).name}: ${b[0].name.toLowerCase()}${b.length > 1 ? ' and others' : ''}.`); if (n) throw new Denied(`${n} ${n === 1 ? 'journal' : 'journals'} still to post in ${monthLabel(m)}.`) }
  else if (!why.trim()) throw new Denied('Give a reason for reopening the period.')
  set({ gl: { ...s.gl, periods: { ...s.gl.periods, [`${ent}|${m}`]: to } }, audit: log('Period', to === 'Closed' ? 'Closed period' : 'Reopened period', `${entity(ent).name}, ${monthLabel(m)}`, why ? [{ what: 'Reason', from: '', to: why }] : undefined) })
}

// ---------- models ----------
const mUndo: Model[] = [], mRedo: Model[] = []
export const modelHistory = () => [mUndo.length, mRedo.length]
export function setModel(m: Model, action: string, object: string, ch?: Ch) { need('model.edit'); mUndo.push(getState().model); if (mUndo.length > 60) mUndo.shift(); mRedo.length = 0; set({ model: m, audit: log('Model', action, object, ch) }) }
export function stepModel(dir: 'undo' | 'redo') { need('model.edit'); const [a, b] = dir === 'undo' ? [mUndo, mRedo] : [mRedo, mUndo], x = a.pop(); if (!x) return; b.push(getState().model); set({ model: x, audit: log('Model', dir === 'undo' ? 'Undid model change' : 'Redid model change', '') }) }
/** The model reads one version. Values are US dollars; each user's scope limits what they may write. */
export function modelEnv(s: State): Env {
  const all = ENTITIES.map(e => e.id), ents = (e: string) => (e === ALL ? all : selEntities(e)), r = RATES[resolveVersion(s, s.model.source).seed], ok = s.versions.some(v => v.id === s.model.source)
  return { lastActual: LAST_ACTUAL, fx: (e, m) => (ENTITIES.some(x => x.id === e) ? r.avg[entity(e).ccy][m] : 1), gl: (code, e, m) => { const a = byCode(code); if (!a) throw new ModelError(`There’s no account ${code}.`); return ok ? cube(s, s.model.source, ents(e), 'USD')[a.id][m] : 0 } }
}
/** Difference between each published line and its source version, in every entity's own currency. */
export function modelDeltas(s: State, c: Calc, vid: string) {
  const d: Record<string, number> = {}, v = s.versions.find(x => x.id === vid)!, env = modelEnv(s), rows: { id: string; usd: number; base: number }[] = []
  for (const k of s.model.links) {
    const m = s.model.modules.find(x => x.id === k.mod), l = m?.lines.find(x => x.id === k.line); if (!m || !l) continue
    let usd = 0, base = 0
    for (const e of ENTITIES) for (let t = Math.max(T0, v.from); t <= Math.min(T1, v.to); t++) {
      const x = c.value(m, l, m.dims.map(q => (q === 'ENT' ? e.id : ALL)), t), b = env.gl(ACCT[k.acct].code!, e.id, t); if (!Number.isFinite(x)) throw new Denied(`${m.name}, ${l.name} has a formula problem. Fix it before publishing.`)
      usd += x; base += b; const y = (x - b) / env.fx(e.id, t); if (Math.abs(y) >= .5) { const q = `${e.id}|${k.acct}|${t}`; d[q] = (d[q] ?? 0) + y }
    }
    rows.push({ id: k.id, usd, base })
  }
  return { d, rows }
}

// ---------- workforce and capital ----------
export const personnelDeltas = (ps: Position[], merit: number) => { const d: Record<string, number> = {}; for (const p of ps) for (let m = 0; m < 36; m++) { const x = positionCost(p, m, merit); if (x) { const k = `${p.ent}|${p.acct}|${m}`; d[k] = (d[k] ?? 0) + x } } return d }
export const capitalDeltas = (ps: Project[]) => { const d: Record<string, number> = {}, c: Record<string, number> = {}; for (const p of ps) for (let m = 0; m < 36; m++) { const x = depAt(p, m), y = spendAt(p, m); if (x) d[`${p.ent}|DEP|${m}`] = (d[`${p.ent}|DEP|${m}`] ?? 0) + x; if (y) c[`${p.ent}|${m}`] = (c[`${p.ent}|${m}`] ?? 0) + y } return { d, c } }
export function savePosition(p: Position) { need('workforce.edit', [p.ent]); const s = getState(), ex = s.positions.find(x => x.id === p.id); set({ positions: ex ? s.positions.map(x => (x.id === p.id ? p : x)) : [...s.positions, p], audit: log('Workforce', ex ? 'Changed position' : 'Added position', `${p.title}, ${entity(p.ent).name}`, ex && ex.status !== p.status ? [{ what: 'Status', from: ex.status, to: p.status }] : undefined) }) }
export function removePosition(id: string) { const s = getState(), p = s.positions.find(x => x.id === id)!; need('workforce.edit', [p.ent]); set({ positions: s.positions.filter(x => x.id !== id), audit: log('Workforce', 'Removed position', p.title) }) }
export const setMerit = (merit: number) => { need('workforce.edit'); set({ merit }) }
export function saveProject(p: Project) { need('workforce.edit', [p.ent]); const s = getState(), ex = s.projects.find(x => x.id === p.id); set({ projects: ex ? s.projects.map(x => (x.id === p.id ? p : x)) : [...s.projects, p], audit: log('Capital', ex ? 'Changed project' : 'Added project', p.name, [{ what: 'Cost', from: ex ? full(ex.cost) : '', to: `${full(p.cost)} ${entity(p.ent).ccy}` }]) }) }
export function removeProject(id: string) { const s = getState(), p = s.projects.find(x => x.id === id)!; need('workforce.edit', [p.ent]); set({ projects: s.projects.filter(x => x.id !== id), audit: log('Capital', 'Removed project', p.name) }) }
export const setWacc = (wacc: number) => { need('workforce.edit'); set({ wacc }) }

// ---------- customers ----------
export const setCRM = (p: Partial<CRM>, action: string, object: string, ch?: Ch, perm: 'crm.edit' | 'crm.setup' = 'crm.edit') => { need(perm); set({ crm: { ...getState().crm, ...p }, audit: log('Customer', action, object, ch) }) }
const act = (kind: Activity['kind'], text: string): Activity => ({ id: uid('l'), at: now(), by: getState().me, kind, text })
function flows(c: CRM, o: Opp, when: Flow['when'], before?: Opp): { c: CRM; o: Opp; ran: string[] } {
  const ran: string[] = []; let tasks = c.tasks, x = o
  for (const f of c.flows) {
    const hit = f.on && f.when === when && amount(o) >= f.min && (when !== 'stage' || f.stage === o.stage) && (when !== 'amount' || !before || amount(before) < f.min); if (!hit) continue
    ran.push(f.id)
    if (f.act === 'task') tasks = [{ id: uid('k'), text: f.text, due: new Date(Date.now() + f.days * 864e5).toISOString().slice(0, 10), owner: o.owner, opp: o.id, pri: 'Normal' }, ...tasks]
    if (f.act === 'cat' && f.cat) x = { ...x, cat: f.cat }
    if (f.act === 'note') x = { ...x, log: [act('Note', f.text), ...x.log] }
  }
  return { c: { ...c, tasks, flows: c.flows.map(f => (ran.includes(f.id) ? { ...f, runs: f.runs + 1 } : f)) }, o: x, ran: c.flows.filter(f => ran.includes(f.id)).map(f => f.name) }
}
/** Save an opportunity. Validation rules run whenever its stage changes, then automations. */
export function saveOpp(o: Opp): string[] {
  need('crm.edit', [o.ent]); const s = getState(), old = s.crm.opps.find(x => x.id === o.id); let c = s.crm, x = o, ran: string[] = []
  if (!o.name.trim()) throw new Denied('Name the opportunity.')
  if (!old || old.stage !== o.stage) { const b = broken(c, o, o.stage); if (b.length) throw new Denied(b.join(' ')) }
  if (old && old.stage !== o.stage) { const a = c.stages.find(q => q.id === old.stage)!, b = c.stages.find(q => q.id === o.stage)!; x = { ...x, stageAt: now(), log: [act('Change', `Stage changed from ${a.name} to ${b.name}.`), ...x.log], ...(o.prob === old.prob ? { prob: b.prob } : {}), ...(o.cat === old.cat ? { cat: b.cat } : {}), ...(b.closed ? { close: new Date().toISOString().slice(0, 10) } : {}) } }
  for (const w of [...(!old ? ['created'] : []), ...(!old || old.stage !== o.stage ? ['stage'] : []), ...(!old || amount(old) !== amount(o) ? ['amount'] : [])] as Flow['when'][]) { const r = flows(c, x, w, old); c = r.c; x = r.o; ran = [...ran, ...r.ran] }
  const ch: Ch = old ? [['Stage', c.stages.find(q => q.id === old.stage)!.name, c.stages.find(q => q.id === x.stage)!.name], ['Amount', big(amount(old)), big(amount(x))], ['Close date', old.close, x.close], ['Forecast', old.cat, x.cat]].filter(q => q[1] !== q[2]).map(([what, from, to]) => ({ what, from, to })) : [{ what: 'Amount', from: '', to: big(amount(x)) }]
  set({ crm: { ...c, opps: old ? c.opps.map(q => (q.id === o.id ? x : q)) : [x, ...c.opps] }, audit: log('Customer', old ? 'Changed opportunity' : 'Created opportunity', x.name, ch.length ? ch : undefined) }); return ran
}
export function moveStage(id: string, stage: string, extra: Partial<Opp> = {}) { const o = getState().crm.opps.find(x => x.id === id)!; return saveOpp({ ...o, ...extra, stage }) }
export function deleteOpp(id: string) { const s = getState(), o = s.crm.opps.find(x => x.id === id)!; need('crm.edit', [o.ent]); setCRM({ opps: s.crm.opps.filter(x => x.id !== id), tasks: s.crm.tasks.filter(t => t.opp !== id) }, 'Deleted opportunity', o.name) }
export function logActivity(id: string, kind: Activity['kind'], text: string) { const c = getState().crm, o = c.opps.find(x => x.id === id)!; need('crm.edit', [o.ent]); set({ crm: { ...c, opps: c.opps.map(x => (x.id === id ? { ...x, log: [act(kind, text), ...x.log] } : x)) } }) }
export function requestDiscount(id: string) {
  const s = getState(), o = s.crm.opps.find(x => x.id === id)!; need('crm.edit', [o.ent])
  if (s.requests.some(r => r.type === 'Discount' && r.ref === id && r.status === 'Open')) throw new Denied('A discount request is already open for this opportunity.')
  set({ requests: newRequest({ type: 'Discount', title: `${num(discount(o))}% discount, ${o.name}`, ent: o.ent, amount: amount(o), ref: id, rate: discount(o), case: `Standard limit is ${s.crm.discountLimit}%. ${o.lines.map(l => `${l.item}: ${full(l.qty)} at $${full(l.price)}, ${l.disc}% off`).join('. ')}.` }), audit: log('Approval', 'Requested discount approval', o.name) })
}
export const saveAccount = (a: Account) => { need('crm.edit', [a.ent]); const c = getState().crm, ex = c.accounts.some(x => x.id === a.id); setCRM({ accounts: ex ? c.accounts.map(x => (x.id === a.id ? a : x)) : [a, ...c.accounts] }, ex ? 'Changed account' : 'Created account', a.name) }
export const saveContact = (a: Contact) => { const c = getState().crm, ex = c.contacts.some(x => x.id === a.id); setCRM({ contacts: ex ? c.contacts.map(x => (x.id === a.id ? a : x)) : [a, ...c.contacts] }, ex ? 'Changed contact' : 'Created contact', a.name) }
export const saveTask = (t: Task) => { const c = getState().crm, ex = c.tasks.some(x => x.id === t.id); setCRM({ tasks: ex ? c.tasks.map(x => (x.id === t.id ? t : x)) : [t, ...c.tasks] }, t.done && ex ? 'Completed task' : ex ? 'Changed task' : 'Created task', t.text) }
export function convertLead(id: string, oppName: string, value: number): string {
  const s = getState(), c = s.crm, l = c.leads.find(x => x.id === id)!; need('crm.edit', [l.ent]); if (l.status === 'Converted') throw new Denied('This lead is already converted.')
  const acc = c.accounts.find(a => a.name.toLowerCase() === l.company.toLowerCase()) ?? { id: uid('a'), name: l.company, industry: 'Not set', ent: l.ent, owner: l.owner, tier: 'Standard' as const, site: l.email.split('@')[1], custom: {} }
  const con: Contact = { id: uid('c'), acc: acc.id, name: l.name, title: l.title, email: l.email, phone: '' }, st = c.stages[0], o: Opp = { id: uid('o'), name: oppName, acc: acc.id, owner: l.owner, stage: st.id, prob: st.prob, cat: st.cat, close: new Date(Date.now() + 90 * 864e5).toISOString().slice(0, 10), ent: l.ent, next: '', contacts: [con.id], custom: {}, created: now().slice(0, 10), stageAt: now(), lines: [{ item: l.interest, qty: 1, price: value, disc: 0, term: /Service|software/.test(l.interest) ? 12 : 0 }], log: [act('Note', `Converted from a lead. Source: ${l.source}.`)] }
  set({ crm: { ...c, accounts: c.accounts.some(a => a.id === acc.id) ? c.accounts : [acc, ...c.accounts], contacts: [con, ...c.contacts], opps: [o, ...c.opps], leads: c.leads.map(x => (x.id === id ? { ...x, status: 'Converted' } : x)) }, audit: log('Customer', 'Converted lead', `${l.company} to ${oppName}`) }); return o.id
}
/** Expected revenue of chosen deals, weighted by probability, in each entity's currency. */
export function pipelineDeltas(ops: Opp[], weighted: boolean) {
  const d: Record<string, number> = {}
  for (const o of ops) for (const [k, v] of Object.entries(schedule(o))) { const [a, ms] = k.split('|'), m = +ms; if (m < 0 || m > 35) continue; const c = entity(o.ent).ccy as Ccy, x = v * (weighted ? o.prob / 100 : 1) / RATES.ACT.avg[c][Math.min(m, 35)], q = `${o.ent}|${a}|${m}`; d[q] = (d[q] ?? 0) + x }
  return d
}

// ---------- reports ----------
export function saveReport(r: Report) { need('report.edit'); const s = getState(), ex = s.reports.some(x => x.id === r.id); set({ reports: ex ? s.reports.map(x => (x.id === r.id ? r : x)) : [...s.reports, r], audit: log('Report', ex ? 'Saved report' : 'Created report', r.name) }) }
export function deleteReport(id: string) { need('report.edit'); const s = getState(), r = s.reports.find(x => x.id === id)!; set({ reports: s.reports.filter(x => x.id !== id), dashes: s.dashes.map(d => ({ ...d, widgets: d.widgets.filter(w => w.report !== id) })), audit: log('Report', 'Deleted report', r.name) }) }
export function saveDash(d: Dash, quiet = false) { need('report.edit'); const s = getState(), ex = s.dashes.some(x => x.id === d.id); set({ dashes: ex ? s.dashes.map(x => (x.id === d.id ? d : x)) : [...s.dashes, d], ...(quiet ? {} : { audit: log('Report', ex ? 'Changed dashboard' : 'Created dashboard', d.name) }) }) }
export function deleteDash(id: string) { need('report.edit'); const s = getState(), r = s.dashes.find(x => x.id === id)!; set({ dashes: s.dashes.filter(x => x.id !== id), audit: log('Report', 'Deleted dashboard', r.name) }) }
export { applySource, uid, route, rateFor, user, ENTITIES, INPUTS, lineAcct, monthOf }
export type { AuditCat }
