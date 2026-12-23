import { dayName, lastWorn } from '../domain/dates';
import { sampleCloset } from '../domain/seed';
import { change, useCloset } from '../store';
import { Figure } from '../ui/Figure';
import { Icon } from '../ui/icons';
import { Empty, PageHead, Thumb, costPerWear, plural } from '../ui/parts';
import { useSheet } from '../ui/Sheet';

export function History() {
  const s = useCloset();
  const open = useSheet();
  const cost = (i: { price: number; wears: number }) => i.price / Math.max(1, i.wears);
  const idle = s.items.filter((i) => i.price).sort((a, b) => cost(b) - cost(a)).slice(0, 5);
  return (
    <main className="page narrow">
      <a className="back" href="#today"><Icon name="left" size={18} />Today</a>
      <PageHead title="History" note={`${plural(s.log.length, 'outfit')} logged`} />
      {!s.log.length && <Empty title="No outfits yet">Tap Wear today and it will show up here.</Empty>}
      <ul className="days">
        {s.log.map((e, k) => (
          <li key={e.date + k}>
            <span className="mini"><Figure pieces={s.items.filter((p) => e.ids.includes(p.id))} label={e.names.join(', ')} /></span>
            <div><h3>{dayName(e.date)}</h3>{e.names.map((n) => <p key={n}>{n}</p>)}</div>
          </li>
        ))}
      </ul>
      {idle.length > 0 && (
        <>
          <header className="section-head"><div><h2>Worth wearing more</h2><p className="soft">Your highest cost per wear</p></div></header>
          <ul className="rows">
            {idle.map((i) => (
              <li key={i.id}>
                <button className="row" onClick={() => open({ kind: 'piece', id: i.id })}>
                  <Thumb piece={i} /><span>{i.name}<small>{lastWorn(i.last)}</small></span><b>{costPerWear(i.price, i.wears)}</b>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {!s.sample && <button className="text quiet" onClick={() => change(sampleCloset, 'Sample closet loaded')}>Replace with the sample closet</button>}
    </main>
  );
}
