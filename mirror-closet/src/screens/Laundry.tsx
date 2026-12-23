import { allWashed, countBasic, washed } from '../domain/actions';
import { lastWorn } from '../domain/dates';
import { change, useCloset } from '../store';
import { Icon } from '../ui/icons';
import { PageHead, Thumb, plural } from '../ui/parts';
import { useSheet } from '../ui/Sheet';

export function Laundry() {
  const s = useCloset();
  const open = useSheet();
  const wash = s.items.filter((i) => i.wash);
  return (
    <main className="page narrow">
      <PageHead title="Laundry" note={wash.length ? `${plural(wash.length, 'piece')} in the wash` : 'Everything is clean'}>
        {wash.length > 1 && <button className="primary small" onClick={() => change(allWashed, 'Everything is back in the closet')}>All clean</button>}
      </PageHead>

      {wash.length > 0 ? (
        <ul className="rows">
          {wash.map((i) => (
            <li key={i.id} className="row">
              <Thumb piece={i} />
              <span>{i.name}<small>{lastWorn(i.last)}</small></span>
              <button className="secondary small" aria-label={`${i.name} is clean`} onClick={() => change((c) => washed(c, i.id), `${i.name} is back in the closet`)}>Clean</button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="calm"><Icon name="check" size={28} /><p>Pieces appear here on their own after you wear them.</p></div>
      )}

      <header className="section-head"><h2>Basics</h2><button className="text" onClick={() => open({ kind: 'basic' })}>Add</button></header>
      {!s.basics.length && <p className="soft">Keep count of socks, underwear and anything else you own in multiples.</p>}
      <ul className="rows">
        {s.basics.map((b, k) => {
          const low = b.clean <= b.low;
          return (
            <li key={k} className="row basic">
              <button className="basic-name" onClick={() => open({ kind: 'basic', index: k })} aria-label={`Edit ${b.name}`}>
                {b.name}
                <small className={low ? 'warn' : ''}>{low ? `Running low, ${b.clean} of ${b.total} clean` : `${b.clean} of ${b.total} clean`}</small>
                <span className="meter"><i className={low ? 'low' : ''} style={{ width: `${(b.clean / b.total) * 100}%` }} /></span>
              </button>
              <span className="stepper">
                <button aria-label={`Use one: ${b.name}`} disabled={!b.clean} onClick={() => change((c) => countBasic(c, k, -1))}><Icon name="minus" size={18} /></button>
                <button aria-label={`Add one: ${b.name}`} disabled={b.clean === b.total} onClick={() => change((c) => countBasic(c, k, 1))}><Icon name="plus" size={18} /></button>
              </span>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
