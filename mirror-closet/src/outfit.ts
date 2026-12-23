import { day } from './domain/dates';
import { blocked, cycle, wear, wornToday } from './domain/actions';
import { fix, sameOccasion, clash, suggest, wearing } from './domain/matching';
import { SLOT_NAME, type Dress, type Item, type Outfit, type Slot, type State } from './domain/types';
import { change, current, say } from './store';
import { lower } from './ui/parts';

/* What Today and the mirror both do to the outfit. */

let recent: Outfit[] = [];

function next(occasion: Dress) {
  const s = { ...current(), occasion };
  const outfit = suggest(s, [s.outfit, ...recent]);
  recent = [s.outfit, ...recent].slice(0, 6);
  change((c) => ({ ...c, occasion, outfit: outfit ?? c.outfit }));
  if (!outfit) say(s.items.length ? 'Not enough clean clothes for that' : 'Add some clothes first');
}

export const shuffle = () => next(current().occasion);
export const dressFor = (occasion: Dress) => next(occasion);

export function swipe(slot: Slot, direction: 1 | -1) {
  const before = current();
  const after = cycle(before, slot, direction);
  if (after.outfit[slot] === before.outfit[slot]) say(`No other clean ${slot === 'shoes' ? 'shoes' : SLOT_NAME[slot].toLowerCase() + 's'}`);
  else change(() => after);
}

export function resolve() {
  const outfit = fix(current());
  if (outfit) change((s) => ({ ...s, outfit }));
  else say('Nothing clean goes with this yet');
}

export function wearToday() {
  const before = current();
  const after = wear(before);
  if (after === before) return;
  const washing = after.items.filter((i) => i.wash && !before.items.find((b) => b.id === i.id)?.wash);
  change(() => after, 'Logged for today' + (washing.length ? `. ${washing.map((i) => i.name).join(', ')} to the wash` : ''));
}

/** On a new day, move on from yesterday's outfit if some of it is in the wash. */
export function freshen() {
  const s = current();
  if (blocked(s)?.reason === 'wash' && !wornToday(s)) {
    const outfit = suggest(s);
    if (outfit) change((c) => ({ ...c, outfit }));
  }
}

export type Status = { ok: true; text: string } | { ok: false; text: string; fixable: boolean };

export function status(s: State, today = day()): Status {
  if (wornToday(s, today)) return { ok: true, text: 'Logged for today' };
  const pieces = wearing(s);
  const fixable = fix(s, today) !== null;
  const pairOff = clash(pieces);
  if (pairOff) {
    const [a, b] = pairOff;
    return { ok: false, fixable, text: `${a.name} and ${lower(b.name)} ${sameOccasion(a, b) ? 'clash in color' : 'suit different occasions'}` };
  }
  const stop = blocked(s);
  if (stop?.reason === 'missing') return { ok: false, fixable, text: `Choose ${stop.slot === 'shoes' ? 'shoes' : 'a ' + stop.slot}` };
  if (stop?.reason === 'wash') return { ok: false, fixable, text: `${(stop.piece as Item).name} is in the wash` };
  if (stop?.reason === 'trying') return { ok: true, text: `Trying on ${lower(stop.piece.name)}` };
  return { ok: true, text: 'These pieces work together' };
}
