import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { ACCOUNTS, ENTITIES, INPUTS, LAST_ACTUAL, N, yearMonths } from '../src/model/dims'
import { agg, cube, cmpValue, comparison, entityLocal, leverage, LIVE, ModelState, resolveVersion, zeroLevers } from '../src/model/engine'
import { seedVersions } from '../src/model/start'
import { cellTxns, journalTxns } from '../src/model/ledger'
import { seedGrid } from '../src/model/seed'
import { parseEntry, spread } from '../src/lib/calc'
import { csv, xlsx } from '../src/lib/export'
import { num } from '../src/lib/format'
import { sha256 } from '../src/lib/sha256'

const all = ENTITIES.map(e => e.id)
const S = (o: Partial<ModelState> = {}): ModelState => ({ versions: seedVersions(), edits: {}, journals: [], currentFc: 'FC11', ...o })
const near = (a: number, b: number, tol = 1) => expect(Math.abs(a - b)).toBeLessThan(tol)

describe('engine', () => {
  const s = S()
  it('balances every entity in its own currency, every month, every version, without a plug', () => {
    for (const v of [LIVE, ...s.versions.map(v => v.id)]) for (const e of all) {
      const c = entityLocal(s, resolveVersion(s, v), e)
      for (let m = 0; m < N; m++) { expect(c.CTA[m]).toBe(0); near(c.TA[m], c.TLE[m], Math.abs(c.TA[m]) * 1e-9 + 1) }
    }
  })
  it('ties cash flow to the movement in consolidated cash', () => {
    for (const ccy of ['USD', 'EUR', 'GBP'] as const) {
      const c = cube(s, LIVE, all, ccy)
      for (let m = 0; m < N; m++) near(c.NETC[m], c.CASH[m] - (m ? c.CASH[m - 1] : c._OPEN[0]))
    }
  })
  it('has no translation reserve for a US dollar entity reported in dollars', () => {
    const c = cube(s, LIVE, ['US'], 'USD'); for (let m = 0; m < N; m++) near(c.CTA[m], 0)
  })
  it('sums entities to the group for every line', () => {
    const g = cube(s, LIVE, all, 'USD'), parts = all.map(e => cube(s, LIVE, [e], 'USD'))
    for (const a of ACCOUNTS) near(g[a.id][20], parts.reduce((t, p) => t + p[a.id][20], 0))
  })
  it('produces a plausible group', () => {
    const c = cube(s, LIVE, all, 'USD'), y = yearMonths(2026), r = agg(c, 'REV', y)
    console.log('FY26', ['REV', 'GP', 'EBITDA', 'EBIT', 'FIN', 'TAX', 'NI', 'CFO', 'CFI', 'CFF', 'X_FX', 'FCF', 'CASH', 'TA', 'EQ', 'CTA', 'LTD'].map(a => `${a} ${(agg(c, a, y) / 1e6).toFixed(0)}`).join(' | '), 'lev', leverage(c, 22).ratio.toFixed(2))
    const b = comparison(s, 'BUD', 2026)!; console.log('BUD', ['REV', 'EBITDA', 'NI', 'FCF'].map(a => `${a} ${(cmpValue(s, b, all, 'USD', a, y) / 1e6).toFixed(0)}`).join(' | '))
    console.log('cash by entity (local m)', all.map(e => `${e} ${(entityLocal(s, resolveVersion(s, LIVE), e).CASH[22] / 1e6).toFixed(0)}`).join(' '))
    expect(r).toBeGreaterThan(4e9); const mg = agg(c, 'EBITDA%', y); expect(mg).toBeGreaterThan(.12); expect(mg).toBeLessThan(.3)
    for (const e of all) { const l = cube(s, LIVE, [e], 'USD'); for (let m = 0; m < N; m++) expect(l.CASH[m]).toBeGreaterThan(0) }
  })
  it('flows an edit through all three statements', () => {
    const base = cube(s, 'FC11', ['US'], 'USD'), v = base.R_PROD[25]
    const t = S({ edits: { FC11: { 'US|R_PROD|25': v + 1e6 } } }), c = cube(t, 'FC11', ['US'], 'USD')
    near(c.REV[25] - base.REV[25], 1e6); near(c.EBITDA[25] - base.EBITDA[25], 1e6); near(c.NI[25] - base.NI[25], 1e6 * (1 - .235))
    expect(c.AR[25]).toBeGreaterThan(base.AR[25]); near(c.TA[25], c.TLE[25])
    expect(cube(t, LIVE, ['US'], 'USD').REV[25]).toBe(c.REV[25])
  })
  it('posts an accrual without moving cash', () => {
    const j = { id: 'J1', ent: 'DE', month: LAST_ACTUAL, desc: '', status: 'Posted' as const, by: '', at: '', lines: [{ acct: 'GA_PRO', dr: 5e5, cr: 0 }, { acct: 'ACC', dr: 0, cr: 5e5 }] }
    const a = cube(S(), LIVE, ['DE'], 'LOCAL'), b = cube(S({ journals: [j] }), LIVE, ['DE'], 'LOCAL')
    near(a.EBITDA[22] - b.EBITDA[22], 5e5); near(b.ACC[22] - a.ACC[22], 5e5); near(a.CASH[22], b.CASH[22]); near(b.TA[22], b.TLE[22])
    expect(cube(S({ journals: [{ ...j, status: 'Pending' }] }), LIVE, ['DE'], 'LOCAL').EBITDA[22]).toBe(a.EBITDA[22])
    expect(journalTxns([j], 'DE', 'GA_PRO', 22)[0].amount).toBe(5e5)
  })
  it('applies scenario levers only from their start, and still balances', () => {
    const l = { ...zeroLevers(24), price: 2, dso: 10, fx: { EUR: -10 }, rateBps: 100, vol: { NA: 0, EMEA: -10, APAC: 0, LATAM: 0 } }
    const a = cube(s, LIVE, all, 'USD'), b = cube(s, LIVE, all, 'USD', 'own', l)
    near(a.REV[23], b.REV[23]); expect(cube(s, LIVE, ['DE'], 'USD', 'own', l).EBITDA[26]).toBeLessThan(cube(s, LIVE, ['DE'], 'USD').EBITDA[26])
    for (let m = 0; m < N; m++) near(b.TA[m], b.TLE[m], 5)
    const us = cube(s, LIVE, ['US'], 'USD', 'own', l), u0 = cube(s, LIVE, ['US'], 'USD'); near(us.REV[26] / u0.REV[26], 1.02, 1e-9)
  })
  it('returns not available outside a version’s horizon', () => {
    expect(cmpValue(s, comparison(s, 'BUD26', 2026), all, 'USD', 'REV', [24])).toBeNaN()
    expect(cmpValue(s, comparison(s, 'PY', 2025), all, 'USD', 'REV', [3])).toBeNaN()
  })
})
describe('ledger', () => {
  it('sums to the balance exactly', () => { for (const e of all) for (const a of INPUTS) for (const m of [0, 13, 22]) expect(cellTxns(e, a, m).reduce((t, x) => t + x.amount, 0)).toBe(seedGrid('ACT')[e][a][m]) })
})
describe('entry and output', () => {
  it('parses cell entry', () => {
    expect(parseEntry('1,250', 0, 1000)).toBe(1250000); expect(parseEntry('1.2m', 0, 1000)).toBe(1200000); expect(parseEntry('+5%', 200)).toBeCloseTo(210)
    expect(parseEntry('(500)', 0)).toBe(-500); expect(parseEntry('=100*1.5+20', 0, 1000)).toBe(170000); expect(parseEntry('=(2+3)*4', 0)).toBe(20); expect(parseEntry('=1m+5', 0, 1000)).toBe(1005000)
    expect(parseEntry('*1.1', 100)).toBeCloseTo(110); expect(parseEntry('alert(1)', 0)).toBeNull(); expect(parseEntry('=1/0', 0)).toBeNull(); expect(parseEntry('-20', 0)).toBe(-20)
  })
  it('spreads exactly', () => { expect(spread([1, 1, 1], 100).reduce((a, b) => a + b)).toBe(100); expect(spread([0, 0], 5)).toEqual([3, 2]) })
  it('formats accounting numbers', () => { expect(num(-1234.56)).toBe('(1,234.6)'); expect(num(0)).toBe('–'); expect(num(-0.01)).toBe('–'); expect(num(NaN)).toBe('n/a') })
  it('neutralises formulas in CSV text', () => { expect(csv({ name: 'x', head: ['a'], rows: [['=HYPERLINK("x")']] })).toContain(`"'=HYPERLINK`) })
  it('matches a reference SHA-256', () => { for (const t of ['', 'abc', 'é'.repeat(80), 'x'.repeat(55), 'x'.repeat(64)]) expect(sha256(t)).toBe(createHash('sha256').update(t).digest('hex')) })
  it('writes a zip container', () => { const b = xlsx([{ name: 'A', head: ['h'], rows: [[1]] }]); expect([b[0], b[1]]).toEqual([0x50, 0x4b]) })
})
