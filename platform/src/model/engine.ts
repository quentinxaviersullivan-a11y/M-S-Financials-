/**
 * Integrated three-statement engine.
 *
 * Each entity is modelled in its functional currency: planned income-statement inputs plus
 * working-capital, investment and funding drivers produce the balance sheet and cash flow.
 * Entities are then translated by the current-rate method (flows at average, balances at
 * closing, capital at historic rates) and summed. The translation reserve is the balancing item.
 */
import { ACCOUNTS, ACCT, Basis, basisMonths, Ccy, entity, INPUTS, isDebitNormal, JE_BS, LAST_ACTUAL, N, RATIOS, Region } from './dims'
import { Drivers, drivers, PROF, Rates, RATES, RATES_PY, Seed, seedGrid } from './seed'

export interface Levers {
  start: number
  vol: Record<Region, number>; price: number
  mat: number; wage: number; disc: number
  dso: number; dio: number; dpo: number; capex: number; rateBps: number
  fx: Partial<Record<Ccy, number>>
}
export const zeroLevers = (start = LAST_ACTUAL + 1): Levers => ({
  start, vol: { NA: 0, EMEA: 0, APAC: 0, LATAM: 0 }, price: 0, mat: 0, wage: 0, disc: 0, dso: 0, dio: 0, dpo: 0, capex: 0, rateBps: 0, fx: {},
})
export type VStatus = 'Draft' | 'In review' | 'Approved' | 'Superseded'
export interface Version {
  id: string; name: string; kind: 'Budget' | 'Forecast'; seed: Seed
  /** last month taken from actuals */ through: number
  /** editable and reported window */ from: number; to: number
  status: VStatus; locked: boolean; owner: string; created: string; note: string
  levers?: Levers
  /** Capital projects added to the version's investment, keyed `entity|month`, in functional currency */
  capex?: Record<string, number>
}
export type Edits = Record<string, Record<string, number>>
/** dr and cr are in the entity's functional currency; edr and ecr are in the currency entered. */
export interface JLine { acct: string; dr: number; cr: number; memo?: string; cc?: string; prod?: string; ic?: string; proj?: string; edr?: number; ecr?: number }
export type JStatus = 'Draft' | 'Pending' | 'Approved' | 'Posted' | 'Rejected' | 'Returned'
export interface Journal { id: string; ent: string; month: number; desc: string; lines: JLine[]; status: JStatus; by: string; at: string
  batch?: string; cat?: string; src?: string; ccy?: Ccy; rateType?: 'Corporate' | 'Spot' | 'User'; rate?: number; ref?: string; note?: string; control?: number
  /** month to reverse into, the journal this one reverses, and the journal that reversed this one */
  revMonth?: number; revOf?: string; revBy?: string
  /** the partner entity's side of an intercompany journal */
  icRef?: string }

export interface ModelState { versions: Version[]; edits: Edits; journals: Journal[]; currentFc: string }
/** Series ids: a version id, or 'LIVE' = actuals to date plus the current forecast. */
export const LIVE = 'LIVE'

export const editKey = (e: string, a: string, m: number) => `${e}|${a}|${m}`

export function resolveVersion(s: ModelState, id: string): Version {
  if (id === LIVE) { const v = s.versions.find(v => v.id === s.currentFc) ?? s.versions[0]; return { ...v, id: LIVE, through: LAST_ACTUAL, from: 0, to: N - 1 } }
  return s.versions.find(v => v.id === id) ?? resolveVersion(s, LIVE)
}

/** Income-statement effect in the account's natural sign; balance adjustments carry forward. */
function journalEffects(s: ModelState, ent: string) {
  const pl: Record<string, number> = {}, bs: Record<string, number> = {}
  for (const j of s.journals) if (j.status === 'Posted' && j.ent === ent) for (const l of j.lines) {
    const amt = isDebitNormal(l.acct) ? l.dr - l.cr : l.cr - l.dr, t = ACCT[l.acct].stmt === 'BS' ? bs : pl, k = `${l.acct}|${j.month}`
    t[k] = (t[k] ?? 0) + amt
  }
  return { pl, bs }
}

const LABOUR = ['C_LAB', 'SM_PER', 'RD_PER', 'GA_PER'], DISC = ['SM_PRG', 'RD_EXT', 'GA_PRO', 'GA_IT', 'GA_FAC']
function leverMult(l: Levers | undefined, ent: string, a: string, m: number): number {
  if (!l || m < l.start) return 1
  const vol = 1 + (l.vol[entity(ent).region] ?? 0) / 100
  let k = 1
  if (a[0] === 'R' && a[1] === '_') k *= vol * (1 + l.price / 100)
  if (a.startsWith('C_')) k *= vol
  if (a === 'C_MAT') k *= 1 + l.mat / 100
  if (LABOUR.includes(a)) k *= 1 + l.wage / 100
  if (DISC.includes(a)) k *= 1 + l.disc / 100
  return k
}

/** Planned or actual inputs before any scenario levers. */
export function inputValue(s: ModelState, v: Version, ent: string, a: string, m: number): number {
  if (m <= Math.min(v.through, LAST_ACTUAL)) return seedGrid('ACT')[ent][a][m]
  const src = v.id === LIVE ? s.currentFc : v.id
  const e = s.edits[src]?.[editKey(ent, a, m)]
  if (e !== undefined) return e
  // months between the actuals cut-off and the version's own window come from the 11+1 forecast
  const seed: Seed = m < v.from && v.id !== LIVE ? 'FC11' : v.seed
  return seedGrid(seed)[ent][a][m]
}

export type Cube = Record<string, Float64Array>
function sumFormulas(c: Cube, only?: (id: string) => boolean) {
  // Components always resolve because each formula is evaluated depth-first.
  const done = new Set<string>()
  const go = (id: string) => {
    const a = ACCT[id]; if (done.has(id) || !a.of) return; done.add(id)
    if (only && !only(id)) return
    const r = new Float64Array(N)
    for (const [k, sg] of a.of) { go(k); const x = c[k]; for (let m = 0; m < N; m++) r[m] += sg * x[m] }
    c[id] = r
  }
  for (const a of ACCOUNTS) go(a.id)
}

/** Everything for one entity, in functional currency. */
export function entityLocal(s: ModelState, v: Version, ent: string, extra?: Levers): Cube {
  const c: Cube = {}, L = [v.levers, extra]
  const je = journalEffects(s, ent), actTo = Math.min(v.through, LAST_ACTUAL)
  const arr = () => new Float64Array(N)
  for (const a of INPUTS) {
    const r = (c[a] = arr())
    for (let m = 0; m < N; m++) r[m] = inputValue(s, v, ent, a, m) * leverMult(L[0], ent, a, m) * leverMult(L[1], ent, a, m) + (m <= actTo ? je.pl[`${a}|${m}`] ?? 0 : 0)
  }
  const flowIds = ['INT_EXP', 'INT_INC', 'TAX', 'X_NI', 'X_DA', 'X_AR', 'X_INV', 'X_PRE', 'X_AP', 'X_ACC', 'X_DEF', 'X_CPX', 'X_INTG', 'X_DEBT', 'X_EQ', 'X_DIV', 'X_FX', 'CASH', 'AR', 'INV', 'PRE', 'PPE', 'INTG', 'GW', 'AP', 'ACC', 'DEF', 'STD', 'LTD', 'CAP', 'RE', 'CTA']
  for (const k of flowIds) c[k] = arr()

  const p = PROF[ent], M = 1e6
  // Pre-journal inputs drive balances for actual months, so that an accrual moves the accrual, not the driver.
  const base = (a: string, m: number) => c[a][m] - (m <= actTo ? je.pl[`${a}|${m}`] ?? 0 : 0)
  const sum = (ids: string[], m: number) => ids.reduce((t, a) => t + base(a, m), 0)
  const avg3 = (f: (m: number) => number, m: number) => { let t = 0, n = 0; for (let i = Math.max(0, m - 2); i <= m; i++) { t += f(i); n++ } return t / n }
  const revA = ['R_PROD', 'R_SERV', 'R_LIC'], cogA = ['C_MAT', 'C_LAB', 'C_LOG'], opA = [...LABOUR.slice(1), ...DISC]
  const bal = (m: number, d: Drivers) => {
    const rv = avg3(i => sum(revA, i), m), cg = avg3(i => sum(cogA, i), m), op = avg3(i => sum(opA, i), m)
    return { AR: rv * d.dso / 30, INV: cg * d.dio / 30, PRE: op * .55, AP: cg * d.dpo / 30, ACC: (op + avg3(i => base('C_LAB', i), m)) * .82, DEF: avg3(i => base('R_SERV', i), m) * 1.9 }
  }
  const drv = (m: number): Drivers => {
    const d = { ...drivers(m <= actTo ? 'ACT' : v.seed, ent, m) }
    if (m > actTo) d.capex += v.capex?.[`${ent}|${m}`] ?? 0
    for (const l of L) if (l && m >= l.start) {
      const ramp = Math.min(1, (m - l.start + 1) / 3) // working-capital changes phase in over a quarter
      d.dso += l.dso * ramp; d.dio += l.dio * ramp; d.dpo += l.dpo * ramp; d.capex *= 1 + l.capex / 100; d.rate += l.rateBps / 1e4
    }
    return d
  }
  const d0 = drivers('ACT', ent, 0), b0 = bal(0, d0)
  let pr: Record<string, number> = { CASH: p.cash * M }
  for (const k of JE_BS) pr[k] = (b0 as any)[k] * .985
  pr.PPE = p.rev * M * .41; pr.INTG = p.rev * M * .062
  let gw = p.rev * M * .13; pr.STD = p.debt * M * .12; pr.LTD = p.debt * M * .88
  let cap = p.rev * M * .11
  let re = pr.CASH + pr.AR + pr.INV + pr.PRE + pr.PPE + pr.INTG + gw - pr.AP - pr.ACC - pr.DEF - pr.STD - pr.LTD - cap
  const adj: Record<string, number> = {}
  for (let m = 0; m < N; m++) {
    const d = drv(m), b: Record<string, number> = bal(m, d)
    if (m <= actTo) for (const k of JE_BS) adj[k] = (adj[k] ?? 0) + (je.bs[`${k}|${m}`] ?? 0)
    for (const k of JE_BS) b[k] += adj[k] ?? 0
    // Cash needs no entry of its own: a balanced journal moves cash by whatever its other lines don't absorb.
    const J = (a: string) => (m <= actTo ? je.bs[`${a}|${m}`] ?? 0 : 0), JP = (a: string) => (m <= actTo ? je.pl[`${a}|${m}`] ?? 0 : 0)
    const ie0 = (pr.STD + pr.LTD) * d.rate / 12, ii0 = Math.max(0, pr.CASH) * d.rate * .38 / 12, ie = ie0 + JP('INT_EXP'), ii = ii0 + JP('INT_INC')
    const opInc = (f: (a: string) => number) => revA.reduce((t, a) => t + f(a), 0) - [...cogA, ...opA, 'DEP', 'AMO'].reduce((t, a) => t + f(a), 0)
    // The booked tax charge does not move with an adjusting journal until the provision is next run.
    const tax = Math.max(0, (opInc(a => base(a, m)) - ie0 + ii0) * p.etr) + JP('TAX')
    const ni = opInc(a => c[a][m]) - ie + ii - tax, da = c.DEP[m] + c.AMO[m]
    c.INT_EXP[m] = ie; c.INT_INC[m] = ii; c.TAX[m] = tax
    c.X_NI[m] = ni; c.X_DA[m] = da
    c.X_AR[m] = pr.AR - b.AR; c.X_INV[m] = pr.INV - b.INV; c.X_PRE[m] = pr.PRE - b.PRE
    c.X_AP[m] = b.AP - pr.AP; c.X_ACC[m] = b.ACC - pr.ACC; c.X_DEF[m] = b.DEF - pr.DEF
    // A journal's depreciation charge is non-cash; only what it doesn't take from the asset counts as investment.
    c.X_CPX[m] = -d.capex - J('PPE') - JP('DEP'); c.X_INTG[m] = -d.intg - J('INTG') - J('GW') - JP('AMO')
    c.X_DEBT[m] = d.dDebt + J('STD') + J('LTD'); c.X_EQ[m] = J('CAP'); c.X_DIV[m] = -d.div + J('RE')
    gw += J('GW'); cap += J('CAP')
    let cash = pr.CASH
    for (const [k] of [...ACCT.CFO.of!, ...ACCT.CFI.of!, ...ACCT.CFF.of!]) cash += c[k][m]
    re += ni - d.div + J('RE')
    pr = { CASH: cash, ...b, PPE: pr.PPE + d.capex - base('DEP', m) + J('PPE'), INTG: pr.INTG + d.intg - base('AMO', m) + J('INTG'), STD: pr.STD + J('STD'), LTD: pr.LTD + d.dDebt + J('LTD') }
    for (const k in pr) c[k][m] = pr[k]
    c.GW[m] = gw; c.CAP[m] = cap; c.RE[m] = re
  }
  c._OPEN = new Float64Array([p.cash * M]); sumFormulas(c)
  return c
}

export type RateSet = 'own' | 'PY' | string
export function ratesFor(s: ModelState, v: Version, rs: RateSet = 'own', extra?: Levers): Rates {
  if (rs === 'PY') return RATES_PY
  const base = rs === 'own' ? RATES[v.id === LIVE ? 'ACT' : v.seed] : RATES[resolveVersion(s, rs).seed]
  const ls = [v.levers, extra].filter(l => l && Object.values(l.fx).some(Boolean)) as Levers[]
  if (rs !== 'own' || !ls.length) return base
  const sh = (r: Record<Ccy, number[]>) => Object.fromEntries(Object.entries(r).map(([c, a]) => [c, a.map((x, m) => ls.reduce((t, l) => (m >= l.start ? t * (1 + (l.fx[c as Ccy] ?? 0) / 100) : t), x))])) as Record<Ccy, number[]>
  return { avg: sh(base.avg), close: sh(base.close) }
}

/** Translate one entity into the reporting currency. */
export function translate(local: Cube, ccy: Ccy, rep: Ccy, r: Rates): Cube {
  const c: Cube = {}, av = (m: number) => r.avg[ccy][m] / r.avg[rep][m], cl = (m: number) => r.close[ccy][m] / r.close[rep][m]
  for (const a of ACCOUNTS) {
    if (a.of) continue
    const x = local[a.id], y = (c[a.id] = new Float64Array(N))
    for (let m = 0; m < N; m++) y[m] = x[m] * (a.stock ? cl(m) : av(m))
  }
  const hist = av(0), open = local._OPEN[0] * hist
  let re = (local.RE[0] - local.X_NI[0] - local.X_DIV[0]) * hist, prevCash = open
  const assets = ['CASH', 'AR', 'INV', 'PRE', 'PPE', 'INTG', 'GW'], liabs = ['AP', 'ACC', 'DEF', 'STD', 'LTD']
  const flows = [...ACCT.CFO.of!, ...ACCT.CFI.of!, ...ACCT.CFF.of!]
  for (let m = 0; m < N; m++) {
    re += c.X_NI[m] + c.X_DIV[m]
    c.CAP[m] = local.CAP[m] * hist; c.RE[m] = re
    c.CTA[m] = assets.reduce((t, k) => t + c[k][m], 0) - liabs.reduce((t, k) => t + c[k][m], 0) - c.CAP[m] - re
    let f = 0; for (const [k] of flows) f += c[k][m]
    c.X_FX[m] = c.CASH[m] - prevCash - f; prevCash = c.CASH[m]
  }
  c._OPEN = new Float64Array([open])
  sumFormulas(c)
  return c
}

/** Remove intercompany receivables and payables where both sides are posted and both entities are in view. */
function eliminate(s: ModelState, v: Version, c: Cube, ents: string[], rep: Ccy, r: Rates) {
  const actTo = Math.min(v.through, LAST_ACTUAL); let any = false
  for (const j of s.journals) {
    if (j.status !== 'Posted' || !j.icRef || j.month > actTo || !ents.includes(j.ent) || s.journals.find(x => x.id === j.icRef)?.status !== 'Posted') continue
    const k = entity(j.ent).ccy
    for (const l of j.lines) {
      if (!l.ic || !ents.includes(l.ic) || (l.acct !== 'AR' && l.acct !== 'AP')) continue
      any = true
      const amt = l.acct === 'AR' ? l.dr - l.cr : l.cr - l.dr, flow = amt * r.avg[k][j.month] / r.avg[rep][j.month] * (l.acct === 'AR' ? -1 : 1)
      c[l.acct === 'AR' ? 'X_AR' : 'X_AP'][j.month] -= flow; c.X_FX[j.month] += flow
      for (let m = j.month; m < N; m++) { const x = amt * r.close[k][m] / r.close[rep][m]; c[l.acct][m] -= x; c.CTA[m] += l.acct === 'AR' ? -x : x }
    }
  }
  if (any) sumFormulas(c)
}

// ---------- cached queries ----------
let memo = new Map<string, Cube>(), stamp: any[] = []
function fresh(s: ModelState) {
  const now = [s.versions, s.edits, s.journals, s.currentFc]
  if (now.some((x, i) => x !== stamp[i])) { memo = new Map(); stamp = now }
}
const cached = (k: string, f: () => Cube) => { let c = memo.get(k); if (!c) { if (memo.size > 1500) memo.clear(); c = f(); memo.set(k, c) } return c }

export function cube(s: ModelState, ver: string, ents: string[], rep: Ccy | 'LOCAL', rs: RateSet = 'own', extra?: Levers): Cube {
  fresh(s)
  const lk = extra ? JSON.stringify(extra) : ''
  return cached(`${ver}/${ents}/${rep}/${rs}/${lk}`, () => {
    const v = resolveVersion(s, ver), out: Cube = {}
    for (const a of ACCOUNTS) out[a.id] = new Float64Array(N)
    out._OPEN = new Float64Array(1)
    for (const e of ents) {
      const loc = cached(`L/${ver}/${e}/${lk}`, () => entityLocal(s, v, e, extra))
      const t = rep === 'LOCAL' ? loc : translate(loc, entity(e).ccy, rep, ratesFor(s, v, rs, extra))
      for (const k in out) for (let m = 0; m < out[k].length; m++) out[k][m] += t[k][m]
    }
    if (rep !== 'LOCAL' && ents.length > 1) eliminate(s, v, out, ents, rep, ratesFor(s, v, rs, extra))
    return out
  })
}

export function agg(c: Cube, acct: string, months: number[]): number {
  const r = RATIOS.find(r => r.id === acct)
  if (r) { const d = agg(c, r.den, months); return d ? agg(c, r.num, months) / d : NaN }
  if (!months.length || months[0] < 0) return NaN
  if (ACCT[acct].stock) return c[acct][months[months.length - 1]]
  let t = 0; for (const m of months) t += c[acct][m]
  return t
}

export interface Series { ver: string; shift: number; rs: RateSet; label: string }
/** Comparison ids: 'BUD' (budget for the year), 'PY', or any version id. */
export function comparison(s: ModelState, cmp: string, year: number): Series | null {
  if (cmp === 'PY') return { ver: LIVE, shift: -12, rs: 'own', label: 'Prior year' }
  if (cmp === 'BUD') {
    const v = s.versions.find(v => v.kind === 'Budget' && v.from === (year - 2025) * 12)
    return v ? { ver: v.id, shift: 0, rs: 'own', label: v.name } : null
  }
  const v = s.versions.find(v => v.id === cmp)
  return v ? { ver: v.id, shift: 0, rs: 'own', label: v.name } : null
}
/** Value of a comparison, or NaN where the version does not cover the months asked for. */
export function cmpValue(s: ModelState, se: Series | null, ents: string[], rep: Ccy, acct: string, months: number[]): number {
  if (!se) return NaN
  const ms = months.map(m => m + se.shift), v = resolveVersion(s, se.ver)
  if (ms.some(m => m < 0 || m > v.to)) return NaN
  return agg(cube(s, se.ver, ents, rep, se.rs), acct, ms)
}

/** Net debt, and leverage on trailing twelve-month EBITDA. */
export function leverage(c: Cube, m: number) {
  const nd = c.STD[m] + c.LTD[m] - c.CASH[m], from = Math.max(0, m - 11)
  let e = 0; for (let i = from; i <= m; i++) e += c.EBITDA[i]
  e = e * 12 / (m - from + 1)
  return { netDebt: nd, ltm: e, ratio: e > 0 ? nd / e : NaN }
}
export const periodValue = (c: Cube, a: string, b: Basis, p: number) => agg(c, a, basisMonths(b, p))
