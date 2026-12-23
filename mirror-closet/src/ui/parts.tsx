import type { ReactNode } from 'react';
import type { Piece } from '../domain/types';
import { Garment } from './Figure';

export function Segmented<T extends string | number>({ label, options, value, onChange }: {
  label: string; options: { value: T; name: string }[]; value: T; onChange: (v: T) => void;
}) {
  const at = options.findIndex((o) => o.value === value);
  return (
    <div className="segmented" role="group" aria-label={label} style={{ '--n': options.length, '--at': at } as React.CSSProperties}>
      <i aria-hidden="true" />
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.name}</button>
      ))}
    </div>
  );
}

export const Thumb = ({ piece }: { piece: Piece }) => <span className="thumb"><Garment piece={piece} /></span>;

export const PageHead = ({ title, note, children }: { title: string; note?: ReactNode; children?: ReactNode }) => (
  <header className="page-head">
    <div><h1>{title}</h1>{note && <p>{note}</p>}</div>
    {children}
  </header>
);

export const Empty = ({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) => (
  <div className="empty"><h2>{title}</h2><p>{children}</p>{action}</div>
);

const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const cents = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
export const money = (n: number) => (Number.isInteger(n) ? dollars : cents).format(n);
export const costPerWear = (price: number, wears: number) => cents.format(price / Math.max(1, wears));
export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
/** "Navy blazer" inside a sentence. */
export const lower = (name: string) => name.charAt(0).toLowerCase() + name.slice(1);
