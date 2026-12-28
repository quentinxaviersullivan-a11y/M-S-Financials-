/** Cell entry: numbers, 1.2m / 350k, (500), +5%, *1.03, and arithmetic after "=". Never uses eval. */
export function parseEntry(raw: string, current: number, unit = 1): number | null {
  let s = raw.trim().replace(/[,\s_$£€¥]/g, '')
  if (!s) return null
  if (s === '-' || s === '–') return 0
  const rel = /^([+-])(\d*\.?\d+)%$/.exec(s)
  if (rel) return current * (1 + (rel[1] === '-' ? -1 : 1) * +rel[2] / 100)
  const mul = /^([*/])(\d*\.?\d+)$/.exec(s)
  if (mul) return mul[1] === '*' ? current * +mul[2] : +mul[2] ? current / +mul[2] : null
  const paren = /^\((\d*\.?\d+[kmb]?)\)$/i.exec(s)
  if (paren) s = '-' + paren[1]
  if (s[0] === '=') s = s.slice(1)
  const v = arith(s, unit)
  return v === null || !Number.isFinite(v) ? null : v
}
function arith(s: string, unit: number): number | null {
  let i = 0
  // A suffixed literal is absolute; a plain one is in the grid's display unit.
  type V = { n: number; abs: boolean }
  const prim = (): V | null => {
    if (s[i] === '-') { i++; const v = prim(); return v && { ...v, n: -v.n } }
    if (s[i] === '(') { i++; const v = sum(); if (s[i++] !== ')') return null; return v }
    const m = /^(\d+\.?\d*|\.\d+)([kmb]?)/i.exec(s.slice(i)); if (!m) return null
    i += m[0].length
    const u = m[2].toLowerCase()
    return { n: +m[1] * ({ k: 1e3, m: 1e6, b: 1e9 }[u] ?? 1), abs: !!u }
  }
  const prod = (): V | null => {
    let a = prim()
    while (a && (s[i] === '*' || s[i] === '/')) { const o = s[i++], b = prim(); if (!b) return null; a = { n: o === '*' ? a.n * b.n : a.n / b.n, abs: a.abs || (o === '*' && b.abs) } }
    return a
  }
  const sum = (): V | null => {
    let a = prod()
    while (a && (s[i] === '+' || s[i] === '-')) {
      const o = s[i++], b = prod(); if (!b) return null
      const abs: boolean = a.abs || b.abs, x: number = abs && !a.abs ? a.n * unit : a.n, y = abs && !b.abs ? b.n * unit : b.n
      a = { n: o === '+' ? x + y : x - y, abs }
    }
    return a
  }
  const r = sum()
  if (!r || i !== s.length) return null
  return r.abs ? r.n : r.n * unit
}
/** Spread a new total across cells in proportion to what they hold, exact to the unit. */
export function spread(cells: number[], total: number): number[] {
  const s = cells.reduce((a, b) => a + b, 0), out: number[] = []
  let left = Math.round(total)
  cells.forEach((c, i) => { const v = i === cells.length - 1 ? left : Math.round(s ? total * c / s : total / cells.length); out.push(v); left -= v })
  return out
}
