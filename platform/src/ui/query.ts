import { ACCT, Basis, basisLabel, basisMonths, Ccy, LAST_ACTUAL, monthLabel, yearOf } from '../model/dims'
import { agg, comparison, cmpValue, cube, Cube, LIVE, Series } from '../model/engine'
import { money, SCALE, big } from '../lib/format'
import { State, useS, visible } from '../store'

export interface Q { s: State; ents: string[]; ent: string; months: number[]; basis: Basis; period: number; ccy: Ccy; live: Cube; cmp: Series | null; cmpLabel: string; label: string; unit: string; val: (a: string) => number; base: (a: string) => number; py: (a: string) => number }
export function query(s: State, ent = s.ctx.ent): Q {
  const { period, basis, ccy, cmp: cid, scale } = s.ctx, ents = visible(s, ent), months = basisMonths(basis, period), live = cube(s, LIVE, ents, ccy)
  const cmp = comparison(s, cid, yearOf(period)), pys = comparison(s, 'PY', yearOf(period))
  return { s, ents, ent, months, basis, period, ccy, live, cmp, cmpLabel: cmp?.label ?? `Budget ${yearOf(period)}`, label: basisLabel(basis, period) + (months[months.length - 1] > LAST_ACTUAL ? (months[0] > LAST_ACTUAL ? ' forecast' : ' incl. forecast') : ''),
    unit: `${ccy} ${SCALE[scale].label}`, val: a => agg(live, a, months), base: a => cmpValue(s, cmp, ents, ccy, a, months), py: a => cmpValue(s, pys, ents, ccy, a, months) }
}
export const useQ = () => query(useS())
/** Favourable is positive, whichever way the account runs. */
export const favour = (a: string, act: number, base: number) => (act - base) * (ACCT[a]?.sign || 1)
export const fmtS = (s: State) => (v: number) => money(v, s.ctx.scale)
export const fmtBig = (c: Ccy) => (v: number) => big(v, c)
export const axisM = (v: number) => { const a = Math.abs(v), t = a >= 1e9 ? (a / 1e9).toLocaleString('en-US', { maximumFractionDigits: 2 }) + 'B' : a >= 1e6 ? (a / 1e6).toLocaleString('en-US', { maximumFractionDigits: a < 1e7 ? 1 : 0 }) + 'M' : a >= 1e3 ? Math.round(a / 1e3) + 'K' : String(Math.round(a)); return v < 0 ? `(${t})` : t }
export const monthsTitle = (m: number[]) => (m.length === 1 ? monthLabel(m[0]) : `${monthLabel(m[0])} to ${monthLabel(m[m.length - 1])}`)
