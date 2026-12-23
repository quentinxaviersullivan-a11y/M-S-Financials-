import { day, dayName } from '../domain/dates';
import { blocked, wornToday } from '../domain/actions';
import { findPiece, wearing } from '../domain/matching';
import { OCCASIONS, SLOTS, SLOT_NAME } from '../domain/types';
import { dressFor, resolve, shuffle, status, swipe, wearToday } from '../outfit';
import { useCloset } from '../store';
import { Figure } from '../ui/Figure';
import { useNow } from '../ui/hooks';
import { Icon } from '../ui/icons';
import { Empty, Segmented, Thumb } from '../ui/parts';
import { useSheet } from '../ui/Sheet';

export function Today() {
  const s = useCloset();
  const open = useSheet();
  const now = useNow();
  const today = day(0, now);
  const pieces = wearing(s);
  const worn = wornToday(s, today);
  const state = status(s, today);

  if (!s.items.length)
    return (
      <main className="page">
        <Empty title="Start with what you wear most" action={<button className="primary" onClick={() => open({ kind: 'form', mode: 'add' })}>Add a piece</button>}>
          Add a top, a bottom and a pair of shoes to see your first outfit.
        </Empty>
      </main>
    );

  return (
    <main className="page today">
      <section className="stage" aria-label="Your outfit">
        <Figure pieces={pieces} onSwipe={swipe} onTap={(slot) => open({ kind: 'pick', slot })} />
        <p className="hint">Swipe a piece to change it</p>
      </section>

      <section className="plan">
        <header className="page-head">
          <div>
            <p>{now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</p>
            <h1>Today</h1>
          </div>
          <a className="round only-phone" href="#mirror" aria-label="Open mirror"><Icon name="mirror" /></a>
        </header>
        <Segmented label="Occasion" options={OCCASIONS} value={s.occasion} onChange={dressFor} />

        <ul className="rows">
          {SLOTS.map((slot) => {
            const p = findPiece(s, s.outfit[slot]);
            return (
              <li key={slot}>
                <button className="row" onClick={() => open({ kind: 'pick', slot })}>
                  {p ? <Thumb piece={p} /> : <span className="thumb"><Icon name="plus" size={18} /></span>}
                  <span><small>{SLOT_NAME[slot]}</small>{p?.name ?? (slot === 'outer' ? 'None' : 'Choose')}</span>
                  <Icon name="right" size={16} />
                </button>
              </li>
            );
          })}
        </ul>

        <div className={state.ok ? 'status' : 'status warn'} role="status">
          <Icon name={state.ok ? 'check' : 'alert'} size={18} />
          <span>{state.text}</span>
          {!state.ok && state.fixable && <button className="text" onClick={resolve}>Fix it</button>}
        </div>

        <div className="actions">
          <button className="primary" disabled={worn || !!blocked(s)} onClick={wearToday}>{worn ? 'Wearing today' : 'Wear today'}</button>
          <button className="secondary" onClick={shuffle}><Icon name="shuffle" size={18} />Shuffle</button>
        </div>
      </section>

      {s.log.length > 0 && (
        <section className="recent">
          <header className="section-head"><h2>Recently worn</h2><a className="text" href="#history">See all</a></header>
          <ul className="strip">
            {s.log.slice(0, 7).map((e, i) => (
              <li key={e.date + i}>
                <a href="#history"><span className="mini"><Figure pieces={s.items.filter((p) => e.ids.includes(p.id))} label={e.names.join(', ')} /></span>
                  <small>{dayName(e.date, today)}</small></a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
