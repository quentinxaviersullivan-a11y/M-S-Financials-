import { Ccy, SYMBOL } from '../model/dims'
export type Scale = 'M' | 'K' | 'U'
export const SCALE: Record<Scale, { div: number; dp: number; label: string }> = {
  M: { div: 1e6, dp: 1, label: 'millions' }, K: { div: 1e3, dp: 0, label: 'thousands' }, U: { div: 1, dp: 0, label: 'units' },
}
const nf: Record<number, Intl.NumberFormat> = {}
const f = (dp: number) => (nf[dp] ??= new Intl.NumberFormat('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp }))
/** Accounting style: negatives in parentheses, zero as a dash, unavailable as n/a. */
export function num(v: number, dp = 1): string {
  if (!Number.isFinite(v)) return 'n/a'
  const s = f(dp).format(Math.abs(v))
  if (!/[1-9]/.test(s)) return '–'
  return v < 0 ? `(${s})` : s
}
export const money = (v: number, s: Scale) => num(v / SCALE[s].div, SCALE[s].dp)
export const pct = (v: number, dp = 1) => { if (!Number.isFinite(v)) return 'n/a'; const t = num(v * 100, dp); return t === '–' ? t : t.endsWith(')') ? t.slice(0, -1) + '%)' : t + '%' }
/** Movement between two ratios, in percentage points. */
export const pts = (v: number, dp = 1) => { const t = pct(v, dp); return t.replace('%', '') + (/\d/.test(t) ? ' pts' : '') }
/** Headline money: $1,234.5M */
export function big(v: number, c: Ccy = 'USD', dp?: number): string {
  if (!Number.isFinite(v)) return 'n/a'
  const a = Math.abs(v), [d, u] = a >= 1e6 ? [1e6, 'M'] : a >= 1e3 ? [1e3, 'K'] : [1, '']
  const t = `${SYMBOL[c]}${f(dp ?? (u === 'M' ? 1 : 0)).format(a / d)}${u}`
  return v < 0 ? `(${t})` : t
}
export const signed = (v: number, c: Ccy) => (v < 0 ? big(v, c) : '+' + big(v, c))
export const full = (v: number, dp = 0) => num(v, dp)
export const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace('Sept', 'Sep')
export const day = (iso: string) => new Date(iso.length === 10 ? iso + 'T12:00' : iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).replace('Sept', 'Sep')
export const ago = (iso: string) => {
  const d = (Date.now() - +new Date(iso)) / 6e4
  return d < 1 ? 'just now' : d < 60 ? `${Math.floor(d)}m ago` : d < 1440 ? `${Math.floor(d / 60)}h ago` : day(iso)
}
