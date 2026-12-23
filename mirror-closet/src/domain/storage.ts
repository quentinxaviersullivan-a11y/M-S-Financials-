import { sampleCloset } from './seed';
import { TYPES, type Dress, type Item, type Piece, type State } from './types';

export const KEY = 'mirror-closet-v2';
export const OLD_KEY = 'mirror-closet-v1';

/* eslint-disable-next-line -- the prototype's shape, only read here */
type V1 = any;

const HEX = /^#[0-9a-f]{6}$/i;
const valid = (p: Piece) => p && p.id && p.type in TYPES && HEX.test(p.color);

/** Converts data saved by prototype/index.html. */
export function fromV1(old: V1): State {
  const items: Item[] = (old.items ?? []).filter(valid);
  const idOf = (name: string) => items.find((i) => i.name === name)?.id;
  return {
    version: 2,
    sample: items.some((i) => i.id === 'a1'),
    items: items.map((i) => ({ ...i, since: i.since || 0, wash: !!i.wash, last: i.last || '' })),
    candidates: (old.cands ?? []).filter(valid),
    basics: (old.basics ?? []).map((b: V1) => ({ name: b.n, clean: b.c, total: b.t, low: b.r })),
    log: (old.log ?? []).map((e: V1) => ({ date: e.d, names: e.n, ids: e.n.map(idOf).filter(Boolean) })),
    outfit: { outer: '', top: '', bottom: '', shoes: '', ...old.on },
    keep: 'top',
    occasion: (old.occ as Dress) ?? 3,
  };
}

export function load(): State {
  try {
    const now = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (now?.version === 2) return { ...now, items: now.items.filter(valid), candidates: now.candidates.filter(valid) };
    const old = JSON.parse(localStorage.getItem(OLD_KEY) ?? 'null');
    if (old?.items) return fromV1(old);
  } catch {
    // Unreadable or blocked storage: open the sample closet.
  }
  return sampleCloset();
}
