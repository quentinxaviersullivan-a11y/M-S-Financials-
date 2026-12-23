import { describe, expect, it } from 'vitest';
import * as act from '../src/domain/actions';
import { day, dayName, lastWorn } from '../src/domain/dates';
import { appraise, clash, colorName, combos, findPiece, fix, goes, neutral, pair, slotOf, suggest, wearing } from '../src/domain/matching';
import { emptyCloset, sampleCloset } from '../src/domain/seed';
import { fromV1 } from '../src/domain/storage';
import type { Piece } from '../src/domain/types';

const piece = (color: string, dress: 1 | 2 | 3 = 2, type: Piece['type'] = 'tee'): Piece => ({ id: color, name: color, type, color, dress, price: 0 });
const today = day();

describe('matching', () => {
  it('treats grays, navy and tan as neutral, and brights as not', () => {
    for (const c of ['#808080', '#101010', '#fafafa', '#22304f', '#b89c72']) expect(neutral(c)).toBe(true);
    for (const c of ['#c22a2e', '#2f9a4a', '#7a2136']) expect(neutral(c)).toBe(false);
  });
  it('pairs close and opposite hues, not those in between', () => {
    expect(pair(piece('#d02020'), piece('#d06020'))).toBe(true);
    expect(pair(piece('#d02020'), piece('#20d0d0'))).toBe(true);
    expect(pair(piece('#d02020'), piece('#20d020'))).toBe(false);
  });
  it('never pairs casual with dressy', () => {
    expect(pair(piece('#808080', 1), piece('#808080', 3))).toBe(false);
    expect(pair(piece('#808080', 1), piece('#808080', 2))).toBe(true);
  });
  it('builds only matching outfits', () => {
    const all = combos(sampleCloset().items);
    expect(all.length).toBeGreaterThan(0);
    expect(all.every(goes)).toBe(true);
  });
  it('counts the outfits a new piece completes and spots a near duplicate', () => {
    const s = sampleCloset();
    const polo = s.candidates.find((c) => c.id === 's3')!;
    const v = appraise(s.items, polo);
    expect(v.outfits.every((o) => o.includes(polo))).toBe(true);
    expect(v.duplicate?.id).toBe('a5');
    expect(appraise(s.items, s.candidates[0]).duplicate).toBeUndefined();
  });
  it('names colors in everyday words', () => {
    expect(colorName('#22304f')).toBe('Navy');
    expect(colorName('#6a6b45')).toBe('Olive');
    expect(colorName('#ffffff')).toBe('White');
  });
});

describe('suggest', () => {
  it.each([1, 2, 3] as const)('dresses for occasion %i in clean, matching clothes', (occasion) => {
    const s = { ...sampleCloset(), occasion };
    const pieces = wearing(s, suggest(s)!);
    expect(pieces.length).toBeGreaterThanOrEqual(3);
    expect(goes(pieces)).toBe(true);
    expect(pieces.every((p) => Math.abs(p.dress - occasion) <= 1)).toBe(true);
    expect(s.items.filter((i) => pieces.includes(i)).some((i) => i.wash)).toBe(false);
  });
  it('gives something new when asked again', () => {
    const s = sampleCloset();
    const a = suggest(s)!;
    const b = suggest(s, [a])!;
    const c = suggest(s, [b, a])!;
    expect(new Set([a, b, c].map((o) => JSON.stringify([o.top, o.bottom, o.shoes]))).size).toBe(3);
  });
  it('returns nothing without a full outfit', () => expect(suggest(emptyCloset())).toBeNull());
});

describe('fix', () => {
  it('keeps the piece chosen last', () => {
    const s = act.putOn(sampleCloset(), findPiece(sampleCloset(), 'c4')!);
    expect(clash(wearing(s))).not.toBeNull();
    const o = fix(s)!;
    expect(o.bottom).toBe('c4');
    expect(goes(wearing(s, o))).toBe(true);
  });
  it('keeps an item being tried on', () => {
    let s = sampleCloset();
    s = act.putOn(act.putOn(s, s.candidates[0]), s.items.find((i) => i.id === 'c4')!);
    const o = fix(s)!;
    expect(o.outer).toBe('s1');
    expect(goes(wearing(s, o))).toBe(true);
  });
  it('replaces a piece that is in the wash', () => {
    const s = act.toWash(sampleCloset(), 'a1');
    const o = fix(s)!;
    expect(o.top).not.toBe('a1');
    expect([o.bottom, o.shoes]).toEqual(['c1', 'd2']);
  });
});

describe('wearing and washing', () => {
  it('logs the outfit, counts wears, and sends the top to the wash', () => {
    const s = act.wear(sampleCloset(), today);
    const get = (id: string) => s.items.find((i) => i.id === id)!;
    expect(s.log[0]).toMatchObject({ date: today, ids: ['b1', 'a1', 'c1', 'd2'] });
    expect(get('a1')).toMatchObject({ wears: 32, wash: true, last: today });
    expect(get('c1')).toMatchObject({ since: 2, wash: false });
    expect(act.wornToday(s, today)).toBe(true);
    expect(act.wear(s, today)).toBe(s);
  });
  it('counts shoes worn in two outfits on one day once', () => {
    let s = act.wear(sampleCloset(), today);
    s = act.putOn(act.washed(s, 'a2'), s.items.find((i) => i.id === 'a2')!);
    s = act.wear(s, today);
    expect(s.log.filter((e) => e.date === today)).toHaveLength(2);
    expect(s.items.find((i) => i.id === 'd2')!.wears).toBe(27);
  });
  it('washes bottoms on the third wear and shoes never', () => {
    let s = sampleCloset();
    for (const n of [0, 1]) s = act.wear(act.allWashed({ ...s, items: s.items.map((i) => (i.wash ? { ...i, since: 0 } : i)) }), day(n));
    expect(s.items.find((i) => i.id === 'c1')!.wash).toBe(true);
    expect(s.items.find((i) => i.id === 'd2')!.wash).toBe(false);
  });
  it('will not log dirty, unowned or incomplete outfits', () => {
    const s = sampleCloset();
    expect(act.blocked(act.toWash(s, 'a1'))?.reason).toBe('wash');
    expect(act.blocked(act.putOn(s, s.candidates[1]))?.reason).toBe('trying');
    expect(act.blocked(act.removeItem(s, 'd2'))).toEqual({ reason: 'missing', slot: 'shoes' });
  });
});

describe('closet changes', () => {
  it('moves a worn piece to its new slot when its type changes', () => {
    const s = act.updateItem(sampleCloset(), 'a1', { name: 'Overshirt', type: 'jacket', color: '#f1f0ec', dress: 3, price: 68 });
    expect(s.outfit).toMatchObject({ outer: 'a1', top: '' });
  });
  it('puts a new piece on only when its slot is empty', () => {
    const tee = { name: 'Tee', type: 'tee', color: '#808080', dress: 1, price: 0 } as const;
    const s = act.addItem(emptyCloset(), tee, 'n1');
    expect(s.outfit.top).toBe('n1');
    expect(act.addItem(s, tee, 'n2').outfit.top).toBe('n1');
    expect(act.addItem(s, { ...tee, type: 'coat' }, 'n3').outfit.outer).toBe('');
  });
  it('buys and skips candidates', () => {
    const s = act.buy(sampleCloset(), 's1');
    expect(s.items[0]).toMatchObject({ id: 's1', wears: 0 });
    expect(act.skip(act.putOn(s, s.candidates[0]), 's2').outfit.bottom).toBe('');
  });
  it('cycles clean pieces only and wraps around', () => {
    let s = sampleCloset();
    const seen = new Set<string>();
    for (let n = 0; n < 6; n++) { s = act.cycle(s, 'top', 1); seen.add(s.outfit.top); }
    expect(seen.size).toBe(6);
    expect(seen.has('a2')).toBe(false);
    expect(s.outfit.top).toBe('a1');
  });
  it('keeps basics between zero and the total', () => {
    const s = sampleCloset();
    expect(act.countBasic(s, 0, -99).basics[0].clean).toBe(0);
    expect(act.countBasic(s, 0, 99).basics[0].clean).toBe(14);
  });
});

describe('prototype data', () => {
  it('converts, and drops anything that is not a valid piece', () => {
    const { items } = sampleCloset();
    const s = fromV1({ items: [...items, { ...items[0], id: 'x', color: '"><script>' }], cands: [], basics: [{ n: 'Socks', c: 1, t: 2, r: 1 }], log: [{ d: '2026-12-01', n: ['White oxford', 'Gone'] }], on: { top: 'a1' }, occ: 2 });
    expect(s.items).toHaveLength(items.length);
    expect(s.basics[0]).toEqual({ name: 'Socks', clean: 1, total: 2, low: 1 });
    expect(s.log[0]).toEqual({ date: '2026-12-01', names: ['White oxford', 'Gone'], ids: ['a1'] });
    expect(slotOf(findPiece(s, s.outfit.top)!)).toBe('top');
  });
});

describe('dates', () => {
  it('reads naturally', () => {
    expect(lastWorn('')).toBe('Never worn');
    expect(lastWorn('2026-03-07', '2026-03-09')).toBe('Worn 2 days ago');
    expect(dayName('2026-12-31', '2027-01-01')).toBe('Yesterday');
  });
});
