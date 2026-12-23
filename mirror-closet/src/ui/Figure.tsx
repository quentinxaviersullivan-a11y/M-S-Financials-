import { lazy, Suspense, useEffect, useState } from 'react';
import type { Piece } from '../domain/types';
import { can3D } from '../three/support';
import { DrawnFigure, DrawnGarment } from './Drawn';

export { FigureDefs } from './Drawn';
export const Viewer = lazy(() => import('./Viewer').then((m) => ({ default: m.Viewer })));

/** A studio picture of the pieces, or null until it is ready; false if it cannot be made. */
function useShot(pieces: Piece[], shot: 'piece' | 'outfit'): string | null | false {
  const key = pieces.map((p) => p.type + p.color).join();
  const [url, setUrl] = useState<string | null | false>(can3D && pieces.length ? null : false);
  useEffect(() => {
    if (!can3D || !pieces.length) return setUrl(false);
    let on = true;
    // A color being dragged only draws where it rests.
    const t = setTimeout(() => {
      import('../three/snapshot').then((m) => m.snapshot(pieces, shot)).then((u) => on && setUrl(u), () => on && setUrl(false));
    }, 60);
    return () => { on = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key stands for pieces
  }, [key, shot]);
  return url;
}

/** One piece: the owner's photo if there is one, else a studio picture. */
export function Garment({ piece }: { piece: Pick<Piece, 'type' | 'color'> & { photo?: string } }) {
  const url = useShot(piece.photo ? [] : [piece as Piece], 'piece');
  if (piece.photo) return <img className="photo-img" src={piece.photo} alt="" />;
  if (url === false) return <DrawnGarment piece={piece} />;
  return url ? <img className="shot" src={url} alt="" draggable={false} /> : <span className="shot wait" />;
}

/** A small still of a whole outfit. */
export function Figure({ pieces, label }: { pieces: Piece[]; label?: string }) {
  const url = useShot(pieces, 'outfit');
  if (url === false) return <DrawnFigure pieces={pieces} label={label} />;
  const alt = label ?? `Figure wearing ${pieces.map((p) => p.name).join(', ')}`;
  return url ? <img className="shot" src={url} alt={alt} draggable={false} /> : <span className="shot wait" role="img" aria-label={alt} />;
}

export function Live(props: React.ComponentProps<typeof Viewer>) {
  if (!can3D) return props.solo ? <DrawnGarment piece={props.pieces[0]} /> : <DrawnFigure pieces={props.pieces} label={props.label} />;
  return <Suspense fallback={<div className="viewer" />}><Viewer {...props} /></Suspense>;
}
