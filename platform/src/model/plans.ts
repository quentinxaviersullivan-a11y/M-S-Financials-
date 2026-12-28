/** Workforce, capital and statistical planning. Results are deltas that a version can take on or drop. */
import { ACCT, Ccy, entity, LAST_ACTUAL } from './dims'
import { RATES, rnd } from './seed'

export const DEPTS: { acct: string; name: string; pay: number }[] = [
  { acct: 'C_LAB', name: 'Manufacturing', pay: 54000 }, { acct: 'SM_PER', name: 'Sales', pay: 98000 }, { acct: 'RD_PER', name: 'Engineering', pay: 112000 }, { acct: 'GA_PER', name: 'Administration', pay: 84000 },
]
/** Employer costs on top of pay, by entity */
export const BURDEN: Record<string, number> = { US: 24, CA: 18, UK: 17, DE: 22, FR: 43, JP: 16, SG: 17, BR: 68 }
export type HireKind = 'Hire' | 'Leaver'
export interface Position { id: string; title: string; ent: string; acct: string; kind: HireKind; count: number; pay: number; bonus: number; burden: number; start: number; oneOff: number; status: 'Proposed' | 'Approved'; note?: string }
/** Annual pay is in functional currency; a raise of `merit` percent applies each April from 2027. */
export function positionCost(p: Position, m: number, merit = 0): number {
  if (m < p.start) return 0
  const raises = Math.max(0, Math.floor((m - 27) / 12) + 1), steps = m >= 27 && p.start < 27 ? raises : 0
  const run = p.count * p.pay * (1 + merit / 100) ** steps * (1 + p.bonus / 100) * (1 + p.burden / 100) / 12
  return Math.round((p.kind === 'Leaver' ? -run : run) + (m === p.start ? p.oneOff * p.count : 0))
}
export const localPay = (acct: string, ent: string) => { const c = entity(ent).ccy, x = DEPTS.find(d => d.acct === acct)!.pay * ({ BR: .42, JP: .82, SG: .9 }[ent] ?? 1) / RATES.ACT.avg[c][LAST_ACTUAL], r = c === 'JPY' ? 1e5 : 500; return Math.round(x / r) * r }
/** People implied by a personnel cost at the department's usual loaded pay */
export const headcount = (cost: number, acct: string, ent: string) => cost * 12 / (localPay(acct, ent) * 1.1 * (1 + BURDEN[ent] / 100))
export function seedPositions(): Position[] {
  const P = (id: string, title: string, ent: string, acct: string, kind: HireKind, count: number, start: number, status: Position['status'], oneOff = 0, note?: string): Position => ({ id, title, ent, acct, kind, count, pay: localPay(acct, ent), bonus: acct === 'SM_PER' ? 20 : 8, burden: BURDEN[ent], start, oneOff, status, note })
  return [
    P('p1', 'Account executives, licences', 'US', 'SM_PER', 'Hire', 14, 25, 'Approved', 18000, 'Supports licence growth in the forecast.'), P('p2', 'Platform engineers', 'US', 'RD_PER', 'Hire', 22, 26, 'Proposed', 21000), P('p3', 'Press shop operators', 'DE', 'C_LAB', 'Leaver', 35, 27, 'Proposed', 28000, 'Follows the line 4 retrofit.'),
    P('p4', 'Shared services analysts', 'BR', 'GA_PER', 'Hire', 9, 25, 'Proposed', 9000), P('p5', 'Field sales managers', 'SG', 'SM_PER', 'Hire', 4, 24, 'Approved', 12000), P('p6', 'Controls engineers', 'UK', 'RD_PER', 'Hire', 6, 27, 'Proposed', 9500),
  ]
}

export interface Project { id: string; code: string; name: string; ent: string; kind: 'Capacity' | 'Replacement' | 'Digital' | 'Compliance'; cost: number; start: number; months: number; life: number; benefit: number; growth: number; status: 'Proposed' | 'Approved'; note?: string }
export const seedProjects = (): Project[] => [
  { id: 'x1', code: '0412', name: 'Stuttgart line 4 retrofit', ent: 'DE', kind: 'Replacement', cost: 18400000, start: 24, months: 6, life: 10, benefit: 4500000, growth: 1, status: 'Proposed', note: 'Replaces two presses and cuts energy per unit.' },
  { id: 'x2', code: '0409', name: 'Singapore automated warehouse', ent: 'SG', kind: 'Capacity', cost: 5600000, start: 25, months: 5, life: 8, benefit: 1750000, growth: 3, status: 'Proposed' },
  { id: 'x3', code: '0420', name: 'ERP consolidation', ent: 'US', kind: 'Digital', cost: 12600000, start: 24, months: 10, life: 7, benefit: 3300000, growth: 2, status: 'Proposed', note: 'Retires three regional ledgers.' },
]
/** Even monthly spend, exact to the unit */
export const spendAt = (p: Project, m: number) => { const i = m - p.start; if (i < 0 || i >= p.months) return 0; const x = Math.floor(p.cost / p.months); return i === p.months - 1 ? p.cost - x * (p.months - 1) : x }
/** Straight-line from the month after completion */
export const depAt = (p: Project, m: number) => (m >= p.start + p.months && m < p.start + p.months + p.life * 12 ? Math.round(p.cost / (p.life * 12)) : 0)
export function npv(rate: number, flows: number[]) { return flows.reduce((t, x, i) => t + x / (1 + rate) ** i, 0) }
export function irr(flows: number[]): number {
  if (!flows.some(x => x < 0) || !flows.some(x => x > 0)) return NaN
  let a = -.95, b = 10; if (npv(a, flows) * npv(b, flows) > 0) return NaN
  for (let i = 0; i < 100; i++) { const c = (a + b) / 2; if (npv(a, flows) * npv(c, flows) <= 0) b = c; else a = c }
  return (a + b) / 2
}
export function appraise(p: Project, wacc: number) {
  const flows = [-p.cost, ...Array.from({ length: p.life }, (_, i) => p.benefit * (1 + p.growth / 100) ** i)]
  let left = p.cost, pay = NaN
  for (let i = 1; i <= p.life; i++) { if (left <= flows[i]) { pay = i - 1 + left / flows[i]; break } left -= flows[i] }
  return { flows, npv: npv(wacc / 100, flows), irr: irr(flows), payback: pay }
}

// ---------- statistical forecast ----------
export type Method = 'seasonal' | 'trend' | 'average'
export const METHODS: { id: Method; name: string; how: string }[] = [
  { id: 'seasonal', name: 'Trend with seasons', how: 'Fits a line to the history, then applies each calendar month’s usual pattern.' },
  { id: 'trend', name: 'Straight trend', how: 'Fits a line to the history and extends it.' }, { id: 'average', name: 'Recent average', how: 'Repeats the average of the last six months.' },
]
export function predict(h: number[], n: number, method: Method, first = 0): number[] {
  if (!h.length) return Array(n).fill(0)
  if (method === 'average') { const t = h.slice(-6), a = t.reduce((x, y) => x + y, 0) / t.length; return Array(n).fill(a) }
  const N = h.length, fit = (y: number[]) => { const mx = (N - 1) / 2, my = y.reduce((a, b) => a + b, 0) / N; let u = 0, v = 0; y.forEach((q, i) => { u += (i - mx) * (q - my); v += (i - mx) ** 2 }); const b = v ? u / v : 0; return (i: number) => my + b * (i - mx) }
  if (method === 'trend' || N < 12) { const f = fit(h); return Array.from({ length: n }, (_, i) => f(N + i)) }
  // Two passes: seasons from the first trend, then the trend again on seasonally adjusted history.
  let f = fit(h), s: number[] = Array(12).fill(1)
  for (let pass = 0; pass < 2; pass++) {
    const r: number[][] = Array.from({ length: 12 }, () => []); h.forEach((y, i) => { const b = f(i); if (b) r[(first + i) % 12].push(y / b) })
    s = r.map(x => (x.length ? x.reduce((a, b) => a + b, 0) / x.length : 1)); f = fit(h.map((y, i) => y / (s[(first + i) % 12] || 1)))
  }
  return Array.from({ length: n }, (_, i) => f(N + i) * s[(first + N + i) % 12])
}
/** Average error when the method predicts the last `k` months from the months before them. */
export function backtest(h: number[], method: Method, k = 5, first = 0): number {
  if (h.length <= k + 3) return NaN
  const p = predict(h.slice(0, -k), k, method, first), a = h.slice(-k)
  return a.reduce((t, x, i) => t + (x ? Math.abs((p[i] - x) / x) : 0), 0) / k
}
export const usd = (x: number, c: Ccy, m = LAST_ACTUAL) => x * RATES.ACT.avg[c][Math.min(m, LAST_ACTUAL)]
export const acctName = (a: string) => ACCT[a].name
export { rnd }
