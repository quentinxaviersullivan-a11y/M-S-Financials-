import { useState } from 'react';
import { lastWorn } from '../domain/dates';
import { emptyCloset } from '../domain/seed';
import { colorName, slotOf } from '../domain/matching';
import { SLOTS, SLOT_PLURAL, TYPES, type Slot } from '../domain/types';
import { change, useCloset } from '../store';
import { Garment } from '../ui/Figure';
import { Icon } from '../ui/icons';
import { Empty, PageHead, Segmented, plural } from '../ui/parts';
import { useSheet } from '../ui/Sheet';

const FILTERS: { value: Slot | 'all'; name: string }[] = [{ value: 'all', name: 'All' }, ...SLOTS.map((s) => ({ value: s, name: SLOT_PLURAL[s] }))];

export function Closet() {
  const s = useCloset();
  const open = useSheet();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Slot | 'all'>('all');
  const add = <button className="primary small" onClick={() => open({ kind: 'form', mode: 'add' })}><Icon name="plus" size={18} />Add</button>;

  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = s.items.filter((i) => {
    const text = `${i.name} ${TYPES[i.type][0]} ${colorName(i.color)}`.toLowerCase();
    return (filter === 'all' || slotOf(i) === filter) && words.every((w) => text.includes(w));
  });

  return (
    <main className="page">
      <PageHead title="Closet" note={s.items.length ? plural(s.items.length, 'piece') : undefined}>{add}</PageHead>
      {s.sample && (
        <div className="notice">
          <p>These are sample clothes to explore with.</p>
          <button className="text" onClick={() => change(emptyCloset, 'Your closet is ready')}>Start my own</button>
        </div>
      )}
      {!s.items.length ? (
        <Empty title="Your closet is empty">Lay a piece flat, take a photo, and it’s in. Most take a few seconds.</Empty>
      ) : (
        <>
          <div className="filters">
            <label className="search"><Icon name="search" size={18} />
              <input id="search" type="search" placeholder="Search" aria-label="Search by name, type or color" value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
            <Segmented label="Show" options={FILTERS} value={filter} onChange={setFilter} />
          </div>
          <ul className="grid">
            {shown.map((i) => (
              <li key={i.id}>
                <button className={i.wash ? 'tile dim' : 'tile'} onClick={() => open({ kind: 'piece', id: i.id })}>
                  <span className="pic"><Garment piece={i} /></span>
                  <strong>{i.name}</strong>
                  <small>{i.wash ? 'In the wash' : lastWorn(i.last)}</small>
                </button>
              </li>
            ))}
          </ul>
          {!shown.length && <Empty title="No matches">Try another word or category.</Empty>}
        </>
      )}
    </main>
  );
}
