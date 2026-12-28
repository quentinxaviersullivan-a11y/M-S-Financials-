/**
 * Multidimensional modelling engine.
 *
 * A model is a set of lists (dimensions with parents) and modules. A module holds line items over
 * some lists and, usually, months. Line items are inputs or formulas. References between modules
 * resolve by dimension: a list the source lacks is ignored, and a list the target lacks is totalled.
 */
import { MON } from './dims'

export interface Item { id: string; name: string; parent?: string }
export interface List { id: string; name: string; items: Item[]; system?: boolean }
export type LFmt = 'number' | 'decimal' | 'pct' | 'ccy'
export type Summary = 'sum' | 'avg' | 'last' | 'formula' | 'none'
export interface LineItem { id: string; name: string; fmt: LFmt; formula?: string; summary: Summary; note?: string }
export interface Module { id: string; name: string; dims: string[]; time: boolean; lines: LineItem[]; note?: string }
export interface Publish { id: string; mod: string; line: string; acct: string; ent: string }
export interface Model { lists: List[]; modules: Module[]; cells: Record<string, number>; source: string; links: Publish[] }

export const T0 = 12, T1 = 35 // Jan 2026 to Dec 2027
export type T = number | 'Y2026' | 'Y2027'
export const ALL = '*'
export interface Env { gl: (code: string, ent: string, m: number) => number; fx: (ent: string, m: number) => number; lastActual: number }

export class ModelError extends Error { constructor(m: string, public pos = 0) { super(m) } }

// ---------- formula language ----------
type Tok = { t: 'num' | 'str' | 'name' | 'op' | 'end'; v: string; p: number; q?: boolean }
export function lex(s: string): Tok[] {
  const out: Tok[] = []; let i = 0
  while (i < s.length) {
    const c = s[i], p = i
    if (/\s/.test(c)) { i++; continue }
    if (c === '"' || c === "'") { const e = s.indexOf(c, i + 1); if (e < 0) throw new ModelError('A quotation mark is missing.', p); out.push({ t: c === '"' ? 'str' : 'name', v: s.slice(i + 1, e), p, q: true }); i = e + 1; continue }
    const n = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i)); if (n) { out.push({ t: 'num', v: n[0], p }); i += n[0].length; continue }
    const w = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(i)); if (w) { out.push({ t: 'name', v: w[0], p }); i += w[0].length; continue }
    const o = /^(<>|<=|>=|[-+*/^(),.<>=%[\]:])/.exec(s.slice(i)); if (!o) throw new ModelError(`“${c}” isn’t allowed here.`, p)
    out.push({ t: 'op', v: o[0], p }); i += o[0].length
  }
  out.push({ t: 'end', v: '', p: s.length }); return out
}
export type Ast = { k: 'num'; v: number } | { k: 'str'; v: string } | { k: 'ref'; mod?: string; line: string; pick: [string, string][]; p: number } | { k: 'fn'; n: string; a: Ast[]; p: number } | { k: 'bin'; o: string; a: Ast; b: Ast } | { k: 'neg'; a: Ast } | { k: 'if'; c: Ast; a: Ast; b: Ast }
/** name: [fewest arguments, most arguments, usage, what it does] */
export const FUNCS: Record<string, [number, number, string, string]> = {
  MIN: [2, 9, 'MIN(a, b)', 'Smallest value'], MAX: [2, 9, 'MAX(a, b)', 'Largest value'], ABS: [1, 1, 'ABS(x)', 'Size without the sign'], ROUND: [1, 2, 'ROUND(x, digits)', 'Round to a number of decimals'],
  DIVIDE: [2, 3, 'DIVIDE(a, b, otherwise)', 'Division that returns 0, or your value, when b is 0'],
  PREVIOUS: [1, 1, 'PREVIOUS(x)', 'Value in the month before'], NEXT: [1, 1, 'NEXT(x)', 'Value in the month after'], LAG: [2, 3, 'LAG(x, months, otherwise)', 'Value some months earlier'], LEAD: [2, 3, 'LEAD(x, months, otherwise)', 'Value some months later'],
  CUMULATE: [1, 1, 'CUMULATE(x)', 'Running total from January 2026'], YEARTODATE: [1, 1, 'YEARTODATE(x)', 'Running total from January'], MOVINGSUM: [2, 2, 'MOVINGSUM(x, months)', 'Total of the latest months'], MOVINGAVERAGE: [2, 2, 'MOVINGAVERAGE(x, months)', 'Average of the latest months'],
  GL: [1, 1, 'GL("4010")', 'Account from the source version, in US dollars, by entity'], FX: [0, 0, 'FX()', 'US dollars per unit of the entity’s currency'],
  MONTH: [0, 0, 'MONTH()', 'Month number, 1 to 12'], YEAR: [0, 0, 'YEAR()', 'Calendar year'], ISFORECAST: [0, 0, 'ISFORECAST()', '1 after the last month of actuals, otherwise 0'],
  ITEM: [1, 1, 'ITEM(Products) = "Sensing"', 'Name of the current list item'], PARENT: [1, 1, 'PARENT(Entities) = "EMEA"', 'Name of the current item’s parent'],
}
const cacheP = new Map<string, Ast>()
export function parse(src: string): Ast {
  const hit = cacheP.get(src); if (hit) return hit
  const ts = lex(src); let i = 0
  const is = (v: string) => ts[i].t === 'op' && ts[i].v === v, kw = (v: string) => ts[i].t === 'name' && !ts[i].q && ts[i].v.toUpperCase() === v
  const eat = (v: string) => { if (!is(v)) throw new ModelError(ts[i].t === 'end' ? `The formula ends where “${v}” was expected.` : `Expected “${v}” before “${ts[i].v}”.`, ts[i].p); i++ }
  const word = (v: string) => { if (!kw(v)) throw new ModelError(`IF needs ${v}.`, ts[i].p); i++ }
  const expr = (): Ast => {
    if (kw('IF')) { i++; const c = expr(); word('THEN'); const a = expr(); word('ELSE'); return { k: 'if', c, a, b: expr() } }
    let a = and(); while (kw('OR')) { i++; a = { k: 'bin', o: 'or', a, b: and() } } return a
  }
  const and = (): Ast => { let a = cmp(); while (kw('AND')) { i++; a = { k: 'bin', o: 'and', a, b: cmp() } } return a }
  const cmp = (): Ast => { const a = add(); for (const o of ['<>', '<=', '>=', '<', '>', '=']) if (is(o)) { i++; return { k: 'bin', o, a, b: add() } } return a }
  const add = (): Ast => { let a = mul(); while (is('+') || is('-')) { const o = ts[i++].v; a = { k: 'bin', o, a, b: mul() } } return a }
  const mul = (): Ast => { let a = un(); while (is('*') || is('/')) { const o = ts[i++].v; a = { k: 'bin', o, a, b: un() } } return a }
  const un = (): Ast => { if (is('-')) { i++; return { k: 'neg', a: un() } } if (is('+')) { i++; return un() } const a = prim(); if (is('^')) { i++; return { k: 'bin', o: '^', a, b: un() } } return a }
  const prim = (): Ast => {
    const t = ts[i]
    if (t.t === 'num') { i++; if (is('%')) { i++; return { k: 'num', v: +t.v / 100 } } return { k: 'num', v: +t.v } }
    if (t.t === 'str') { i++; return { k: 'str', v: t.v } }
    if (is('(')) { i++; const a = expr(); eat(')'); return a }
    if (t.t !== 'name') throw new ModelError(t.t === 'end' ? 'The formula is incomplete.' : `A value was expected before “${t.v}”.`, t.p)
    i++
    if (is('(') && !t.q) {
      const n = t.v.toUpperCase(), f = FUNCS[n]; if (!f) throw new ModelError(`${t.v} isn’t a function.`, t.p)
      i++; const a: Ast[] = []
      if (!is(')')) for (;;) { a.push(expr()); if (is(',')) i++; else break }
      eat(')'); if (a.length < f[0] || a.length > f[1]) throw new ModelError(`Use it as ${f[2]}.`, t.p)
      return { k: 'fn', n, a, p: t.p }
    }
    let mod: string | undefined, line = t.v
    if (is('.')) { i++; if (ts[i].t !== 'name') throw new ModelError('Name a line item after the full stop.', ts[i].p); mod = t.v; line = ts[i++].v }
    const pick: [string, string][] = []
    if (is('[')) { i++; for (;;) { const l = ts[i]; if (l.t !== 'name') throw new ModelError('Name a list inside the brackets.', l.p); i++; eat(':'); const v = ts[i]; if (v.t !== 'str') throw new ModelError('Put the item in double quotation marks.', v.p); i++; pick.push([l.v, v.v]); if (is(',')) i++; else break } eat(']') }
    return { k: 'ref', mod, line, pick, p: t.p }
  }
  const a = expr(); if (ts[i].t !== 'end') throw new ModelError(`“${ts[i].v}” wasn’t expected here.`, ts[i].p)
  cacheP.set(src, a); return a
}

// ---------- structure ----------
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
export const listOf = (md: Model, id: string) => md.lists.find(l => l.id === id)!
export const kids = (l: List, id: string) => l.items.filter(x => (id === ALL ? !x.parent || !l.items.some(y => y.id === x.parent) : x.parent === id))
export const isLeaf = (l: List, id: string) => id !== ALL && !l.items.some(x => x.parent === id)
export const leaves = (l: List, id = ALL): string[] => (isLeaf(l, id) ? [id] : kids(l, id).flatMap(k => leaves(l, k.id)))
/** Items in display order: children before nothing, parents above their children, with depth. */
export const tree = (l: List, id = ALL, d = 0): { id: string; name: string; d: number }[] => kids(l, id).flatMap(k => [{ id: k.id, name: k.name, d }, ...tree(l, k.id, d + 1)])
export const cellKey = (line: string, coords: string[], t: T | '-') => [line, ...coords, t].join('|')
const tMonths = (t: T): number[] => (typeof t === 'number' ? [t] : Array.from({ length: 12 }, (_, i) => (t === 'Y2026' ? 12 : 24) + i))
export const tLabel = (t: T) => (typeof t === 'number' ? `${MON[t % 12]} ${2025 + Math.floor(t / 12)}` : `FY ${t.slice(1)}`)

function refs(a: Ast, f: (r: Extract<Ast, { k: 'ref' }>) => void) {
  if (a.k === 'ref') f(a); else if (a.k === 'fn') { if (a.n !== 'ITEM' && a.n !== 'PARENT') a.a.forEach(x => refs(x, f)) } else if (a.k === 'bin') { refs(a.a, f); refs(a.b, f) } else if (a.k === 'neg') refs(a.a, f); else if (a.k === 'if') { refs(a.c, f); refs(a.a, f); refs(a.b, f) }
}
function resolve(md: Model, m: Module, r: Extract<Ast, { k: 'ref' }>): [Module, LineItem] {
  const mod = r.mod === undefined ? m : md.modules.find(x => same(x.name, r.mod!)); if (!mod) throw new ModelError(`There’s no module named ${r.mod}.`, r.p)
  const line = mod.lines.find(l => same(l.name, r.line)); if (!line) throw new ModelError(`${mod.name} has no line item named ${r.line}.`, r.p)
  for (const [ln, it] of r.pick) { const l = md.lists.find(x => same(x.name, ln)); if (!l) throw new ModelError(`There’s no list named ${ln}.`, r.p); if (!l.items.some(x => same(x.name, it))) throw new ModelError(`${l.name} has no item named ${it}.`, r.p); if (!mod.dims.includes(l.id)) throw new ModelError(`${mod.name} doesn’t use ${l.name}.`, r.p) }
  return [mod, line]
}
/** Line items a formula reads. Throws a ModelError if it can't be understood. */
export function deps(md: Model, m: Module, formula: string): { mod: Module; line: LineItem }[] {
  const out: { mod: Module; line: LineItem }[] = [], ast = parse(formula)
  refs(ast, r => { const [mod, line] = resolve(md, m, r); if (!out.some(o => o.line === line)) out.push({ mod, line }) })
  const lists = (a: Ast): void => { if (a.k === 'fn') { if (a.n === 'ITEM' || a.n === 'PARENT') { const x = a.a[0]; if (x.k !== 'ref' || !md.lists.some(l => same(l.name, x.line))) throw new ModelError(`${a.n} needs a list name.`, a.p); const l = md.lists.find(l => same(l.name, x.line))!; if (!m.dims.includes(l.id)) throw new ModelError(`This module doesn’t use ${l.name}.`, a.p) } else if (a.n === 'GL') { if (a.a[0].k !== 'str') throw new ModelError('Put the account code in double quotation marks.', a.p) } a.a.forEach(y => y.k !== 'ref' && lists(y)) } else if (a.k === 'bin') { lists(a.a); lists(a.b) } else if (a.k === 'neg') lists(a.a); else if (a.k === 'if') { lists(a.c); lists(a.a); lists(a.b) } }
  lists(ast); return out
}

// ---------- evaluation ----------
export class Calc {
  private memo = new Map<string, number>(); private busy = new Map<string, string>(); private asts = new Map<string, { a: Ast | null; e?: ModelError }>()
  constructor(public md: Model, public env: Env) { }
  private ast(m: Module, l: LineItem) {
    let x = this.asts.get(l.id)
    if (!x) { try { deps(this.md, m, l.formula!); x = { a: parse(l.formula!) } } catch (e) { if (!(e instanceof ModelError)) throw e; x = { a: null, e } } this.asts.set(l.id, x) }
    return x
  }
  /** Why a line item can't be calculated, or null. */
  problem(m: Module, l: LineItem): ModelError | null {
    if (!l.formula) return null
    const x = this.ast(m, l); if (x.e) return x.e
    try { this.raw(m, l, m.dims.map(d => leaves(listOf(this.md, d))[0] ?? ALL), m.time ? T1 : '-') ; return null } catch (e) { if (e instanceof ModelError) return e; throw e }
  }
  value(m: Module, l: LineItem, coords: string[], t: T | '-'): number { try { return this.raw(m, l, coords, t) } catch (e) { if (e instanceof ModelError) { this.busy.clear(); return NaN } throw e } }
  private raw(m: Module, l: LineItem, coords: string[], t: T | '-'): number {
    if (typeof t === 'number' && (t < T0 || t > T1)) return 0
    const k = cellKey(l.id, coords, t), hit = this.memo.get(k); if (hit !== undefined) return hit
    if (this.busy.has(k)) { const names = [...new Set([...this.busy.values()].slice([...this.busy.keys()].indexOf(k)))]; this.busy.clear(); throw new ModelError(`Circular reference: ${[...names, names[0]].join(' → ')}.`) }
    this.busy.set(k, l.name)
    const di = coords.findIndex((c, i) => !isLeaf(listOf(this.md, m.dims[i]), c)), yr = typeof t === 'string' && t !== '-'
    let v: number
    if (di < 0 && !yr) v = l.formula ? this.run(m, l, coords, t) : this.md.cells[k] ?? 0
    else if (l.summary === 'none') v = NaN
    else if (l.summary === 'formula' && l.formula) v = this.run(m, l, coords, t)
    else {
      let parts: number[]
      if (di >= 0) { const L = listOf(this.md, m.dims[di]); parts = kids(L, coords[di]).map(x => this.raw(m, l, coords.map((c, i) => (i === di ? x.id : c)), t)) }
      else { const ms = tMonths(t as T); parts = l.summary === 'last' ? [this.raw(m, l, coords, ms[11])] : ms.map(x => this.raw(m, l, coords, x)) }
      v = parts.reduce((a, b) => a + b, 0); if (l.summary === 'avg') v = parts.length ? v / parts.length : 0
    }
    this.busy.delete(k); this.memo.set(k, v); return v
  }
  private run(m: Module, l: LineItem, coords: string[], t: T | '-'): number {
    const x = this.ast(m, l); if (x.e) throw x.e
    const r = this.ev(x.a!, m, coords, t); return typeof r === 'number' ? r : NaN
  }
  private ev(a: Ast, m: Module, c: string[], t: T | '-'): number | string {
    const N = (x: Ast, tt = t) => { const v = this.ev(x, m, c, tt); return typeof v === 'number' ? v : NaN }
    if (a.k === 'num' || a.k === 'str') return a.v
    if (a.k === 'neg') return -N(a.a)
    if (a.k === 'if') return N(a.c) ? this.ev(a.a, m, c, t) : this.ev(a.b, m, c, t)
    if (a.k === 'bin') {
      if (a.o === 'and') return N(a.a) && N(a.b) ? 1 : 0
      if (a.o === 'or') return N(a.a) || N(a.b) ? 1 : 0
      const x = this.ev(a.a, m, c, t), y = this.ev(a.b, m, c, t)
      if (a.o === '=' || a.o === '<>') { const e = typeof x === 'string' && typeof y === 'string' ? same(x, y) : x === y; return e === (a.o === '=') ? 1 : 0 }
      const p = +x, q = +y
      switch (a.o) { case '+': return p + q; case '-': return p - q; case '*': return p * q; case '/': return q ? p / q : 0; case '^': return p ** q; case '<': return +(p < q); case '>': return +(p > q); case '<=': return +(p <= q); default: return +(p >= q) }
    }
    if (a.k === 'ref') {
      const [mod, line] = resolve(this.md, m, a)
      const cs = mod.dims.map(d => { const L = listOf(this.md, d), pk = a.pick.find(p => same(p[0], L.name)); if (pk) return L.items.find(x => same(x.name, pk[1]))!.id; const i = m.dims.indexOf(d); return i < 0 ? ALL : c[i] })
      return this.raw(mod, line, cs, mod.time ? (t === '-' ? 'Y2027' : t) : '-')
    }
    const mo = typeof t === 'number' ? t : NaN, shift = (n: number, other?: Ast) => { if (t === '-') return N(a.a[0]); const k = mo + n; return !(k >= T0 && k <= T1) ? (other ? N(other) : 0) : N(a.a[0], k) }
    const win = (from: number) => { let s = 0; for (let k = Math.max(T0, from); k <= mo; k++) s += N(a.a[0], k); return s }
    switch (a.n) {
      case 'MIN': return Math.min(...a.a.map(x => N(x))); case 'MAX': return Math.max(...a.a.map(x => N(x))); case 'ABS': return Math.abs(N(a.a[0]))
      case 'ROUND': { const p = 10 ** (a.a[1] ? N(a.a[1]) : 0); return Math.round(N(a.a[0]) * p) / p }
      case 'DIVIDE': { const d = N(a.a[1]); return d ? N(a.a[0]) / d : a.a[2] ? N(a.a[2]) : 0 }
      case 'PREVIOUS': return shift(-1); case 'NEXT': return shift(1); case 'LAG': return shift(-N(a.a[1]), a.a[2]); case 'LEAD': return shift(N(a.a[1]), a.a[2])
      case 'CUMULATE': return win(T0); case 'YEARTODATE': return win(mo - (mo % 12)); case 'MOVINGSUM': return win(mo - N(a.a[1]) + 1); case 'MOVINGAVERAGE': { const n = Math.min(N(a.a[1]), mo - T0 + 1); return n > 0 ? win(mo - n + 1) / n : 0 }
      case 'MONTH': return mo % 12 + 1; case 'YEAR': return typeof t === 'number' ? 2025 + Math.floor(t / 12) : +t.slice(1); case 'ISFORECAST': return +(mo > this.env.lastActual)
      case 'ITEM': case 'PARENT': { const L = this.md.lists.find(x => same(x.name, (a.a[0] as any).line))!, it = L.items.find(x => x.id === c[m.dims.indexOf(L.id)]); return a.n === 'ITEM' ? it?.name ?? '' : L.items.find(x => x.id === it?.parent)?.name ?? '' }
      default: {
        const i = m.dims.indexOf('ENT'), e = i < 0 ? ALL : c[i], ms = tMonths(t === '-' ? 'Y2027' : t)
        if (a.n === 'FX') return this.env.fx(e, ms[ms.length - 1])
        return ms.reduce((s, x) => s + this.env.gl((a.a[0] as any).v, e, x), 0)
      }
    }
  }
}

/** Quote a name for a formula when it isn't a single plain word. */
export const quote = (n: string) => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(n) && !FUNCS[n.toUpperCase()] && !/^(IF|THEN|ELSE|AND|OR)$/i.test(n) ? n : `'${n}'`)
/** Rewrite every formula after a line item or module is renamed, so nothing breaks. */
export function renameRefs(md: Model, what: { mod: Module; line?: LineItem }, to: string): Module[] {
  return md.modules.map(m => ({ ...m, lines: m.lines.map(l => {
    if (!l.formula) return l
    try {
      const ts = lex(l.formula); let out = '', at = 0, hit = false
      ts.forEach((t, i) => {
        if (t.t !== 'name') return
        const pre = ts[i - 1]?.v === '.' ? ts[i - 2] : undefined, isMod = ts[i + 1]?.v === '.' && ts[i + 1].t === 'op'
        const ok = what.line ? !isMod && !(ts[i + 1]?.v === '(' && !t.q) && same(t.v, what.line.name) && (pre ? same(pre.v, what.mod.name) : m.id === what.mod.id) : isMod && same(t.v, what.mod.name)
        if (!ok) return
        out += l.formula!.slice(at, t.p) + quote(to); at = t.p + t.v.length + (t.q ? 2 : 0); hit = true
      })
      return hit ? { ...l, formula: out + l.formula.slice(at) } : l
    } catch { return l }
  }) }))
}

/** Keep formulas working when a list or an item in it is renamed. */
export function renameListRefs(md: Model, from: string, to: string, item: boolean): Module[] {
  return md.modules.map(m => ({ ...m, lines: m.lines.map(l => {
    if (!l.formula) return l
    try {
      let out = '', at = 0; const ts = lex(l.formula)
      ts.forEach((t, i) => { const nx = ts[i + 1]?.v, pv = ts[i - 1]?.v, hit = item ? t.t === 'str' && same(t.v, from) && pv !== '(' : t.t === 'name' && same(t.v, from) && (nx === ':' || (pv === '(' && nx === ')' && /^(ITEM|PARENT)$/i.test(ts[i - 2]?.v ?? ''))); if (!hit) return; out += l.formula!.slice(at, t.p) + (item ? `"${to}"` : quote(to)); at = t.p + t.v.length + (t.q ? 2 : 0) })
      return at ? { ...l, formula: out + l.formula.slice(at) } : l
    } catch { return l }
  }) }))
}
/** Every line item that reads this one. */
export const usedBy = (md: Model, line: string) => md.modules.flatMap(m => m.lines.filter(l => { if (!l.formula || l.id === line) return false; try { return deps(md, m, l.formula).some(d => d.line.id === line) } catch { return false } }).map(l => ({ mod: m, line: l })))
