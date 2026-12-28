import { FormEvent, KeyboardEvent, MouseEvent, ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, CircleAlert, Ellipsis, Search, X } from 'lucide-react'
import { big, num, pct, Scale, SCALE } from '../lib/format'
import { Ccy } from '../model/dims'
import { dismiss, useUI, attempt, getState, logExport, toast, userName } from '../store'
import { csv, saveFile, Sheet, xlsx } from '../lib/export'

// ---------- figures ----------
/** Right-aligned figure; positives reserve the width of a closing parenthesis so decimals line up. */
export const Fig = ({ v, dp = 1, tone }: { v: number; dp?: number; tone?: boolean }) => {
  const t = num(v, dp); return <span className={`${v < 0 && t[0] === '(' ? '' : 'pad'} ${tone && /\d/.test(t) ? (v < 0 ? 'bad' : 'good') : ''}`}>{t}</span>
}
export const Mon = ({ v, s, tone }: { v: number; s: Scale; tone?: boolean }) => <Fig v={v / SCALE[s].div} dp={SCALE[s].dp} tone={tone} />
export const Pct = ({ v, tone, dp = 1 }: { v: number; tone?: boolean; dp?: number }) => { const t = pct(v, dp), neg = t[0] === '('; return <span className={`${neg ? '' : 'pad'} ${tone && /\d/.test(t) ? (neg ? 'bad' : 'good') : ''}`}>{t}</span> }
export function Delta({ v, ccy, base, points, label }: { v: number; ccy?: Ccy; base?: number; points?: boolean; label: string }) {
  if (!Number.isFinite(v)) return <small>No comparison for {label}</small>
  const t = points ? `${v < 0 ? '−' : '+'}${Math.abs(v * 100).toFixed(1)} pts` : base ? `${v < 0 ? '−' : '+'}${Math.abs(v / base * 100).toFixed(1)}%` : big(v, ccy)
  return <small><span className={v < 0 ? 'bad' : 'good'}>{v < 0 ? '▼' : '▲'} {t}</span> vs {label}</small>
}

// ---------- controls ----------
export const Sel = ({ label, value, onChange, children, title }: { label?: string; value: string | number; onChange: (v: string) => void; children: ReactNode; title?: string }) =>
  <label className="fld" title={title}>{label && <span>{label}</span>}<select value={value} onChange={e => onChange(e.target.value)} aria-label={label ?? title}>{children}</select></label>
export function Seg<T extends string>({ value, onChange, items, label }: { value: T; onChange: (v: T) => void; items: { id: T; label: string }[]; label: string }) {
  return <div className="seg" role="group" aria-label={label}>{items.map(i => <button type="button" key={i.id} className={i.id === value ? 'on' : ''} aria-pressed={i.id === value} onClick={() => onChange(i.id)}>{i.label}</button>)}</div>
}
export const Find = ({ value, onChange, placeholder, width }: { value: string; onChange: (v: string) => void; placeholder: string; width?: number }) =>
  <div className="find" style={width ? { width } : undefined}><Search size={14} /><input className="in" type="search" value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} /></div>
export const Avatar = ({ id, sm }: { id: string; sm?: boolean }) => <i className={`av ${sm ? 'sm' : ''}`} style={{ fontStyle: 'normal' }} aria-hidden>{userName(id).split(' ').map(x => x[0]).join('').slice(0, 2)}</i>
const TONE: Record<string, string> = { Approved: 'good', Posted: 'good', Open: 'info', Pending: 'warn', 'In review': 'warn', Returned: 'warn', Rejected: 'bad', Draft: 'info', Withdrawn: '' }
export const Status = ({ s }: { s: string }) => <span className={`tag ${TONE[s] ?? ''}`}>{s}</span>
export const Empty = ({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) => <div className="empty"><strong>{title}</strong>{children && <span>{children}</span>}{action}</div>

// ---------- menus ----------
export type MenuItem = { label: string; icon?: ReactNode; run?: () => void; off?: boolean; danger?: boolean; hint?: string; on?: boolean } | 'line' | { head: string }
let setMenu: (m: { x: number; y: number; items: MenuItem[]; back: Element | null } | null) => void = () => { }
export function openMenu(e: MouseEvent | { x: number; y: number }, items: MenuItem[]) {
  let x: number, y: number
  if ('preventDefault' in e) {
    e.preventDefault(); e.stopPropagation()
    if (e.type === 'contextmenu') { x = e.clientX; y = e.clientY } else { const r = (e.currentTarget as Element).getBoundingClientRect(); x = r.left; y = r.bottom + 3 }
  } else { x = e.x; y = e.y }
  setMenu({ x, y, items, back: document.activeElement })
}
export function MenuHost() {
  const [m, sm] = useState<Parameters<typeof setMenu>[0]>(null), ref = useRef<HTMLDivElement>(null)
  setMenu = sm
  useLayoutEffect(() => {
    if (!m || !ref.current) return
    const r = ref.current.getBoundingClientRect(), s = ref.current.style
    s.left = Math.max(6, Math.min(m.x, innerWidth - r.width - 6)) + 'px'; s.top = Math.max(6, Math.min(m.y, innerHeight - r.height - 6)) + 'px'
    ref.current.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true })
    const out = (e: Event) => { if (!ref.current?.contains(e.target as Node)) sm(null) }, off = () => sm(null)
    document.addEventListener('pointerdown', out, true); addEventListener('resize', off); addEventListener('blur', off)
    return () => { document.removeEventListener('pointerdown', out, true); removeEventListener('resize', off); removeEventListener('blur', off) }
  }, [m])
  if (!m) return null
  const close = () => { sm(null); (m.back as HTMLElement)?.focus?.({ preventScroll: true }) }
  const key = (e: KeyboardEvent) => {
    e.stopPropagation()
    if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); return close() }
    const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (!d) return
    e.preventDefault(); const b = [...ref.current!.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
    b[(b.indexOf(document.activeElement as HTMLButtonElement) + d + b.length) % b.length]?.focus()
  }
  return createPortal(<div className="menu" role="menu" ref={ref} onKeyDown={key}>{m.items.map((i, k) => i === 'line' ? <hr key={k} /> : 'head' in i ? <h4 key={k}>{i.head}</h4> :
    <button type="button" key={k} role="menuitem" disabled={i.off} className={i.danger ? 'danger' : ''} onClick={() => { close(); i.run?.() }}>{i.icon}{i.label}{i.hint && <kbd>{i.hint}</kbd>}{i.on && <Check size={14} style={{ marginLeft: 'auto', color: 'var(--accent)' }} />}</button>)}</div>, document.body)
}
export const More = ({ items, label = 'More actions' }: { items: () => MenuItem[]; label?: string }) => <button type="button" className="btn icon ghost" aria-label={label} title={label} aria-haspopup="menu" onClick={e => openMenu(e, items())}><Ellipsis size={16} /></button>

// ---------- dialogs ----------
export function Dialog({ title, onClose, children, wide, submit, submitLabel, foot, disabled, danger }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; submit: () => void; submitLabel: string; foot?: ReactNode; disabled?: boolean; danger?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close() }, [])
  const go = (e: FormEvent) => { e.preventDefault(); submit() }
  return createPortal(<dialog ref={ref} className={wide ? 'wide' : ''} onCancel={e => { e.preventDefault(); onClose() }} onKeyDown={e => e.stopPropagation()} aria-label={title}>
    <form onSubmit={go}><header><h2>{title}</h2><button type="button" className="btn icon ghost" aria-label="Close" onClick={onClose}><X size={16} /></button></header>
      <div className="c">{children}</div>
      <footer>{foot && <span className="muted">{foot}</span>}<button type="button" className="btn" onClick={onClose}>Cancel</button><button type="submit" className={`btn ${danger ? 'danger' : 'pri'}`} disabled={disabled}>{submitLabel}</button></footer></form></dialog>, document.body)
}
let setAsk: (a: { title: string; text: string; label: string; run: () => void } | null) => void = () => { }
export const ask = (title: string, text: string, label: string, run: () => void) => setAsk({ title, text, label, run })
let unsaved = 0
/** Leaving the page while `on` is true asks first. */
export function useGuard(on: boolean) { useEffect(() => { if (!on) return; const f = (e: BeforeUnloadEvent) => e.preventDefault(); unsaved++; addEventListener('beforeunload', f); return () => { unsaved--; removeEventListener('beforeunload', f) } }, [on]) }
export const guarded = () => unsaved > 0
export const leaveThen = (run: () => void) => (unsaved ? ask('Leave without saving?', 'Your changes will be lost.', 'Leave', run) : run())
export function AskHost() {
  const [a, sa] = useState<Parameters<typeof setAsk>[0]>(null); setAsk = sa
  return a && <Dialog title={a.title} submitLabel={a.label} danger onClose={() => sa(null)} submit={() => { sa(null); a.run() }}><p>{a.text}</p></Dialog>
}
export function Toasts() {
  const t = useUI(u => u.toasts)
  return <div className="toasts" role="status" aria-live="polite">{t.map(x => <div className="toast" key={x.id}>{x.kind === 'bad' ? <CircleAlert size={16} /> : <Check size={16} />}{x.text}{x.undo && <button type="button" onClick={() => { dismiss(x.id); x.undo!() }}>Undo</button>}<button type="button" aria-label="Dismiss" onClick={() => dismiss(x.id)}><X size={14} /></button></div>)}</div>
}

// ---------- layout ----------
export const Panel = ({ title, sub, actions, children, className = '', body = true }: { title?: ReactNode; sub?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; body?: boolean }) =>
  <section className={`panel ${className}`}>{title && <header><div><h3>{title}</h3>{sub && <p>{sub}</p>}</div>{actions}</header>}{body ? <div className="body">{children}</div> : children}</section>
export const Head = ({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) => <div className="head"><div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>{children}</div>
export function useWidth<T extends HTMLElement>(): [React.RefObject<T>, number] {
  const ref = useRef<T>(null), [w, sw] = useState(600)
  useLayoutEffect(() => { const el = ref.current!; const ro = new ResizeObserver(() => sw(el.clientWidth || 600)); ro.observe(el); sw(el.clientWidth || 600); return () => ro.disconnect() }, [])
  return [ref, w]
}

// ---------- export ----------
const slug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
export async function exportSheets(name: string, sheets: Sheet[], kind: 'xlsx' | 'csv') {
  const u = getState().users.find(x => x.id === getState().me)!
  const all = sheets.map(s => ({ ...s, title: [...(s.title ?? []), `Demonstration data. Exported by ${u.name}, ${new Date().toLocaleString('en-GB')}`] }))
  if (!getState().perms[u.role].includes('export')) return toast('Your role can’t export data.', 'bad')
  const file = `${slug(name)}.${kind}`
  const ok = kind === 'xlsx' ? await saveFile(file, xlsx(all), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') : await saveFile(file, csv(all[0]), 'text/csv')
  if (ok) { attempt(() => logExport(file)); toast(`Exported ${file}`) } else toast('The file wasn’t saved.', 'bad')
}
export const exportItems = (name: string, sheets: () => Sheet[]): MenuItem[] => {
  const off = !getState().perms[getState().users.find(x => x.id === getState().me)!.role].includes('export')
  const hosted = !!(window as any).claude?.use
  return [{ label: 'Export to Excel', run: () => exportSheets(name, sheets(), 'xlsx'), off }, { label: 'Export to CSV', run: () => exportSheets(name, sheets(), 'csv'), off }, ...(hosted ? [] : [{ label: 'Print or save as PDF', run: () => setTimeout(() => print(), 50), off } as MenuItem])]
}
export const ExportBtn = ({ name, sheets }: { name: string; sheets: () => Sheet[] }) => <button type="button" className="btn" aria-haspopup="menu" onClick={e => openMenu(e, exportItems(name, sheets))}>Export</button>
export async function copyText(t: string) { try { await navigator.clipboard.writeText(t); toast('Copied') } catch { toast('Copying is blocked in this browser.', 'bad') } }

// ---------- form parts ----------
export const Lab = ({ n, hint, children, span }: { n: string; hint?: ReactNode; children: ReactNode; span?: number }) => <label className="lab" style={span ? { gridColumn: `span ${span}` } : undefined}><span>{n}</span>{children}{hint && <small>{hint}</small>}</label>
/** A number box that keeps what is typed until it loses focus. */
export function NumIn({ value, onChange, label, dp = 0, disabled, suffix, min }: { value: number; onChange: (n: number) => void; label: string; dp?: number; disabled?: boolean; suffix?: string; min?: number }) {
  const [t, setT] = useState<string | null>(null), show = value ? value.toLocaleString('en-US', { maximumFractionDigits: dp }) : value === 0 ? '0' : ''
  const done = () => { if (t === null) return; const n = parseFloat(t.replace(/[,\s]/g, '')); setT(null); if (!t.trim()) return onChange(0); if (!Number.isFinite(n) || (min !== undefined && n < min)) return toast(`${label}: enter ${min !== undefined ? `a number of ${min} or more` : 'a number'}.`, 'bad'); if (n !== value) onChange(n) }
  return <span className="nin"><input className="in r" inputMode="decimal" aria-label={label} disabled={disabled} value={t ?? show} onFocus={e => e.target.select()} onChange={e => setT(e.target.value)} onBlur={done} onKeyDown={e => { if (e.key === 'Enter') done() }} />{suffix && <i>{suffix}</i>}</span>
}
export const Tabs = <T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { id: T; label: string }[] }) => <div className="tabs" role="tablist">{items.map(i => <button type="button" key={i.id} role="tab" aria-selected={i.id === value} className={i.id === value ? 'on' : ''} onClick={() => onChange(i.id)}>{i.label}</button>)}</div>
/** Sortable columns for ordinary record tables */
export function useSort<T>(rows: T[], get: Record<string, (r: T) => string | number>, first: [string, 1 | -1]) {
  const [s, setS] = useState(first), g = get[s[0]], st = useRef(s); st.current = s
  const out = [...rows].sort((a, b) => { const x = g(a), y = g(b); return (x < y ? -1 : x > y ? 1 : 0) * s[1] })
  // One component identity for the life of the table, so a sorted heading keeps keyboard focus.
  const H = useRef(({ id, children, n }: { id: string; children: ReactNode; n?: boolean }) => { const [k, d] = st.current, on = k === id; return <th className={n ? 'n' : ''} aria-sort={on ? (d > 0 ? 'ascending' : 'descending') : undefined}><button type="button" onClick={() => setS([id, st.current[0] === id ? (-st.current[1] as 1 | -1) : n ? -1 : 1])}>{children}{on && <span aria-hidden>{d > 0 ? '↑' : '↓'}</span>}</button></th> }).current
  return { rows: out, H }
}
