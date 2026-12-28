/** Deterministic demonstration data. Every figure here is fictional, including exchange rates. */
import { N, LAST_ACTUAL, ENTITIES, INPUTS, Ccy } from './dims'

export function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) }
  h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13; h = Math.imul(h, 3266489909)
  return (h ^ (h >>> 16)) >>> 0
}
export const rnd = (s: string) => hash(s) / 4294967296
const noise = (s: string, amp: number) => (rnd(s) + rnd(s + '~') - 1) * amp

// ---------- exchange rates: USD per unit of currency ----------
const FX0: Record<Ccy, number> = { USD: 1, CAD: 0.71, GBP: 1.27, EUR: 1.08, JPY: 0.0066, SGD: 0.745, BRL: 0.172 }
const FXDRIFT: Record<Ccy, number> = { USD: 0, CAD: 0.0011, GBP: 0.0019, EUR: 0.0031, JPY: -0.0012, SGD: 0.0013, BRL: 0.0014 }
export interface Rates { avg: Record<Ccy, number[]>; close: Record<Ccy, number[]> }
const act: Rates = { avg: {} as any, close: {} as any }
for (const c of Object.keys(FX0) as Ccy[]) {
  const dp = c === 'JPY' ? 1e6 : 1e4, r = (x: number) => Math.round(x * dp) / dp
  let prev = FX0[c]; act.avg[c] = []; act.close[c] = []
  for (let m = 0; m < N; m++) {
    const cl = c === 'USD' ? 1 : m <= LAST_ACTUAL ? r(FX0[c] * (1 + FXDRIFT[c] * (m + 1)) * (1 + noise('fx' + c + m, 0.022))) : prev
    act.close[c][m] = cl; act.avg[c][m] = r((prev + cl) / 2); prev = cl
  }
}
function planRates(from: number, mult: Partial<Record<Ccy, number>>): Rates {
  const out: Rates = { avg: {} as any, close: {} as any }
  for (const c of Object.keys(FX0) as Ccy[]) {
    const dp = c === 'JPY' ? 1e6 : 1e4
    const fixed = Math.round(act.close[c][from - 1] * (mult[c] ?? 1) * dp) / dp
    out.avg[c] = act.avg[c].map((v, m) => (m < from ? v : fixed)); out.close[c] = act.close[c].map((v, m) => (m < from ? v : fixed))
  }
  return out
}
export const RATES: Record<string, Rates> = {
  ACT: act, BUD26: planRates(12, { EUR: 0.99, BRL: 1.02 }), FC08: planRates(20, {}), FC11: act, BUD27: planRates(23, { EUR: 1.01, GBP: 0.99 }),
}
/** Prior-year rates moved onto the current year, for constant-currency comparisons. */
export const RATES_PY: Rates = (() => {
  const sh = (r: Record<Ccy, number[]>) => Object.fromEntries(Object.entries(r).map(([c, v]) => [c, v.map((x, m) => (m >= 12 ? v[m - 12] : x))])) as Record<Ccy, number[]>
  return { avg: sh(act.avg), close: sh(act.close) }
})()

// ---------- operating profile ----------
interface Prof { rev: number; g: number; mix: [number, number, number]; cogs: [number, number, number]; opex: number; da: number; etr: number; debt: number; cash: number; dso: number; dio: number; dpo: number; capex: number }
/** rev: 2025 revenue in millions of functional currency; percentages are of revenue */
export const PROF: Record<string, Prof> = {
  US: { rev: 1980, g: 0.062, mix: [.66, .22, .12], cogs: [.30, .13, .042], opex: .31, da: .046, etr: .235, debt: 2650, cash: 412, dso: 49, dio: 71, dpo: 52, capex: .047 },
  CA: { rev: 292, g: 0.048, mix: [.74, .20, .06], cogs: [.335, .135, .05], opex: .285, da: .040, etr: .262, debt: 40, cash: 58, dso: 46, dio: 66, dpo: 48, capex: .034 },
  UK: { rev: 366, g: 0.041, mix: [.62, .27, .11], cogs: [.31, .14, .045], opex: .30, da: .043, etr: .25, debt: 95, cash: 71, dso: 52, dio: 68, dpo: 55, capex: .040 },
  DE: { rev: 812, g: 0.035, mix: [.80, .16, .04], cogs: [.345, .16, .046], opex: .27, da: .055, etr: .298, debt: 310, cash: 134, dso: 55, dio: 84, dpo: 50, capex: .060 },
  FR: { rev: 316, g: 0.032, mix: [.72, .22, .06], cogs: [.33, .152, .047], opex: .295, da: .042, etr: .258, debt: 60, cash: 47, dso: 61, dio: 72, dpo: 58, capex: .038 },
  JP: { rev: 77400, g: 0.028, mix: [.78, .17, .05], cogs: [.35, .13, .038], opex: .28, da: .044, etr: .306, debt: 9000, cash: 16200, dso: 63, dio: 77, dpo: 61, capex: .042 },
  SG: { rev: 344, g: 0.081, mix: [.68, .18, .14], cogs: [.32, .105, .055], opex: .265, da: .036, etr: .17, debt: 25, cash: 96, dso: 47, dio: 62, dpo: 49, capex: .036 },
  BR: { rev: 1390, g: 0.095, mix: [.84, .13, .03], cogs: [.38, .125, .068], opex: .245, da: .035, etr: .34, debt: 180, cash: 122, dso: 66, dio: 80, dpo: 57, capex: .035 },
}
const OPEX_MIX: Record<string, number> = { SM_PER: .25, SM_PRG: .115, RD_PER: .20, RD_EXT: .065, GA_PER: .155, GA_PRO: .055, GA_IT: .09, GA_FAC: .07 }
const SEAS = [0.90, 0.93, 1.05, 0.96, 0.98, 1.07, 0.95, 0.92, 1.06, 1.01, 1.03, 1.14]

function trend(e: string, a: string, m: number): number {
  const p = PROF[e], rev = (p.rev * 1e6 / 12) * Math.pow(1 + p.g, m / 12 - .45)
  const s = SEAS[m % 12]
  switch (a) {
    case 'R_PROD': return rev * p.mix[0] * s
    case 'R_SERV': return rev * p.mix[1] * (1 + (s - 1) * .25)
    case 'R_LIC': return rev * p.mix[2] * (1 + (s - 1) * 1.3)
    case 'C_MAT': return rev * p.cogs[0] * s
    case 'C_LAB': return rev * p.cogs[1] * (1 + (s - 1) * .6)
    case 'C_LOG': return rev * p.cogs[2] * s
    case 'DEP': return rev * p.da * .74
    case 'AMO': return rev * p.da * .26
    case 'SM_PRG': return rev * p.opex * OPEX_MIX[a] * (1 + (s - 1) * 1.1)
    default: return rev * p.opex * OPEX_MIX[a]
  }
}
/** What actually happened in 2026 relative to plan, by entity and account. */
const STORY: Record<string, Record<string, number>> = {
  US: { R_PROD: .018, R_SERV: .034, R_LIC: .061, C_MAT: .026, SM_PER: .012, GA_IT: .055 },
  CA: { R_PROD: -.012, R_SERV: .018, C_LOG: .05 },
  UK: { R_PROD: -.021, R_SERV: .026, R_LIC: .03, GA_PRO: .14 },
  DE: { R_PROD: -.071, R_SERV: -.012, C_MAT: -.022, C_LAB: -.006, C_LOG: .034, SM_PRG: -.09, GA_PRO: .11 },
  FR: { R_PROD: -.018, R_SERV: .011, C_LAB: .021 },
  JP: { R_PROD: -.026, R_SERV: .008, C_MAT: .012, RD_EXT: -.06 },
  SG: { R_PROD: .043, R_SERV: .052, R_LIC: .08, C_MAT: .046, C_LOG: .062, SM_PER: .03 },
  BR: { R_PROD: .038, R_SERV: .02, C_MAT: .064, C_LOG: .081, GA_FAC: .03 },
}
const round = (x: number, e: string, plan: boolean) => { const u = plan ? (e === 'JP' ? 1e5 : 1e3) : 1; return Math.round(x / u) * u }

export type Seed = 'ACT' | 'BUD26' | 'FC08' | 'FC11' | 'BUD27'
function value(seed: Seed, e: string, a: string, m: number): number {
  const t = trend(e, a, m), st = STORY[e][a] ?? 0
  const isRev = a[0] === 'R' && a[1] === '_', cost = !isRev
  if (seed === 'ACT') {
    const ramp = m < 12 ? 0 : .45 + .55 * Math.min(1, (m - 11) / 7)
    return round(t * (1 + st * ramp + noise(`a${e}${a}${m}`, a === 'DEP' || a === 'AMO' ? .008 : a.endsWith('PER') ? .014 : .036)), e, false)
  }
  if (seed === 'BUD26') return round(t * (isRev ? 1.007 : a.startsWith('C_') ? 1.002 : .997), e, true)
  if (seed === 'FC08') return round(t * (1 + st * .55), e, true)
  if (seed === 'FC11') return round(t * (1 + st * (m < 24 ? 1 : Math.max(.55, 1 - (m - 23) * .035))), e, true)
  // BUD27: growth ambition with an efficiency programme
  const eff = cost && !a.startsWith('C_') && a !== 'DEP' && a !== 'AMO' ? -.022 : a.startsWith('C_') ? -.006 : 0
  return round(t * (1 + st * .7 + eff + (isRev ? .014 : 0)), e, true)
}
export type Grid = Record<string, Record<string, Float64Array>>
const cache: Partial<Record<Seed, Grid>> = {}
export function seedGrid(seed: Seed): Grid {
  if (cache[seed]) return cache[seed]!
  const g: Grid = {}
  for (const e of ENTITIES) { g[e.id] = {}; for (const a of INPUTS) { const r = new Float64Array(N); for (let m = 0; m < N; m++) r[m] = value(seed, e.id, a, m); g[e.id][a] = r } }
  return (cache[seed] = g)
}

export interface Drivers { dso: number; dio: number; dpo: number; capex: number; intg: number; dDebt: number; div: number; rate: number }
/** Balance-sheet and cash drivers. Amounts in functional currency. */
export function drivers(seed: Seed, e: string, m: number): Drivers {
  const p = PROF[e], a = seed === 'ACT', k = `${e}${m}`
  const drift = m < 12 ? 0 : a || seed.startsWith('FC') ? { DE: 5, BR: 4, US: -1.5 }[e] ?? 1 : 0
  const inv = m < 12 ? 0 : a || seed.startsWith('FC') ? { DE: 7, JP: 3 }[e] ?? 1 : 0
  const cap = trend(e, 'R_PROD', m) / p.mix[0]
  return {
    dso: p.dso + drift + (a ? noise('dso' + k, 2.4) : 0), dio: p.dio + inv + (a ? noise('dio' + k, 2.6) : 0), dpo: p.dpo + (a ? noise('dpo' + k, 2.2) : 0),
    capex: cap * p.capex * (a ? 1 + noise('cx' + k, .3) : 1), intg: cap * p.da * .27,
    dDebt: e === 'US' ? (m === 8 ? -120e6 : m === 20 ? -150e6 : m === 32 ? -100e6 : 0) : e === 'DE' && m === 15 ? 45e6 : e === 'DE' && m === 27 ? -30e6 : 0,
    div: e === 'US' && m % 3 === 2 ? 36e6 + 1.5e6 * Math.floor(m / 12) : 0,
    rate: e === 'JP' ? .014 : e === 'BR' ? .112 : e === 'US' ? .049 : .041,
  }
}
