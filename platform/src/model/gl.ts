/** General-ledger rules: account segments, validation, currency conversion, reversals, allocations, trial balance. */
import { ACCT, byCode, Ccy, ENTITIES, entity, isDebitNormal, LAST_ACTUAL, MON, monthLabel, POSTABLE, yearOf } from './dims'
import type { Cube, Journal, JLine } from './engine'
import { CC, PROD, PROJ, SegValue } from './ledger'
import { RATES } from './seed'

export type SegId = 'cc' | 'prod' | 'proj'
export const SEGS: { id: SegId; name: string; zero: string }[] = [{ id: 'cc', name: 'Cost centre', zero: '000' }, { id: 'prod', name: 'Product', zero: '000' }, { id: 'proj', name: 'Project', zero: '0000' }]
export interface Rule { id: string; name: string; from: string; to: string; seg: SegId; need: 'required' | 'blank'; on: boolean }
export interface Alias { id: string; name: string; acct: string; cc: string; prod: string; proj: string }
export type PStatus = 'Open' | 'Closed' | 'Future'
export interface TLine { acct: string; cc: string; prod: string; proj: string; side: 'dr' | 'cr'; how: 'fixed' | 'pct'; value: number; of?: string }
export interface Template { id: string; name: string; ent: string; cat: string; lines: TLine[]; reverse: boolean; last?: number }
export interface Alloc { id: string; name: string; from: string; acct: string; pct: number; to: string[]; basis: 'revenue' | 'personnel' | 'equal'; last?: number }
export interface CloseTask { id: string; ent: string; name: string; owner: string; day: number; done?: { by: string; at: string }; after?: string; auto?: 'journals' | 'recs' | 'balance' }
export interface RecItem { text: string; amount: number }
export interface Rec { sub: number; items: RecItem[]; status: 'Open' | 'Prepared' | 'Certified'; by?: string; at?: string; reviewer?: string }
export interface GL {
  periods: Record<string, PStatus>; values: Record<SegId, SegValue[]>; rules: Rule[]; aliases: Alias[]; templates: Template[]; allocs: Alloc[]
  autopost: boolean; tasks: CloseTask[]; recs: Record<string, Rec>; tolerance: number
}
export const CATEGORIES = ['Accrual', 'Adjustment', 'Allocation', 'Depreciation', 'Intercompany', 'Payroll', 'Prepayment', 'Provision', 'Reclassification', 'Revenue deferral', 'Reversal', 'Tax', 'Treasury']

export function seedGL(): GL {
  const tasks: CloseTask[] = [], T: [string, string, number, string?, CloseTask['auto']?][] = [['Subledgers closed', 'marcus', 2], ['Accruals and prepayments booked', 'marcus', 3, 'Subledgers closed'], ['Intercompany balances agreed', 'marcus', 4, 'Subledgers closed'], ['Balance sheet accounts reconciled', 'marcus', 5, 'Accruals and prepayments booked', 'recs'], ['All journals posted', 'marcus', 6, 'Accruals and prepayments booked', 'journals'], ['Trial balance agrees', 'marcus', 6, undefined, 'balance'], ['Flash results reviewed', 'priya', 7, 'All journals posted']]
  const lead: Record<string, number> = { US: 2, CA: 4, UK: 2, DE: 3, FR: 3, JP: 7, SG: 3, BR: 1 }
  for (const e of ENTITIES) { let n = 0; for (const [name, owner, day, after, auto] of T) { const id = `${e.id}-${name}`; const done = !auto && n++ < lead[e.id] ? { by: owner, at: `2026-12-0${day + 1}T16:00:00Z` } : undefined; tasks.push({ id, ent: e.id, name, owner: e.region === 'EMEA' && owner === 'marcus' ? 'henrik' : owner, day, done, after: after && `${e.id}-${after}`, auto }) } }
  const L = (acct: string, side: 'dr' | 'cr', value: number, cc = '000', how: 'fixed' | 'pct' = 'fixed', of?: string): TLine => ({ acct, side, value, cc, prod: '000', proj: '0000', how, of })
  return {
    periods: {}, values: { cc: CC, prod: PROD, proj: PROJ }, autopost: true, tolerance: 1000, recs: {}, tasks,
    rules: [
      { id: 'r1', name: 'Revenue is reported by product', from: '4000', to: '4999', seg: 'prod', need: 'required', on: true },
      { id: 'r2', name: 'Operating costs belong to a cost centre', from: '5000', to: '6999', seg: 'cc', need: 'required', on: true },
      { id: 'r3', name: 'Balance sheet accounts have no cost centre', from: '1000', to: '3999', seg: 'cc', need: 'blank', on: true },
    ],
    aliases: [{ id: 'a1', name: 'AUDIT', acct: 'GA_PRO', cc: '420', prod: '000', proj: '0000' }, { id: 'a2', name: 'ACCRUAL', acct: 'ACC', cc: '000', prod: '000', proj: '0000' }, { id: 'a3', name: 'FREIGHT', acct: 'C_LOG', cc: '220', prod: '000', proj: '0000' }],
    templates: [
      { id: 't1', name: 'Monthly audit fee accrual', ent: 'US', cat: 'Accrual', reverse: true, lines: [L('GA_PRO', 'dr', 185000, '420'), L('ACC', 'cr', 185000)] },
      { id: 't2', name: 'Warranty provision', ent: 'DE', cat: 'Provision', reverse: false, lines: [L('C_MAT', 'dr', .4, '210', 'pct', 'R_PROD'), L('ACC', 'cr', .4, '000', 'pct', 'R_PROD')] },
      { id: 't3', name: 'Insurance prepayment release', ent: 'UK', cat: 'Prepayment', reverse: false, lines: [L('GA_FAC', 'dr', 42000, '440'), L('PRE', 'cr', 42000)] },
    ],
    allocs: [{ id: 'l1', name: 'Group IT services recharge', from: 'US', acct: 'GA_IT', pct: 20, to: ['UK', 'DE', 'FR', 'SG'], basis: 'revenue' }],
  }
}

export const segOf = (l: Partial<JLine>, k: SegId) => l[k] ?? SEGS.find(s => s.id === k)!.zero
export const combo = (ent: string, l: Partial<JLine> & { acct: string }) => [entity(ent).iso, segOf(l, 'cc'), ACCT[l.acct]?.code ?? '????', segOf(l, 'prod'), l.ic ? entity(l.ic).iso : '0000', segOf(l, 'proj')].join('-')
/** Reads an alias, an account code, `cost centre-account`, or a full combination. Null if it isn't one. */
export function parseCombo(text: string, gl: GL): Partial<JLine> | null {
  const t = text.trim(), al = gl.aliases.find(a => a.name.toLowerCase() === t.toLowerCase())
  if (al) return { acct: al.acct, cc: al.cc, prod: al.prod, proj: al.proj }
  const p = t.split(/[-.]/).map(x => x.trim())
  const code = p.length === 1 ? p[0] : p.length === 2 ? p[1] : p.length === 6 ? p[2] : ''
  const a = byCode(code); if (!a || !POSTABLE.includes(a.id)) return null
  if (p.length === 1) return { acct: a.id }
  if (p.length === 2) return { acct: a.id, cc: p[0] }
  return { acct: a.id, cc: p[1], prod: p[3], ic: ENTITIES.find(e => e.iso === p[4])?.id, proj: p[5] }
}

export const periodStatus = (gl: GL, ent: string, m: number): PStatus => m > LAST_ACTUAL ? 'Future' : gl.periods[`${ent}|${m}`] ?? (m === LAST_ACTUAL ? 'Open' : 'Closed')
export const rateFor = (from: Ccy, to: Ccy, m: number, type: 'Corporate' | 'Spot') => { const r = RATES.ACT[type === 'Spot' ? 'close' : 'avg'], x = r[from][m] / r[to][m]; return +x.toPrecision(7) }
/** Convert entered amounts. Rounding differences go to the largest line so the journal stays balanced. */
export function account(lines: JLine[], rate: number): JLine[] {
  const o = lines.map(l => ({ ...l, dr: Math.round((l.edr ?? 0) * rate), cr: Math.round((l.ecr ?? 0) * rate) }))
  const t = (k: 'edr' | 'ecr') => lines.reduce((s, l) => s + (l[k] ?? 0), 0)
  if (Math.abs(t('edr') - t('ecr')) > .004) return o
  const d = o.reduce((s, l) => s + l.dr - l.cr, 0); if (!d) return o
  const side = d > 0 ? 'cr' : 'dr', i = o.reduce((b, l, k) => (l[side] > (o[b]?.[side] ?? 0) ? k : b), o.findIndex(l => l[side] > 0))
  o[i][side] += Math.abs(d); return o
}
export interface Issue { line?: number; text: string; warn?: boolean }
export function validate(j: Journal, gl: GL): Issue[] {
  const out: Issue[] = [], sum = (k: 'dr' | 'cr' | 'edr' | 'ecr') => j.lines.reduce((t, l) => t + (l[k] ?? 0), 0)
  if (!j.desc.trim()) out.push({ text: 'Add a journal name.' })
  if (j.lines.length < 2) out.push({ text: 'A journal needs at least two lines.' })
  const ed = sum('edr'), ec = sum('ecr')
  if (Math.abs(ed - ec) > .004) out.push({ text: `Debits and credits differ by ${Math.abs(ed - ec).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${j.ccy}.` })
  else if (sum('dr') !== sum('cr')) out.push({ text: 'Accounted debits and credits differ.' })
  if (!sum('dr')) out.push({ text: 'Enter at least one amount.' })
  if (j.control && Math.abs(j.control - ed) > .004) out.push({ text: `Total debits don’t match the control total of ${j.control.toLocaleString('en-US')}.` })
  if (!(j.rate! > 0)) out.push({ text: 'Enter a conversion rate above zero.' })
  const ps = periodStatus(gl, j.ent, j.month)
  if (ps === 'Closed') out.push({ text: `${monthLabel(j.month)} is closed for ${entity(j.ent).name}.` })
  if (ps === 'Future') out.push({ warn: true, text: `${monthLabel(j.month)} isn’t open yet. The journal can be approved now and posted once the period opens.` })
  if (j.revMonth !== undefined && j.revMonth <= j.month) out.push({ text: 'The reversal period must be after the journal period.' })
  j.lines.forEach((l, i) => {
    const code = ACCT[l.acct]?.code; if (!code || !POSTABLE.includes(l.acct)) return out.push({ line: i, text: 'Choose an account.' })
    if (!l.edr && !l.ecr) out.push({ line: i, text: 'Enter a debit or a credit.' })
    for (const sg of SEGS) { const v = segOf(l, sg.id), x = gl.values[sg.id].find(q => q.code === v); if (!x) out.push({ line: i, text: `${sg.name} ${v} doesn’t exist.` }); else if (!x.on) out.push({ line: i, text: `${sg.name} ${v} ${x.name} is disabled.` }) }
    for (const r of gl.rules) if (r.on && code >= r.from && code <= r.to) {
      const z = SEGS.find(q => q.id === r.seg)!, blank = segOf(l, r.seg) === z.zero
      if (r.need === 'required' && blank) out.push({ line: i, text: `Choose a ${z.name.toLowerCase()} for ${code}. Rule: ${r.name}.` })
      if (r.need === 'blank' && !blank) out.push({ line: i, text: `Clear the ${z.name.toLowerCase()} for ${code}. Rule: ${r.name}.` })
    }
    if (l.ic === j.ent) out.push({ line: i, text: 'The intercompany partner must be another entity.' })
  })
  return out
}
export const partners = (j: Pick<Journal, 'lines'>) => [...new Set(j.lines.map(l => l.ic).filter(Boolean))] as string[]
/** The partner's side: each line flips, receivables become payables, amounts keep the entered currency. */
export function mirror(j: Journal, partner: string): Omit<Journal, 'id'> {
  const to = entity(partner).ccy, rate = rateFor(j.ccy!, to, j.month, j.rateType === 'Spot' ? 'Spot' : 'Corporate')
  const lines = j.lines.map(l => ({ ...l, acct: l.acct === 'AR' ? 'AP' : l.acct === 'AP' ? 'AR' : l.acct, ic: l.ic ? j.ent : undefined, edr: l.ecr, ecr: l.edr }))
  return { ...j, ent: partner, rate, rateType: j.rateType === 'User' ? 'Corporate' : j.rateType, lines: account(lines, rate), icRef: j.id }
}
export const reverseLines = (ls: JLine[]): JLine[] => ls.map(l => ({ ...l, dr: l.cr, cr: l.dr, edr: l.ecr, ecr: l.edr }))
export const journalId = (ids: string[], m: number) => { const p = `JE-${String(yearOf(m)).slice(2)}${String(m % 12 + 1).padStart(2, '0')}-`; return p + String(Math.max(0, ...ids.filter(x => x.startsWith(p)).map(x => +x.slice(p.length) || 0)) + 1).padStart(3, '0') }

export function templateLines(t: Template, c: Cube, m: number): JLine[] {
  return t.lines.map(l => { const x = l.how === 'fixed' ? l.value : Math.round(c[l.of!][m] * l.value / 100); return { acct: l.acct, cc: l.cc, prod: l.prod, proj: l.proj, dr: l.side === 'dr' ? x : 0, cr: l.side === 'cr' ? x : 0, edr: l.side === 'dr' ? x : 0, ecr: l.side === 'cr' ? x : 0 } })
}
/** Share a cost pool. The last share takes the rounding, so shares always add up to the pool. */
export function allocate(pool: number, weights: number[]): number[] {
  const w = weights.reduce((a, b) => a + Math.max(0, b), 0); let left = Math.round(pool)
  return weights.map((x, i) => { const v = i === weights.length - 1 ? left : Math.round(w ? pool * Math.max(0, x) / w : pool / weights.length); left -= v; return v })
}

export interface TBRow { acct: string; open: number; dr: number; cr: number; close: number }
/** Debits positive. Income accounts restart each January, when the year's result moves to retained earnings. */
export function trialBalance(c: Cube, m: number): TBRow[] {
  const y0 = m - m % 12, ytd = (a: string, to: number) => { let t = 0; for (let i = y0; i <= to; i++) t += c[a][i]; return t }
  return POSTABLE.map(acct => {
    const a = ACCT[acct], sg = isDebitNormal(acct) ? 1 : -1
    const at = (k: number) => a.stmt === 'IS' ? ytd(acct, k) : c[acct][k] - (acct === 'RE' ? ytd('NI', k) : 0)
    const open = sg * (m === 0 ? NaN : at(m - 1)), close = sg * at(m), mv = close - open
    return { acct, open, close, dr: Math.max(0, mv), cr: Math.max(0, -mv) }
  })
}
export const REC_ACCTS = ['CASH', 'AR', 'INV', 'PRE', 'AP', 'ACC', 'DEF', 'LTD']
export const periodShort = (m: number) => `${MON[m % 12]} ${yearOf(m)}`

export interface RawLine { acct: string; cc: string; prod: string; ic: string; proj: string; dr: string; cr: string; memo: string }
export const blankLine = (): RawLine => ({ acct: '', cc: '000', prod: '000', ic: '', proj: '0000', dr: '', cr: '', memo: '' })
export const amt = (x: string) => { const s = x.replace(/[,\s]/g, ''), p = /^\((.*)\)$/.exec(s), n = Number(p ? '-' + p[1] : s || 0); return Number.isFinite(n) ? n : NaN }
/** Splits comma- or tab-separated text, honouring quoted cells. */
export function cells(text: string): string[][] {
  const sep = text.includes('\t') ? '\t' : ',', out: string[][] = [[]]; let c = '', q = false
  for (let i = 0; i < text.length; i++) { const x = text[i]; if (q) { if (x === '"') { if (text[i + 1] === '"') { c += '"'; i++ } else q = false } else c += x } else if (x === '"' && !c) q = true; else if (x === sep) { out[out.length - 1].push(c); c = '' } else if (x === '\n') { out[out.length - 1].push(c); c = ''; out.push([]) } else if (x !== '\r') c += x }
  out[out.length - 1].push(c); return out.map(r => r.map(x => x.trim())).filter(r => r.some(Boolean))
}
const COLNAMES: [keyof RawLine, RegExp][] = [['acct', /^(account|combination|natural|code)/i], ['cc', /^(cost|department|cc\b)/i], ['prod', /^product/i], ['ic', /^(partner|intercompany)/i], ['proj', /^project/i], ['dr', /^(debit|dr\b)/i], ['cr', /^(credit|cr\b)/i], ['memo', /^(desc|memo|line desc|narrative)/i]]
/** Reads pasted or uploaded lines. Headers are used when present; otherwise the column order of the form is assumed. */
export function importLines(text: string, gl: GL): { lines: RawLine[]; bad: string[] } {
  let g = cells(text); const bad: string[] = [], hd = g[0]?.map(h => COLNAMES.find(c => c[1].test(h))?.[0])
  let order: (keyof RawLine | undefined)[] = []
  if (hd?.includes('acct') && hd.some(h => h === 'dr' || h === 'cr')) { order = hd; g = g.slice(1) }
  else order = (g[0]?.length ?? 0) <= 4 ? ['acct', 'dr', 'cr', 'memo'] : ['acct', 'cc', 'prod', 'ic', 'proj', 'dr', 'cr', 'memo']
  const lines = g.map((r, i) => {
    const o = blankLine(), seen = new Set<string>(); r.forEach((v, k) => { const f = order[k]; if (f && v) { o[f] = v; seen.add(f) } })
    const p = parseCombo(o.acct.split(' ')[0], gl) ?? parseCombo(o.acct, gl)
    if (p) { o.acct = p.acct!; if (p.cc && !seen.has('cc')) o.cc = p.cc; if (p.prod && !seen.has('prod')) o.prod = p.prod; if (p.proj && !seen.has('proj')) o.proj = p.proj; if (p.ic) o.ic = p.ic } else { bad.push(`Line ${i + 1}: account “${o.acct}” wasn’t found.`); o.acct = '' }
    o.cc = o.cc.split(' ')[0].padStart(3, '0'); o.prod = o.prod.split(' ')[0].padStart(3, '0'); o.proj = o.proj.split(' ')[0].padStart(4, '0')
    if (o.ic) { const e = ENTITIES.find(x => x.id === o.ic || x.iso === o.ic || x.name.toLowerCase() === o.ic.toLowerCase()); if (!e && !/^0+$/.test(o.ic)) bad.push(`Line ${i + 1}: partner “${o.ic}” wasn’t found.`); o.ic = e?.id ?? '' }
    for (const k of ['dr', 'cr'] as const) if (Number.isNaN(amt(o[k]))) { bad.push(`Line ${i + 1}: “${o[k]}” isn’t an amount.`); o[k] = '' }
    // a negative debit is a credit, and the other way round
    const d = amt(o.dr) - amt(o.cr); o.dr = d > 0 ? String(+d.toFixed(2)) : ''; o.cr = d < 0 ? String(+(-d).toFixed(2)) : ''
    return o
  })
  return { lines, bad }
}
