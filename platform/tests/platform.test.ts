import { describe, expect, it, beforeEach } from 'vitest'
import { ACCT, ENTITIES, entity, LAST_ACTUAL, POSTABLE } from '../src/model/dims'
import { cube, entityLocal, Journal, LIVE, resolveVersion } from '../src/model/engine'
import { account, allocate, importLines, mirror, parseCombo, reverseLines, trialBalance, validate } from '../src/model/gl'
import { appraise, backtest, irr, npv, predict } from '../src/model/plans'
import { ALL, Calc, deps, listOf, Model, ModelError, parse, renameListRefs, renameRefs, tree } from '../src/model/modeler'
import { amount, broken, discount, schedule } from '../src/model/crm'
import { colValue } from '../src/model/reports'
import { applySource, decide, Denied, getState, initial, set, verifyAudit } from '../src/store'
import * as A from '../src/actions'

const all = ENTITIES.map(e => e.id), M = LAST_ACTUAL
const as = (me: string) => set({ me })
const line = (acct: string, edr: number, ecr: number, o = {}) => ({ acct, dr: 0, cr: 0, edr, ecr, cc: '000', prod: '000', proj: '0000', ...o })
const draft = (o: Partial<A.JDraft> = {}): A.JDraft => ({ ent: 'US', month: M, desc: 'Test', cat: 'Accrual', src: 'Manual', ccy: 'USD', rateType: 'Corporate', rate: 1, lines: [line('GA_PRO', 1000, 0, { cc: '420' }), line('ACC', 0, 1000)], ...o })
const balanced = () => { for (const e of all) { const c = cube(getState(), LIVE, [e], 'LOCAL'); for (let m = 0; m < 36; m++) { expect(Math.abs(c.TA[m] - c.TL[m] - c.EQ[m])).toBeLessThan(1); if (m) expect(Math.abs(c.CASH[m] - c.CASH[m - 1] - c.NETC[m])).toBeLessThan(1) } expect(Math.abs(trialBalance(c, M).reduce((t, r) => t + r.close, 0))).toBeLessThan(1) } }
beforeEach(() => set({ ...initial(), me: 'marcus' }))
/** Submit as one person and approve as everyone else in the route. */
const approve = (id: string) => { const r = getState().requests.find(x => x.ref === id && x.status === 'Open')!; for (const s of r.steps) { as(s.role === 'cfo' ? 'eleanor' : 'marcus'); decide(r.id, 'Approved', '') } }

describe('journals', () => {
  it('keeps the books balanced and cash tied after a posting to every account', () => {
    const js: Journal[] = POSTABLE.filter(a => a !== 'ACC').flatMap((a, i) => [{ id: `T${i}`, ent: 'DE', month: 20, desc: a, by: 'x', at: '', status: 'Posted' as const, lines: [{ acct: a, dr: 12345 + i, cr: 0 }, { acct: 'ACC', dr: 0, cr: 12345 + i }] }, { id: `U${i}`, ent: 'JP', month: M, desc: a, by: 'x', at: '', status: 'Posted' as const, lines: [{ acct: a, dr: 0, cr: 999 + i }, { acct: 'GA_PRO', dr: 999 + i, cr: 0 }] }])
    set({ journals: js }); balanced()
  })
  it('moves the trial balance by exactly the posted lines', () => {
    const tb = () => Object.fromEntries(trialBalance(cube(getState(), LIVE, ['US'], 'LOCAL'), M).map(r => [r.acct, r.close])), a = tb()
    const id = A.saveJournal(draft(), true); expect(tb()).toEqual(a); approve(id)
    expect(getState().journals.find(j => j.id === id)!.status).toBe('Posted'); const b = tb()
    expect(b.GA_PRO - a.GA_PRO).toBeCloseTo(1000, 0); expect(b.ACC - a.ACC).toBeCloseTo(-1000, 0); balanced()
  })
  it('converts foreign currency without leaving a rounding difference', () => {
    const ls = account([line('GA_PRO', 100.01, 0), line('GA_IT', 100.01, 0), line('GA_FAC', 100.01, 0), line('ACC', 0, 300.03)], 149.3377)
    expect(ls.reduce((t, l) => t + l.dr - l.cr, 0)).toBe(0); expect(ls.every(l => Number.isInteger(l.dr) && Number.isInteger(l.cr))).toBe(true)
  })
  it('refuses unbalanced, closed, unruled and out-of-scope entries', () => {
    const bad = (d: A.JDraft) => expect(() => A.saveJournal(d, true)).toThrow(Denied)
    bad(draft({ lines: [line('GA_PRO', 5, 0, { cc: '420' }), line('ACC', 0, 4)] })); bad(draft({ month: 10 })); bad(draft({ lines: [line('GA_PRO', 5, 0), line('ACC', 0, 5)] })); bad(draft({ control: 7 })); bad(draft({ rate: 0 }))
    as('henrik'); bad(draft()); as('claire'); bad(draft()); expect(getState().journals.length).toBe(4)
  })
  it('books both sides of an intercompany journal and removes them on consolidation', () => {
    const g0 = cube(getState(), LIVE, all, 'USD'), ar = g0.AR[M], ap = g0.AP[M]
    const id = A.saveJournal(draft({ cat: 'Intercompany', lines: [line('AR', 5e6, 0, { ic: 'UK' }), line('GA_IT', 0, 5e6, { cc: '430', ic: 'UK' })] }), true, true), j = getState().journals.find(x => x.id === id)!, k = getState().journals.find(x => x.id === j.icRef)!
    expect(k.ent).toBe('UK'); expect(k.icRef).toBe(id); expect(k.lines.map(l => l.acct)).toEqual(['AP', 'GA_IT']); expect(k.lines.reduce((t, l) => t + l.dr - l.cr, 0)).toBe(0)
    approve(id); as('marcus'); approve(k.id); balanced(); const g = cube(getState(), LIVE, all, 'USD')
    expect(Math.abs(g.AR[M] - ar)).toBeLessThan(2); expect(Math.abs(g.AP[M] - ap)).toBeLessThan(6e4); expect(cube(getState(), LIVE, ['US'], 'USD').AR[M] - cube({ ...getState(), journals: getState().journals.slice(2) }, LIVE, ['US'], 'USD').AR[M]).toBeCloseTo(5e6, 0)
  })
  it('reverses into a later period once', () => {
    const [r] = A.reverseJournal('JE-2611-011', M), j = getState().journals.find(x => x.id === r)!; expect(j.lines).toEqual(reverseLines(getState().journals.find(x => x.id === 'JE-2611-011')!.lines)); expect(() => A.reverseJournal('JE-2611-011', M)).toThrow(/already/)
    const base = cube({ ...getState(), journals: getState().journals.filter(x => !['JE-2611-011', r].includes(x.id)) }, LIVE, ['DE'], 'LOCAL').EBITDA[M]; approve(r); expect(cube(getState(), LIVE, ['DE'], 'LOCAL').EBITDA[M]).toBeCloseTo(base, 0)
  })
  it('holds approved journals for posting when automatic posting is off', () => {
    A.setGL({ autopost: false }, 'x', 'y'); const id = A.saveJournal(draft(), true); approve(id); expect(getState().journals.find(j => j.id === id)!.status).toBe('Approved'); as('marcus'); expect(A.postJournals([id])).toBe(1); expect(getState().journals.find(j => j.id === id)!.status).toBe('Posted')
  })
  it('reads combinations, aliases, headers and quoted amounts', () => {
    const g = getState().gl; expect(parseCombo('1000-420-6320-000-0000-0000', g)).toMatchObject({ acct: 'GA_PRO', cc: '420' }); expect(parseCombo(g.aliases[0].name.toLowerCase(), g)!.acct).toBe(g.aliases[0].acct); expect(parseCombo('9999', g)).toBeNull()
    const r = importLines('Account,Cost centre,Debit,Credit,Description\n6320,420,"1,250.50",,"Fees, audit"\n2110,,,1250.50,x', g); expect(r.bad).toEqual([]); expect(r.lines[0]).toMatchObject({ acct: 'GA_PRO', cc: '420', dr: '1250.5', memo: 'Fees, audit' }); expect(r.lines[1]).toMatchObject({ acct: 'ACC', cr: '1250.5' })
    expect(importLines('6320\t100\n2110\t-100', g).lines[1]).toMatchObject({ cr: '100', dr: '' }); expect(importLines('nonsense\t5', g).bad.length).toBe(1)
  })
  it('allocates to the unit and creates matching pairs', () => {
    expect(allocate(100, [1, 1, 1])).toEqual([33, 33, 34]); expect(allocate(-7, [2, 0, 1]).reduce((a, b) => a + b)).toBe(-7)
    const a = getState().gl.allocs[0], { pool } = A.allocationShares(getState(), a, M), ids = A.runAllocation(a.id, M), js = getState().journals.filter(j => ids.includes(j.id)); expect(js.length).toBe(a.to.length * 2); expect(js.filter(j => j.ent === a.from).reduce((t, j) => t + j.lines[1].cr, 0)).toBe(pool); for (const j of js) expect(validate(j, getState().gl).filter(i => !i.warn)).toEqual([]); expect(() => A.runAllocation(a.id, M)).toThrow(/Already/)
    const t = A.runTemplates(getState().gl.templates.map(x => x.id), M); for (const id of t) expect(validate(getState().journals.find(j => j.id === id)!, getState().gl).filter(i => !i.warn)).toEqual([])
  })
  it('mirrors a mirror back to the start', () => { const j = { ...draft({ lines: account([line('AR', 50, 0, { ic: 'UK' }), line('GA_IT', 0, 50, { cc: '430', ic: 'UK' })], 1) }), id: 'a', by: 'x', at: '', status: 'Draft' } as Journal, b = mirror({ ...mirror(j, 'UK'), id: 'b' }, 'US'); expect(b.lines.map(l => [l.acct, l.dr, l.cr])).toEqual(j.lines.map(l => [l.acct, l.dr, l.cr])) })
})

describe('period close', () => {
  it('closes only when tasks, reconciliations and journals are finished', () => {
    expect(() => A.setPeriod('CA', M, 'Closed')).toThrow(Denied)
    for (const e of ['CA']) {
      for (const a of ['CASH', 'AR', 'INV', 'PRE', 'AP', 'ACC', 'DEF', 'LTD']) {
        as('marcus'); let v = A.rec(getState(), e, a, M); if (v.status === 'Certified') continue
        if (v.open) { expect(() => A.saveRec(v, { status: 'Prepared' }, 'x')).toThrow(/Explain/); A.saveRec(v, { items: [...v.items, { text: 'Timing', amount: v.open }] }, 'x'); v = A.rec(getState(), e, a, M) }
        A.saveRec(v, { status: 'Prepared', by: 'marcus' }, 'x'); v = A.rec(getState(), e, a, M); expect(() => A.saveRec(v, { status: 'Certified' }, 'x')).toThrow(/someone else/); as('eleanor'); A.saveRec(v, { status: 'Certified', reviewer: 'eleanor' }, 'x')
      }
      for (let i = 0; i < 9; i++) for (const t of getState().gl.tasks.filter(t => t.ent === e && !t.auto && !t.done)) { try { A.toggleTask(t.id) } catch (x) { expect(x).toBeInstanceOf(Denied) } }
      expect(A.blockers(getState(), e)).toEqual([]); A.setPeriod(e, M, 'Closed'); as('marcus'); expect(() => A.saveJournal(draft({ ent: e, ccy: 'CAD' }), true)).toThrow(/closed/); expect(() => A.setPeriod(e, M, 'Open')).toThrow(/reason/); A.setPeriod(e, M, 'Open', 'Late invoice'); A.saveJournal(draft({ ent: e, ccy: 'CAD' }), true)
    }
    expect(verifyAudit(getState().audit)).toBeNull()
  })
  it('explains every reconciling difference from its parts', () => { for (const e of all) for (const a of ['CASH', 'AR', 'ACC']) { const v = A.rec(getState(), e, a, M); expect(v.gl).toBe(v.sub + v.journals + v.items.reduce((t, i) => t + i.amount, 0) + v.open) } })
})

describe('model builder', () => {
  const E = { gl: () => 100, fx: () => 2, lastActual: 22 }
  const md = (f: Record<string, string | undefined>, cells = {}): Model => ({ source: 'X', links: [], cells, lists: [{ id: 'P', name: 'Products', items: [{ id: 'g', name: 'Group' }, { id: 'a', name: 'A one', parent: 'g' }, { id: 'b', name: 'B', parent: 'g' }] }], modules: [{ id: 'm', name: 'Mod', dims: ['P'], time: true, lines: Object.entries(f).map(([name, formula]) => ({ id: name, name, fmt: 'number', summary: name.startsWith('r') ? 'formula' : 'sum', formula })) }, { id: 'n', name: 'Flat one', dims: [], time: false, lines: [{ id: 'k', name: 'K', fmt: 'number', summary: 'sum' }] }] })
  const v = (m: Model, l: string, c = 'a', t: any = 24) => new Calc(m, E).value(m.modules[0], m.modules[0].lines.find(x => x.id === l)!, [c], t)
  it('follows precedence, comparisons, IF and functions', () => {
    const t = (f: string) => v(md({ x: f }), 'x')
    for (const [f, r] of [['1 + 2 * 3', 7], ['(1 + 2) * 3', 9], ['-2 ^ 2', -4], ['2 ^ 3 ^ 2', 512], ['10%', .1], ['7 / 0', 0], ['DIVIDE(1, 0, 9)', 9], ['IF 1 > 2 OR 3 = 3 THEN 5 ELSE 6', 5], ['ROUND(2.567, 1)', 2.6], ['MONTH() + YEAR()', 2028], ['ISFORECAST()', 1], ['FX() * GL("4010")', 200], ['IF ITEM(Products) = "A one" THEN 1 ELSE 0', 1], ['IF PARENT(Products) = "Group" THEN 1 ELSE 0', 1], ['MAX(1, MIN(5, 3))', 3]] as [string, number][]) expect(t(f), f).toBeCloseTo(r, 9)
  })
  it('totals, shifts time and reads across modules', () => {
    const cells: Record<string, number> = { 'k|-': 10 }; for (let m = 12; m < 36; m++) { cells[`i|a|${m}`] = m; cells[`i|b|${m}`] = 1 }
    const m = md({ i: undefined, x: "i * 'Flat one'.K", c: 'CUMULATE(i)', y: 'YEARTODATE(i)', l: 'LAG(i, 3)', p: 'PREVIOUS(i) + i[Products: "B"]', r: 'DIVIDE(x, i)', a: 'MOVINGAVERAGE(i, 3)' }, cells)
    expect(v(m, 'x')).toBe(240); expect(v(m, 'i', 'g')).toBe(25); expect(v(m, 'i', ALL, 'Y2026')).toBe(12 + 210); expect(v(m, 'c', 'a', 13)).toBe(25); expect(v(m, 'y')).toBe(24); expect(v(m, 'l')).toBe(21); expect(v(m, 'l', 'a', 13)).toBe(0); expect(v(m, 'p')).toBe(24); expect(v(m, 'r', 'g', 'Y2027')).toBe(10); expect(v(m, 'a')).toBe(23)
  })
  it('reports syntax, name and circular errors with a position', () => {
    const e = (f: string) => { try { deps(md({ x: f, z: '1' }), md({ x: f, z: '1' }).modules[0], f); return null } catch (x) { return x as ModelError } }
    expect(e('1 +')!.message).toMatch(/incomplete/); expect(e('z * nope')!.pos).toBe(4); expect(e('FOO(1)')!.message).toMatch(/isn’t a function/); expect(e('LAG(z)')!.message).toMatch(/Use it as/); expect(e("'Flat one'.Q")!.message).toMatch(/no line item/); expect(e('z z')!.pos).toBe(2); expect(() => parse('"open')).toThrow(/quotation/)
    const m = md({ x: 'y + 1', y: 'x' }); expect(new Calc(m, E).problem(m.modules[0], m.modules[0].lines[0])!.message).toMatch(/Circular reference: .*x.*y/); expect(v(m, 'x')).toBeNaN()
  })
  it('allows a roll-forward that reads its own previous month', () => { const m = md({ o: 'PREVIOUS(c)', c: 'o + 5' }); expect(v(m, 'c', 'a', 14)).toBe(15) })
  it('keeps formulas working through renames', () => {
    const m = md({ z: undefined, x: "z + Mod.z + 'Flat one'.K", y: 'IF ITEM(Products) = "B" THEN z[Products: "B"] ELSE 0' })
    const r = renameRefs(m, { mod: m.modules[0], line: m.modules[0].lines[0] }, 'New name'); expect(r[0].lines[1].formula).toBe("'New name' + Mod.'New name' + 'Flat one'.K"); expect(renameRefs(m, { mod: m.modules[1] }, 'Flat')[0].lines[1].formula).toBe('z + Mod.z + Flat.K')
    expect(renameListRefs(m, 'B', 'Bee', true)[0].lines[2].formula).toBe('IF ITEM(Products) = "Bee" THEN z[Products: "Bee"] ELSE 0'); expect(renameListRefs(m, 'Products', 'Goods sold', false)[0].lines[2].formula).toBe("IF ITEM('Goods sold') = \"B\" THEN z['Goods sold': \"B\"] ELSE 0")
  })
  it('calculates the starting model and publishes it without counting twice', () => {
    const s = getState(), c = new Calc(s.model, A.modelEnv(s)); for (const m of s.model.modules) for (const l of m.lines) expect(c.problem(m, l), l.name).toBeNull()
    const cut = s.model.modules.find(m => m.id === 'M4')!; for (const e of ENTITIES) { const u = c.value(cut, cut.lines.find(l => l.id === 'cut')!, [e.id], 'Y2027'); expect(u).toBeGreaterThan(.5); expect(u).toBeLessThan(1.1) }
    const { d, rows } = A.modelDeltas(s, c, 'FC11'); expect(Math.abs(rows[1].usd / rows[1].base - 1)).toBeLessThan(.25); const before = cube(s, 'FC11', ['US'], 'LOCAL').R_PROD[30]
    applySource('FC11', 'model', 'model', d); const one = cube(getState(), 'FC11', ['US'], 'LOCAL').R_PROD[30]; expect(one - before).toBeCloseTo(d['US|R_PROD|30'], -1); expect(applySource('FC11', 'model', 'model', d)).toBe(0); expect(cube(getState(), 'FC11', ['US'], 'LOCAL').R_PROD[30]).toBe(one); applySource('FC11', 'model', 'model', {}); expect(cube(getState(), 'FC11', ['US'], 'LOCAL').R_PROD[30]).toBe(before)
    expect(tree(listOf(s.model, 'ENT')).length).toBe(12)
  })
})

describe('plans', () => {
  it('values projects', () => { expect(npv(.1, [-100, 110])).toBeCloseTo(0, 9); expect(irr([-100, 60, 60])).toBeCloseTo(.13066, 4); expect(irr([1, 2])).toBeNaN(); expect(appraise({ cost: 100, benefit: 40, growth: 0, life: 5 } as any, 8).payback).toBeCloseTo(2.5, 9) })
  it('predicts a trend with seasons', () => { const y = Array.from({ length: 35 }, (_, i) => (100 + 2 * i) * [1, 1.2, .8, 1][i % 4]), p = predict(y.slice(0, 23), 12, 'seasonal'); p.forEach((x, i) => expect(Math.abs(x / y[23 + i] - 1)).toBeLessThan(.05)); expect(backtest(Array(20).fill(5), 'trend')).toBeCloseTo(0, 9) })
  it('adds people and projects to a version and keeps it balanced', () => {
    const s = getState(), a = entityLocal(s, resolveVersion(s, 'FC11'), 'DE'), { d, c } = A.capitalDeltas(s.projects); applySource('FC11', 'capital', 'capital', d, c); applySource('FC11', 'people', 'people', A.personnelDeltas(s.positions, 3)); const n = getState(), b = entityLocal(n, resolveVersion(n, 'FC11'), 'DE')
    const y = (x: any, k: string) => { let t = 0; for (let m = 24; m < 36; m++) t += x[k][m]; return t }; expect(y(b, 'X_CPX') - y(a, 'X_CPX')).toBeCloseTo(-18400000, 0); expect(y(b, 'DEP') - y(a, 'DEP')).toBeCloseTo(Math.round(18400000 / 120) * 6, 0); for (let m = 0; m < 36; m++) expect(Math.abs(b.TA[m] - b.TL[m] - b.EQ[m])).toBeLessThan(1)
    applySource('FC11', 'capital', 'capital', {}, {}); applySource('FC11', 'people', 'people', {}); const z = getState(); expect(Array.from(entityLocal(z, resolveVersion(z, 'FC11'), 'DE').CASH)).toEqual(Array.from(a.CASH))
  })
})

describe('customers', () => {
  it('spreads each deal exactly and never loses revenue', () => { for (const o of getState().crm.opps) expect(Object.values(schedule(o)).reduce((a, b) => a + b, 0)).toBeCloseTo(amount(o), 2) })
  it('enforces stage rules, runs automation and gates large discounts', () => {
    const c = () => getState().crm, o = (id: string) => c().opps.find(x => x.id === id)!; as('priya')
    expect(() => A.moveStage('o1', 'won')).toThrow(/purchase order/); expect(() => A.moveStage('o1', 'lost')).toThrow(/why the deal/i); A.saveOpp({ ...o('o1'), custom: { ...o('o1').custom, po: 'PO-1' } }); const n = c().tasks.length; expect(A.moveStage('o1', 'won')).toEqual(['Handover after a win']); expect(c().tasks.length).toBe(n + 1); expect(o('o1')).toMatchObject({ prob: 100, cat: 'Closed' })
    A.saveOpp({ ...o('o7'), custom: { po: 'P' } }); expect(discount(o('o7'))).toBeLessThanOrEqual(c().discountLimit); expect(broken(c(), o('o7'), 'won')).toEqual([])
    A.saveOpp({ ...o('o7'), lines: o('o7').lines.map(l => ({ ...l, disc: 25 })) }); expect(broken(c(), o('o7'), 'won')[0]).toMatch(/needs approval/); A.requestDiscount('o7'); const r = getState().requests[0]; expect(r.rate).toBeCloseTo(discount(o('o7')), 9); const asked = o('o7')
    A.saveOpp({ ...asked, lines: asked.lines.map(l => ({ ...l, disc: 40 })) }); as('marcus'); decide(r.id, 'Approved', ''); expect(broken(c(), o('o7'), 'won')[0]).toMatch(/needs approval/); A.saveOpp({ ...o('o7'), lines: asked.lines }); expect(broken(c(), o('o7'), 'won')).toEqual([])
    as('claire'); expect(() => A.moveStage('o2', 'nego')).toThrow(Denied)
  })
  it('converts a lead into linked records', () => { const id = A.convertLead('d3', 'Tarn platform', 1e5), c = getState().crm, o = c.opps.find(x => x.id === id)!; expect(c.accounts.find(a => a.id === o.acc)!.name).toBe('Tarn Logistics'); expect(c.contacts.some(x => x.id === o.contacts[0])).toBe(true); expect(() => A.convertLead('d3', 'x', 1)).toThrow(/already/) })
})

describe('reports', () => {
  it('matches the statements and handles missing periods', () => {
    const s = getState(), r = s.reports[0], v = (row: string, i: number, p = M) => colValue(s, r.cols[i], r.cols, row, () => all, 'USD', p), c = cube(s, LIVE, all, 'USD'); let t = 0; for (let m = 12; m <= M; m++) t += c.REV[m]
    expect(v('REV', 0)).toBeCloseTo(t, 0); expect(v('REV', 2)).toBeCloseTo(v('REV', 0) - v('REV', 1), 3); expect(v('REV', 3)).toBeCloseTo(v('REV', 0) / v('REV', 1) - 1, 9); expect(v('CASH', 0)).toBe(c.CASH[M]); expect(v('REV', 4, 5)).toBeNaN(); expect(ACCT.REV).toBeTruthy(); expect(entity('US').ccy).toBe('USD')
  })
})
