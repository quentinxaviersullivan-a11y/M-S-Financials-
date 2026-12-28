import { KeyboardEvent, ReactNode, useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { MenuItem, openMenu } from './kit'

export interface FCol { key: string; label: string; sub?: string; cls?: string }
export interface FRow { id: string; label: ReactNode; text: string; code?: string; depth: number; cls?: string; kids?: boolean; open?: boolean; cells: ReactNode[]; sel?: boolean }
/** Read-only financial grid: arrow keys move, Enter opens, Shift+F10 or right-click shows actions. */
export function FinGrid({ first, cols, rows, onOpen, menu, onToggle, label, empty }: { first: string; cols: FCol[]; rows: FRow[]; onOpen: (row: string, col: number) => void; menu?: (row: string, col: number) => MenuItem[]; onToggle?: (row: string) => void; label: string; empty?: ReactNode }) {
  const [at, setAt] = useState<[number, number]>([0, 0]), [focus, setFocus] = useState(false), ref = useRef<HTMLTableElement>(null)
  const r = Math.min(at[0], rows.length - 1), c = Math.min(at[1], cols.length - 1)
  useEffect(() => { if (focus) ref.current?.querySelector('td.act')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }, [r, c, focus])
  const key = (e: KeyboardEvent) => {
    if (!rows.length || e.metaKey || e.ctrlKey) return
    const row = rows[r], go = (a: number, b: number) => { e.preventDefault(); setAt([Math.max(0, Math.min(rows.length - 1, a)), Math.max(0, Math.min(cols.length - 1, b))]) }
    if (e.key === 'ArrowDown') go(r + 1, c); else if (e.key === 'ArrowUp') go(r - 1, c)
    else if (e.key === 'ArrowRight') go(r, c + 1); else if (e.key === 'ArrowLeft') go(r, c - 1)
    else if (e.key === 'Home') go(r, 0); else if (e.key === 'End') go(r, cols.length - 1); else if (e.key === 'PageDown') go(r + 12, c); else if (e.key === 'PageUp') go(r - 12, c)
    else if (e.key === 'Enter') { e.preventDefault(); onOpen(row.id, c) }
    else if (e.key === ' ' && row.kids) { e.preventDefault(); onToggle?.(row.id) }
    else if ((e.key === 'F10' && e.shiftKey) || e.key === 'ContextMenu') { e.preventDefault(); const b = ref.current!.querySelector('td.act')!.getBoundingClientRect(); menu && openMenu({ x: b.left, y: b.bottom }, menu(row.id, c)) }
  }
  return <div className="scroll grow stick"><table className="fin" ref={ref} tabIndex={0} role="grid" aria-label={label} onKeyDown={key} onFocus={e => setFocus(e.target.matches(':focus-visible'))} onBlur={() => setFocus(false)}>
    <thead><tr><th>{first}</th>{cols.map(x => <th key={x.key} className={`n ${x.cls ?? ''}`}>{x.label}{x.sub && <small>{x.sub}</small>}</th>)}</tr></thead>
    <tbody>{rows.map((x, i) => <tr key={x.id} className={`${x.cls ?? ''} ${x.sel ? 'sel' : ''}`}>
      <td style={{ paddingLeft: 14 + x.depth * 16 }} title={x.text} onContextMenu={e => menu && openMenu(e, menu(x.id, 0))}>{x.kids ? <button type="button" className="tw" tabIndex={-1} aria-label={`${x.open ? 'Collapse' : 'Expand'} ${x.text}`} aria-expanded={x.open} onClick={() => onToggle?.(x.id)}>{x.open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</button> : rows.some(q => q.kids) && <span className="tw" />}{x.code && <span className="code">{x.code}</span>}{x.label}</td>
      {x.cells.map((v, j) => <td key={j} className={`n ${cols[j]?.cls ?? ''} ${focus && i === r && j === c ? 'act' : ''}`} onClick={() => { setAt([i, j]); onOpen(x.id, j) }} onContextMenu={e => { setAt([i, j]); menu && openMenu(e, menu(x.id, j)) }}>{v}</td>)}</tr>)}</tbody></table>{!rows.length && empty}</div>
}
