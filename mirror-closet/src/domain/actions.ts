import { day } from './dates';
import { missing, slotOf, wearing } from './matching';
import { SLOTS, type Item, type Outfit, type Piece, type Slot, type State } from './types';

/** Wears before a piece goes in the wash. */
export const WASH_AFTER: Record<Slot, number> = { top: 1, bottom: 3, outer: 12, shoes: Infinity };

export type Draft = Omit<Piece, 'id'>;

const NEW = { wears: 0, last: '', since: 0, wash: false };
const editItem = (s: State, id: string, f: (i: Item) => Item): State => ({
  ...s,
  items: s.items.map((i) => (i.id === id ? f(i) : i)),
});
const takeOff = (o: Outfit, id: string): Outfit =>
  Object.fromEntries(SLOTS.map((k) => [k, o[k] === id ? '' : o[k]])) as Outfit;

export const putOn = (s: State, p: Piece): State => {
  const slot = slotOf(p);
  return { ...s, keep: slot, outfit: { ...s.outfit, [slot]: p.id } };
};

export const removeLayer = (s: State): State => ({ ...s, outfit: { ...s.outfit, outer: '' } });

/** The next clean piece in a slot; direction is 1 or -1. */
export function cycle(s: State, slot: Slot, direction: 1 | -1): State {
  const options = s.items.filter((i) => slotOf(i) === slot && !i.wash);
  if (!options.length) return s;
  const at = options.findIndex((i) => i.id === s.outfit[slot]);
  const next = at < 0 ? 0 : (at + direction + options.length) % options.length;
  return putOn(s, options[next]);
}

export const wornToday = (s: State, today = day()): boolean => {
  const ids = SLOTS.map((k) => s.outfit[k]).filter(Boolean);
  return s.log.some((e) => e.date === today && e.ids.length === ids.length && ids.every((id) => e.ids.includes(id)));
};

/** Why the current outfit cannot be logged, or null. */
export function blocked(s: State): { reason: 'missing'; slot: Slot } | { reason: 'trying' | 'wash'; piece: Piece } | null {
  const slot = missing(s.outfit);
  if (slot) return { reason: 'missing', slot };
  const pieces = wearing(s);
  const trying = pieces.find((p) => s.candidates.includes(p));
  if (trying) return { reason: 'trying', piece: trying };
  const dirty = (pieces as Item[]).find((p) => p.wash);
  return dirty ? { reason: 'wash', piece: dirty } : null;
}

/** Logs the outfit. A piece worn twice in one day counts once. */
export function wear(s: State, today = day()): State {
  if (blocked(s) || wornToday(s, today)) return s;
  const ids = wearing(s).map((p) => p.id);
  const items = s.items.map((i) => {
    if (!ids.includes(i.id) || i.last === today) return i;
    const since = i.since + 1;
    return { ...i, wears: i.wears + 1, last: today, since, wash: since >= WASH_AFTER[slotOf(i)] };
  });
  return { ...s, items, log: [{ date: today, ids, names: wearing(s).map((p) => p.name) }, ...s.log] };
}

export const washed = (s: State, id: string) => editItem(s, id, (i) => ({ ...i, wash: false, since: 0 }));
export const toWash = (s: State, id: string) => editItem(s, id, (i) => ({ ...i, wash: true }));
export const allWashed = (s: State): State => ({
  ...s,
  items: s.items.map((i) => (i.wash ? { ...i, wash: false, since: 0 } : i)),
});

/** A new piece goes straight on if its slot is empty, so a new closet dresses itself. Layers stay optional. */
export function addItem(s: State, d: Draft, id: string): State {
  const item: Item = { ...d, id, ...NEW };
  const slot = slotOf(item);
  const outfit = s.outfit[slot] || slot === 'outer' ? s.outfit : { ...s.outfit, [slot]: id };
  return { ...s, outfit, items: [item, ...s.items] };
}
export const addCandidate = (s: State, d: Draft, id: string): State => ({
  ...s,
  candidates: [{ ...d, id }, ...s.candidates],
});

export function updateItem(s: State, id: string, d: Draft): State {
  const old = s.items.find((i) => i.id === id);
  if (!old) return s;
  const next = { ...old, ...d };
  const edited = editItem(s, id, () => next);
  // A worn shirt relabelled as a jacket moves to the layer slot.
  if (slotOf(old) === slotOf(next) || s.outfit[slotOf(old)] !== id) return edited;
  return { ...edited, outfit: { ...takeOff(s.outfit, id), [slotOf(next)]: id } };
}

export const removeItem = (s: State, id: string): State => ({
  ...s,
  items: s.items.filter((i) => i.id !== id),
  outfit: takeOff(s.outfit, id),
});

export const skip = (s: State, id: string): State => ({
  ...s,
  candidates: s.candidates.filter((c) => c.id !== id),
  outfit: takeOff(s.outfit, id),
});

export function buy(s: State, id: string): State {
  const c = s.candidates.find((x) => x.id === id);
  if (!c) return s;
  return { ...s, candidates: s.candidates.filter((x) => x !== c), items: [{ ...c, ...NEW }, ...s.items] };
}

export const countBasic = (s: State, index: number, by: number): State => ({
  ...s,
  basics: s.basics.map((b, i) => (i === index ? { ...b, clean: Math.max(0, Math.min(b.total, b.clean + by)) } : b)),
});
