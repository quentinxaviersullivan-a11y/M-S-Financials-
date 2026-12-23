import { REQUIRED, SLOTS, TYPES, type Dress, type Item, type Outfit, type Piece, type Slot, type State } from './types';
import { day, daysBetween } from './dates';

export const slotOf = (p: Piece): Slot => TYPES[p.type][1];

const rgb = (hex: string) => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16));

export function hsl(hex: string): [h: number, s: number, l: number] {
  const [r, g, b] = rgb(hex).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) / 2;
  if (!d) return [0, 0, l];
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, d / (1 - Math.abs(2 * l - 1)), l];
}

/** Grays, near-black, near-white, navy, and muted browns and tans go with anything. */
export function neutral(hex: string): boolean {
  const [h, s, l] = hsl(hex);
  return s < 0.2 || l < 0.17 || l > 0.9 || (h > 200 && h < 250 && l < 0.42) || (h > 15 && h < 62 && s < 0.55);
}

export const sameOccasion = (a: Piece, b: Piece) => Math.abs(a.dress - b.dress) <= 1;

export function pair(a: Piece, b: Piece): boolean {
  if (!sameOccasion(a, b)) return false;
  if (neutral(a.color) || neutral(b.color)) return true;
  const d = Math.abs(hsl(a.color)[0] - hsl(b.color)[0]);
  const gap = Math.min(d, 360 - d);
  return gap < 35 || gap > 140;
}

export const goes = (pieces: Piece[]) => pieces.every((a, i) => pieces.slice(i + 1).every((b) => pair(a, b)));

/** The first two pieces that do not go together, or null. */
export function clash(pieces: Piece[]): [Piece, Piece] | null {
  for (const [i, a] of pieces.entries()) for (const b of pieces.slice(i + 1)) if (!pair(a, b)) return [a, b];
  return null;
}

/** Every matching top + bottom + shoes. With `using`, only outfits that include that piece. */
export function combos(items: Piece[], using?: Piece): Piece[][] {
  const pick = (s: Slot) => (using && slotOf(using) === s ? [using] : items.filter((i) => slotOf(i) === s));
  const layer = using && slotOf(using) === 'outer' ? [using] : [];
  const out: Piece[][] = [];
  for (const t of pick('top'))
    for (const b of pick('bottom')) for (const s of pick('shoes')) {
      const c = [...layer, t, b, s];
      if (goes(c)) out.push(c);
    }
  return out;
}

export const near = (a: string, b: string) => {
  const q = rgb(b);
  return Math.hypot(...rgb(a).map((v, i) => v - q[i])) < 48;
};

export const toOutfit = (pieces: Piece[]): Outfit => {
  const o: Outfit = { outer: '', top: '', bottom: '', shoes: '' };
  for (const p of pieces) o[slotOf(p)] = p.id;
  return o;
};

export const findPiece = (s: State, id: string): Piece | undefined =>
  s.items.find((i) => i.id === id) ?? s.candidates.find((c) => c.id === id);

export const wearing = (s: State, outfit = s.outfit): Piece[] =>
  SLOTS.map((k) => findPiece(s, outfit[k])).filter((p) => p !== undefined);

/** Lower is better: right dressiness first, then pieces that have rested longest. */
function rank(pieces: Item[], occasion: Dress, today: string): number {
  return pieces.reduce((n, i) => {
    const rested = i.last ? Math.min(30, daysBetween(i.last, today)) : 30;
    return n + Math.abs(i.dress - occasion) * 40 - rested;
  }, 0);
}

function layerFor(items: Item[], occasion: Dress, pieces: Piece[]): Item[] {
  if (occasion === 1) return [];
  const l = items.find((i) => slotOf(i) === 'outer' && i.dress >= occasion && goes([i, ...pieces]));
  return l ? [l] : [];
}

/** A clean outfit for the occasion that avoids the pieces in `recent`, newest first. */
export function suggest(s: State, recent: Outfit[] = [], today = day()): Outfit | null {
  const clean = s.items.filter((i) => !i.wash);
  const options = (combos(clean) as Item[][])
    .filter((c) => c.every((i) => Math.abs(i.dress - s.occasion) <= 1))
    .map((c) => {
      const repeats = recent.reduce((n, o, age) => {
        const same = c.filter((i) => Object.values(o).includes(i.id)).length;
        return n + (same * 24) / (age + 1) + (same === 3 ? 200 / (age + 1) : 0);
      }, 0);
      return { c, score: rank(c, s.occasion, today) + repeats };
    })
    .sort((a, b) => a.score - b.score);
  const best = options[0]?.c;
  return best ? toOutfit([...layerFor(clean, s.occasion, best), ...best]) : null;
}

/** Keeps the piece chosen last and changes as few others as possible. */
export function fix(s: State, today = day()): Outfit | null {
  const now = wearing(s);
  // An item being tried on always stays; otherwise the last choice does, unless it is in the wash.
  const chosen = s.candidates.find((c) => now.includes(c)) ?? findPiece(s, s.outfit[s.keep]);
  const clean = s.items.filter((i) => !i.wash);
  const kept = chosen && !(chosen as Item).wash ? chosen : undefined;
  const best = combos(clean, kept)
    .map((c) => {
      const changed = c.filter((p) => !now.includes(p)).length;
      return { c, score: changed * 1000 + rank(c.filter((p) => p !== kept) as Item[], s.occasion, today) };
    })
    .sort((a, b) => a.score - b.score)[0]?.c;
  if (!best) return null;
  const layer = findPiece(s, s.outfit.outer);
  const keepLayer = layer && !best.includes(layer) && !(layer as Item).wash && goes([layer, ...best]);
  return toOutfit(keepLayer ? [layer, ...best] : best);
}

export interface Verdict {
  outfits: Piece[][];
  pairs: number;
  duplicate?: Item;
}

export function appraise(items: Item[], c: Piece): Verdict {
  return {
    outfits: combos(items, c),
    pairs: items.filter((i) => slotOf(i) !== slotOf(c) && pair(i, c)).length,
    duplicate: items.find((i) => i.type === c.type && near(i.color, c.color)),
  };
}

export const missing = (o: Outfit): Slot | undefined => REQUIRED.find((k) => !o[k]);

const NAMED: [string, string][] = [
  ['Black', '#1c1c1f'], ['Charcoal', '#46474d'], ['Gray', '#85868b'], ['Light gray', '#b9babf'], ['White', '#f5f4f1'],
  ['Cream', '#ece0c6'], ['Tan', '#c3a27c'], ['Camel', '#b5824f'], ['Brown', '#6a4128'], ['Rust', '#a8502f'],
  ['Red', '#c22a2e'], ['Burgundy', '#701f33'], ['Pink', '#e6a4b4'], ['Orange', '#e07c2c'], ['Yellow', '#e6c243'],
  ['Olive', '#62643d'], ['Green', '#2f7a4a'], ['Forest', '#24452f'], ['Sage', '#9caf94'], ['Teal', '#26757a'],
  ['Sky blue', '#9cbde2'], ['Blue', '#3566b8'], ['Denim', '#4a6a92'], ['Navy', '#23304f'], ['Purple', '#6a4590'], ['Lavender', '#b8a8d8'],
];

/** The everyday name closest to a color, weighted for how eyes see red, green and blue. */
export function colorName(hex: string): string {
  const [r, g, b] = rgb(hex);
  let best = NAMED[0][0];
  let min = Infinity;
  for (const [name, h] of NAMED) {
    const [r2, g2, b2] = rgb(h);
    const m = (r + r2) / 2;
    const d = (2 + m / 256) * (r - r2) ** 2 + 4 * (g - g2) ** 2 + (2 + (255 - m) / 256) * (b - b2) ** 2;
    if (d < min) [min, best] = [d, name];
  }
  return best;
}
