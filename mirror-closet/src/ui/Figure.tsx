import { useRef, useState, type PointerEvent } from 'react';
import { slotOf } from '../domain/matching';
import { SLOT_NAME, type GarmentType, type Piece, type Slot } from '../domain/types';
import { GARMENT } from './garments';

/** Shared gradients. Rendered once, near the root. */
export const FigureDefs = () => (
  <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
    <defs>
      <linearGradient id="sh">
        <stop offset="0" stopColor="#fff" stopOpacity=".14" />
        <stop offset=".45" stopColor="#fff" stopOpacity="0" />
        <stop offset="1" stopColor="#000" stopOpacity=".24" />
      </linearGradient>
      <linearGradient id="bd">
        <stop offset="0" stopColor="#f3f1ef" />
        <stop offset=".5" stopColor="#dcd8d5" />
        <stop offset="1" stopColor="#b4afac" />
      </linearGradient>
      <clipPath id="under"><rect x="104" y="50" width="92" height="260" /></clipPath>
      <radialGradient id="floor">
        <stop offset="0" stopColor="#000" stopOpacity=".26" />
        <stop offset="1" stopColor="#000" stopOpacity="0" />
      </radialGradient>
    </defs>
  </svg>
);

const BODY =
  '<ellipse cx="150" cy="601" rx="92" ry="11" fill="url(#floor)"/>' +
  '<g fill="none" stroke="#d4cfcc" stroke-linecap="round" stroke-linejoin="round"><path d="M106 116L91 205L84 300M194 116L209 205L216 300" stroke-width="18"/><path d="M129 280L126 420L125 580M171 280L174 420L175 580" stroke-width="27"/></g>' +
  '<path d="M139 70H161V94L200 108L190 180L186 232L193 296H107L114 232L110 180L100 108L139 94Z" fill="url(#bd)"/><ellipse cx="150" cy="47" rx="23" ry="31" fill="url(#bd)"/>';

const BOX: Record<Slot, string> = { top: '62 62 176 240', outer: '62 82 176 246', bottom: '78 264 144 314', shoes: '88 546 124 60' };
const BOX_OF: Partial<Record<GarmentType, string>> = { coat: '62 82 176 372', boots: '88 512 124 94', shorts: '88 262 124 160' };

export const Garment = ({ piece }: { piece: Pick<Piece, 'type' | 'color'> & { photo?: string } }) =>
  piece.photo ? (
    <img src={piece.photo} alt="" />
  ) : (
    <svg viewBox={BOX_OF[piece.type] ?? BOX[slotOf(piece as Piece)]} aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: GARMENT[piece.type](piece.color) }} />
  );

/** Back to front. Dressy shirts and polos are tucked in. */
function layers(pieces: Piece[]): Piece[] {
  const get = (s: Slot) => pieces.find((p) => slotOf(p) === s);
  const top = get('top');
  const tucked = top && (top.type === 'shirt' || top.type === 'polo') && top.dress > 1;
  return [get('shoes'), ...(tucked ? [top, get('bottom')] : [get('bottom'), top]), get('outer')].filter((p) => p !== undefined);
}

interface Props {
  pieces: Piece[];
  label?: string;
  /** Swipe a garment sideways to change it. */
  onSwipe?: (slot: Slot, direction: 1 | -1) => void;
  onTap?: (slot: Slot) => void;
}

const slotAt = (y: number): Slot => (y > 0.86 ? 'shoes' : y > 0.47 ? 'bottom' : 'top');

export function Figure({ pieces, label, onSwipe, onTap }: Props) {
  const start = useRef<{ x: number; y: number; slot: Slot; scale: number } | null>(null);
  const [drag, setDrag] = useState<{ slot: Slot; dx: number } | null>(null);
  const [from, setFrom] = useState<{ slot: Slot; direction: number } | null>(null);

  const down = (e: PointerEvent<SVGSVGElement>) => {
    if (!e.isPrimary || e.button) return;
    const box = e.currentTarget.getBoundingClientRect();
    const hit = (e.target as Element).closest<SVGElement>('[data-slot]')?.dataset.slot as Slot | undefined;
    start.current = { x: e.clientX, y: e.clientY, slot: hit ?? slotAt((e.clientY - box.top) / box.height), scale: 620 / box.height };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    const s = start.current;
    if (s && Math.abs(e.clientX - s.x) > 6) setDrag({ slot: s.slot, dx: e.clientX - s.x });
  };
  const end = (e: PointerEvent) => {
    const s = start.current;
    start.current = null;
    setDrag(null);
    if (!s || e.type === 'pointercancel') return;
    const dx = e.clientX - s.x;
    if (Math.abs(dx) > 40) {
      const direction = dx < 0 ? 1 : -1;
      setFrom({ slot: s.slot, direction });
      onSwipe?.(s.slot, direction);
    } else if (Math.hypot(dx, e.clientY - s.y) < 6) onTap?.(s.slot);
  };
  const live = onSwipe ? { onPointerDown: down, onPointerMove: move, onPointerUp: end, onPointerCancel: end } : {};

  const layered = pieces.some((p) => slotOf(p) === 'outer');
  const description = pieces.length ? `Figure wearing ${pieces.map((p) => p.name).join(', ')}` : 'Figure with no clothes chosen';
  return (
    <svg className={onSwipe ? 'figure live' : 'figure'} viewBox="0 0 300 620" role="img" aria-label={label ?? description} {...live}>
      <g dangerouslySetInnerHTML={{ __html: BODY }} />
      {layers(pieces).map((p) => {
        const slot = slotOf(p);
        const dx = drag?.slot === slot ? drag.dx * (start.current?.scale ?? 1) : 0;
        const enter = from?.slot === slot ? (from.direction > 0 ? ' from-right' : ' from-left') : '';
        return (
          // Under a layer, only the front of the top shows, never its sleeves.
          <g key={slot + p.id} data-slot={slot} clipPath={slot === 'top' && layered ? 'url(#under)' : undefined} className={'garment' + enter}
            style={dx ? { transform: `translateX(${dx}px)`, opacity: Math.max(0.15, 1 - Math.abs(dx) / 260), transition: 'none' } : undefined}
            dangerouslySetInnerHTML={{ __html: `<title>${SLOT_NAME[slot]}</title>` + GARMENT[p.type](p.color) }} />
        );
      })}
    </svg>
  );
}
