import { createContext, useContext, useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import type { Slot } from '../domain/types';
import { Icon } from './icons';

export type SheetName =
  | { kind: 'pick'; slot: Slot }
  | { kind: 'piece'; id: string }
  | { kind: 'form'; mode: 'add' | 'check' | 'edit'; id?: string }
  | { kind: 'basic'; index?: number };

export const SheetContext = createContext<(s: SheetName) => void>(() => {});
export const useSheet = () => useContext(SheetContext);

interface Props {
  title: string;
  hideTitle?: boolean;
  onClose: () => void;
  children: ReactNode | ((close: () => void) => ReactNode);
}

/** A sheet from the bottom on phones, a centered panel on wider screens. Escape, the backdrop and a pull down close it. */
export function Sheet({ title, hideTitle, onClose, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [closing, setClosing] = useState(false);
  const pull = useRef<number | null>(null);
  const done = useRef(onClose);
  done.current = onClose;

  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    d.focus();
    document.documentElement.classList.add('locked');
    return () => document.documentElement.classList.remove('locked');
  }, []);
  useEffect(() => {
    if (!closing) return;
    const t = setTimeout(() => done.current(), 240);
    return () => clearTimeout(t);
  }, [closing]);
  const close = () => setClosing(true);

  const grab = (e: PointerEvent<HTMLElement>) => {
    if ((e.target as Element).closest('button')) return;
    pull.current = e.clientY;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const drag = (e: PointerEvent) => {
    if (pull.current === null) return;
    ref.current!.style.translate = `0 ${Math.max(0, e.clientY - pull.current)}px`;
  };
  const drop = (e: PointerEvent) => {
    if (pull.current === null) return;
    const far = e.clientY - pull.current > 90;
    pull.current = null;
    ref.current!.style.translate = '';
    if (far) close();
  };

  return (
    <dialog ref={ref} tabIndex={-1} className={closing ? 'sheet closing' : 'sheet'} aria-label={title}
      onCancel={(e) => { e.preventDefault(); close(); }}
      onClick={(e) => e.target === e.currentTarget && close()}>
      <div className="sheet-in">
        <header onPointerDown={grab} onPointerMove={drag} onPointerUp={drop} onPointerCancel={drop}>
          <h2>{hideTitle ? '' : title}</h2>
          <button type="button" className="round" onClick={close} aria-label="Close"><Icon name="close" size={18} /></button>
        </header>
        <div className="sheet-body">{typeof children === 'function' ? children(close) : children}</div>
      </div>
    </dialog>
  );
}
