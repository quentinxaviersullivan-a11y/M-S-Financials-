import { useCallback, useEffect, useState } from 'react';
import { day } from './domain/dates';
import { freshen } from './outfit';
import { Closet } from './screens/Closet';
import { History } from './screens/History';
import { Laundry } from './screens/Laundry';
import { Mirror } from './screens/Mirror';
import { Shop } from './screens/Shop';
import { Today } from './screens/Today';
import { Sheets, savedForm } from './screens/sheets';
import { undo, useToast } from './store';
import { FigureDefs } from './ui/Figure';
import { useNow, useRoute, type Route } from './ui/hooks';
import { Icon, type IconName } from './ui/icons';
import { SheetContext, type SheetName } from './ui/Sheet';

const TABS: { route: Route; name: string; icon: IconName }[] = [
  { route: 'today', name: 'Today', icon: 'today' },
  { route: 'closet', name: 'Closet', icon: 'closet' },
  { route: 'laundry', name: 'Laundry', icon: 'laundry' },
  { route: 'shop', name: 'Shop', icon: 'shop' },
];
const SCREENS: Record<Route, () => React.JSX.Element> = { today: Today, closet: Closet, laundry: Laundry, shop: Shop, history: History, mirror: Mirror };

export function App() {
  const route = useRoute();
  const toast = useToast();
  const [sheet, setSheet] = useState<SheetName | null>(savedForm);
  const close = useCallback(() => setSheet(null), []);
  const today = day(0, useNow());
  useEffect(freshen, [today]);

  const Screen = SCREENS[route];
  const mirror = route === 'mirror';
  const tab = route === 'history' ? 'today' : route;
  return (
    <SheetContext value={setSheet}>
      <FigureDefs />
      {!mirror && (
        <div className="bar">
          <a className="brand" href="#today">Mirror closet</a>
          <nav aria-label="Main">
            {TABS.map((t) => (
              <a key={t.route} href={'#' + t.route} aria-current={t.route === tab ? 'page' : undefined}><Icon name={t.icon} />{t.name}</a>
            ))}
          </nav>
          <a className="secondary small" href="#mirror"><Icon name="mirror" size={18} />Mirror</a>
        </div>
      )}
      <Screen key={route} />
      {sheet && <Sheets key={JSON.stringify(sheet)} sheet={sheet} onClose={close} />}
      <div className={mirror ? 'toast-wrap on-mirror' : 'toast-wrap'} role="status">
        {toast && <div className="toast" key={toast.text}><span>{toast.text}</span>{toast.undo && <button onClick={undo}>Undo</button>}</div>}
      </div>
    </SheetContext>
  );
}
