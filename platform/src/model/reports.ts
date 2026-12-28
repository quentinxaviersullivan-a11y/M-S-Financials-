/** Definitions for saved reports and dashboards. */
import { ACCT, Basis, basisMonths, Ccy, LAST_ACTUAL, RATIOS } from './dims'
import { agg, cube, LIVE, ModelState, resolveVersion } from './engine'

/** A value column reads one series; a difference column compares two earlier columns. */
export interface RCol { id: string; kind: 'value' | 'diff' | 'pct'; label?: string; ver: string; basis: Basis; shift: number; ent: string; a?: string; b?: string }
export interface Report { id: string; name: string; rows: string[]; cols: RCol[]; ent: string; ccy: Ccy | 'CTX'; by: string }
export type WKind = 'kpi' | 'trend' | 'entities' | 'variance' | 'report' | 'pipeline' | 'close' | 'text'
export interface Widget { id: string; kind: WKind; w: 1 | 2 | 3 | 4; acct?: string; ver?: string; report?: string; title?: string; text?: string }
export interface Dash { id: string; name: string; widgets: Widget[]; by: string }

const V = (id: string, ver: string, basis: Basis = 'YTD', shift = 0, ent = 'CTX'): RCol => ({ id, kind: 'value', ver, basis, shift, ent }), D = (id: string, kind: 'diff' | 'pct', a: string, b: string): RCol => ({ id, kind, ver: '', basis: 'YTD', shift: 0, ent: 'CTX', a, b })
export const seedReports = (): Report[] => [
  { id: 'R1', name: 'Board summary', ent: 'CTX', ccy: 'CTX', by: 'priya', rows: ['REV', 'GP', 'GM%', 'OPEX', 'EBITDA', 'EBITDA%', 'NI', 'FCF', 'CASH'], cols: [V('c1', LIVE), V('c2', 'BUD26'), D('c3', 'diff', 'c1', 'c2'), D('c4', 'pct', 'c1', 'c2'), V('c5', LIVE, 'YTD', -12), D('c6', 'pct', 'c1', 'c5')] },
  { id: 'R2', name: 'Regions side by side', ent: 'CTX', ccy: 'CTX', by: 'priya', rows: ['REV', 'COGS', 'GP', 'GM%', 'SM', 'RD', 'GA', 'EBITDA', 'EBITDA%'], cols: ['NA', 'EMEA', 'APAC', 'LATAM', 'GROUP'].map((e, i) => V(`c${i + 1}`, LIVE, 'YTD', 0, e)) },
]
export const seedDashes = (): Dash[] => [
  { id: 'D1', name: 'Monthly business review', by: 'priya', widgets: [{ id: 'w1', kind: 'kpi', w: 1, acct: 'REV' }, { id: 'w2', kind: 'kpi', w: 1, acct: 'EBITDA' }, { id: 'w3', kind: 'kpi', w: 1, acct: 'FCF' }, { id: 'w4', kind: 'kpi', w: 1, acct: 'GM%' }, { id: 'w5', kind: 'trend', w: 2, acct: 'REV' }, { id: 'w6', kind: 'entities', w: 2, acct: 'EBITDA' }, { id: 'w7', kind: 'report', w: 2, report: 'R1' }, { id: 'w8', kind: 'pipeline', w: 1 }, { id: 'w9', kind: 'close', w: 1 }] },
]
export const REPORT_ROWS = ['REV', 'R_PROD', 'R_SERV', 'R_LIC', 'COGS', 'C_MAT', 'C_LAB', 'C_LOG', 'GP', 'GM%', 'OPEX', 'SM', 'SM_PER', 'SM_PRG', 'RD', 'RD_PER', 'RD_EXT', 'GA', 'GA_PER', 'GA_PRO', 'GA_IT', 'GA_FAC', 'EBITDA', 'EBITDA%', 'DA', 'EBIT', 'EBIT%', 'FIN', 'PBT', 'TAX', 'NI', 'NI%', 'CASH', 'AR', 'INV', 'PRE', 'PPE', 'INTG', 'GW', 'TA', 'AP', 'ACC', 'DEF', 'STD', 'LTD', 'TL', 'EQ', 'CFO', 'X_CPX', 'CFI', 'CFF', 'FCF', 'NETC']
export const rowName = (id: string) => RATIOS.find(r => r.id === id)?.name ?? ACCT[id]?.name ?? id
export const isRatio = (id: string) => RATIOS.some(r => r.id === id)
/** NaN where the version, or the calendar, doesn't cover the months asked for. */
export function colValue(s: ModelState, c: RCol, cols: RCol[], row: string, ents: (sel: string) => string[], ccy: Ccy, period: number, depth = 0): number {
  if (c.kind !== 'value') {
    const x = cols.find(q => q.id === c.a), y = cols.find(q => q.id === c.b); if (!x || !y || depth > 4) return NaN
    const p = colValue(s, x, cols, row, ents, ccy, period, depth + 1), q = colValue(s, y, cols, row, ents, ccy, period, depth + 1)
    return c.kind === 'diff' ? p - q : isRatio(row) ? p - q : q ? (p - q) / Math.abs(q) : NaN
  }
  const ms = basisMonths(c.basis, period).map(m => m + c.shift), v = resolveVersion(s, c.ver)
  if (ms.some(m => m < 0 || m > v.to)) return NaN
  return agg(cube(s, c.ver, ents(c.ent), ccy), row, ms)
}
export { LAST_ACTUAL }
