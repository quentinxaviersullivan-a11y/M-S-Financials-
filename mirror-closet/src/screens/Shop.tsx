import { buy, putOn, skip } from '../domain/actions';
import { appraise, type Verdict } from '../domain/matching';
import type { Piece } from '../domain/types';
import { resolve, status } from '../outfit';
import { change, current, useCloset } from '../store';
import { Figure, Garment } from '../ui/Figure';
import { Icon } from '../ui/icons';
import { Empty, PageHead, lower, money, plural } from '../ui/parts';
import { useSheet } from '../ui/Sheet';

function advice(v: Verdict): string {
  if (v.duplicate) return `Very close to your ${lower(v.duplicate.name)}`;
  if (!v.outfits.length) return 'Nothing you own completes an outfit with it';
  return `Pairs with ${plural(v.pairs, 'piece')} you own`;
}

/** Up to three outfits that differ as much as possible. */
function examples(outfits: Piece[][]): Piece[][] {
  const picked: Piece[][] = [];
  while (picked.length < Math.min(3, outfits.length)) {
    const used = picked.flat();
    const overlap = (o: Piece[]) => o.reduce((n, p) => n + used.filter((u) => u === p).length, 0);
    picked.push(outfits.filter((o) => !picked.includes(o)).reduce((a, b) => (overlap(b) < overlap(a) ? b : a)));
  }
  return picked;
}

export function Shop() {
  const s = useCloset();
  const open = useSheet();
  const ranked = s.candidates.map((c) => ({ c, v: appraise(s.items, c) })).sort((a, b) => b.v.outfits.length - a.v.outfits.length);
  const tryOn = (c: Piece) => {
    change((x) => putOn(x, c));
    if (!status(current()).ok) resolve();
    location.hash = 'today';
  };
  return (
    <main className="page">
      <PageHead title="Worth buying?" note="Scored by the outfits it completes with what you own">
        <button className="primary small" onClick={() => open({ kind: 'form', mode: 'check' })}><Icon name="plus" size={18} />Check</button>
      </PageHead>
      {!ranked.length && <Empty title="Thinking of buying something?">Add a photo or its color, and see what it would do for your closet.</Empty>}
      <ul className="cards">
        {ranked.map(({ c, v }) => (
          <li key={c.id} className="card">
            <div className="card-top">
              <span className="pic"><Garment piece={c} /></span>
              <div>
                <h2>{c.name}</h2>
                {c.price > 0 && <p className="soft">{money(c.price)}</p>}
                <p className="score"><b>{v.outfits.length}</b> {v.outfits.length === 1 ? 'new outfit' : 'new outfits'}</p>
                <p className={v.duplicate || !v.outfits.length ? 'warn' : 'soft'}>{advice(v)}</p>
              </div>
            </div>
            {v.outfits.length > 0 && (
              <div className="examples">{examples(v.outfits).map((o, i) => <span className="mini" key={i}><Figure pieces={o} /></span>)}</div>
            )}
            <div className="actions">
              <button className="primary" onClick={() => tryOn(c)}>Try on</button>
              <button className="secondary" onClick={() => change((x) => buy(x, c.id), `${c.name} added to your closet`)}>I bought it</button>
              <button className="round" aria-label={`Skip ${c.name}`} onClick={() => change((x) => skip(x, c.id), `${c.name} skipped`)}><Icon name="close" size={18} /></button>
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}
